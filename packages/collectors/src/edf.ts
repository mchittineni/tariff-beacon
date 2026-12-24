import type { Tariff } from "@tariff-beacon/schema";
import type { Collector } from "./collector.ts";
import { collectKraken, type KrakenSource, type ProductDetails } from "./kraken/collect.ts";

const supplier = { id: "edf", name: "EDF" };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];

/** Tariffs that EDF limits to certain customers, by the start of their product code. */
const RESTRICTED: readonly (readonly [string, NonNullable<Tariff["eligibility"]>])[] = [
  ["EDF_ENGAGE_EV_", { requires: ["electric-vehicle"], notes: "Employee offer" }],
  [
    "EDF_HEAT_PUMP_AND_SAVE_",
    {
      requires: ["heat-pump", "smart-meter"],
      notes: "Only for customers who install an Ideal Heat Pump"
    }
  ],
  [
    "EDF_HEAT_PUMP_TRACKER_",
    { requires: ["heat-pump", "smart-meter"], notes: "Only for air source heat pumps" }
  ],
  [
    "EDF_PODPOINT_EV_FIX_",
    { requires: ["electric-vehicle"], notes: "Only for customers with a Pod charger" }
  ],
  [
    "EDF_PODPOINT_EV_PANDP_",
    {
      requires: ["electric-vehicle"],
      notes: "Includes a Pod Point home charger, which has an upfront cost"
    }
  ],
  ["EDF_STANDARD_VARIABLE_TOU_", { requires: ["smart-meter"], notes: null }]
];

/** Reads the end date from a sentence such as "Price certainty until 31 January 2028". */
function findEndDate(description: string): string | null {
  const match = /\buntil (\d{1,2}) ([A-Z][a-z]+) (\d{4})\b/.exec(description);
  const month = MONTHS.indexOf(match?.[2] ?? "") + 1;
  if (!match || month === 0) return null;
  return [match[3], String(month).padStart(2, "0"), match[1]?.padStart(2, "0")].join("-");
}

export const edfSource: KrakenSource = {
  host: "api.edfgb-kraken.energy",
  supplier,
  brands: { EDF: supplier },
  getExclusion({ code, displayName, isBusiness }) {
    if (isBusiness) return "Business tariff";
    if (/test|do.?not.?use/i.test(`${code} ${displayName}`)) return "Test product";
    return null;
  },
  getDetails({ code, displayName, description }) {
    const eligibility = RESTRICTED.find(([prefix]) => code.startsWith(prefix))?.[1] ?? null;
    if (!eligibility && /exclusive|employee/i.test(`${displayName} ${description}`)) {
      throw new Error("This tariff looks limited to certain customers. Add it to RESTRICTED.");
    }
    const endsOn = findEndDate(description);
    const details: ProductDetails = {
      eligibility,
      ...(endsOn && { contract: { type: "end-date", endsOn } })
    };
    // EDF marks these as fixed, but their prices follow the price cap.
    return /tracker/i.test(displayName) ? { ...details, pricing: "variable" } : details;
  }
};

export const edf: Collector = {
  id: "edf",
  name: "EDF",
  collect: () => collectKraken(edfSource)
};
