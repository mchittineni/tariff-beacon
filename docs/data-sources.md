# Data sources and their terms

Where our data comes from, what each source allows, and how we use it. Reviewed on 24 December 2026, with supplier answers added on 30 December 2026.

> This is a record of what we read and decided. It is not legal advice.

## Summary

| Source                                         | Used for                                                          | Terms                                      | Position                                  |
| ---------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------- |
| [Octopus Energy API](#supplier-apis)           | Octopus, Co-op Energy and London Power rates, and postcode lookup | Publishing live prices confirmed by email  | Use prices only                           |
| [EDF API](#supplier-apis)                      | EDF rates                                                         | No API reuse terms found                   | Use prices only, and ask for confirmation |
| [E.ON Next API](#supplier-apis)                | E.ON Next and Sainsbury's Energy rates                            | No API reuse terms found                   | Use prices only, and ask for confirmation |
| [Supplier websites](#supplier-websites)        | Tariff rules                                                      | Reuse restricted or not stated             | Facts in our own words, with a link       |
| [Ofgem](#ofgem)                                | Price cap                                                         | Open Government Licence                    | Use with attribution                      |
| [Retail Energy Code APIs](#retail-energy-code) | Other suppliers, from February 2027                               | Open to anyone, but no reuse licence found | Confirm before the first collector ships  |
| [NESO](#neso)                                  | Network boundaries, to check the postcode lookup                  | NESO Open Data Licence                     | Use with attribution                      |
| [postcodes.io](#postcodesio)                   | Example postcodes in tests                                        | OS OpenData licence                        | Use with attribution                      |

## Rules for every source

- **Prices only.** Collect rates, charges, dates and terms. Do not copy marketing text, documents, images or logos, and write eligibility notes in our own words.
- **Credit the source.** Every record keeps its source URL and fetch time, and pages link to them.
- **Be a considerate user.** Identify the collector by project name and URL, spread out requests, use caching headers where offered, and stop when told to slow down.
- **No workarounds.** Do not bypass logins, blocks or `robots.txt`, or collect from a site whose terms forbid it.
- **No implied approval.** Use supplier names only to say whose tariff it is.
- **Respond quickly.** If a source objects, pause its collector while we look into it.

A new source needs a row in this file before its collector is merged.

## Supplier APIs

|                                                            | Octopus Energy                                                                     | EDF                                                                         | E.ON Next                   |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------- |
| API                                                        | `api.octopus.energy`                                                               | `api.edfgb-kraken.energy`                                                   | `api.eonnext-kraken.energy` |
| Login needed for tariffs                                   | No                                                                                 | No                                                                          | No                          |
| Reuse terms in the [developer guides](#pages-read) we read | None found                                                                         | None found                                                                  | None found                  |
| Published rate limit                                       | None found                                                                         | None found                                                                  | None found                  |
| Website terms                                              | [Restrict reuse of website content](https://octopus.energy/policies/terms-of-use/) | [Restrict reuse of the website](https://www.edfenergy.com/terms-conditions) | No website terms found      |

**What supports our use:** the tariff endpoints are documented and need no login. Octopus also [says](https://octopus.energy/blog/agile-smart-home-diy/) it "made Agile's API public" so customers can use its pricing data.

**What Octopus confirmed:** it has no restrictions on publishing its live tariff prices, and encourages it so that people see up-to-date prices. Its REST API has no fixed quota, but informal safeguards typically allow a few hundred requests a minute. Its GraphQL API, which we do not use, has separate limits. The answer did not mention past prices, or Co-op Energy and London Power by name. Octopus Energy is the supplier for both.

**What is uncertain:** the terms we read for EDF and E.ON Next do not clearly permit republishing, and neither has confirmed it. Octopus's website terms say "You must not sell, licence, distribute or otherwise make available the content of our website." They do not mention the API, so we rely on its answer for prices and still copy nothing from its website. A collection of prices may also be protected by [database right](https://www.gov.uk/guidance/sui-generis-database-rights), even though each price is a fact.

**Position:** use prices only. Octopus prices can be published. Do not publish EDF or E.ON Next prices until they confirm. Record the answers here.

| Supplier       | Asked            | Answer                                                              |
| -------------- | ---------------- | ------------------------------------------------------------------- |
| Octopus Energy | 25 December 2026 | Yes, for live tariff prices. By email, recorded on 30 December 2026 |
| EDF            | 25 December 2026 | Waiting. The first reply was a standard request for account details |
| E.ON Next      | 25 December 2026 | Waiting                                                             |

The postcode lookup sends a visitor's postcode to Octopus. See the [privacy notes](../packages/regions/README.md#privacy).

## Supplier websites

The [tariff rules](../packages/rules/README.md) come from the suppliers' own terms and tariff pages, read on 25 December 2026. Each rule names its page and section, and the pages are listed in [`rules.json`](../packages/rules/data/rules.json).

**Position:** record facts, such as "30 days", in our own words and link to the page. Never copy the terms themselves. The pages are read again at each review, and no scheduled job collects them.

## Ofgem

Ofgem [allows reuse](https://www.ofgem.gov.uk/copyright) of its Crown copyright material under the [Open Government Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). This excludes logos and material marked as belonging to someone else.

Attribution: "Contains public sector information licensed under the Open Government Licence v3.0."

We load the regional caps from its PDF and check them against its web page. See the [price cap package](../packages/price-cap/README.md).

## Retail Energy Code

- **Access:** [Schedule 35](https://retailenergycode.co.uk/tariff-interoperability-arrangements-published/) defines a user as "any individual or organisation which wishes to access the Tariff Pricing Data". The register of supplier addresses is described as publicly available.
- **Reuse:** we found no licence or attribution rule for the data. The [API specification](https://d4c64908e821.eu.kongportals.com/apis/tariff-interoperability-supplier-api-0/docs) links to terms on a placeholder address that did not load.
- **Website:** the [website terms](https://www.retailenergycode.co.uk/terms-and-conditions/) do not allow its content to be republished. Link to its pages and documents instead of copying them.

**Position:** the data is meant for anyone to use, but confirm the terms as part of [#32](https://github.com/mchittineni/tariff-beacon/issues/32) before the first collector ships.

## NESO

The [NESO Open Data Licence](https://www.neso.energy/data-portal/neso-open-licence) allows commercial and non-commercial use with attribution.

Attribution: "Supported by National Energy SO Open Data"

## postcodes.io

Postcodes for Great Britain can be used under the [OS OpenData licence](https://postcodes.io/docs/licences). Postcodes for Northern Ireland have separate terms that charge for commercial use, so do not add any.

Attribution:

- Contains Ordnance Survey data © Crown copyright and database right 2025
- Contains Royal Mail data © Royal Mail copyright and database right 2025
- Contains National Statistics data © Crown copyright and database right 2025
- Contains NRS data © Crown copyright and database right 2025

## Reference projects

Other tariff sites are for ideas only. The [OctoPrice repository](https://github.com/edward-designer/dataviz) has no licence, so its code must not be copied. Do not copy text, design or data from any of them.

## Pages read

- Octopus Energy: [developer guides](https://developer.octopus.energy/), [website terms](https://octopus.energy/policies/terms-of-use/)
- EDF: [developer guides](https://developer.edfgb-kraken.energy/), [website terms](https://www.edfenergy.com/terms-conditions), [copyright statement](https://www.edfenergy.com/terms-conditions/copyright-statement)
- E.ON Next: [developer guides](https://developer.eonnext-kraken.energy/), [customer terms](https://www.eonnext.com/policies/terms-and-conditions) (first part only)

We read the home pages and main REST guides on each developer site, not every page.
