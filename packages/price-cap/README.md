# Price cap

Ofgem's energy price cap for each region, payment method and meter type.

```ts
import { getCapRate } from "@tariff-beacon/price-cap";

const cap = getCapRate({
  region: "_C",
  meter: "electricity",
  paymentMethod: "direct-debit",
  date: "2027-01-01"
});
cap?.unitRate.incVat; // 33.0784
```

The date picks the cap, so the next one can be loaded early and takes over on its first day. The result is null if no cap is loaded for that date.

## What to know

- **Source:** the "Energy price cap levels" PDF on [Ofgem's cap levels page](https://www.ofgem.gov.uk/energy-regulation/domestic-and-non-domestic/energy-pricing-rules/energy-price-cap/energy-price-cap-default-tariff-levels). We store its figures unchanged in [`data/caps.json`](data/caps.json).
- **Rates are worked out.** The PDF gives yearly limits in pounds, without VAT, for no use and for typical use. The first gives the standing charge, and the difference gives the unit rate.
- **Multi-rate meters have one average rate.** Ofgem does not cap day and night prices separately for Economy 7 and similar meters. Never show this rate as a day or night price.
- **VAT is stored with each cap**, because it changes. Electricity has 0% from 1 October 2026 to 30 June 2027, and gas has 5%.

## Load a new cap

A [daily workflow](../../.github/workflows/price-cap-reminder.yml) opens an issue 35 days before the last loaded cap runs out. GitHub pauses scheduled workflows after 60 days without activity in the repository.

1. Find the new PDF on Ofgem's cap levels page, and the VAT rates on its [rates page](https://www.ofgem.gov.uk/your-energy-supply/your-energy-bill/energy-price-cap-unit-rates-and-standing-charges).
2. Import it. The last day is included.

   ```sh
   npm run import -w @tariff-beacon/price-cap -- --url <PDF address> --from 2027-04-01 --to 2027-06-30 --electricity-vat 0 --gas-vat 5
   ```

3. From the rates page, copy the "Great Britain average" row of each of the nine tables into `averages` in [`fixtures/ofgem-web-tables.json`](fixtures/ofgem-web-tables.json). Each entry is the standing charge, then the unit rate.
4. Run `npm run check`. It fails if the averages are missing or do not match.
5. Compare a few regions with the rates page, then open a pull request.

If Ofgem changes the PDF's layout, the import stops with an error instead of saving wrong figures.

## Licence

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
