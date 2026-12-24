const FULL = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
const DISTRICT = /^[A-Z]{1,2}\d[A-Z\d]?$/;
const OUTSIDE_GB = /^(BT|GY|IM|JE)\d/;

export type ParsedPostcode =
  | { readonly type: "full" | "district"; readonly value: string }
  | { readonly type: "outside-gb" | "invalid" };

/** Accepts a full postcode such as "SW1A 1AA", or its first half, called the district. */
export function parsePostcode(input: string): ParsedPostcode {
  const text = input.trim().toUpperCase();
  const value = text.replace(/\s+/g, "");
  const full = FULL.test(value);
  // Test the spaced text here: "M1 1" is an unfinished M1 postcode, not the district M11.
  if (!full && !DISTRICT.test(text)) return { type: "invalid" };
  if (OUTSIDE_GB.test(value)) return { type: "outside-gb" };
  return { type: full ? "full" : "district", value };
}
