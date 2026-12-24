# Regions

The 14 electricity regions of Great Britain, and a lookup from postcode to region.

```ts
import { lookupRegion, regions } from "@tariff-beacon/regions";

const result = await lookupRegion("SW1A 1AA");
```

## Results

| `status`      | Meaning                                               | What to show                                   |
| ------------- | ----------------------------------------------------- | ---------------------------------------------- |
| `matched`     | A full postcode with one region                       | The region, with a way to change it            |
| `choose`      | Several regions, or only the first half of a postcode | The suggestions first, then every other region |
| `not-found`   | The API does not know the postcode                    | Every region                                   |
| `invalid`     | Not a full postcode or its first half                 | A request to check the postcode                |
| `outside-gb`  | Northern Ireland, Jersey, Guernsey or the Isle of Man | An explanation that these are not covered      |
| `unavailable` | The API failed or took more than 10 seconds           | Every region                                   |

## Accuracy

The lookup uses the public [Octopus Energy endpoint](https://api.octopus.energy/v1/industry/grid-supply-points/?postcode=SW1A1AA). On 24 December 2026 we compared it with the [official network boundaries](https://www.neso.energy/data-portal/gis-boundaries-gb-dno-license-areas) for 582 random postcodes:

| Input           | One region, correct | One region, wrong | Several regions | No match |
| --------------- | ------------------- | ----------------- | --------------- | -------- |
| Full postcode   | 579                 | 2                 | 0               | 1        |
| First half only | 509                 | 14                | 42              | 17       |

This is why the first half of a postcode never selects a region by itself, and why users must always be able to change the region.

## Privacy

A postcode is personal data. It goes to Octopus Energy to find the region, and is never logged or stored by this package. Tell users this where they enter it, and save only the region.

## Sources

Region names are based on the boundary data above. The example postcodes in `fixtures` are random public postcodes from [postcodes.io](https://postcodes.io), one for each region. The boundary map confirms the region of each one.

Boundary data: Supported by National Energy SO Open Data. Postcodes: contains Ordnance Survey data © Crown copyright and database right 2025, Royal Mail data © Royal Mail copyright and database right 2025, and National Statistics and NRS data © Crown copyright and database right 2025. See [data sources](../../docs/data-sources.md).
