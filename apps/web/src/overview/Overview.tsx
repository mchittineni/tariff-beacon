import type { ComponentChildren } from "preact";
import Price from "../components/Price.tsx";
import RateSource from "../components/RateSource.tsx";
import {
  formatClock,
  formatDate,
  formatPence,
  formatPounds,
  getUkDate,
  pickPrice
} from "../lib/format.ts";
import { useNow } from "../lib/use-now.ts";
import styles from "./Overview.module.css";
import type { OverviewData, Rate, TrackerDay } from "./types.ts";
import { getOverview, type AgileDayView, type Slot, type StandardView } from "./view.ts";

type View = ReturnType<typeof getOverview>;

/** What energy costs in one region today. */
export default function Overview({ data }: { data: OverviewData }) {
  const view = getOverview(data, useNow(data.builtAt));
  const renderSources = (ids: readonly (string | null)[]) =>
    [...new Set(ids)].map((id) => {
      const source = id === null ? undefined : data.sources[id];
      return (
        source && (
          <RateSource
            key={id}
            provenance={{ status: "live", url: source.url }}
            sourceName={source.name}
            checkedAt={source.checkedAt}
            builtAt={data.builtAt}
            hasProblem={source.hasProblem}
          />
        )
      );
    });

  return (
    <div class={styles.overview}>
      {view.tracker.length > 0 && (
        <Section title="Octopus Tracker" intro="One price for each day, set the day before.">
          {view.tracker.map((tracker) => (
            <TrackerDays key={tracker.fuel} {...tracker} />
          ))}
          {renderSources(view.tracker.map(({ source }) => source))}
        </Section>
      )}
      {view.agile && (
        <Section
          title="Agile Octopus"
          intro="Electricity with a new price every half hour. Prices can fall below zero."
        >
          <AgilePrices {...view.agile} />
          {renderSources([view.agile.source])}
        </Section>
      )}
      {view.fixes.length > 0 && (
        <Section
          title="Cheapest fixed tariff"
          intro={`The lowest yearly cost for both fuels from the suppliers we track, for a home with typical use: ${formatKwh(data.fixes.typicalUse.electricity)} of electricity and ${formatKwh(data.fixes.typicalUse.gas)} of gas.`}
        >
          <CheapestFixes fixes={view.fixes} />
          {renderSources(view.fixes.map(({ source }) => source))}
        </Section>
      )}
      <Section
        title="Standard variable rates"
        intro="The price cap limits these rates, not your total bill. All prices are for Direct Debit."
      >
        {view.standard.map((table) => (
          <StandardTable key={table.from ?? "now"} {...table} />
        ))}
        {view.standard.length === 0 && (
          <p class={styles.missing}>We do not have the current price cap yet.</p>
        )}
        {renderSources(view.standard.flatMap(({ rows }) => rows.map(({ source }) => source)))}
      </Section>
    </div>
  );
}

const formatKwh = (kwh: number) => `${kwh.toLocaleString("en-GB")} kWh`;

function Section(props: { title: string; intro: string; children: ComponentChildren }) {
  return (
    <section class={styles.section}>
      <h2>{props.title}</h2>
      <p>{props.intro}</p>
      {props.children}
    </section>
  );
}

function TrackerDays({ fuel, yesterday, today, tomorrow }: View["tracker"][number]) {
  const renderDay = (label: string, day: TrackerDay | null, missing: string) => (
    <li class={`${styles.card} ${label === "Today" ? styles.today : ""}`}>
      <span class={styles.name}>{label}</span>
      {day ? (
        <>
          <Price price={day.unit} per="kWh" size={label === "Today" ? "large" : "normal"} />
          <Standing rate={day} />
        </>
      ) : (
        <span class={styles.missing}>{missing}</span>
      )}
    </li>
  );
  return (
    <>
      <h3>{fuel === "gas" ? "Gas" : "Electricity"}</h3>
      <ul class={styles.cards}>
        {renderDay("Yesterday", yesterday, "Not available")}
        {renderDay("Today", today, "Not available")}
        {renderDay("Tomorrow", tomorrow, "Not published yet")}
      </ul>
    </>
  );
}

function Standing({ rate }: { rate: Rate }) {
  const { pence, vat } = pickPrice(rate.standingCharge, "included");
  return (
    <span class={styles.muted}>
      {formatPence(pence)} a day standing charge{vat === "excluded" && ", exc. VAT"}
    </span>
  );
}

