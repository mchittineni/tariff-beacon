import type { Tariff } from "@tariff-beacon/schema";
import { describe, expect, test, vi } from "vitest";
import type { Collector, CollectorResult } from "../../src/collector.ts";
import { findWaiting, refreshAll, refreshNextDay } from "../../src/refresh/refresh.ts";
import type { SourceStatus } from "../../src/refresh/status.ts";
import { loadFixture } from "../load-fixture.ts";

const MORNING = new Date("2026-12-24T05:40:00Z");
const EVENING = new Date("2026-12-24T17:20:00Z");
const YESTERDAY = "2026-12-23T05:40:00.000Z";
const options = { approvals: [] };
const price = (value: number) => ({ excVat: value, incVat: value });

const okStatus: SourceStatus = {
  name: "Test",
  lastAttemptAt: YESTERDAY,
  lastSuccessAt: YESTERDAY,
  isStale: false,
  attention: []
};

function createCollector(result: Partial<CollectorResult> | Error) {
  const collect = vi.fn<Collector["collect"]>(() =>
    result instanceof Error
      ? Promise.reject(result)
      : Promise.resolve({ tariffs: [], excluded: [], failures: [], ...result })
  );
  return { id: "test", name: "Test", collect };
}

const fetchedAt = (tariffs: readonly Tariff[], time: string) =>
  tariffs.map((tariff) => ({ ...tariff, provenance: { ...tariff.provenance, fetchedAt: time } }));

/** A daily tariff with a price for one UK day. */
const forDay = (from: string, to: string, change: Partial<Tariff> = {}) =>
  loadFixture("daily", { sourceId: "TRACKER", ...change }).map((tariff) => ({
    ...tariff,
    provenance: { ...tariff.provenance, effective: { from, to } }
  }));
const today = forDay("2026-12-24T00:00:00Z", "2026-12-25T00:00:00Z");
const tomorrow = forDay("2026-12-25T00:00:00Z", "2026-12-26T00:00:00Z");
const steady = loadFixture("single", { sourceId: "FLEX" });

describe("a full refresh", () => {
  test("records when it last succeeded", async () => {
    const collector = createCollector({ tariffs: steady });
    const result = await refreshAll(collector, { tariffs: [], status: null }, MORNING, options);
    expect(result.tariffs).toEqual(steady);
    expect(result.status).toEqual({
      ...okStatus,
      lastAttemptAt: MORNING.toISOString(),
      lastSuccessAt: MORNING.toISOString()
    });
  });

  test("keeps the last good data and marks it as stale if the source fails", async () => {
    const collector = createCollector(new Error("HTTP 503"));
    const state = { tariffs: steady, status: okStatus };
    const result = await refreshAll(collector, state, MORNING, options);
    expect(result.tariffs).toEqual(steady);
    expect(result.status).toMatchObject({
      isStale: true,
      lastAttemptAt: MORNING.toISOString(),
      lastSuccessAt: YESTERDAY,
      attention: [{ product: null, since: MORNING.toISOString(), messages: ["HTTP 503"] }]
    });
  });

  test("marks the source as stale if most products are missing", async () => {
    const tariffs = [...steady, ...loadFixture("single", { sourceId: "OTHER" })];
    const collector = createCollector({ tariffs: steady });
    const result = await refreshAll(collector, { tariffs, status: okStatus }, MORNING, options);
    expect(result.status).toMatchObject({ isStale: true, lastSuccessAt: YESTERDAY });
    expect(result.tariffs).toHaveLength(tariffs.length);
  });

  test("one bad product does not make the source stale, and keeps its first date", async () => {
    const attention = [{ product: "BAD", since: YESTERDAY, messages: ["Old message"] }];
    const collector = createCollector({
      tariffs: steady,
      failures: [{ code: "BAD", error: new Error("No current price") }]
    });
    const state = { tariffs: steady, status: { ...okStatus, attention } };
    const { status } = await refreshAll(collector, state, MORNING, options);
    expect(status).toMatchObject({
      isStale: false,
      lastSuccessAt: MORNING.toISOString(),
      attention: [{ product: "BAD", since: YESTERDAY, messages: ["No current price"] }]
    });
  });

  test("clears a problem once it is fixed", async () => {
    const attention = [{ product: null, since: YESTERDAY, messages: ["HTTP 503"] }];
    const state = { tariffs: steady, status: { ...okStatus, isStale: true, attention } };
    const { status } = await refreshAll(
      createCollector({ tariffs: steady }),
      state,
      MORNING,
      options
    );
    expect(status).toMatchObject({ isStale: false, attention: [] });
  });

  test("changes only the records whose prices changed", async () => {
    const old = fetchedAt(steady, YESTERDAY);
    const latest = fetchedAt(steady, MORNING.toISOString()).map((tariff) =>
      tariff.region === "_C" ? { ...tariff, standingCharge: price(42) } : tariff
    );
    const collector = createCollector({ tariffs: latest });
    const { tariffs } = await refreshAll(
      collector,
      { tariffs: old, status: null },
      MORNING,
      options
    );
    const changed = tariffs.filter(({ provenance }) => provenance.fetchedAt !== YESTERDAY);
    expect(changed.map(({ region }) => region)).toEqual(["_C"]);
  });
});

