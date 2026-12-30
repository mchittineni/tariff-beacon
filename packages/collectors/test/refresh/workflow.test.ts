import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

const root = fileURLToPath(new URL("../../../../", import.meta.url));

test("the next-day schedule is the same in both places of the workflow", () => {
  const workflow = readFileSync(join(root, ".github/workflows/refresh-rates.yml"), "utf8");
  const schedules = [...workflow.matchAll(/- cron: "(.+)"/g)].map(([, cron]) => cron);
  const nextDay = /github\.event\.schedule == '(.+?)' && 'next-day' \|\| 'full'/.exec(workflow);
  expect(schedules).toHaveLength(2);
  expect(schedules).toContain(nextDay?.[1]);
});

test("every scheduled or manual run collects only approved sources", () => {
  const workflow = readFileSync(join(root, ".github/workflows/refresh-rates.yml"), "utf8");
  expect(workflow).toContain("options=(--approved-only ");
  expect(workflow.match(/npm run collect.*/g)).toEqual(['npm run collect -- "${options[@]}"']);
});

// The script runs on Linux in the workflow. Windows may not have Bash.
describe.skipIf(process.platform === "win32")("the tracking issue", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "tariff-beacon-"));
    // Stands in for the GitHub command, and shows what it was asked to change.
    const gh = `#!/usr/bin/env bash
case "$1 $2" in
  "issue list") echo "$ISSUE" ;;
  "issue view") echo "$BODY" ;;
  *) printf '%s\\n' "$@" ;;
esac
`;
    writeFileSync(join(folder, "gh"), gh);
    chmodSync(join(folder, "gh"), 0o755);
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  const run = (args: string[], { issue = "", body = "" } = {}) =>
    spawnSync("bash", [join(root, "scripts/report-refresh.sh"), ...args], {
      encoding: "utf8",
      env: {
        PATH: `${folder}${delimiter}${process.env["PATH"] ?? ""}`,
        ISSUE: issue,
        BODY: body,
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "o/r",
        GITHUB_RUN_ID: "7"
      }
    });
  function writeReport(text: string): string {
    const file = join(folder, "report.md");
    writeFileSync(file, text);
    return file;
  }

  test("is opened once, then updated, then closed", () => {
    const problem = writeReport("## EDF\n");
    expect(run(["report", problem]).stdout).toMatch(/^issue\ncreate\n[^]*## EDF/);
    expect(run(["report", problem], { issue: "5" }).stdout).toMatch(/^issue\nedit\n5\n[^]*## EDF/);
    const empty = writeReport("");
    expect(run(["report", empty], { issue: "5" }).stdout).toMatch(/^issue\nclose\n5\n/);
    expect(run(["report", empty]).stdout).toBe("");
  });

  test("a missing report is an error, not good news", () => {
    const { status, stdout } = run(["report", join(folder, "none.md")], { issue: "5" });
    expect(status).toBe(1);
    expect(stdout).toBe("");
  });

  test("a failed run keeps the details, and has only one note", () => {
    const body = "## EDF details\n\n<!-- failed run -->\n\nOld note";
    const { stdout } = run(["failed", "New note"], { issue: "5", body });
    expect(stdout).toMatch(/^issue\nedit\n5\n/);
    expect(stdout).toContain("## EDF details");
    expect(stdout).toContain("New note");
    expect(stdout).not.toContain("Old note");
    expect(run(["failed", "New note"]).stdout).toMatch(/^issue\ncreate\n[^]*New note/);
  });
});
