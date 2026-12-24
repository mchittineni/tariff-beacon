import type { RegionCode } from "@tariff-beacon/schema";
import { parsePostcode } from "./postcode.ts";
import { getRegion, isRegionCode, type Region } from "./regions.ts";

const ENDPOINT = "https://api.octopus.energy/v1/industry/grid-supply-points/";
const TIMEOUT_MS = 10_000;

/** Checked by hand because Zod would add about 27 kB to every page with a postcode box. */
function readCodes(body: unknown): RegionCode[] {
  const { results } = body as { results: { group_id: unknown }[] };
  return results.map(({ group_id: code }) => {
    if (!isRegionCode(code)) throw new TypeError("Unknown region code");
    return code;
  });
}

export type RegionLookup =
  | { readonly status: "matched"; readonly region: Region }
  /** Ask the user to choose. Show the suggestions first, but offer every region. */
  | { readonly status: "choose"; readonly suggestions: readonly Region[] }
  | { readonly status: "not-found" | "invalid" | "outside-gb" | "unavailable" };

/**
 * Finds the electricity region for a postcode.
 *
 * The postcode is personal data. It is sent to Octopus Energy and nowhere else, so never log it,
 * store it or include it in an error.
 */
export async function lookupRegion(input: string): Promise<RegionLookup> {
  const postcode = parsePostcode(input);
  if (!("value" in postcode)) return { status: postcode.type };

  let codes: RegionCode[];
  try {
    const response = await fetch(`${ENDPOINT}?postcode=${postcode.value}`, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) return { status: "unavailable" };
    codes = readCodes(await response.json());
  } catch {
    return { status: "unavailable" };
  }

  const suggestions = [...new Set(codes)].map(getRegion);
  const [region] = suggestions;
  if (!region) return { status: "not-found" };
  // A district can cross a boundary even when the API returns only one region for it.
  if (postcode.type === "full" && suggestions.length === 1) return { status: "matched", region };
  return { status: "choose", suggestions };
}
