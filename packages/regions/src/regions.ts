import type { RegionCode } from "@tariff-beacon/schema";

export interface Region {
  readonly code: RegionCode;
  readonly name: string;
  /** Used in page addresses, so do not change it once published. */
  readonly slug: string;
}

const details: Record<RegionCode, Omit<Region, "code">> = {
  _A: { name: "East England", slug: "east-england" },
  _B: { name: "East Midlands", slug: "east-midlands" },
  _C: { name: "London", slug: "london" },
  _D: { name: "North Wales, Merseyside and Cheshire", slug: "north-wales-merseyside-cheshire" },
  _E: { name: "West Midlands", slug: "west-midlands" },
  _F: { name: "North East England", slug: "north-east-england" },
  _G: { name: "North West England", slug: "north-west-england" },
  _H: { name: "Southern England", slug: "southern-england" },
  _J: { name: "South East England", slug: "south-east-england" },
  _K: { name: "South Wales", slug: "south-wales" },
  _L: { name: "South West England", slug: "south-west-england" },
  _M: { name: "Yorkshire", slug: "yorkshire" },
  _N: { name: "South and Central Scotland", slug: "south-and-central-scotland" },
  _P: { name: "North Scotland", slug: "north-scotland" }
};

export function isRegionCode(value: unknown): value is RegionCode {
  return typeof value === "string" && Object.hasOwn(details, value);
}

export function getRegion(code: RegionCode): Region {
  return { code, ...details[code] };
}

/** All 14 regions, in code order. */
export const regions: readonly Region[] = (Object.keys(details) as RegionCode[]).map(getRegion);
