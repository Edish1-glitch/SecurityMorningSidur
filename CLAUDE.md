# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start Vite dev server (usually ports 5173–5175)
npm run build      # Production build
npm run preview    # Preview production build
npm test           # Run Jest test suite (96 tests — see Testing section)
npm run test:coverage  # Same + coverage report

# Standalone Node scripts (copy of the algorithm — useful for quick iteration without a browser)
node test-scenarios.mjs   # Normal mode: 5-guard compositions
node test-shortage.mjs    # Shortage mode: 4-guard + cfg variations
node test-doubles.mjs     # Double guard (כפולה): 21 scenarios
```

There is no linter configured.

## ⚡ Automatic Testing — REQUIRED

**After every change to the scheduling algorithm** (`generate`, `tryGen`, `postFix`,
`validateSched`, `cicoLimit`, or any helper they call in `src/scheduling.js`):

1. **Ensure deps are installed** — run `npm install` if `node_modules/jest` is absent
   (needed after a fresh clone, or whenever `package.json` devDependencies change).
2. **Run the full test suite** — `npm test`
3. **Do not commit** until `npm test` exits with 0 failures.

> Node binary path (if `node`/`npm` are not on PATH):
> `export PATH="/Users/edishteinberg/.local/share/cursor-agent/versions/2025.10.02-bd871ac:$PATH"`

## Architecture

| File | Contents |
|------|----------|
| `src/scheduling.js` | Scheduling algorithm, `HOURS`, `SL`, guard display names. Pure JS |
| `src/shift.js` | Shift date, WhatsApp message, attendance report, roster parsing. Pure JS |
| `src/App.jsx` | UI: three tabs (צוות / סידור / דו"ח), bottom sheets, settings, tour |
| `src/PinScreen.jsx` | PIN screen + session auth |
| `src/image.js` | Canvas picture that is shared (always light) |
| `src/rosterApi.js` | Client for the shared name list |
| `api/roster.js` | Vercel function that stores the shared name list |
| `src/styles.css` | All styling; themes are CSS variables on `html[data-m]` |

### Guard Data Model

Each guard object: `{ name, level, role, isGate, isDouble, isAbsent }`

- `level`: `"strong"` (ותיק) | `"mid"` (חדש) | `"achmash"` (אחמ"ש) — **used only by the scheduling algorithm**, not for the attendance report
- `role`: `"מאבטח"` | `"מאבטחת"` | `"חמוש"` — attendance report only
- `isGate`: occupies שוער station hours 07–10, then CICO for the rest
- `isDouble`: כפולה — must have CICO in the last hour (14:00–15:00)
- `isAbsent`: marks shortage mode; only one guard may be absent at a time

### Scheduling Algorithm Pipeline

`generate(guards, cfg, start = 0)` → `tryGen(seed, guards, cfg)` → `postFix(sched, guards, cfg)` → `validateSched(sched, guards, cfg)`

- Uses `mulberry32` seeded PRNG; tries up to 3000 seeds from `start`, keeps the best result
- The app passes a random `start`, so "סידור אחר" gives a different schedule; tests use the default 0
- `cfg` object: `{ gateDown, cicoDown, isShortage, maxRest }`
- Station assignment order in `tryGen`: gate/double pre-fill → CICO → Lenel → Bosh → Siyurim → fill remaining
- `postFix` runs up to 20 improvement passes (5 pass types) to reduce validation errors
- In shortage mode (`isShortage: true`), siyurim requirement is relaxed and rest cap is removed (fairness enforced by balance check instead)

### Shortage Mode Station Logic

| gateDown | cicoDown | Siyurim hours | Active stations |
|----------|----------|-----------------|-----------------|
| false | false | 07, 10–14 | all |
| true | false | 07, 10–14 | no שוער |
| false | true | 07, 10–14 | no CICO |
| true | true | all 8 hours | Lenel + Bosh only |

### Name Display: Two Functions

- `guardDisplayName(g, i, total)` — returns full name; used in the attendance report
- `guardFirstName(g, i, allGuards)` — returns first name only for the schedule table; disambiguates duplicate first names by appending last-name initial: `עידן י.` / `עידן מ.`

### State and Storage (`localStorage`)

- `mgr_profile_v1` — `{ name, role }` of the shift's אחמ"ש. Key predates v2; do not rename
- `mgr_state_v2` — everything else: team, armed guards, schedule (`plan`), `date`, theme, message template, roster
- `sessionStorage` `mgr_auth_v1` — PIN passed; resets on tab close. The PIN is a convenience lock, visible in source

### Shift Date

From 16:00 Israel time (`CUTOFF_HOUR`) the schedule is for tomorrow; the user can switch today/tomorrow. `rollToToday` clears the schedule, כפולה and חוסר when a new shift day starts, and keeps names.

### Attendance Report

Profile is always #1, then active guards, then the two חמושים (blank line when unnamed). תקן auto-sets by shortage mode. Armed guards are not in the schedule; their names also fill `{חמושים}` in the WhatsApp message.

### Shared Name List

**This repository is public: never commit real names or codes.** Names live in Upstash Redis behind `api/roster.js`. `TEAM_CODE` reads, `ADMIN_CODE` also publishes (both 8+ characters, different). Without these environment variables and the database the API returns 503 and the app falls back to a list kept on the phone.

## Testing

### Jest (primary — `npm test`)

`src/__tests__/scheduling.test.js` — **73 tests**, organised into five suites:

| Suite | Tests | What is verified |
|-------|-------|-----------------|
| `cicoLimit` | 10 | CICO cap per guard level, deficit math, achmash |
| `validateSched` | 7 | Error detection: duplicates, CICO-no-break, >3 consec, double rules |
| `generate — normal` | 17 | All standard 5-guard compositions (mirrors `test-scenarios.mjs`) |
| `generate — doubles` | 23 | 1–5 כפולה in all compositions + no-duplicate assertions (mirrors `test-doubles.mjs`) |
| `generate — shortage` | 16 | All חוסר cfg combinations + station-presence assertions (mirrors `test-shortage.mjs`) |

Setup files (required once after fresh clone):
- `babel.config.cjs` — transforms ESM + JSX → CJS for Jest
- `jest.config.cjs` — `testEnvironment: node`, `transform: babel-jest`

`shift.test.js` covers dates, texts and roster parsing; `rosterApi.test.js` covers `api/roster.js` with a fake database.

### Standalone Node scripts (secondary)

`test-scenarios.mjs`, `test-shortage.mjs`, `test-doubles.mjs` contain **copied** versions of the scheduling logic and run directly with `node`. They are useful for rapid algorithm iteration without a browser or Jest install.

> ⚠️ When the algorithm in `scheduling.js` changes, these copies may become stale. Always keep them in sync and verify with `npm test` as the authoritative check.

## Key Domain Constants

```js
// Stations
SL = { cico, lenel, bosh, break, siyurim, shaar }
REST = new Set(["break", "siyurim", "shaar"])  // non-active stations
```

## Styling Notes

- Plain CSS in `src/styles.css`; light/dark tokens under `:root[data-m=light|dark]`, station colors are `.st-<station>`
- RTL Hebrew UI. Wrap time ranges with `ltr()` or `<Time>` so they read 07:00–15:00
- iOS zoom prevention: inputs, selects and textareas keep `font-size: 16px`
- `.safe` keeps the iOS status-bar strip dark because installed apps draw white text there
