import { z } from "zod";
import { priceSchema } from "./price.ts";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_MINUTES = 24 * 60;
const WEEK_MINUTES = DAYS.length * DAY_MINUTES;

function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export const timeWindowSchema = z
  .strictObject({
    days: z.array(z.enum(DAYS)).min(1),
    from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    to: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/)
  })
  .refine(({ from, to }) => from !== to, "from and to must differ. Use 00:00 to 24:00 for all day")
  .meta({
    id: "TimeWindow",
    description:
      "A time range in UK local time, including the start but not the end. If it ends earlier than it starts, it runs past midnight and belongs to the day it starts on."
  });
export type TimeWindow = z.infer<typeof timeWindowSchema>;

/** Counts how many windows cover each minute of the week, starting on Monday at 00:00. */
function countCoverage(windows: readonly TimeWindow[]): Uint16Array {
  const coverage = new Uint16Array(WEEK_MINUTES);
  for (const { days, from, to } of windows) {
    const start = toMinutes(from);
    const length = (toMinutes(to) - start + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
    for (const day of days) {
      const offset = DAYS.indexOf(day) * DAY_MINUTES + start;
      for (let minute = 0; minute < length; minute++) {
        const index = (offset + minute) % WEEK_MINUTES;
        coverage[index] = (coverage[index] ?? 0) + 1;
      }
    }
  }
  return coverage;
}

const windowsSchema = z
  .array(timeWindowSchema)
  .min(1)
  .refine(
    (windows) => countCoverage(windows).every((count) => count <= 1),
    "windows must not overlap"
  );

const dayNightFields = {
  day: priceSchema,
  night: priceSchema,
  nightWindows: windowsSchema
    .nullable()
    .describe("Null if the source does not state the hours. They can depend on the meter.")
};

const singleRateSchema = z
  .strictObject({ type: z.literal("single"), rate: priceSchema })
  .describe("One price at all times.");

const dayNightRateSchema = z
  .strictObject({ type: z.literal("day-night"), ...dayNightFields })
  .describe("Two-rate meters such as Economy 7.");

const timeOfUseRateSchema = z
  .strictObject({
    type: z.literal("time-of-use"),
    periods: z
      .array(z.strictObject({ name: z.string().min(1), rate: priceSchema, windows: windowsSchema }))
      .min(2)
      .refine(
        (periods) =>
          countCoverage(periods.flatMap(({ windows }) => windows)).every((count) => count === 1),
        "periods must cover the whole week with no gaps or overlaps"
      )
  })
  .describe("Set prices for set hours.");

/** Counting from an instant avoids problems when the clocks change. */
const halfHourlyRateSchema = z
  .strictObject({
    type: z.literal("half-hourly"),
    startsAt: z.iso
      .datetime({ offset: true })
      .refine((value) => Date.parse(value) % (30 * 60_000) === 0, "must be on a half hour"),
    rates: z.array(priceSchema).min(1)
  })
  .describe("Consecutive half-hour prices, starting at startsAt.");

const dailyRateSchema = z
  .strictObject({
    type: z.literal("daily"),
    startsOn: z.iso.date(),
    rates: z.array(priceSchema).min(1)
  })
  .describe("Consecutive daily prices, starting on startsOn. Each applies to a UK calendar day.");

const evDeviceRateSchema = z
  .strictObject({
    type: z.literal("ev-device"),
    household: z.strictObject(dayNightFields),
    device: z.strictObject({ peak: priceSchema, offPeak: priceSchema })
  })
  .describe("The home and an EV charger are priced separately.");

export const ratesSchema = z
  .discriminatedUnion("type", [
    singleRateSchema,
    dayNightRateSchema,
    timeOfUseRateSchema,
    halfHourlyRateSchema,
    dailyRateSchema,
    evDeviceRateSchema
  ])
  .meta({ id: "Rates", description: "Unit rates in pence per kWh." });
export type Rates = z.infer<typeof ratesSchema>;
