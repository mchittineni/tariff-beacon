# Collectors

Reads tariffs from suppliers and other sources. Before you add a source, check its terms and list it in [data sources](../../docs/data-sources.md).

## Kraken client

Octopus Energy, EDF and E.ON Next publish tariffs through the same public API design, so one client reads all of them.

```ts
import { createKrakenClient } from "./src/kraken/index.ts";

const client = createKrakenClient("api.octopus.energy");
const products = await client.listProducts();
const { details, failures } = await client.getProducts(products.map((product) => product.code));
```

| Host                        | Brands                                     |
| --------------------------- | ------------------------------------------ |
| `api.octopus.energy`        | Octopus Energy, Co-op Energy, London Power |
| `api.edfgb-kraken.energy`   | EDF                                        |
| `api.eonnext-kraken.energy` | E.ON Next, Sainsbury's Energy              |

### What to know about the data

- **Money is in pence.** An exit fee of 5000 is £50.
- **Product details show one moment.** A time-of-use, half-hourly or daily tariff looks like a single rate there. Use `getUnitRates` to see how its price changes.
- **Prices can depend on the payment method.** If a tariff's payment method is `varying`, `getUnitRates` returns separate Direct Debit and non-Direct Debit prices.
- **A fixed price can have no start date.** This is common for gas, and means it has applied since the tariff began.
- **Test products appear in the live list.** Collectors must exclude them.

### Failures

- Temporary problems are retried up to four times, with longer waits each time. `Retry-After` is respected up to one minute.
- `getProducts` lists every product it could not read. If `failures` is not empty, the data is incomplete.
- Unknown tariff types, discounts, regions and missing fields cause an error, because ignoring them could give a wrong price.
- A unit rate that the supplier leaves blank is returned as null.

### Rate limits

Every request sends the project name and URL, so that suppliers can contact us before blocking us.

The suppliers do not publish a limit for these APIs. Octopus Energy told us that its informal safeguards typically allow a few hundred requests a minute, and it blocked us for a long time after a few thousand quick requests on 24 December 2026. By default, the client starts at most five requests a second, with two in progress. That is up to 300 a minute, so do not raise it, and test with recorded data where you can.

## Running the collectors

```sh
npm run collect
npm run collect -- --data "$PWD/published"
```

Without `--data`, nothing is saved. The command lists what was left out and what was not updated. Suppliers are read at the same time, and a full run takes about five minutes. Each makes about 1,500 requests.

- **Records:** one for each region, payment method and price period, including price changes that are already announced.
- **Time-of-use hours** are worked out from the unit rates. A tariff whose hours differ between days fails instead of being published with the wrong hours.
- **Half-hourly and daily tariffs** get one record for each day.
- **Time-of-use hours** must be the same every day. If a supplier changes them, the tariff fails and keeps its old data until the new hours have been the same for 7 days.
- **Fixed tariffs** with no listed price change are read in full for one region. The other regions use the prices in the product details.
- **Overlapping standing charges:** the later one starts on time and ends the earlier one. Overlapping unit rates fail.

### Quality checks

Every run checks the data before saving it, and compares it with what is already in the `--data` folder.

| Check             | Holds data back if                                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `price-range`     | A unit rate, standing charge or exit fee is too high or too low to be right. Half-hourly prices can be negative                   |
| `price-move`      | A price changes by more than 50% from the one before it. Half-hourly and daily unit rates are left out, as they follow the market |
| `missing-regions` | A tariff has no current price in one of the 14 regions, or loses a whole set of prices, such as gas                               |
| `product-count`   | A source lists over 25% fewer products than before, or none                                                                       |

The first three hold back one product. `product-count` holds back the whole source. Anything held, or that could not be collected, keeps its last published data, and is listed in `status.json`.

Small mistakes can still get through, such as a price that is 10% wrong.

#### Approve held data

