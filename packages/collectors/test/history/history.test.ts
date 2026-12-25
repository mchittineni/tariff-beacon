import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Tariff } from "@tariff-beacon/schema";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Collector } from "../../src/collector.ts";
import { runBackfill } from "../../src/history/backfill.ts";
import { createHistoryStore, type HistoryStore } from "../../src/history/store.ts";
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
