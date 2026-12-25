import { expect, test } from "vitest";
import { getStaticPaths } from "../src/pages/icons/[name].png.ts";
import { GET } from "../src/pages/manifest.webmanifest.ts";

test("every icon in the manifest exists at the size it states", async () => {
  const { icons } = (await GET().json()) as { icons: { src: string; sizes: string }[] };
  const sizes = new Map(getStaticPaths().map(({ params, props }) => [params.name, props.size]));
  expect(icons).toHaveLength(3);
  for (const { src, sizes: stated } of icons) {
    const size = sizes.get(src.match(/icons\/(.+)\.png$/)?.[1] ?? "");
    expect(stated).toBe(`${size}x${size}`);
  }
});