If the data is right, add an entry to [`data/approvals.json`](data/approvals.json) and say how you checked it. For a one-off change, set `until` to a day or two ahead. For a tariff that is not sold everywhere, list the `regions` that must still have a price. If a supplier drops a whole set of prices, use an empty list and set `until`.

### Scheduled refreshes

[`refresh-rates.yml`](../../.github/workflows/refresh-rates.yml) publishes to the `data` branch. You can also start it by hand from the Actions tab.

| Run      | When                                     | Collects                                                  |
| -------- | ---------------------------------------- | --------------------------------------------------------- |
| Full     | Daily at 05:37 UTC                       | Everything from approved suppliers                        |
| Next-day | Hourly from 16:00 UK time (`--next-day`) | Half-hourly and daily tariffs that lack tomorrow's prices |

- **Late prices:** a next-day run makes no requests once it has the prices, so the later runs act as retries. The next full run reports a tariff that still has no current price.
- **Failures:** the last good data stays. If a whole source fails, `status.json` marks it as stale. `lastSuccessAt` shows when each source last had a successful full refresh.
- **Blocked or slow sources:** after ten "too many requests" answers in a row, or 12 minutes in total, we stop asking that source until the next run. The others still update.
- **Unreadable data:** if a source's file on the `data` branch cannot be read, for example after a stricter schema, that source is marked as stale and its file is not replaced. Fix or delete the file. After deleting it, the next full run starts again without the comparisons.
- **Tracking issue:** problems from a full run, and any run that stops early, open or update one issue called "Rate refresh needs attention". It closes after a full run without problems.
- **Small changes:** a record that did not change keeps its old `fetchedAt`, so Git stores only new prices.

GitHub can start scheduled runs late or skip them.

#### Approved suppliers

The `data` branch is public, so the workflow uses `--approved-only`. Every run, including a backfill, then reads only the sources in `approvedSources` in [`src/index.ts`](src/index.ts). Now that is only `octopus`.

