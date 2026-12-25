import { timeWindowSchema, type Price, type Rates, type TimeWindow } from "@tariff-beacon/schema";
import { addDays, startOfUkDay, toUkTime } from "../uk-time.ts";
import { isSamePrice, type Segment } from "./segments.ts";

const HALF_HOUR_MS = 30 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Hours that stay the same for this many days in a row cannot differ at weekends. */
const STABLE_DAYS = 7;
const EVERY_DAY = timeWindowSchema.shape.days.element.options;

export type RateShape = "steady" | "daily" | "half-hourly" | "time-of-use";

/** Works out how a price behaves from about a week of rates. */
export function detectShape(segments: readonly Segment<Price>[], isTracker: boolean): RateShape {
  const lengths = segments.map(({ from, to }) => to - from);
  // The clocks change twice a year, so a day can have 23, 24 or 25 hours.
  if (lengths.some((length) => length < 23 * HOUR_MS)) {
    return lengths.every((length) => length === HALF_HOUR_MS) ? "half-hourly" : "time-of-use";
  }
  const singleDays = lengths.filter((length) => length <= 25 * HOUR_MS).length;
  return isTracker || singleDays >= 3 ? "daily" : "steady";
}

/** The given date, or the first whole UK day with prices if the tariff is newer than that. */
function getFirstDay(segments: readonly Segment<Price>[], date: string): string {
  const start = segments[0]?.from ?? -Infinity;
  if (start <= startOfUkDay(date)) return date;
  const first = toUkTime(start).date;
  return start === startOfUkDay(first) ? first : addDays(first, 1);
}

/** The rates within one UK day, or null if they do not cover all of it. */
function getDay(segments: readonly Segment<Price>[], date: string): Segment<Price>[] | null {
  const start = startOfUkDay(date);
  const end = startOfUkDay(addDays(date, 1));
  const day = segments
    .filter(({ from, to }) => from < end && to > start)
    .map(({ from, to, value }) => ({ from: Math.max(from, start), to: Math.min(to, end), value }));
  return day[0]?.from === start && day.at(-1)?.to === end ? day : null;
}

export function toDailyRates(
  segments: readonly Segment<Price>[],
  firstDate: string
): Segment<Rates>[] {
  const days: Segment<Rates>[] = [];
  for (let date = getFirstDay(segments, firstDate); ; date = addDays(date, 1)) {
    const [first, ...others] = getDay(segments, date) ?? [];
    if (!first) return days;
    if (others.length > 0) throw new Error(`More than one price on ${date}`);
    // Stop at a price with no end, or this would never finish.
    days.push({ ...first, value: { type: "daily", startsOn: date, rates: [first.value] } });
    if (segments.at(-1)?.to === Infinity && segments.at(-1)?.value === first.value) return days;
  }
}

/** One entry for each day. The latest day is often published without its last hour. */
export function toHalfHourlyRates(
  segments: readonly Segment<Price>[],
  firstDate: string
): Segment<Rates>[] {
  const firstDay = getFirstDay(segments, firstDate);
  const days = new Map<string, Segment<Price>[]>();
  for (const segment of segments) {
    const { date } = toUkTime(segment.from);
    if (date >= firstDay) days.set(date, [...(days.get(date) ?? []), segment]);
  }
  return [...days].map(([date, day]) => {
    const from = startOfUkDay(date);
    if (day[0]?.from !== from) throw new Error(`Rates for ${date} do not start at midnight`);
    return {
      from,
      to: day.at(-1)?.to ?? from,
      value: {
        type: "half-hourly",
        startsAt: new Date(from).toISOString(),
        rates: day.map(({ value }) => value)
      }
    };
  });
}

interface DayWindow {
  from: string;
  to: string;
  price: Price;
}

function toDayWindows(day: readonly Segment<Price>[]): DayWindow[] {
  const windows: DayWindow[] = [];
  for (const { from, to, value } of day) {
    const last = windows.at(-1);
    const end = toUkTime(to).time === "00:00" ? "24:00" : toUkTime(to).time;
    if (last && isSamePrice(last.price, value)) last.to = end;
    else windows.push({ from: toUkTime(from).time, to: end, price: value });
  }
  return windows;
}

function toPeriods(windows: readonly DayWindow[]): Rates {
  const [first] = windows;
  if (first && windows.length === 1) return { type: "single", rate: first.price };

  const groups: { rate: Price; windows: TimeWindow[] }[] = [];
  for (const { from, to, price } of windows) {
    const window = { days: [...EVERY_DAY], from, to };
    const group = groups.find(({ rate }) => isSamePrice(rate, price));
    if (group) group.windows.push(window);
    else groups.push({ rate: price, windows: [window] });
  }
  for (const group of groups) {
    const early = group.windows.find(({ from }) => from === "00:00");
    const late = group.windows.find(({ to }) => to === "24:00");
    if (!early || !late || early === late) continue;
    late.to = early.to;
    group.windows = group.windows.filter((window) => window !== early);
  }

  groups.sort((a, b) => (a.rate.incVat ?? 0) - (b.rate.incVat ?? 0));
  const names =
    groups.length === 2
      ? ["Off-peak", "Peak"]
      : groups.length === 3
        ? ["Off-peak", "Day", "Peak"]
        : groups.map((_, index) => `Rate ${index + 1}`);
  return {
    type: "time-of-use",
    periods: groups.map((group, index) => ({ name: names[index] ?? "", ...group }))
  };
}

/** Days in a row with the same hours. A run is a part of it with the same prices too. */
interface Era {
  readonly hours: string;
  readonly runs: { from: number; key: string; windows: DayWindow[] }[];
  days: number;
}

/**
 * Finds the hours and prices for each day and joins days that are the same.
 *
 * Only daily patterns are supported. If hours differ between days, such as at weekends, this throws
 * instead of publishing hours that would be wrong on some days. New hours are used once they have
 * been the same for a week. Earlier days that do not fit a pattern are left out.
 */
export function toTimeOfUseRates(
  segments: readonly Segment<Price>[],
  firstDate: string,
  today: string
): Segment<Rates>[] {
  const eras: Era[] = [];
  for (let date = firstDate; ; date = addDays(date, 1)) {
    const day = getDay(segments, date);
    if (!day) {
      if (date > today) break;
      if (eras.length > 0 || date === today) throw new Error(`Rates are missing on ${date}`);
      continue;
    }
    const windows = toDayWindows(day);
    const hours = windows.map(({ from, to }) => `${from}-${to}`).join(" ");
    let era = eras.at(-1);
    if (era?.hours !== hours) {
      era = { hours, runs: [], days: 0 };
      eras.push(era);
    }
    era.days += 1;
    const key = JSON.stringify(windows);
    if (era.runs.at(-1)?.key !== key) era.runs.push({ from: startOfUkDay(date), key, windows });
  }

  const isStable = ({ days }: Era) => eras.length === 1 || days >= STABLE_DAYS;
  const latest = eras.at(-1);
  if (latest && !isStable(latest)) throw new Error("Time-of-use hours are not the same every day");

  // Find where each run ends before leaving any out, so that a gap stays a gap.
  return eras
    .flatMap((era) => era.runs.map((run) => ({ ...run, isStable: isStable(era) })))
    .map((run, index, all) => ({ ...run, to: all[index + 1]?.from ?? Infinity }))
    .filter((run) => run.isStable)
    .map(({ from, to, windows }) => ({ from, to, value: toPeriods(windows) }));
}
