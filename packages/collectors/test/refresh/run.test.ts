import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Collector } from "../../src/collector.ts";
import { runRefresh } from "../../src/refresh/run.ts";
import { createStore } from "../../src/refresh/store.ts";
import { loadFixture } from "../load-fixture.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "tariff-beacon-"));
});
afterEach(() => rm(folder, { recursive: true }));

const tariffs = loadFixture("single");
const createCollector = (id: string) => ({
  id,
  name: id,
  collect: vi.fn<Collector["collect"]>(() =>
    Promise.resolve({ tariffs, excluded: [], failures: [] })
  )
});
const run = (collectors: readonly Collector[], isNextDay = false) =>
  runRefresh({
    collectors,
    store: createStore(folder),
    isNextDay,
    getNow: () => new Date("2026-12-24T17:20:00Z"),
    log: () => undefined
  });

test.each(["{", '[{"schemaVersion": 0}]'])(
  "a data file that cannot be read (%s) stops only its own source",
  async (text) => {
    const file = join(folder, "tariffs", "bad.json");
    await mkdir(join(folder, "tariffs"));
    await writeFile(file, text);
    const bad = createCollector("bad");

    await run([bad, createCollector("good")]);
    const store = createStore(folder);
    expect(await store.readTariffs("good")).toEqual(tariffs);
    expect((await store.readStatus()).sources).toMatchObject({
      good: { isStale: false, attention: [] },
      bad: { isStale: true, attention: [{ product: null }] }
    });
    expect(bad.collect).not.toHaveBeenCalled();
    expect(await readFile(file, "utf8")).toBe(text);
  }
);

test("a history file that cannot be read stops only its own source", async () => {
  const products = join(folder, "history", "bad", "products");
  await mkdir(products, { recursive: true });
  await writeFile(join(products, "OLD.json"), "{");
  await run([createCollector("bad"), createCollector("good")]);
  const store = createStore(folder);
  expect(await store.readTariffs("bad")).toEqual([]);
  expect(await store.readTariffs("good")).toEqual(tariffs);
  expect((await store.readStatus()).sources).toMatchObject({
    good: { isStale: false },
    bad: { isStale: true, lastSuccessAt: null }
  });
});

test("a failed next-day request leaves the status alone", async () => {
  const collector = createCollector("good");
  const daily = loadFixture("daily").map((tariff) => ({
    ...tariff,
    provenance: {
      ...tariff.provenance,
      effective: { from: "2026-12-24T00:00:00Z", to: "2026-12-25T00:00:00Z" }
    }
  }));
  collector.collect.mockResolvedValueOnce({ tariffs: daily, excluded: [], failures: [] });
  const before = await run([collector]);
  collector.collect.mockRejectedValueOnce(new Error("HTTP 503"));
  expect(await run([collector], true)).toEqual(before);
  expect(collector.collect).toHaveBeenCalledTimes(2);
});
