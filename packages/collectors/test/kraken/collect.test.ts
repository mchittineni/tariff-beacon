import type { Tariff } from "@tariff-beacon/schema";
import { beforeEach, describe, expect, test } from "vitest";
import type {
  KrakenClient,
  KrakenProduct,
  KrakenRate,
  KrakenTariff
} from "../../src/kraken/index.ts";
import { collectKraken, type ProductDetails } from "../../src/kraken/collect.ts";
import { findReplaced } from "../../src/kraken/versions.ts";
import { octopusSource } from "../../src/octopus.ts";
import { addDays, startOfUkDay, toUkTime } from "../../src/uk-time.ts";

const now = new Date("2026-12-24T12:00:00Z");
const price = (value: number) => ({ excVat: value, incVat: value });

function rate(value: number, from: string | null, to: string | null, paymentMethod?: string) {
  return { price: price(value), from, to, paymentMethod: paymentMethod ?? null };
}

const variable: KrakenProduct = {
  code: "TEST",
  brand: "OCTOPUS_ENERGY",
  displayName: "Test tariff",
  fullName: "Test tariff",
  description: "",
  direction: "import",
  isVariable: true,
  isTracker: false,
  isPrepay: false,
  isBusiness: false,
  isRestricted: false,
  term: null,
  availableFrom: "2022-01-01T00:00:00Z",
  availableTo: null
};

const tariff: KrakenTariff = {
  productCode: "TEST",
  code: "E-1R-TEST-C",
  fuel: "electricity",
  region: "_C",
  paymentMethod: "direct_debit_monthly",
  standingCharge: price(40),
  exitFee: { type: "none" },
  currentRates: { standard: price(25) }
};

const openCharge = [rate(40, "2022-01-01T00:00:00Z", null)];
let requests: string[] = [];
beforeEach(() => {
  requests = [];
});

interface Setup {
  products?: ReadonlySet<string>;
  since?: string;
  details?: ProductDetails;
  product?: Partial<KrakenProduct>;
  tariffs?: readonly KrakenTariff[];
  charges?: readonly KrakenRate[];
  rates: readonly KrakenRate[] | Record<string, readonly KrakenRate[]>;
}

function collect({
  products,
  since,
  details = {},
  product,
  tariffs = [tariff],
  charges = openCharge,
  rates
}: Setup) {
  const select = (list: readonly KrakenRate[], from: Date, to?: Date) =>
    list.filter(
      (item) =>
        (item.to === null || Date.parse(item.to) > from.getTime()) &&
        (item.from === null || !to || Date.parse(item.from) < to.getTime())
    );
  const client: KrakenClient = {
    listProducts: () => Promise.resolve([{ ...variable, ...product }]),
    findProduct: () => Promise.reject(new Error("not used")),
    getProduct: (code) => Promise.resolve({ code, ratesAt: now.toISOString(), tariffs }),
    getProducts: () => Promise.reject(new Error("not used")),
    getStandingCharges: ({ region }, { from, to }) => {
      requests.push(`${region} charges`);
      return Promise.resolve(select(charges, from, to));
    },
    getUnitRates: ({ region }, type, { from, to }) => {
      requests.push(`${region} ${type}`);
      const list = Array.isArray(rates)
        ? (rates as readonly KrakenRate[])
        : ((rates as Record<string, readonly KrakenRate[]>)[type] ?? []);
      return Promise.resolve(select(list, from, to));
    }
  };
  return collectKraken(
    { ...octopusSource, getDetails: () => details },
    { products, since, now, client }
  );
}

async function records(setup: Setup): Promise<readonly Tariff[]> {
  const { tariffs, failures } = await collect(setup);
  if (failures[0]) throw failures[0].error;
  return tariffs;
}

const effective = (list: readonly Tariff[]) => list.map(({ provenance }) => provenance.effective);

/** Repeats a day's prices, given as [start, price], in UK time. */
function everyDay(first: string, last: string, day: readonly (readonly [string, number])[]) {
  const starts: { at: number; value: number }[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    for (const [time, value] of day) {
      const [hours = 0, minutes = 0] = time.split(":").map(Number);
      const guess = startOfUkDay(date) + (hours * 60 + minutes) * 60_000;
      // On the days the clocks change, later times are an hour away from the simple sum.
      const at = [0, 60, -60].map((shift) => guess + shift * 60_000);
      starts.push({ at: at.find((option) => toUkTime(option).time === time) ?? guess, value });
    }
  }
  const end = startOfUkDay(addDays(last, 1));
  return starts.map(({ at, value }, index) =>
    rate(value, new Date(at).toISOString(), new Date(starts[index + 1]?.at ?? end).toISOString())
  );
}

