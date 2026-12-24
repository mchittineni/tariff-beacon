import { z } from "zod";

const instant = z.iso.datetime({ offset: true });

const attentionSchema = z.strictObject({
  product: z.string().nullable().describe("The product code, or null for the whole source."),
  since: instant.describe("When the problem was first seen."),
  messages: z.array(z.string()).min(1)
});
export type Attention = z.infer<typeof attentionSchema>;

const sourceStatusSchema = z.strictObject({
  name: z.string(),
  lastAttemptAt: instant,
  lastSuccessAt: instant
    .nullable()
    .describe(
      "When the full list was last collected and published, apart from any products below."
    ),
  isStale: z.boolean().describe("True if the last full refresh failed, so all data is older."),
  attention: z
    .array(attentionSchema)
    .describe("Products that were not updated. Any older data for them is still published.")
});
export type SourceStatus = z.infer<typeof sourceStatusSchema>;

export const statusSchema = z.strictObject({
  sources: z.record(z.string(), sourceStatusSchema)
});
export type Status = z.infer<typeof statusSchema>;
