import { join } from "node:path";
import { tariffSchema, type Tariff } from "@tariff-beacon/schema";
import { z } from "zod";
import { readJson, writeLines, writeText } from "../files.ts";
import { getRecordKey } from "../history/records.ts";
import { createHistoryStore } from "../history/store.ts";
import { statusSchema, type Status } from "./status.ts";

export type { Status } from "./status.ts";

const withoutFetchTime = (tariff: Tariff) =>
  JSON.stringify({ ...tariff, provenance: { ...tariff.provenance, fetchedAt: null } });

/**
 * Keeps the old copy of each record that did not change, including its fetch time. Without this,
 * every record would change every day. The status file says when the source was last checked.
 */
export function keepUnchanged(tariffs: readonly Tariff[], previous: readonly Tariff[]): Tariff[] {
  const old = new Map(previous.map((tariff) => [getRecordKey(tariff), tariff]));
  return tariffs.map((tariff) => {
    const match = old.get(getRecordKey(tariff));
    return match && withoutFetchTime(match) === withoutFetchTime(tariff) ? match : tariff;
  });
}

/** The published files: a list of current tariffs and a history for each source, and a status. */
export function createStore(folder: string) {
  const statusFile = join(folder, "status.json");
  const getFile = (source: string) => join(folder, "tariffs", `${source}.json`);
  return {
    history: createHistoryStore(folder),
    async readTariffs(source: string): Promise<Tariff[]> {
      return z.array(tariffSchema).parse((await readJson(getFile(source))) ?? []);
    },
    writeTariffs: (source: string, tariffs: readonly Tariff[]): Promise<void> =>
      writeLines(getFile(source), tariffs, getRecordKey),
    async readStatus(): Promise<Status> {
      return statusSchema.parse((await readJson(statusFile)) ?? { sources: {} });
    },
    writeStatus: (status: Status): Promise<void> =>
      writeText(statusFile, `${JSON.stringify(status, null, 2)}\n`)
  };
}

export type Store = ReturnType<typeof createStore>;
