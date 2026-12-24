import type { Price, RegionCode } from "@tariff-beacon/schema";
import { describe, expect, test } from "vitest";
import webTables from "../fixtures/ofgem-web-tables.json" with { type: "json" };
import {
  capPeriods,
  findCapPeriod,
  getCapRate,
  type CapMeter,
  type CapPaymentMethod
} from "../src/index.ts";

type Table = Record<CapPaymentMethod, Record<CapMeter, number[]>>;
type RegionTable = Record<CapPaymentMethod, Record<CapMeter, Record<RegionCode, number[]>>>;
const averages: Record<string, Table> = webTables.averages;
const regions: Record<string, RegionTable> = webTables.regions;

const METERS = ["electricity", "electricity-multi-rate", "gas"] as const;
const PAYMENT_METHODS = ["direct-debit", "standard-credit", "prepayment"] as const;
const REGIONS = Object.keys(capPeriods[0]?.limits["direct-debit"].gas ?? {}) as RegionCode[];

const incVat = ({ incVat: value }: Price) => value ?? NaN;

function getRates(date: string, paymentMethod: CapPaymentMethod, meter: CapMeter) {
  return REGIONS.map((region) => {
    const rate = getCapRate({ region, meter, paymentMethod, date });
    if (!rate) throw new Error(`No cap for ${date}`);
    return { region, standing: incVat(rate.standingCharge), unit: incVat(rate.unitRate) };
  });
}

const tables = PAYMENT_METHODS.flatMap((method) => METERS.map((meter) => [method, meter] as const));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Ofgem rounds to 0.01p. The PDF is in whole pence a year, which adds a very small difference. */
const TOLERANCE = 0.0056;

describe.each(capPeriods.map(({ firstDay }) => firstDay))("the cap from %s", (firstDay) => {
  test.each(tables)("matches Ofgem's published averages: %s, %s", (method, meter) => {
    const published = averages[firstDay]?.[method][meter];
    if (!published) throw new Error("Add Ofgem's averages for this period. See the README.");
    const rates = getRates(firstDay, method, meter);
    const [standing = NaN, unit = NaN] = published;
    expect(Math.abs(mean(rates.map((rate) => rate.standing)) - standing)).toBeLessThan(TOLERANCE);
    expect(Math.abs(mean(rates.map((rate) => rate.unit)) - unit)).toBeLessThan(TOLERANCE);
  });
});

describe.each(Object.entries(regions))("every region from %s", (firstDay, table) => {
  test.each(tables)("matches Ofgem's web tables: %s, %s", (method, meter) => {
    for (const { region, standing, unit } of getRates(firstDay, method, meter)) {
      const [webStanding = NaN, webUnit = NaN] = table[method][meter][region];
      expect(Math.abs(standing - webStanding), region).toBeLessThan(TOLERANCE);
      expect(Math.abs(unit - webUnit), region).toBeLessThan(TOLERANCE);
    }
  });
});

describe("dates", () => {
  const getUnitRate = (date: string) =>
    getCapRate({ region: "_C", meter: "electricity", paymentMethod: "direct-debit", date });

  test("switches on the first day of the new cap", () => {
    expect(getUnitRate("2026-12-31")?.unitRate.incVat).toBeCloseTo(26.595, 2);
    expect(getUnitRate("2027-01-01")?.unitRate.incVat).toBeCloseTo(33.078, 2);
  });

  test("is null outside the loaded periods", () => {
    expect(findCapPeriod("2026-09-30")).toBeNull();
    const last = capPeriods.at(-1);
    expect(findCapPeriod("2099-01-01")).toBeNull();
    expect(findCapPeriod(last?.lastDay ?? "")).toBe(last);
  });
});

test("adds VAT to gas but not to electricity", () => {
  const query = { region: "_C", paymentMethod: "direct-debit", date: "2027-01-01" } as const;
  const gas = getCapRate({ ...query, meter: "gas" })?.unitRate;
  expect(gas).toEqual({ excVat: 10.6071, incVat: 11.1374 });
  const electricity = getCapRate({ ...query, meter: "electricity" })?.unitRate;
  expect(electricity?.incVat).toBe(electricity?.excVat);
});
