import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { tariffSchema, type Tariff } from "@tariff-beacon/schema";
import { z } from "zod";
import { collectors } from "./index.ts";
import { reviewTariffs } from "./quality/review.ts";

/** A long list of the same problem in every region is hard to read. */
const MAX_LINES = 3;

const { values } = parseArgs({
  options: { output: { type: "string" }, previous: { type: "string" } }
});

async function readPrevious(id: string): Promise<Tariff[]> {
  if (!values.previous) return [];
  try {
    const text = await readFile(join(values.previous, `${id}.json`), "utf8");
    return z.array(tariffSchema).parse(JSON.parse(text));
  } catch (error) {
    // Only a missing file means a first run. A damaged file must not switch off the checks.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

console.log(`Collecting ${collectors.map(({ name }) => name).join("; ")}`);

// Each source has its own request limit, so they can run at the same time.
const held = await Promise.all(
  collectors.map(async ({ id, name, collect }) => {
    const previous = await readPrevious(id);
    const result = await collect();
    const review = reviewTariffs({ source: id, result, previous, now: new Date() });

    const products = new Set(review.tariffs.map(({ sourceId }) => sourceId)).size;
    console.log(`${name}: ${review.tariffs.length} records from ${products} products`);
    for (const { code, reason } of result.excluded) console.log(`  Left out ${code}: ${reason}`);
    for (const { code, error } of result.failures) {
      console.error(`  Failed ${code}: ${error.message}`);
    }
    for (const { product, problems } of review.held) {
      console.error(`  Held back ${product ?? "everything"}: ${problems.length} problems`);
      for (const { message } of problems.slice(0, MAX_LINES)) console.error(`    ${message}`);
    }
    for (const product of review.kept) console.log(`  Kept the last good data for ${product}`);
    if (result.failures.length > 0 || review.held.length > 0) process.exitCode = 1;

    if (values.output && review.tariffs.length > 0) {
      await mkdir(values.output, { recursive: true });
      const file = join(values.output, `${id}.json`);
      await writeFile(file, JSON.stringify(review.tariffs));
      console.log(`  Saved ${file}`);
    }
    return review.held.map((item) => ({ source: id, ...item }));
  })
);

if (values.output) {
  await mkdir(values.output, { recursive: true });
  await writeFile(join(values.output, "held.json"), `${JSON.stringify(held.flat(), null, 2)}\n`);
}
