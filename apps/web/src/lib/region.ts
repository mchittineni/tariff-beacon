import { getRegion, isRegionCode, type Region, type RegionLookup } from "@tariff-beacon/regions";
import { pagePath } from "./site.ts";

const KEY = "tariff-beacon:region";

export function regionPath({ slug }: Pick<Region, "slug">): string {
  return pagePath(`regions/${slug}/`);
}

/** Saves the region in this browser. Never save the postcode. */
export function saveRegion(region: Region): void {
  try {
    localStorage.setItem(KEY, region.code);
  } catch {
    // Storage can be blocked. The visitor can still use the region's page.
  }
}

export function readSavedRegion(): Region | null {
  try {
    const code = localStorage.getItem(KEY);
    return isRegionCode(code) ? getRegion(code) : null;
  } catch {
    return null;
  }
}

/** What to tell a visitor who has to do something else before we know their region. */
export function describeLookup({ status }: Exclude<RegionLookup, { status: "matched" }>): string {
  switch (status) {
    case "choose":
      return "Your region is probably one of these. If not, choose from the full list below.";
    case "invalid":
      return "Check the postcode. It should look like SW1A 1AA.";
    case "outside-gb":
      return "We cover England, Scotland and Wales. Northern Ireland, the Channel Islands and the Isle of Man have separate energy markets.";
    case "not-found":
      return "We could not find that postcode. Check it, or choose your region below.";
    case "unavailable":
      return "The postcode search is not working at the moment. Choose your region below.";
  }
}
