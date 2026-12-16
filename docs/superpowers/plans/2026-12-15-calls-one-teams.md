# One Teams during a call Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** During a call Soroka holds one Teams (the call's), new-message cards still come from that page's own data, the chats page loads only when something needs it, and the call window comes and goes with an animation of its own.

**Architecture:**
- `teams.storeRun` reads Teams' IndexedDB in a page set by calls.ts (the call page) instead of the main one. A 10 s look in watcher.ts runs while `status === 'call'`, data only, through the same `scan` and cards.
- The 10 s auto-load of the chats page goes. The main window hides when the call takes its page, so Windows cannot hand it the focus that loaded the second Teams.
- Windows' own window animation is off for the call window. A transparent click-through overlay plays Soroka's motion, picked in the settings.

**Tech Stack:** Electron 45, TypeScript, Vue (settings), koffi (already a dependency), vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-calls-one-teams-design.md`

## Global Constraints

- In the call page a look reads data only: no DOM, no clicks, no views switched. Looks come at most every 10 s.
- Teams' IndexedDB is read only. No Microsoft API calls with the page's tokens.
- The log gets counts, ids and ms, never chat names or message texts.
- The call window looks and behaves as today, apart from how it opens and closes.
- The motions as approved in the demo on 2026-12-15:
  - «На месте главного окна»: the call window takes the main window's place, no motion; after the call the main window takes it back (2026-12-15, after the live look).
  - «Из кнопки, как в iOS»: open on a spring, damping 0.9, settles in ≤ 0.5 s, overshoot ≤ 2 %, corners 12 → 0 px; close: a 0.15 s fade.
  - «Из значка в трее, как в macOS»: open and close 0.35 s, ease-in-out, between the tray icon and the call window.
  - «Без анимации».
- The overlay is out of screenshots and of a shared screen (`setContentProtection(true)`), and never takes the mouse or the focus.
- UI copy in three languages, in i18n.ts order `[uk, en, ru]`.
- Commits after the user's ok, one per task, English messages, by path (`git add <files> && git commit -- <files>`), no `Co-Authored-By`. No version bump.

## Review Focus

1. The user minimizes the call window. With the main window hidden, nothing gets the focus, and no second Teams loads: no `connected` in the log. Live check 1.
2. A message comes while the call page cannot read its data, for example at the join. The store goes off once, `call watch: off, <why>` is logged once, and the cards come after the chats page loads. Live check 2 reads the log line.
3. The user opens the main window from the tray during the call. The chats page loads, and the looks go back to it (screen plus data). There is no double card for a message already carded: `state.seen` is shared. Live check 3.
4. The call ends while a look runs in its page. Nothing breaks: the chats page loads, and the cards come from it. Live check 4.
5. Windows' animations are off (Settings → Accessibility → Show animations), or Soroka is quitting. No motion plays, and the window opens and closes at once. Test `motionKind` (Task 3).

---

### Task 1: Cards during a call from the call page's own data

**Files:**
- Modify: `src/teams.ts:77-81` (`run`, `storeRun`)
- Modify: `src/storeMap.ts` (add `messageFrom`)
- Modify: `src/watcher.ts:170-273` (`scan`, `tick`), `:283-288` (`checkActivity`), `:343` (timer)
- Modify: `src/calls.ts:266-283` (popOutCall: set and clear the data page)
- Modify: `src/pageLoad.ts:106` (connect: back to the main page)
- Test: `test/callWatch.test.ts` (new)

**Interfaces:**
- Produces: `teams.readDataIn(page: WebContents | null): void`, `teams.dataPage(): WebContents | null` (null when unset or destroyed).
- Produces: `messageFrom(inData: boolean, focused: boolean, inCall: boolean): 'data' | 'wait' | 'screen'` in `src/storeMap.ts`.

- [ ] **Step 1: Write the failing test** `test/callWatch.test.ts`

```ts
import { expect, test } from 'vitest';
import { messageFrom } from '../src/storeMap';

