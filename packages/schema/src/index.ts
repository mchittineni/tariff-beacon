import { z } from "zod";

export const fuelSchema = z.enum(["electricity", "gas"]);
export type Fuel = z.infer<typeof fuelSchema>;
