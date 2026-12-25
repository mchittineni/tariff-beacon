import {
  findTariffId,
  getRules,
  isPastReview,
  ruleFile,
  type Rule,
  type TariffIdentity
} from "@tariff-beacon/rules";
import type { Fuel } from "@tariff-beacon/schema";

export interface PriceCeiling {
  readonly pencePerKwh: number;
  readonly vat: "included" | "not-stated";
  readonly rule: Rule;
  readonly isPastReview: boolean;
}

/** The most a tariff's unit rate can reach for new customers, or null if none is recorded. */
export function getPriceCeiling(
  tariff: TariffIdentity,
  fuel: Fuel,
  today: string,
  file = ruleFile
): PriceCeiling | null {
  const id = findTariffId(tariff, file);
  for (const rule of id ? getRules(id, "price-ceiling", file) : []) {
    const ceiling = rule.ceilings.find((item) => item.fuel === fuel);
    if (ceiling) {
      const { pencePerKwh, vat } = ceiling;
      return { pencePerKwh, vat, rule, isPastReview: isPastReview(rule, today) };
    }
  }
  return null;
}