describe("steady prices", () => {
  const rates = [
    rate(26.5956, "2026-09-30T23:00:00Z", "2027-01-01T00:00:00Z", "DIRECT_DEBIT"),
    rate(28.0896, "2026-09-30T23:00:00Z", "2027-01-01T00:00:00Z", "NON_DIRECT_DEBIT"),
    rate(33.0783, "2027-01-01T00:00:00Z", null, "DIRECT_DEBIT"),
    rate(34.9243, "2027-01-01T00:00:00Z", null, "NON_DIRECT_DEBIT")
  ];

  test("gives a record for each payment method, now and after an announced change", async () => {
    const list = await records({ tariffs: [{ ...tariff, paymentMethod: "varying" }], rates });
    expect(
      list.map(({ paymentMethod, rates: { type }, provenance }) => [
        paymentMethod,
        type,
        provenance.effective.from,
        provenance.effective.to
      ])
    ).toEqual([
      ["direct-debit", "single", "2026-09-30T23:00:00.000Z", "2027-01-01T00:00:00.000Z"],
      ["direct-debit", "single", "2027-01-01T00:00:00.000Z", null],
      ["standard-credit", "single", "2026-09-30T23:00:00.000Z", "2027-01-01T00:00:00.000Z"],
      ["standard-credit", "single", "2027-01-01T00:00:00.000Z", null]
    ]);
    expect(list[1]?.rates).toEqual({ type: "single", rate: price(33.0783) });
  });

  test("leaves out payment methods that customers cannot choose", async () => {
    const list = await records({
      details: { isDirectDebitOnly: true, offerId: "OFFER" },
      tariffs: [{ ...tariff, paymentMethod: "varying" }],
      rates
    });
    expect(new Set(list.map(({ paymentMethod }) => paymentMethod))).toEqual(
      new Set(["direct-debit"])
    );
    expect(list[0]?.offerId).toBe("OFFER");
  });

  test("starts a new record when only the standing charge changes", async () => {
    const list = await records({
      charges: [
        rate(40, "2026-10-01T00:00:00Z", "2027-01-01T00:00:00Z"),
        rate(41, "2027-01-01T00:00:00Z", null)
      ],
      rates: [rate(25, "2026-12-01T00:00:00Z", null)]
    });
    expect(list.map(({ standingCharge }) => standingCharge.incVat)).toEqual([40, 41]);
    expect(effective(list)[0]?.from).toBe("2026-12-01T00:00:00.000Z");
  });

  test("ends a standing charge when the next one starts, if the listed end is later", async () => {
    const list = await records({
      charges: [
        rate(42.652, "2026-06-30T23:00:00Z", "2027-12-01T00:00:00Z"),
        rate(42.879, "2027-01-01T00:00:00Z", null)
      ],
      rates: [rate(25, "2026-07-01T00:00:00Z", null)]
    });
    expect(list.map(({ standingCharge }) => standingCharge.incVat)).toEqual([42.652, 42.879]);
    expect(effective(list)[0]?.to).toBe("2027-01-01T00:00:00.000Z");
  });

  test("refuses unit rates that overlap", async () => {
    const rates = [
      rate(25, "2026-10-01T00:00:00Z", "2027-12-01T00:00:00Z"),
      rate(26, "2027-01-01T00:00:00Z", null)
    ];
    await expect(records({ rates })).rejects.toThrow("overlap");
  });

  test("uses the product's start date when a price has none", async () => {
    const list = await records({ charges: [rate(40, null, null)], rates: [rate(25, null, null)] });
    expect(effective(list)).toEqual([{ from: variable.availableFrom, to: null }]);
  });

  test("reads day and night rates without inventing the hours", async () => {
    const list = await records({
      tariffs: [{ ...tariff, currentRates: { day: price(30), night: price(12) } }],
      rates: {
        day: [rate(30, "2026-10-01T00:00:00Z", null)],
        night: [rate(12, "2026-10-01T00:00:00Z", null)]
      }
    });
    expect(list[0]?.rates).toEqual({
      type: "day-night",
      day: price(30),
      night: price(12),
      nightWindows: null
    });
  });

  test("reads EV device rates", async () => {
    const types = ["day", "night", "ev-device-peak", "ev-device-off-peak"] as const;
    const list = await records({
      tariffs: [
        { ...tariff, currentRates: Object.fromEntries(types.map((type) => [type, price(1)])) }
      ],
      rates: Object.fromEntries(
        types.map((type, index) => [type, [rate(index + 1, "2026-10-01T00:00:00Z", null)]])
      )
    });
    expect(list[0]?.rates).toMatchObject({
      type: "ev-device",
      household: { day: price(1), night: price(2) },
      device: { peak: price(3), offPeak: price(4) }
    });
  });
});

