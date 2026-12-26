import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStore, type Status } from "@tariff-beacon/collectors/store";
import { tariffSchema, type Tariff } from "@tariff-beacon/schema";
import { h } from "preact";
import { render } from "preact-render-to-string";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { loadOverview, readPublished } from "../src/overview/load.ts";
import Overview from "../src/overview/Overview.tsx";
import { getOverview } from "../src/overview/view.ts";

const NOW = new Date("2026-12-25T12:10:00Z");
const JANUARY = "2027-01-01T00:00:00Z";
const price = (incVat: number) => ({ excVat: incVat / 1.05, incVat });

/** An electricity tariff in London from Octopus Energy, with one rate. */
function make(
  name: string,
  unit: number,
  change: Partial<Tariff> = {},
  from = "2026-10-01"
): Tariff {
  const organisation = { id: "octopus-energy", name: "Octopus Energy" };
  return tariffSchema.parse({
    schemaVersion: 1,
    supplier: organisation,
    brand: organisation,
    name,
    sourceId: name.toUpperCase().replaceAll(" ", "-"),
    fuel: "electricity",
    direction: "import",
    region: "_C",
    paymentMethod: "direct-debit",
    pricing: "variable",
    rates: { type: "single", rate: price(unit) },
    standingCharge: price(40),
    contract: { type: "none" },
    exitFee: { type: "none" },
    eligibility: null,
    availability: null,
    provenance: {
      url: "https://api.octopus.energy/v1/products/",
      fetchedAt: "2026-12-25T06:00:00Z",
      effective: { from: from.length === 10 ? `${from}T00:00:00Z` : from, to: null },
      status: "live"
    },
    ...change
  });
}

const during = (tariff: Tariff, from: string, to: string | null): Tariff => ({
  ...tariff,
  provenance: { ...tariff.provenance, effective: { from, to } }
});
const tracker = (date: string, next: string, unit: number, change: Partial<Tariff> = {}) =>
  during(
    make("Octopus Tracker", unit, {
      rates: { type: "daily", startsOn: date, rates: [price(unit)] },
      ...change
    }),
    `${date}T00:00:00Z`,
    `${next}T00:00:00Z`
  );
const agile = (date: string, units: readonly number[], to: string) =>
  during(
    make("Agile Octopus", 0, {
      rates: { type: "half-hourly", startsAt: `${date}T00:00:00Z`, rates: units.map(price) }
    }),
    `${date}T00:00:00Z`,
    to
  );
const fix = (name: string, unit: number, change: Partial<Tariff> = {}) =>
  (["electricity", "gas"] as const).map((fuel) =>
    make(name, fuel === "gas" ? 9 : unit, {
      fuel,
      pricing: "fixed",
      contract: { type: "months", months: 12 },
      ...change
    })
  );

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "published-"));
});
afterEach(() => rm(folder, { recursive: true }));

type SourceStatus = Status["sources"][string];

async function load(tariffs: readonly Tariff[], change: Partial<SourceStatus> = {}, now = NOW) {
  const store = createStore(folder);
  await store.history.add("octopus", tariffs, new Date("2026-12-25T06:00:00Z"));
  await store.writeTariffs("octopus", tariffs);
  const checked = "2026-12-25T06:00:00Z";
  await store.writeStatus({
    sources: {
      octopus: {
        name: "Octopus Energy",
        lastAttemptAt: checked,
        lastSuccessAt: checked,
        isStale: false,
        attention: [],
        ...change
      }
    }
  });
  return loadOverview(await readPublished(folder), "_C", now);
}

test("shows only the price cap if no rates are published", async () => {
  const data = await loadOverview(await readPublished(join(folder, "none")), "_C", NOW);
  const view = getOverview(data, NOW);
  expect(data.sources).toEqual({});
  expect(view.standard.map(({ from, rows }) => [from, rows.map(({ name }) => name)])).toEqual([
    [null, ["Ofgem price cap"]],
    ["2027-01-01T00:00:00.000Z", ["Ofgem price cap"]]
  ]);
  expect(render(h(Overview, { data }))).not.toContain("Tracker");
});

