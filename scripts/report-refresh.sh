#!/usr/bin/env bash
# Keeps one open issue that lists what needs attention.
#   report <file>     After a full run. Replaces the issue's text. An empty file closes the issue.
#   failed <message>  After a run that failed. Adds a note and keeps the rest of the text.
set -euo pipefail

title="Rate refresh needs attention"
run="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
# Everything after this line in the issue is the note about a failed run.
marker="<!-- failed run -->"

# Only issues from this workflow count, so nobody else's issue is changed.
find_issue() {
  gh issue list --state open --app github-actions --limit 100 --json number,title \
    --jq "[.[] | select(.title == \"$title\")][0].number // empty"
}

save_issue() {
  local number="$1" body="$2"
  if [ -n "$number" ]; then
    gh issue edit "$number" --body "$body"
  else
    gh issue create --title "$title" --label data --label pipeline --body "$body"
  fi
}

report() {
  local file="$1" number body
  if [ ! -f "$file" ]; then
    echo "There is no report at $file" >&2
    exit 1
  fi
  number="$(find_issue)"
  if [ ! -s "$file" ]; then
    if [ -n "$number" ]; then
      gh issue close "$number" --comment "The latest full refresh had no problems: $run"
    fi
    return
  fi
  # GitHub allows 65,536 characters.
  body="$(head -c 60000 "$file")

---

From [this run]($run). The issue closes itself after a full run without problems. If held prices are right, [approve them](https://github.com/$GITHUB_REPOSITORY/blob/main/packages/collectors/README.md#approve-held-data)."
  save_issue "$number" "$body"
}

failed() {
  local message="$1" number body=""
  number="$(find_issue)"
  if [ -n "$number" ]; then
    body="$(gh issue view "$number" --json body --jq .body)"
    # Replace an earlier note instead of adding one every hour.
    body="${body%%"$marker"*}"
  fi
  save_issue "$number" "$body$marker

**[A run failed]($run).** $message"
}

case "${1:-}" in
  report | failed) "$1" "${2:?}" ;;
  *)
    echo "Usage: report-refresh.sh report <file> | failed <message>" >&2
    exit 2
    ;;
esac
