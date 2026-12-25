import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Price from "../src/components/Price.astro";
import RateSource from "../src/components/RateSource.astro";

const container = await AstroContainer.create();
const props = {
  provenance: { status: "cap-estimate", url: "https://www.ofgem.gov.uk/cap" },
  sourceName: "Ofgem",
  checkedAt: "2026-12-25T06:00:00Z"
};
const visibleStale = /<span data-stale(?![^>]*hidden)/;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

test("a rate shows its label, source and last update", async () => {
  const html = await container.renderToString(RateSource, { props });
  expect(html).toContain("Estimate");
  expect(html).toContain('href="https://www.ofgem.gov.uk/cap"');
  expect(html).toContain("25 Dec 2026, 06:00");
  expect(html).not.toMatch(visibleStale);
});

test("a rate that was not updated is marked as out of date", async () => {
  vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
  expect(await container.renderToString(RateSource, { props })).toMatch(visibleStale);
});

test("an old price is not called live", async () => {
  const live = { ...props, provenance: { ...props.provenance, status: "live" } };
  const visibleLive = /<span data-live(?![^>]*hidden)/;
  expect(await container.renderToString(RateSource, { props: live })).toMatch(visibleLive);
  vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
  expect(await container.renderToString(RateSource, { props: live })).not.toMatch(visibleLive);
});

test("a price always says if VAT is included", async () => {
  const render = (price: object) =>
    container.renderToString(Price, { props: { price, per: "kWh" } });
  expect(await render({ excVat: 20, incVat: 21 })).toMatch(/21\.00p[^]*per kWh, inc\. VAT/);
  expect(await render({ excVat: 20, incVat: null })).toMatch(/20\.00p[^]*per kWh, exc\. VAT/);
});
