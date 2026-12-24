import { z } from "zod";

/**
 * A price in pence, stored exactly as the source gives it.
 * Either figure can be null if the source leaves it out, but not both. Never derive one from the
 * other here: the VAT rate differs by fuel and changes over time.
 */
export const priceSchema = z
  .union([
    z.strictObject({ excVat: z.number(), incVat: z.number().nullable() }),
    z.strictObject({ excVat: z.null(), incVat: z.number() })
  ])
  .refine(
    ({ excVat, incVat }) =>
      excVat === null || incVat === null || Math.abs(incVat) >= Math.abs(excVat),
    "incVat must not be smaller than excVat"
  )
  .meta({
    id: "Price",
    description:
      "A price in pence, as given by the source. One VAT figure can be null if the source leaves it out."
  });
export type Price = z.infer<typeof priceSchema>;

/** A price that cannot be negative, such as a standing charge or a fee. */
export const chargeSchema = priceSchema
  .refine(({ excVat, incVat }) => (excVat ?? 0) >= 0 && (incVat ?? 0) >= 0, "must not be negative")
  .meta({ id: "Charge", description: "A price in pence that cannot be negative." });
