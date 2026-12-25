import {
  findTariffId,
  getRules,
  isPastReview,
  ruleFile,
  type Requirement,
  type Rule,
  type TariffIdentity
} from "@tariff-beacon/rules";
import type { Tariff } from "@tariff-beacon/schema";

/** What a household has told us. Leave out anything that it has not answered. */
export type Household = Readonly<Partial<Record<Requirement, boolean>>>;

export interface JoiningCheck {
  /** "check" means that something is not known, so never show it as a yes. */
  readonly result: "yes" | "no" | "check";
  /** Requirements that the household does not meet. Any one value of an entry would be enough. */
  readonly missing: readonly (readonly Requirement[])[];
  /** Requirements that the household has not answered. */
  readonly unanswered: readonly (readonly Requirement[])[];
  /** Other conditions for the household to confirm. */
  readonly conditions: readonly string[];
  /** The recorded rule, or null if only the supplier's price data was used, or nothing at all. */
  readonly rule: Rule | null;
  readonly isPastReview: boolean;
}

/**
 * Checks if a household can join a tariff. A recorded rule replaces the eligibility in the price
 * data, because it comes from the supplier's full terms.
 */
export function checkJoining(
  tariff: TariffIdentity & Pick<Tariff, "eligibility">,
  household: Household,
  today: string,
  file = ruleFile
): JoiningCheck {
  const id = findTariffId(tariff, file);
  const rule = (id && getRules(id, "joining", file)[0]) || null;
  const { eligibility } = tariff;
  const requires: readonly (readonly Requirement[])[] =
    rule?.requires ?? eligibility?.requires.map((requirement) => [requirement]) ?? [];
  const conditions = rule?.conditions ?? (eligibility?.notes ? [eligibility.notes] : []);

  const unmet = requires.filter((options) => !options.some((option) => household[option]));
  const missing = unmet.filter((options) => options.every((option) => household[option] === false));
  const unanswered = unmet.filter((options) => !missing.includes(options));

  const isKnown = rule !== null || eligibility !== null;
  const isSure = isKnown && unanswered.length === 0 && conditions.length === 0;
  return {
    result: missing.length > 0 ? "no" : isSure ? "yes" : "check",
    missing,
    unanswered,
    conditions,
    rule,
    isPastReview: rule !== null && isPastReview(rule, today)
  };
}
