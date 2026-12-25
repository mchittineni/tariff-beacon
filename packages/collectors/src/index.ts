import type { Collector } from "./collector.ts";
import { edf } from "./edf.ts";
import { eonNext } from "./eon-next.ts";
import { octopus } from "./octopus.ts";

export type { Collector, CollectorResult } from "./collector.ts";
export { getFamilyId } from "./history/families.ts";
export { findRecord, type PriceQuery } from "./history/merge.ts";
export type { HistoryRecord } from "./history/records.ts";
export type { FamilySeries, FamilyVersion, SeriesQuery, SeriesSegment } from "./history/series.ts";
export { createHistoryStore } from "./history/store.ts";

export const collectors: readonly Collector[] = [octopus, edf, eonNext];