describe("regions", () => {
  const north = { ...tariff, region: "_P" as const, currentRates: { standard: price(27) } };
  const rates = [rate(25, "2026-12-16T00:00:00Z", null)];

  test("a constant fixed tariff is read once, and other regions use their own prices", async () => {
    const list = await records({
      product: { isVariable: false },
      tariffs: [tariff, { ...north, standingCharge: price(55) }],
      rates
    });
    expect(requests).toEqual(["_C charges", "_C standard"]);
    expect(list[1]).toMatchObject({
      region: "_P",
      standingCharge: price(55),
      rates: { type: "single", rate: price(27) },
      provenance: { effective: { from: "2026-12-16T00:00:00.000Z", to: null } }
    });
  });

  test("a tariff the source corrects to variable is read in every region", async () => {
    const [record] = await records({
      details: { pricing: "variable" },
      product: { isVariable: false },
      tariffs: [tariff, north],
      rates
    });
    expect(requests).toContain("_P standard");
    expect(record).toMatchObject({ pricing: "variable", contract: null });
  });

  test("a variable tariff is read in every region", async () => {
    await records({ tariffs: [tariff, north], rates });
    expect(requests).toContain("_P standard");
  });
});

describe("time-of-use prices", () => {
  const cosy = [
    ["00:00", 28.796],
    ["04:00", 14.1216],
    ["07:00", 28.796],
    ["13:00", 14.1216],
    ["16:00", 43.194],
    ["19:00", 28.796],
    ["22:00", 14.1216]
  ] as const;
  const go = (cheap: number) =>
    [
      ["00:30", cheap],
      ["05:30", 34.5297]
    ] as const;

  test("finds the hours and names the prices from cheapest to dearest", async () => {
    const [record] = await records({ rates: everyDay("2026-11-01", "2026-12-25", cosy) });
    if (record?.rates.type !== "time-of-use") throw new Error("Wrong type");
    expect(
      record.rates.periods.map(({ name, rate: { incVat }, windows }) => [
        name,
        incVat,
        windows.map(({ from, to }) => `${from}-${to}`)
      ])
    ).toEqual([
      ["Off-peak", 14.1216, ["04:00-07:00", "13:00-16:00", "22:00-24:00"]],
      ["Day", 28.796, ["00:00-04:00", "07:00-13:00", "19:00-22:00"]],
      ["Peak", 43.194, ["16:00-19:00"]]
    ]);
  });

  test("joins a price that runs past midnight", async () => {
    const [record] = await records({ rates: everyDay("2026-11-01", "2026-12-25", go(9.4)) });
    if (record?.rates.type !== "time-of-use") throw new Error("Wrong type");
    expect(record.rates.periods[1]?.windows).toMatchObject([{ from: "05:30", to: "00:30" }]);
  });

  test("keeps the same UK hours when the clocks change", async () => {
    const list = await records({ rates: everyDay("2026-10-01", "2026-12-25", cosy) });
    expect(effective(list)).toEqual([{ from: "2026-09-30T23:00:00.000Z", to: null }]);
  });

  test("finds when the current prices began", async () => {
    const list = await records({
      rates: [
        ...everyDay("2026-10-01", "2026-12-14", cosy),
        ...everyDay(
          "2026-12-15",
          "2026-12-25",
          cosy.map(([time, value]) => [time, value + 1])
        )
      ]
    });
    expect(effective(list)).toEqual([{ from: "2026-12-15T00:00:00.000Z", to: null }]);
  });

  test("does not guess unit rates after an announced standing charge change", async () => {
    const list = await records({
      charges: [
        rate(42.2934, "2026-10-01T00:00:00Z", "2027-01-02T00:00:00Z"),
        rate(42.2359, "2027-01-02T00:00:00Z", null)
      ],
      rates: everyDay("2026-10-01", "2026-12-25", cosy)
    });
    expect(effective(list)).toEqual([
      { from: "2026-10-01T00:00:00.000Z", to: "2027-01-02T00:00:00.000Z" }
    ]);
  });

  /** Joins lists that do not meet at midnight, by ending each price when the next one starts. */
  const join = (...lists: KrakenRate[][]) =>
    lists.flat().map((item, index, all) => ({ ...item, to: all[index + 1]?.from ?? item.to }));
  const hours = (list: readonly Tariff[]) =>
    list.map(({ rates }) => rates.type === "time-of-use" && rates.periods[0]?.windows[0]?.from);

  test("uses new hours once they have been the same for a week", async () => {
    const change = (date: string) =>
      join(
        everyDay("2026-10-01", addDays(date, -1), go(9.4)),
        everyDay(date, "2026-12-25", [
          ["00:00", 9.4],
          ["05:30", 34.5297],
          ["23:30", 9.4]
        ])
      );
    const list = await records({ rates: change("2026-12-19") });
    expect(hours(list)).toEqual(["23:30"]);
    expect(effective(list)).toEqual([{ from: "2026-12-19T00:00:00.000Z", to: null }]);
    await expect(records({ rates: change("2026-12-20") })).rejects.toThrow(
      "not the same every day"
    );
  });

  test("keeps the old hours in the past, and leaves out a day that fits neither", async () => {
    const rates = join(
      everyDay("2026-10-01", "2026-11-01", go(9.4)),
      // The first cheap night starts in the evening, so this day has hours of its own.
      everyDay("2026-11-02", "2026-11-02", [
        ["05:30", 34.5297],
        ["23:30", 9.4]
      ]),
      everyDay("2026-11-03", "2026-12-25", [
        ["00:00", 9.4],
        ["05:30", 34.5297],
        ["23:30", 9.4]
      ])
    );
    const list = await records({ since: "2026-10-05", rates });
    expect(hours(list)).toEqual(["00:30", "23:30"]);
    expect(effective(list)).toEqual([
      { from: "2026-10-04T23:00:00.000Z", to: "2026-11-02T00:00:00.000Z" },
      { from: "2026-11-03T00:00:00.000Z", to: null }
    ]);
  });

  test("accepts a new tariff with less than a week of prices", async () => {
    const list = await records({ rates: everyDay("2026-12-22", "2026-12-25", go(9.4)) });
    expect(hours(list)).toEqual(["00:30"]);
  });

  test("refuses hours that differ between days", async () => {
    const rates = [
      ...everyDay("2026-12-01", "2026-12-18", cosy),
      ...everyDay("2026-12-19", "2026-12-20", go(9.4)),
      ...everyDay("2026-12-21", "2026-12-25", cosy)
    ];
    await expect(records({ rates: join(rates) })).rejects.toThrow("not the same every day");
  });
});

