import { expect, test } from "vitest";
import { collectors } from "../src/index.ts";

test("collector ids are unique", () => {
  const ids = collectors.map((collector) => collector.id);
  expect(new Set(ids).size).toBe(ids.length);
});
