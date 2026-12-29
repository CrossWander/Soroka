# The call window made by Teams itself: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a call opens, changes and closes in a window Teams asks for itself, the chats stay in the main window, and the present way takes over when Teams' mode does not hold.

**Architecture:** a two-line preload runs a script of `src/callMode.ts` before Teams' own: it turns Teams' multi-window mode on and hides picture-in-picture from the main page. Teams then asks for a window by `window.open('about:blank…')`; `src/callWindow.ts` puts it into a window of Soroka's and follows its life. What both ways need is taken out of `popOutCall` once (`dress` in `src/calls.ts`). A pure `nextStep` decides when a call with no window goes to the plate's button and then to the old way.

**Tech Stack:** Electron 45, TypeScript, vitest; the UI checks in `test/ui`.

**Spec:** `docs/superpowers/specs/2026-12-29-call-window-teams-own-design.md`

## Global Constraints

- No request to Microsoft's services and no token of Teams' used by Soroka; Teams' own client in its page is asked only.
- The log holds states, counts and ms: no names, titles or addresses.
- `tmp.settings` is merged, never overwritten; ours are taken out once Teams has started.
- A load of the Teams page never happens while a call is in it.
- The old way stays whole behind the new one: its tests stay as they are and green.
- Texts in `src/i18n.ts` in Ukrainian, English, Russian. No real names in tests.
- English commits, by path, no `Co-Authored-By`.

## Review Focus

- **Teams' data does not answer** (its inner names changed): the window still closes after the call, by its own page.
- **The join screen left open for minutes, then closed by ✕:** nothing is hung up, no entry of a call, no reload waits for ever.
- **A second window while the first call is on hold:** closing the second gives the pill, the keys and the compact view back to the first.
- **The Teams page crashes in a call:** its windows go and the page loads again.
- **The switch turned off in the middle of a call:** the call stays, the change waits for its end.

---

### Task 1: One rule for «a call is on»

**Files:** Modify `src/teamsClient.ts`, `src/teamsCalls.ts`, `src/pageLoad.ts`, `src/signin.ts`, `src/main.ts`, `src/teamsWindow.ts`, `src/watcher.ts`, `src/presence.ts`, `src/i18n.ts`. Test `test/teamsClient.test.ts`, `test/pageLoad.test.ts`.

**Interfaces produced:**
- `operation(...)` with `fields: []` gives a field with no selection (`windowingMode` is a plain value).
- `teamsCalls.callStates(): Promise<number[] | null>`: the states of `getAllCalls` in the main page, those of 6 and 7 left out; null: Teams did not answer.
- `pageLoad.callHere(): Promise<boolean>`: a call in the chats' page: a call window of Teams' own open (`ownCalls()`, Task 4; till then `false`), its call screen in the page, or `callStates()` not empty.
- `pageLoad.calling()`: a ring, a sound, or `callHere()`.
- `pageLoad.whenFree(who: string, load: () => void): Promise<void>`: at once, or once the call is over, one per `who`, with the line `teams page: load waits, a call is on (<who>)`.
- `pageLoad.callOver(): void`: runs what waited, then `linkReady()`.

- [ ] Tests first: `callStates` maps the answer and gives null on a failure; `connect` with a call here loads nothing and leaves the page to load once hidden; `refresh` with a call here shows the card `toast.noReload` and loads nothing; `whenFree` runs at once with no call, waits with one, the newest of two with the same name runs once at `callOver`.
- [ ] Run them: they fail for the missing functions.
- [ ] `connect()` starts with the check (`stale = true` when held); `refresh()` with the card; `loadTeams()` in `signin.ts` and `applyTeamsLanguage()` in `main.ts` go through `whenFree`; the hide's `trimMemory`/`trimRam`, the tick's `trimRam` and `presence.ts`' two setters ask `callHere()` first.
- [ ] Text `toast.noReload`: «Під час дзвінка Teams не перезавантажується», "Teams does not reload during a call", «Во время звонка Teams не перезагружается».
- [ ] All tests green; commit "A Teams page with a call in it is never loaded again, whoever asks".

