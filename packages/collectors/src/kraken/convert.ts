import {
  tariffSchema,
  SCHEMA_VERSION,
  type PaymentMethod,
  type Price,
  type Rates,
  type Tariff
} from "@tariff-beacon/schema";
import { addDays, startOfUkDay, toUkTime } from "../uk-time.ts";
import type { KrakenClient } from "./client.ts";
import { detectShape, toDailyRates, toHalfHourlyRates, toTimeOfUseRates } from "./rate-shapes.ts";
import type { KrakenProduct, KrakenRate, KrakenTariff, RateType } from "./responses.ts";
import { closeOverlaps, combine, toSegments, type Segment } from "./segments.ts";

type PaymentCode = "DIRECT_DEBIT" | "NON_DIRECT_DEBIT" | null;

/** Our payment methods, and the label each one has on rates that differ by payment method. */
const PAYMENT_METHODS: Readonly<Record<string, readonly [PaymentMethod, PaymentCode][]>> = {
  direct_debit_monthly: [["direct-debit", "DIRECT_DEBIT"]],
  prepayment: [["prepayment", null]],
  varying: [
    ["direct-debit", "DIRECT_DEBIT"],
    ["standard-credit", "NON_DIRECT_DEBIT"]
  ]
};

/** Facts the API gets wrong or only mentions in the description. They replace its fields. */
export type ProductDetails = Partial<
  Pick<Tariff, "pricing" | "contract" | "eligibility" | "offerId">
> & {
  /** The API can list other payment methods that customers cannot choose. */
  readonly isDirectDebitOnly?: boolean;
};

export interface ConvertContext {
  readonly client: KrakenClient;
  readonly product: KrakenProduct;
  readonly details: ProductDetails;
  readonly supplier: Tariff["supplier"];
  readonly brand: Tariff["brand"];
  readonly url: string;
  readonly now: Date;
  /** A UK date in the past, to include the prices since then. Normally only current ones count. */
  readonly since?: string | undefined;
}

/** The contract length, unless the details know better. */
export function getContract(
  product: KrakenProduct,
  { contract }: Pick<ProductDetails, "contract">
): Tariff["contract"] {
  if (contract !== undefined) return contract;
  if (product.term) return { type: "months", months: product.term };
  return product.isVariable ? { type: "none" } : null;
}

/** Whether the price can change, unless the details know better. */
export function getPricing(
  product: KrakenProduct,
  { pricing }: Pick<ProductDetails, "pricing">
): Tariff["pricing"] {
  if (pricing !== undefined) return pricing;
  return product.isVariable ? "variable" : "fixed";
}

/** Everything the API says about how the prices of one tariff change. */
interface PriceHistory {
  readonly charges: readonly KrakenRate[];
  readonly rates: ReadonlyMap<RateType, readonly KrakenRate[]>;
}

function startOfPreviousQuarter(date: string): string {
  const quarter = Math.floor((Number(date.slice(5, 7)) - 1) / 3);
  const start = Date.UTC(Number(date.slice(0, 4)), (quarter - 1) * 3, 1);
  return new Date(start).toISOString().slice(0, 10);
}

function selectRates(rates: readonly KrakenRate[], code: PaymentCode): Segment<Price>[] {
  const selected = rates.filter(
    ({ paymentMethod }) => paymentMethod === null || paymentMethod === code
  );
  if (selected.length === 0) throw new Error(`No rates for ${code ?? "any payment method"}`);
  return toSegments(selected);
}

const DETECTION_DAYS = 7;

/** The first UK date to create records for. */
const getFirstDate = ({ now, since }: ConvertContext) => since ?? toUkTime(now.getTime()).date;

/** Reads the past week and everything announced since, except for tariffs known to be constant. */
async function readHistory(context: ConvertContext, tariff: KrakenTariff): Promise<PriceHistory> {
  const { client } = context;
  const from = new Date(startOfUkDay(addDays(getFirstDate(context), -DETECTION_DAYS)));
  const types = Object.keys(tariff.currentRates) as RateType[];
  const [charges, ...rates] = await Promise.all([
    client.getStandingCharges(tariff, { from }),
    ...types.map((type) => client.getUnitRates(tariff, type, { from }))
  ]);
  return {
    charges: closeOverlaps(charges),
    rates: new Map(types.map((type, index) => [type, rates[index] ?? []]))
  };
}

/** True if there is one price for every payment method, and no past or future change is listed. */
function isConstant({ charges, rates }: PriceHistory): boolean {
  return [charges, ...rates.values()].every(
    (list) => list.length === 1 && list[0]?.to === null && list[0].paymentMethod === null
  );
}

/** Uses the dates from another region and the current prices from the product details. */
function copyDates(history: PriceHistory, tariff: KrakenTariff): PriceHistory | null {
  const rates = new Map<RateType, KrakenRate[]>();
  for (const [type, list] of history.rates) {
    const price = tariff.currentRates[type];
    if (!price) return null;
    rates.set(
      type,
      list.map((rate) => ({ ...rate, price }))
    );
  }
  return {
    charges: history.charges.map((charge) => ({ ...charge, price: tariff.standingCharge })),
    rates
  };
}

