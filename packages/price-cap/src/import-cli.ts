import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parseCapPages } from "./parse.ts";
import { capPeriodSchema, capPeriodsSchema, type CapPeriod } from "./period-schema.ts";

const FILE = new URL("../data/caps.json", import.meta.url);

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    "electricity-vat": { type: "string" },
    "gas-vat": { type: "string" }
  }
});
const { url, from, to, "electricity-vat": electricityVat, "gas-vat": gasVat } = values;
if (!url || !from || !to || !electricityVat || !gasVat) {
  throw new Error("Give --url, --from, --to, --electricity-vat and --gas-vat. See the README.");
}

async function readPages(source: string): Promise<string[]> {
  const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Ofgem returned ${response.status}`);
  const task = getDocument({ data: new Uint8Array(await response.arrayBuffer()), verbosity: 0 });
  const document = await task.promise;
  const pages: string[] = [];
  for (let number = 1; number <= document.numPages; number++) {
    const { items } = await (await document.getPage(number)).getTextContent();
    pages.push(items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  await task.destroy();
  return pages;
}

const period = capPeriodSchema.parse({
  firstDay: from,
  lastDay: to,
  url,
  vatPercent: { electricity: Number(electricityVat), gas: Number(gasVat) },
  ...parseCapPages(await readPages(url))
});

const existing = JSON.parse(await readFile(FILE, "utf8")) as CapPeriod[];
const periods = [...existing.filter(({ firstDay }) => firstDay !== from), period].sort((a, b) =>
  a.firstDay.localeCompare(b.firstDay)
);
await writeFile(FILE, `${JSON.stringify(capPeriodsSchema.parse(periods), null, 2)}\n`);
console.log(`Saved the cap for ${from} to ${to}. Now review it as described in the README.`);
