export * from "./joining.ts";
export * from "./moves.ts";
export * from "./price-ceiling.ts";

/** Total standing charge in pence for a number of days. */
export function standingChargeCost(pencePerDay: number, days: number): number {
  if (!Number.isFinite(pencePerDay)) {
    throw new RangeError("pencePerDay must be a finite number");
  }
  if (!Number.isInteger(days) || days < 0) {
    throw new RangeError("days must be a whole number of zero or more");
  }
  return pencePerDay * days;
}
