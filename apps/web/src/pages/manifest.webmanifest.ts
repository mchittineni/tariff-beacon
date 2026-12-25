import { BRAND_COLOUR, pagePath, SITE_NAME } from "../lib/site.ts";

/** Lets phones and computers install the site as an app. */
export function GET(): Response {
  return Response.json({
    id: pagePath(),
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: "Compare UK energy tariffs from several suppliers.",
    lang: "en-GB",
    start_url: pagePath(),
    scope: pagePath(),
    display: "standalone",
    background_color: BRAND_COLOUR,
    theme_color: BRAND_COLOUR,
    icons: [
      { src: pagePath("icons/192.png"), sizes: "192x192", type: "image/png" },
      { src: pagePath("icons/512.png"), sizes: "512x512", type: "image/png" },
      {
        src: pagePath("icons/maskable.png"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ]
  });
}
