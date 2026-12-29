# Commands
Use pnpm, never npm or yarn (`pnpm-lock.yaml` is the only lockfile).
- Dev server: `pnpm dev`
- One test file: `pnpm exec vitest run tests/shop.test.ts`
- All tests: `pnpm test`
- Types: `pnpm typecheck` (there is no linter)
- Typecheck + production build: `pnpm build`
- Play a full match in headless Chrome and save screenshots: see `/visual-check`

# Rules
- Match state changes only in `Game.step()`; `render()` only draws.
- `rules`, `math`, `coach`, `tactics`, `rewards`, `shop` and `clubs` in `src/game/` stay pure: no DOM, no three.js. Change them test first.
- Gameplay numbers go in `src/game/config.ts`, not inline.
- Every visible string is a key in both `src/i18n/sr.json` (default language) and `src/i18n/en.json`. Serbian is Latin script.
- New menu controls need `data-nav`, so keyboard and gamepad can reach them.
- Visuals and audio are procedural. Do not add model, texture or sound files.

# Gotchas
- `pnpm release` deploys to the live site, https://mathletico.netlify.app. Run it only when asked.
- A new `SaveData` field needs a default in `defaultSave()` and validation in `parseSave()` (`src/engine/save.ts`). Do not bump `version`: any value other than 1 resets the player's save.
- `scripts/shots.mjs` drives the game through `window.__game` and the `data-act` attributes. Update it when you rename either.
- The service worker exists only in the production build. Test offline and update behaviour with `pnpm build && pnpm preview`.
- `docs/manus-archive/` and `scripts/patch-font-serbian.py` are leftovers from the old prototype. Do not follow or run them.
