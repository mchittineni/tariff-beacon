export const SITE_NAME = "Tariff Beacon";
export const REPO_URL = "https://github.com/mchittineni/tariff-beacon";
/** The background of the icon. Also used around the installed app. */
export const BRAND_COLOUR = "#0b4f60";

/** Gives the address of a page, because the site is not at the root of its domain. */
export function pagePath(path = "", base = import.meta.env.BASE_URL): string {
  return `${base.replace(/\/$/, "")}/${path}`;
}
