import { describe, expect, test } from "vitest";
import { eonNextSource } from "../src/eon-next.ts";
import type { KrakenProduct } from "../src/kraken/index.ts";
import { product } from "./product.ts";

const getDetails = (changes: Partial<KrakenProduct>) =>
  eonNextSource.getDetails?.({ ...product, ...changes });

test("keeps Sainsbury's Energy apart from E.ON Next", () => {
  expect(eonNextSource.brands.SAINSBURYS?.id).toBe("sainsburys-energy");
  expect(eonNextSource.supplier.id).toBe("eon-next");
});

test("leaves out the product used to move customers between systems", () => {
  const brand = "SMART_NEW_CONNECTIONS";
  expect(eonNextSource.getExclusion({ ...product, brand })).toContain("moving customers");
  expect(eonNextSource.getExclusion({ ...product, brand: "EON_NEXT" })).toBeNull();
});

test.each([
  ["NEXT_DRIVE_FIXED_GAS_V38", "NEXT_DRIVE_FIXED_V38"],
  ["NEXT_DRIVE_SMART_GAS_V8_1", "NEXT_DRIVE_SMART_V8_1"],
  ["NEXT_SMART_SAVER_FIXED_12M_GAS_V57", "NEXT_SMART_SAVER_FIXED_12M_V57"],
  ["NEXT_FIXED_12M_V174", "NEXT_FIXED_12M_V174"]
])("pairs %s with %s", (code, offerId) => {
  expect(getDetails({ code })?.offerId).toBe(offerId);
});

test.each([
  ["You'll need to pay by monthly Direct Debit.", true],
  ["Payment is by Direct Debit only.", true],
  ["A 12-month tariff with a £50 exit fee, payable by Direct Debit.", true],
  [
    "Paying by Direct Debit gives you cheaper prices than if you pay when you receive your bill.",
    false
  ]
])("reads the payment method from: %s", (description, expected) => {
  const code = "NEXT_DRIVE_FIXED_V38";
  expect(getDetails({ code, description })?.isDirectDebitOnly).toBe(expected);
});

describe("eligibility", () => {
  test("tells connected and non-connected Next Drive Smart apart", () => {
    const notes = (code: string) => getDetails({ code })?.eligibility?.notes;
    expect(notes("NEXT_DRIVE_SMART_V8_1")).toContain("compatible car");
    expect(notes("NEXT_DRIVE_SMART_NON_CONNECTED_V8_1")).toContain("not connected");
  });

  test.each(["NEXT_SECURE_FIXED_12M_V110", "NEXT_LOWER_DAILY_FIXED_24M_V89"])(
    "flags %s, which only the website says is limited",
    (code) => {
      expect(getDetails({ code })?.eligibility?.notes).toContain("considers eligible");
    }
  );

  test("is null when the description has no limits", () => {
    expect(getDetails({ code: "NEXT_FLEX" })?.eligibility).toBeNull();
  });

  test("fails for a new limited tariff that has no rule", () => {
    const description = "To be eligible you must own a boat";
    expect(() => getDetails({ code: "NEXT_BOAT_V1", description })).toThrow("eligibility rule");
  });
});
