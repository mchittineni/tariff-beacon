import type { Tariff } from "@tariff-beacon/schema";
import { describe, expect, test } from "vitest";
import type { CollectorResult } from "../../src/collector.ts";
import { approvals, type Approval } from "../../src/quality/approvals.ts";
import { reviewTariffs, type ReviewOptions } from "../../src/quality/review.ts";
import { loadFixture as load } from "../load-fixture.ts";

const now = new Date("2026-12-23T12:00:00Z");
const SOURCE = "test";
const price = (value: number) => ({ excVat: value, incVat: value });

const withRate = (value: number, change: Partial<Tariff> = {}) =>
  load("single", { rates: { type: "single", rate: price(value) }, ...change });
const startingOn = (tariffs: readonly Tariff[], from: string) =>
  tariffs.map((tariff) => ({
    ...tariff,
    provenance: { ...tariff.provenance, effective: { from, to: null } }
  }));

function review(
  tariffs: readonly Tariff[],
  options: Partial<ReviewOptions> & Pick<Partial<CollectorResult>, "failures"> = {}
) {
  const { failures = [], ...rest } = options;
  const result = { tariffs, failures, excluded: [] };
  return reviewTariffs({ source: SOURCE, result, previous: [], now, approvals: [], ...rest });
}

const getChecks = (options: ReturnType<typeof review>) => [
  ...new Set(options.held.flatMap(({ problems }) => problems.map(({ check }) => check)))
];

describe("good data", () => {
  test.each([
    "single",
    "single-gas",
    "day-night",
    "time-of-use",
    "export",
    "half-hourly",
    "daily",
    "ev-device"
  ])("publishes %s prices", (name) => {
    const tariffs = load(name);
    expect(review(tariffs, { previous: tariffs })).toEqual({ tariffs, held: [], kept: [] });
  });

  test("publishes negative Agile prices", () => {
    const rates = [-20.5, -3, 0, 14, 95.2].map(price);
    const tariffs = load("half-hourly", {
      rates: { type: "half-hourly", startsAt: "2026-12-23T00:00:00Z", rates }
    });
    expect(review(tariffs, { previous: load("half-hourly") }).held).toEqual([]);
  });

  test("publishes a price cap rise that is announced in advance", () => {
    const old = withRate(26.6);
    const tariffs = [...old, ...startingOn(withRate(33.08), "2027-01-01T00:00:00Z")];
    expect(review(tariffs, { previous: old }).held).toEqual([]);
  });

  test("lets a product be withdrawn", () => {
    const products = ["A", "B", "C", "D"].flatMap((sourceId) => load("single", { sourceId }));
    const left = products.filter(({ sourceId }) => sourceId !== "D");
    expect(review(left, { previous: products })).toEqual({ tariffs: left, held: [], kept: [] });
  });
});

describe("price ranges", () => {
  test.each([
    ["a unit rate in pounds", withRate(0.27)],
    ["a free fixed tariff", withRate(0)],
    ["a negative fixed rate", withRate(-5)],
    ["a unit rate that is far too high", withRate(2659)],
    ["a standing charge in pence a year", load("single", { standingCharge: price(15_106) })],
    [
      "an exit fee that is far too high",
      load("single", { exitFee: { type: "fixed", amount: price(500_000) } })
    ],
    [
      "a negative daily price",
      load("daily", { rates: { type: "daily", startsOn: "2026-12-23", rates: [price(-1)] } })
    ],
    [
      "one bad half hour",
      load("half-hourly", {
        rates: {
          type: "half-hourly",
          startsAt: "2026-12-23T00:00:00Z",
          rates: [price(15), price(1500)]
        }
      })
    ]
  ])("holds back %s", (_name, tariffs) => {
    const result = review(tariffs);
    expect(getChecks(result)).toEqual(["price-range"]);
    expect(result.tariffs).toEqual([]);
  });
});

describe("price moves", () => {
  test("holds back a sudden change and keeps the last good data", () => {
    const previous = withRate(26.6);
    const result = review(withRate(45), { previous });
    expect(getChecks(result)).toEqual(["price-move"]);
    expect(result.held[0]?.problems[0]?.message).toContain("26.6p to 45p");
    expect(result.tariffs).toEqual(previous);
    expect(result.kept).toEqual([previous[0]?.sourceId]);
  });

  test("holds back a sudden fall, which would look like a good deal", () => {
    expect(getChecks(review(withRate(13), { previous: withRate(26.6) }))).toEqual(["price-move"]);
  });

  test("holds back a sudden change that starts before the published price", () => {
    const previous = startingOn(withRate(25), "2026-12-10T00:00:00Z");
    const early = (value: number) => startingOn(withRate(value), "2026-12-05T00:00:00Z");
    const result = review(early(90), { previous });
    expect(getChecks(result)).toEqual(["price-move"]);
    expect(result.held[0]?.problems[0]?.message).toContain("25p to 90p");
    expect(review(early(26), { previous }).held).toEqual([]);
  });

  test("checks a future price against the current one, even on the first run", () => {
    const tariffs = [...withRate(26.6), ...startingOn(withRate(60), "2027-01-01T00:00:00Z")];
    expect(getChecks(review(tariffs))).toEqual(["price-move"]);
  });

  test("holds back a sudden standing charge change on a half-hourly tariff", () => {
    const tariffs = load("half-hourly", { standingCharge: price(120) });
    expect(getChecks(review(tariffs, { previous: load("half-hourly") }))).toEqual(["price-move"]);
  });

  test("holds back one time-of-use period that changes", () => {
    const previous = load("time-of-use");
    const tariffs = previous.map((tariff) => {
      if (tariff.rates.type !== "time-of-use") throw new Error("Wrong fixture");
      const [first, ...others] = tariff.rates.periods;
      if (!first) throw new Error("Wrong fixture");
      const periods = [{ ...first, rate: price((first.rate.incVat ?? 0) * 2) }, ...others];
      return { ...tariff, rates: { ...tariff.rates, periods } };
    });
    expect(getChecks(review(tariffs, { previous }))).toEqual(["price-move"]);
  });

  test("ignores a tiny price that doubles", () => {
    const make = (value: number) => load("single", { standingCharge: price(value) });
    expect(review(make(4), { previous: make(2) }).held).toEqual([]);
  });
});