function AgilePrices({ now, next, today, tomorrow }: NonNullable<View["agile"]>) {
  const renderSlot = (label: string, slot: Slot | null) => (
    <li class={`${styles.card} ${label === "Now" ? styles.today : ""}`}>
      <span class={styles.name}>{label}</span>
      {slot ? (
        <>
          <Price price={slot.price} per="kWh" size={label === "Now" ? "large" : "normal"} />
          <span class={styles.muted}>From {formatClock(slot.from)} for 30 minutes</span>
        </>
      ) : (
        <span class={styles.missing}>Not available</span>
      )}
    </li>
  );
  const renderDay = (label: string, day: AgileDayView | null, missing: string) => (
    <li class={styles.card}>
      <span class={styles.name}>{label}</span>
      {day ? (
        <>
          <span>
            Lowest {formatPence(pickPrice(day.low.price, "included").pence)} at{" "}
            {formatClock(day.low.from)}
          </span>
          <span>
            Highest {formatPence(pickPrice(day.high.price, "included").pence)} at{" "}
            {formatClock(day.high.from)}
          </span>
          {day.knownUntil && (
            <span class={styles.muted}>Prices after {formatClock(day.knownUntil)} are to come</span>
          )}
        </>
      ) : (
        <span class={styles.missing}>{missing}</span>
      )}
    </li>
  );
  return (
    <ul class={styles.cards}>
      {renderSlot("Now", now)}
      {renderSlot("Next", next)}
      {renderDay("Today", today, "Not available")}
      {renderDay("Tomorrow", tomorrow, "Not published yet")}
    </ul>
  );
}

function CheapestFixes({ fixes }: { fixes: View["fixes"] }) {
  const [first] = fixes;
  if (!first) return null;
  return (
    <div class={styles.fix}>
      <p>
        <span class={styles.cost}>{formatPounds(first.yearlyCost)}</span> a year, inc. VAT
      </p>
      {fixes.length > 1 && <p>These cost the same:</p>}
      <ul class={styles.offers}>
        {fixes.map(({ brand, name, electricity, gas, contract, exitFee }) => (
          <li key={`${brand} ${name}`}>
            <span class={styles.name}>{name}</span> from {brand}
            <br />
            Electricity <InlineRate rate={electricity} />. Gas <InlineRate rate={gas} />.
            <br />
            <span class={styles.muted}>
              {[contract, exitFee].filter((text) => text !== null).join(". ")}
            </span>
          </li>
        ))}
      </ul>
      <p class={styles.muted}>
        This is an estimate at today’s rates, and leaves out exit fees. It also leaves out tariffs
        that we know are only for some customers, such as electric car drivers. Check with the
        supplier that you can join.
      </p>
    </div>
  );
}

function InlineRate({ rate }: { rate: Rate }) {
  const show = (price: Rate["unit"]) => formatPence(pickPrice(price, "included").pence);
  return (
    <>
      {show(rate.unit)} per kWh and {show(rate.standingCharge)} a day
    </>
  );
}

function StandardTable({ from, rows }: StandardView) {
  const renderRate = (rate: Rate | null) => {
    if (!rate) return <td>Not available</td>;
    const unit = pickPrice(rate.unit, "included");
    const daily = pickPrice(rate.standingCharge, "included");
    return (
      <td>
        <span>{formatPence(unit.pence)} per kWh</span>
        <span class={styles.muted}>{formatPence(daily.pence)} a day</span>
        {(unit.vat === "excluded" || daily.vat === "excluded") && <span>exc. VAT</span>}
      </td>
    );
  };
  return (
    <table class={styles.table}>
      <caption>
        {from === null ? "Now" : `From ${formatDate(getUkDate(new Date(from)))}`}, inc. VAT
      </caption>
      <thead>
        <tr>
          <th scope="col">Supplier</th>
          <th scope="col">Electricity</th>
          <th scope="col">Gas</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, source, url, rates }) => (
          <tr key={name} class={source === null ? styles.cap : undefined}>
            <th scope="row">{source === null ? <a href={url}>{name}</a> : name}</th>
            {renderRate(rates.electricity)}
            {renderRate(rates.gas)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
