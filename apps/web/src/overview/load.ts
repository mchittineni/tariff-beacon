import { join } from "node:path";
import { createStore, type Status } from "@tariff-beacon/collectors/store";
import { addDays, startOfUkDay, toUkTime } from "@tariff-beacon/collectors/uk-time";
import { checkJoining, standingChargeCost } from "@tariff-beacon/engine";
import { capPeriods, findCapPeriod, getCapRate } from "@tariff-beacon/price-cap";
import { getFamilyId, type Fuel, type RegionCode, type Tariff } from "@tariff-beacon/schema";
import { formatDate, formatPounds } from "../lib/format.ts";
import type {
  Agile,
  Fix,
  Fixes,
  OverviewData,
  Rate,
  Source,
  StandardPeriod,
  StandardSeries,
  Tracker
} from "./types.ts";

// This file runs only while the site is built. The browser gets the result as JSON.

/** Each brand's default tariff, by brand and family. A renamed one goes missing from the page. */
const STANDARD_VARIABLE = [
  "octopus-energy/flexible-octopus",
  "co-op-energy/co-op-flexible",
  "london-power/my-london-flexible-plan",
  "edf/standard-variable",
  "eon-next/next-flex",
  "sainsburys-energy/sainsburys-standard-variable"
];

type Item = Tariff & { readonly source: string };

interface Published {
  readonly status: Status;
  readonly tariffs: readonly Item[];
  readonly history: ReturnType<typeof createStore>["history"];
}

/**
 * Reads the data branch, or a folder made with `npm run collect`. If there is none, the site is
 * built without supplier rates.
 */
export async function readPublished(
  folder = process.env.DATA_DIR ?? join(process.cwd(), "../../published")
): Promise<Published> {
  const store = createStore(folder);
  const status = await store.readStatus();
  const lists = await Promise.all(
    Object.keys(status.sources).map(async (source) =>
      (await store.readTariffs(source)).map((tariff) => ({ ...tariff, source }))
    )
  );
  return { status, tariffs: lists.flat(), history: store.history };
}

const getId = (tariff: Tariff) => `${tariff.brand.id}/${getFamilyId(tariff)}`;
const isIn = (region: RegionCode) => (tariff: Tariff) =>
  tariff.region === region &&
  tariff.direction === "import" &&
  tariff.paymentMethod === "direct-debit";

function toRate({ rates, standingCharge }: Tariff): Rate | null {
  return rates.type === "single" ? { unit: rates.rate, standingCharge } : null;
}

async function loadTracker(
  { history }: Published,
  region: RegionCode,
  today: string
): Promise<Tracker[]> {
  const fuels: Fuel[] = ["electricity", "gas"];
  const trackers = await Promise.all(
    fuels.map(async (fuel) => {
      const { segments } = await history.findSeries(
        "octopus",
        "octopus-tracker",
        { fuel, direction: "import", region, paymentMethod: "direct-debit", rateType: "daily" },
        getDays(today)
      );
      const days = segments.flatMap(({ from, tariff: { rates, standingCharge } }) => {
        const unit = rates.type === "daily" ? rates.rates[0] : undefined;
        return unit ? [{ date: toUkTime(Date.parse(from)).date, unit, standingCharge }] : [];
      });
      return { fuel, source: "octopus", days };
    })
  );
  return trackers.filter(({ days }) => days.length > 0);
}

/** Yesterday, today and tomorrow. */
const getDays = (today: string) => ({
  from: new Date(startOfUkDay(addDays(today, -1))),
  to: new Date(startOfUkDay(addDays(today, 2)))
});

async function loadAgile(
  { history }: Published,
  region: RegionCode,
  today: string
): Promise<Agile | null> {
  const { segments } = await history.findSeries(
    "octopus",
    "agile-octopus",
    {
      fuel: "electricity",
      direction: "import",
      region,
      paymentMethod: "direct-debit",
      rateType: "half-hourly"
    },
    getDays(today)
  );
  const days = segments.flatMap(({ from, to, tariff: { rates } }) =>
    // A segment that starts late has lost its first prices, so their times would be wrong.
    rates.type === "half-hourly" && Date.parse(rates.startsAt) === Date.parse(from)
      ? [{ date: toUkTime(Date.parse(from)).date, from, to, prices: rates.rates }]
      : []
  );
  return days.length > 0 ? { source: "octopus", days } : null;
}

