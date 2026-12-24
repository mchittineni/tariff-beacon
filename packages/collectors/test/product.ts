import type { KrakenProduct } from "../src/kraken/index.ts";

/** A plain product for tests to change. */
export const product: KrakenProduct = {
  code: "SIMPLY_FIXED",
  brand: "EDF",
  displayName: "Simply Fixed",
  fullName: "Simply Fixed",
  description: "",
  direction: "import",
  isVariable: false,
  isTracker: false,
  isPrepay: false,
  isBusiness: false,
  isRestricted: false,
  term: null,
  availableFrom: "2026-12-01T00:00:00Z",
  availableTo: null
};
