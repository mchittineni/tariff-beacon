# 0001: Architecture and tech stack

- **Status:** Accepted
- **Date:** 2026-12-24
- **Issue:** [#1](https://github.com/mchittineni/tariff-beacon/issues/1)

## Context

Tariff Beacon collects energy tariffs from many suppliers, shows current rates by region, and recommends a tariff from a household's needs. The architecture has to suit these facts:

- **Data changes at two speeds.** Most tariffs change every few weeks. Agile and Tracker prices change daily.
- **Some sources cannot be read from a browser.** The Octopus, EDF and E.ON Next APIs allow requests from any website. The Retail Energy Code supplier register does not send the header that permits this.
- **Personal data should stay on the user's device.** That includes usage data and supplier API keys.
- **The project is run by volunteers.** Running costs and upkeep should be close to zero.

### Measurements

Taken on 24 December 2026.

| What                                                                                       | Result                             |
| ------------------------------------------------------------------------------------------ | ---------------------------------- |
| Fetch 129 product records from the three open APIs, six at a time                          | 2 seconds, 2.9 MB                  |
| Those products as compact rows (2,815 combinations of tariff, region and payment method)   | 362 kB, or 32 kB compressed        |
| The same data for one region                                                               | About 3 kB compressed              |
| Half-hourly prices for one tariff, 14 regions, one year (estimated from 30 days in London) | About 1.5 MB, or 0.5 MB compressed |

The 129 products leave out many superseded E.ON Next and Sainsbury's versions. Coverage will grow when the Retail Energy Code APIs go live, but the data would still be small if it grew many times over.

## Decision

Build a **static website fed by scheduled data collection**, with no application server and no database.

```mermaid
flowchart LR
  A[Supplier APIs] --> C[Collectors on GitHub Actions]
  B[Ofgem price cap] --> C
  R[Retail Energy Code APIs] --> C
  C --> V{Valid?}
  V -- yes --> D[(data branch)]
  V -- no --> I[Tracking issue, last good data kept]
  D --> S[Static site and JSON]
  S --> U[Browser]
  A -. today's half-hourly prices .-> U
```

| Area                  | Choice                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| Language              | TypeScript in strict mode, for collectors, engine and website                                      |
| Runtime               | Node.js 26 LTS, with npm workspaces                                                                |
| Website               | Astro, with Preact for interactive parts                                                           |
| Charts                | uPlot, always with a table alternative                                                             |
| Schema and validation | Zod, which also generates the JSON Schema                                                          |
| Tests                 | Vitest for units, Playwright for user journeys                                                     |
| Data collection       | Scheduled GitHub Actions                                                                           |
| History storage       | JSON files on a separate `data` branch                                                             |
| Hosting               | GitHub Pages at first, with a required move before API keys are accepted (see [Hosting](#hosting)) |

### Code layout

```text
packages/
  schema/      Tariff types and validation
  regions/     Region names and postcode lookup
  engine/      Cost and ranking calculations, with no network or browser code
  collectors/  One module per data source
apps/
  web/         Astro website
```

The engine takes data in and returns results. The same code can then run in the browser, in tests and in backtests.

### Data flow

1. Collectors run on a schedule and convert each source to the shared schema.
2. Validation runs before anything is published. If a source fails, its last good data stays in place and is marked as stale.
3. Valid data is committed to the `data` branch. Rates are stored only when they change, and half-hourly prices are stored as one compact list per day.
4. The site is rebuilt with one data file per region, so visitors download only what they need.
5. For today's and tomorrow's half-hourly prices, the browser may ask the supplier directly and falls back to the published file.

### Hosting

GitHub Pages is enough for public tariff data. It is **not** suitable for the personal usage tools:

- Pages under `mchittineni.github.io` share browser storage with the owner's other GitHub Pages sites, so a flaw in one could expose data saved by another.
- We found no documented way to set security headers.
- GitHub says Pages [should not be used for sensitive transactions](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), such as sending passwords.

**Before any feature accepts an API key ([#40](https://github.com/mchittineni/tariff-beacon/issues/40)), the site must have its own domain and a host that supports security headers.** Cloudflare Pages is the leading option because it [supports custom headers](https://developers.cloudflare.com/pages/configuration/headers/). The site is plain files, so the move should not need a rewrite. [#39](https://github.com/mchittineni/tariff-beacon/issues/39) makes the final choice.

## Options considered

### Overall design

| Option                                             | For                                                    | Against                                                                         |
| -------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| **Static site with scheduled collection** (chosen) | No server cost, little to attack, easy to copy and run | No push alerts or accounts without adding a service                             |
| Server with a database                             | Flexible queries, accounts and alerts                  | Cost, upkeep, and personal data to protect. The data is too small to need it    |
| Browser only, no collection                        | Simplest to host                                       | Cannot read the supplier register, keep history or check data before showing it |

### Website framework

| Option                         | Reason                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Astro with Preact** (chosen) | Produces complete HTML for each region and supplier page and loads scripts only where needed. A minimal Preact bundle is 6 kB, against 69 kB for React |
| Next.js                        | Can export static files, but many of its features need a server we do not plan to run                                                                  |
| Vite single-page app           | Simple, but region and supplier pages would need extra work to be readable without JavaScript                                                          |
| SvelteKit                      | A good fit technically. Preact was preferred because its style is familiar to React developers, which should help contributors                         |

### Charts

Compressed size of a minimal line and bar chart bundle.

| Library            | Size   | Notes                                                                                                     |
| ------------------ | ------ | --------------------------------------------------------------------------------------------------------- |
| **uPlot** (chosen) | 23 kB  | Made for time series. Last published in March 2025, and draws to a canvas that screen readers cannot read |
| Chart.js           | 62 kB  | Actively maintained, also canvas-based. This is the fallback                                              |
| Observable Plot    | 108 kB | Draws SVG, but is much larger                                                                             |
| ECharts            | 194 kB | Most features and the largest                                                                             |

### History storage

| Option                       | Reason                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------ |
| **`data` branch** (chosen)   | Free, versioned and reviewable, and keeps data commits out of the code history |
| Files on `main`              | Fills the code history with automated commits                                  |
| Release files                | Good for yearly archives, awkward for daily updates                            |
| Object storage or a database | Adds an account, credentials and possible cost before the size justifies it    |

## Consequences

### Benefits

- Anyone can fork the project and run all of it for free.
- An outage at a supplier does not take the site down.
- There is no central store of personal data to leak.
- The published JSON files are the start of the public API ([#50](https://github.com/mchittineni/tariff-beacon/issues/50)).

### Costs and how we handle them

| Cost                                                                                                    | Response                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scheduled GitHub Actions can run late or be skipped, and stop after 60 days without repository activity | Avoid the start of the hour, retry, allow manual runs, and show the age of the data ([#13](https://github.com/mchittineni/tariff-beacon/issues/13)) |
| Email or push alerts need a service                                                                     | Start with calendar and RSS feeds ([#48](https://github.com/mchittineni/tariff-beacon/issues/48)) and write a new ADR if that is not enough         |
| The `data` branch grows over time                                                                       | Report its size on each run, and archive older years when it reaches 500 MB                                                                         |
| Canvas charts are not accessible alone                                                                  | Every chart needs a table or text summary ([#52](https://github.com/mchittineni/tariff-beacon/issues/52))                                           |
| uPlot is released rarely                                                                                | Keep it behind one chart component so it can be replaced                                                                                            |

## When to revisit

Write a new ADR if any of these happen:

- The `data` branch passes 500 MB, or the published site passes 750 MB. GitHub Pages allows 1 GB.
- A full refresh takes more than 15 minutes.
- Traffic approaches the GitHub Pages guideline of 100 GB a month.
- A planned feature needs accounts, server-side secrets or push messages.
- The Retail Energy Code APIs turn out to need registration or credentials.

## Sources

- [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [GitHub Actions schedule event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
- [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) and [custom headers](https://developers.cloudflare.com/pages/configuration/headers/)
- [Retail Energy Code tariff arrangements](https://retailenergycode.co.uk/tariff-interoperability-arrangements-published/)
