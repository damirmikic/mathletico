# Mathletico

A 3D football game where every pass, shot and save depends on solving a math problem.
You are the star of Mathletico FC: pick your name, shirt number and team colours under "My team".

- **Offside:** while you pick a pass in the opponent half, a yellow line marks the second-last defender.
  A long or through ball to a team-mate beyond it is flagged, and the opponent restarts with a free kick.
- **Coins:** earned every match (result, goals, stars, saves, streaks, level bonus), by picking up gold
  coins on the pitch with a correct pass, from trophies and from the daily reward.
- **League:** 3 points for a win and 1 for a draw, with promotion through five divisions (Career screen).
- **Shop:** kits, ball designs and power-ups (50:50, extra time) bought with coins.
- **Newspaper:** after every match "Sportski zbir" prints a match report with the star's rating (1–10),
  plus stories about trophies, promotions, offers and transfers (News screen, unread badge).
- **Transfers:** nine invented clubs in five tiers. Bigger clubs want a higher league and good form (average
  rating of the last 5 matches); joining one gives its kit, a one-off signing bonus and higher pay per match.
  Opponents are drawn from clubs around your level.
Built with three.js + TypeScript + Vite. All visuals and audio are procedural — no model,
texture or sound files.

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # unit tests (rules, math ladder, coach, tactics, offside, rewards, shop, save, i18n)
pnpm build      # typecheck + production build into dist/
pnpm preview    # serve dist/ on :4173, then:
pnpm shots      # headless Chrome plays a full match and saves screenshots to shots/
```

## Install as an app (offline)

The production build is an installable web app: manifest + icons in `public/`, and a service worker
(`src/sw-template.js`, filled in at build time by the plugin in `vite.config.ts`) that precaches every
file, so after the first visit the game runs with no internet.

It must be served over **https** for phones to install it. Then:
- **Android (Chrome):** open the site → tap **Install game** on the title screen (or menu → Install app).
- **iPhone / iPad (Safari):** open the site → Share → **Add to Home Screen**.

Live at **https://mathletico.netlify.app**. Publish an update with `pnpm release` (tests, build, Netlify
upload); installed apps pick it up the next time they are opened online.

Icons are rendered from `assets/icon.svg` with `pnpm icons`.

## Layout

| Path | Role |
| --- | --- |
| `src/main.ts` | Boot, wiring between game, UI, save and loop |
| `src/engine/` | Fixed-step loop, renderer + quality presets, synthesized audio, input, save, i18n |
| `src/game/rules.ts` | Pure match rules: scoring, streaks, clock, result, mistake log |
| `src/game/math.ts` | Problem generator: a 9-rung difficulty ladder (3 levels × 3 action tiers) |
| `src/game/coach.ts` | Adaptive difficulty: shifts problems ±2 rungs based on recent answers |
| `src/game/kits.ts` | Team kits, opponent kit pairing, squad shirt numbers |
| `src/game/tactics.ts` | Pure attack planning: positions, pass options, shot range, offside |
| `src/game/rewards.ts` | Pure career rules: match coins, league divisions, trophies, daily reward |
| `src/game/shop.ts` | Shop catalogue (kits, balls, power-ups) and purchase logic |
| `src/game/clubs.ts` | Clubs, opponents, kit clash rule, match rating, form and transfer requirements |
| `src/game/news.ts` | Newspaper articles as language-neutral data (rendered through i18n) |
| `src/game/game.ts` | Match orchestration: scripted pass/shot/defence sequences, camera |
| `src/game/pitch.ts`, `players.ts`, `fx.ts` | Procedural stadium, footballers, ball, confetti |
| `src/game/config.ts`, `tuning.ts` | All gameplay numbers; tuning guard marks modified runs unranked |
| `src/ui/ui.ts`, `src/styles/main.css` | HTML/CSS menus, HUD, problem board, results + mistake review |
| `src/i18n/*.json` | Every visible string, Serbian (default) and English — same keys in both |
| `docs/` | Screenshots from the original prototype and the archived Manus build notes |

## Rules for changes

- Gameplay state changes only in `Game.step()`; visuals in `render()`.
- Rules, math, coach and tactics stay pure (no DOM/three.js) and covered by tests.
- Every visible string is an i18n key present in both `sr.json` and `en.json` (a test enforces it).
- UI is HTML/CSS; keep menus keyboard/gamepad navigable with `data-nav`.

## Credits

Font: Nunito (SIL Open Font License) via @fontsource. Library: three.js (MIT).
