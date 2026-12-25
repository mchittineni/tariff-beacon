import type { Tariff } from "@tariff-beacon/schema";
import type { CollectorResult, CollectRequest } from "../collector.ts";
import { getFamilyId } from "../history/families.ts";
import { startOfUkDay } from "../uk-time.ts";
import { createKrakenClient, type KrakenClient } from "./client.ts";
import { convertProduct, getContract, getPricing, type ProductDetails } from "./convert.ts";
import type { KrakenProduct } from "./responses.ts";

export type { ProductDetails };

export interface KrakenSource {
  readonly host: string;
  readonly supplier: Tariff["supplier"];
  /** Our name for each brand the API uses. A product with any other brand is a failure. */
  readonly brands: Readonly<Record<string, Tariff["brand"]>>;
  /** Returns the reason to leave a product out, or null to keep it. */
  readonly getExclusion: (product: KrakenProduct) => string | null;
  /** Returns the reason to leave out each old version of a product, by product code. */
  readonly findReplaced?: (
    products: readonly KrakenProduct[],
    now: Date
  ) => ReadonlyMap<string, string>;
  /** Import products that the API has, but does not list. Used to find old versions. */
  readonly unlistedProducts?: readonly string[];
  readonly getDetails?: (product: KrakenProduct) => ProductDetails;
}

export interface CollectOptions extends CollectRequest {
  readonly now?: Date;
  readonly client?: KrakenClient;
}

/** Some versions are sold for only a day, so every day is checked. */
const PAST_LIST_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Lists every version of one tariff that was sold since a date. */
async function listVersions(
  source: KrakenSource,
  client: KrakenClient,
  { family, since, now }: { family: string; since: string; now: Date }
): Promise<KrakenProduct[]> {
  const start = startOfUkDay(since);
  const dates: Date[] = [];
  for (let time = start; time < now.getTime(); time += PAST_LIST_INTERVAL_MS)
    dates.push(new Date(time));
  const lists = await Promise.all([
    client.listProducts(),
    ...dates.map((date) => client.listProducts(date)),
    ...(source.unlistedProducts ?? []).map(async (code) => [await client.findProduct(code)])
  ]);
  const products = new Map(lists.flat().map((product) => [product.code, product]));
  const all = [...products.values()];
  // Some sources list old versions for ever, so also leave out those replaced before the start.
  const replaced = source.findReplaced?.(all, new Date(start));
  return all.filter((product) => {
    const isOld =
      (product.availableTo !== null && Date.parse(product.availableTo) <= start) ||
      (replaced?.has(product.code) && Date.parse(product.availableFrom) <= start);
    if (isOld) return false;
    let details: ProductDetails = {};
    try {
      details = source.getDetails?.(product) ?? {};
    } catch {
      // This product fails later, by itself. It must not stop the others.
    }
    const id = getFamilyId({
      name: product.displayName,
      contract: getContract(product, details),
      pricing: getPricing(product, details)
    });
    return id === family;
  });
}

/** Collects every product from one API. A product is either complete or listed as a failure. */
export async function collectKraken(
  source: KrakenSource,
  {
    products: wanted,
    since,
    family,
    now = new Date(),
    client = createKrakenClient(source.host)
  }: CollectOptions = {}
): Promise<CollectorResult> {
  const excluded: { code: string; reason: string }[] = [];
  const failures: { code: string; error: Error }[] = [];
  const included: KrakenProduct[] = [];
  const isFamily = family !== undefined && since !== undefined;
  const products = isFamily
    ? await listVersions(source, client, { family, since, now })
    : await client.listProducts();
  const replaced = source.findReplaced?.(products, now);
  for (const product of products) {
    if (wanted && !wanted.has(product.code)) continue;
    const reason = source.getExclusion(product) ?? (isFamily ? null : replaced?.get(product.code));
    if (reason) excluded.push({ code: product.code, reason });
    else included.push(product);
  }

  const results = await Promise.allSettled(
    included.map(async (product) => {
      const brand = source.brands[product.brand];
      if (!brand) throw new Error(`Unknown brand "${product.brand}"`);
      const details = source.getDetails?.(product) ?? {};
      // An old version may have no price now, so ask for the last moment it was sold.
      const soldTo = product.availableTo ? Date.parse(product.availableTo) : Infinity;
      const at = isFamily && soldTo <= now.getTime() ? new Date(soldTo - 60_000) : undefined;
      const { tariffs } = await client.getProduct(product.code, at);
      const url = `https://${source.host}/v1/products/${encodeURIComponent(product.code)}/`;
      const context = {
        client,
        product,
        details,
        supplier: source.supplier,
        brand,
        url,
        now,
        since
      };
      return convertProduct(context, tariffs);
    })
  );

  const tariffs: Tariff[] = [];
  for (const [index, result] of results.entries()) {
    if (result.status === "fulfilled") tariffs.push(...result.value);
    else failures.push({ code: included[index]?.code ?? "", error: result.reason as Error });
  }
  return {
    tariffs,
    excluded,
    failures,
    ...(isFamily && { replaced: new Set(replaced?.keys()) })
  };
}
