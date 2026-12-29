#!/bin/sh
# Stop hook: Claude may not finish while types or tests are broken.
# Exit code 2 sends the output back to Claude so it keeps working.
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -d node_modules ] || exit 0                       # fresh checkout, nothing to run yet
[ -n "$(git status --porcelain -- src tests package.json tsconfig.json vite.config.ts)" ] || exit 0  # no code changes
out=$(pnpm typecheck 2>&1 && pnpm test 2>&1) && exit 0
printf '%s\n' "$out" | tail -60 >&2
exit 2
