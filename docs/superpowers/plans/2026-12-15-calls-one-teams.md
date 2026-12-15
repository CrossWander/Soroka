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
  - «Из главного окна»: open 0.30 s, ease-out cubic; close: a 0.15 s fade.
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
- In the call window's `'closed'`, after `chatsBack()` has started: `if (reopen && !teamsWin.isVisible()) showTeams()`. The window comes back at once, with Teams loading in it (12–25 s); Task 4 covers that time with a picture.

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

### Task 3: Soroka's own motion for the call window

**Files:**
- Create: `src/shared/motion.ts` (pure: the frames and the choice of motion)
- Create: `src/callMotion.ts` (the overlay window, Windows' transitions off, playing a motion)
- Create: `web/motion/index.html`, `web/motion/main.ts` (the overlay page, plain TS, no Vue)
- Modify: `src/calls.ts` popOutCall (open), the call window's `'close'` (close)
- Test: `test/motion.test.ts` (new)

**Interfaces:**
- Produces in `src/shared/motion.ts`:
  - `type Rect = { x: number; y: number; w: number; h: number }`
  - `type Motion = 'main' | 'button' | 'tray' | 'off'`
  - `motionFrame(kind: Exclude<Motion, 'off'>, open: boolean, t: number, from: Rect, to: Rect): { rect: Rect; opacity: number; radius: number; done: boolean }`. `from` is the source (the main window, the button, the tray icon), `to` the call window. `t` is in seconds.
  - `motionKind(choice: Motion, still: boolean, mainShown: boolean, button: boolean): Motion`. `still`: Windows' animations off, or the app quitting.
- Produces in `src/callMotion.ts`:
  - `noTransitions(win: BaseWindow): void`
  - `playMotion(kind: Exclude<Motion, 'off'>, open: boolean, from: Rect, to: Rect, picture: Electron.NativeImage | null, swap: { hide(): void; show(): void }): Promise<void>`
  - `fadeOut(win: BaseWindow, ms: number): Promise<void>`

- [ ] **Step 1: Write the failing test** `test/motion.test.ts`

```ts
import { expect, test } from 'vitest';
import { motionFrame, motionKind } from '../src/shared/motion';

const main = { x: 0, y: 0, w: 1100, h: 720 }, call = { x: 900, y: 200, w: 1000, h: 760 }, tray = { x: 1700, y: 1050, w: 24, h: 24 };

test('from the main window: 0.3 s from its place to the call window', () => {
  expect(motionFrame('main', true, 0, main, call).rect).toEqual(main);
  const end = motionFrame('main', true, 0.3, main, call);
  expect(end.rect).toEqual(call);
  expect(end.done).toBe(true);
  expect(motionFrame('main', true, 0.15, main, call).done).toBe(false);
});

test('closing, the main and button motions fade in 0.15 s where the call window is', () => {
  for (const kind of ['main', 'button'] as const) {
    const f = motionFrame(kind, false, 0.15, main, call);
    expect(f.opacity).toBe(0);
    expect(f.done).toBe(true);
  }
});

test('from the button: a calm spring, settled by 0.5 s, overshoot 2 % at most, corners 12 to 0', () => {
  const button = { x: 400, y: 300, w: 40, h: 40 };
  expect(motionFrame('button', true, 0, button, call).radius).toBe(12);
  let widest = 0;
  for (let t = 0; t <= 0.5; t += 0.01) widest = Math.max(widest, motionFrame('button', true, t, button, call).rect.w);
  expect(widest).toBeLessThanOrEqual(call.w * 1.02);
  const end = motionFrame('button', true, 0.5, button, call);
  expect(end.done).toBe(true);
  expect(end.radius).toBe(0);
});

test('the tray: 0.35 s out of the icon and back into it', () => {
  expect(motionFrame('tray', true, 0.35, tray, call).rect).toEqual(call);
  const back = motionFrame('tray', false, 0.35, tray, call);
  expect(back.rect).toEqual(tray);
  expect(back.done).toBe(true);
});

test('which motion plays', () => {
  expect(motionKind('main', false, true, false)).toBe('main');
  expect(motionKind('main', false, false, true)).toBe('button'); // the main window closed: out of the button pressed
  expect(motionKind('main', false, false, false)).toBe('tray'); // nothing pressed (a call that came in by itself)
  expect(motionKind('button', false, true, false)).toBe('tray');
  expect(motionKind('tray', false, true, true)).toBe('tray');
  expect(motionKind('off', false, true, true)).toBe('off');
  expect(motionKind('main', true, true, true)).toBe('off'); // Windows' animations off, or quitting
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run test/motion.test.ts`
Expected: FAIL, cannot resolve `../src/shared/motion`.

- [ ] **Step 3: Implement `src/shared/motion.ts`**

Easings as in the Global Constraints. The spring is the demo's: semi-implicit Euler in 1/480 s steps, k = 220, damping 0.9; `done` once |x − 1| < 0.002 and the speed < 0.02, or at 0.5 s. A frame at or past its end is exactly its end rect: no float drift, as the tests compare with `toEqual`.

- [ ] **Step 4: Run the test**

Run: `npx vitest run test/motion.test.ts`
Expected: PASS.

- [ ] **Step 5: `src/callMotion.ts` and `web/motion/`**

- The overlay is a `BrowserWindow` over the call window's display, `bounds`, not the work area, so a motion reaches the tray. It is transparent, frameless, `focusable: false`, `skipTaskbar`, `alwaysOnTop` at `'screen-saver'`, ignores the mouse, has `setContentProtection(true)` and `backgroundThrottling: false`. It loads `built('motion')` once, at the first call, and stays hidden between motions.
- `noTransitions(win)` sets `DWMWA_TRANSITIONS_FORCEDISABLED` (3) through koffi, `dwmapi.dll`, as aiuse.ts calls `user32.dll`. Windows only; a failure is logged once and ignored.
- `playMotion`, in this order (the demo's, measured without a flash):
  1. Send the job; the page draws frame 0 and answers. It is hidden still, so it answers by `setTimeout`, not rAF.
  2. `showInactive()`, then 50 ms.
  3. `swap.hide()`.
  4. Go: the page runs the frames on rAF and answers at the end.
  5. `swap.show()`, then 60 ms.
  6. Hide the overlay and clear its page.
- A job with no answer in 2 s is dropped: `swap.show()`, then the overlay hides. A motion must never leave a call window unshown.
- The page draws the picture (`main`: the main window's Teams page as it was) or, with none, a card in the call screen's colour (`#1f1f1f` dark, `#f5f5f5` light). It fades the card out over 80 ms after `swap.show()`: the real window under it never matches the picture exactly (Teams lays the call out again for the new size).
- `fadeOut(win, ms)` steps `win.setOpacity` from 1 to 0 every 16 ms.

- [ ] **Step 6: Open, in calls.ts popOutCall**

- `noTransitions(win)` right after the call window is made.
- `kind = motionKind('main', systemPreferences.getAnimationSettings().prefersReducedMotion, mainShown, false)`. Task 4 passes the setting and a button.
- For `'main'`, read `await teamsPage.capturePage()` and `teamsWin.getContentBounds()` before the view moves.
- `'off'` keeps today's `win.show()`. Otherwise `playMotion(kind, true, from, to, picture, { hide: () => { if (mainShown) teamsWin.hide(); }, show: () => win.show() })` replaces `win.show()` and Task 2's hide.
- `to` is the call window's content bounds; `from` for `'tray'` is `tray.getBounds()` (tray.ts).

- [ ] **Step 7: Close, in the call window's `'close'`**

- The first `'close'` is held (`preventDefault`), unless the kind is `'off'` or the app is quitting.
- Teams' Leave is clicked at once, as today, so the others see it.
- Then the motion runs:
  - The main window coming back (Task 2's `reopen`) with `'main'`: the call glides back to the main window's place. That is `playMotion('main', true, to, mainBounds, await page.capturePage(), { hide: () => win.hide(), show: () => showTeams() })`, the open frames with the rects swapped.
  - Otherwise `'main'` and `'button'` call `fadeOut(win, 150)`.
  - `'tray'` calls `playMotion('tray', false, tray.getBounds(), to, await page.capturePage(), { hide: () => win.hide(), show: () => {} })`.
- Then `win.close()` for real, with the handler's other work as today: bounds, record, `page.close()` 1 s on.
- A second `'close'` while it plays is ignored.

- [ ] **Step 8: Typecheck, the whole suite and the page tests**

Run: `npx tsc --noEmit -p . && npx vitest run && node test/ui/all.cjs`
Expected: no tsc output; all test files pass; `every page passed`.

- [ ] **Step 9: A live look before the commit**

Build and install after a call (`install.sh` waits for the user to quit from the tray). The user opens and leaves a solo meeting, with the main window open and then closed. The commit waits for the user's ok on the look.

- [ ] **Step 10: Commit**

```bash
git add src/shared/motion.ts src/callMotion.ts web/motion/index.html web/motion/main.ts src/calls.ts test/motion.test.ts
git commit -m "Open and close the call window with Soroka's own motion instead of Windows' animation" -- src/shared/motion.ts src/callMotion.ts web/motion/index.html web/motion/main.ts src/calls.ts test/motion.test.ts
```

---

### Task 4: The main window comes back with its picture until Teams has loaded

The user's choice 2026-12-15: as iOS returning to an app, the window shows what it showed before the call, dimmed a little, and the live Teams takes over once loaded.

**Files:**
- Create: `web/cover/index.html`, `web/cover/main.ts` (plain TS: the picture, dimmed, and its fade)
- Modify: `src/teamsWindow.ts` (`coverWith`, `uncover`)
- Modify: `src/calls.ts` popOutCall (the picture whenever `mainShown`), `'closed'` (cover before `showTeams()`)
- Modify: `src/pageLoad.ts` connect (uncover on `connected`)

**Interfaces:**
- Consumes: `reopen` (Task 2), the main window's picture read in popOutCall (Task 3, now for every kind when `mainShown`).
- Produces: `coverWith(picture: Electron.NativeImage): void` and `uncover(): void` in teamsWindow.ts.

- [ ] **Step 1: The cover page**

- It draws the picture over the whole page, at `filter: brightness(0.85)`, its background on `html::before` (memory note: `body` backgrounds go to the canvas and do not fade).
- `cover:fade` fades it to transparent over 200 ms, then answers `cover:gone`.
- No spinner and no text: the strip's line says Teams is loading.

- [ ] **Step 2: teamsWindow.ts**

- `coverWith` adds a `WebContentsView` above `teamsView`, background `'#00000000'`, laid out with it (`layout()`), loading `built('cover')` once and then the picture.
- `uncover` sends `cover:fade` and removes the view on `cover:gone`, or 500 ms on, whichever comes first.
- A cover still up 45 s on is removed anyway: Teams that does not load shows its own state, not a picture from before the call.

- [ ] **Step 3: Wiring**

- popOutCall reads `await teamsPage.capturePage()` whenever `mainShown`, before the view moves; Task 3's `'main'` motion uses the same picture.
- In `'closed'`, when the window comes back: `coverWith(picture)` before `showTeams()`; in Task 3's glide back, before its `swap.show`.
- pageLoad.ts connect calls `uncover()` right after `log('connected')`.

- [ ] **Step 4: Typecheck, the whole suite and the page tests**

Run: `npx tsc --noEmit -p . && npx vitest run && node test/ui/all.cjs`
Expected: no tsc output; all test files pass; `every page passed`.

- [ ] **Step 5: A live look before the commit** (with Task 3's install: the main window open, a solo meeting, Leave)

- [ ] **Step 6: Commit**

```bash
git add web/cover/index.html web/cover/main.ts src/teamsWindow.ts src/calls.ts src/pageLoad.ts
git commit -m "Bring the main window back after a call with its picture from before until Teams has loaded" -- web/cover/index.html web/cover/main.ts src/teamsWindow.ts src/calls.ts src/pageLoad.ts
```

---

### Task 5: The motion in the settings, and the button it starts from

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
  - `set.callMotion.main`: `['З головного вікна', 'From the main window', 'Из главного окна']`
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

1. Start a call from the main window. The call glides out of it (Task 3), and the main window is gone. Minimize the call window. The log has `call watch: N chats from the call page, M ms` and no `connected`.
2. During the call, send a message from the phone to the self chat «(вы)». A card comes within ~10 s. If none comes and the log says `call watch: off` or shows no new card, the data does not update in a meeting: report it, and the fallback is B (cards after the call).
3. Open the main window from the tray. The chats load (`connected`, ~20 s).
4. «Покинуть»:
   - With the main window open before the call: the call glides back to its place. The window shows its picture from before the call, dimmed, and the live Teams takes over in 12–25 s.
   - With it closed: the call window fades within ~1 s, and the main window stays in the tray.
   - Opened from the tray during the call: it stays as the user left it.
5. Task Manager during the call: Soroka at ~1.1–1.3 GB, not ~2.1 GB.
6. Each setting once: «Из кнопки» from a meeting card's «Присоединиться», «Из значка в трее», «Без анимации».
