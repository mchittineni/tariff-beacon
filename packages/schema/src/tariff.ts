import { z } from "zod";
import { chargeSchema } from "./price.ts";
import { ratesSchema } from "./rates.ts";

export const fuelSchema = z.enum(["electricity", "gas"]);
export type Fuel = z.infer<typeof fuelSchema>;

export const regionCodeSchema = z
  .enum(["_A", "_B", "_C", "_D", "_E", "_F", "_G", "_H", "_J", "_K", "_L", "_M", "_N", "_P"])
  .describe("One of the 14 electricity distribution regions of Great Britain.");
export type RegionCode = z.infer<typeof regionCodeSchema>;

export const paymentMethodSchema = z
  .enum(["direct-debit", "standard-credit", "prepayment", "other"])
  .describe("Standard credit means paying each bill by card, transfer, cash or cheque.");
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

const text = z.string().trim().min(1);
const instant = z.iso.datetime({ offset: true });

function endsAfterStart({ from, to }: { from: string; to: string | null }): boolean {
  return to === null || Date.parse(to) > Date.parse(from);
}

const periodSchema = z
  .strictObject({ from: instant, to: instant.nullable() })
  .refine(endsAfterStart, "to must be later than from")
  .meta({ id: "Period", description: "A null end means that no end date has been announced." });

const organisationSchema = z
  .strictObject({ id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), name: text })
  .meta({
    id: "Organisation",
    description: "The id is permanent, for use in links and history. The name can change."
  });

const contractSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("none") }),
  z.strictObject({ type: z.literal("months"), months: z.int().positive() }),
  z.strictObject({ type: z.literal("end-date"), endsOn: z.iso.date() })
]);

const exitFeeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("none") }),
  z
    .strictObject({ type: z.literal("fixed"), amount: chargeSchema })
    .describe("One amount for each fuel, in pence."),
  z.strictObject({ type: z.literal("other"), description: text })
]);

const eligibilitySchema = z.strictObject({
  requires: z.array(
    z.enum([
      "smart-meter",
      "electric-vehicle",
      "heat-pump",
      "solar",
      "battery",
      "new-customer",
      "existing-customer"
    ])
  ),
  notes: text.nullable()
});

export const provenanceSchema = z.strictObject({
  url: z.url({ protocol: /^https$/ }),
  fetchedAt: instant,
  effective: periodSchema.describe("When these prices apply. A price change creates a new record."),
  status: z.enum(["live", "cap-estimate", "community"])
});
export type Provenance = z.infer<typeof provenanceSchema>;

/** Increase this for a breaking change. See the package README. */
export const SCHEMA_VERSION = 1;

export const tariffSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    supplier: organisationSchema.describe("The licensed supplier."),
    brand: organisationSchema.describe("The name customers see. Often the same as the supplier."),
    name: text,
    sourceId: text.describe(
      "The product code or ID used by the source. It is shared by every region of a tariff."
    ),
    offerId: text
      .optional()
      .describe(
        "Shared by the electricity and gas records of one offer, for sources that can give them different product codes. Without it, they share a sourceId."
      ),
    fuel: fuelSchema,
    direction: z.enum(["import", "export"]),
    region: regionCodeSchema,
    paymentMethod: paymentMethodSchema,
    pricing: z.enum(["fixed", "variable"]).nullable(),
    rates: ratesSchema,
    standingCharge: chargeSchema.describe("Pence per day."),
    contract: contractSchema.nullable(),
    exitFee: exitFeeSchema.nullable(),
    eligibility: eligibilitySchema.nullable(),
    availability: periodSchema.nullable().describe("When new customers can sign up."),
    provenance: provenanceSchema
  })
  .refine(({ fuel, direction }) => fuel === "electricity" || direction === "import", {
    message: "gas cannot be exported",
    path: ["direction"]
  })
  .refine(({ fuel, rates }) => fuel === "electricity" || ["single", "daily"].includes(rates.type), {
    message: "gas can only have single or daily rates",
    path: ["rates", "type"]
  })
  .meta({
    title: "Tariff",
    description:
      "The prices of one tariff for one fuel, region and payment method over one period. Null means the source does not say. It never means zero or none."
  });
export type Tariff = z.infer<typeof tariffSchema>;
