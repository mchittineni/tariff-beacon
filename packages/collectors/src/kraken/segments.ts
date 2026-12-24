import type { Price } from "@tariff-beacon/schema";
import type { KrakenRate } from "./responses.ts";

/** A value that applies from one instant until another. The end is not included. */
export interface Segment<T> {
  readonly from: number;
  readonly to: number;
  readonly value: T;
}

/** Turns rates into segments, oldest first. Infinity stands for a date that is not given. */
export function toSegments(rates: readonly KrakenRate[]): Segment<Price>[] {
  const segments = rates
    .map(({ from, to, price }) => ({
      from: from === null ? -Infinity : Date.parse(from),
      to: to === null ? Infinity : Date.parse(to),
      value: price
    }))
    .sort((a, b) => a.from - b.from);
  for (const [index, segment] of segments.entries()) {
    const next = segments[index + 1];
    if (next && next.from !== segment.to) throw new Error("Rates overlap or have a gap");
  }
  return segments;
}

/** Splits two timelines wherever either one changes. */
export function combine<A, B, C>(
  first: readonly Segment<A>[],
  second: readonly Segment<B>[],
  merge: (a: A, b: B) => C
): Segment<C>[] {
  return first.flatMap((a) =>
    second.flatMap((b) => {
      const from = Math.max(a.from, b.from);
      const to = Math.min(a.to, b.to);
      return from < to ? [{ from, to, value: merge(a.value, b.value) }] : [];
    })
  );
}

export function isSamePrice(a: Price, b: Price): boolean {
  return a.excVat === b.excVat && a.incVat === b.incVat;
}
