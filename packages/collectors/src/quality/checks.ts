import {
  regionCodeSchema,
  type Price,
  type Rates,
  type RegionCode,
  type Tariff
} from "@tariff-beacon/schema";

export type CheckName = "price-range" | "price-move" | "missing-regions" | "product-count";

export interface Problem {
  readonly check: CheckName;
  readonly message: string;
}

type Range = readonly [min: number, max: number];

/**
 * The widest prices we accept without a person checking them, in pence. They are based on the
 * prices collected on 24 December 2026, with room for change. They catch mistakes such as pounds
 * instead of pence. They cannot catch a small error.
 */
const UNIT_RANGES: Readonly<Record<"electricity" | "gas" | "export", Range>> = {
  electricity: [2, 100],
  gas: [2, 40],
  export: [0, 60]
};
/** Wholesale prices can be negative, and Agile reached 95p in December 2026. */
const HALF_HOURLY_RANGE: Range = [-100, 120];
const DAILY_MIN = 0;
const STANDING_CHARGE_RANGES: Readonly<Record<Tariff["fuel"], Range>> = {
  electricity: [0, 200],
  gas: [0, 80]
};
const EXIT_FEE_RANGE: Range = [0, 30_000];

/** The largest real change we have seen is 40%, when the gas price cap rose in January 2027. */
const MAX_CHANGE = 0.5;
/** Ignore smaller moves, because a tiny price can double without it mattering. */
const MIN_UNIT_MOVE = 1;
const MIN_STANDING_MOVE = 5;

const ALL_REGIONS = regionCodeSchema.options;
const MAX_PRODUCT_DROP = 0.25;

// The schema makes sure that at least one figure is given.
const toPence = (price: Price) => (price.incVat ?? price.excVat) as number;
const formatPence = (value: number) => `${Math.round(value * 100) / 100}p`;

/** The separate prices in a set of rates, in an order that does not change between days. */
function getUnitRates(rates: Rates): number[] {
  switch (rates.type) {
    case "single":
      return [toPence(rates.rate)];
    case "day-night":
      return [rates.day, rates.night].map(toPence);
    case "time-of-use":
      return rates.periods.map(({ rate }) => toPence(rate)).sort((a, b) => a - b);
    case "ev-device":
      return [
        rates.household.day,
        rates.household.night,
        rates.device.peak,
        rates.device.offPeak
      ].map(toPence);
    case "half-hourly":
    case "daily":
      return rates.rates.map(toPence);
  }
}

function getUnitRange({ rates, direction, fuel }: Tariff): Range {
  if (rates.type === "half-hourly") return HALF_HOURLY_RANGE;
  const [min, max] = UNIT_RANGES[direction === "export" ? "export" : fuel];
  return rates.type === "daily" ? [DAILY_MIN, max] : [min, max];
}

function describeRecord({ fuel, region, paymentMethod }: Tariff): string {
  return `${fuel}, region ${region}, ${paymentMethod}`;
}

/** Finds prices that are too high or too low to be right. */
export function checkRanges(tariffs: readonly Tariff[]): Problem[] {
  return tariffs.flatMap((tariff) => {
    const { exitFee, fuel, standingCharge } = tariff;
    const unitRange = getUnitRange(tariff);
    const values: [string, number, Range][] = [
      ...getUnitRates(tariff.rates).map((rate): [string, number, Range] => [
        "unit rate",
        rate,
        unitRange
      ]),
      ["standing charge", toPence(standingCharge), STANDING_CHARGE_RANGES[fuel]]
    ];
    if (exitFee?.type === "fixed") {
      values.push(["exit fee", toPence(exitFee.amount), EXIT_FEE_RANGE]);
    }
    return values
      .filter(([, value, [min, max]]) => value < min || value > max)
      .map(([label, value, [min, max]]) => ({
        check: "price-range" as const,
        message: `${label} of ${formatPence(value)} is outside ${min}p to ${max}p (${describeRecord(tariff)})`
      }));
  });
}

const startOf = ({ provenance }: Tariff) => Date.parse(provenance.effective.from);

