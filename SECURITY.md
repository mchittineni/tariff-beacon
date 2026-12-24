# Security policy

## Report a vulnerability

**Do not open a public issue.** Use [private vulnerability reporting](https://github.com/mchittineni/tariff-beacon/security/advisories/new) instead, and include:

- what the problem is and what it could affect
- how to reproduce it
- the page, file or workflow involved

We aim to reply within a few days. This is a volunteer project, so we cannot promise a fix by a set date.

Only the latest version on `main` is supported.

## What matters most here

- Exposing personal data such as postcodes, energy usage or supplier API keys
- Running untrusted content on the website, such as text from a supplier's API
- Changing rates or rankings without review
- Attacks on the build, dependencies or GitHub Actions workflows

Never include a real API key, account number or meter number in a report.

## Personal data

The website is static and has no accounts or database. Postcode lookup sends the postcode to Octopus Energy, as described in the [regions package](packages/regions/README.md#privacy). The site will not accept supplier API keys until the [hosting requirements](docs/adr/0001-architecture.md#hosting) are met.

## Wrong rates

A wrong rate is not a security problem. Use the [wrong or missing rate form](https://github.com/mchittineni/tariff-beacon/issues/new?template=wrong_rate.yml).
