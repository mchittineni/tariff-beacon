import type { Rule } from "./rule-schema.ts";
import { ruleFile } from "./rules.ts";

/** Suppliers can change their terms at any time, so each rule is checked again every quarter. */
const REVIEW_DAYS = 90;

/** The last day on which a rule can be used without a warning. */
export function getReviewDate({ checkedOn }: Pick<Rule, "checkedOn">): string {
  return new Date(Date.parse(checkedOn) + REVIEW_DAYS * 86_400_000).toISOString().slice(0, 10);
}

export function isPastReview(rule: Pick<Rule, "checkedOn">, today: string): boolean {
  return today > getReviewDate(rule);
}

export function findRulesPastReview(today: string, { rules } = ruleFile): Rule[] {
  return rules.filter((rule) => isPastReview(rule, today));
}
