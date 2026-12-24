import { regionCodeSchema } from "@tariff-beacon/schema";
import { z } from "zod";
import data from "../../data/approvals.json" with { type: "json" };

const text = z.string().trim().min(1);

const commonFields = {
  source: text.describe("The collector's id."),
  reason: text.describe("How a person confirmed that the data is right."),
  until: z.iso.date().nullable().describe("The last day it applies, or null if it is permanent.")
};

const approvalSchema = z.discriminatedUnion("check", [
  z.strictObject({ ...commonFields, check: z.literal("product-count") }),
  z.strictObject({
    ...commonFields,
    check: z.literal("missing-regions"),
    product: text,
    regions: z.array(regionCodeSchema).describe("The regions that must still have a price.")
  }),
  z.strictObject({
    ...commonFields,
    check: z.enum(["price-range", "price-move"]),
    product: text
  })
]);
export type Approval = z.infer<typeof approvalSchema>;

/** Problems that a person has checked and found to be right. */
export const approvals: readonly Approval[] = z.array(approvalSchema).parse(data);
