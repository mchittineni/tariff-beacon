import type { Fuel, Price } from "@tariff-beacon/schema";

/** Data for one region's overview. It is made at build time and sent to the browser as JSON. */
export interface OverviewData {
  /** When the page was built. */
  readonly builtAt: string;
  readonly sources: Readonly<Record<string, Source>>;
  readonly tracker: readonly Tracker[];
  readonly agile: Agile | null;
  /** The price cap first, then each supplier's standard variable tariff. */
  readonly standard: readonly StandardSeries[];
  readonly fixes: Fixes;
}

export interface Source {
  readonly name: string;
  readonly url: string;
  readonly checkedAt: string;
  /** True if the last refresh failed for a price shown here, however recent it is. */
  readonly hasProblem: boolean;
}

/** Something that applies from one instant until another. Null means that no end is known. */
export interface Period {
  readonly from: string;
  readonly to: string | null;
}

export interface Rate {
  readonly unit: Price;
  readonly standingCharge: Price;
}

export interface TrackerDay extends Rate {
  /** A UK date. */
  readonly date: string;
}

export interface Tracker {
  readonly fuel: Fuel;
  readonly source: string;
  readonly days: readonly TrackerDay[];
}

export interface AgileDay extends Period {
  readonly date: string;
  readonly to: string;
  /** One price for each half hour from the start of the day. */
  readonly prices: readonly Price[];
}

export interface Agile {
  readonly source: string;
  readonly days: readonly AgileDay[];
}

export interface StandardPeriod extends Period {
  readonly electricity: Rate | null;
  readonly gas: Rate | null;
}

export interface StandardSeries {
  readonly name: string;
  /** Null for the price cap, which links to Ofgem instead. */
  readonly source: string | null;
  readonly url: string;
  readonly periods: readonly StandardPeriod[];
}

export interface Fix {
  readonly brand: string;
  readonly name: string;
  readonly source: string;
  readonly electricity: Rate;
  readonly gas: Rate;
  /** For a year of typical use, in pence. */
  readonly yearlyCost: number;
  readonly contract: string | null;
  readonly exitFee: string | null;
  /** When new customers can join at these prices. */
  readonly offered: Period;
}

export interface Fixes {
  readonly typicalUse: { readonly electricity: number; readonly gas: number };
  readonly list: readonly Fix[];
}
