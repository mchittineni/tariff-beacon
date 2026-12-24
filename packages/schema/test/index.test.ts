import { expect, test } from "vitest";
import { fuelSchema } from "../src/index.ts";

test("accepts known fuels and rejects anything else", () => {
  expect(fuelSchema.parse("gas")).toBe("gas");
  expect(fuelSchema.safeParse("oil").success).toBe(false);
});
