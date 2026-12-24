import { z } from "zod";
import { tariffSchema } from "./tariff.ts";

export function createTariffJsonSchema() {
  return z.toJSONSchema(tariffSchema);
}
