import type { Tariff } from "@tariff-beacon/schema";
import type { HistoryRecord } from "./records.ts";

export interface SeriesQuery extends Pick<
  Tariff,
  "fuel" | "direction" | "region" | "paymentMethod"
> {
  readonly rateType: Tariff["rates"]["type"];
}

export interface Period {
  readonly from: Date;
  /** Not included. */
  readonly to: Date;
}

export interface SeriesSegment {
  readonly from: string;
  readonly to: string;
  /** The first segment of a version that is not the first one in the series. */
  readonly isVersionChange: boolean;
  /** The version's own record. Its period can be longer than this segment. */
  readonly tariff: Tariff;
}

export interface FamilyVersion {
  readonly sourceId: string;
  readonly name: string;
  readonly soldFrom: string;
  /** Null if it is still sold, or if the source did not say when it ended. */
  readonly soldTo: string | null;
}

export interface FamilySeries {
  readonly versions: readonly FamilyVersion[];
  /** Oldest first, and never overlapping. A gap means that no price is stored for that time. */
  readonly segments: readonly SeriesSegment[];
}

const toIso = (time: number) => new Date(time).toISOString();
const byNumber = new Intl.Collator("en", { numeric: true });

const getSoldFrom = ({ availability, provenance }: Tariff) =>
  Date.parse(availability?.from ?? provenance.effective.from);

/** Lists the versions, in the order they went on sale. */
function listVersions(records: readonly HistoryRecord[]): FamilyVersion[] {
  const versions = Map.groupBy(records, ({ tariff }) => tariff.sourceId);
  return [...versions]
    .map(([sourceId, list]) => {
      const ends = list.flatMap(({ tariff }) =>
        tariff.availability?.to ? [Date.parse(tariff.availability.to)] : []
      );
      return {
        sourceId,
        name: list[0]?.tariff.name ?? sourceId,
        soldFrom: toIso(Math.min(...list.map(({ tariff }) => getSoldFrom(tariff)))),
        soldTo: ends.length > 0 ? toIso(Math.min(...ends)) : null
      };
    })
    .sort(
      (a, b) =>
        Date.parse(a.soldFrom) - Date.parse(b.soldFrom) || byNumber.compare(a.sourceId, b.sourceId)
    );
}

/**
 * Joins the versions of one tariff into one series.
 *
 * At each moment, the version that went on sale last counts. Versions overlap, because existing
 * customers stay on the old one, and a new one can publish prices before it goes on sale.
 */
export function joinVersions(
  records: readonly HistoryRecord[],
  query: SeriesQuery,
  period: Period
): FamilySeries {
  const matches = records.filter(
    ({ tariff }) =>
      tariff.fuel === query.fuel &&
      tariff.direction === query.direction &&
      tariff.region === query.region &&
      tariff.paymentMethod === query.paymentMethod &&
      tariff.rates.type === query.rateType
  );
  const versions = listVersions(matches);
  const order = new Map(versions.map(({ sourceId }, index) => [sourceId, index]));
  const soldFrom = new Map(versions.map((version) => [version.sourceId, version.soldFrom]));

  const start = period.from.getTime();
  const end = period.to.getTime();
  const candidates = matches
    .map(({ tariff }) => {
      const { effective } = tariff.provenance;
      const startsAt = Date.parse(effective.from);
      return {
        tariff,
        order: order.get(tariff.sourceId) ?? 0,
        startsAt,
        from: Math.max(startsAt, Date.parse(soldFrom.get(tariff.sourceId) ?? ""), start),
        to: Math.min(effective.to ? Date.parse(effective.to) : Infinity, end)
      };
    })
    .filter(({ from, to }) => from < to)
    // The best candidate comes first: the newest version, then its latest price.
    .sort((a, b) => b.order - a.order || b.startsAt - a.startsAt);

  const times = [...new Set(candidates.flatMap(({ from, to }) => [from, to]))].sort(
    (a, b) => a - b
  );
  const pieces: { from: number; to: number; tariff: Tariff }[] = [];
  for (const [index, from] of times.entries()) {
    const to = times[index + 1];
    const best = candidates.find((item) => item.from <= from && item.to > from);
    if (to === undefined || !best) continue;
    const last = pieces.at(-1);
    if (last?.tariff === best.tariff && last.to === from) last.to = to;
    else pieces.push({ from, to, tariff: best.tariff });
  }
  const segments = pieces.map(({ from, to, tariff }, index) => {
    const before = pieces[index - 1]?.tariff.sourceId;
    return {
      from: toIso(from),
      to: toIso(to),
      isVersionChange: before !== undefined && before !== tariff.sourceId,
      tariff
    };
  });
  return { versions, segments };
}
