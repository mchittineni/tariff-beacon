import {
  chargeSchema,
  priceSchema,
  regionCodeSchema,
  type Fuel,
  type Price,
  type RegionCode,
  type Tariff
} from "@tariff-beacon/schema";
import { z } from "zod";

/** Unit rate names, as used in the API's addresses. */
export type RateType = "standard" | "day" | "night" | "ev-device-peak" | "ev-device-off-peak";

export interface KrakenProduct {
  readonly code: string;
  readonly brand: string;
  readonly displayName: string;
  readonly fullName: string;
  readonly description: string;
  readonly direction: "import" | "export";
  readonly isVariable: boolean;
  readonly isTracker: boolean;
  readonly isPrepay: boolean;
  readonly isBusiness: boolean;
  readonly isRestricted: boolean;
  /** Contract length in months, as given. Some rolling tariffs use 0 and others use null. */
  readonly term: number | null;
  readonly availableFrom: string;
  readonly availableTo: string | null;
}

export interface KrakenTariff {
  readonly productCode: string;
  readonly code: string;
  readonly fuel: Fuel;
  readonly region: RegionCode;
  /** As given. "varying" means the price depends on the payment method, so read it from the rates. */
  readonly paymentMethod: string;
  readonly standingCharge: Price;
  readonly exitFee: NonNullable<Tariff["exitFee"]>;
  /**
   * The rates at `ratesAt` only. A time-of-use, half-hourly or daily tariff looks the same as a
   * single-rate one here, so use `getUnitRates` to find out how the price changes.
   */
  readonly currentRates: Readonly<Partial<Record<RateType, Price | null>>>;
}

export interface KrakenProductDetail {
  readonly code: string;
  readonly ratesAt: string;
  readonly tariffs: readonly KrakenTariff[];
}

export interface KrakenRate {
  readonly price: Price;
  /** Null when the price has applied since the tariff began, which is common for fixed gas. */
  readonly from: string | null;
  readonly to: string | null;
  /** Null when the price is the same for every payment method. */
  readonly paymentMethod: string | null;
}

/** The parts of the product detail that hold prices. */
const BLOCKS: Readonly<Record<string, { fuel: Fuel; rates: readonly RateType[] }>> = {
  single_register_electricity_tariffs: { fuel: "electricity", rates: ["standard"] },
  dual_register_electricity_tariffs: { fuel: "electricity", rates: ["day", "night"] },
  four_rate_ev_electricity_tariffs: {
    fuel: "electricity",
    rates: ["day", "night", "ev-device-peak", "ev-device-off-peak"]
  },
  single_register_gas_tariffs: { fuel: "gas", rates: ["standard"] }
};

const instant = z.iso.datetime({ offset: true });

const productSchema = z
  .object({
    code: z.string().min(1),
    brand: z.string().min(1),
    display_name: z.string(),
    full_name: z.string(),
    description: z.string(),
    direction: z.enum(["IMPORT", "EXPORT"]),
    is_variable: z.boolean(),
    is_tracker: z.boolean(),
    is_prepay: z.boolean(),
    is_business: z.boolean(),
    is_restricted: z.boolean(),
    term: z.int().nullable(),
    available_from: instant,
    available_to: instant.nullable()
  })
  .transform((product): KrakenProduct => ({
    code: product.code,
    brand: product.brand,
    displayName: product.display_name,
    fullName: product.full_name,
    description: product.description,
    direction: product.direction === "IMPORT" ? "import" : "export",
    isVariable: product.is_variable,
    isTracker: product.is_tracker,
    isPrepay: product.is_prepay,
    isBusiness: product.is_business,
    isRestricted: product.is_restricted,
    term: product.term,
    availableFrom: product.available_from,
    availableTo: product.available_to
  }));

const rateSchema = z
  .object({
    value_exc_vat: z.number(),
    value_inc_vat: z.number(),
    valid_from: instant.nullable(),
    valid_to: instant.nullable(),
    payment_method: z.string().nullable()
  })
  .transform((rate, context): KrakenRate => {
    const price = priceSchema.safeParse({ excVat: rate.value_exc_vat, incVat: rate.value_inc_vat });
    if (!price.success) {
      context.addIssue({ code: "custom", message: z.prettifyError(price.error) });
      return z.NEVER;
    }
    return {
      price: price.data,
      from: rate.valid_from,
      to: rate.valid_to,
      paymentMethod: rate.payment_method
    };
  });

/** Reads the general facts from a product detail response. Unlike the list, it has no direction. */
export function parseProduct(body: unknown): KrakenProduct {
  return productSchema.parse({ direction: "IMPORT", ...z.looseObject({}).parse(body) });
}

function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    count: z.int().nonnegative(),
    next: z.string().nullable(),
    results: z.array(item)
  });
}

export const productPageSchema = pageSchema(productSchema);
export const ratePageSchema = pageSchema(rateSchema);

const detailSchema = z.looseObject({ code: z.string().min(1), tariffs_active_at: instant });

const amount = z.number().nullable();
/** Region, then payment method, then the tariff. */
const blockSchema = z.partialRecord(
  regionCodeSchema,
  z.record(z.string(), z.looseObject({ code: z.string().min(1), exit_fees_type: z.string() }))
);

function parseExitFee(type: string, amountInPence: Price | null): KrakenTariff["exitFee"] {
  if (type === "NONE") return { type: "none" };
  if (type === "FLAT") return { type: "fixed", amount: chargeSchema.parse(amountInPence) };
  return { type: "other", description: type };
}

/**
 * Reads every tariff in a product detail response.
 * Throws if anything affecting the price is not understood, so that it cannot be missed.
 */
export function parseProductDetail(body: unknown): KrakenProductDetail {
  const detail = detailSchema.parse(body);
  const tariffs: KrakenTariff[] = [];

  for (const [name, content] of Object.entries(detail)) {
    if (!name.endsWith("_tariffs")) continue;
    const block = BLOCKS[name];
    if (!block) {
      if (content && Object.keys(content).length > 0) throw new Error(`Unknown block "${name}"`);
      continue;
    }

    for (const [region, methods] of Object.entries(blockSchema.parse(content))) {
      for (const [paymentMethod, tariff] of Object.entries(methods ?? {})) {
        const readPrice = (field: string): Price | null => {
          const excVat = amount.parse(tariff[`${field}_exc_vat`]);
          const incVat = amount.parse(tariff[`${field}_inc_vat`]);
          return excVat === null && incVat === null ? null : priceSchema.parse({ excVat, incVat });
        };
        for (const field of ["online_discount", "dual_fuel_discount"]) {
          const discount = readPrice(field);
          if (discount?.excVat || discount?.incVat) {
            throw new Error(`Unsupported ${field} on ${tariff.code}`);
          }
        }

        tariffs.push({
          productCode: detail.code,
          code: tariff.code,
          fuel: block.fuel,
          region: regionCodeSchema.parse(region),
          paymentMethod,
          standingCharge: chargeSchema.parse(readPrice("standing_charge")),
          exitFee: parseExitFee(tariff.exit_fees_type, readPrice("exit_fees")),
          currentRates: Object.fromEntries(
            block.rates.map((rate) => [rate, readPrice(`${rate.replaceAll("-", "_")}_unit_rate`)])
          )
        });
      }
    }
  }

  if (tariffs.length === 0) throw new Error(`Product ${detail.code} has no tariffs`);
  return { code: detail.code, ratesAt: detail.tariffs_active_at, tariffs };
}