// drafts mode: where a card reads its message (watcher.ts scan); in a call nothing opens on screen, it waits for the next look
test('a drafts card reads its message from the data, waits, or opens the chat on screen', () => {
  expect(messageFrom(true, false, false)).toBe('data');
  expect(messageFrom(true, true, true)).toBe('data');
  expect(messageFrom(false, true, false)).toBe('wait'); // not under the user's hands
  expect(messageFrom(false, false, true)).toBe('wait'); // in a call: the next look, 10 s on
  expect(messageFrom(false, false, false)).toBe('screen');
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run test/callWatch.test.ts`
Expected: FAIL, `messageFrom` is not exported.

- [ ] **Step 3: Implement `messageFrom` in `src/storeMap.ts`**

- [ ] **Step 4: Run the test**

Run: `npx vitest run test/callWatch.test.ts`
Expected: PASS.

- [ ] **Step 5: The data page in `src/teams.ts`**

Add a module-level page for the data reads, with `readDataIn` and `dataPage` as in Interfaces. `storeRun` runs `storePage` in `dataPage()` when it is set, with the same 30 s `within` as `run`; otherwise it goes through `run` as today. Every other `run` caller still uses the main page.

- [ ] **Step 6: Set and clear it**

- In `calls.ts` popOutCall, right after `newTeamsPage()`, call `teams.readDataIn(page)` (the call page).
- In the call window's `'closed'` handler, call `teams.readDataIn(null)` before `chatsBack()`.
- In `pageLoad.ts` connect, call `teams.readDataIn(null)` before `store.reset()`: the chats page loaded during a call takes the reads back.

The store's state carries over at the call's start: the call page is the page the store was reading.

- [ ] **Step 7: The look in a call in `src/watcher.ts`**

- `scan(openId?: string, given?: teams.Chat[])`: with `given`, it works from those chats instead of `store.readChats(...)`. In drafts mode it picks the source with `messageFrom(has, teamsWin.isFocused(), !!given)`. `'wait'` → `continue` (not seen: the next look takes it). `'screen'` → today's `openChat` path, its log line only then.
- Move tick's loop over `found` (ding, announce, suggest, triage) into `announceFound(found: string[])`, called by tick and by the new look.
- `checkActivity(dataOnly = false)`: with `dataOnly` it returns unless `store.state() === 'ok'`, and reads `(await store.activity()) ?? []`, never `readActivity()`'s screen path.
- `callTick()` runs on its own 10 s interval, set up next to the 30 s one. It returns unless `status === 'call'`, `teams.dataPage()` is set, `settledNow()` holds and `ticking` is false. It takes `ticking` for its run, without `again`. Its order:
  1. Time `store.chats()`.
  2. Once per call page (keyed by its `id`), log `call watch: N chats from the call page, M ms`, or `call watch: off, ${store.reason()}` when the store answers null.
  3. If there are chats: `announceFound(await scan(undefined, chats))`, then `await checkActivity(true)`.
  4. On an error, log `call watch: <error>`.
- `tick()` is unchanged: it still returns while `status !== 'ready'`.

- [ ] **Step 8: Typecheck and the whole suite**

Run: `npx tsc --noEmit -p . && npx vitest run`
Expected: no tsc output; all test files pass.

- [ ] **Step 9: Commit**

```bash
git add src/teams.ts src/storeMap.ts src/watcher.ts src/calls.ts src/pageLoad.ts test/callWatch.test.ts
git commit -m "Read new messages during a call from the call page's own Teams data" -- src/teams.ts src/storeMap.ts src/watcher.ts src/calls.ts src/pageLoad.ts test/callWatch.test.ts
```

---

### Task 2: The chats page waits for a real need; the main window hides as the call takes its page

Wiring only, in Electron's window events, which this repo checks live, not in vitest (Live check 1, 3).

**Files:**
- Modify: `src/calls.ts:125-127` (comment), `:280-290` (popOutCall: the 10 s load, the main window)
- Modify: `src/teamsWindow.ts:50-53` (restore, focus)
- Modify: `src/pageLoad.ts:48-53` (comment)

**Interfaces:**
- Produces: in popOutCall, `mainShown = teamsWin.isVisible() && !teamsWin.isMinimized()`, read before the view moves. Task 3 uses it.

- [ ] **Step 1: calls.ts popOutCall**

- Remove the `chats` timer: `if (!lowMemory) setTimeout(chats, 10_000)` and its function. Drop `lowMemory` from the import if nothing else uses it.
- Read `mainShown` before the view moves. After `chatsAway(left)`, `if (mainShown) teamsWin.hide()`.
- `reopen = mainShown`. Any `'show'` of the main window during the call sets it false: the user opened it themselves, and their choice stands. The listener goes when the call window closes.
- In the call window's `'closed'`, after `chatsBack()` has started: `if (reopen && !teamsWin.isVisible()) showTeams()`. The window comes back at once, with Teams loading in it (12–25 s); Task 3 brings the same page back instead.

- [ ] **Step 2: teamsWindow.ts**

- The `'focus'` handler no longer calls `chatsBack()`.
- The `'restore'` handler does: a main window minimized before the call, brought back from the taskbar during it. `showTeams` (the tray) already calls it.

- [ ] **Step 3: Comments**

calls.ts:125-127, pageLoad.ts:48-53 and teamsWindow.ts:50 say how the chats page loads now: from the tray, a card, a Claude session, the morning card, a restore, or the call's end.

- [ ] **Step 4: Typecheck and the whole suite**

Run: `npx tsc --noEmit -p . && npx vitest run`
Expected: no tsc output; all test files pass.

- [ ] **Step 5: Commit**

```bash
git add src/calls.ts src/teamsWindow.ts src/pageLoad.ts
git commit -m "Keep one Teams during a call: no chats page 10 s in or on focus, the main window hides as the call takes its page" -- src/calls.ts src/teamsWindow.ts src/pageLoad.ts
```

---

### Task 3: The call window opens in place, or with Soroka's own motion

Reworked 2026-12-15 after the live look. A picture of the main window gliding to the call window's place looked bad, for three reasons:
- ~2 s of the call in the main window while the picture and the first overlay were made;
- the main window changing behind the held first frame;
- Teams laying the call out again once the real window took the picture's place.

The user's choice: the call window takes the main window's place, with no picture and no motion.

**Files:**
- Create: `src/shared/motion.ts` (pure: the frames of the button and tray motions, the choice of motion)
- Create: `src/callMotion.ts` (the overlay window, Windows' transitions off, playing a motion, a fade)
- Create: `web/motion/index.html`, `web/motion/main.ts` (the overlay page, plain TS, no Vue)
- Modify: `src/calls.ts` popOutCall (open), the call window's `'close'` (close)
- Modify: `src/shared/ipc.ts`, `src/preload.ts` (the overlay's channel and event), `src/tray.ts` (`trayBounds`)
- Test: `test/motion.test.ts` (new)

**Interfaces:**
- Produces in `src/shared/motion.ts`:
  - `type Rect = { x: number; y: number; w: number; h: number }`
  - `type Motion = 'main' | 'button' | 'tray' | 'off'`. `'main'` is the call window in the main window's place, no motion.
  - `motionFrame(kind: 'button' | 'tray', open: boolean, t: number, from: Rect, to: Rect): { rect: Rect; opacity: number; radius: number; done: boolean }`
  - `motionKind(choice: Motion, still: boolean, mainShown: boolean, button: boolean): Motion`
  - `type MotionMsg`: the overlay page's messages.
- Produces in `src/callMotion.ts`:
  - `noTransitions(win: BaseWindow, off = true): void`
  - `playMotion(kind: 'button' | 'tray', open: boolean, from: Rect, to: Rect, swap: { hide(): void | Promise<void>; show(): void }): Promise<void>`
  - `fadeOut(win: BaseWindow, ms: number): Promise<void>`
  - `toRect(b: Electron.Rectangle): Rect`
  - `warmMotion(): void`: makes the overlay ahead of the first call.

- [ ] **Step 1: The test** `test/motion.test.ts`: the button spring (settled by 0.5 s, overshoot ≤ 2 %, corners 12 → 0), its 0.15 s closing fade, the tray's 0.35 s out and back, and `motionKind`'s choices. This is the test as committed in the working tree, minus the `'main'` frames.

- [ ] **Step 2: Run it** — FAIL until `src/shared/motion.ts` drops the `'main'` frames' kind from `motionFrame`.

- [ ] **Step 3: `src/shared/motion.ts`** without the `'main'` frames (no picture moves any more).

- [ ] **Step 4: `src/callMotion.ts` and `web/motion/`**, as built, without the picture:
  - The overlay page draws a card in the call screen's colour (`#1f1f1f` dark, `#f5f5f5` light).
  - `warmMotion()` makes the overlay 10 s after the first `connected`, hidden, so the first call does not wait ~1–2 s for it.
  - `noTransitions(win, false)` gives Windows' animation back to a window.

- [ ] **Step 5: Open in place, in calls.ts popOutCall**, when `mainShown` and the kind is `'main'`:
  - Before the call window shows, its content takes the main window's Teams view rect on screen (`win.setContentBounds`). The call stays where it was, and the call window's title bar comes above it.
  - With no room above (the main window at the top of the work area), the window's outer bounds take the main window's instead. A maximized main window gives a maximized call window.
  - Windows' transitions go off for both windows for the swap (`noTransitions`), and back on for the main window after it.
  - `handOver`, in one go: the page moves (`movePage`), `newTeamsPage()`, `readDataIn(page)`, `chatsAway(left)`, `win.show()`, then `teamsWin.hide()`. The call window is up before the main one goes, so the screen never shows a gap.
  - `state.callBounds` is not used for an in-place open; it is still saved at the close, for the next call that opens elsewhere.
  - The main window hidden (or the kind `'button'` or `'tray'`): `playMotion` as built, from the tray icon (Task 5 adds the button). `'off'`: today's show.

- [ ] **Step 6: Close, in the call window's `'close'`**
  - The first `'close'` is held unless the kind is `'off'`, the app is quitting, or the window is minimized.
  - Teams' Leave is clicked at once.
  - Then: `'tray'` goes back into the icon (`playMotion('tray', false, ...)`); anything else fades (`fadeOut(win, 150)`). Then the real close.
  - The main window coming back (Task 2's `reopen`) is shown by the `'closed'` handler, as in Task 2; Task 4 makes that the same page, in place.

- [ ] **Step 7: After the call, the same Teams page comes back as the chats page** (Steps 7–9; one commit with the open, since both change the same lines of calls.ts and the user looks at both at once)

The user's choice 2026-12-15: no reload and no picture after a call. The Teams page that held the call goes back to the main window and opens the chat the user was in. Its cost: the page keeps what the call left in memory until its usual reload (every 3 hours; low memory mode reloads it once it has grown 300 MB).

More files: `src/teamsWindow.ts` (`adoptTeamsPage`), `src/pageLoad.ts` (`backFromCall`), and again `src/calls.ts` (the call CSS key; at the close, adopt instead of `page.close()`; the in-place swap back).

- Produces: `adoptTeamsPage(view: WebContentsView): void` in teamsWindow.ts. It replaces the unloaded page the call left (its view removed, its contents closed) with the call's view, sets `teamsView` and `teamsPage`, lays it out, and `teams.attach`es it. The page keeps the handlers newTeamsPage gave it: they act again once `main()` holds.
- Produces: `backFromCall(): Promise<void>` in pageLoad.ts:
  - `await watch()`;
  - `await backAfterLoad(undefined, Date.now(), false)` (the chat left before the call);
  - `status = 'ready'`, `refreshTray()`;
  - `log('back from the call: the same page')`;
  - `linkReady()`, and `checkTeams(false)` 10 s on.
  - `loadedAt` and the store stay: it is the same page.

- [ ] **Step 8: When the page is adopted.** At the call window's close, when `status === 'call'` (no chats page loaded during the call) and the page is alive. Otherwise, as today: Leave, then `page.close()` 1 s on, then `chatsBack`.

- [ ] **Step 9: calls.ts**
  - Keep the key of the call's `insertCSS`, and remove it before the adoption.
  - Remove the page handlers popOutCall added (`page-title-updated`, `before-input-event`, `before-mouse-event`) at the close.
  - `reopen`: the main window shows in its own place with the adopted page (`adoptTeamsPage(view)`, `showTeams()`), the transitions off for the swap. The call window hides, then closes.
  - Not `reopen`: the page goes into the hidden main window the same way, with no show.
  - Either way, `teams.readDataIn(null)` and `backFromCall()` follow, in place of `chatsBack()`.

- [ ] **Step 10: Typecheck, the whole suite, the page types and tests**

Run: `npx tsc --noEmit -p . && npm run check && npx vitest run && node test/ui/all.cjs`
Expected: no tsc or vue-tsc output; all test files pass; `every page passed`.

- [ ] **Step 11: The live look before the commit**
  - A solo meeting from the open main window: the call stays in place.
  - Leave: the main window is back in place at once, on the chat from before, with no reload (`back from the call: the same page`, no `connected`).
  - The same with the main window closed: the call comes out of the tray icon and goes back into it.

- [ ] **Step 12: Commit**

```bash
git add src/shared/motion.ts src/callMotion.ts web/motion/index.html web/motion/main.ts src/calls.ts src/shared/ipc.ts src/preload.ts src/tray.ts src/teamsWindow.ts src/pageLoad.ts test/motion.test.ts
git commit -m "Keep the call in place: the call window takes the main window's place, and the same Teams page comes back after the call" -- src/shared/motion.ts src/callMotion.ts web/motion/index.html web/motion/main.ts src/calls.ts src/shared/ipc.ts src/preload.ts src/tray.ts src/teamsWindow.ts src/pageLoad.ts test/motion.test.ts
```

---

### Task 4: The motion in the settings, and the button it starts from

**Files:**
- Modify: `src/shared/settings.ts` (a `callMotion` choice), `web/settings/sections.ts:20` (the calls section)
- Modify: `src/i18n.ts` (the setting's copy)
- Modify: `src/calls.ts` (the button: the card, or the last click in the main window)
- Test: `test/settings.test.ts` (the new setting's default)

**Interfaces:**
- Consumes: `motionKind`, `playMotion` (Task 3).
- Produces: `settings.callMotion: 'main' | 'button' | 'tray' | 'off'`, default `'main'`.

- [ ] **Step 1: Write the failing test** in `test/settings.test.ts`

- In 'defaults are unchanged', add `callMotion: 'main'` to the `DEFAULTS` object.
- Add `expect(choices('callMotion')).toEqual(['main', 'button', 'tray', 'off']);` next to the `wakeMode` line.

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run test/settings.test.ts`
Expected: FAIL on `callMotion`.

- [ ] **Step 3: The setting**

- `callMotion: choice(keys('set.callMotion.', ['main', 'button', 'tray', 'off'] as const), 'main', { name: 'set.callMotion', note: 'set.callMotionNote' })`, next to `poorNetVideo`.
- In sections.ts, the calls rows become `['poorNetVideo', 'meetingCard', 'callMotion']`.
- The copy, `[uk, en, ru]`:
  - `set.callMotion`: `['Анімація вікна дзвінка', 'Call window animation', 'Анимация окна звонка']`
  - `set.callMotionNote`: `['Як вікно дзвінка з'являється і зникає', 'How the call window comes and goes', 'Как окно звонка появляется и исчезает']`
  - `set.callMotion.main`: `['На місці головного вікна', 'In the main window\'s place', 'На месте главного окна']`
  - `set.callMotion.button`: `['З кнопки, як в iOS', 'From the button, as on iOS', 'Из кнопки, как в iOS']`
  - `set.callMotion.tray`: `['Зі значка в треї, як у macOS', 'From the tray icon, as on macOS', 'Из значка в трее, как в macOS']`
  - `set.callMotion.off`: `['Без анімації', 'None', 'Без анимации']`

- [ ] **Step 4: The button**

- A call started from a card (`popOutCall(..., early = true)`): its source is the card window's bounds, read before `closeRing()`.
- Otherwise: the last mouse-down in the main window's Teams page, if under 10 s old, as a 44 × 44 rect around it. teamsWindow.ts already sees each mouse-down (`touchedAt`); it now keeps the point too.
- popOutCall passes `settings.callMotion` and whether a button is known to `motionKind`. `'button'` plays from that rect.

- [ ] **Step 5: Run the test, typecheck, the suite and the page tests**

Run: `npx vitest run test/settings.test.ts && npx tsc --noEmit -p . && npx vitest run && node test/ui/all.cjs`
Expected: PASS; no tsc output; all pass; `every page passed`.

- [ ] **Step 6: A picture of the new settings row** (a new look: the user sees it before the commit)

- [ ] **Step 7: Commit**

```bash
git add src/shared/settings.ts web/settings/sections.ts src/i18n.ts src/calls.ts src/teamsWindow.ts test/settings.test.ts
git commit -m "Pick the call window's motion in the settings: from the main window, from the button, from the tray icon, or none" -- src/shared/settings.ts web/settings/sections.ts src/i18n.ts src/calls.ts src/teamsWindow.ts test/settings.test.ts
```

---

## Live check (installed build, after a call; the dev build signs Teams out)

1. Start a call from the main window. The call stays in place in its own window (Task 3), and the main window is gone. Minimize the call window. The log has `call watch: N chats from the call page, M ms` and no `connected`.
2. During the call, send a message from the phone to the self chat «(вы)». A card comes within ~10 s. If none comes and the log says `call watch: off` or shows no new card, the data does not update in a meeting: report it, and the fallback is B (cards after the call).
3. Open the main window from the tray. The chats load (`connected`, ~20 s).
4. «Покинуть»:
   - With the main window open before the call: the main window is back in place at once, on the chat from before, with no reload.
   - With it closed: the call window fades within ~1 s, and the main window stays in the tray.
   - Opened from the tray during the call: it stays as the user left it.
5. Task Manager during the call: Soroka at ~1.1–1.3 GB, not ~2.1 GB.
6. Each setting once: «Из кнопки» from a meeting card's «Присоединиться», «Из значка в трее», «Без анимации».
