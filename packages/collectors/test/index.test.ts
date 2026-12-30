import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { approvedCollectors, approvedSources, collectors } from "../src/index.ts";

test("collector ids are unique", () => {
  const ids = collectors.map((collector) => collector.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test("only sources that agreed to it are approved for publishing", () => {
  // Before changing this, record the supplier's answer in docs/data-sources.md.
  expect([...approvedSources]).toEqual(["octopus"]);
  expect(approvedCollectors.map(({ id }) => id)).toEqual(["octopus"]);
});

test("--approved-only refuses a source that is not approved", () => {
  const folder = mkdtempSync(join(tmpdir(), "tariff-beacon-"));
  try {
    const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
    // The tariff has no family, so this stops before any request even if the option is broken.
    const run = (tariff: string, ...options: string[]) =>
      spawnSync(
        process.execPath,
        [cli, "--data", folder, "--backfill", "2026-01-01", "--tariff", tariff, ...options],
        { encoding: "utf8" }
      );
    const refused = run("edf", "--approved-only");
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('"edf" is not approved for publishing');
    expect(run("edf").stderr).not.toContain("not approved");
    expect(run("octopus", "--approved-only").stderr).not.toContain("not approved");
  } finally {
    rmSync(folder, { recursive: true });
  }
});