describe("prices that follow the market", () => {
  const halfHours = Array.from({ length: 48 }, (_, index) => {
    const time = `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`;
    return [time, index - 5] as const;
  });

  test("gives one half-hourly record a day, including a day without its last hour", async () => {
    const list = await records({
      rates: everyDay("2026-12-17", "2026-12-25", halfHours).slice(0, -2)
    });
    expect(effective(list)).toEqual([
      { from: "2026-12-24T00:00:00.000Z", to: "2026-12-25T00:00:00.000Z" },
      { from: "2026-12-25T00:00:00.000Z", to: "2026-12-25T23:00:00.000Z" }
    ]);
    expect(
      list.map(({ rates }) => (rates.type === "half-hourly" ? rates.rates.length : 0))
    ).toEqual([48, 46]);
    expect(list[0]?.rates).toMatchObject({
      rates: [price(-5), price(-4)].concat(Array(46).fill(expect.anything()))
    });
  });

  test("gives one record a day for a tracker", async () => {
    const days = Array.from({ length: 9 }, (_, index) => {
      const date = addDays("2026-12-17", index);
      return everyDay(date, date, [["00:00", 20 + index]]);
    }).flat();
    const list = await records({ product: { isTracker: true }, rates: days });
    expect(list.map(({ rates }) => rates)).toEqual([
      { type: "daily", startsOn: "2026-12-24", rates: [price(27)] },
      { type: "daily", startsOn: "2026-12-25", rates: [price(28)] }
    ]);
  });

  test("fails if today's prices are missing", async () => {
    const rates = everyDay("2026-12-17", "2026-12-23", halfHours);
    await expect(records({ rates })).rejects.toThrow("No current price");
  });

  test("fails if a half hour is missing", async () => {
    const rates = everyDay("2026-12-17", "2026-12-25", halfHours).toSpliced(350, 1);
    await expect(records({ rates })).rejects.toThrow("gap");
  });
});

