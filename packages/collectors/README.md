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

The suppliers do not publish a limit, but Octopus Energy blocked us for a long time after a few thousand quick requests on 24 December 2026. By default, the client starts at most five requests a second, with two in progress. Do not raise this, and test with recorded data where you can.

## Octopus Energy collector

Covers Octopus Energy, Co-op Energy and London Power. Octopus Energy is the supplier for all three.

```sh
npm run collect
npm run collect -- --output data
```

The command lists what was left out and what failed. It exits with an error if any product failed. A full run makes about 1,400 requests and takes about five minutes.

- **Records:** one for each region, payment method and price period, including price changes that are already announced.
- **Time-of-use hours** are worked out from the unit rates. A tariff whose hours differ between days fails instead of being published with the wrong hours.
- **Half-hourly and daily tariffs** get one record for each day.
- **Fixed tariffs** with no listed price change are read in full for one region. The other regions use the prices in the product details.
- **Left out:** business tariffs, and Octopus Zero Bills tariffs, which are only for registered homes.
- **Fewer than 14 regions:** London Power covers four regions, and the Twin rate prepayment tariffs cover three. That is all the API offers.

The API does not say when day and night rates apply, or who can join a tariff. Those are null until [#80](https://github.com/mchittineni/tariff-beacon/issues/80) adds them from checked sources.

## Tests

Tests use trimmed copies of real responses in [`fixtures`](fixtures), recorded on 24 December 2026. They never use the network.
