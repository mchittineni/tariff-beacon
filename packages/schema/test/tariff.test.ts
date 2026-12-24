import { readdirSync, readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";
import { createTariffJsonSchema } from "../src/json-schema.ts";
import { ratesSchema, tariffSchema, type Tariff } from "../src/index.ts";

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const fixtures = readdirSync(new URL("../fixtures", import.meta.url)).map(
  (file) => [file, readJson(`../fixtures/${file}`)] as const
);
const publishedSchema = readJson("../tariff.schema.json") as object;
const matchesJsonSchema = new Ajv2020({ validateFormats: false }).compile(publishedSchema);

const single = tariffSchema.parse(readJson("../fixtures/single.json"));
const accepts = (changes: object) => tariffSchema.safeParse({ ...single, ...changes }).success;
const withProvenance = (changes: object) => ({
  ...single,
  provenance: { ...single.provenance, ...changes }
});

describe("fixtures", () => {
  test.each(fixtures)("%s is valid and unchanged by parsing", (_file, fixture) => {
    expect(tariffSchema.parse(fixture)).toEqual(fixture);
    expect(matchesJsonSchema(fixture), JSON.stringify(matchesJsonSchema.errors)).toBe(true);
  });

  test("there is one for every rate shape", () => {
    const shapes = new Set(fixtures.map(([, fixture]) => (fixture as Tariff).rates.type));
    expect(shapes).toEqual(new Set(ratesSchema.options.map((option) => option.shape.type.value)));
  });
});

test("the published JSON Schema is up to date", () => {
  expect(publishedSchema, "run npm run schema").toEqual(
    JSON.parse(JSON.stringify(createTariffJsonSchema()))
  );
});

describe("provenance", () => {
  test.each(["url", "fetchedAt", "effective", "status"])(
    "a record without %s is rejected",
    (key) => {
      const record = withProvenance({ [key]: undefined });
      expect(tariffSchema.safeParse(record).success).toBe(false);
      expect(matchesJsonSchema(JSON.parse(JSON.stringify(record)))).toBe(false);
    }
  );

  test("a record without provenance is rejected", () => {
    expect(accepts({ provenance: undefined })).toBe(false);
  });

  test.each([
    { url: "" },
    { url: "http://example.com" },
    { fetchedAt: "2026-12-24" },
    { fetchedAt: "2026-12-24T10:00:00" },
    { status: "guess" },
    { effective: { from: "2026-12-24T00:00:00Z", to: "2026-12-24T00:00:00Z" } }
  ])("rejects %j", (changes) => {
    expect(tariffSchema.safeParse(withProvenance(changes)).success).toBe(false);
  });
});

describe("prices", () => {
  const rate = (excVat: unknown, incVat: unknown) => ({
    rates: { type: "single", rate: { excVat, incVat } }
  });

  test("either VAT figure can be missing, but not both", () => {
    expect(accepts(rate(20, null))).toBe(true);
    expect(accepts(rate(null, 21))).toBe(true);
    expect(accepts(rate(null, null))).toBe(false);
  });

  test("swapped VAT figures are rejected", () => {
    expect(accepts(rate(21, 20))).toBe(false);
    expect(accepts(rate(-20, -21))).toBe(true);
    expect(accepts(rate(-21, -20))).toBe(false);
  });

  test("unit rates can be negative but standing charges cannot", () => {
    expect(accepts(rate(-2, -2))).toBe(true);
    expect(accepts({ standingCharge: { excVat: -2, incVat: -2 } })).toBe(false);
  });

  test("text is not accepted as a number", () => {
    expect(accepts(rate("20", "21"))).toBe(false);
  });
});

describe("time-of-use periods", () => {
  const all = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const weekdays = all.slice(0, 5);
  const weekend = all.slice(5);
  const rate = { excVat: 20, incVat: 21 };
  const check = (...periods: object[][]) =>
    ratesSchema.safeParse({
      type: "time-of-use",
      periods: periods.map((windows, index) => ({ name: `Period ${index}`, rate, windows }))
    }).success;

  test("accepts windows that run past midnight", () => {
    expect(
      check(
        [{ days: all, from: "23:30", to: "05:30" }],
        [{ days: all, from: "05:30", to: "23:30" }]
      )
    ).toBe(true);
  });

  test("accepts different hours at the weekend", () => {
    expect(
      check(
        [{ days: weekdays, from: "07:00", to: "24:00" }],
        [
          { days: weekdays, from: "00:00", to: "07:00" },
          { days: weekend, from: "00:00", to: "24:00" }
        ]
      )
    ).toBe(true);
  });

  test("rejects gaps, overlaps and missing days", () => {
    const night = { days: all, from: "00:00", to: "07:00" };
    expect(check([night], [{ days: all, from: "07:30", to: "24:00" }])).toBe(false);
    expect(check([night], [{ days: all, from: "06:30", to: "24:00" }])).toBe(false);
    expect(check([night], [{ days: weekdays, from: "07:00", to: "24:00" }])).toBe(false);
  });

  test("rejects empty windows and impossible times", () => {
    const rest = { days: all, from: "07:00", to: "24:00" };
    expect(check([{ days: all, from: "07:00", to: "07:00" }], [rest])).toBe(false);
    expect(check([{ days: all, from: "24:00", to: "07:00" }], [rest])).toBe(false);
    expect(check([{ days: all, from: "00:00", to: "7:00" }], [rest])).toBe(false);
  });
});

test("half-hourly prices start on a half hour", () => {
  const rates = [{ excVat: 20, incVat: 21 }];
  const check = (startsAt: string) =>
    ratesSchema.safeParse({ type: "half-hourly", startsAt, rates }).success;
  expect(check("2026-12-24T00:30:00Z")).toBe(true);
  expect(check("2026-06-24T00:30:00+01:00")).toBe(true);
  expect(check("2026-12-24T00:15:00Z")).toBe(false);
});

test("missing terms must be stated as null", () => {
  for (const key of ["pricing", "contract", "exitFee", "eligibility", "availability"]) {
    expect(accepts({ [key]: null }), key).toBe(true);
    expect(accepts({ [key]: undefined }), key).toBe(false);
  }
});

test("records state their schema version and use stable supplier ids", () => {
  expect(accepts({ schemaVersion: undefined })).toBe(false);
  expect(accepts({ schemaVersion: 2 })).toBe(false);
  expect(accepts({ supplier: { id: "Octopus Energy", name: "Octopus Energy" } })).toBe(false);
});

test("rejects combinations and fields that do not exist", () => {
  const night = { type: "day-night", day: single.standingCharge, night: single.standingCharge };
  expect(accepts({ fuel: "gas", direction: "export" })).toBe(false);
  expect(accepts({ fuel: "gas", rates: { ...night, nightWindows: null } })).toBe(false);
  expect(accepts({ region: "_I" })).toBe(false);
  expect(accepts({ exitFees: 50 })).toBe(false);
});
