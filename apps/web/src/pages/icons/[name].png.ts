import type { APIRoute, InferGetStaticPropsType } from "astro";
import sharp from "sharp";
import favicon from "../../../public/favicon.svg?raw";

/** Phones cut maskable and Apple icons to their own shape, so those fill the whole square. */
export function getStaticPaths() {
  return [
    { params: { name: "192" }, props: { size: 192, isSquare: false } },
    { params: { name: "512" }, props: { size: 512, isSquare: false } },
    { params: { name: "maskable" }, props: { size: 512, isSquare: true } },
    { params: { name: "apple" }, props: { size: 180, isSquare: true } }
  ];
}

export const GET: APIRoute<InferGetStaticPropsType<typeof getStaticPaths>> = async ({ props }) => {
  const svg = props.isSquare ? favicon.replace(' rx="7"', "") : favicon;
  // The drawing is 32 units wide, and 72 dots per inch gives one pixel for each unit.
  const image = sharp(Buffer.from(svg), { density: (72 * props.size) / 32 });
  const png = await image.resize(props.size).png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
