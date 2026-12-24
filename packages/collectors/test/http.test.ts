import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createGetJson, HttpError } from "../src/http.ts";

const url = new URL("https://api.example.com/v1/products/");
const fetchMock = vi.fn<typeof fetch>();
const sleep = vi.fn<(ms: number) => Promise<void>>(() => Promise.resolve());

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  sleep.mockClear();
});

const status = (code: number, headers?: Record<string, string>) =>
  new Response("", { status: code, ...(headers && { headers }) });
const waits = () => sleep.mock.calls.map(([ms]) => ms);

describe("temporary failures are retried", () => {
  test.each<[string, () => Promise<Response>]>([
    ["a server error", () => Promise.resolve(status(503))],
    ["too many requests", () => Promise.resolve(status(429))],
    ["a network failure", () => Promise.reject(new TypeError("fetch failed"))],
    ["an incomplete response", () => Promise.resolve(new Response('{"count":'))]
  ])("%s", async (_name, fail) => {
    fetchMock.mockImplementationOnce(fail).mockResolvedValueOnce(Response.json({ ok: true }));
    expect(await createGetJson({ sleep, intervalMs: 0 })(url)).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("each wait is longer, and the last failure is reported", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(status(500)));
    const failure = createGetJson({ sleep, intervalMs: 0, attempts: 4 })(url);
    await expect(failure).rejects.toMatchObject({ status: 500, url: url.href });
    await expect(failure).rejects.toBeInstanceOf(HttpError);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [first = 0, second = 0, third = 0] = waits();
    expect(first).toBeGreaterThanOrEqual(1000);
    expect(second).toBeGreaterThanOrEqual(2000);
    expect(third).toBeGreaterThanOrEqual(4000);
    expect(waits()).toHaveLength(3);
  });
});

test("other client errors are not retried", async () => {
  fetchMock.mockResolvedValue(status(404));
  await expect(createGetJson({ sleep, intervalMs: 0 })(url)).rejects.toMatchObject({ status: 404 });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

describe("Retry-After", () => {
  test("is respected in seconds or as a date", async () => {
    const later = new Date(Date.now() + 30_000).toUTCString();
    fetchMock
      .mockResolvedValueOnce(status(429, { "retry-after": "20" }))
      .mockResolvedValueOnce(status(429, { "retry-after": later }))
      .mockResolvedValueOnce(Response.json({}));
    await createGetJson({ sleep, intervalMs: 0 })(url);
    expect(waits()[0]).toBe(20_000);
    expect(waits()[1]).toBeGreaterThan(25_000);
  });

  test("gives up if the wait is too long", async () => {
    fetchMock.mockResolvedValue(status(429, { "retry-after": "3600" }));
    await expect(createGetJson({ sleep, intervalMs: 0 })(url)).rejects.toMatchObject({
      status: 429
    });
    expect(sleep).not.toHaveBeenCalled();
  });
});

test("a request that takes too long fails", async () => {
  fetchMock.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error));
      })
  );
  const getJson = createGetJson({ sleep, intervalMs: 0, attempts: 1, timeoutMs: 10 });
  await expect(getJson(url)).rejects.toMatchObject({
    status: null,
    cause: { name: "TimeoutError" }
  });
});

test("never runs more requests at once than allowed, even after failures", async () => {
  let active = 0;
  let most = 0;
  let count = 0;
  fetchMock.mockImplementation(async () => {
    most = Math.max(most, ++active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active--;
    return ++count % 3 === 0 ? status(404) : Response.json({});
  });
  const getJson = createGetJson({ sleep, intervalMs: 0, concurrency: 3 });
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => getJson(url)));
  expect(results).toHaveLength(20);
  expect(most).toBe(3);
});

test("sends the project name and URL, which can be changed", async () => {
  fetchMock.mockImplementation(() => Promise.resolve(Response.json({})));
  await createGetJson({ intervalMs: 0 })(url);
  await createGetJson({ intervalMs: 0, userAgent: "custom" })(url);
  const agents = fetchMock.mock.calls.map(([, init]) =>
    new Headers(init?.headers).get("user-agent")
  );
  expect(agents).toEqual([
    "TariffBeacon (+https://github.com/mchittineni/tariff-beacon)",
    "custom"
  ]);
});

describe("spacing", () => {
  test("requests start at least the set time apart", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(Response.json({})));
    const getJson = createGetJson({ sleep, intervalMs: 1000, concurrency: 3 });
    await Promise.all([getJson(url), getJson(url), getJson(url)]);
    const [second = 0, third = 0] = waits();
    expect(second).toBeGreaterThan(900);
    expect(third).toBeGreaterThan(1900);
  });

  test("a request to slow down also delays other requests", async () => {
    fetchMock
      .mockResolvedValueOnce(status(429, { "retry-after": "30" }))
      .mockImplementation(() => Promise.resolve(Response.json({})));
    const getJson = createGetJson({ sleep, intervalMs: 0, concurrency: 1 });
    await Promise.all([getJson(url), getJson(url)]);
    expect(waits()).toHaveLength(2);
    for (const wait of waits()) expect(wait).toBeGreaterThan(29_000);
  });
});
