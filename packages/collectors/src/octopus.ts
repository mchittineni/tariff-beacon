import type { Collector } from "./collector.ts";
import { collectKraken, type KrakenSource } from "./kraken/collect.ts";

const supplier = { id: "octopus-energy", name: "Octopus Energy" };

export const octopusSource: KrakenSource = {
  host: "api.octopus.energy",
  supplier,
  // Octopus Energy supplies all three brands.
  brands: {
    OCTOPUS_ENERGY: supplier,
    COOP_ENERGY: { id: "co-op-energy", name: "Co-op Energy" },
    LONDON_POWER: { id: "london-power", name: "London Power" }
  },
  // Octopus lists only the Tracker version on sale now. Each version starts when the last one ends.
  unlistedProducts: [
    "SILVER-23-12-06",
    "SILVER-24-04-03",
    "SILVER-24-07-01",
    "SILVER-24-10-01",
    "SILVER-24-12-31",
    "SILVER-25-04-11",
    "SILVER-25-04-15",
    "SILVER-25-09-02",
    "SILVER-26-04-01"
  ],
  getExclusion({ code, isBusiness }) {
    if (isBusiness) return "Business tariff";
    if (code.startsWith("ZERO-")) return "Only for homes registered with Octopus Zero Bills";
    return null;
  }
};

export const octopus: Collector = {
  id: "octopus",
  name: "Octopus Energy, Co-op Energy and London Power",
  collect: (request) => collectKraken(octopusSource, request)
};
