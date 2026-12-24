import type { Price, RegionCode } from "@tariff-beacon/schema";
import type { CapMeter, CapPaymentMethod, CapPeriod } from "./period-schema.ts";
import { capPeriods } from "./periods.ts";

export interface CapQuery {
  readonly region: RegionCode;
  readonly meter: CapMeter;
  readonly paymentMethod: CapPaymentMethod;
  /** A UK date, such as 2027-01-01. */
  readonly date: string;
}

export interface CapRate {
  /** Pence per day. */
  readonly standingCharge: Price;
  /**
   * Pence per kWh. For a multi-rate meter this is one average over all hours, because Ofgem does
   * not cap day and night prices separately. Never show it as a day or a night price.
   */
  readonly unitRate: Price;
  readonly period: Pick<CapPeriod, "firstDay" | "lastDay" | "url">;
}

function toPrice(pence: number, vatPercent: number): Price {
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  return { excVat: round(pence), incVat: round(pence * (1 + vatPercent / 100)) };
}

/** Finds the cap period for a UK date, or null if it is not loaded. */
export function findCapPeriod(date: string, periods = capPeriods): CapPeriod | null {
  return periods.find(({ firstDay, lastDay }) => firstDay <= date && date <= lastDay) ?? null;
}

/**
 * Works out the capped rates. Ofgem sets yearly limits in pounds, for no use and for typical use.
 * The standing charge is the first, and the unit rate is the difference between them.
 */
export function getCapRate(query: CapQuery, periods = capPeriods): CapRate | null {
  const period = findCapPeriod(query.date, periods);
  if (!period) return null;
  const { firstDay, lastDay, url } = period;
  const { noUse, typicalUse } = period.limits[query.paymentMethod][query.meter][query.region];
  const vat = query.meter === "gas" ? period.vatPercent.gas : period.vatPercent.electricity;
  return {
    standingCharge: toPrice((noUse * 100) / 365, vat),
    unitRate: toPrice(((typicalUse - noUse) * 100) / period.typicalUseKwh[query.meter], vat),
    period: { firstDay, lastDay, url }
  };
}
