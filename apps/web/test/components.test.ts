import { h } from "preact";
import { render } from "preact-render-to-string";
import { expect, test } from "vitest";
import Price from "../src/components/Price.tsx";
import RateSource from "../src/components/RateSource.tsx";

const props = {
  provenance: { status: "cap-estimate", url: "https://www.ofgem.gov.uk/cap" },
  sourceName: "Ofgem",
  checkedAt: "2026-12-25T06:00:00Z",
  builtAt: "2026-12-25T12:00:00Z"
} as const;
const live = { ...props, provenance: { ...props.provenance, status: "live" } } as const;
const later = "2026-12-27T12:00:00Z";

test("a rate shows its label, source and last update", () => {
  const html = render(h(RateSource, props));
  expect(html).toContain("Estimate");
  expect(html).toContain('href="https://www.ofgem.gov.uk/cap"');
  expect(html).toContain("25 Dec 2026, 06:00");
  expect(html).not.toContain("Out of date");
});

test("a rate that was not updated is marked as out of date", () => {
  const html = render(h(RateSource, { ...props, builtAt: later }));
  expect(html).toContain("Estimate");
  expect(html).toContain("Out of date");
});

test("an old price is not called live", () => {
  expect(render(h(RateSource, live))).toContain("Live");
  for (const change of [{ builtAt: later }, { hasProblem: true }]) {
    const html = render(h(RateSource, { ...live, ...change }));
    expect(html).toContain("Out of date");
    expect(html).not.toContain("Live");
  }
});

test("a price always says if VAT is included", () => {
  const show = (incVat: number | null) =>
    render(h(Price, { price: { excVat: 20, incVat }, per: "kWh" }));
  expect(show(21)).toMatch(/21\.00p.*per kWh, inc\. VAT/);
  expect(show(null)).toMatch(/20\.00p.*per kWh, exc\. VAT/);
});
