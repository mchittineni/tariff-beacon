# Website

An [Astro](https://astro.build/) site that is built into plain files. Run `npm run dev` from the repository root, then open <http://localhost:4321/tariff-beacon>.

The [design system page](http://localhost:4321/tariff-beacon/design-system/) shows every part with made-up prices. Add new shared parts to it.

## Parts

| Part                                                | Use it for                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| [`Layout`](src/layouts/Layout.astro)                | Every page: title, header, navigation, footer and theme                    |
| [`Price`](src/components/Price.astro)               | One price, with its unit and VAT                                           |
| [`RateSource`](src/components/RateSource.astro)     | The label, source and last update of a rate, or of a table from one source |
| [`StatusLabel`](src/components/StatusLabel.astro)   | Live, Estimate, Community or Out of date                                   |
| [`Notice`](src/components/Notice.astro)             | Something is missing, out of date or broken. Say why, and what to do next  |
| [`Loading`](src/components/Loading.astro)           | Content that is on its way                                                 |
| [`RegionFinder`](src/components/RegionFinder.astro) | Finding a region by postcode, or from the full list                        |
| [`SavedRegion`](src/components/SavedRegion.astro)   | A link to the region saved in this browser                                 |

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