When a supplier confirms that we can publish its prices, record the answer in [data sources](../../docs/data-sources.md#supplier-apis), then add its ID to the list and to the test. Removing an ID stops new collection, but does not delete what is already on the `data` branch.

Without the option, `npm run collect` reads every supplier. Do not publish that result.

### Price history

Every refresh also adds to `history/<source>/` on the `data` branch:

| File                      | Contents                                                                    |
| ------------------------- | --------------------------------------------------------------------------- |
| `products/<code>.json`    | Every price of one product. It changes only when a price does               |
| `days/<year>/<date>.json` | Half-hourly and daily prices for one UK day. Old days are not written again |

```ts
import { createHistoryStore } from "./src/index.ts";

const record = await createHistoryStore("published").find(
  "octopus",
  {
    sourceId: "AGILE-24-10-01",
    fuel: "electricity",
    region: "_C",
    paymentMethod: "direct-debit",
    rateType: "half-hourly"
  },
  new Date("2026-12-24T17:30:00Z")
);
```

The result is the record that applied at that moment, or null if none is stored. A half-hourly record has the prices for the whole day.

- **Overlaps:** if two records cover the same moment, the one that started later is right.
- **No longer listed:** `unlistedOn` is the date a source stopped listing a price that had no end. The price is kept, because existing customers may still pay it.
- **Cancelled changes:** an announced price that is withdrawn before it starts is removed.
- **Corrections:** if a source changes a price for the same start time, or replaces it with one that starts earlier and is still valid at that time, the new one replaces it. Git keeps the old version.

#### Tariff versions

Suppliers often replace a tariff with a new version that has its own code. `getFamilyId` gives all versions the same ID, such as `octopus-tracker`, and `findSeries` joins them into one series:

```ts
const { segments, versions } = await createHistoryStore("published").findSeries(
  "octopus",
  "octopus-tracker",
  {
    fuel: "electricity",
    direction: "import",
    region: "_C",
    paymentMethod: "direct-debit",
    rateType: "daily"
  },
  { from: new Date("2025-12-25T00:00Z"), to: new Date("2026-12-25T00:00Z") }
);
```

- **Which version counts:** the one that went on sale last. Versions overlap, because customers stay on old ones and new ones can publish prices before they go on sale.
- **Version changes:** `isVersionChange` marks the first segment of each new version. `versions` lists every code with its dates.
- **One exact version:** use `find` with its code.
- **Between versions:** the last version's price continues until the next one goes on sale. Compare with `soldTo` to see if anyone could still join.
- **Gaps:** a gap between segments means no price is stored for that time.
- **How versions are matched:** by name, without the version number or month. Codes are less reliable, because `IOG-SMB-VAR` was used for two tariffs at once. If a supplier renames a tariff, a new series starts.

#### Add past prices

```sh
npm run collect -- --data "$PWD/published" --backfill 2026-01-01
```

You can also choose `backfill` when you start the "Refresh rates" workflow by hand. It adds prices that have already ended, and never changes stored ones. It checks only the price range, because real past changes can be large.

This reads only products on sale now. To include old versions, choose one tariff:

```sh
npm run collect -- --data "$PWD/published" --backfill 2025-12-25 --tariff octopus/octopus-tracker
```

The value is the source and the [family](#tariff-versions). It checks what was on sale on each day, so a year takes at least 365 requests. Octopus lists only the current Tracker version, so the older codes are in `src/octopus.ts`.

Daily runs do not follow old versions. Run the backfill again to update them for customers who are still on one.

#### Size and retention

- **Estimate:** about 11 MB a year, from a 30-day simulation on 25 December 2026 with 4,008 real records and made-up daily price changes. Files for one year of market prices take more space when checked out, about 45 MB.
- **Budget:** 500 MB for the repository, as set in [ADR 0001](../../docs/adr/0001-architecture.md). Each run reports the size and warns above that.
- **Retention:** keep everything until then. After that, move the oldest years of `days/` to a release file.

The estimate leaves out new products, supplier-wide price changes and new sources, so check it again when a source is added.

### Octopus Energy

- **Brands:** Octopus Energy, Co-op Energy and London Power. Octopus Energy is the supplier for all three.
- **Left out:** business tariffs, and Zero Bills tariffs, which are only for registered homes.
- **Fewer than 14 regions:** London Power covers four regions, and the Twin rate prepayment tariffs cover three. That is all the API offers.

### EDF

- **Left out:** test products.
- **Trackers:** EDF marks them as fixed, but their prices follow the price cap, so we store them as variable.
- **End dates:** read from descriptions such as "Price certainty until 31 January 2028".
- **Limited tariffs:** employee, heat pump and Pod offers are listed in `src/edf.ts`. A new tariff that looks limited fails until it is added.

### E.ON Next

- **Brands:** E.ON Next and Sainsbury's Energy. E.ON Next is the supplier for both.
- **Current versions:** the API keeps listing old versions, such as `NEXT_DRIVE_SMART_V8_0`. Codes that are the same apart from the version at the end are one tariff. We keep the highest version that is on sale now and leave out the others.
- **Gas pairs:** some gas products have their own code, such as `NEXT_DRIVE_FIXED_GAS_V38`. The electricity and gas records share an `offerId`.
- **Direct Debit only:** the API gives some of these tariffs pay-on-receipt prices too. We leave those out if the description says Direct Debit is required.
- **Left out:** the `SMART_NEW_CONNECTIONS` product, which E.ON Next uses to move customers between systems.
- **Limited tariffs:** listed in `src/eon-next.ts`. A new one fails until it is added. Some limits are only on the [tariff search](https://www.eonnext.com/tariff-search), so check there too.

### Not in the APIs

The API does not say when day and night rates apply, or, in most cases, who can join a tariff. Those are null until [#80](https://github.com/mchittineni/tariff-beacon/issues/80) adds them from checked sources.

## Tests

Tests use trimmed copies of real responses in [`fixtures`](fixtures), recorded on 24 December 2026. They never use the network.
