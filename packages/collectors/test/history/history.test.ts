import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Tariff } from "@tariff-beacon/schema";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Collector } from "../../src/collector.ts";
import { runBackfill } from "../../src/history/backfill.ts";
import { createHistoryStore, type HistoryStore } from "../../src/history/store.ts";
import { addDays, startOfUkDay } from "../../src/uk-time.ts";
import { loadFixture } from "../load-fixture.ts";

let folder: string;
let history: HistoryStore;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "tariff-beacon-"));
  history = createHistoryStore(folder);
});
afterEach(() => rm(folder, { recursive: true }));

const price = (value: number) => ({ excVat: value, incVat: value });

/** One steady price in every region. */
const steady = (rate: number, from: string, to: string | null, change: Partial<Tariff> = {}) =>
  loadFixture("single", {
    sourceId: "FLEX",
    paymentMethod: "direct-debit",
    rates: { type: "single", rate: price(rate) },
    ...change
  }).map((tariff) => ({
    ...tariff,
    provenance: { ...tariff.provenance, effective: { from, to } }
  }));

/** One daily price in every region, for a UK day. */
const daily = (date: string, from: string, to: string, rate: number) =>
  loadFixture("daily", {
    sourceId: "TRACKER",
    fuel: "electricity",
    paymentMethod: "direct-debit",
    rates: { type: "daily", startsOn: date, rates: [price(rate)] }
  }).map((tariff) => ({
    ...tariff,
    provenance: { ...tariff.provenance, effective: { from, to } }
  }));

const OCTOBER = "2026-09-30T23:00:00.000Z";
const JANUARY = "2027-01-01T00:00:00.000Z";
const query = {
  sourceId: "FLEX",
  fuel: "electricity",
  region: "_C",
  paymentMethod: "direct-debit",
  rateType: "single"
} as const;
const find = (at: string, change = {}) =>
  history.find("test", { ...query, ...change }, new Date(at));
const findRate = async (at: string, change = {}) => {
  const rates = (await find(at, change))?.tariff.rates;
  if (rates?.type === "single") return rates.rate.incVat;
  return rates?.type === "daily" ? rates.rates[0]?.incVat : null;
};

async function readAll(): Promise<Record<string, string>> {
  const names = await readdir(folder, { recursive: true });
  const files = names.filter((name) => name.endsWith(".json")).sort();
  return Object.fromEntries(
    await Promise.all(
      files.map(async (name) => [name, await readFile(join(folder, name), "utf8")] as const)
    )
  );
}

describe("looking up a price", () => {
  test("finds the rate for a tariff, region and date across a price change", async () => {
    await history.add("test", steady(25, OCTOBER, null), new Date("2026-12-01T06:00:00Z"));
    // The change is announced, and later the old price is no longer listed.
    const next = steady(27, JANUARY, null);
    const both = [...steady(25, OCTOBER, JANUARY), ...next];
    await history.add("test", both, new Date("2026-12-20T06:00:00Z"));
    await history.add("test", next, new Date("2027-01-02T06:00:00Z"));

    expect(await findRate("2026-11-01T12:00:00Z")).toBe(25);
    expect(await findRate("2026-12-31T23:59:00Z")).toBe(25);
    expect(await findRate("2027-01-01T00:00:00Z")).toBe(27);
    expect(await findRate("2026-09-30T22:59:00Z")).toBeNull();
    expect(await findRate("2026-11-01T12:00:00Z", { region: "_A" })).toBe(25);
    expect(await findRate("2026-11-01T12:00:00Z", { sourceId: "NONE" })).toBeNull();
    expect((await find("2026-11-01T12:00:00Z"))?.unlistedOn).toBeNull();
  });

  test("uses the newer price if the old one was never given an end", async () => {
    await history.add("test", steady(25, OCTOBER, null), new Date("2026-12-01T06:00:00Z"));
    const next = steady(27, "2026-12-10T00:00:00.000Z", null);
    await history.add("test", next, new Date("2026-12-11T06:00:00Z"));
    expect(await findRate("2026-12-09T12:00:00Z")).toBe(25);
    expect(await findRate("2026-12-11T12:00:00Z")).toBe(27);
  });

  test("keeps the prices for different meters apart", async () => {
    const dayNight = steady(0, OCTOBER, null, {
      rates: { type: "day-night", day: price(30), night: price(12), nightWindows: null }
    });
    const now = new Date("2026-12-01T06:00:00Z");
    await history.add("test", [...steady(25, OCTOBER, null), ...dayNight], now);
    const at = "2026-11-01T12:00:00Z";
    expect(await findRate(at)).toBe(25);
    expect((await find(at, { rateType: "day-night" }))?.tariff.rates.type).toBe("day-night");
    expect(await find(at, { rateType: "time-of-use" })).toBeNull();
  });

  test("finds market prices by UK day, in summer too", async () => {
    const day1 = daily("2026-07-14", "2026-07-13T23:00:00Z", "2026-07-14T23:00:00Z", 20);
    const day2 = daily("2026-07-15", "2026-07-14T23:00:00Z", "2026-07-15T23:00:00Z", 21);
    await history.add("test", [...day1, ...day2], new Date("2026-07-14T17:00:00Z"));
    const tracker = { sourceId: "TRACKER", rateType: "daily" };
    expect(await findRate("2026-07-14T22:59:00Z", tracker)).toBe(20);
    expect(await findRate("2026-07-14T23:00:00Z", tracker)).toBe(21);
    expect(Object.keys(await readAll())).toEqual([
      join("history", "test", "days", "2026", "2026-07-14.json"),
      join("history", "test", "days", "2026", "2026-07-15.json")
    ]);
  });
});

