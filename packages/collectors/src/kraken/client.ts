import { createGetJson, type HttpOptions } from "../http.ts";
import {
  parseProduct,
  parseProductDetail,
  productPageSchema,
  ratePageSchema,
  type KrakenProduct,
  type KrakenProductDetail,
  type KrakenRate,
  type KrakenTariff,
  type RateType
} from "./responses.ts";

/** The API ignores larger sizes for products. */
const PRODUCTS_PER_PAGE = 100;
const RATES_PER_PAGE = 1500;
const MAX_PAGES = 100;

/** The start is included and the end is not. The first and last rates can extend past the period. */
export interface Period {
  readonly from: Date;
  readonly to?: Date;
}

export interface ProductDetails {
  readonly details: readonly KrakenProductDetail[];
  /** Products that could not be read. If there are any, `details` is not complete. */
  readonly failures: readonly { readonly code: string; readonly error: Error }[];
}

export interface KrakenClient {
  /** Products on sale now, or at a past time. */
  listProducts(at?: Date): Promise<readonly KrakenProduct[]>;
  /** Finds one product by its code, even if the list leaves it out. */
  findProduct(code: string): Promise<KrakenProduct>;
  /** The prices now, or at a past time for a product that is no longer sold. */
  getProduct(code: string, at?: Date): Promise<KrakenProductDetail>;
  /** Reads many products and reports each failure instead of stopping at the first. */
  getProducts(codes: readonly string[]): Promise<ProductDetails>;
  /** Oldest first. Empty if the supplier has no price for the period. */
  getUnitRates(
    tariff: KrakenTariff,
    type: RateType,
    period: Period
  ): Promise<readonly KrakenRate[]>;
  getStandingCharges(tariff: KrakenTariff, period: Period): Promise<readonly KrakenRate[]>;
}

/** The response arrived but could not be used. Trying again would not help. */
export class KrakenResponseError extends Error {
  override readonly name = "KrakenResponseError";
}

function startTime({ from }: KrakenRate): number {
  return from === null ? -Infinity : Date.parse(from);
}

interface Page<T> {
  readonly count: number;
  readonly next: string | null;
  readonly results: readonly T[];
}

/**
 * Reads tariffs from an energy supplier that uses the Kraken platform, such as Octopus Energy, EDF
 * or E.ON Next. The APIs are public and need no key. All money is in pence.
 */
export function createKrakenClient(host: string, options?: HttpOptions): KrakenClient {
  const getJson = createGetJson(options);

  /** Addresses are always built here. Links in the responses can point to other hosts. */
  function buildUrl(path: readonly string[], query: Record<string, string> = {}): URL {
    const url = new URL(`https://${host}/v1/products/`);
    url.pathname += path.map((part) => `${encodeURIComponent(part)}/`).join("");
    url.search = new URLSearchParams(query).toString();
    return url;
  }

  async function read<T>(url: URL, parse: (body: unknown) => T): Promise<T> {
    const body = await getJson(url);
    try {
      return parse(body);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new KrakenResponseError(`Unexpected response from ${url.href}: ${reason}`, { cause });
    }
  }

  async function readPages<T>(
    path: readonly string[],
    query: Record<string, string>,
    parse: (body: unknown) => Page<T>,
    getKey: (item: T) => string
  ): Promise<T[]> {
    const items = new Map<string, T>();
    for (let number = 1; number <= MAX_PAGES; number++) {
      const url = buildUrl(path, { ...query, page: String(number) });
      const page = await read(url, parse);
      for (const item of page.results) items.set(getKey(item), item);
      if (page.next !== null) continue;
      if (items.size !== page.count) {
        throw new KrakenResponseError(
          `Expected ${page.count} results but read ${items.size}: ${url.href}`
        );
      }
      return [...items.values()];
    }
    throw new KrakenResponseError(`More than ${MAX_PAGES} pages: ${buildUrl(path).href}`);
  }

  async function readRates(tariff: KrakenTariff, resource: string, { from, to }: Period) {
    const rates = await readPages(
      [tariff.productCode, `${tariff.fuel}-tariffs`, tariff.code, resource],
      {
        period_from: from.toISOString(),
        ...(to && { period_to: to.toISOString() }),
        page_size: String(RATES_PER_PAGE)
      },
      (body) => ratePageSchema.parse(body),
      (rate) => `${rate.from} ${rate.paymentMethod}`
    );
    return rates.sort((a, b) => startTime(a) - startTime(b));
  }

  async function getProduct(code: string, at?: Date): Promise<KrakenProductDetail> {
    const query = at ? { tariffs_active_at: at.toISOString() } : undefined;
    return read(buildUrl([code], query), parseProductDetail);
  }

  return {
    getProduct,
    findProduct: (code) => read(buildUrl([code]), parseProduct),
    listProducts: (at) =>
      readPages(
        [],
        {
          page_size: String(PRODUCTS_PER_PAGE),
          ...(at && { available_at: at.toISOString() })
        },
        (body) => productPageSchema.parse(body),
        (product) => product.code
      ),
    async getProducts(codes) {
      const details: KrakenProductDetail[] = [];
      const failures: { code: string; error: Error }[] = [];
      const results = await Promise.allSettled(codes.map((code) => getProduct(code)));
      for (const [index, result] of results.entries()) {
        if (result.status === "fulfilled") details.push(result.value);
        else failures.push({ code: codes[index] ?? "", error: result.reason as Error });
      }
      return { details, failures };
    },
    getUnitRates: (tariff, type, period) => readRates(tariff, `${type}-unit-rates`, period),
    getStandingCharges: (tariff, period) => readRates(tariff, "standing-charges", period)
  };
}
