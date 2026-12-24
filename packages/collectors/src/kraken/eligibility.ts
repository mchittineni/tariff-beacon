import type { Tariff } from "@tariff-beacon/schema";
import type { KrakenProduct } from "./responses.ts";

export type Eligibility = NonNullable<Tariff["eligibility"]>;

/** Who can join, by the start of the product code. The first match is used. */
export type EligibilityRules = readonly (readonly [prefix: string, eligibility: Eligibility])[];

/**
 * Finds who can join a tariff. The APIs only say so in descriptions, so each source lists its own
 * rules. A product that has no rule but matches the warning pattern is an error, so that a new
 * limited tariff is not missed.
 */
export function findEligibility(
  { code, displayName, description }: KrakenProduct,
  rules: EligibilityRules,
  warning: RegExp
): Eligibility | null {
  const rule = rules.find(([prefix]) => code.startsWith(prefix));
  if (!rule && warning.test(`${displayName} ${description}`)) {
    throw new Error("This tariff looks limited to certain customers. Add an eligibility rule.");
  }
  return rule?.[1] ?? null;
}
