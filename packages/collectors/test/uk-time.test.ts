import { expect, test } from "vitest";
import { addDays, startOfUkDay, toUkTime } from "../src/uk-time.ts";

test.each([
  ["2026-12-24", "2026-12-24T00:00:00.000Z"],
  ["2026-07-15", "2026-07-14T23:00:00.000Z"],
  ["2026-03-29", "2026-03-29T00:00:00.000Z"],
  ["2026-03-30", "2026-03-29T23:00:00.000Z"],
  ["2026-10-25", "2026-10-24T23:00:00.000Z"],
  ["2026-10-26", "2026-10-26T00:00:00.000Z"]
])("%s starts at %s", (date, instant) => {
  expect(new Date(startOfUkDay(date)).toISOString()).toBe(instant);
  expect(toUkTime(Date.parse(instant))).toEqual({ date, time: "00:00" });
});

test("adds days across a month and a clock change", () => {
  expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
});