async function toRates(
  context: ConvertContext,
  tariff: KrakenTariff,
  history: PriceHistory,
  code: PaymentCode
): Promise<Segment<Rates>[]> {
  const { client, product, now, since } = context;
  const today = toUkTime(now.getTime()).date;
  const firstDate = getFirstDate(context);
  // Only the latest week of prices shows how the tariff behaves now.
  const detect = (segments: readonly Segment<Price>[], isTracker: boolean) => {
    const end = Math.min(segments.at(-1)?.to ?? Infinity, now.getTime());
    const start = end - (DETECTION_DAYS + 1) * 24 * 60 * 60 * 1000;
    return detectShape(
      segments.filter(({ to }) => to > start),
      isTracker
    );
  };
  const read = (type: RateType) => selectRates(history.rates.get(type) ?? [], code);

  if (history.rates.has("standard")) {
    const segments = read("standard");
    switch (detect(segments, product.isTracker)) {
      case "half-hourly":
        return toHalfHourlyRates(segments, firstDate);
      case "daily":
        return toDailyRates(segments, firstDate);
      case "time-of-use": {
        // Look back far enough to find when the current prices began. This date stays the same for
        // a whole quarter, so unchanged prices do not look new each day.
        const start = since ?? startOfPreviousQuarter(today);
        const from = new Date(startOfUkDay(start));
        const longer = await client.getUnitRates(tariff, "standard", { from });
        return toTimeOfUseRates(selectRates(longer, code), start, today);
      }
      case "steady":
        return segments.map((segment) => ({
          ...segment,
          value: { type: "single", rate: segment.value }
        }));
    }
  }

  const readSteady = (type: RateType) => {
    const segments = read(type);
    if (detect(segments, false) !== "steady") throw new Error(`The ${type} rate is not steady`);
    return segments;
  };
  // The API does not say which hours are night hours.
  const household = combine(readSteady("day"), readSteady("night"), (day, night) => ({
    day,
    night,
    nightWindows: null
  }));
  if (!history.rates.has("ev-device-peak")) {
    return household.map((segment) => ({
      ...segment,
      value: { type: "day-night", ...segment.value }
    }));
  }
  const device = combine(
    readSteady("ev-device-peak"),
    readSteady("ev-device-off-peak"),
    (peak, offPeak) => ({ peak, offPeak })
  );
  return combine(household, device, (home, ev) => ({
    type: "ev-device",
    household: home,
    device: ev
  }));
}

/** Creates a record for each payment method and price period, from now or from `since`. */
async function convertTariff(
  context: ConvertContext,
  tariff: KrakenTariff,
  history: PriceHistory
): Promise<Tariff[]> {
  const { product } = context;
  const { isDirectDebitOnly, ...details } = context.details;
  const now = context.now.getTime();
  const start = context.since ? startOfUkDay(context.since) : now;
  const methods = PAYMENT_METHODS[tariff.paymentMethod];
  if (!methods) throw new Error(`Unknown payment method "${tariff.paymentMethod}"`);

  const records = await Promise.all(
    methods.map(async ([paymentMethod, code]) => {
      if (isDirectDebitOnly && paymentMethod !== "direct-debit") return [];
      const rates = await toRates(context, tariff, history, code);
      // Time-of-use prices are only published a day or two ahead. A later change to the standing
      // charge ends the current record, but does not tell us the unit rates that come next.
      const isTimeOfUse = rates.some(({ value }) => value.type === "time-of-use");
      const published = history.rates.get("standard")?.at(-1)?.to;
      const knownUntil = isTimeOfUse && published ? Date.parse(published) : Infinity;

      const segments = combine(rates, selectRates(history.charges, code), (unit, charge) => ({
        rates: unit,
        standingCharge: charge
      })).filter(({ from, to }) => to > start && from < knownUntil);
      // The prices of an old version can have ended.
      const isSold = !product.availableTo || Date.parse(product.availableTo) > now;
      const hasPrice = segments.some(({ from, to }) => from <= now && to > now);
      if (segments.length === 0 || (isSold && !hasPrice)) {
        throw new Error(`No current price for ${tariff.code}`);
      }

      return segments.map(({ from, to, value }) =>
        tariffSchema.parse({
          schemaVersion: SCHEMA_VERSION,
          supplier: context.supplier,
          brand: context.brand,
          name: product.displayName,
          sourceId: product.code,
          fuel: tariff.fuel,
          direction: product.direction,
          region: tariff.region,
          paymentMethod,
          ...value,
          exitFee: tariff.exitFee,
          eligibility: null,
          availability: { from: product.availableFrom, to: product.availableTo },
          ...details,
          pricing: getPricing(product, details),
          contract: getContract(product, details),
          provenance: {
            url: context.url,
            fetchedAt: context.now.toISOString(),
            effective: {
              from: from === -Infinity ? product.availableFrom : new Date(from).toISOString(),
              to: to === Infinity ? null : new Date(to).toISOString()
            },
            status: "live"
          }
        } satisfies Tariff)
      );
    })
  );
  return records.flat();
}

/**
 * Converts every tariff of one product into our format.
 *
 * The first region is read in full. If a fixed tariff has one price with no end date there, the
 * other regions follow the same dates, so their prices come from the product details. This avoids
 * hundreds of requests.
 */
export async function convertProduct(
  context: ConvertContext,
  tariffs: readonly KrakenTariff[]
): Promise<Tariff[]> {
  const groups = new Map<string, KrakenTariff[]>();
  for (const tariff of tariffs) {
    const key = `${tariff.fuel} ${Object.keys(tariff.currentRates).join()} ${tariff.paymentMethod}`;
    groups.set(key, [...(groups.get(key) ?? []), tariff]);
  }

  const isVariable = context.product.isVariable || context.details.pricing === "variable";
  const converted = await Promise.all(
    [...groups.values()].map(async ([first, ...others]) => {
      if (!first) return [];
      const history = await readHistory(context, first);
      const canCopy = !isVariable && isConstant(history);
      const rest = others.map(async (tariff) => {
        const copied = canCopy ? copyDates(history, tariff) : null;
        return convertTariff(context, tariff, copied ?? (await readHistory(context, tariff)));
      });
      return (await Promise.all([convertTariff(context, first, history), ...rest])).flat();
    })
  );
  return converted.flat();
}