describe("waiting for tomorrow's prices", () => {
  test("starts at 16:00 UK time, in winter and in summer", () => {
    expect(findWaiting(today, new Date("2026-12-24T15:59:00Z")).size).toBe(0);
    expect(findWaiting(today, new Date("2026-12-24T16:00:00Z"))).toEqual(new Set(["TRACKER"]));

    const summer = forDay("2026-07-14T23:00:00Z", "2026-07-15T23:00:00Z");
    expect(findWaiting(summer, new Date("2026-07-15T14:59:00Z")).size).toBe(0);
    expect(findWaiting(summer, new Date("2026-07-15T15:00:00Z")).size).toBe(1);
  });

  test("is over once tomorrow is there, even without its last hour", () => {
    expect(findWaiting([...today, ...tomorrow], EVENING).size).toBe(0);
    const short = forDay("2026-12-25T00:00:00Z", "2026-12-25T23:00:00Z");
    expect(findWaiting([...today, ...short], EVENING).size).toBe(0);
  });

  test("continues if one region or fuel is late", () => {
    const partly = tomorrow.filter(({ region }) => region !== "_C");
    expect(findWaiting([...today, ...partly], EVENING).size).toBe(1);
    const gas = forDay("2026-12-24T00:00:00Z", "2026-12-25T00:00:00Z", { fuel: "gas" });
    expect(findWaiting([...today, ...tomorrow, ...gas], EVENING).size).toBe(1);
  });

  test("works across the clock change", () => {
    const now = new Date("2026-10-24T17:00:00Z");
    const saturday = forDay("2026-10-23T23:00:00Z", "2026-10-24T23:00:00Z");
    const longSunday = forDay("2026-10-24T23:00:00Z", "2026-10-26T00:00:00Z");
    expect(findWaiting(saturday, now).size).toBe(1);
    expect(findWaiting([...saturday, ...longSunday], now).size).toBe(0);
  });

  test("ignores tariffs whose prices are not set each day", () => {
    expect(findWaiting(steady, EVENING).size).toBe(0);
  });
});

describe("a next-day refresh", () => {
  const attention = [{ product: "BAD", since: YESTERDAY, messages: ["No current price"] }];
  const state = { tariffs: [...steady, ...today], status: { ...okStatus, attention } };

  test("collects only what is missing and leaves the rest alone", async () => {
    const collector = createCollector({ tariffs: [...today, ...tomorrow] });
    const result = await refreshNextDay(collector, state, EVENING, options);
    expect(collector.collect).toHaveBeenCalledExactlyOnceWith({ products: new Set(["TRACKER"]) });
    expect(result?.tariffs).toEqual([...steady, ...today, ...tomorrow]);
    expect(result?.status).toEqual({ ...state.status, lastAttemptAt: EVENING.toISOString() });
  });

  test("makes no requests if nothing is missing, or before the first full refresh", async () => {
    const collector = createCollector({});
    const done = { ...state, tariffs: [...today, ...tomorrow] };
    expect(await refreshNextDay(collector, done, EVENING, options)).toBeNull();
    expect(await refreshNextDay(collector, { ...state, status: null }, EVENING)).toBeNull();
    expect(collector.collect).not.toHaveBeenCalled();
  });

  test("holds back suspicious prices", async () => {
    const bad = tomorrow.map((tariff): Tariff => ({
      ...tariff,
      rates: { type: "daily", startsOn: "2026-12-25", rates: [price(2581)] }
    }));
    const collector = createCollector({ tariffs: [...today, ...bad] });
    const result = await refreshNextDay(collector, state, EVENING, options);
    expect(result?.tariffs).toEqual(state.tariffs);
    expect(result?.status.attention.map(({ product }) => product)).toEqual(["BAD", "TRACKER"]);
  });

  test("changes nothing if the source fails", async () => {
    const failed = refreshNextDay(createCollector(new Error("HTTP 503")), state, EVENING, options);
    await expect(failed).rejects.toThrow("HTTP 503");
  });

  test("one failure does not lose the others' prices or hide its reason", async () => {
    const other = { sourceId: "OTHER" };
    const oldOther = today.map((tariff) => ({ ...tariff, ...other }));
    const collector = createCollector({
      tariffs: [...today, ...tomorrow],
      failures: [{ code: "OTHER", error: new Error("HTTP 503") }]
    });
    const both = { tariffs: [...today, ...oldOther], status: okStatus };
    const result = await refreshNextDay(collector, both, EVENING, options);
    expect(result?.tariffs).toEqual([...today, ...tomorrow, ...oldOther]);
    expect(result?.status).toMatchObject({
      isStale: false,
      attention: [{ product: "OTHER", messages: ["HTTP 503"] }]
    });
  });

  test("keeps today's prices for a product that is not listed", async () => {
    const result = await refreshNextDay(createCollector({}), state, EVENING, options);
    expect(result?.tariffs).toEqual(state.tariffs);
    // An empty partial result is normal here, so it must not add a whole-source
    // (product: null) attention entry; the pre-existing BAD entry stays as it was.
    expect(result?.status.attention).toEqual(attention);
  });
});
