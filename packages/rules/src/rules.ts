import { getFamilyId, type Tariff } from "@tariff-beacon/schema";
import data from "../data/rules.json" with { type: "json" };
import { ruleFileSchema, type Rule, type RuleFile, type RuleType } from "./rule-schema.ts";

export const ruleFile: RuleFile = ruleFileSchema.parse(data);

export type TariffIdentity = Pick<Tariff, "name" | "contract" | "pricing"> & {
  readonly brand: Pick<Tariff["brand"], "id">;
};

/**
 * Finds the tariff as the supplier's terms name it, such as "octopus-energy/octopus-go" for both
 * the fixed and the variable Octopus Go. Null means that we have not recorded any rules for it.
 */
export function findTariffId(tariff: TariffIdentity, file = ruleFile): string | null {
  const family = getFamilyId(tariff);
  const match = Object.entries(file.tariffs).find(
    ([id, families]) => id.startsWith(`${tariff.brand.id}/`) && families.includes(family)
  );
  return match?.[0] ?? null;
}

export function getRules<Type extends RuleType>(
  tariffId: string,
  type: Type,
  file = ruleFile
): Extract<Rule, { type: Type }>[] {
  return file.rules.filter(
    (rule): rule is Extract<Rule, { type: Type }> =>
      rule.type === type && rule.tariffs.includes(tariffId)
  );
}

/** The pages that support a rule, to show next to it. */
export function getSources(
  { sources }: Pick<Rule, "sources">,
  file = ruleFile
): { url: string; section: string }[] {
  return sources.flatMap(({ page, section }) => {
    const url = file.pages[page];
    return url ? [{ url, section }] : [];
  });
}
