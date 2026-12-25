import type { Price } from "@tariff-beacon/schema";

const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

/** Formats a time in the UK, such as "25 Dec 2026, 14:05". */
export function formatUkTime(instant: string): string {
  return time.format(new Date(instant));
}

/** Formats pence with two decimals and a real minus sign, such as "−1.20p". */
export function formatPence(pence: number): string {
  // Many decimals are stored slightly too low, so toFixed alone would round 24.615 down.
  const text = (Math.round(Math.abs(pence) * 100 + 1e-6) / 100).toFixed(2);
  return `${pence < 0 && Number(text) !== 0 ? "−" : ""}${text}p`;
}

export type Vat = "included" | "excluded";

/**
 * Picks the figure to show. If the source gives only the other one, that is shown with its own
 * label, because we never work out VAT for a supplier.
 */
export function pickPrice(price: Price, vat: Vat): { pence: number; vat: Vat } {
  const { excVat, incVat } = price;
  if (vat === "included" && incVat !== null) return { pence: incVat, vat };
  if (excVat !== null) return { pence: excVat, vat: "excluded" };
  return { pence: incVat, vat: "included" };
}
