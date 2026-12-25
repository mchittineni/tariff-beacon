import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createKrakenClient, type KrakenTariff } from "../../src/kraken/index.ts";

type Json = Record<string, unknown>;

function fixture(name: string): Json {
  const url = new URL(`../../fixtures/kraken/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Json;
}

const HOST = "api.example.com";
const responses = new Map<string, () => Response>();
const requests: URL[] = [];

/** Any request without a recorded response fails, so no test can reach the network. */
beforeEach(() => {
  vi.stubGlobal("fetch", (input: URL) => {
    requests.push(input);
    const page = input.searchParams.get("page");
    const respond = responses.get(`${input.pathname}#${page}`) ?? responses.get(input.pathname);
    if (!respond) return Promise.reject(new Error(`No recorded response for ${input.href}`));
    return Promise.resolve(respond());
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  responses.clear();
  requests.length = 0;
});

const reply = (path: string, body: unknown) =>
  responses.set(`/v1/products/${path}`, () => Response.json(body));
const client = createKrakenClient(HOST, { attempts: 1, intervalMs: 0 });
const day = { from: new Date("2026-12-24T00:00:00Z"), to: new Date("2026-12-25T00:00:00Z") };

async function readProduct(name: string) {
  const body = fixture(name);
  reply(`${String(body.code)}/`, body);
  return client.getProduct(String(body.code));
}

function find(tariffs: readonly KrakenTariff[], code: string): KrakenTariff {
  const tariff = tariffs.find((candidate) => candidate.code === code);
  if (!tariff) throw new Error(`No tariff ${code}`);
  return tariff;
}

describe("past products", () => {
  test("are asked for by date, and one can be found by its code", async () => {
    reply("#1", { ...fixture("products-page-1"), next: null, count: 2 });
    await client.listProducts(new Date("2026-07-01T00:00:00Z")).catch(() => undefined);
    expect(requests[0]?.searchParams.get("available_at")).toBe("2026-07-01T00:00:00.000Z");

    // The detail response has the same facts as the list, apart from the direction.
    const [listed] = fixture("products-page-2").results as Json[];
    const detail = { ...listed, direction: undefined };
    reply("OLD/", { ...detail, code: "OLD", tariffs_active_at: "2026-07-01T00:00:00Z" });
    expect(await client.findProduct("OLD")).toMatchObject({ code: "OLD", direction: "import" });

    await client.getProduct("OLD", new Date("2026-07-01T00:00:00Z")).catch(() => undefined);
    expect(requests.at(-1)?.searchParams.get("tariffs_active_at")).toBe("2026-07-01T00:00:00.000Z");
  });
});

describe("listing products", () => {
  test("reads every page from the configured host", async () => {
    reply("#1", fixture("products-page-1"));
    reply("#2", fixture("products-page-2"));
    const products = await client.listProducts();

    expect(products.map(({ code, brand, direction }) => [code, brand, direction])).toEqual([
      ["AGILE-OUTGOING-19-05-13", "OCTOPUS_ENERGY", "export"],
      ["COOP-VAR-23-04-01", "COOP_ENERGY", "import"],
      ["VAR-22-11-01", "OCTOPUS_ENERGY", "import"]
    ]);
    expect(requests.map((url) => url.host)).toEqual([HOST, HOST]);
  });

  test("fails if a page is missing", async () => {
    reply("#1", fixture("products-page-1"));
    await expect(client.listProducts()).rejects.toThrow("page=2");
  });

  test("fails if fewer products arrive than the API counted", async () => {
    reply("#1", { ...fixture("products-page-1"), next: null });
    await expect(client.listProducts()).rejects.toThrow("Expected 3 results but read 2");
  });

  test("stops if the pages never end", async () => {
    reply("", fixture("products-page-1"));
    await expect(client.listProducts()).rejects.toThrow("More than 100 pages");
  });
});

describe("reading a product", () => {
  test("reads single-rate, day and night, and gas tariffs", async () => {
    const { tariffs } = await readProduct("product-fixed");
    expect(tariffs).toHaveLength(6);

    const single = find(tariffs, "E-1R-EDF_SIMPLY_FIXED_JAN2028_V2-C");
    expect(single).toMatchObject({ fuel: "electricity", region: "_C", paymentMethod: "varying" });
    expect(single.currentRates).toEqual({ standard: { excVat: 34.517, incVat: 34.517 } });

    const dual = find(tariffs, "E-2R-EDF_SIMPLY_FIXED_JAN2028_V2-C");
    expect(dual.currentRates).toEqual({
      day: { excVat: 38.66, incVat: 38.66 },
      night: { excVat: 17.832, incVat: 17.832 }
    });

    const gas = find(tariffs, "G-1R-EDF_SIMPLY_FIXED_JAN2028_V2-C");
    expect(gas.fuel).toBe("gas");
    expect(gas.standingCharge).toEqual({ excVat: 28.747, incVat: 30.18435 });
  });

  test("reads exit fees in pence", async () => {
    const fixed = await readProduct("product-fixed");
    const gas = find(fixed.tariffs, "G-1R-EDF_SIMPLY_FIXED_JAN2028_V2-C");
    expect(gas.exitFee).toEqual({ type: "fixed", amount: { excVat: 4761, incVat: 5000 } });

    const variable = await readProduct("product-variable");
    expect(variable.tariffs[0]?.exitFee).toEqual({ type: "none" });
  });

  test("reads separate EV device rates", async () => {
    const { tariffs } = await readProduct("product-ev-device");
    expect(tariffs[0]?.currentRates).toEqual({
      day: expect.anything(),
      night: expect.anything(),
      "ev-device-peak": expect.anything(),
      "ev-device-off-peak": expect.anything()
    });
  });

  test("keeps a missing rate as null", async () => {
    const body = structuredClone(fixture("product-gas"));
    const tariff = firstTariff(body, "single_register_gas_tariffs");
    tariff.standard_unit_rate_exc_vat = null;
    tariff.standard_unit_rate_inc_vat = null;
    reply("X/", body);
    expect((await client.getProduct("X")).tariffs[0]?.currentRates).toEqual({ standard: null });
  });
});

