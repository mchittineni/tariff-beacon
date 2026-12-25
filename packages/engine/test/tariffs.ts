import type { Tariff } from "@tariff-beacon/schema";

type TestTariff = Pick<Tariff, "name" | "brand" | "contract" | "pricing" | "eligibility">;

function create(brandId: string, name: string, months?: number): TestTariff {
  return {
    name,
    brand: { id: brandId, name: brandId },
    contract: months ? { type: "months", months } : { type: "none" },
    pricing: months ? "fixed" : "variable",
    eligibility: null
  };
}

export const flexible = create("octopus-energy", "Flexible Octopus");
export const agile = create("octopus-energy", "Agile Octopus");
export const tracker = create("octopus-energy", "Octopus Tracker");
export const cosy = create("octopus-energy", "Cosy Octopus");
export const go = create("octopus-energy", "Octopus Go");
export const goFixed = create("octopus-energy", "Octopus Go 12M Fixed", 12);
export const freePhase = create("edf", "FreePhase Dynamic 12M", 12);
export const edfVariable = create("edf", "Standard Variable");
