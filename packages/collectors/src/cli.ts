import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { collectors } from "./index.ts";
import { refreshAll, refreshNextDay } from "./refresh/refresh.ts";
import { createReport } from "./refresh/report.ts";
import { createStore } from "./refresh/store.ts";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    report: { type: "string" },
    "next-day": { type: "boolean", default: false }
  }
});
const store = values.data ? createStore(values.data) : null;
if (values["next-day"] && !store) throw new Error("--next-day needs --data");

const status = (await store?.readStatus()) ?? { sources: {} };

// Each source has its own request limit, so they can run at the same time.
await Promise.all(
  collectors.map(async (collector) => {
    const { id, name } = collector;
    const state = {
      tariffs: (await store?.readTariffs(id)) ?? [],
      status: status.sources[id] ?? null
    };
    const now = new Date();

    let result;
    if (values["next-day"]) {
      try {
        result = await refreshNextDay(collector, state, now);
      } catch (error) {
        console.error(`${name}: tomorrow's prices could not be read. ${String(error)}`);
        return;
      }
      if (!result) {
        console.log(`${name}: nothing to do`);
        return;
      }
    } else {
      result = await refreshAll(collector, state, now);
    }

    const products = new Set(result.tariffs.map(({ sourceId }) => sourceId)).size;
    console.log(`${name}: ${result.tariffs.length} records from ${products} products`);
    for (const { code, reason } of result.excluded) console.log(`  Left out ${code}: ${reason}`);
    for (const { product, messages } of result.status.attention) {
      console.error(`  Not updated: ${product ?? "everything"}`);
      for (const message of messages) console.error(`    ${message}`);
    }
    status.sources[id] = result.status;
    if (store && result.tariffs.length > 0) await store.writeTariffs(id, result.tariffs);
  })
);

// Problems are saved and reported, so they do not make the command fail.
await store?.writeStatus(status);
if (values.report) await writeFile(values.report, createReport(status));