/** Joins the electricity and gas prices, with a new period whenever either changes. */
function joinFuels(tariffs: readonly Tariff[]): StandardPeriod[] {
  const starts = [...new Set(tariffs.map(({ provenance }) => provenance.effective.from))].sort(
    (a, b) => Date.parse(a) - Date.parse(b)
  );
  const find = (fuel: Fuel, at: number) =>
    tariffs.find(
      ({ fuel: own, provenance: { effective } }) =>
        own === fuel &&
        Date.parse(effective.from) <= at &&
        (effective.to === null || Date.parse(effective.to) > at)
    );
  return starts.map((from, index) => {
    const found = [find("electricity", Date.parse(from)), find("gas", Date.parse(from))];
    const ends = found.flatMap((tariff) => tariff?.provenance.effective.to ?? []);
    const [end = null] = [...ends, ...starts.slice(index + 1)].sort(
      (a, b) => Date.parse(a) - Date.parse(b)
    );
    const [electricity, gas] = found.map((tariff) => (tariff ? toRate(tariff) : null));
    return { from, to: end, electricity: electricity ?? null, gas: gas ?? null };
  });
}

function loadCap(region: RegionCode, today: string): StandardSeries {
  const loaded = capPeriods.filter(({ lastDay }) => lastDay >= today);
  return {
    name: "Ofgem price cap",
    source: null,
    url: loaded[0]?.url ?? "https://www.ofgem.gov.uk/energy-price-cap",
    periods: loaded.map(({ firstDay, lastDay }) => {
      const getRate = (meter: Fuel): Rate | null => {
        const rate = getCapRate({ region, meter, paymentMethod: "direct-debit", date: firstDay });
        return rate && { unit: rate.unitRate, standingCharge: rate.standingCharge };
      };
      return {
        from: new Date(startOfUkDay(firstDay)).toISOString(),
        to: new Date(startOfUkDay(addDays(lastDay, 1))).toISOString(),
        electricity: getRate("electricity"),
        gas: getRate("gas")
      };
    })
  };
}

function loadStandard({ tariffs }: Published, region: RegionCode): StandardSeries[] {
  const own = tariffs.filter(isIn(region));
  return STANDARD_VARIABLE.flatMap((id) => {
    const records = own.filter((item) => getId(item) === id && item.rates.type === "single");
    const [first] = records;
    if (!first) return [];
    const { brand, source, provenance } = first;
    return [{ name: brand.name, source, url: provenance.url, periods: joinFuels(records) }];
  });
}

function describeContract({ contract }: Tariff): string | null {
  if (contract?.type === "months") return `${contract.months} months`;
  return contract?.type === "end-date" ? `Until ${formatDate(contract.endsOn)}` : null;
}

function describeExitFee({ exitFee }: Tariff): string | null {
  if (exitFee?.type === "none") return "No exit fee";
  if (exitFee?.type === "other") return exitFee.description;
  const pence = exitFee && (exitFee.amount.incVat ?? exitFee.amount.excVat);
  return typeof pence === "number" ? `${formatPounds(pence)} exit fee for each fuel` : null;
}

/**
 * Lists fixes with one rate for each fuel, cheapest first. Leaves out any with a joining condition
 * that we know of, because most visitors could not get them.
 */
