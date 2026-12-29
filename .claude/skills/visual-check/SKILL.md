---
name: visual-check
description: Play Mathletico in headless Chrome and look at the screenshots. Use after changing anything visible - UI, CSS, camera, pitch, players, effects or menus.
---
1. Run `pnpm build`.
2. Start `pnpm preview` in the background (port 4173).
3. Run `pnpm shots` in the background. It plays a match in real time, so allow up to 5 minutes. The default browser path is Chrome on macOS; elsewhere run `CHROME=/path/to/chrome pnpm shots`.
4. The last line must be `errors []`. The script exits 0 even when the page logged errors, so read that line.
5. Open the screenshots in `shots/` that show the change. Names starting with a number are desktop, `p` is phone landscape, `q` is phone portrait. Check all three layouts for cut-off or overlapping text.
6. Stop the preview server. Report what you saw, naming the files.

For a change on one screen, a short Playwright script that opens only that screen is faster. Copy the `open()` helper from `scripts/shots.mjs`.
