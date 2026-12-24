import { expect, test } from "vitest";
import { capPeriods } from "../src/periods.ts";
import { findDueCap } from "../src/reminder.ts";

const periods = capPeriods.filter(({ firstDay }) => firstDay <= "2027-01-01");

test.each([
  ["2026-12-24", null],
  ["2027-02-24", null],
  ["2027-02-25", "2027-04-01"],
  ["2027-04-15", "2027-04-01"]
])("on %s the missing cap is %s", (today, due) => {
  expect(findDueCap(today, periods)).toBe(due);
});
