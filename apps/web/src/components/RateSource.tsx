import type { Provenance } from "@tariff-beacon/schema";
import { formatUkTime } from "../lib/format.ts";
import { isStale } from "../lib/freshness.ts";
import { useNow } from "../lib/use-now.ts";
import styles from "./RateSource.module.css";
import StatusLabel from "./StatusLabel.tsx";

interface Props {
  provenance: Pick<Provenance, "status" | "url">;
  sourceName: string;
  /**
   * When the source was last read successfully. Use `lastSuccessAt` from status.json, not a
   * record's `fetchedAt`, which stays the same until the price changes.
   */
  checkedAt: string;
  builtAt: string;
  /** True if the last update of these rates failed, however recent it was. */
  hasProblem?: boolean;
}

/**
 * The label, source and age of a rate. Show it with every rate, or once for a table of them. In an
 * Astro page, add `client:load`, because a rate can become out of date after the build.
 */
export default function RateSource({
  provenance: { status, url },
  sourceName,
  checkedAt,
  builtAt,
  hasProblem = false
}: Props) {
  const stale = hasProblem || isStale(checkedAt, useNow(builtAt));
  return (
    <div class={styles.source}>
      {/* An old price is not live. The other labels still apply to it. */}
      {!(status === "live" && stale) && <StatusLabel status={status} />}
      {stale && <StatusLabel status="stale" />}
      <span>
        <a href={url}>{sourceName}</a>, updated{" "}
        <time dateTime={checkedAt}>{formatUkTime(checkedAt)}</time>
      </span>
    </div>
  );
}
