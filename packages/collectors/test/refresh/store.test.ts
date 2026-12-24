import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createReport } from "../../src/refresh/report.ts";
import type { Status } from "../../src/refresh/status.ts";
import { createStore } from "../../src/refresh/store.ts";
import { loadFixture } from "../load-fixture.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "tariff-beacon-"));
});
afterEach(() => rm(folder, { recursive: true }));

const instant = "2026-12-24T05:40:00.000Z";
const status: Status = {
  sources: {
    good: {
      name: "Good",
      lastAttemptAt: instant,
      lastSuccessAt: instant,
      isStale: false,
      attention: []
    },
    bad: {
      name: "Bad",
      lastAttemptAt: instant,
      lastSuccessAt: null,
      isStale: true,
      attention: [{ product: null, since: instant, messages: ["Hello `@someone`\n# Title"] }]
    }
  }
};

test("starts empty, then returns what was saved", async () => {
  const store = createStore(folder);
  expect(await store.readTariffs("test")).toEqual([]);
  expect(await store.readStatus()).toEqual({ sources: {} });

  const tariffs = loadFixture("time-of-use");
  await store.writeTariffs("test", tariffs);
  await store.writeStatus(status);
  expect(await store.readTariffs("test")).toEqual(tariffs);
  expect(await store.readStatus()).toEqual(status);
});

test("saves the same text whatever the order, with one record on each line", async () => {
  const store = createStore(folder);
  const file = join(folder, "tariffs", "test.json");
  const tariffs = loadFixture("single");
  await store.writeTariffs("test", tariffs);
  const text = await readFile(file, "utf8");
  await store.writeTariffs("test", tariffs.toReversed());
  expect(await readFile(file, "utf8")).toBe(text);
  expect(text.trimEnd().split("\n")).toHaveLength(tariffs.length + 2);
});

test("a damaged file is an error, not an empty start", async () => {
  await writeFile(join(folder, "status.json"), "{");
  await expect(createStore(folder).readStatus()).rejects.toThrow(SyntaxError);
});

test("the report lists only problems, and supplier text cannot add Markdown", () => {
  const report = createReport(status);
  expect(report).toContain("## Bad");
  expect(report).toContain("Last success: never");
  expect(report).toContain("  - `Hello  @someone # Title`");
  expect(report).not.toContain("Good");
  expect(createReport({ sources: {} })).toBe("");
});
