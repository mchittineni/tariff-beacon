import { readFileSync } from "node:fs";
import { regionCodeSchema, tariffSchema, type Tariff } from "@tariff-beacon/schema";

/** Real prices for London, from the schema package, repeated in every region. */
export function loadFixture(name: string, change: Partial<Tariff> = {}): Tariff[] {
  const url = new URL(`../../schema/fixtures/${name}.json`, import.meta.url);
  const tariff = tariffSchema.parse(JSON.parse(readFileSync(url, "utf8")));
  const effective = { from: "2026-12-01T00:00:00Z", to: null };
  const provenance = { ...tariff.provenance, effective };
  return regionCodeSchema.options.map((region) => ({ ...tariff, provenance, region, ...change }));
}
