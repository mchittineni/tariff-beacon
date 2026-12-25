import { regions } from "@tariff-beacon/regions";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, expect, test, vi } from "vitest";
import RegionFinder from "../src/components/RegionFinder.astro";
import { describeLookup, readSavedRegion, regionPath, saveRegion } from "../src/lib/region.ts";

const london = regions.find(({ slug }) => slug === "london")!;

function useStorage(entries: [string, string][] = []) {
  const items = new Map(entries);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value)
  });
  return items;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("saves only the region", () => {
  const items = useStorage();
  expect(readSavedRegion()).toBeNull();
  saveRegion(london);
  expect([...items]).toEqual([["tariff-beacon:region", "_C"]]);
  expect(readSavedRegion()).toEqual(london);
});

test("ignores a saved value that is not a region", () => {
  useStorage([["tariff-beacon:region", "toString"]]);
  expect(readSavedRegion()).toBeNull();
});

test("works when the browser blocks storage", () => {
  const block = () => {
    throw new Error("Blocked");
  };
  vi.stubGlobal("localStorage", { getItem: block, setItem: block });
  expect(() => saveRegion(london)).not.toThrow();
  expect(readSavedRegion()).toBeNull();
});

test.each(["choose", "not-found", "unavailable"] as const)(
  "points to the list of regions when a lookup is %s",
  (status) => {
    const result = status === "choose" ? { status, suggestions: [london] } : { status };
    expect(describeLookup(result)).toContain("below");
  }
);

test("lists every region, and never puts the postcode in an address", async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(RegionFinder, { props: { current: "_C" } });
  for (const region of regions) expect(html).toContain(`href="${regionPath(region)}"`);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  // Without a script the form stays hidden. Without a name the input is never submitted.
  expect(html).toMatch(/<form[^>]* hidden/);
  expect(html.match(/<input[^>]*>/)?.[0]).not.toContain(" name=");
});
