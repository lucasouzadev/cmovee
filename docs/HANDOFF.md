# Continue: Cmovee — PR #14 (mapa e uso no computador)
You are continuing work started in another session. Read before acting:
1. There is no `AGENTS.md`. Rules: ask before writing new scope; report evidence as PASS/FAIL/BLOCKED/NOT RUN; no secrets in chat or code. Read this file and `docs/specs/SPEC-painel.md`.
2. `git fetch && git log --oneline -10 origin/main`; branch `claude/gifted-rubin-x6q8ly`, code at `d0bfbac` (a docs-only commit with this file follows); PR #14 open, not merged.

## Goal
Ship PR #14. Scope asked and approved by the owner on 2026-12-22: map fixes, extra buildings pilot, desktop view-only mode, desktop map controls and search, empty states. Anything beyond needs a new approval. Merge is the owner's call.

## Done (evidence at d0bfbac, 2026-12-22)
- `npm run e2e`: PASS UI 45/45, API 14/14 (one test, UI 15a, also failed once on `main`: flaky).
- `npx vitest run` (223 passed, 1 skipped), `npm run check`, `npm run build`, PR CI and Vercel preview: PASS.
- Map: street names repeat; circular edge fade; opens aligned to the nearest street; frozen labels fixed; native browser menu/selection/zoom blocked.
- Extra buildings pilot `public/pilot.pmtiles`; `VITE_TILES_EXTRA_URL` set in Vercel Preview and Production (takes effect in production after merge).
- Desktop (mouse): view, create and edit; no start/stop/finish/quit (`src/lib/panel.ts`). Rotate/zoom buttons; double-click creates a place; full-window map.
- Address search on button/Enter via Nominatim, full address in results (`src/lib/geocode.ts`, `src/lib/AddressSearch.svelte`); empty-state art (`src/lib/EmptyArt.svelte`).

## Not run
Owner's real devices since the last commits; search against the real Photon (only mocked); `npm run e2e:layout`.

## Exact next step
Wait for the owner's test of the preview (PR #14). Desktop: search, double-click, rotate/zoom, empty screens. Phone: start/finish still work. Both: saved places may now start off screen (edge markers) because the map opens aligned to the street.

## Decisions already made (do not reopen)
- "Desktop" = `(hover: hover) and (pointer: fine)`, not window width, so tablets stay complete.
- 2026-12-23: no autocomplete. Photon failed from the app on the owner's phone; owner kept production's Nominatim button search (autocomplete is forbidden there). Desktop map bar: top center, liquid glass, Enter. CEP searches go to ViaCEP (street) then Nominatim (point, Brazil only), any format, optional door number.
- Extra buildings are served from the repo/Vercel (VPS upload was not possible). Heights lowered to 3–4.2 m.
- E2E tests 5f and 11a tap the north button first; no assertion was removed.

## Open (not started)
- Phone ↔ desktop sync: data is only in `localStorage`; needs account/server — plan first.
- Extra buildings for the whole Southeast (only the pilot exists).
- Native packaging: Capacitor dependencies and scripts exist in `package.json`; nothing was built or verified. A follow-up issue was only offered.
- "No GPS signal" notice can still show on desktop.

## Open questions for the owner
- Keep "open aligned to street" or go back to north up? Recommendation: keep unless hidden places bother them.

## Ask first
New dependency, Vercel env vars, firewall, maxDuration/plan, touching the map VPS, any new PR, merge, push to `main`, sending a real e-mail.

## How to verify
`npm run check && npx vitest run && npm run build && npm run e2e` (~15 min; prints results only at the end; only one Vite preview per folder, port 5199).

## Talk to the owner like this
Portuguese, plain everyday words, result first, ≤ 15 lines; after a change add three one-sentence lines: Causa / Escolha / Conceito. Decisions as a question with options. Ask how to address them.
