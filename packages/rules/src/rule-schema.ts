import { fuelSchema } from "@tariff-beacon/schema";
import { z } from "zod";

const text = z.string().trim().min(1);
const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const tariffId = z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/);

export const requirementSchema = z.enum([
  "smart-meter",
  "half-hourly-readings",
  "direct-debit",
  "online-account",
  "paperless-billing",
  "electric-vehicle",
  "ev-charger",
  "heat-pump",
  "electric-boiler",
  "electric-radiators",
  "storage-heaters",
  "mobility-scooter-or-wheelchair",
  "solar",
  "other-generation",
  "battery",
  "export-meter",
  "no-feed-in-tariff-export",
  "new-customer",
  "existing-customer"
]);
/** Something that is true or false for a household. */
export type Requirement = z.infer<typeof requirementSchema>;

/** The websites that count as the supplier's own, by brand. */
const OFFICIAL_SITES: Readonly<Record<string, readonly string[]>> = {
  "octopus-energy": ["octopus.energy"],
  edf: ["edfenergy.com"],
  "eon-next": ["eonnext.com"],
  // E.ON Next supplies Sainsbury's Energy.
  "sainsburys-energy": ["sainsburysenergy.com", "eonnext.com"]
};

const commonFields = {
  id,
  tariffs: z.array(tariffId).min(1),
  sources: z.array(z.strictObject({ page: id, section: text })).min(1),
  checkedOn: z.iso.date().describe("When the rule was last compared with its sources.")
};

const ruleSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...commonFields,
    type: z.literal("joining"),
    requires: z
      .array(z.array(requirementSchema).min(1))
      .describe("Every entry must be met. An entry with several values needs only one of them."),
    conditions: z.array(text).describe("What else the household must confirm, in our own words.")
  }),
  z.strictObject({
    ...commonFields,
    type: z.literal("price-ceiling"),
    ceilings: z
      .array(
        z.strictObject({
          fuel: fuelSchema,
          pencePerKwh: z.number().positive(),
          vat: z.enum(["included", "not-stated"])
        })
      )
      .min(1)
  }),
  z.strictObject({
    ...commonFields,
    type: z.literal("minimum-stay"),
    days: z.int().positive().describe("Before moving to a different tariff in the list.")
  }),
  z.strictObject({
    ...commonFields,
    type: z.literal("rejoin-wait"),
    wait: z.union([
      z.strictObject({ days: z.int().positive() }),
      z.strictObject({ months: z.int().positive() })
    ]),
    blocks: z
      .enum(["same-tariff", "all-listed"])
      .describe("What a household cannot join after leaving a tariff in the list."),
    freeDaysBeforeTermEnd: z
      .int()
      .min(0)
      .nullable()
      .describe("Leaving this close to the end of the term, or later, has no wait.")
  })
]);
export type Rule = z.infer<typeof ruleSchema>;
export type RuleType = Rule["type"];

function isOfficial(url: string, brandId: string): boolean {
  const { hostname } = new URL(url);
  return (OFFICIAL_SITES[brandId] ?? []).some(
    (site) => hostname === site || hostname.endsWith(`.${site}`)
  );
}

export const ruleFileSchema = z
  .strictObject({
    pages: z.record(id, z.url({ protocol: /^https$/ })),
    tariffs: z
      .record(tariffId, z.array(id).min(1))
      .describe("The families of each tariff, by brand and the name used in the supplier's terms."),
    rules: z.array(ruleSchema)
  })
  .superRefine(({ pages, tariffs, rules }, context) => {
    const report = (message: string) => context.addIssue({ code: "custom", message });

    const families = Object.entries(tariffs).flatMap(([tariff, ids]) =>
      ids.map((family) => `${tariff.split("/")[0]}/${family}`)
    );
    for (const family of families.filter((name, index) => families.indexOf(name) !== index)) {
      report(`${family} is listed twice`);
    }

    const ruleIds = new Set<string>();
    const joining = new Set<string>();
    for (const rule of rules) {
      if (ruleIds.has(rule.id)) report(`${rule.id} is used twice`);
      ruleIds.add(rule.id);
      for (const { page } of rule.sources) {
        if (!pages[page]) report(`${rule.id} uses an unknown page, ${page}`);
      }
      for (const tariff of rule.tariffs) {
        if (!tariffs[tariff]) report(`${rule.id} uses an unknown tariff, ${tariff}`);
        const brandId = tariff.split("/")[0] ?? "";
        if (!rule.sources.some(({ page }) => pages[page] && isOfficial(pages[page], brandId))) {
          report(`${rule.id} needs a source from the supplier of ${tariff}`);
        }
        if (rule.type !== "joining") continue;
        if (joining.has(tariff)) report(`${tariff} has two joining rules`);
        joining.add(tariff);
      }
    }
  });
export type RuleFile = z.infer<typeof ruleFileSchema>;
