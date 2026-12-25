# Website

An [Astro](https://astro.build/) site that is built into plain files. Run `npm run dev` from the repository root, then open <http://localhost:4321/tariff-beacon>.

The [design system page](http://localhost:4321/tariff-beacon/design-system/) shows every part with made-up prices. Add new shared parts to it.

## Parts

| Part                                                | Use it for                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| [`Layout`](src/layouts/Layout.astro)                | Every page: title, header, navigation, footer and theme                    |
| [`Price`](src/components/Price.tsx)                 | One price, with its unit and VAT                                           |
| [`RateSource`](src/components/RateSource.tsx)       | The label, source and last update of a rate, or of a table from one source |
| [`StatusLabel`](src/components/StatusLabel.tsx)     | Live, Estimate, Community or Out of date                                   |
| [`Notice`](src/components/Notice.astro)             | Something is missing, out of date or broken. Say why, and what to do next  |
| [`Loading`](src/components/Loading.astro)           | Content that is on its way                                                 |
| [`RegionFinder`](src/components/RegionFinder.astro) | Finding a region by postcode, or from the full list                        |
| [`SavedRegion`](src/components/SavedRegion.astro)   | A link to the region saved in this browser                                 |
| [`Overview`](src/overview/Overview.tsx)             | The prices on a region page                                                |

Parts that change while a page is open are [Preact](https://preactjs.com/) components, in `.tsx` files. In an Astro page, give `RateSource` and `Overview` `client:load`, or they stay as they were when the site was built.

## Rates

The build reads rates from `published/` in the repository root, or from the folder in `DATA_DIR`. Without one, region pages show only the price cap. To fill it, run `npm run collect -- --data "$PWD/published"`. This makes thousands of requests to suppliers, so keep the result and use it again.

- [`load.ts`](src/overview/load.ts) picks the rates for a region while the site is built.
- [`view.ts`](src/overview/view.ts) works out what applies now. It also runs in the browser, so "today" stays right in a page that was built or opened earlier.
- **The browser gets only types from the other packages.** Anything else would add the Zod library to every page.
- **A supplier's standard variable tariff is found by name**, from the list in `load.ts`. Update it if a supplier renames the tariff.

## Rules

- **Every rate needs a source.** Show `RateSource` with each rate. Pass it `lastSuccessAt` from `status.json`, not `fetchedAt`, which stays the same until the price changes.
- **Out of date is checked in the browser**, because a page can be read days after it was built. The limit is 36 hours.
- **Colour is never the only cue.** Labels also have a shape and text.
- **Use the tokens** in [`tokens.css`](src/styles/tokens.css) for colours and spacing. A test checks the contrast of text and controls in both themes. Add new colour pairs to it.
- **Design for 320px first.** Nothing should scroll sideways.
- **Build links with `pagePath`**, because the site is not at the root of its domain.
- **Never keep a postcode.** Do not put it in an address, storage or a log. Save only the region, and only when the visitor chooses it, so that a shared link does not change it.
- **No requests to other companies** for fonts, scripts or images.

The font is [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) from the Braille Institute, under the SIL Open Font License. It is served with the site.

## Installed app

The site can be installed on phones and computers, and works offline.

- **Pages come from the network first.** A saved page is used only when there is no connection, or after 5 seconds without an answer. This means that a saved page does not hide a new price for long.
- **What is saved:** the home page, the files that every page needs, and each page that a visitor opens. Requests to other companies, such as the postcode lookup, are never saved.
- **Updates:** the build gives [`sw.js`](src/service-worker.js) a new version when a shared file changes. The new version replaces the old one straight away and saves the visited pages again.
- **Development:** the service worker runs only in a build. Use `npm run build`, then `npm run preview --workspace @tariff-beacon/web`.
