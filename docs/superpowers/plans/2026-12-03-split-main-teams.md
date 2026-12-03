# Splitting main.ts and teams.ts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `src/teams.ts` and `src/main.ts` split into files by what they do (wave 1 of the spec), with no behaviour change; main.ts at ~760 lines.

**Architecture:** pure moves, one module per commit, each compiling. Two lanes side by side in worktrees of their own: teams (T1-T4, branch `split-teams`) and main (M0a-M5, branch `split-main`), both from `master`. Then the main lane is rebased onto the teams lane with every commit compiled and tested on the way, reviewed whole, and put on `master`.

**Tech Stack:** Electron 45.3, TypeScript 7 (`npx tsc`, CommonJS emit), Vitest; TypeScript 6 with its JS API in `tools/vue-check/node_modules/typescript` for the emit check.

**Spec:** `docs/superpowers/specs/2026-12-03-split-main-teams-design.md` (its §2 says what moves where, §3 the steps and their risks, §0 the three traps).

## Global Constraints

- **No behaviour change.** A move keeps every statement; the only new code is the spec's seams: `dropVeil()` (T3), `reloadIfNeeded()` and `activityNow()` (M5), and the import/export plumbing.
- **In-page code stays self-contained** (spec §0.3): no name used inside a function passed to `run`/`storeRun`/`waitFor`/`runOn` (or any other function serialized into the page) may become an import of the new file.
- **No load-time read through a cycle** (spec §0.2): no top-level statement of a moved block reads or calls an import from `main` or another module in a cycle. `PLAIN` needs `APP_ICON` from base (M0a before M1).
- **Every commit:** `npx tsc -p . --noEmit` clean, `npx vitest run` green, the emit check (Task 0) shows only the step's expected differences, comment pointers to the moved names fixed (`grep -rn "main.ts <name>\|src/main.ts <name>\|teams.<name>" src web test`).
- **Commits:** English, `Soroka: …`, no co-author line, one module per commit. No company or project names.
- **Nothing in the user's way:** never start the app, never touch `%APPDATA%\Soroka`, never stop an electron process; worktrees only, never the repo whose `dist/` the user's app loads.
- **No drive-by:** no renames, reformatting or fixes the spec does not name; a problem seen on the way goes in the report.

## Review Focus

- **A name inside in-page code that became an import** (T1-T4): Teams' page throws `x_1 is not defined` at run time only. The emit check's in-page report must be empty for every new teams file.
- **A load-time read through a cycle** (M0a, M1, M3): `PLAIN.icon` undefined, `cleanHandoff()` running before base is ready. Check every moved top-level statement.
- **`veiling` across T3's seam:** a ring click while a history read is veiled must still drop the veil before the click.
- **tick's try/finally after M5:** `reloadIfNeeded()` returning true must still run `finally { ticking = false; … }`; `again` keeps its meaning.
- **Listener order and IPC registration** (M1, M3, M4): `app.on(...)` and `handle(...)` calls now run while main's imports load; a handler registered twice throws at start. No channel may be lost or doubled (compare the list of `handle(`/`ipcMain.on(` channels before and after).

---

### Task 0: The emit check

**Files:** create `tools/emit-check.cjs` (not shipped: outside `build.files`).

- [ ] `node tools/emit-check.cjs <beforeDir> <afterDir>` compares two `npx tsc -p . --outDir <dir>` emits of the whole `src/`:
  - parses every `.js` with the TypeScript 6 JS API (`tools/vue-check/node_modules/typescript`);
  - collects every top-level function, class and variable statement and every `handle(...)`/`ipcMain.on(...)`/`app.on(...)` call, normalized: `(0, x_1.name)` → `name`, `x_1.name` → `name`, `exports.name` → `name`, `exports.name = name;` and `Object.defineProperty(exports, …)` plumbing dropped, whitespace collapsed;
  - prints what is only before and what is only after (as multisets), then **in-page**: for every function expression passed as an argument to `run`, `storeRun`, `waitFor`, `runOn`, or interpolated into a template literal as `${fn}`, any `\w+_\d+\.` inside its text, in the after emit.
  - exit 0 when nothing differs and the in-page report is empty, else 1.
