import { expect, test } from "vitest";
import { findReplaced } from "../../src/kraken/versions.ts";
import { product } from "../product.ts";

const now = new Date("2026-12-24T12:00:00Z");
const listed = (...codes: string[]) => codes.map((code) => ({ ...product, code }));
const replaced = (products: ReturnType<typeof listed>) => [...findReplaced(products, now).keys()];

test("keeps only the highest version, and says which one it is", () => {
  const reasons = findReplaced(listed("DRIVE_V9", "DRIVE_V38", "DRIVE_V10"), now);
  expect([...reasons]).toEqual([
    ["DRIVE_V9", "The current version is DRIVE_V38"],
    ["DRIVE_V10", "The current version is DRIVE_V38"]
  ]);
});

test("compares each part of a version as a number", () => {
  expect(replaced(listed("SMART_V7_9", "SMART_V7_10", "SMART_V8"))).toEqual([
    "SMART_V7_9",
    "SMART_V7_10"
  ]);
  expect(replaced(listed("SAVER_V47_1", "SAVER_V47"))).toEqual(["SAVER_V47"]);
});

test("does not mix different tariffs", () => {
  const codes = ["DRIVE_V38", "DRIVE_GAS_V37", "DRIVE_12M_V2", "DRIVE_24M_V1", "FLEX"];
  expect(replaced(listed(...codes))).toEqual([]);
});

test("a version that is not on sale does not replace one that is", () => {
  const products = [
    ...listed("DRIVE_V38"),
    { ...product, code: "DRIVE_V39", availableFrom: "2027-01-05T00:00:00Z" },
    { ...product, code: "DRIVE_V40", availableTo: "2026-12-20T00:00:00Z" }
  ];
  expect(replaced(products)).toEqual(["DRIVE_V39", "DRIVE_V40"]);
});
