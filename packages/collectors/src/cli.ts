import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { runBackfill } from "./history/backfill.ts";
import { collectors } from "./index.ts";
import { createReport } from "./refresh/report.ts";
import { runRefresh } from "./refresh/run.ts";
import { createStore } from "./refresh/store.ts";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    report: { type: "string" },
    "next-day": { type: "boolean", default: false },
    backfill: { type: "string" },
    tariff: { type: "string" }
  }
});
const store = values.data ? createStore(values.data) : null;
if (values["next-day"] && !store) throw new Error("--next-day needs --data");

if (values.backfill !== undefined) {
  if (!store) throw new Error("--backfill needs --data");
  const since = z.iso.date().parse(values.backfill);
  await runBackfill({
    collectors,
    history: store.history,
    since,
    tariff: values.tariff || undefined
  });
} else {
  // Problems are saved and reported, so they do not make the command fail.
  const status = await runRefresh({ collectors, store, isNextDay: values["next-day"] });
  if (values.report) await writeFile(values.report, createReport(status));
}
