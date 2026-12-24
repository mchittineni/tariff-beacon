import { regionCodeSchema } from "@tariff-beacon/schema";
import { expect, test } from "vitest";
import { getRegion, regions } from "../src/index.ts";

test("covers every region code once", () => {
  expect(regions.map((region) => region.code)).toEqual(regionCodeSchema.options);
});

test("names and slugs are unique, and slugs are safe in a URL", () => {
  expect(new Set(regions.map((region) => region.name)).size).toBe(14);
  expect(new Set(regions.map((region) => region.slug)).size).toBe(14);
  for (const { slug } of regions) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
});

test("finds a region by code", () => {
  expect(getRegion("_C")).toEqual({ code: "_C", name: "London", slug: "london" });
});
