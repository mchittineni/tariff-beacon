import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tariffSchema, type Tariff } from "@tariff-beacon/schema";
import { z } from "zod";
import { statusSchema, type Status } from "./status.ts";

/** Everything that tells one record from another. */
function getKey({ sourceId, fuel, direction, region, paymentMethod, rates, provenance }: Tariff) {
  const { from } = provenance.effective;
  return [sourceId, fuel, direction, paymentMethod, rates.type, region, from].join(" ");
}

const withoutFetchTime = (tariff: Tariff) =>
  JSON.stringify({ ...tariff, provenance: { ...tariff.provenance, fetchedAt: null } });

/**
 * Keeps the old copy of each record that did not change, including its fetch time. Without this,
 * every record would change every day. The status file says when the source was last checked.
 */
export function keepUnchanged(tariffs: readonly Tariff[], previous: readonly Tariff[]): Tariff[] {
  const old = new Map(previous.map((tariff) => [getKey(tariff), tariff]));
  return tariffs.map((tariff) => {
    const match = old.get(getKey(tariff));
    return match && withoutFetchTime(match) === withoutFetchTime(tariff) ? match : tariff;
  });
}

/** One record on each line, always in the same order, so that Git stores only what changed. */
function toText(tariffs: readonly Tariff[]): string {
  const lines = tariffs
    .map((tariff) => ({ key: getKey(tariff), text: JSON.stringify(tariff) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ text }) => text);
  return `[\n${lines.join(",\n")}\n]\n`;
}

/** Only a missing file means a first run. A damaged one must not switch off the quality checks. */
async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function writeWhole(path: string, text: string): Promise<void> {
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
}

/** The published files: one list of tariffs for each source, and one status file. */
export function createStore(folder: string) {
  const tariffFolder = join(folder, "tariffs");
  const statusFile = join(folder, "status.json");
  const getFile = (source: string) => join(tariffFolder, `${source}.json`);
  return {
    async readTariffs(source: string): Promise<Tariff[]> {
      return z.array(tariffSchema).parse((await readJson(getFile(source))) ?? []);
    },
    async writeTariffs(source: string, tariffs: readonly Tariff[]): Promise<void> {
      await mkdir(tariffFolder, { recursive: true });
      await writeWhole(getFile(source), toText(tariffs));
    },
    async readStatus(): Promise<Status> {
      return statusSchema.parse((await readJson(statusFile)) ?? { sources: {} });
    },
    async writeStatus(status: Status): Promise<void> {
      await mkdir(folder, { recursive: true });
      await writeWhole(statusFile, `${JSON.stringify(status, null, 2)}\n`);
    }
  };
}

export type Store = ReturnType<typeof createStore>;
