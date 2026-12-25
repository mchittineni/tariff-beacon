import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** Pages that work offline before they have been visited. */
const PAGES = ["index.html", "offline/index.html"];

/**
 * The built files that every page needs. The extra font is only for letters we rarely use, and only
 * the device uses the icons.
 */
function isShell(file) {
  if (file.endsWith(".html")) return PAGES.includes(file);
  return !file.includes("latin-ext") && !file.startsWith("icons/") && file !== "sw.js";
}

/** Writes sw.js with the list of files to save, and a version that changes when they do. */
export async function buildServiceWorker(outDir, template) {
  const root = fileURLToPath(outDir);
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .filter(isShell)
    .sort();

  const source = await readFile(template, "utf8");
  const hash = createHash("sha256").update(source);
  for (const file of files) hash.update(file).update(await readFile(new URL(file, outDir)));

  const shell = files.map((file) => file.replace(/index\.html$/, "") || "./");
  const output = source
    .replace("__VERSION__", hash.digest("hex").slice(0, 12))
    .replace('["__SHELL__"]', JSON.stringify(shell));
  await writeFile(new URL("sw.js", outDir), output);
}

export default function serviceWorker() {
  return {
    name: "service-worker",
    hooks: {
      "astro:build:done": ({ dir }) =>
        buildServiceWorker(dir, new URL("../src/service-worker.js", import.meta.url))
    }
  };
}