/** Everything that has its own series of prices over time. */
function getSeriesKey({ fuel, direction, region, paymentMethod, rates }: Tariff): string {
  return [fuel, direction, region, paymentMethod, rates.type].join(" ");
}

function isBigMove(before: number, after: number, minMove: number): boolean {
  const move = Math.abs(after - before);
  return move > minMove && move > Math.min(Math.abs(before), Math.abs(after)) * MAX_CHANGE;
}

/**
 * Compares each price with the one before it, and with the last published version of itself. If
 * there is nothing before it, it is compared with the first published price.
 * Half-hourly and daily unit rates follow the market, so only their standing charges are compared.
 */
export function checkMoves(tariffs: readonly Tariff[], previous: readonly Tariff[]): Problem[] {
  const series = Map.groupBy([...previous, ...tariffs], getSeriesKey);
  const isNew = new Set(tariffs);
  return [...series.values()].flatMap((records) => {
    // Sorting keeps the order of records with the same start, so the published one comes first.
    const sorted = records.toSorted((a, b) => startOf(a) - startOf(b));
    return sorted.flatMap((after, index): Problem[] => {
      // A new price can start before every published one, for example after a correction.
      const before = sorted[index - 1] ?? sorted.find((record) => !isNew.has(record));
      if (!before || !isNew.has(after)) return [];

      const compare = (label: string, from: number[], to: number[], minMove: number) =>
        to.flatMap((value, position): Problem[] => {
          const old = from[position];
          if (old === undefined || !isBigMove(old, value, minMove)) return [];
          const prices = `${formatPence(old)} to ${formatPence(value)}`;
          const message = `${label} moves from ${prices} (${describeRecord(after)})`;
          return [{ check: "price-move", message }];
        });

      const followsMarket = after.rates.type === "half-hourly" || after.rates.type === "daily";
      const oldRates = getUnitRates(before.rates);
      const newRates = getUnitRates(after.rates);
      // If the number of time-of-use periods changes, compare the cheapest and dearest prices.
      const ends = (rates: number[]) => [Math.min(...rates), Math.max(...rates)];
      const isSameShape = oldRates.length === newRates.length;
      return [
        ...compare(
          "standing charge",
          [toPence(before.standingCharge)],
          [toPence(after.standingCharge)],
          MIN_STANDING_MOVE
        ),
        ...(followsMarket
          ? []
          : compare(
              "unit rate",
              isSameShape ? oldRates : ends(oldRates),
              isSameShape ? newRates : ends(newRates),
              MIN_UNIT_MOVE
            ))
      ];
    });
  });
}

/** Finds tariffs that lack a current price in an expected region, or lost a whole set of prices. */
export function checkRegions(
  tariffs: readonly Tariff[],
  previous: readonly Tariff[],
  now: Date,
  expected: readonly RegionCode[] = ALL_REGIONS
): Problem[] {
  const getSetName = ({ fuel, paymentMethod, rates }: Tariff) =>
    `${fuel}, ${paymentMethod}, ${rates.type}`;
  const isCurrent = ({ provenance: { effective } }: Tariff) =>
    Date.parse(effective.from) <= now.getTime() &&
    (effective.to === null || Date.parse(effective.to) > now.getTime());

  const current = Map.groupBy(tariffs.filter(isCurrent), getSetName);
  const names = new Set([...tariffs, ...previous].map(getSetName));
  return [...names].flatMap((name): Problem[] => {
    const found = new Set(current.get(name)?.map(({ region }) => region));
    const missing = expected.filter((region) => !found.has(region));
    if (missing.length === 0) return [];
    const message = `no current price in ${missing.length} regions (${name}): ${missing.join(", ")}`;
    return [{ check: "missing-regions", message }];
  });
}

/** Finds a source that lists far fewer products than before, or none at all. */
export function checkProductCount(before: number, after: number): Problem[] {
  if (after > 0 && after >= before * (1 - MAX_PRODUCT_DROP)) return [];
  return [
    { check: "product-count", message: `${after} products were collected, but ${before} before` }
  ];
}
