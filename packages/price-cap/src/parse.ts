import type { RegionCode } from "@tariff-beacon/schema";
import type { CapMeter, CapPaymentMethod, CapPeriod } from "./period-schema.ts";

/** Ofgem's region names, without spaces. They differ from ours. */
const REGIONS: Readonly<Record<string, RegionCode>> = {
  EasternEngland: "_A",
  EastMidlands: "_B",
  London: "_C",
  MerseysideandNorthernWales: "_D",
  WestMidlands: "_E",
  NorthEasternEngland: "_F",
  NorthWesternEngland: "_G",
  SouthernEngland: "_H",
  SouthEasternEngland: "_J",
  SouthernWales: "_K",
  SouthWesternEngland: "_L",
  Yorkshire: "_M",
  SouthernScotland: "_N",
  NorthernScotland: "_P"
};

/** Direct Debit is the main "other payment method". */
const PAYMENT_METHODS: readonly (readonly [string, CapPaymentMethod])[] = [
  ["OtherPaymentMethod", "direct-debit"],
  ["StandardCredit", "standard-credit"],
  ["Prepayment", "prepayment"]
];

type Limits = Record<RegionCode, { noUse: number; typicalUse: number }>;

const toNumber = (text: string) => Number(text.replaceAll(",", ""));

/** Reads one page, which has one table. Every row must be a known region with the right prices. */
function parsePage(text: string, meters: readonly CapMeter[]) {
  const uses = [...text.matchAll(/\(([\d,]+)kWh\)/g)].map(([, kwh = ""]) => toNumber(kwh));
  if (uses.length !== meters.length) throw new Error("Unexpected table headings");

  const money = String.raw`£([\d,]+\.\d{2})`;
  const row = new RegExp(
    `(${Object.keys(REGIONS).join("|")})((?:${money}){${meters.length * 2}})(?!£)`,
    "g"
  );
  const limits = meters.map((): Partial<Limits> => ({}));
  const rows = [...text.matchAll(row)];
  for (const [, name = "", prices = ""] of rows) {
    const region = REGIONS[name];
    if (!region || limits[0]?.[region]) throw new Error(`Unexpected region: ${name}`);
    const values = [...prices.matchAll(new RegExp(money, "g"))].map(([, value = ""]) =>
      toNumber(value)
    );
    for (const [index, table] of limits.entries()) {
      table[region] = { noUse: values[index * 2] ?? NaN, typicalUse: values[index * 2 + 1] ?? NaN };
    }
  }
  const prices = text.match(/£/g)?.length ?? 0;
  if (rows.length !== 14 || prices !== 14 * meters.length * 2) {
    throw new Error(`Expected 14 regions, but read ${rows.length}`);
  }
  return meters.map((meter, index) => ({
    meter,
    kwh: uses[index] ?? NaN,
    limits: limits[index] as Limits
  }));
}

/**
 * Reads the text of Ofgem's "Energy price cap levels" PDF, one string for each page. It has three
 * gas pages, then three electricity pages. Any change to that layout is an error. Spaces are removed
 * first, because the PDF has stray ones inside words and numbers.
 */
export function parseCapPages(
  pages: readonly string[]
): Pick<CapPeriod, "typicalUseKwh" | "limits"> {
  const texts = pages.map((page) => page.replace(/\s+/g, "")).filter((page) => page.includes("£"));
  if (texts.length !== 6) throw new Error(`Expected 6 tables, but found ${texts.length}`);

  const typicalUse = new Map<CapMeter, number>();
  const limits: Record<string, Record<string, Limits>> = {};
  for (const [index, text] of texts.entries()) {
    const isGas = index < 3;
    const [heading, paymentMethod] = PAYMENT_METHODS[index % 3] ?? ["", "direct-debit"];
    const found = PAYMENT_METHODS.filter(([name]) => text.includes(name)).map(([name]) => name);
    if (found.join() !== heading) throw new Error(`Expected a ${heading} table`);
    if (text.includes("Multi-Register") === isGas) {
      throw new Error("Expected gas tables, then electricity tables");
    }

    const meters: CapMeter[] = isGas ? ["gas"] : ["electricity", "electricity-multi-rate"];
    for (const table of parsePage(text, meters)) {
      if ((typicalUse.get(table.meter) ?? table.kwh) !== table.kwh) {
        throw new Error("Typical use differs between tables");
      }
      typicalUse.set(table.meter, table.kwh);
      (limits[paymentMethod] ??= {})[table.meter] = table.limits;
    }
  }
  return {
    typicalUseKwh: Object.fromEntries(typicalUse) as CapPeriod["typicalUseKwh"],
    limits: limits as CapPeriod["limits"]
  };
}
