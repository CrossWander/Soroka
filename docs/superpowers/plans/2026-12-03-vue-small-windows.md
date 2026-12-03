# The Small Windows on Vue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The seven small windows still in `ui/` (guide, reactions, screen picker, sign-in card, strip, call card, compact call window) are rebuilt one to one in Vue on the stage-1 foundation, with every channel they use typed.

**Architecture:** one Vite page per window, `web/<name>/`, loaded by main with `built(name)`; the windows themselves (sizes, places, transparency) do not change. Each window's channel and event types go into `src/shared/windows.ts`. Parity is proven per window: its `test/ui/` checks and screenshots run on the old page first, then on the new one. At the user's request the windows are built in parallel, one agent per window in a git worktree of its own, on shared groundwork committed first (Task 0); their commits are then put on `master` one by one.

**Tech Stack:** as stages 1–2: Electron 45.3, TypeScript 7 (main), Vue 3.5 + Vite 8 (pages), vue-tsc on TS 6 (`npm run check`), Vitest, offscreen Electron checks (`npm run test:ui`).

**Spec:** `docs/superpowers/specs/2026-12-03-vue-small-windows-design.md`

## Global Constraints

- **No visible change:** each window in light and dark, at the size main gives it; the guide's framed band (`html.framed`) as today.
- **CSP:** `default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'`, plus today's `img-src` per page: reactions `data: https://teams.public.onecdn.static.microsoft`, screen picker `data:`, strip `data:`. No `v-html`: Teams' texts are text only.
- **Events at load:** a page listens to the events main sends as it loads (`ring`, `signin`, `mini`, `strip`) before it awaits anything, as `web/summary/preset.ts`.
- **Main's windows unchanged:** only the file each loads (`built(name)` in place of `ui('<name>.html')`); `ui()` and `ui/i18n.js` stay for the toast.
- **Public repo, commits:** English, no co-author line, one per task. No company or project names.
- **Nothing in the user's way:** checks run offscreen; the from-source Soroka restarts only when its window has been hidden 60 s.
- **Verification:** `npx tsc -p . --noEmit`, `npm run check`, `npm test`, `npm run test:ui` (every page's checks), screenshots old = new.

## Review Focus

- **An event main sends as the page loads** (`ring`, `signin`). Expected: the card shows it. Checks `call.atLoad`, `signin.atLoad` (the stub emits it on `load`, as it does the summary preset).
- **Teams' texts with markup** (`<img src=x onerror=…>` as a caller's name, a Teams button label, a window name, a chat title). Expected: shown literally. Checks `call.text`, `mini.text`, `share.text`, `react.text`.
- **A guide switch that fails to save** (`settings:set` throws). Expected: the field marked invalid, the error in the status line, the switch back at the stored value. Check `guide.saveFails`.
- **Reactions offline** (Teams' pictures do not load). Expected: the glyph in their place. Check `react.offline`; reactions' screenshots run with the network blocked.
- **The compact window folded by the user, then a `mini` event.** Expected: it stays folded (only the first event's `folded` applies) and every fold resizes the window (`mini:size` with the new box). Check `mini.fold`.

---

### Task 0: Groundwork for the windows in parallel

So that seven agents never edit the same file: every channel and event of the seven windows typed at once (`src/shared/windows.ts`, `src/shared/ipc.ts`; `guide:sample` dropped); `vite.config.mts` takes every `web/<page>/index.html`; `npm run test:ui` runs `test/ui/<page>.cjs` for every page (`test/ui/all.cjs`); the stub answers any channel from `answers` in the check's overrides and sends `atLoad` events on load; `shots.cjs` takes a page's states from `test/ui/<page>.shots.cjs`; each harness run has its own profile and no network.

Every window task has the same steps; each task names only what is its own. Shared files (`src/shared/*`, `src/preload.ts`, `vite.config.mts`, `package.json`, `test/ui/lib.cjs`, `stub-*.cjs`, `shots.cjs`, `fixture.json`) are not edited by a window task: its data goes into its own check file's overrides.

1. Write `test/ui/<name>.cjs` (as `drafts.cjs`: `run(page, ready, make)`), its data in `load(at, over)` overrides (`answers`, `atLoad`, `slow`, `fail`).
2. Run it on the old page (`electron test/ui/<name>.cjs ui/<name>.html`). Expected: all PASS. A check that cannot pass on the old page is a wrong check: fix it.
3. `shots.cjs <name> ui/<name>.html <scratch>/before`, the window's size and states in `test/ui/<name>.shots.cjs`.
4. Build `web/<name>/` (`index.html`, `main.ts`, `App.vue`, its CSS) on the types of Task 0; main loads `built('<name>')`; delete the old page.
5. Run the checks on `dist/ui/<name>/index.html`: all PASS; screenshots equal `before/` (`compare.cjs`).
6. All four verification commands clean.
7. Commit: "Soroka: the <window> on Vue — same look and behaviour".

### Task 1: The guide

**Files:** `web/guide/*`, `test/ui/guide.cjs`; modify `src/main.ts` (`showSettings`: `built('guide')`), `src/guide.ts`, `src/preload.ts`, `src/shared/ipc.ts`; delete `ui/guide.html`, `ui/frame.js`.

**Interfaces:**
- `guide:get: () => GuideState` — `{ ai: { ready: boolean; name: string }; aiOff: boolean; jiraUrl: string; quietFrom: string; quietTo: string; remindAfter: string; digestAt: string }`; `guide:close: (to?: 'settings' | 'ai') => unknown`; `guide:where: () => unknown`.
- `guide:sample` goes from the contract and the preload: no page calls it (the sample card comes from the button in Teams, `guide.ts` `act === 'sample'`).

- [ ] Checks: steps 1→2→3→4 with the AI on and ready, 1→2→4 without; `?at=` starts at that step; «Сорока · 1 з 4» and the dots; each switch saves today's patch (`aiOff`, `quietFrom/To` 19:00–09:00, `remindAfter` 240, `digestAt` 18:00); the Jira switch on without an address focuses the field and stays off; an address saved on change; `saveFails`; ✕, «Пропустити» and Escape → `guide:close()`, «Налаштування» → `guide:close('settings')`, «як підключити» → `guide:close('ai')`, step 3's main button → `guide:where`.
- [ ] Shots: steps 1–4, step 2 with the AI found and without, framed and not, light and dark.
- [ ] The page uses `web/shared/styles.css` where its rules are the guide's, its own CSS where they differ (the switch a size larger); `web/shared/frame.ts` for the band.

### Task 2: Reactions

**Files:** `web/react/*` (`reactions.ts`: the data of `ui/reactions.js`, typed `[category: string, tab: number, items: [id: string, glyph: string, label: string][]][]`), `test/ui/react.cjs`; modify `src/main.ts` (`showReactions`); delete `ui/react.html`, `ui/reactions.js`.

**Interfaces:** `react:get: (n: string) => { title: string; recent: string[] }`; `react:pick: (n: string, id: string, tab: number, quiet?: boolean) => unknown` (the toast calls it too).

- [ ] Checks: the title; the quick row (Teams' six, then the recent ones, at most 18); a category's button shows its set; search by Teams' label and by id (at most 300); a pick → `react:pick(n, id, tab)`, a second click while busy does nothing, a failure shows its error; ✕ and Escape close the window; `offline`; `text`.
- [ ] The harness blocks the network for this page (the session's `webRequest`), so the pictures fail the same way on both pages.
- [ ] Shots: the first category, a search, an error.

### Task 3: The screen picker

**Files:** `web/share/*`, `test/ui/share.cjs`; modify `src/calls.ts` (`share.html`); delete `ui/share.html`.

**Interfaces:** `share:sources: () => ShareSource[]` — `{ id: string; name: string; thumb: string; screen: boolean }`; `share:pick: (id: string) => unknown`.

- [ ] Checks: «Весь екран» for one screen, «Екран 1»/«Екран 2» for two; windows by their names; the first screen chosen and focused, «Показати» on; a click chooses, «Показати» → `share:pick(id)`, a double click too; «Скасувати» and Escape close; `text`.
- [ ] Shots: one screen and windows, two screens.

### Task 4: The sign-in card

**Files:** `web/signin/*`, `test/ui/signin.cjs`; modify `src/signin.ts`; delete `ui/signin.html`.

**Interfaces:** event `signin: 'ask' | 'wait' | 'done'`; `signin:act: (name: 'go' | 'later' | 'show') => unknown`; `signin:size: (height: number) => unknown`.

- [ ] Checks: each state's title, text and buttons; buttons → `signin:act(name)`, ✕ → `later`; `done` without ✕, buttons and tip; `signin:size` with the card's height + 32 after each state; the card slides up once; `atLoad`.
- [ ] Shots: ask, wait, done.

### Task 5: The strip

**Files:** `web/strip/*`, `test/ui/strip.cjs`; modify `src/main.ts` (`teamsWin.loadFile`: `built('strip')` with the `icon` query); delete `ui/strip.html`.

**Interfaces:** `strip:get: () => StripState` and event `strip: StripState` — `{ badge: Badge; busy: string; note: string; active: boolean; panel: boolean; settings: boolean; covered: boolean }`; `strip:act: (name: string) => unknown`; `strip:controls: (width: number) => unknown`; `strip:covered: () => unknown`.

- [ ] Checks: the badge red with a count, `9+`, a dot, none; ▤ and ⚙ `aria-pressed` from `panel`/`settings`; the status line busy or the note; ▤/⚙ → `strip:act`; `covered` turning true → `strip:covered` once, after two frames; inactive dims it. (`windowControlsOverlay` is not there offscreen: measuring is left to the live check.)
- [ ] Shots: badge forms, busy, inactive, light and dark.

### Task 6: The call card

**Files:** `web/call/*`, `test/ui/call.cjs`; modify `src/calls.ts` (`showRing`); delete `ui/call.html`.

**Interfaces:** event `ring: RingView | null` — what `ringView()` returns: `{ kind: 'call' | 'meeting'; title: string; message: string; live: boolean; buttons: { label: string; reject?: boolean }[] }` (take the exact type from `calls.ts`); `ring:click: (i: number) => unknown`; `ring:dismiss: () => unknown`; `ring:size: (height: number) => unknown`.

- [ ] Checks: the order video, accept/join, decline, Teams' others; a meeting no longer live shows «Приєднатися» only; initials, 📅 for a meeting; a click disables every button and calls `ring:click(i)` with Teams' index; a failure enables them and shows the error; ✕ → `ring:dismiss`; `ring:size` with the card's height + 32; `atLoad`; `text`.
- [ ] Shots: a call, a live meeting, a meeting gone, an error.

### Task 7: The compact call window

**Files:** `web/mini/*`, `test/ui/mini.cjs`; modify `src/calls.ts` (`mini.html`); delete `ui/mini.html`.

**Interfaces:** event `mini: MiniView` — what `calls.ts` sends (`{ ...v, title, since, folded }`; take the exact type from there); `mini:act: (what: 'mic' | 'video' | 'hand' | 'roster' | 'leave' | 'fold' | 'unfold' | 'expand') => unknown`; `mini:size: (width: number, height: number) => unknown`.

- [ ] Checks: the first line «title · N people · clock» with a speaker, the second the speaker with the dots; without one, the meeting; mic/video off, hand on, the count; every button → `mini:act`; `fold`; `text`.
- [ ] Shots: speaking, not speaking, mic off, folded bar (the clock frozen: `since` and `Date.now` fixed in the harness).

### Task 8: Live and packaged

- [ ] Restart the from-source Soroka (hidden 60 s). The user opens the guide (tray), reactions (😊 on a card) and, when they come, the sign-in card, a call card, the compact window and the screen picker; `soroka.log` has no error.
- [ ] `npm run dist`; the user runs `release\win-unpacked\Soroka.exe` (after quitting the from-source one): the guide and reactions open from `app.asar`.