describe("old versions of one tariff", () => {
  test("come from past lists and known codes, and one bad product is only a failure", async () => {
    const lists: (string | undefined)[] = [];
    const details: unknown[] = [];
    const create = (code: string, displayName: string, availableTo: string | null) => ({
      ...variable,
      code,
      displayName,
      availableTo
    });
    const ended = "2026-12-05T00:00:00Z";
    const client = {
      listProducts: (at?: Date) => {
        lists.push(at?.toISOString());
        const current = [create("NOW", "Test v4", null), create("BAD", "Test v3", null)];
        const old = [create("OLD", "Test v2", ended), create("OTHER", "Other v2", ended)];
        return Promise.resolve(at && at < new Date(ended) ? old : current);
      },
      findProduct: (code: string) =>
        Promise.resolve(create(code, "Test", code === "HIDDEN" ? ended : "2026-01-01T00:00:00Z")),
      getProduct: (code: string, at?: Date) => {
        details.push([code, at?.toISOString()]);
        const own = { ...tariff, productCode: code };
        return Promise.resolve({ code, ratesAt: now.toISOString(), tariffs: [own] });
      },
      getProducts: () => Promise.reject(new Error("not used")),
      getStandingCharges: () => Promise.resolve(openCharge),
      // The old versions have no price any more.
      getUnitRates: ({ productCode }: KrakenTariff) =>
        Promise.resolve([rate(25, "2026-01-01T00:00:00Z", productCode === "NOW" ? null : ended)])
    } satisfies KrakenClient;

    const { tariffs, failures } = await collectKraken(
      {
        ...octopusSource,
        unlistedProducts: ["HIDDEN", "TOO-OLD"],
        getDetails: ({ code }) => {
          if (code === "BAD") throw new Error("Needs a rule");
          return {};
        }
      },
      { since: "2026-12-01", family: "test", now, client }
    );
    expect(new Set(tariffs.map(({ sourceId }) => sourceId))).toEqual(
      new Set(["NOW", "OLD", "HIDDEN"])
    );
    expect(failures.map(({ code }) => code)).toEqual(["BAD"]);
    expect(lists).toEqual([
      undefined,
      ...Array.from({ length: 24 }, (_, index) => `${addDays("2026-12-01", index)}T00:00:00.000Z`)
    ]);
    expect(details).toContainEqual(["NOW", undefined]);
    expect(details).toContainEqual(["OLD", "2026-12-04T23:59:00.000Z"]);
  });
});

test("versions replaced before the start are not read, even if they are still listed", async () => {
  const read: string[] = [];
  const create = (version: number, availableFrom: string) => ({
    ...variable,
    code: `TEST_V${version}`,
    displayName: `Test v${version}`,
    availableFrom
  });
  const products = [
    create(1, "2026-01-01T00:00:00Z"),
    create(2, "2026-06-01T00:00:00Z"),
    create(3, "2026-12-10T00:00:00Z")
  ];
  const client: KrakenClient = {
    listProducts: () => Promise.resolve(products),
    findProduct: () => Promise.reject(new Error("not used")),
    getProducts: () => Promise.reject(new Error("not used")),
    getProduct: (code) => {
      read.push(code);
      return Promise.resolve({ code, ratesAt: now.toISOString(), tariffs: [tariff] });
    },
    getStandingCharges: () => Promise.resolve(openCharge),
    getUnitRates: () => Promise.resolve([rate(25, "2026-01-01T00:00:00Z", null)])
  };
  const source = { ...octopusSource, unlistedProducts: [], findReplaced };
  const request = { since: "2026-12-01", family: "test", now, client };
  const { replaced } = await collectKraken(source, request);
  expect(read).toEqual(["TEST_V2", "TEST_V3"]);
  expect(replaced).toEqual(new Set(["TEST_V2"]));
});

