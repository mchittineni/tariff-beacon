import type { Price } from "@tariff-beacon/schema";
import { getUkDate, isUkMidnight } from "../lib/format.ts";
import type {
  AgileDay,
  Fix,
  OverviewData,
  Period,
  StandardPeriod,
  StandardSeries,
  TrackerDay
} from "./types.ts";

// Everything here depends on the current time, so it runs both in the build and in the browser.

const HALF_HOUR_MS = 30 * 60 * 1000;

export interface Slot {
  readonly from: string;
  readonly price: Price;
}

export interface AgileDayView {
  readonly low: Slot;
  readonly high: Slot;
  /** When the known prices end, or null if they cover the whole day. */
  readonly knownUntil: string | null;
}

export interface StandardView {
  /** Null for the prices that apply now. */
  readonly from: string | null;
  readonly rows: readonly (Omit<StandardSeries, "periods"> & { readonly rates: StandardPeriod })[];
}

const isDuring = ({ from, to }: Period, now: number) =>
  Date.parse(from) <= now && (to === null || Date.parse(to) > now);

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

export const toPence = ({ incVat, excVat }: Price) => (incVat ?? excVat) as number;

function getSlots({ from, prices }: AgileDay): Slot[] {
  return prices.map((price, index) => ({
    from: new Date(Date.parse(from) + index * HALF_HOUR_MS).toISOString(),
    price
  }));
}

function summarise(day: AgileDay | undefined): AgileDayView | null {
  const [first, ...others] = day ? getSlots(day) : [];
  if (!day || !first) return null;
  let low = first;
  let high = first;
  for (const slot of others) {
    if (toPence(slot.price) < toPence(low.price)) low = slot;
    if (toPence(slot.price) > toPence(high.price)) high = slot;
  }
  return { low, high, knownUntil: isUkMidnight(day.to) ? null : day.to };
}

/** The standard rates now, and after the next announced change. */
function getStandard(standard: readonly StandardSeries[], now: number): StandardView[] {
  const next = standard
    .flatMap(({ periods }) => periods.map(({ from }) => Date.parse(from)))
    .filter((from) => from > now)
    .sort((a, b) => a - b)[0];
  const times = next === undefined ? [now] : [now, next];
  return times
    .map((time) => ({
      from: time === now ? null : new Date(time).toISOString(),
      rows: standard.flatMap(({ periods, ...series }) => {
        const rates = periods.find((period) => isDuring(period, time));
        return rates ? [{ ...series, rates }] : [];
      })
    }))
    .filter(({ rows }) => rows.length > 0);
}

/** The cheapest fixes. There are several if they cost the same to the nearest penny. */
function getCheapest(list: readonly Fix[], now: number): Fix[] {
  const offered = list.filter((fix) => isDuring(fix.offered, now));
  const lowest = Math.min(...offered.map(({ yearlyCost }) => Math.round(yearlyCost)));
  return offered.filter(({ yearlyCost }) => Math.round(yearlyCost) === lowest);
}

export function getOverview(data: OverviewData, now: Date) {
  const time = now.getTime();
  const today = getUkDate(now);
  const tomorrow = addDays(today, 1);
  const findDay = <T extends { date: string }>(days: readonly T[], date: string) =>
    days.find((day) => day.date === date);

  const slots = data.agile?.days.flatMap(getSlots) ?? [];
  const slot = slots.findIndex(({ from }) => isDuring({ from, to: addHalfHour(from) }, time));
  const next = slots[slot + 1];
  return {
    tracker: data.tracker.map(({ fuel, source, days }) => ({
      fuel,
      source,
      yesterday: findDay<TrackerDay>(days, addDays(today, -1)) ?? null,
      today: findDay<TrackerDay>(days, today) ?? null,
      tomorrow: findDay<TrackerDay>(days, tomorrow) ?? null
    })),
    agile: data.agile && {
      source: data.agile.source,
      now: slots[slot] ?? null,
      // The next price in the list can be later if the ones between are not published.
      next: slot >= 0 && next && next.from === addHalfHour(slots[slot]!.from) ? next : null,
      today: summarise(findDay(data.agile.days, today)),
      tomorrow: summarise(findDay(data.agile.days, tomorrow))
    },
    standard: getStandard(data.standard, time),
    fixes: getCheapest(data.fixes.list, time)
  };
}

function addHalfHour(from: string): string {
  return new Date(Date.parse(from) + HALF_HOUR_MS).toISOString();
}
