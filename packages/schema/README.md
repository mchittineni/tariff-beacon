# Tariff schema

One supplier-neutral format for every tariff. The Zod schemas in [`src`](src) are the source of the TypeScript types and of [`tariff.schema.json`](tariff.schema.json).

```ts
import { tariffSchema, type Tariff } from "@tariff-beacon/schema";

const tariff: Tariff = tariffSchema.parse(data);
```

## What a record holds

A record is the price of one tariff for one fuel, region and payment method, over one period. A price change creates a new record.

`sourceId` is shared by all regions of a tariff, so identify a record by `sourceId`, `fuel`, `direction`, `region`, `paymentMethod`, `rates.type` and `provenance.effective.from` and `supplier.id` together. Supplier and brand IDs are permanent. Their names can change.

Electricity and gas from one offer usually share a `sourceId`. Some sources, such as E.ON Next, can give them different codes. Their records have an `offerId`, which is the same for both fuels.

## Rate shapes

| `rates.type`  | Use it for                                    | Example                                                                |
| ------------- | --------------------------------------------- | ---------------------------------------------------------------------- |
| `single`      | One price at all times                        | [Electricity](fixtures/single.json), [gas](fixtures/single-gas.json)   |
| `day-night`   | Two-rate meters such as Economy 7             | [Octopus 12M Fixed](fixtures/day-night.json)                           |
| `time-of-use` | Set prices for set hours                      | [Cosy](fixtures/time-of-use.json), [Flux Export](fixtures/export.json) |
| `half-hourly` | Prices that change every half hour            | [Agile](fixtures/half-hourly.json)                                     |
| `daily`       | One price a day that follows the market       | [Tracker](fixtures/daily.json)                                         |
| `ev-device`   | A car charger priced separately from the home | [Intelligent Octopus Go](fixtures/ev-device.json)                      |

The fixtures are real London prices, captured from the public Octopus Energy API on 24 December 2026. Eligibility, period names and the Intelligent Octopus Go night hours were added by hand, because the API does not give them as separate fields.

## Rules

- **Money is in pence:** pence per kWh, pence per day, and pence for fees. Convert sources that use pounds.
- **VAT is stored as given.** `excVat` or `incVat` can be null, but not both. Never work out one from the other in a collector, because the VAT rate differs by fuel and changes over time.
- **Null means the source does not say.** It never means zero or none. A tariff known to have no exit fee uses `{ "type": "none" }`.
- **Every record needs provenance:** source URL, fetch time, the period the prices apply to, and a status of `live`, `cap-estimate` or `community`. In published data, `fetchedAt` is when the record was first read with its current contents.
- **Time windows use UK local time.** Everything else uses timestamps with an offset.

## Changing the schema

Edit the files in `src`, run `npm run schema` from the repository root, and commit the updated JSON Schema. A test fails if it is out of date.

JSON Schema cannot express every rule. It does not check that time windows cover the whole week, that end dates follow start dates, or that VAT figures are the right way round. Use `tariffSchema` where those matter.

### Versions

Every record has a `schemaVersion`, so stored history stays readable.

- **Same version:** adding a new optional field, or a new allowed value.
- **New version:** removing or renaming a field, changing a type, unit or meaning, or adding a required field. Increase `SCHEMA_VERSION` and keep a way to read older records.

Objects reject unknown fields, so update readers before publishing data that uses a new field or value.
