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

const parts = (options: Intl.DateTimeFormatOptions, locale = "en-GB") =>
  new Intl.DateTimeFormat(locale, { timeZone: "Europe/London", ...options });
const isoDate = parts({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA");
const longDate = parts({ year: "numeric", month: "long", day: "numeric" });
const clock = parts({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  maximumFractionDigits: 0
});

/** The UK date at an instant, such as "2026-12-25". */
export const getUkDate = (instant: Date): string => isoDate.format(instant);

/** Formats a UK date or an instant, such as "25 December 2026". */
export const formatDate = (date: string): string => longDate.format(new Date(date));

/** Formats the UK time of an instant, such as "16:30". */
export const formatClock = (instant: string): string => clock.format(new Date(instant));

export const isUkMidnight = (instant: string): boolean => formatClock(instant) === "00:00";

/** Formats pence as whole pounds, such as "£1,234". */
export const formatPounds = (pence: number): string => pounds.format(pence / 100);
