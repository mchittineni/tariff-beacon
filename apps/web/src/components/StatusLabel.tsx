import type { Provenance } from "@tariff-beacon/schema";
import styles from "./StatusLabel.module.css";

interface Props {
  status: Provenance["status"] | "stale";
}

const labels = {
  live: { text: "Live", style: styles.live },
  "cap-estimate": { text: "Estimate", style: styles.estimate },
  community: { text: "Community", style: styles.community },
  stale: { text: "Out of date", style: styles.stale }
} as const satisfies Record<Props["status"], unknown>;

/** How far a rate can be trusted. Each label has its own shape, so colour is never the only cue. */
export default function StatusLabel({ status }: Props) {
  const { text, style } = labels[status];
  return (
    <span class={`${styles.label} ${style}`}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        {status === "live" && <circle cx="6" cy="6" r="4" fill="currentColor" />}
        {status === "cap-estimate" && (
          <path d="M1.5 4.5q2.25-2 4.5 0t4.5 0m-9 4q2.25-2 4.5 0t4.5 0" class={styles.line} />
        )}
        {status === "community" && (
          <path
            d="M6 1.2 10.8 6 6 10.8 1.2 6Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
          />
        )}
        {status === "stale" && <path d="M6 1 11.4 10.6H.6Z" fill="currentColor" />}
      </svg>
      {text}
    </span>
  );
}
