import type { Price as PriceValue } from "@tariff-beacon/schema";
import { formatPence, pickPrice, type Vat } from "../lib/format.ts";
import styles from "./Price.module.css";

interface Props {
  price: PriceValue;
  per: "kWh" | "day";
  vat?: Vat;
  size?: "normal" | "large";
}

/** One price with its unit and VAT. */
export default function Price({ price, per, vat = "included", size = "normal" }: Props) {
  const shown = pickPrice(price, vat);
  return (
    <span class={`${styles.price} ${size === "large" ? styles.large : ""}`}>
      <span class={styles.amount}>{formatPence(shown.pence)}</span>{" "}
      <span class={styles.unit}>
        per {per}, {shown.vat === "included" ? "inc." : "exc."} VAT
      </span>
    </span>
  );
}
