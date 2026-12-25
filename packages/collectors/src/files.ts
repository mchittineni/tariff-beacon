import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Returns null only if the file is missing. A damaged file is an error, not an empty start. */
export async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Writes the whole file or nothing. */
export async function writeText(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
}

/** One item on each line, always in the same order, so that Git stores only what changed. */
export async function writeLines<T>(
  path: string,
  items: readonly T[],
  getKey: (item: T) => string
): Promise<void> {
  const lines = items
    .map((item) => ({ key: getKey(item), text: JSON.stringify(item) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ text }) => text);
  await writeText(path, `[\n${lines.join(",\n")}\n]\n`);
}
