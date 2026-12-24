import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import postcodes from "../fixtures/postcodes.json" with { type: "json" };
import { lookupRegion } from "../src/index.ts";

const fetchMock = vi.fn<typeof fetch>();

function reply(...codes: string[]) {
  const results = codes.map((code) => ({ group_id: code }));
  fetchMock.mockResolvedValue(Response.json({ count: results.length, results }));
}

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

function requestedPostcode() {
  return new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams.get("postcode");
}

describe("full postcodes", () => {
  test.each(Object.entries(postcodes))("resolves to %s for %s", async (code, postcode) => {
    reply(code);
    expect(await lookupRegion(postcode)).toMatchObject({ status: "matched", region: { code } });
    expect(requestedPostcode()).toBe(postcode.replace(" ", ""));
  });

  test.each(["SW1A 1AA", "sw1a1aa", "  Sw1A  1aA "])("accepts %j", async (input) => {
    reply("_C");
    expect(await lookupRegion(input)).toMatchObject({ status: "matched" });
    expect(requestedPostcode()).toBe("SW1A1AA");
  });

  test("asks the user to choose when several regions match", async () => {
    reply("_B", "_G");
    expect(await lookupRegion("M2 5DB")).toMatchObject({
      status: "choose",
      suggestions: [{ code: "_B" }, { code: "_G" }]
    });
  });

  test("reports a postcode with no match", async () => {
    reply();
    expect(await lookupRegion("ZZ99 1ZZ")).toEqual({ status: "not-found" });
  });
});

describe("partial postcodes", () => {
  test("only suggest a region, even when there is one match", async () => {
    reply("_E");
    expect(await lookupRegion("LD1")).toMatchObject({
      status: "choose",
      suggestions: [{ code: "_E" }]
    });
  });
});

describe("input that is never sent", () => {
  // The API answers an empty postcode with all 14 regions.
  test.each(["", "  ", "SW", "M1 1", "SW1A 1", "SW1A1", "SW1A 1AA&x=1", "hello", "12345"])(
    "%j is invalid",
    async (input) => {
      expect(await lookupRegion(input)).toEqual({ status: "invalid" });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  test.each(["BT1 5GS", "JE2 3QA", "GY1", "IM1 1AA"])("%s is outside GB", async (input) => {
    expect(await lookupRegion(input)).toEqual({ status: "outside-gb" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("when the API fails", () => {
  test.each([
    ["the network is down", () => Promise.reject(new TypeError("fetch failed"))],
    ["it returns an error", () => Promise.resolve(new Response("", { status: 503 }))],
    ["it returns something other than JSON", () => Promise.resolve(new Response("<html>"))],
    ["it returns an unexpected shape", () => Promise.resolve(Response.json({ detail: "error" }))],
    ["it returns null", () => Promise.resolve(Response.json(null))],
    [
      "it returns an unknown region",
      () => Promise.resolve(Response.json({ results: [{ group_id: "_I" }] }))
    ]
  ])("reports unavailable if %s", async (_case, respond) => {
    fetchMock.mockImplementation(respond);
    expect(await lookupRegion("SW1A 1AA")).toEqual({ status: "unavailable" });
  });
});

test("the postcode is not cached, logged or sent with cookies or a referrer", async () => {
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) => vi.spyOn(console, method));
  reply("_C");
  await lookupRegion("SW1A 1AA");
  fetchMock.mockRejectedValue(new Error("failed"));
  const failure = await lookupRegion("SW1A 1AA");

  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer"
  });
  expect(JSON.stringify(failure)).not.toContain("SW1A");
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});