describe("past prices", () => {
  const since = "2026-12-01";
  const starts = (list: readonly Tariff[]) => effective(list).map(({ from }) => from.slice(0, 10));

  test("include every price since the given date", async () => {
    const rates = [
      rate(24, "2026-07-01T00:00:00Z", "2026-10-01T00:00:00Z"),
      rate(25, "2026-10-01T00:00:00Z", "2026-12-10T00:00:00Z"),
      rate(26, "2026-12-10T00:00:00Z", null)
    ];
    expect(starts(await records({ since, rates }))).toEqual(["2026-10-01", "2026-12-10"]);
    expect(starts(await records({ rates }))).toEqual(["2026-12-10"]);
  });

  test("include each day of a tracker, from its first whole day", async () => {
    const product = { isTracker: true };
    const days = everyDay("2026-11-20", "2026-12-24", [["00:00", 20]]);
    const all = await records({ since, product, rates: days });
    expect(all).toHaveLength(24);
    expect(starts(all)[0]).toBe("2026-12-01");

    const newer = [
      rate(20, "2026-12-20T09:00:00Z", "2026-12-21T00:00:00Z"),
      ...everyDay("2026-12-21", "2026-12-24", [["00:00", 20]])
    ];
    expect(starts(await records({ since, product, rates: newer }))[0]).toBe("2026-12-21");
  });

  test("include each half-hourly day across a clock change", async () => {
    const halfHours = Array.from({ length: 48 }, (_, index): readonly [string, number] => [
      `${String(Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
      index
    ]);
    // On 25 October, 01:00 and 01:30 come twice.
    const change = Array.from({ length: 50 }, (_, index) => {
      const start = Date.parse("2026-10-24T23:00:00Z") + index * 30 * 60_000;
      return rate(index, new Date(start).toISOString(), new Date(start + 1_800_000).toISOString());
    });
    const rates = [
      ...everyDay("2026-10-10", "2026-10-24", halfHours),
      ...change,
      ...everyDay("2026-10-26", "2026-12-24", halfHours)
    ];
    const list = await records({ since: "2026-10-24", rates });
    expect(starts(list).slice(0, 3)).toEqual(["2026-10-23", "2026-10-24", "2026-10-26"]);
    expect(
      list.slice(0, 3).map(({ rates }) => rates.type === "half-hourly" && rates.rates.length)
    ).toEqual([48, 50, 48]);
  });
});

describe("products", () => {
  const rates = [rate(25, "2026-10-01T00:00:00Z", null)];

  test("keeps the supplier and brand apart", async () => {
    const [record] = await records({ product: { brand: "COOP_ENERGY" }, rates });
    expect(record?.supplier.id).toBe("octopus-energy");
    expect(record?.brand).toEqual({ id: "co-op-energy", name: "Co-op Energy" });
  });

  test("can collect only some products", async () => {
    const other = await collect({ products: new Set(["OTHER"]), rates });
    expect(other).toEqual({ tariffs: [], excluded: [], failures: [] });
    expect(requests).toEqual([]);
    expect((await collect({ products: new Set(["TEST"]), rates })).tariffs).toHaveLength(1);
  });

  test("lists what was left out and why", async () => {
    const result = await collect({ product: { code: "ZERO-IMPORT-60M-25-01-01" }, rates });
    expect(result.tariffs).toEqual([]);
    expect(result.excluded).toMatchObject([{ code: "ZERO-IMPORT-60M-25-01-01" }]);
    expect(requests).toEqual([]);
  });

  test.each([
    ["an unknown brand", { product: { brand: "NEW_BRAND" }, rates }, "Unknown brand"],
    [
      "an unknown payment method",
      { tariffs: [{ ...tariff, paymentMethod: "cash" }], rates },
      "Unknown payment method"
    ],
    ["no price for today", { rates: [rate(25, "2027-01-01T00:00:00Z", null)] }, "No current price"]
  ] satisfies [string, Setup, string][])("reports %s", async (_name, setup, message) => {
    const { tariffs, failures } = await collect(setup);
    expect(tariffs).toEqual([]);
    expect(failures[0]?.code).toBe("TEST");
    expect(failures[0]?.error.message).toContain(message);
  });
});
