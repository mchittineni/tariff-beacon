# Tariff Beacon

[![CI](https://github.com/mchittineni/tariff-beacon/actions/workflows/ci.yml/badge.svg)](https://github.com/mchittineni/tariff-beacon/actions/workflows/ci.yml)

Open-source tracker for UK energy tariffs: up-to-date rates across suppliers and switching recommendations based on your needs.

> **Status:** early development. The collectors and the website's basic layout are in place, but it does not publish or show any rates yet.

- [Roadmap](ROADMAP.md)
- [Architecture decisions](docs/adr/README.md)
- [Data sources and their terms](docs/data-sources.md)
- [Ranking and independence policy](docs/ranking-policy.md)
- [Open issues](https://github.com/mchittineni/tariff-beacon/issues)

## Run it locally

You need [Node.js](https://nodejs.org/) 26.3 or later. If you use nvm, run `nvm install` in the project folder to get it.

```sh
git clone https://github.com/mchittineni/tariff-beacon.git
cd tariff-beacon
npm install
npm run dev
```

Then open <http://localhost:4321/tariff-beacon>.

## Commands

| Command           | What it does                                          |
| ----------------- | ----------------------------------------------------- |
| `npm install`     | Installs everything                                   |
| `npm run dev`     | Runs the website locally                              |
| `npm test`        | Runs the unit tests                                   |
| `npm run check`   | Checks formatting, linting and types, then tests      |
| `npm run format`  | Fixes formatting                                      |
| `npm run build`   | Builds the website into `apps/web/dist`               |
| `npm run collect` | Collects rates from Octopus Energy, EDF and E.ON Next |

## Project layout

| Folder                | Contents                                                       |
| --------------------- | -------------------------------------------------------------- |
| `packages/schema`     | Tariff types and validation                                    |
| `packages/regions`    | Region names and postcode lookup                               |
| `packages/engine`     | Cost and ranking calculations, with no network or browser code |
| `packages/price-cap`  | Ofgem price cap by region                                      |
| `packages/rules`      | Joining, switching and price ceiling rules, with sources       |
| `packages/collectors` | One module per data source                                     |
| `apps/web`            | The website and its [design system](apps/web/README.md)        |
| `docs/adr`            | Architecture decisions                                         |

## Contribute

You can help without writing code by [reporting a wrong or missing rate](https://github.com/mchittineni/tariff-beacon/issues/new?template=wrong_rate.yml). See the [contributing guide](CONTRIBUTING.md) for other ways to help.

## Support the project

The project is free and open source. If it helps you, you can support it through [GitHub Sponsors](https://github.com/sponsors/mchittineni) or [Buy Me a Coffee](https://buymeacoffee.com/mchittineni). Support never affects [how tariffs are ranked](docs/ranking-policy.md).

## Licence

The code is under the [MIT licence](LICENSE). Data has [separate terms](DATA_LICENSE.md).

Tariff Beacon is independent. It is not accredited by Ofgem or connected to any energy supplier.
