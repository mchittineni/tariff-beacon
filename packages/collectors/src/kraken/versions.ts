import type { KrakenProduct } from "./responses.ts";

/** Splits a code such as NEXT_DRIVE_SMART_GAS_V8_1 into its family and version numbers. */
function parseCode(code: string): { family: string; version: readonly number[] } | null {
  const match = /^(.+)_V(\d+(?:_\d+)*)$/.exec(code);
  if (!match?.[1] || !match[2]) return null;
  return { family: match[1], version: match[2].split("_").map(Number) };
}

function compareVersions(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * Finds old versions of products, for suppliers that leave them in the list. The current version is
 * the one with the highest version number that is on sale now. Returns the reason to leave out each
 * of the others, by product code.
 */
export function findReplaced(
  products: readonly KrakenProduct[],
  now: Date
): ReadonlyMap<string, string> {
  const isOnSale = ({ availableFrom, availableTo }: KrakenProduct) =>
    Date.parse(availableFrom) <= now.getTime() &&
    (availableTo === null || Date.parse(availableTo) > now.getTime());

  const current = new Map<string, { code: string; version: readonly number[] }>();
  for (const product of products) {
    const parsed = parseCode(product.code);
    if (!parsed || !isOnSale(product)) continue;
    const best = current.get(parsed.family);
    if (!best || compareVersions(parsed.version, best.version) > 0) {
      current.set(parsed.family, { code: product.code, version: parsed.version });
    }
  }

  const reasons = new Map<string, string>();
  for (const { code } of products) {
    const best = current.get(parseCode(code)?.family ?? "");
    if (best && best.code !== code) reasons.set(code, `The current version is ${best.code}`);
  }
  return reasons;
}
