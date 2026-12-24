import { regionCodeSchema } from "@tariff-beacon/schema";
import { z } from "zod";

/** A yearly maximum in pounds, without VAT, as printed by Ofgem. */
const limitSchema = z
  .strictObject({
    noUse: z.number().positive().describe("With no energy used. This is the standing charge."),
    typicalUse: z.number().positive().describe("With the period's typical use.")
  })
  .refine(({ noUse, typicalUse }) => typicalUse > noUse, "typicalUse must be more than noUse");

const METERS = ["electricity", "electricity-multi-rate", "gas"] as const;
const PAYMENT_METHODS = ["direct-debit", "standard-credit", "prepayment"] as const;

/** `electricity-multi-rate` covers Economy 7 and similar meters. */
export type CapMeter = (typeof METERS)[number];
export type CapPaymentMethod = (typeof PAYMENT_METHODS)[number];

export const capPeriodSchema = z
  .strictObject({
    firstDay: z.iso.date(),
    lastDay: z.iso.date(),
    url: z.url({ protocol: /^https$/, hostname: /^www\.ofgem\.gov\.uk$/ }),
    vatPercent: z.strictObject({ electricity: z.number().min(0), gas: z.number().min(0) }),
    typicalUseKwh: z.record(z.enum(METERS), z.number().positive()),
    limits: z.record(
      z.enum(PAYMENT_METHODS),
      z.record(z.enum(METERS), z.record(regionCodeSchema, limitSchema))
    )
  })
  .refine(({ firstDay, lastDay }) => lastDay > firstDay, "lastDay must be after firstDay");
export type CapPeriod = z.infer<typeof capPeriodSchema>;

function dayAfter(date: string): string {
  return new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
}

/** Every loaded period, oldest first, with no gaps or overlaps. */
export const capPeriodsSchema = z
  .array(capPeriodSchema)
  .min(1)
  .refine(
    (periods) =>
      periods.every((period, index) => {
        const next = periods[index + 1];
        return !next || next.firstDay === dayAfter(period.lastDay);
      }),
    "periods must be in order, with no gaps or overlaps"
  );
