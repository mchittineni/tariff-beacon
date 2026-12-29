# Tariff rules

Rules that supplier price APIs leave out: who can join a tariff, how high its price can go, and how soon a household can move or come back.

The rules are in [`data/rules.json`](data/rules.json). To use them, call the engine:

```ts
import { checkJoining, checkMove, getPriceCeiling } from "@tariff-beacon/engine";

checkJoining(tariff, { "smart-meter": true, "electric-vehicle": false }, "2026-12-25").result; // "no"

const history = [{ tariff: octopusGo, from: "2026-12-01", to: null }];
checkMove(history, agileOctopus, "2026-12-25").allowedFrom; // "2026-12-31"
```

## Kinds of rule

| Type            | What it says                                                    | Example                                          |
| --------------- | --------------------------------------------------------------- | ------------------------------------------------ |
| `joining`       | What a household needs, and conditions that it must confirm     | Cosy needs a heat pump or other electric heating |
| `price-ceiling` | The highest unit rate for new customers                         | FreePhase Dynamic stops at 75p                   |
| `minimum-stay`  | How long to stay before moving to a different tariff in a group | 30 days between Octopus smart tariffs            |
| `rejoin-wait`   | How long to stay away after leaving                             | Nine months for Octopus Tracker                  |

## What to know

- **Unknown is never a yes.** `checkJoining` returns `check` if an answer is missing, a condition needs confirming, or nothing is recorded.
- **A rule replaces the eligibility in the price data**, because it comes from the supplier's full terms.
- **Versions count as one tariff.** Fixed and variable Octopus Go are the same tariff in Octopus's terms, so moving between them is not a switch. Tariffs are found by their [name](../schema/src/family.ts), so a renamed tariff needs an update here.
- **Leaving Tracker near the end of its term** has no nine-month wait. Octopus's terms and FAQs say this about the end of the term, and its blog says it covers the last 49 days. Without a term end date, the full wait is assumed.
- **Octopus's ceilings include VAT**, as its product list states for Agile Octopus and Octopus Tracker.
- **Octopus Power Pack is outside the 30-day rules.** It is added to another tariff instead of replacing it.
- **Exit fees are not here.** They are in the price data.

## Add or change a rule

1. Read the supplier's own terms. Another site can help you find a rule, but a rule needs a source from the supplier, and the tests fail without one.
2. Write it in your own words. Give the page and section, and set `checkedOn` to today.
3. Run `npm run check`.

## Reviews

A rule is past review 90 days after `checkedOn`. The engine then returns `isPastReview`, so that a page can warn people, and a [daily workflow](../../.github/workflows/rules-reminder.yml) opens an issue. To see what is due:

```sh
npm run check-due -w @tariff-beacon/rules
```

At a review, open each source and compare it with the rule. Correct what has changed, then update `checkedOn`, even if nothing changed.
