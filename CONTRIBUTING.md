# Contributing

Thanks for helping to improve Tariff Beacon. You do not need to write code to help.

## Report a wrong or missing rate

Use the [wrong or missing rate form](https://github.com/mchittineni/tariff-beacon/issues/new?template=wrong_rate.yml). It needs a public link that shows the correct rate, so that anyone can check it.

Never post your address, full postcode, account number, meter number or API key. Remove them from screenshots.

## Suggest something or ask a question

- [Report a bug](https://github.com/mchittineni/tariff-beacon/issues/new?template=bug_report.yml)
- [Suggest a feature](https://github.com/mchittineni/tariff-beacon/issues/new?template=feature_request.yml), after checking the [roadmap](ROADMAP.md)
- [Ask a question](https://github.com/mchittineni/tariff-beacon/discussions)

## Contribute code

1. Pick an [open issue](https://github.com/mchittineni/tariff-beacon/issues) and comment that you are working on it. For a new idea, open an issue first.
2. Fork the repository and follow [Run it locally](README.md#run-it-locally).
3. Create a branch such as `feat/price-cap` or `fix/region-names`.
4. Make a focused change, with tests for new behaviour.
5. Run `npm run check` and `npm run build`.
6. Open a pull request.

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages and the pull request title, such as `fix(regions): correct a region name`.

All changes to `main` go through a pull request, and the `lint`, `types`, `test` and `build` checks must pass.

### Project rules

- **Rates need a source.** Every record keeps its source link and fetch time. Read the [schema rules](packages/schema/README.md) before you change tariff data.
- **Check the terms first.** Add a new source to [data sources](docs/data-sources.md) before its collector.
- **Rankings stay independent.** Follow the [ranking policy](docs/ranking-policy.md). If you work for an energy supplier or comparison service, say so when a change affects rates or ranking.
- **Protect personal data.** Never log or store postcodes, usage data or API keys.
- **Do not copy other sites.** Other tariff sites are for ideas only, unless their licence allows reuse.
- **Record big decisions.** A change to the architecture needs a [decision record](docs/adr/README.md).

## Licence

You agree that your code is shared under the [MIT licence](LICENSE), and your data contributions under the [data licence](DATA_LICENSE.md).

Everyone taking part must follow the [code of conduct](CODE_OF_CONDUCT.md).
