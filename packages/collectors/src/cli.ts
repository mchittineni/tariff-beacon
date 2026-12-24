import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { collectors } from "./index.ts";

const { values } = parseArgs({ options: { output: { type: "string" } } });

for (const collector of collectors) {
  console.log(`Collecting ${collector.name}`);
  const { tariffs, excluded, failures } = await collector.collect();
  const products = new Set(tariffs.map(({ sourceId }) => sourceId)).size;
  console.log(`  ${tariffs.length} records from ${products} products`);
  for (const { code, reason } of excluded) console.log(`  Left out ${code}: ${reason}`);
  for (const { code, error } of failures) console.error(`  Failed ${code}: ${error.message}`);
  if (failures.length > 0) process.exitCode = 1;

  if (values.output) {
    await mkdir(values.output, { recursive: true });
    const file = join(values.output, `${collector.id}.json`);
    await writeFile(file, JSON.stringify(tariffs));
    console.log(`  Saved ${file}`);
  }
}
