import { expect, test } from "vitest";
import { formatPence, formatUkTime, pickPrice } from "../src/lib/format.ts";
import { isStale } from "../src/lib/freshness.ts";
import { pagePath } from "../src/lib/site.ts";

test("shows UK time in winter and summer", () => {
  expect(formatUkTime("2026-12-25T14:05:00Z")).toBe("25 Dec 2026, 14:05");
  expect(formatUkTime("2026-07-01T23:30:00Z")).toBe("2 Jul 2026, 00:30");
});

test.each([
  [24.6225, "24.62p"],
  [24.615, "24.62p"],
  [-24.615, "−24.62p"],
  [26.145, "26.15p"],
  [1.005, "1.01p"],
  [24.6149, "24.61p"],
  [100, "100.00p"],
  [-1.2, "−1.20p"],
  [-0.001, "0.00p"]
])("shows %d pence as %s", (pence, text) => {
  expect(formatPence(pence)).toBe(text);
});

test("labels the figure that the source gave instead of working out VAT", () => {
  const both = { excVat: 20, incVat: 21 };
  expect(pickPrice(both, "included")).toEqual({ pence: 21, vat: "included" });
  expect(pickPrice(both, "excluded")).toEqual({ pence: 20, vat: "excluded" });
  expect(pickPrice({ excVat: 20, incVat: null }, "included")).toEqual({
    pence: 20,
    vat: "excluded"
  });
  expect(pickPrice({ excVat: null, incVat: 21 }, "excluded")).toEqual({
    pence: 21,
    vat: "included"
  });
});

test("a rate is out of date once a daily refresh was missed", () => {
  const checkedAt = "2026-12-25T06:00:00Z";
  expect(isStale(checkedAt, new Date("2026-12-26T18:00:00Z"))).toBe(false);
  expect(isStale(checkedAt, new Date("2026-12-26T18:00:01Z"))).toBe(true);
});

test("page addresses include the folder that the site is in", () => {
  expect(pagePath("", "/tariff-beacon")).toBe("/tariff-beacon/");
  expect(pagePath("about/", "/tariff-beacon/")).toBe("/tariff-beacon/about/");
  expect(pagePath("about/", "/")).toBe("/about/");
});
