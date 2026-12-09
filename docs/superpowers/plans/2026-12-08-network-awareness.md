# Network Awareness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Soroka knows whether there is a network, leaves the Teams page alone while there is none, catches up once it is back, and shows it quietly in the tray and the header.

**Architecture:** A pure state machine (`src/netState.ts`, no Electron) decides offline / settling / settled and when to catch up; a thin Electron module (`src/network.ts`) polls `net.isOnline()` every 5 s, hears wakes, logs, and calls hooks. `main.ts`, `watcher.ts` and `calls.ts` consult it before they touch the page; the tray, the strip and Teams' header show it.

**Tech Stack:** Electron 45 main process, TypeScript, Vitest; Vue strip page; the header's DOM drawn by `teamsUi.ts` in Teams' page.

**Spec:** `docs/superpowers/specs/2026-12-08-network-awareness-design.md`

## Global Constraints

- Network state from `net.isOnline()` only, polled every 5 s. No requests to Microsoft or any other address.
- Settling: 30 s (`SETTLE = 30_000`) after the network comes back, and after a wake (`powerMonitor` `resume`).
- Catch-up only after an outage longer than 2 min (`LONG = 120_000`) or a wake, once, when settled.
- No popups and no sounds for the network. The card `toast.teamsOffline` goes.
- Text: `net.off` = uk «Немає зв’язку», en «No connection», ru «Нет связи».
- Log lines: `network: off`, `network: on after N s`, `network: catching up, the page loads again`, `network: catching up, the open chat again`.
- Commits only after the user's ok; English messages; no Co-Authored-By; by path (`git commit -m … -- <files>`).

Ruling (plan, refining the spec): the tray, the strip and the header show **offline** only, not settling; a card's send fails only while **offline**. Settling (30 s with the network back) guards reloads, the watcher's look, and the catch-up. A send 10 s after Wi-Fi returned works, and the UI shows the network as back.

## Review Focus

1. Wi-Fi blinking (off and on within seconds, repeatedly): no reload, no reopened chat; only `network: off/on` lines. Pinned in Task 1 (`a blink is no outage`).
2. A wake or a reconnect during a call: no reload (`calling()`), and the call window not closed while offline. Task 2 step 5 guards the end check; Task 2 step 6 the catch-up.
3. The user typing in the open chat when the catch-up comes: the chat is not reopened under their hands (a key or click in the last 30 s). Task 2 step 6.
4. Soroka started with no network: connect's loop keeps trying; when the network comes back the page loads at once (`reloadNow`), not after up to 5 min. Task 2 step 7.
5. `net.isOnline()` true with no real internet (a captive portal, a VPN down): treated as online, no crash, no loop. Non-goal; nothing to build.

---

### Task 1: The state machine

**Files:**
- Create: `src/netState.ts`
- Test: `test/network.test.ts`

**Interfaces:**
- Produces:
  - `type Net = { online: boolean; since: number; lostFor: number; woke: boolean }` — `since`: when `online` last changed or the last wake; `lostFor`: how long the last outage lasted (ms); `woke`: a wake not yet caught up.
  - `const SETTLE = 30_000`, `const LONG = 120_000`
  - `start(online: boolean, now: number): Net`
  - `observe(n: Net, online: boolean, now: number): Net` — same object back when nothing changed; going online sets `lostFor = now - n.since`.
  - `wake(n: Net, now: number): Net` — `since = now`, `woke = true`.
  - `settled(n: Net, now: number): boolean` — `n.online && now - n.since >= SETTLE`.
  - `catchUp(n: Net, now: number): boolean` — `settled(n, now) && (n.woke || n.lostFor > LONG)`.
  - `caughtUp(n: Net): Net` — `woke = false`, `lostFor = 0`.

