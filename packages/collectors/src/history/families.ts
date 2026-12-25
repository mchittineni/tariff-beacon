import type { Tariff } from "@tariff-beacon/schema";

const MONTH =
  /\s(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/i;

/**
 * Identifies a tariff across its versions, such as "octopus-tracker" for every Octopus Tracker.
 *
 * Suppliers keep the name when they replace a version, apart from a version number or a month. The
 * codes are less reliable: IOG-SMB-VAR has been used for two tariffs that were on sale together.
 * If a name does change, the history starts again, which is safer than joining two tariffs.
 */
export function getFamilyId({
  name,
  contract,
  pricing
}: Pick<Tariff, "name" | "contract" | "pricing">): string {
  const base = name
    .replace(/\s*v\d+(\.\d+)*$/i, "")
    .replace(MONTH, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  // Some fixed offers with different contract lengths share a name, so the length is added.
  const hasLength = /(^|-)\d+m(-|$)/.test(base);
  return pricing === "fixed" && contract?.type === "months" && !hasLength
    ? `${base}-${contract.months}m`
    : base;
}