- [ ] Self-test: emit `master`, move one function between two files in a scratch copy, emit again: the check reports nothing but the plumbing; break an in-page body (reference an import) and it reports it. Commit: "Soroka: a check that a move between files changed no code".

### Task T1: `teamsSend.ts`

Spec §2.1 row teamsSend, §3 T1. Exports the core's primitives listed there; `BOX` moves up next to `OUT`.
- [ ] Emit check: only plumbing. tsc, vitest. Commit: "Soroka: teams — what writes into the chats in teamsSend.ts".

### Task T2: `teamsUi.ts`

Spec §2.1 row teamsUi, §3 T2 (with the guide bubbles and `pickHint`).
- [ ] Emit check: only plumbing; in-page report empty (`watchUi` is 115 lines of in-page code). Commit: "Soroka: teams — Soroka's own look inside Teams in teamsUi.ts".

### Task T3: `teamsCalls.ts` and `dropVeil`

Spec §2.1 row teamsCalls and The seam, §3 T3.
- [ ] Emit check: plumbing plus `dropVeil` (new) and `ringClick`'s body (`await dropVeil()` for the two statements). Commit: "Soroka: teams — calls in teamsCalls.ts".

### Task T4: `teamsJira.ts`

Spec §2.1 row teamsJira, §3 T4.
- [ ] Emit check: only plumbing; in-page report empty (`CSS`, `Range`, `Highlight` stay page globals). Commit: "Soroka: teams — Jira in the page in teamsJira.ts".

### Tasks M0a, M0b, M0c

Spec §2.2 rows base/handoff/icon, §3 M0a-M0c.
- [ ] M0a: `preload`, `image`, `APP_ICON`, `APP_ICON_URL` → base.ts; importers retarget; calls imports `TEAMS_PAGE` from teams. Commit: "Soroka: the app's icon and preload in base.ts".
- [ ] M0b: `marksOf` → handoff.ts. Commit: "Soroka: marksOf beside the marks in handoff.ts".
- [ ] M0c: `pickPicture` → icon.ts on `TAIL`/`BODY`/`WING`/`BEAK`. The data URL it makes must be byte-identical: compare old and new output once (a vitest test is fine if icon.ts is electron-free; else a one-off script, result in the report). Emit check: `pickPicture`'s body differs (by design), nothing else. Commit: "Soroka: the empty-chat picture drawn from the icon's own shapes".

### Task M1: `session.ts`

Spec §2.2 row session, §3 M1. `teamsSession()` called at the same point in `createTeamsWindow`.
- [ ] Emit check: plumbing and `teamsSession`'s wrapper only; the `app.on` list unchanged. Commit: "Soroka: what web pages may do in session.ts".

### Task M2: `memory.ts`

- [ ] Spec §2.2 row memory. Commit: "Soroka: the page's memory in memory.ts".

### Task M3: `agentuse.ts`

- [ ] Spec §2.2 row agentuse; `cleanHandoff()` runs at agentuse's load. The `handle` list unchanged. Commit: "Soroka: the hand-off to agents in agentuse.ts".

### Task M4: `drafts.ts`

- [ ] Spec §2.2 row drafts, §3 M4 (the largest IPC move). The `handle` list unchanged. Commit: "Soroka: what a card can do in drafts.ts".

### Task M5: `watcher.ts` with `reloadIfNeeded` and `activityNow`

- [ ] Spec §2.2 row watcher and The two seams, §3 M5. Emit check: plumbing, the two seams, `tick` (the call), `watch` (the call). Commit: "Soroka: the watcher in watcher.ts".

### Task I: Integration

- [ ] Rebase `split-main` onto `split-teams`, each commit compiled and tested: `git rebase split-teams --exec "npx tsc -p . --noEmit && npx vitest run"`; conflicts are import lines and moved code now importing from a `teams*` file. Emit check of the whole range (master → head): only the seams and plumbing. `npm run check`, `npm run test:ui`. main.ts at ~760 lines.
- [ ] Final review of the whole range against this plan's Review Focus. Then onto `master`; the user's live session runs the check lists of spec §3.