describe("Tracker", () => {
  const days = [
    tracker("2026-12-24", "2026-12-25", 21),
    tracker("2026-12-25", "2026-12-26", 22),
    tracker("2026-12-26", "2026-12-27", 23)
  ];

  test("shows yesterday, today and tomorrow in UK time", async () => {
    const [view] = getOverview(await load(days), NOW).tracker;
    expect(view?.yesterday?.unit).toEqual(price(21));
    expect(view?.today?.unit).toEqual(price(22));
    expect(view?.tomorrow?.unit).toEqual(price(23));
  });

  test("moves on if the page is still open the next day", async () => {
    const data = await load(days);
    const [view] = getOverview(data, new Date("2026-12-26T00:00:00Z")).tracker;
    expect(view?.today?.unit).toEqual(price(23));
    expect(view?.tomorrow).toBeNull();
  });

  test("says when tomorrow's price is not published", async () => {
    const html = render(h(Overview, { data: await load(days.slice(0, 2)) }));
    expect(html).toMatch(/Tomorrow<\/span><span[^>]*>Not published yet/);
  });
});

describe("Agile", () => {
  const units = Array.from({ length: 46 }, (_, index) => (index === 7 ? -2 : 10 + index));

  test("finds the prices now and next, and the lowest and highest of the day", async () => {
    const data = await load([agile("2026-12-25", units, "2026-12-25T23:00:00Z")]);
    const view = getOverview(data, NOW).agile;
    expect(view?.now).toEqual({ from: "2026-12-25T12:00:00.000Z", price: price(34) });
    expect(view?.next?.from).toBe("2026-12-25T12:30:00.000Z");
    expect(view?.today?.low).toEqual({ from: "2026-12-25T03:30:00.000Z", price: price(-2) });
    expect(view?.today?.high.price).toEqual(price(55));
    expect(view?.today?.knownUntil).toBe("2026-12-25T23:00:00.000Z");
    expect(view?.tomorrow).toBeNull();
    expect(render(h(Overview, { data }))).toContain("Prices after 23:00 are to come");
  });

  test("gives no price for a half hour that is not published", async () => {
    const data = await load([agile("2026-12-25", units, "2026-12-25T23:00:00Z")]);
    const at = (time: string) => getOverview(data, new Date(`2026-12-25T${time}:00Z`)).agile;
    expect(at("22:45")).toMatchObject({ now: { price: price(55) }, next: null });
    expect(at("23:15")).toMatchObject({ now: null, next: null });
  });
});

describe("standard variable rates", () => {
  const flexible = make("Flexible Octopus", 26);
  const change = [
    during(flexible, "2026-09-30T23:00:00Z", JANUARY),
    during(make("Flexible Octopus", 33), JANUARY, null)
  ];

  test("shows the rate now and after the next change", async () => {
    const data = await load(change);
    const show = (now: string) =>
      getOverview(data, new Date(now)).standard.map(({ from, rows }) => [
        from,
        rows.find(({ source }) => source)?.rates.electricity?.unit.incVat
      ]);
    expect(show("2026-12-31T23:59:00Z")).toEqual([
      [null, 26],
      ["2027-01-01T00:00:00.000Z", 33]
    ]);
    expect(show("2027-01-01T00:00:00Z")).toEqual([[null, 33]]);
  });

  test("marks a source as out of date if one of the rates shown was not updated", async () => {
    const attention = (product: string) => ({
      attention: [{ product, since: "2026-12-25T06:00:00Z", messages: ["held"] }]
    });
    expect((await load(change, attention("OTHER"))).sources.octopus?.hasProblem).toBe(false);
    const data = await load(change, attention("FLEXIBLE-OCTOPUS"));
    expect(data.sources.octopus?.hasProblem).toBe(true);
    expect(render(h(Overview, { data }))).toContain("Out of date");
  });
});

