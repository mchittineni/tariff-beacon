# Roadmap

Tariff Beacon will track energy tariffs across suppliers and recommend a better deal based on each household's needs.

Status on 30 December 2026: rates can be collected from six brands, and the website has pages for all 14 regions. Octopus Energy has confirmed that we can publish its live prices, and we are waiting for EDF and E.ON Next. No rates are published yet. The site is not online yet. Progress is tracked in [milestones](https://github.com/mchittineni/tariff-beacon/milestones) and the [live checklist](https://github.com/mchittineni/tariff-beacon/issues/58).

## Principles

- **Honest coverage.** Every rate shows its source and age. We never claim to compare the whole market while suppliers are missing.
- **Independent ranking.** Nothing commercial affects the order of results.
- **Private by default.** Usage data and API keys stay in the browser and go only to the user's own supplier.
- **Explainable numbers.** Every total can be broken down and checked.

## Where the rates come from

| Source                         | Covers                                                                  | Status on 30 December 2026                                                 |
| ------------------------------ | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Open supplier APIs             | Octopus, Co-op Energy, London Power, EDF, E.ON Next, Sainsbury's Energy | Collected without a key. Octopus has confirmed publishing; others have not |
| Ofgem price cap                | Maximum standard variable rates in 14 regions                           | Loaded up to 31 March 2027. Each new quarter needs a checked import        |
| Retail Energy Code tariff APIs | Electricity suppliers required to publish, with gas optional            | Go-live set for 18 February 2027; the register holds sample entries only   |
| Community submissions          | Suppliers and gas tariffs with no open source                           | Planned as a labelled stopgap                                              |

## Order of work

```mermaid
flowchart LR
  A[v0.1 Foundations] --> B[v0.2 Live rates]
  B --> C[v0.3 Dashboard]
  B --> D[v0.4 Recommend]
  B --> E[v0.5 Whole market]
  C --> D
  D --> F[v0.6 Personal usage]
  D --> G[v1.0 Launch]
  E --> G
  F --> G
  G --> H[v1.1 Smarter decisions]
  G --> I[v1.2 Home planning]
  G --> J[v2.0 Connected energy]
```

- v0.5 has the only external date. Its research and client ([#32](https://github.com/mchittineni/tariff-beacon/issues/32), [#34](https://github.com/mchittineni/tariff-beacon/issues/34)) can start early against the sample supplier, alongside v0.3 and v0.4.
- Fix [#121](https://github.com/mchittineni/tariff-beacon/issues/121), [#122](https://github.com/mchittineni/tariff-beacon/issues/122) and [#123](https://github.com/mchittineni/tariff-beacon/issues/123) before scheduled refreshes start again, because they could publish or store a wrong price. The refreshes are off. When turned on, they collect only from [approved suppliers](packages/collectors/README.md#approved-suppliers), which is Octopus Energy until the others confirm.
- The cost engine ([#25](https://github.com/mchittineni/tariff-beacon/issues/25)) depends only on the schema, so it can also start early.
- Other milestones have an order, not dates.

## What other sites offer

Based on a review of public pages on 24 December 2026: [Octotrack](https://octotrack.co.uk/), [OctoPrice](https://www.octopriceuk.app/), [Octopus Hub](https://octopushub.co.uk/), [AgileBuddy](https://agilebuddy.uk/), [Energy Stats UK](https://energy-stats.uk/), [Switch to Octopus](https://switchtooctopus.co.uk/), [Energy Made Easy](https://energymadeeasy.co.uk/), [PowerGuardian](https://powerguardian.co.uk/). We did not read every page, and some content loads dynamically or needs a login, so this may not be complete. None of them compares live rates across the whole market.

| Need                                          | Already offered by                                                                    | Our plan                                                                                                                                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regional rates and price trends               | Octotrack, OctoPrice, Octopus Hub, AgileBuddy, Energy Stats UK                        | [#18](https://github.com/mchittineni/tariff-beacon/issues/18), [#19](https://github.com/mchittineni/tariff-beacon/issues/19), [#22](https://github.com/mchittineni/tariff-beacon/issues/22)                                                                |
| Price patterns and negative-price history     | AgileBuddy, Energy Stats UK                                                           | [#90](https://github.com/mchittineni/tariff-beacon/issues/90)                                                                                                                                                                                              |
| Joined-up history across tariff versions      | Octopus Hub                                                                           | [#79](https://github.com/mchittineni/tariff-beacon/issues/79)                                                                                                                                                                                              |
| Suppliers other than Octopus                  | AgileBuddy and Energy Stats UK (EDF FreePhase); others in written guides              | [#10](https://github.com/mchittineni/tariff-beacon/issues/10), [#11](https://github.com/mchittineni/tariff-beacon/issues/11), [#33](https://github.com/mchittineni/tariff-beacon/issues/33), [#36](https://github.com/mchittineni/tariff-beacon/issues/36) |
| Recommendation from household needs           | Switch to Octopus (quiz, Octopus tariffs only)                                        | [#27](https://github.com/mchittineni/tariff-beacon/issues/27), [#28](https://github.com/mchittineni/tariff-beacon/issues/28), [#29](https://github.com/mchittineni/tariff-beacon/issues/29)                                                                |
| Fair comparison of dynamic and fixed rates    | AgileBuddy                                                                            | [#89](https://github.com/mchittineni/tariff-beacon/issues/89)                                                                                                                                                                                              |
| Head-to-head comparison across suppliers      | Written guides on Octopus Hub, Switch to Octopus and Energy Made Easy                 | [#83](https://github.com/mchittineni/tariff-beacon/issues/83)                                                                                                                                                                                              |
| Time-of-use break-even                        | Octopus Hub (example rates), PowerGuardian (Economy 7)                                | [#82](https://github.com/mchittineni/tariff-beacon/issues/82)                                                                                                                                                                                              |
| Smart-charging allowances and tariff rules    | Written guides on Octopus Hub and Switch to Octopus                                   | [#81](https://github.com/mchittineni/tariff-beacon/issues/81), [#80](https://github.com/mchittineni/tariff-beacon/issues/80)                                                                                                                               |
| Separate suppliers for each fuel              | Written guide on Switch to Octopus                                                    | [#59](https://github.com/mchittineni/tariff-beacon/issues/59)                                                                                                                                                                                              |
| Comparison using your own usage               | OctoPrice, AgileBuddy (Octopus customers)                                             | [#40](https://github.com/mchittineni/tariff-beacon/issues/40), [#41](https://github.com/mchittineni/tariff-beacon/issues/41)                                                                                                                               |
| Usage upload for customers of any supplier    | None found                                                                            | [#40](https://github.com/mchittineni/tariff-beacon/issues/40)                                                                                                                                                                                              |
| Missing meter data                            | OctoPrice, AgileBuddy                                                                 | [#46](https://github.com/mchittineni/tariff-beacon/issues/46)                                                                                                                                                                                              |
| Load shifting, tariff hopping, year in review | OctoPrice                                                                             | [#44](https://github.com/mchittineni/tariff-beacon/issues/44), [#45](https://github.com/mchittineni/tariff-beacon/issues/45), [#47](https://github.com/mchittineni/tariff-beacon/issues/47)                                                                |
| Best time to switch, including exit fees      | Written guides                                                                        | [#62](https://github.com/mchittineni/tariff-beacon/issues/62)                                                                                                                                                                                              |
| Moving home                                   | Written guides on Switch to Octopus and Energy Made Easy                              | [#94](https://github.com/mchittineni/tariff-beacon/issues/94)                                                                                                                                                                                              |
| Direct Debit check and forecast               | Octopus Hub, PowerGuardian                                                            | [#84](https://github.com/mchittineni/tariff-beacon/issues/84)                                                                                                                                                                                              |
| Checking a bill line by line                  | Written guides on PowerGuardian                                                       | [#64](https://github.com/mchittineni/tariff-beacon/issues/64)                                                                                                                                                                                              |
| Effect of ending gas standing charges         | Energy Made Easy                                                                      | [#95](https://github.com/mchittineni/tariff-beacon/issues/95)                                                                                                                                                                                              |
| Supplier service quality                      | Energy Made Easy, PowerGuardian                                                       | [#63](https://github.com/mchittineni/tariff-beacon/issues/63)                                                                                                                                                                                              |
| Price and deal alerts                         | PowerGuardian (weekly email)                                                          | [#48](https://github.com/mchittineni/tariff-beacon/issues/48)                                                                                                                                                                                              |
| Published recommendation accuracy             | None found                                                                            | [#65](https://github.com/mchittineni/tariff-beacon/issues/65)                                                                                                                                                                                              |
| Appliance planner                             | AgileBuddy                                                                            | [#92](https://github.com/mchittineni/tariff-beacon/issues/92)                                                                                                                                                                                              |
| EV, heat pump, solar and battery calculators  | Energy Stats UK, PowerGuardian, Switch to Octopus (EV), OctoPrice (solar and battery) | [#69](https://github.com/mchittineni/tariff-beacon/issues/69), [#70](https://github.com/mchittineni/tariff-beacon/issues/70), [#71](https://github.com/mchittineni/tariff-beacon/issues/71)                                                                |
| Installer quote checks                        | Energy Made Easy (heat pumps), PowerGuardian (solar and batteries)                    | [#93](https://github.com/mchittineni/tariff-beacon/issues/93)                                                                                                                                                                                              |
| Financial support                             | PowerGuardian (one grant checker), written guides elsewhere                           | [#73](https://github.com/mchittineni/tariff-beacon/issues/73)                                                                                                                                                                                              |
| Free electricity and reward schemes           | Written guides on Octopus Hub and Switch to Octopus                                   | [#68](https://github.com/mchittineni/tariff-beacon/issues/68)                                                                                                                                                                                              |
| Generation mix and carbon intensity           | AgileBuddy                                                                            | [#51](https://github.com/mchittineni/tariff-beacon/issues/51)                                                                                                                                                                                              |
| Wholesale prices explained                    | Energy Stats UK                                                                       | [#96](https://github.com/mchittineni/tariff-beacon/issues/96)                                                                                                                                                                                              |
| Price history downloads                       | AgileBuddy, Energy Stats UK                                                           | [#50](https://github.com/mchittineni/tariff-beacon/issues/50)                                                                                                                                                                                              |
| Public API and Home Assistant                 | None found                                                                            | [#50](https://github.com/mchittineni/tariff-beacon/issues/50), [#74](https://github.com/mchittineni/tariff-beacon/issues/74)                                                                                                                               |
| Business tariffs                              | Energy Made Easy (Octopus only)                                                       | [#78](https://github.com/mchittineni/tariff-beacon/issues/78)                                                                                                                                                                                              |

## Milestones

### [v0.1 Foundations](https://github.com/mchittineni/tariff-beacon/milestone/1)

Decisions, repo scaffolding, tariff schema and quality gates that everything else builds on.

**Done when:** A documented architecture, an agreed tariff schema and a repository where every PR is checked.

| Issue                                                                                                                      | Priority | Depends on | Status |
| -------------------------------------------------------------------------------------------------------------------------- | -------- | ---------- | ------ |
| [#1](https://github.com/mchittineni/tariff-beacon/issues/1) Decide architecture and tech stack (ADR 0001)                  | P1       | None       | Done   |
| [#2](https://github.com/mchittineni/tariff-beacon/issues/2) Scaffold the repository                                        | P1       | #1         | Done   |
| [#3](https://github.com/mchittineni/tariff-beacon/issues/3) Add CI for lint, types, tests and build                        | P1       | #2         | Done   |
| [#4](https://github.com/mchittineni/tariff-beacon/issues/4) Define the supplier-neutral tariff schema                      | P1       | #1         | Done   |
| [#5](https://github.com/mchittineni/tariff-beacon/issues/5) Add GB region reference data and postcode lookup               | P1       | #4         | Done   |
| [#6](https://github.com/mchittineni/tariff-beacon/issues/6) Add community health files and templates                       | P2       | None       | Done   |
| [#7](https://github.com/mchittineni/tariff-beacon/issues/7) Review source terms, licensing and comparison-site obligations | P1       | None       | Done   |

### [v0.2 Live rates pipeline](https://github.com/mchittineni/tariff-beacon/milestone/2)

Scheduled collection of up-to-date rates from suppliers with open APIs (Octopus, Co-op, London Power, EDF, E.ON Next, Sainsbury's) plus the Ofgem price cap.

**Done when:** Rates for six brands and the price cap refresh on schedule, and bad data is held back.

| Issue                                                                                                                                           | Priority | Depends on        | Status |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------- | ------ |
| [#8](https://github.com/mchittineni/tariff-beacon/issues/8) Build a shared Kraken tariff API client                                             | P1       | #4, #2            | Done   |
| [#9](https://github.com/mchittineni/tariff-beacon/issues/9) Collect Octopus, Co-op Energy and London Power tariffs                              | P1       | #8                | Done   |
| [#10](https://github.com/mchittineni/tariff-beacon/issues/10) Collect EDF tariffs                                                               | P1       | #8                | Done   |
| [#11](https://github.com/mchittineni/tariff-beacon/issues/11) Collect E.ON Next and Sainsbury's Energy tariffs                                  | P1       | #8                | Done   |
| [#12](https://github.com/mchittineni/tariff-beacon/issues/12) Add Ofgem price cap rates by region                                               | P1       | #4                | Done   |
| [#13](https://github.com/mchittineni/tariff-beacon/issues/13) Schedule rate refreshes                                                           | P1       | #9, #10, #11, #12 | Done   |
| [#14](https://github.com/mchittineni/tariff-beacon/issues/14) Add data quality checks before publishing                                         | P1       | #13               | Done   |
| [#15](https://github.com/mchittineni/tariff-beacon/issues/15) Store rate history                                                                | P2       | #13               | Done   |
| [#79](https://github.com/mchittineni/tariff-beacon/issues/79) Join tariff versions into one continuous price history                            | P1       | #15, #9, #11      | Done   |
| [#80](https://github.com/mchittineni/tariff-beacon/issues/80) Record tariff rules that the price APIs leave out                                 | P1       | #4                | Done   |
| [#121](https://github.com/mchittineni/tariff-beacon/issues/121) A change of off-peak hours blocks a tariff for months                           | P1       | None              | To do  |
| [#122](https://github.com/mchittineni/tariff-beacon/issues/122) History keeps a wrong price after a supplier corrects it                        | P1       | None              | To do  |
| [#123](https://github.com/mchittineni/tariff-beacon/issues/123) The price-move check misses a price with an earlier start date                  | P1       | None              | To do  |
| [#124](https://github.com/mchittineni/tariff-beacon/issues/124) Backfill leaves a gap in the history of time-of-use tariffs                     | P2       | None              | To do  |
| [#125](https://github.com/mchittineni/tariff-beacon/issues/125) Backfill cannot complete a half-hourly day that was saved without its last hour | P2       | None              | To do  |
| [#126](https://github.com/mchittineni/tariff-beacon/issues/126) Backfill rejects old time-of-use tariffs whose prices have ended                | P2       | None              | To do  |
| [#127](https://github.com/mchittineni/tariff-beacon/issues/127) A successful refresh can be reported as not published                           | P2       | None              | To do  |
| [#128](https://github.com/mchittineni/tariff-beacon/issues/128) The end-of-sale date of a tariff can be out of date                             | P2       | None              | To do  |
| [#129](https://github.com/mchittineni/tariff-beacon/issues/129) Approving a lower product count also accepts an empty list                      | P2       | None              | To do  |
| [#130](https://github.com/mchittineni/tariff-beacon/issues/130) An hourly refresh can cancel a waiting manual run                               | P3       | None              | To do  |
| [#131](https://github.com/mchittineni/tariff-beacon/issues/131) Correct how the README describes the price-move limit                           | P3       | None              | To do  |

### [v0.3 Rates dashboard](https://github.com/mchittineni/tariff-beacon/milestone/3)

Region-first dashboard for every tracked supplier: today, tomorrow, trends and tariff pages. Covers the Octotrack feature set.

**Done when:** Anyone can enter a postcode and see today's rates across the tracked suppliers.

| Issue                                                                                                                | Priority | Depends on | Status |
| -------------------------------------------------------------------------------------------------------------------- | -------- | ---------- | ------ |
| [#16](https://github.com/mchittineni/tariff-beacon/issues/16) Build the app shell and design system                  | P1       | #2         | Done   |
| [#17](https://github.com/mchittineni/tariff-beacon/issues/17) Add region finder and region switcher                  | P1       | #16, #5    | Done   |
| [#18](https://github.com/mchittineni/tariff-beacon/issues/18) Build the regional overview dashboard                  | P1       | #17, #13   | To do  |
| [#19](https://github.com/mchittineni/tariff-beacon/issues/19) Build the all-supplier rates table                     | P1       | #17, #13   | To do  |
| [#20](https://github.com/mchittineni/tariff-beacon/issues/20) Add tariff detail pages                                | P2       | #19, #15   | To do  |
| [#21](https://github.com/mchittineni/tariff-beacon/issues/21) Add half-hourly price view with cheapest windows       | P1       | #18        | To do  |
| [#22](https://github.com/mchittineni/tariff-beacon/issues/22) Add price trend charts                                 | P2       | #15, #18   | To do  |
| [#23](https://github.com/mchittineni/tariff-beacon/issues/23) Show export tariffs                                    | P2       | #19        | To do  |
| [#24](https://github.com/mchittineni/tariff-beacon/issues/24) Add a price cap page                                   | P2       | #12, #17   | To do  |
| [#90](https://github.com/mchittineni/tariff-beacon/issues/90) Add price patterns and negative-price history          | P2       | #15, #21   | To do  |
| [#91](https://github.com/mchittineni/tariff-beacon/issues/91) Compare rates across all 14 regions                    | P3       | #19, #24   | To do  |
| [#118](https://github.com/mchittineni/tariff-beacon/issues/118) Prices that end in half a hundredth are rounded down | P1       | None       | To do  |

### [v0.4 Compare and recommend](https://github.com/mchittineni/tariff-beacon/milestone/4)

Annual cost engine and requirement-based recommendations across suppliers. The core of the project.

**Done when:** A household can state its needs and get an explained recommendation, including 'stay where you are'.

| Issue                                                                                                                       | Priority | Depends on    |
| --------------------------------------------------------------------------------------------------------------------------- | -------- | ------------- |
| [#25](https://github.com/mchittineni/tariff-beacon/issues/25) Build the annual cost engine                                  | P1       | #4            |
| [#26](https://github.com/mchittineni/tariff-beacon/issues/26) Model household usage without a smart meter login             | P1       | #25           |
| [#27](https://github.com/mchittineni/tariff-beacon/issues/27) Build the requirements questionnaire                          | P1       | #26, #5       |
| [#28](https://github.com/mchittineni/tariff-beacon/issues/28) Build the recommendation engine                               | P1       | #25, #27, #7  |
| [#29](https://github.com/mchittineni/tariff-beacon/issues/29) Build the comparison results page                             | P1       | #28           |
| [#30](https://github.com/mchittineni/tariff-beacon/issues/30) Add switching guidance and supplier links                     | P2       | #29           |
| [#31](https://github.com/mchittineni/tariff-beacon/issues/31) Add price-change scenarios for fixed versus variable          | P3       | #29           |
| [#59](https://github.com/mchittineni/tariff-beacon/issues/59) Compare dual-fuel deals with separate suppliers for each fuel | P2       | #28           |
| [#60](https://github.com/mchittineni/tariff-beacon/issues/60) Highlight low standing charge deals for low users             | P2       | #29           |
| [#61](https://github.com/mchittineni/tariff-beacon/issues/61) Support prepayment and multi-rate meter households            | P1       | #28           |
| [#81](https://github.com/mchittineni/tariff-beacon/issues/81) Model smart-charging allowances and separate EV rates         | P1       | #25, #80      |
| [#82](https://github.com/mchittineni/tariff-beacon/issues/82) Add a time-of-use break-even calculator                       | P2       | #25, #19      |
| [#83](https://github.com/mchittineni/tariff-beacon/issues/83) Add head-to-head tariff comparisons across suppliers          | P2       | #20, #80, #29 |
| [#88](https://github.com/mchittineni/tariff-beacon/issues/88) Keep every assumption in one sourced, dated register          | P1       | #4            |
| [#89](https://github.com/mchittineni/tariff-beacon/issues/89) Add a demand-weighted rate for dynamic tariffs                | P1       | #25, #26, #21 |

### [v0.5 Whole-market coverage](https://github.com/mchittineni/tariff-beacon/milestone/5)

Every electricity supplier through the Retail Energy Code tariff APIs. Due date is the regulatory go-live, 18 February 2027.

**Done when:** Every supplier in the central register is collected automatically, and gaps are shown openly.

| Issue                                                                                                                 | Priority | Depends on |
| --------------------------------------------------------------------------------------------------------------------- | -------- | ---------- |
| [#32](https://github.com/mchittineni/tariff-beacon/issues/32) Document the Retail Energy Code tariff API rules        | P1       | #7         |
| [#33](https://github.com/mchittineni/tariff-beacon/issues/33) Discover suppliers from the central register            | P1       | #32        |
| [#34](https://github.com/mchittineni/tariff-beacon/issues/34) Build the standard supplier tariff API client           | P1       | #32, #8    |
| [#35](https://github.com/mchittineni/tariff-beacon/issues/35) Merge supplier sources and resolve conflicts            | P2       | #33, #34   |
| [#36](https://github.com/mchittineni/tariff-beacon/issues/36) Accept community-submitted tariffs as an interim source | P2       | #14, #7    |
| [#37](https://github.com/mchittineni/tariff-beacon/issues/37) Publish a supplier coverage page                        | P2       | #33, #19   |
| [#38](https://github.com/mchittineni/tariff-beacon/issues/38) Investigate Northern Ireland coverage                   | P3       | #5         |

### [v0.6 Personal usage tools](https://github.com/mchittineni/tariff-beacon/milestone/6)

Tools based on real consumption: savings, load shifting, tariff hopping, year in review. Covers the OctoPrice feature set, opened up to other suppliers.

**Done when:** Customers of any supplier can analyse their own usage without it leaving the browser, except to their own supplier.

| Issue                                                                                                        | Priority | Depends on    |
| ------------------------------------------------------------------------------------------------------------ | -------- | ------------- |
| [#39](https://github.com/mchittineni/tariff-beacon/issues/39) Design private, browser-only account handling  | P1       | #1            |
| [#40](https://github.com/mchittineni/tariff-beacon/issues/40) Import usage from Octopus or a CSV file        | P1       | #39           |
| [#41](https://github.com/mchittineni/tariff-beacon/issues/41) Compare tariffs using actual half-hourly usage | P1       | #40, #28, #15 |
| [#42](https://github.com/mchittineni/tariff-beacon/issues/42) Add an account and tariff summary              | P2       | #40           |
| [#43](https://github.com/mchittineni/tariff-beacon/issues/43) Add a savings tracker                          | P2       | #41           |
| [#44](https://github.com/mchittineni/tariff-beacon/issues/44) Add a load-shifting and battery simulator      | P2       | #41           |
| [#45](https://github.com/mchittineni/tariff-beacon/issues/45) Add a tariff-hopping planner                   | P3       | #41           |
| [#46](https://github.com/mchittineni/tariff-beacon/issues/46) Add a missing meter data checker               | P2       | #40           |
| [#47](https://github.com/mchittineni/tariff-beacon/issues/47) Add a year in review                           | P3       | #40           |

### [v1.0 Public launch](https://github.com/mchittineni/tariff-beacon/milestone/7)

Installable app, alerts, public API, accessibility, SEO and docs.

**Done when:** A stable, accessible, documented v1.0 with alerts and a public API.

| Issue                                                                                                                 | Priority | Depends on    | Status  |
| --------------------------------------------------------------------------------------------------------------------- | -------- | ------------- | ------- |
| [#48](https://github.com/mchittineni/tariff-beacon/issues/48) Add price and deal alerts                               | P2       | #21, #28      | To do   |
| [#49](https://github.com/mchittineni/tariff-beacon/issues/49) Make the app installable and usable offline             | P2       | #18           | Started |
| [#50](https://github.com/mchittineni/tariff-beacon/issues/50) Publish a documented public JSON API                    | P2       | #4, #35       | To do   |
| [#51](https://github.com/mchittineni/tariff-beacon/issues/51) Show carbon intensity beside half-hourly prices         | P3       | #21           | To do   |
| [#52](https://github.com/mchittineni/tariff-beacon/issues/52) Meet WCAG 2.2 AA                                        | P1       | #29, #21      | To do   |
| [#53](https://github.com/mchittineni/tariff-beacon/issues/53) Add end-to-end tests for key journeys                   | P1       | #29, #40      | To do   |
| [#54](https://github.com/mchittineni/tariff-beacon/issues/54) Set performance budgets                                 | P2       | #18           | To do   |
| [#55](https://github.com/mchittineni/tariff-beacon/issues/55) Add SEO, sitemap and link previews                      | P2       | #20           | To do   |
| [#56](https://github.com/mchittineni/tariff-beacon/issues/56) Write user, methodology and contributor docs            | P1       | #29, #37      | To do   |
| [#57](https://github.com/mchittineni/tariff-beacon/issues/57) Deploy and release v1.0                                 | P1       | #52, #53, #56 | To do   |
| [#86](https://github.com/mchittineni/tariff-beacon/issues/86) Publish plain-English guides that use live rates        | P2       | #20, #56      | To do   |
| [#119](https://github.com/mchittineni/tariff-beacon/issues/119) Update domutils and css-what to clear security alerts | P2       | None          | To do   |

### [v1.1 Smarter decisions](https://github.com/mchittineni/tariff-beacon/milestone/8)

Go beyond unit rates: service quality, timing, bill checking and proof that recommendations work.

**Done when:** Advice covers timing and service quality, and its accuracy is published.

| Issue                                                                                                                   | Priority | Depends on |
| ----------------------------------------------------------------------------------------------------------------------- | -------- | ---------- |
| [#62](https://github.com/mchittineni/tariff-beacon/issues/62) Add a 'when to switch' planner                            | P1       | #29        |
| [#63](https://github.com/mchittineni/tariff-beacon/issues/63) Add supplier service quality to comparisons               | P2       | #29        |
| [#64](https://github.com/mchittineni/tariff-beacon/issues/64) Add a bill checker                                        | P2       | #25, #15   |
| [#65](https://github.com/mchittineni/tariff-beacon/issues/65) Backtest and publish recommendation accuracy              | P2       | #28, #15   |
| [#66](https://github.com/mchittineni/tariff-beacon/issues/66) Add a market change feed and weekly summary               | P2       | #15, #33   |
| [#67](https://github.com/mchittineni/tariff-beacon/issues/67) Forecast short-term dynamic prices and the next price cap | P3       | #15, #31   |
| [#68](https://github.com/mchittineni/tariff-beacon/issues/68) Track free and discounted electricity events              | P3       | #20        |
| [#84](https://github.com/mchittineni/tariff-beacon/issues/84) Add a Direct Debit and balance forecast calculator        | P1       | #25, #26   |
| [#85](https://github.com/mchittineni/tariff-beacon/issues/85) Track joining offers separately from tariff prices        | P3       | #29, #7    |
| [#94](https://github.com/mchittineni/tariff-beacon/issues/94) Add a moving home planner                                 | P2       | #29, #80   |
| [#95](https://github.com/mchittineni/tariff-beacon/issues/95) Show the effect of ending gas standing charges            | P2       | #25, #88   |
| [#96](https://github.com/mchittineni/tariff-beacon/issues/96) Show wholesale prices and how dynamic rates are built     | P3       | #15, #80   |

### [v1.2 Home energy planning](https://github.com/mchittineni/tariff-beacon/milestone/9)

Help households decide on EV charging, heating, solar and batteries, and find financial support.

**Done when:** Households can plan EV charging, heating, solar and storage, and find support.

| Issue                                                                                                                   | Priority | Depends on |
| ----------------------------------------------------------------------------------------------------------------------- | -------- | ---------- |
| [#69](https://github.com/mchittineni/tariff-beacon/issues/69) Add an EV charging planner                                | P2       | #25, #21   |
| [#70](https://github.com/mchittineni/tariff-beacon/issues/70) Add a heat pump versus gas boiler running cost calculator | P2       | #25, #26   |
| [#71](https://github.com/mchittineni/tariff-beacon/issues/71) Add a solar and battery payback calculator                | P2       | #44, #23   |
| [#72](https://github.com/mchittineni/tariff-beacon/issues/72) Add an appliance running cost calculator                  | P3       | #21        |
| [#73](https://github.com/mchittineni/tariff-beacon/issues/73) Add a financial support finder                            | P1       | #27        |
| [#92](https://github.com/mchittineni/tariff-beacon/issues/92) Add a saved appliance planner                             | P2       | #21        |
| [#93](https://github.com/mchittineni/tariff-beacon/issues/93) Add a quote checker for heat pumps, solar and batteries   | P2       | #71, #70   |

### [v2.0 Connected energy](https://github.com/mchittineni/tariff-beacon/milestone/10)

Smart home integrations, consented tariff access and wider audiences.

**Done when:** Prices work with smart homes, and the next steps for consented data are decided.

| Issue                                                                                                                   | Priority | Depends on |
| ----------------------------------------------------------------------------------------------------------------------- | -------- | ---------- |
| [#74](https://github.com/mchittineni/tariff-beacon/issues/74) Build a Home Assistant integration                        | P2       | #50        |
| [#75](https://github.com/mchittineni/tariff-beacon/issues/75) Prepare for consented customer tariff access              | P2       | #32, #39   |
| [#76](https://github.com/mchittineni/tariff-beacon/issues/76) Add language support, starting with Welsh                 | P3       | #16        |
| [#77](https://github.com/mchittineni/tariff-beacon/issues/77) Support multiple homes and shareable household profiles   | P3       | #27, #39   |
| [#78](https://github.com/mchittineni/tariff-beacon/issues/78) Investigate small business tariffs                        | P3       | #32        |
| [#87](https://github.com/mchittineni/tariff-beacon/issues/87) Investigate near real-time usage from home energy devices | P3       | #39, #74   |

Priorities: **P1** is needed for the milestone, **P2** is important but not blocking, **P3** is nice to have. A milestone with no status column has not been started.

## Main risks

| Risk                                                    | Response                                                                                                                                                                           |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The February 2027 go-live moves, or suppliers join late | Ship with open APIs and labelled community rates ([#36](https://github.com/mchittineni/tariff-beacon/issues/36), [#37](https://github.com/mchittineni/tariff-beacon/issues/37))    |
| Gas stays optional in the new APIs                      | Keep the existing collectors and community rates for gas ([#35](https://github.com/mchittineni/tariff-beacon/issues/35))                                                           |
| A wrong rate leads to bad advice                        | Quality checks, visible sources and a correction form ([#14](https://github.com/mchittineni/tariff-beacon/issues/14), [#6](https://github.com/mchittineni/tariff-beacon/issues/6)) |
| Source terms limit reuse                                | Review terms before launch ([#7](https://github.com/mchittineni/tariff-beacon/issues/7))                                                                                           |
| API keys or usage data leak                             | Threat model before any key input ships ([#39](https://github.com/mchittineni/tariff-beacon/issues/39))                                                                            |

## Out of scope

- Carrying out the switch. We link to the supplier.
- Paid placement in results.
- Scraping sites whose terms or access controls disallow it.

## Suggest a change

[Open an issue](https://github.com/mchittineni/tariff-beacon/issues/new) describing the need. Items move between milestones as we learn more.
