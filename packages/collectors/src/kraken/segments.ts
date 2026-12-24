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

/**
 * Ends each rate when the next one starts, if the source lists a later end. EDF has done this with
 * standing charges. Do not use it for unit rates, where an overlap can mean two different prices.
 */
export function closeOverlaps(rates: readonly KrakenRate[]): KrakenRate[] {
  const start = ({ from }: KrakenRate) => (from === null ? -Infinity : Date.parse(from));
  return rates.map((rate) => {
    const next = rates
      .filter((other) => other.paymentMethod === rate.paymentMethod && start(other) > start(rate))
      .sort((a, b) => start(a) - start(b))[0];
    const end = rate.to === null ? Infinity : Date.parse(rate.to);
    return next && start(next) < end ? { ...rate, to: next.from } : rate;
  });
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
