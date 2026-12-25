import type { Tariff } from "@tariff-beacon/schema";
import { expect, test } from "vitest";
import { getFamilyId } from "../../src/history/families.ts";

const months = (count: number): Tariff["contract"] => ({ type: "months", months: count });

// Real names from the supplier APIs in 2024 to 2026.
test.each<[string, Tariff["pricing"], Tariff["contract"], string]>([
  ["Octopus Tracker", "variable", months(12), "octopus-tracker"],
  ["Next Drive Smart V8.1", "fixed", months(12), "next-drive-smart-12m"],
  ["Next Smart Saver Fixed 12M V57", "fixed", months(12), "next-smart-saver-fixed-12m"],
  ["Next Smart Saver Fixed 12m v31", "fixed", months(12), "next-smart-saver-fixed-12m"],
  ["Simply Fixed Jan28v2", "fixed", null, "simply-fixed-jan28"],
  ["Octopus 12M Fixed December 2024 v1", "fixed", months(12), "octopus-12m-fixed"],
  ["Intelligent Octopus Go", "variable", { type: "none" }, "intelligent-octopus-go"],
  ["Intelligent Octopus Go Max", "variable", { type: "none" }, "intelligent-octopus-go-max"],
  ["Sainsbury's Standard Variable", "variable", null, "sainsburys-standard-variable"],
  // The same name was used for two contract lengths.
  ["Co-op Community Power", "fixed", months(10), "co-op-community-power-10m"],
  ["Co-op Community Power", "fixed", months(12), "co-op-community-power-12m"]
])("%s (%s) is one tariff in all its versions", (name, pricing, contract, id) => {
  expect(getFamilyId({ name, pricing, contract })).toBe(id);
});
