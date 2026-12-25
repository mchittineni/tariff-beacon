import type { Tariff } from "@tariff-beacon/schema";
import type { CollectorResult, CollectRequest } from "../collector.ts";
import { createKrakenClient, type KrakenClient } from "./client.ts";
import { convertProduct, type ProductDetails } from "./convert.ts";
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
  readonly getDetails?: (product: KrakenProduct) => ProductDetails;
}

export interface CollectOptions extends CollectRequest {
  readonly now?: Date;
  readonly client?: KrakenClient;
}

/** Collects every product from one API. A product is either complete or listed as a failure. */
export async function collectKraken(
  source: KrakenSource,
  {
    products: wanted,
    since,
    now = new Date(),
    client = createKrakenClient(source.host)
  }: CollectOptions = {}
): Promise<CollectorResult> {
  const excluded: { code: string; reason: string }[] = [];
  const failures: { code: string; error: Error }[] = [];
  const included: KrakenProduct[] = [];
  const products = await client.listProducts();
  const replaced = source.findReplaced?.(products, now);
  for (const product of products) {
    if (wanted && !wanted.has(product.code)) continue;
    const reason = source.getExclusion(product) ?? replaced?.get(product.code);
    if (reason) excluded.push({ code: product.code, reason });
    else included.push(product);
  }

  const results = await Promise.allSettled(
    included.map(async (product) => {
      const brand = source.brands[product.brand];
      if (!brand) throw new Error(`Unknown brand "${product.brand}"`);
      const details = source.getDetails?.(product) ?? {};
      const { tariffs } = await client.getProduct(product.code);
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
  return { tariffs, excluded, failures };
}
