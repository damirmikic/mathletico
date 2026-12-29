---
name: ship
description: Check, commit and open a pull request for the current work.
disable-model-invocation: true
---
1. Run `pnpm test` and `pnpm build`. Stop if either fails.
2. If the change is visible in the game, follow the visual-check skill.
3. If on `main`, create a branch first.
4. Commit as `feat: ...` or `fix: ...`, saying why.
5. Push and open a pull request with `gh pr create`.

Do not run `pnpm release`. Publishing to the live site is a separate step the user asks for.