describe("saving what is published", () => {
  const now = new Date("2026-12-01T06:00:00Z");

  test("changes no file if no price changed", async () => {
    const tariffs = steady(25, OCTOBER, null);
    await history.add("test", tariffs, now);
    const before = await readAll();
    await history.add("test", tariffs.toReversed(), new Date("2026-12-02T06:00:00Z"));
    expect(await readAll()).toEqual(before);
  });

  test("a correction that starts earlier replaces the wrong price", async () => {
    const wrong = steady(60, "2026-11-10T00:00:00.000Z", null);
    await history.add("test", wrong, new Date("2026-11-11T06:00:00Z"));
    await history.add("test", steady(25, OCTOBER, null), now);
    expect(await findRate("2026-11-20T12:00:00Z")).toBe(25);
    expect(await findRate("2026-12-01T12:00:00Z")).toBe(25);
  });

  test("a correction also replaces a wrong price that has ended", async () => {
    const wrong = steady(60, "2026-11-10T00:00:00.000Z", "2026-11-20T00:00:00.000Z");
    await history.add("test", wrong, new Date("2026-11-11T06:00:00Z"));
    await history.add("test", steady(25, OCTOBER, null), now);
    expect(await findRate("2026-11-15T12:00:00Z")).toBe(25);
  });

  test("keeps a later price if the corrected one ended before it", async () => {
    await history.add("test", steady(27, "2026-11-10T00:00:00.000Z", null), now);
    await history.add("test", steady(25, OCTOBER, "2026-11-10T00:00:00.000Z"), now);
    expect(await findRate("2026-11-09T12:00:00Z")).toBe(25);
    expect(await findRate("2026-11-20T12:00:00Z")).toBe(27);
  });

  test("a new market day leaves the files of other days alone", async () => {
    const day1 = daily("2026-12-01", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z", 20);
    await history.add("test", day1, now);
    const before = await readAll();
    const day2 = daily("2026-12-02", "2026-12-02T00:00:00Z", "2026-12-03T00:00:00Z", 21);
    await history.add("test", day2, new Date("2026-12-02T06:00:00Z"));
    const after = await readAll();
    expect(after).toMatchObject(before);
    expect(Object.keys(after)).toHaveLength(2);
  });

  test("dates a price that is no longer listed, and clears it if it returns", async () => {
    const flex = steady(25, OCTOBER, null);
    const other = steady(30, OCTOBER, null, { sourceId: "OTHER" });
    await history.add("test", [...flex, ...other], now);
    await history.add("test", other, new Date("2026-12-05T06:00:00Z"));
    await history.add("test", other, new Date("2026-12-06T06:00:00Z"));
    expect(await find("2026-12-06T12:00:00Z")).toMatchObject({ unlistedOn: "2026-12-05" });
    await history.add("test", [...flex, ...other], new Date("2026-12-07T06:00:00Z"));
    expect(await find("2026-12-07T12:00:00Z")).toMatchObject({ unlistedOn: null });
  });

  test("removes an announced price that was cancelled before it started", async () => {
    const both = [...steady(25, OCTOBER, JANUARY), ...steady(27, JANUARY, null)];
    await history.add("test", both, now);
    await history.add("test", steady(25, OCTOBER, null), new Date("2026-12-05T06:00:00Z"));
    expect(await findRate("2027-01-05T12:00:00Z")).toBe(25);
  });

  test("a damaged file stops the update before anything changes", async () => {
    await history.add("test", steady(25, OCTOBER, null), now);
    await writeFile(join(folder, "history", "test", "products", "FLEX.json"), "[");
    const before = await readAll();
    const other = steady(30, OCTOBER, null, { sourceId: "OTHER" });
    await expect(history.add("test", other, now)).rejects.toThrow(SyntaxError);
    expect(await readAll()).toEqual(before);
  });
});

describe("a series across versions", () => {
  const version = (
    sourceId: string,
    rate: number,
    [soldFrom, soldTo]: [string, string | null],
    change: Partial<Tariff> = {}
  ) =>
    steady(rate, soldFrom, null, {
      sourceId,
      name: `Fixed 12m ${sourceId}`,
      availability: { from: soldFrom, to: soldTo },
      ...change
    });
  const NOVEMBER = "2026-11-01T00:00:00.000Z";
  const findSeries = (from: string, to: string, change = {}, family = "fixed-12m") =>
    history.findSeries(
      "test",
      family,
      {
        fuel: "electricity",
        direction: "import",
        region: "_C",
        paymentMethod: "direct-debit",
        rateType: "single",
        ...change
      },
      { from: new Date(from), to: new Date(to) }
    );

  test("changes to the new version when it goes on sale, and marks it", async () => {
    // Version 2 already has prices in October, and version 1 still has some in December.
    const v2 = version("V2", 27, [NOVEMBER, null]).map((tariff) => ({
      ...tariff,
      provenance: { ...tariff.provenance, effective: { from: OCTOBER, to: null } }
    }));
    const v1 = version("V1", 25, [OCTOBER, NOVEMBER]);
    const other = steady(99, OCTOBER, null, { sourceId: "OTHER", name: "Another tariff" });
    await history.add("test", [...v2, ...v1, ...other], new Date("2026-12-01T06:00:00Z"));

    const { segments, versions } = await findSeries("2026-10-10T00:00:00Z", "2026-12-10T00:00:00Z");
    expect(
      segments.map(({ from, to, isVersionChange, tariff }) => [
        from,
        to,
        isVersionChange,
        tariff.sourceId
      ])
    ).toEqual([
      ["2026-10-10T00:00:00.000Z", NOVEMBER, false, "V1"],
      [NOVEMBER, "2026-12-10T00:00:00.000Z", true, "V2"]
    ]);
    expect(versions).toEqual([
      { sourceId: "V1", name: "Fixed 12m V1", soldFrom: OCTOBER, soldTo: NOVEMBER },
      { sourceId: "V2", name: "Fixed 12m V2", soldFrom: NOVEMBER, soldTo: null }
    ]);
    // Someone who stayed on version 1 can still find its price.
    expect(await findRate("2026-12-05T12:00:00Z", { sourceId: "V1" })).toBe(25);
  });

  test("uses the highest version if two went on sale together", async () => {
    const both = ["V9", "V10"].flatMap((id) => version(id, 25, [OCTOBER, null]));
    await history.add("test", both, new Date("2026-12-01T06:00:00Z"));
    const { segments } = await findSeries(OCTOBER, NOVEMBER);
    expect(segments.map(({ tariff }) => tariff.sourceId)).toEqual(["V10"]);
  });

  test("joins a tracker day by day, across a version change and a clock change", async () => {
    const days = Array.from({ length: 10 }, (_, index) => addDays("2026-10-20", index));
    const createDays = (sourceId: string, soldFrom: string, soldTo: string | null) =>
      days.flatMap((date) => {
        const [from, to] = [date, addDays(date, 1)].map((day) =>
          new Date(startOfUkDay(day)).toISOString()
        );
        return daily(date, from ?? "", to ?? "", 20).map((tariff) => ({
          ...tariff,
          sourceId,
          name: "Tracker",
          availability: { from: soldFrom, to: soldTo }
        }));
      });
    const change = "2026-10-23T23:00:00.000Z";
    const all = [
      ...createDays("T1", "2026-01-01T00:00:00Z", change),
      ...createDays("T2", change, null)
    ];
    await history.add("test", all, new Date("2026-10-20T06:00:00Z"));
    const { segments } = await findSeries(
      "2026-10-19T23:00:00Z",
      "2026-10-30T00:00:00Z",
      { rateType: "daily" },
      "tracker"
    );
    expect(segments).toHaveLength(10);
    for (const [index, { from }] of segments.entries()) {
      if (index > 0) expect(from).toBe(segments[index - 1]?.to);
    }
    expect(segments.filter(({ isVersionChange }) => isVersionChange)).toMatchObject([
      { from: change, tariff: { sourceId: "T2" } }
    ]);
  });

  test("leaves a gap where no price is stored", async () => {
    const flex = { name: "Flex", pricing: "variable", availability: null } as const;
    const early = steady(25, OCTOBER, "2026-10-10T00:00:00.000Z", flex);
    const late = steady(26, "2026-10-20T00:00:00.000Z", null, flex);
    await history.add("test", [...early, ...late], new Date("2026-10-25T06:00:00Z"));
    const { segments } = await findSeries(OCTOBER, NOVEMBER, {}, "flex");
    expect(segments.map(({ from, to }) => [from, to])).toEqual([
      [OCTOBER, "2026-10-10T00:00:00.000Z"],
      ["2026-10-20T00:00:00.000Z", NOVEMBER]
    ]);
  });
});

describe("backfill", () => {
  const now = new Date("2026-12-01T06:00:00Z");
  const JULY = "2026-06-30T23:00:00.000Z";
  const collect = (id: string, tariffs: readonly Tariff[] | Error): Collector => ({
    id,
    name: id,
    collect: () =>
      tariffs instanceof Error
        ? Promise.reject(tariffs)
        : Promise.resolve({ tariffs, excluded: [], failures: [] })
  });
  const run = (collectors: Collector[], log: (line: string) => void = () => undefined) =>
    runBackfill({ collectors, history, since: "2026-07-01", now, log });

  test("adds past prices, and does not touch stored or current ones", async () => {
    await history.add("test", steady(25, OCTOBER, null), now);
    const past = steady(22, JULY, OCTOBER);
    await run([collect("test", [...past, ...steady(99, OCTOBER, null)])]);
    expect(await findRate("2026-08-01T12:00:00Z")).toBe(22);
    expect(await findRate("2026-11-01T12:00:00Z")).toBe(25);

    await run([collect("test", steady(23, JULY, OCTOBER))]);
    expect(await findRate("2026-08-01T12:00:00Z")).toBe(22);
    // The next refresh keeps them.
    await history.add("test", steady(25, OCTOBER, null), now);
    expect(await findRate("2026-08-01T12:00:00Z")).toBe(22);
  });

  test("keeps the open-ended price of a version that is no longer sold", async () => {
    const availability = { from: JULY, to: "2026-10-05T23:00:00Z" };
    await run([collect("test", steady(24, JULY, null, { availability }))]);
    expect(await find("2026-11-01T12:00:00Z")).toMatchObject({ unlistedOn: "2026-10-06" });
    const file = await readAll();
    await history.add("test", steady(30, OCTOBER, null, { sourceId: "OTHER" }), now);
    expect(await readAll()).toMatchObject(file);
  });

  test("keeps an old version that the source still lists without an end", async () => {
    const old = steady(24, JULY, null, { sourceId: "V1" });
    const current = steady(25, JULY, null, { sourceId: "V2" });
    const collector: Collector = {
      id: "test",
      name: "test",
      collect: () =>
        Promise.resolve({
          tariffs: [...old, ...current],
          excluded: [],
          failures: [],
          replaced: new Set(["V1"])
        })
    };
    await run([collector]);
    const at = "2026-11-01T12:00:00Z";
    expect(await find(at, { sourceId: "V1" })).toMatchObject({ unlistedOn: "2026-12-01" });
    expect(await find(at, { sourceId: "V2" })).toBeNull();
  });

  test("asks only the chosen source for one tariff", async () => {
    const requests: unknown[] = [];
    const create = (id: string): Collector => ({
      id,
      name: id,
      collect: (request) => {
        requests.push([id, request]);
        return Promise.resolve({ tariffs: [], excluded: [], failures: [] });
      }
    });
    const start = (tariff: string) =>
      runBackfill({
        collectors: [create("a"), create("b")],
        history,
        since: "2026-07-01",
        tariff,
        now,
        log: () => undefined
      });
    await expect(start("b/flex")).rejects.toThrow("Every source failed");
    expect(requests).toEqual([["b", { since: "2026-07-01", family: "flex" }]]);
    await expect(start("flex")).rejects.toThrow("such as octopus/octopus-tracker");
  });

  test("leaves out impossible prices and sources that fail", async () => {
    const lines: string[] = [];
    const bad = steady(2500, JULY, OCTOBER, { sourceId: "BAD" });
    await run(
      [
        collect("down", new Error("HTTP 503")),
        collect("test", [...bad, ...steady(22, JULY, OCTOBER)])
      ],
      (line) => lines.push(line)
    );
    expect(await findRate("2026-08-01T12:00:00Z")).toBe(22);
    expect(await findRate("2026-08-01T12:00:00Z", { sourceId: "BAD" })).toBeNull();
    expect(lines.join("\n")).toMatch(/down: nothing was added[^]*Not added: BAD/);
    await expect(run([collect("down", new Error("HTTP 503"))])).rejects.toThrow("Every source");
  });
});
