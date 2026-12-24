import { describe, expect, test } from "vitest";
import { edfSource } from "../src/edf.ts";
import type { KrakenProduct } from "../src/kraken/index.ts";

const product: KrakenProduct = {
  code: "EDF_SIMPLY_FIXED_JAN2028_V2",
  brand: "EDF",
  displayName: "Simply Fixed Jan28v2",
  fullName: "Simply Fixed Jan28v2",
  description: "",
  direction: "import",
  isVariable: false,
  isTracker: false,
  isPrepay: false,
  isBusiness: false,
  isRestricted: false,
  term: null,
  availableFrom: "2026-12-11T00:00:00Z",
  availableTo: null
};
const getDetails = (changes: Partial<KrakenProduct>) =>
  edfSource.getDetails?.({ ...product, ...changes });

describe("exclusions", () => {
  test.each([
    ["EDF_FPD_12M_TEST_DO_NOT_USE_HH", "FPD 12m Test Do Not Use"],
    ["EDF_FREEPHASE_DYNAMIC_12M_HH", "FreePhase Dynamic 12m TEST"],
    ["EDF_DO_NOT_USE", "Simply Fixed"]
  ])("leaves out the test product %s", (code, displayName) => {
    expect(edfSource.getExclusion({ ...product, code, displayName })).toBe("Test product");
  });

  test("keeps a normal product", () => {
    expect(edfSource.getExclusion(product)).toBeNull();
  });
});

describe("details", () => {
  test.each([
    ["<li>Price certainty until 31 January 2028</li>", "2028-01-31"],
    ["Price certainty until 1 June 2028 £75 Exit fee", "2028-06-01"]
  ])("reads the end date from %s", (description, endsOn) => {
    expect(getDetails({ description })?.contract).toEqual({ type: "end-date", endsOn });
  });

  test("does not guess an end date from the name", () => {
    expect(getDetails({})).toEqual({ eligibility: null });
  });

  test("corrects trackers that EDF marks as fixed", () => {
    expect(getDetails({ displayName: "Simply Tracker Jan28" })?.pricing).toBe("variable");
  });

  test.each([
    ["EDF_ENGAGE_EV_FIX_18M_V5_HH", "Engage EV Employee 18m v5", "Employee offer"],
    ["EDF_PODPOINT_EV_FIX_POWER_18M_V5_HH", "Pod Power 18m v5", "Pod charger"],
    ["EDF_HEAT_PUMP_AND_SAVE_TRACKER_HH", "Heat Pump & Save Tracker", "Ideal Heat Pump"]
  ])("flags %s as limited to certain customers", (code, displayName, notes) => {
    expect(getDetails({ code, displayName })?.eligibility?.notes).toContain(notes);
  });

  test("fails for a new tariff that looks limited but is not listed", () => {
    expect(() => getDetails({ description: "Exclusive to our partners" })).toThrow("RESTRICTED");
  });
});
