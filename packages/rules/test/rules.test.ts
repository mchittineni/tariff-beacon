import { expect, test } from "vitest";
import { findRulesPastReview, getReviewDate, isPastReview } from "../src/review.ts";
import { ruleFileSchema, type RuleFile } from "../src/rule-schema.ts";
import { findTariffId, getRules, getSources, ruleFile } from "../src/rules.ts";

const agile = {
  name: "Agile Octopus",
  brand: { id: "octopus-energy" },
  pricing: "variable",
  contract: null
} as const;

function getProblems(change: (file: RuleFile) => void): string[] {
  const file = structuredClone(ruleFile);
  change(file);
  return ruleFileSchema.safeParse(file).error?.issues.map(({ message }) => message) ?? [];
}

test("every recorded tariff has a joining rule", () => {
  for (const id of Object.keys(ruleFile.tariffs)) {
    expect(getRules(id, "joining"), id).toHaveLength(1);
  }
});

test("finds a tariff by its brand and family", () => {
  expect(findTariffId(agile)).toBe("octopus-energy/agile-octopus");
  expect(findTariffId({ ...agile, brand: { id: "edf" } })).toBeNull();
  expect(findTariffId({ ...agile, name: "Flexible Octopus" })).toBeNull();
});

test("gives the page and section behind a rule", () => {
  const [rule] = getRules("octopus-energy/octopus-tracker", "price-ceiling");
  expect(rule && getSources(rule)[0]).toEqual({
    url: "https://octopus.energy/tracker-faqs/",
    section: "Will I be exposed to unreasonable risks of volatile prices?"
  });
});

test.each(["https://octopushub.co.uk/rules/", "https://octopus.energy.example.com/"])(
  "rejects a rule that is only supported by %s",
  (url) => {
    const problems = getProblems((file) => {
      file.pages["octopus-smart-terms"] = url;
    });
    expect(problems).toContain(
      "octopus-smart-minimum-stay needs a source from the supplier of octopus-energy/octopus-go"
    );
  }
);

test("rejects one supplier's page as the source for another", () => {
  const problems = getProblems((file) => {
    file.rules.find(({ id }) => id === "goelectric-joining")!.sources = [
      { page: "octopus-go", section: "Any" }
    ];
  });
  expect(problems).toEqual([
    "goelectric-joining needs a source from the supplier of edf/goelectric"
  ]);
});

test("rejects unknown names and duplicates", () => {
  expect(
    getProblems((file) => {
      const rule = file.rules[0]!;
      file.rules.push({
        ...rule,
        tariffs: ["edf/unknown"],
        sources: [{ page: "gone", section: "1" }]
      });
      file.tariffs["edf/copy"] = ["go-electric-12m"];
    })
  ).toEqual([
    "edf/go-electric-12m is listed twice",
    "octopus-go-joining is used twice",
    "octopus-go-joining uses an unknown page, gone",
    "octopus-go-joining uses an unknown tariff, edf/unknown",
    "octopus-go-joining needs a source from the supplier of edf/unknown"
  ]);
});

test("flags a rule from the day after its review date", () => {
  const rule = { checkedOn: "2026-12-25" };
  expect(getReviewDate(rule)).toBe("2027-03-25");
  expect(isPastReview(rule, "2027-03-25")).toBe(false);
  expect(isPastReview(rule, "2027-03-26")).toBe(true);
});

test("lists only the rules that are past review", () => {
  const file = structuredClone(ruleFile);
  for (const rule of file.rules) rule.checkedOn = "2026-12-25";
  file.rules[0]!.checkedOn = "2026-12-01";
  expect(findRulesPastReview("2027-03-10", file)).toEqual([file.rules[0]]);
});
