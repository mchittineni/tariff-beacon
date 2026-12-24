import { describe, expect, test } from "vitest";
import { parseCapPages } from "../src/parse.ts";
import { capPeriodsSchema } from "../src/period-schema.ts";
import { capPeriods } from "../src/periods.ts";

// The start of each page as PDF.js reads it, with the stray spaces that the real file has.
const GAS = "R e gio n , i Nil k Wh m (9, 5 00 kWh )";
const ELECTRICITY =
  "R e gio n , i S i n gle - Ra t e Nil kWh m (2,500kWh) Mu lti - R e gist e r Nil kWh m (3,400kWh)";
const NAMES = {
  _G: "North Western England",
  _F: "North Eastern England",
  _M: "Yorkshire",
  _P: "Northern Scotland",
  _H: "Southern England",
  _N: "Southern Scotland",
  _D: "Merseyside and  Northern Wales",
  _C: "London",
  _J: "South Eastern England",
  _A: "Eastern England",
  _B: "East Midlands",
  _E: "West Midlands",
  _L: "South Western England",
  _K: "Southern Wales"
} as const;

const period = capPeriods[0];
if (!period) throw new Error("No cap is loaded");
const { typicalUseKwh, limits } = period;

const money = (value: number) =>
  `£${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function createPages(): string[] {
  const methods = [
    ["Other Payment Method", "direct-debit"],
    ["Standard Credit", "standard-credit"],
    ["Prepayment", "prepayment"]
  ] as const;
  const meters = [["gas"], ["electricity", "electricity-multi-rate"]] as const;
  return meters.flatMap((group) =>
    methods.map(([heading, method]) => {
      const rows = Object.entries(NAMES).map(([region, name]) => {
        const prices = group.map((meter) => {
          const { noUse, typicalUse } = limits[method][meter][region as keyof typeof NAMES];
          return `${money(noUse)} ${money(typicalUse)}`;
        });
        return `${name} ${prices.join(" ")}`;
      });
      return `${heading} ${group[0] === "gas" ? GAS : ELECTRICITY} ${rows.join(" ")}`;
    })
  );
}

const change = (page: number, from: string, to: string) =>
  createPages().map((text, index) => (index === page ? text.replace(from, to) : text));

test("reads every table", () => {
  expect(parseCapPages(["A cover page", ...createPages()])).toEqual({ typicalUseKwh, limits });
});

describe("refuses a changed layout", () => {
  test.each([
    ["a missing page", createPages().slice(1), "Expected 6 tables"],
    ["a renamed region", change(0, "Yorkshire", "Yorks"), "Expected 14 regions"],
    ["a repeated region", change(0, "Yorkshire", "London"), "Unexpected region"],
    ["a missing price", change(4, "£", ""), "Expected 14 regions"],
    ["payment methods in another order", createPages().toReversed(), "Expected a"],
    ["electricity before gas", createPages().slice(3).concat(createPages()), "Expected 6 tables"],
    ["different typical use", change(2, "9, 5 00", "9,000"), "Typical use differs"]
  ])("%s", (_name, pages, message) => {
    expect(() => parseCapPages(pages)).toThrow(message);
  });
});

test("periods cannot have a gap or overlap", () => {
  const [first, second] = capPeriods;
  expect(capPeriodsSchema.safeParse([first, second]).success).toBe(true);
  expect(capPeriodsSchema.safeParse([second, first]).success).toBe(false);
  expect(capPeriodsSchema.safeParse([first, { ...second, firstDay: "2027-01-02" }]).success).toBe(
    false
  );
});
