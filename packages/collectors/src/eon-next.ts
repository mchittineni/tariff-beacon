import type { Collector } from "./collector.ts";
import { collectKraken, type KrakenSource } from "./kraken/collect.ts";
import { findEligibility, type Eligibility, type EligibilityRules } from "./kraken/eligibility.ts";
import { findReplaced } from "./kraken/versions.ts";

const supplier = { id: "eon-next", name: "E.ON Next" };

const ONLINE: Eligibility = { requires: [], notes: "Needs an online account and email address" };
const SELECTED: Eligibility = {
  requires: [],
  notes: "Only for customers E.ON Next considers eligible. It does not say who they are."
};
const EV: Eligibility = { requires: ["electric-vehicle", "smart-meter"], notes: null };

const ELIGIBILITY: EligibilityRules = [
  [
    "NEXT_BATTERY_BOOST_",
    {
      requires: ["battery", "smart-meter"],
      notes: "Needs an E.ON Next Battery Boost storage system, which E.ON Next controls"
    }
  ],
  ["NEXT_DRIVE_FIXED_", EV],
  [
    "NEXT_DRIVE_SMART_NON_CONNECTED_",
    {
      ...EV,
      notes:
        "For Next Drive Smart customers whose car or charger is not connected to the E.ON Next Home app"
    }
  ],
  [
    "NEXT_DRIVE_SMART_",
    { ...EV, notes: "Needs a compatible car and smart charging in the E.ON Next Home app" }
  ],
  [
    "NEXT_OPTIMISE_",
    { requires: ["solar", "battery", "smart-meter"], notes: "Needs the E.ON Next Optimise app" }
  ],
  ["NEXT_PLEDGE_TRACKER_", ONLINE],
  ["NEXT_PUMPED_", { requires: ["smart-meter"], notes: "Needs a heat pump or electric boiler" }],
  // Only the tariff search on the E.ON Next website says that these are limited.
  ["NEXT_LOWER_DAILY_", SELECTED],
  ["NEXT_SECURE_", SELECTED],
  ["NEXT_SMART_SAVER_", { ...ONLINE, requires: ["smart-meter"] }],
  ["SAINSBURYS_EV_", EV],
  ["SAINSBURYS_TRACK_AND_REWARD_", ONLINE]
];

export const eonNextSource: KrakenSource = {
  host: "api.eonnext-kraken.energy",
  supplier,
  // E.ON Next supplies both brands.
  brands: {
    EON_NEXT: supplier,
    SAINSBURYS: { id: "sainsburys-energy", name: "Sainsbury's Energy" }
  },
  getExclusion({ brand, isBusiness }) {
    if (isBusiness) return "Business tariff";
    if (brand === "SMART_NEW_CONNECTIONS") return "Only for moving customers between systems";
    return null;
  },
  findReplaced,
  getDetails(product) {
    const { code, description } = product;
    // Some gas products have their own code, such as NEXT_DRIVE_FIXED_GAS_V38.
    const offerId = code.replace(/_GAS(?=_V\d|$)/, "");
    return {
      offerId,
      isDirectDebitOnly:
        /\b(pay|payable) by (monthly |variable )?Direct Debit\b|\bby Direct Debit only\b/i.test(
          description
        ),
      eligibility: findEligibility(product, ELIGIBILITY, /eligible|must (own|have)|smart meter/i)
    };
  }
};

export const eonNext: Collector = {
  id: "eon-next",
  name: "E.ON Next and Sainsbury's Energy",
  collect: (products) => collectKraken(eonNextSource, { products })
};
