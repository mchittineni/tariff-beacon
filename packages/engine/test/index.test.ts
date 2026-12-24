import { expect, test } from "vitest";
import { standingChargeCost } from "../src/index.ts";

test("multiplies the daily charge by the number of days", () => {
  expect(standingChargeCost(54.77, 365)).toBeCloseTo(19991.05);
  expect(standingChargeCost(54.77, 0)).toBe(0);
});

test("rejects values that would give a misleading cost", () => {
  expect(() => standingChargeCost(Number.NaN, 365)).toThrow(RangeError);
  expect(() => standingChargeCost(54.77, -1)).toThrow(RangeError);
  expect(() => standingChargeCost(54.77, 1.5)).toThrow(RangeError);
});
