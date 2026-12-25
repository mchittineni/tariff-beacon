import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const tokens = new Map(
  Array.from(
    css.matchAll(/--([a-z-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/g),
    ([, name = "", light = "", dark = ""]) => [name, { light, dark }] as const
  )
);

/** Relative luminance, from WCAG 2.2. */
function getLuminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function getContrast(first: string, second: string, theme: "light" | "dark"): number {
  const [low = 0, high = 0] = [first, second]
    .map((name) => {
      const token = tokens.get(name);
      if (!token) throw new Error(`Unknown colour: ${name}`);
      return getLuminance(token[theme]);
    })
    .sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

const text = [
  ...["ink", "ink-muted", "accent"].flatMap((name) => [
    [name, "page"],
    [name, "surface"]
  ]),
  ...["live", "estimate", "community", "problem"].map((name) => [`${name}-ink`, `${name}-fill`]),
  // Text and links inside notices.
  ...["estimate", "problem"].flatMap((name) => [
    ["ink", `${name}-fill`],
    ["accent", `${name}-fill`]
  ])
] as [string, string][];

const controls = ["line-strong", "focus"].flatMap((name) => [
  [name, "page"],
  [name, "surface"]
]) as [string, string][];

for (const theme of ["light", "dark"] as const) {
  test.each(text)(`${theme}: %s text is readable on %s`, (ink, fill) => {
    expect(getContrast(ink, fill, theme)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(controls)(`${theme}: %s is visible on %s`, (line, fill) => {
    expect(getContrast(line, fill, theme)).toBeGreaterThanOrEqual(3);
  });
}