describe("missing regions", () => {
  const withoutLondon = load("single").filter(({ region }) => region !== "_C");

  test("holds back a tariff without a price in every region", () => {
    const result = review(withoutLondon);
    expect(getChecks(result)).toEqual(["missing-regions"]);
    expect(result.held[0]?.problems[0]?.message).toContain("_C");
  });

  test("a future price does not count as a current one", () => {
    const london = load("single").filter(({ region }) => region === "_C");
    const tariffs = [...withoutLondon, ...startingOn(london, "2027-01-01T00:00:00Z")];
    expect(getChecks(review(tariffs))).toEqual(["missing-regions"]);
  });

  test("holds back a product that loses its gas prices", () => {
    const electricity = load("single", { sourceId: "DUAL" });
    const previous = [...electricity, ...load("single-gas", { sourceId: "DUAL" })];
    const result = review(electricity, { previous });
    expect(getChecks(result)).toEqual(["missing-regions"]);
    expect(result.tariffs).toEqual(previous);
  });
});

describe("product count", () => {
  const products = ["A", "B", "C", "D"].flatMap((sourceId) => load("single", { sourceId }));

  test("holds back the whole source after a large drop", () => {
    const result = review(load("single", { sourceId: "A" }), { previous: products });
    expect(result.held).toMatchObject([{ product: null, problems: [{ check: "product-count" }] }]);
    expect(result.tariffs).toEqual(products);
  });

  test("holds back an empty list, even on the first run", () => {
    expect(getChecks(review([]))).toEqual(["product-count"]);
  });

  test("an approval allows a smaller list but never an empty one", () => {
    const approval: Approval = {
      source: SOURCE,
      check: "product-count",
      reason: "The supplier confirmed that three products were withdrawn",
      until: null
    };
    const smaller = review(load("single", { sourceId: "A" }), {
      previous: products,
      approvals: [approval]
    });
    expect(smaller.held).toEqual([]);
    const empty = review([], { previous: products, approvals: [approval] });
    expect(getChecks(empty)).toEqual(["product-count"]);
    expect(empty.tariffs).toEqual(products);
  });
});

test("one bad product does not hold back the others, and a failed one keeps its old data", () => {
  const good = load("single", { sourceId: "GOOD" });
  const failed = load("single", { sourceId: "FAILED" });
  const result = review([...good, ...withRate(0.27, { sourceId: "BAD" })], {
    previous: failed,
    failures: [{ code: "FAILED", error: new Error("No current price") }]
  });
  expect(result.tariffs).toEqual([...good, ...failed]);
  expect(result.held.map(({ product }) => product)).toEqual(["BAD"]);
  expect(result.kept).toEqual(["FAILED"]);
});

describe("approvals", () => {
  const product = load("single")[0]?.sourceId ?? "";
  const common = { source: SOURCE, product, reason: "Checked on the supplier's website" };
  const move: Approval = { ...common, check: "price-move", until: "2026-12-23" };
  const options = { previous: withRate(26.6) };

  test("publish a change that a person confirmed", () => {
    const tariffs = withRate(45);
    expect(review(tariffs, { ...options, approvals: [move] }).tariffs).toEqual(tariffs);
  });

  test.each([
    ["has ended", { ...move, until: "2026-12-22" }],
    ["is for another product", { ...move, product: "OTHER" }],
    ["is for another source", { ...move, source: "other" }],
    ["is for another check", { ...common, check: "price-range", until: null }]
  ] satisfies [string, Approval][])("do not apply if one %s", (_name, approval) => {
    expect(getChecks(review(withRate(45), { ...options, approvals: [approval] }))).toEqual([
      "price-move"
    ]);
  });

  test("still notice when an expected region is lost", () => {
    const approval: Approval = {
      ...common,
      check: "missing-regions",
      regions: ["_A", "_C"],
      until: null
    };
    const keep = (...regions: string[]) =>
      load("single").filter(({ region }) => regions.includes(region));
    expect(review(keep("_A", "_C"), { approvals: [approval] }).held).toEqual([]);
    expect(getChecks(review(keep("_A"), { approvals: [approval] }))).toEqual(["missing-regions"]);
  });

  test("the saved list is valid", () => {
    expect(approvals.length).toBeGreaterThan(0);
  });
});