function loadFixes({ tariffs, status }: Published, region: RegionCode, today: string): Fixes {
  const { typicalUseKwh } = findCapPeriod(today) ?? capPeriods.at(-1)!;
  const typicalUse = { electricity: typicalUseKwh.electricity, gas: typicalUseKwh.gas };

  const open = tariffs.filter(isIn(region)).filter((item) => {
    const { missing, unanswered, conditions } = checkJoining(item, {}, today);
    const isOpenToAll = missing.length + unanswered.length + conditions.length === 0;
    const isHeld = status.sources[item.source]?.attention.some(
      ({ product }) => product === item.sourceId
    );
    return item.pricing === "fixed" && item.rates.type === "single" && isOpenToAll && !isHeld;
  });

  const getCost = (rate: Rate, kwh: number): number | null => {
    const { unit, standingCharge } = rate;
    if (unit.incVat === null || standingCharge.incVat === null) return null;
    return unit.incVat * kwh + standingChargeCost(standingCharge.incVat, 365);
  };
  const gasOffers = open.filter(({ fuel }) => fuel === "gas");
  const list = open
    .filter(({ fuel }) => fuel === "electricity")
    .flatMap((item): Fix[] => {
      const offer = item.offerId ?? item.sourceId;
      const electricity = toRate(item);
      if (!electricity) return [];
      const electricityCost = getCost(electricity, typicalUse.electricity);
      if (electricityCost === null) return [];

      return gasOffers
        .filter(
          (other) => other.brand.id === item.brand.id && (other.offerId ?? other.sourceId) === offer
        )
        .flatMap((pair): Fix[] => {
          const periods = [item, pair].flatMap(({ provenance, availability }) => [
            provenance.effective,
            ...(availability ? [availability] : [])
          ]);
          const ends = periods.flatMap(({ to }) => (to ? [Date.parse(to)] : []));
          const start = Math.max(...periods.map(({ from }) => Date.parse(from)));
          const end = ends.length > 0 ? Math.min(...ends) : null;
          if (end !== null && start >= end) return [];

          const gas = toRate(pair);
          if (!gas) return [];
          const gasCost = getCost(gas, typicalUse.gas);
          if (gasCost === null) return [];

          return [
            {
              brand: item.brand.name,
              name: item.name,
              source: item.source,
              electricity,
              gas,
              yearlyCost: electricityCost + gasCost,
              contract: describeContract(item),
              exitFee: describeExitFee(item),
              offered: {
                from: new Date(start).toISOString(),
                to: end === null ? null : new Date(end).toISOString()
              }
            }
          ];
        });
    })
    .sort((a, b) => a.yearlyCost - b.yearlyCost || a.brand.localeCompare(b.brand));
  return { typicalUse, list };
}

export async function loadOverview(
  published: Published,
  region: RegionCode,
  now: Date
): Promise<OverviewData> {
  const today = toUkTime(now.getTime()).date;
  const [tracker, agile] = await Promise.all([
    loadTracker(published, region, today),
    loadAgile(published, region, today)
  ]);
  const standard = loadStandard(published, region);
  const { list, typicalUse } = loadFixes(published, region, today);

  const shown = new Set([
    ...tracker.map(({ days }) => (days.length > 0 ? "octopus-energy/octopus-tracker" : "")),
    ...(agile ? ["octopus-energy/agile-octopus"] : []),
    ...STANDARD_VARIABLE
  ]);
  const products = new Set(
    published.tariffs.filter((item) => shown.has(getId(item))).map(({ sourceId }) => sourceId)
  );
  const sources = Object.entries(published.status.sources).flatMap(
    ([id, { name, lastSuccessAt, isStale, attention }]): [string, Source][] => {
      const url = published.tariffs.find(({ source }) => source === id)?.provenance.url;
      if (!lastSuccessAt || !url) return [];
      const hasProblem =
        isStale || attention.some(({ product }) => product === null || products.has(product));
      return [[id, { name, url: new URL(url).origin, checkedAt: lastSuccessAt, hasProblem }]];
    }
  );
  const known = Object.fromEntries(sources);
  const isKnown = ({ source }: { source: string }) => Object.hasOwn(known, source);
  return {
    builtAt: now.toISOString(),
    sources: known,
    tracker: tracker.filter(isKnown),
    agile: agile && isKnown(agile) ? agile : null,
    standard: [
      loadCap(region, today),
      ...standard.filter(({ source }) => source !== null && isKnown({ source }))
    ],
    // More than enough to find the cheapest after some have ended.
    fixes: { typicalUse, list: list.filter(isKnown).slice(0, 12) }
  };
}
