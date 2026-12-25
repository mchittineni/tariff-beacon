import { findRulesPastReview } from "./review.ts";

// Prints a line for each rule past its review date, oldest first. The workflow opens an issue.
const rules = findRulesPastReview(new Date().toISOString().slice(0, 10));
rules.sort((a, b) => a.checkedOn.localeCompare(b.checkedOn));
for (const { id, checkedOn } of rules) console.log(`${checkedOn} ${id}`);
