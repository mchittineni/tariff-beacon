import data from "../data/caps.json" with { type: "json" };
import { capPeriodsSchema, type CapPeriod } from "./period-schema.ts";

export const capPeriods: readonly CapPeriod[] = capPeriodsSchema.parse(data);