### Task 2: What both ways need, taken out of `popOutCall`

**Files:** Modify `src/calls.ts`, `src/teamsCalls.ts`. Test `test/callWindow.test.ts` (unchanged but for the mocks' new arguments), `test/callTimes.test.ts`.

**Interfaces produced** (in `src/calls.ts`):
- `callArea(): { x?: number; y?: number; width: number; height: number }`: the kept place, clamped as now.
- `dress(win: BaseWindow, page: WebContents, o: { since: number; peers: WebContents; cut: () => { left: number; top: number }; trace: (what: string) => void }): Dressed`, where `Dressed = { hands: { key: number; click: number; pointer: number }; over: boolean; record(): void; done(): void; named(): string }`. It sets `callWin`, `callPage`, `callSince`, the two switches back to off, and gives the window its protection, red dot, keys, compact view, name and entry of the day, the weak network's look, the traffic line and the share list. At the window's `closed` it takes all of it back, and gives the earlier call its place if its window is still open.
- `setJoined(at: number)`, `setGone(gone: boolean)`: the pill's start and end.
- `teamsCalls.callIn(peers, stage = peers)`: the streams from the one page, the shared screen's tile from the other.
- `teamsCalls.othersPlaque`: the click through `w[binding] ?? w.opener?.[binding]`.
- `callName` knows the join screen's title («Присоединение к собранию | …»).

- [ ] Test first: `callName('(2) Присоединение к собранию | Daily | Microsoft Teams')` is `Daily`; `callIn` with two pages.
- [ ] Move the code, `popOutCall` calling `dress`. No behaviour of the old way changes: `test/callWindow.test.ts` passes as it is.
- [ ] Commit "The call window's parts both ways need, in one place".

### Task 3: Teams' mode

**Files:** Create `src/callMode.ts`, `src/teamsPreload.ts`, `test/callMode.test.ts`. Modify `src/teamsWindow.ts`, `src/teams.ts` (`NO_PIP` goes), `src/teamsClient.ts` (`Services.core`), `src/pageLoad.ts` (`watch`), `src/shared/settings.ts`, `web/settings/sections.ts`, `src/i18n.ts`, `src/main.ts`, `test/settings.test.ts`, `test/ui/fixture.json`.

**Interfaces produced** (in `src/callMode.ts`):
- `START: (arg: { on: boolean; ours: typeof OURS }) => void`, run in the page before Teams' scripts: nothing outside Teams' hosts or in a frame; picture-in-picture taken from `window`; ours merged into `tmp.settings`, or taken out when off.
- `modeOn(): boolean`: the setting `teamsCallWindow` and fewer than two calls in a row without a window.
- `missed(): void`, `came(): void`: count them.
- `settled(): Promise<void>`: after each load: waits up to 30 s for Teams' settings to be there, takes ours out, reads whether the mode holds, logs `call window: mode on` or `call window: mode off: <why>`.
- `modeHolds(): boolean`: what `settled` found; false until then.
- `src/teamsPreload.ts`: `void webFrame.executeJavaScript(ipcRenderer.sendSync('teams:start'))`.

- [ ] Tests first, `START` run over a made-up `window`: a value of Teams' own under the same key and in the same section stays; ours go in, and off takes them out and drops the empty key; broken JSON is replaced; a sign-in page is untouched; `documentPictureInPicture` gone from `window`. `modeOn` after one miss, two misses, a miss and a success.
- [ ] Implement. The setting: `teamsCallWindow: on(true, …)` in «Calls», «Вікно дзвінка від Teams», note «Teams сам відкриває вікно дзвінка, чати лишаються в головному вікні»; a change loads the page again through `whenFree('the setting', …)`.
- [ ] Commit "Teams' own mode for a call's window, turned on before Teams starts and never left in its storage".

### Task 4: The window Teams asks for

**Files:** Create `src/callWindow.ts`, `test/ownCall.test.ts`, `test/ui/callwindow.mts`. Modify `src/session.ts`, `src/teamsWindow.ts`, `src/pageLoad.ts`, `src/calls.ts`.

**Interfaces produced** (in `src/callWindow.ts`):
- `takeWindow(): Electron.WindowOpenHandlerResponse`: `session.ts` `openWindow(wc, details)` gives it an address that starts with `about:blank`, asked by the main Teams page while `modeOn()`; any other `about:` stays refused.
- `ownWindow(wc): boolean`: a window let in so; `session.ts` gives it Teams' permissions when it asks by `about:blank…`.
- `ownCalls(): number`: call windows open.
- `life(prev: Life, seen: Seen, now: number): Life`, pure. `Seen = { calls: number[] | null; hangup: boolean; join: boolean; settled: boolean }`; `Life = { joinedAt: number; overAt: number; close: boolean }`. Joined: the hang-up button with a call of state 3, 4 or 5, or with no answer from Teams. Over: joined, no hang-up button, no join screen. Close: over for 10 s with the network settled.
- [ ] Tests first for `life`: the join screen for an hour closes nothing; the lobby (10) is not joined; joined, then gone, closes 10 s later and not before; the button back within 10 s takes the end back; no network holds the close; no answer from Teams (null) works by the button alone.
- [ ] Tests for the window with Electron made up (the harness of `test/callWindow.test.ts`): `callWin` is it, the pill from the join and gone with the call, an entry of the day after a minute, none for a join screen closed; two windows, the second closed, the first's again; the Teams page crashed closes it; `callOver` called once per end.
- [ ] Implement: the window hidden until its kind is known, looked for every 50 ms up to 3 s (`callStates` or the page: the join screen or the hang-up button); then `dress`, or a plain window. `setBackgroundThrottling(false)`. Closing: ✕ and the compact view's «Leave» press Teams' own hang-up in it, then close its page. While quitting: the same, 1 s at most.
- [ ] `test/ui/callwindow.mts`: a page that opens `about:blank?x=1` as Teams does, put into Soroka's window with the built `callWindow`: closed from both sides, full screen, its page crashed.
- [ ] Commit "Teams' own call window in a window of Soroka's".

### Task 5: Which way a call goes

**Files:** Modify `src/callWindow.ts`, `src/calls.ts`, `src/teamsWindow.ts`, `src/i18n.ts`. Test `test/ownCall.test.ts`, `test/callWindow.test.ts`.

**Interfaces produced:**
- `nextStep(s: { alone: boolean; aloneAt: number; pressedAt: number; now: number }): 'wait' | 'plate' | 'old' | 'done'`, pure. `alone`: Teams has more calls than windows. 2 s alone: the plate. 2 s after the press: the old way.
- `expectCall(why: string, before?: LeftOff): Promise<void>`: looks every 250 ms for up to 15 s, one at a time.

- [ ] Tests first for `nextStep` (a late window is `done`; no call at all waits; no plate goes the old way after the same 2 s) and for `expectCall`: the window came: `call window: Teams' own, <ms>`, the chat of `before` given back; none came: `popOutCall` once, `missed()`; after two the mode is off.
- [ ] Implement. `onCall` from the main page, the ring's «Accept» and «Join», a press in the Teams page (3 s on, once) call `expectCall` while `modeHolds()`; the old calls stay in the other branch. A ring's button is pressed in the main page while the call window is Teams' own. After an old-way call taken in the mode the page is not adopted: `own` in `popOutCall`'s `leave` is false then.
- [ ] Motion: `main` with the main window up grows out of its bounds to the kept place (`playMotion('button', …)`), the main window stays; the text becomes «З головного вікна», "From the main window", «Из главного окна».
- [ ] Commit "A call goes to Teams' own window, and the old way when none comes".

### Task 6: Proof and hand-over

- [ ] The whole app with a profile of its own over the user's trial sign-in, the statuses, the AI and the cards off: a solo meeting from the calendar, «Join» in its chat, both buttons, the compact view, F5 in the call, «Leave», ✕, the switch off (the old way).
- [ ] A fresh reviewer over the whole range; its findings fixed.
- [ ] `CONTRIBUTING.md`: `callMode.ts`, `callWindow.ts`, `teamsPreload.ts` in the map of files. The installer's check of the bundle: the three new files.
