import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { collectors } from "./index.ts";

const { values } = parseArgs({ options: { output: { type: "string" } } });

console.log(`Collecting ${collectors.map(({ name }) => name).join("; ")}`);

// Each source has its own request limit, so they can run at the same time.
await Promise.all(
  collectors.map(async ({ id, name, collect }) => {
    const { tariffs, excluded, failures } = await collect();
    const products = new Set(tariffs.map(({ sourceId }) => sourceId)).size;
    console.log(`${name}: ${tariffs.length} records from ${products} products`);
    for (const { code, reason } of excluded) console.log(`  Left out ${code}: ${reason}`);
    for (const { code, error } of failures) console.error(`  Failed ${code}: ${error.message}`);
    if (failures.length > 0) process.exitCode = 1;

    if (values.output) {
      await mkdir(values.output, { recursive: true });
      const file = join(values.output, `${id}.json`);
      await writeFile(file, JSON.stringify(tariffs));
      console.log(`  Saved ${file}`);
    }
  })
);
