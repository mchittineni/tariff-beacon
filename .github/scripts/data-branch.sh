#!/usr/bin/env bash
# Gets the data branch into $DATA_DIR, or publishes what changed there.
set -euo pipefail

get() {
  local code=0
  git ls-remote --exit-code --heads origin refs/heads/data > /dev/null || code=$?
  case "$code" in
    0)
      git fetch --depth 1 origin refs/heads/data
      git worktree add -B data "$DATA_DIR" FETCH_HEAD
      ;;
    # 2 means that the branch does not exist. Any other error must not start it again from nothing.
    2) git worktree add --orphan -b data "$DATA_DIR" ;;
    *) exit "$code" ;;
  esac
}

publish() {
  cp packages/collectors/data/published-readme.md "$DATA_DIR/README.md"
  cd "$DATA_DIR"
  git add --all
  if git diff --cached --quiet; then
    echo "Nothing changed."
    return
  fi
  git -c user.name="github-actions[bot]" \
    -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
    commit --quiet --message "chore(data): refresh rates"
  git show --stat --format="%h %s" HEAD
  gh auth setup-git
  git push origin data

  # GitHub gives the size of the whole repository in KB. The data branch is nearly all of it.
  local size
  size="$(gh api "repos/$GITHUB_REPOSITORY" --jq '.size')"
  echo "Repository size: $((size / 1024)) MB" | tee -a "$GITHUB_STEP_SUMMARY"
  if ((size > 500 * 1024)); then
    echo "::warning::The repository is over 500 MB. Archive the older data (see ADR 0001)."
  fi
}

case "${1:-}" in
  get) get ;;
  publish) publish ;;
  *)
    echo "Usage: data-branch.sh get|publish" >&2
    exit 2
    ;;
esac