- [ ] **Step 1: Write the failing tests** in `test/network.test.ts` (Vitest, imports `../src/netState`):
  - `offline is not settled, and back online settles after 30 s`: `start(true,0)` → `observe(…, false, 10_000)` → `settled` false at 10_000; `observe(…, true, 20_000)` → `settled` false at 49_999, true at 50_000.
  - `a wake settles again even when online`: `start(true,0)`, settled at 40_000; `wake(…, 40_000)` → `settled` false at 69_999, true at 70_000.
  - `a long outage catches up once`: off at 0, on at 150_000 (`lostFor` 150_000) → `catchUp` false at 170_000, true at 180_000; after `caughtUp` → false at 200_000.
  - `a blink is no outage`: off at 0, on at 5_000 → `catchUp` false at 60_000, `settled` true at 35_000.
  - `a wake catches up`: `start(true,0)`, `wake(…,100)` → `catchUp` true at 30_100.
  - `observe without a change keeps the state`: `observe(n, n.online, 999) === n`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/network.test.ts`
Expected: FAIL, cannot resolve `../src/netState`.

- [ ] **Step 3: Implement `src/netState.ts`** as specified in Interfaces. No imports.

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run test/network.test.ts`
Expected: 6 passed.

- [ ] **Step 5: Commit** (after the user's ok)

```bash
git add src/netState.ts test/network.test.ts
git commit -m "Network: its state, offline, settling for 30 s after it comes back or a wake, and when to catch up" -- src/netState.ts test/network.test.ts
```

### Task 2: Soroka waits for the network and catches up

**Files:**
- Create: `src/network.ts`
- Modify: `src/main.ts` (`inChat`, startup wiring), `src/watcher.ts` (`tick`), `src/calls.ts` (`onCall`'s end check), `src/i18n.ts`

**Interfaces:**
- Consumes: Task 1's `start`, `observe`, `wake`, `settled`, `catchUp`, `caughtUp`.
- Produces (from `src/network.ts`):
  - `online(): boolean`, `settledNow(): boolean`
  - `onNetChange(fn: () => void): void` — called when `online` flips
  - `onCatchUp(fn: () => void): void` — called once per catch-up
  - `startNetwork(): void` — begins the 5 s poll and the `resume` hook (after `app.whenReady`)

- [ ] **Step 1: `src/network.ts`.** Holds a `Net` from `start(net.isOnline(), Date.now())`. Every 5 s: `observe`; on a flip log `network: off` or `network: on after ${Math.round(lostFor / 1000)} s` and call the change hooks; then if `catchUp`, set `caughtUp` and call the catch-up hooks. `powerMonitor.on('resume')` → `wake`. Hooks are plain arrays; a hook's throw is logged (`network:`), not rethrown.

- [ ] **Step 2: i18n.** Add `'net.off': ['Немає зв’язку', 'No connection', 'Нет связи']` to `src/i18n.ts`.

- [ ] **Step 3: No reload, no look unsettled.** `tick()` (watcher.ts), after `if (status !== 'ready') return;`: `if (!settledNow()) return;`. This covers every reload: `reloadIfNeeded` (3-hour, low-memory, session lost) is called only from `tick`.

- [ ] **Step 4: No on-screen work offline.**
  - `inChat()` (main.ts), first line: `if (!online()) throw new Error(t('net.off'));` — a card's send or reaction then shows «Немає зв’язку» through the existing `d.error = errorText(err)`.

- [ ] **Step 5: A call's end waits for the network.** In `onCall` (calls.ts), the 10 s end check: when `!online()`, look again in 10 s instead of ending; the existing check runs once online.

- [ ] **Step 6: Catch-up** (main.ts, registered at startup with `onCatchUp`):
  - skip when `status !== 'ready'` or `await calling()`;
  - window not in use (`!windowInUse()`): log `network: catching up, the page loads again`, `await serial(() => connect(false))`;
  - in use, and no key or click in the page for 30 s (`Date.now() - touchedAt > 30_000`), and a chat is open (`teams.currentChatId()`): log `network: catching up, the open chat again`, `await serial(() => teams.openAt({ id, title: id }))`;
  - otherwise nothing (the user's hands are on it).

- [ ] **Step 7: Start offline, load at once when back.** Register with `onNetChange`: when `online()` and `connecting`, set `reloadNow = true` (connect's loop reloads at once, as for F5). Call `startNetwork()` where the app starts its timers (next to `startTimer()`).

- [ ] **Step 8: Verify**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run build && node tools/emit-check.cjs dist dist`
Expected: types clean, all tests pass (54), «0 problems».

- [ ] **Step 9: Commit** (after the user's ok)

```bash
git commit -m "Network: Soroka leaves the Teams page alone without it (no reload, no look, a send says no connection, a call's end waits) and catches up after a wake or an outage over 2 min" -- src/network.ts src/main.ts src/watcher.ts src/calls.ts src/i18n.ts
```

### Task 3: What the user sees

**Files:**
- Modify: `src/main.ts` (`refreshTray`, `stripState`, `pageUi`, `connect`), `src/teamsUi.ts` (`BarUi`, the ▤ mark, `UI_CSS`), `test/ui/strip.shots.cjs` (one state)

**Interfaces:**
- Consumes: Task 2's `online()`, `onNetChange()`; `t('net.off')`.
- Produces: `BarUi.offline: string` — '' online, else the tooltip text.

- [ ] **Step 1: Tray.** In `refreshTray()`: `look.grey` also when `!online()`; the tooltip's head is `t('net.off')` while offline (before the sign-in and status texts).

- [ ] **Step 2: Strip.** `stripState().note` is `t('net.off')` while offline, else as now.

- [ ] **Step 3: Header.** `pageUi().bar.offline = online() ? '' : t('net.off')`. In `teamsUi.ts` the ▤ mark: red badge first, then offline (`tb-off`, grey), then the spinner, then the purple dot; ▤'s tooltip is `b.offline || b.busy || b.tips.drafts`. CSS `.tb-btn .tb-off`: the geometry of `.tb-dot`, background `#8a8886`.

- [ ] **Step 4: Re-render on a flip.** Register `onNetChange(() => { refreshTray(); pushStrip(); })` (pushStrip pushes the page too).

- [ ] **Step 5: No offline card.** In `connect()` drop `told` and the `toast.teamsOffline` call; its local `offline()` and the 5-min reloads stay. Drop the now unused `toast.teamsOffline`/`toast.teamsOfflineText` keys from `src/i18n.ts`.

- [ ] **Step 6: Pictures.** Add the state `offline: at({ note: 'Немає зв’язку' })` to `test/ui/strip.shots.cjs`, run
`npx electron test/ui/shots.cjs strip dist/ui/strip/index.html <scratchpad>/shots-strip`, look at `light-900-offline.png` and `dark-420-offline.png`. The header's dot is in Teams' page: checked live (Task 4).

- [ ] **Step 7: Verify**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run build && node tools/emit-check.cjs dist dist && npm run test:ui`
Expected: all green, «every page passed».

- [ ] **Step 8: Commit** (after the user's ok, pictures first)

```bash
git commit -m "Network: shown quietly, the tray grey with «No connection», a grey dot on ▤ in Teams' header, the strip's note; no card for it" -- src/main.ts src/teamsUi.ts src/i18n.ts test/ui/strip.shots.cjs
```

### Task 4: Live check

- [ ] Build and install (`npm run dist`, the install script once the user quits Soroka from the tray).
- [ ] The user turns Wi-Fi off for ~3 min and on again with the window hidden: the log has `network: off`, `network: on after ~180 s`, then `network: catching up, the page loads again`; the tray was grey meanwhile.
- [ ] The same with the window open on a chat: the header's ▤ grey dot while off; `network: catching up, the open chat again; the page loads again once hidden` after it, and **a new message sent to that chat then shows in it** (the log line alone proves nothing); hiding the window then logs `reload: the network came back while it was in sight`.
- [ ] Wi-Fi off for 10 s: only `network: off` / `network: on after ~10 s`, nothing else.
- [ ] The next wake from sleep: `computer: awake`, no reload until 30 s after the network is back.