describe("cheapest fix", () => {
  const names = (view: ReturnType<typeof getOverview>) => view.fixes.map(({ name }) => name);

  test("adds both fuels and the standing charges for a year of typical use", async () => {
    const data = await load(fix("Fix A", 25));
    const { electricity, gas } = data.fixes.typicalUse;
    expect(data.fixes.list[0]?.yearlyCost).toBeCloseTo(25 * electricity + 9 * gas + 2 * 40 * 365);
  });

  test("shows every fix that has the lowest cost", async () => {
    const data = await load([...fix("Fix A", 25), ...fix("Fix B", 24), ...fix("Fix C", 24)]);
    expect(names(getOverview(data, NOW))).toEqual(["Fix B", "Fix C"]);
  });

  test("leaves out fixes that are limited, held back or only for one fuel", async () => {
    const eligibility = { requires: ["electric-vehicle" as const], notes: null };
    const tariffs = [
      ...fix("Fix EV", 10, { eligibility }),
      ...fix("Fix notes", 11, { eligibility: { requires: [], notes: "Staff only" } }),
      ...fix("Fix held", 12),
      ...fix("Fix single", 13).slice(0, 1),
      ...fix("Fix A", 25)
    ];
    const attention = [{ product: "FIX-HELD", since: "2026-12-25T06:00:00Z", messages: ["held"] }];
    expect(names(getOverview(await load(tariffs, { attention }), NOW))).toEqual(["Fix A"]);
  });

  test("moves to the next one when an offer ends", async () => {
    const availability = { from: "2026-12-01T00:00:00Z", to: "2026-12-26T00:00:00Z" };
    const data = await load([...fix("Fix A", 25), ...fix("Fix B", 24, { availability })]);
    expect(names(getOverview(data, NOW))).toEqual(["Fix B"]);
    expect(names(getOverview(data, new Date("2026-12-26T00:00:00Z")))).toEqual(["Fix A"]);
  });

  test.each([
    { change: "electricity only", electricity: 23, gas: 9 },
    { change: "gas only", electricity: 25, gas: 8 },
    { change: "both fuels", electricity: 23, gas: 8 }
  ])("updates the same fixed offer after a rate change ($change)", async ({ electricity, gas }) => {
    const start = "2026-10-01T00:00:00Z";
    const tariffs = fix("Fix A", 25).flatMap((tariff) => {
      const oldRate = tariff.fuel === "electricity" ? 25 : 9;
      const newRate = tariff.fuel === "electricity" ? electricity : gas;
      if (oldRate === newRate) return [tariff];
      const next = { ...tariff, rates: { type: "single" as const, rate: price(newRate) } };
      return [during(tariff, start, JANUARY), during(next, JANUARY, null)];
    });
    const data = await load([...tariffs, ...fix("Fallback", 26)]);

    expect(getOverview(data, NOW).fixes).toMatchObject([
      { name: "Fix A", electricity: { unit: price(25) }, gas: { unit: price(9) } }
    ]);
    expect(getOverview(data, new Date(JANUARY)).fixes).toMatchObject([
      { name: "Fix A", electricity: { unit: price(electricity) }, gas: { unit: price(gas) } }
    ]);
    expect(data.fixes.list.filter(({ name }) => name === "Fix A")).toHaveLength(2);
  });

  test("does not pair fuels whose availability has no overlap", async () => {
    const [electricity, gas] = fix("Fix A", 25);
    const data = await load([
      { ...electricity!, availability: { from: "2026-12-01T00:00:00Z", to: JANUARY } },
      { ...gas!, availability: { from: JANUARY, to: null } }
    ]);
    expect(data.fixes.list).toEqual([]);
  });
});
