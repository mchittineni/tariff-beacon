import { collectors } from "./index.ts";

if (collectors.length === 0) {
  console.log("No collectors yet. See the v0.2 milestone in ROADMAP.md.");
}

for (const collector of collectors) {
  console.log(`Collecting ${collector.name}`);
  await collector.collect();
}
