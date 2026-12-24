import { writeFile } from "node:fs/promises";
import { createTariffJsonSchema } from "./json-schema.ts";

await writeFile(
  new URL("../tariff.schema.json", import.meta.url),
  JSON.stringify(createTariffJsonSchema(), null, 2)
);
