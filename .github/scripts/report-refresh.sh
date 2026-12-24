#!/usr/bin/env bash
# Keeps one open issue that lists what needs attention. An empty report closes it.
set -euo pipefail

report="$1"
title="Rate refresh needs attention"
if [ ! -f "$report" ]; then
  echo "There is no report at $report" >&2
  exit 1
fi
run="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"

# Only issues from this workflow count, so nobody else's issue is changed.
number="$(gh issue list --state open --app github-actions --limit 100 --json number,title \
  --jq "[.[] | select(.title == \"$title\")][0].number // empty")"

if [ ! -s "$report" ]; then
  if [ -n "$number" ]; then
    gh issue close "$number" --comment "The latest refresh had no problems: $run"
  fi
  exit 0
fi

# GitHub allows 65,536 characters.
body="$(head -c 60000 "$report")

---

Updated by [the latest run]($run) with a problem. It closes itself after a full run without problems. If held prices are right, [approve them](https://github.com/$GITHUB_REPOSITORY/blob/main/packages/collectors/README.md#approve-held-data)."

if [ -n "$number" ]; then
  gh issue edit "$number" --body "$body"
else
  gh issue create --title "$title" --label data --label pipeline --body "$body"
fi