function firstTariff(body: Json, block: string): Json {
  const regions = body[block] as Record<string, Record<string, Json>>;
  const tariff = Object.values(Object.values(regions)[0] ?? {})[0];
  if (!tariff) throw new Error(`No tariff in ${block}`);
  return tariff;
}

describe("data that would give a wrong price is refused", () => {
  const block = "single_register_gas_tariffs";
  test.each<[string, (body: Json) => void]>([
    ["an unknown tariff block", (body) => (body.three_rate_electricity_tariffs = body[block])],
    ["a renamed rate", (body) => delete firstTariff(body, block).standard_unit_rate_inc_vat],
    [
      "text instead of a price",
      (body) => (firstTariff(body, block).standing_charge_inc_vat = "30")
    ],
    [
      "a missing standing charge",
      (body) => delete firstTariff(body, block).standing_charge_inc_vat
    ],
    ["a discount", (body) => (firstTariff(body, block).online_discount_inc_vat = 100)],
    ["an unknown region", (body) => (body[block] = { _I: Object.values(body[block] as Json)[0] })],
    ["no tariffs", (body) => (body[block] = {})]
  ])("%s", async (_name, change) => {
    const body = structuredClone(fixture("product-gas"));
    change(body);
    reply("X/", body);
    await expect(client.getProduct("X")).rejects.toThrow("Unexpected response");
  });

  test("an exit fee of an unknown type is described, not guessed", async () => {
    const body = structuredClone(fixture("product-gas"));
    firstTariff(body, block).exit_fees_type = "PER_MONTH";
    reply("X/", body);
    const { tariffs } = await client.getProduct("X");
    expect(tariffs[0]?.exitFee).toEqual({ type: "other", description: "PER_MONTH" });
  });
});

test("reading many products reports each failure", async () => {
  reply("GOOD/", fixture("product-gas"));
  reply("BAD/", {});
  const { details, failures } = await client.getProducts(["BAD", "GOOD", "MISSING"]);
  expect(details).toHaveLength(1);
  expect(failures.map(({ code }) => code)).toEqual(["BAD", "MISSING"]);
  expect(failures[0]?.error.message).toContain("Unexpected response");
});

describe("reading rates", () => {
  const tariff = (productCode: string, code: string, fuel: KrakenTariff["fuel"] = "electricity") =>
    ({ productCode, code, fuel }) as KrakenTariff;

  test("returns time-of-use rates, oldest first", async () => {
    const cosy = tariff("COSY-22-12-08", "E-1R-COSY-22-12-08-C");
    reply(
      `${cosy.productCode}/electricity-tariffs/${cosy.code}/standard-unit-rates/`,
      fixture("rates-time-of-use")
    );
    const rates = await client.getUnitRates(cosy, "standard", day);

    expect(new Set(rates.map(({ price }) => price.incVat))).toEqual(
      new Set([14.1216, 28.796, 43.194])
    );
    for (const [index, rate] of rates.entries()) {
      if (index > 0) expect(rate.from).toBe(rates[index - 1]?.to);
    }
    expect(Object.fromEntries(requests[0]?.searchParams ?? [])).toEqual({
      period_from: "2026-12-24T00:00:00.000Z",
      period_to: "2026-12-25T00:00:00.000Z",
      page_size: "1500",
      page: "1"
    });
  });

  test("keeps prices for each payment method apart", async () => {
    const variable = tariff("VAR-22-11-01", "E-1R-VAR-22-11-01-C");
    reply(
      `${variable.productCode}/electricity-tariffs/${variable.code}/standard-unit-rates/`,
      fixture("rates-by-payment-method")
    );
    const rates = await client.getUnitRates(variable, "standard", { from: day.from });
    expect(rates.map(({ paymentMethod, price }) => [paymentMethod, price.incVat])).toEqual([
      ["DIRECT_DEBIT", 26.5956],
      ["NON_DIRECT_DEBIT", 28.0896],
      ["DIRECT_DEBIT", 33.0783],
      ["NON_DIRECT_DEBIT", 34.9243]
    ]);
  });

  test("accepts a fixed rate with no start date", async () => {
    const gas = tariff("NEXT_DRIVE_FIXED_GAS_V38", "G-1R-NEXT_DRIVE_FIXED_GAS_V38-C", "gas");
    const path = `${gas.productCode}/gas-tariffs/${gas.code}`;
    reply(`${path}/standard-unit-rates/`, fixture("rates-no-start-date"));
    reply(`${path}/standing-charges/`, fixture("rates-no-start-date"));
    expect(await client.getUnitRates(gas, "standard", day)).toMatchObject([{ from: null }]);
    expect(await client.getStandingCharges(gas, day)).toMatchObject([{ from: null, to: null }]);
  });
});
