# Share From the Compact Call View — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The compact call view tucks at a screen edge, first appears at the bottom right, Soroka's cards stand above it and stay out of a share, and a share is started, stopped and ended from it.

**Architecture:**
- The placement and share-state rules are pure functions in a new `src/compact.ts`, so vitest can check them without
  Electron.
- `src/calls.ts` uses them for the compact window (`showMini`, `mini:size`, `mini:act`, `pickShare`), and `src/toast.ts`
  uses them for the card stack.
- The page (`web/mini/`) draws the tab and the share button from fields of the `mini` event.

**Tech Stack:** Electron 45, TypeScript, Vue 3 + Vite, vitest, the repo's offscreen page checks (`test/ui/*.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-14-share-compact-view-design.md` (5d736c6).

## Global Constraints

- Commits only after the user's ok, one per feature, messages in English, no `Co-Authored-By`, by path
  (`git add <files> && git commit -- <files>`). No `git add -p`, no stash. No version bump.
- A new look is shown as pictures, in 2–3 variants, before its commit: the tab (Task 2), the share button (Task 6).
- Public repo: names in tests and pictures are made up (Олена Приклад); no real people or companies.
- Logs: counts and states only, never names or titles.
- `unset ELECTRON_RUN_AS_NODE` before any electron, npm or node run.
- Do not kill the installed Soroka. Install only when the user has quit it from the tray, and never during a call.
- Edits to CRLF files keep CRLF. Content over ~3 KB goes through the Write tool.
- Values from the spec:
  - tuck threshold `max(40, 16% of the card's width)`, strip 32 px;
  - first place 16 px from the bottom and right edges of the call's screen;
  - card column 392 px (`CARD` in `toast.ts`);
  - no-flicker hint about 5 s;
  - texts `mini.share` Показати екран / Share screen / Показать экран, `mini.stopShare` Зупинити показ / Stop sharing /
    Остановить показ, `mini.tab` Повернути / Bring back / Вернуть (order: uk, en, ru).

## Review Focus

1. **Dragging the view onto a second monitor** to the right or left must move it, not tuck it. Covered by
   `tuck: another display past the edge` (Task 1).
2. **The view's width changes while it is tucked** (a longer speaker name): it must stay tucked on the same side, its
   strip still 32 px. Covered by `tucked: keeps the strip for a new width` (Task 1).
3. **The view closes while the stack stands above it:** the cards must come back down. Covered by
   `corner: no view, the floor is the bottom` after `setMiniBox(null)` (Task 3).
4. **Teams' share controls not found after a Teams update** (`sharing: null`): no share must count as ended, and the call
   window must not come back. Covered by `shareEnded: an unknown state is no end` (Task 1).
5. **The picker cancelled, or opened from the main window:** the call window must not minimize. Covered by a live check
   in Task 8, plus the guard in Task 7 Step 3, which minimizes only with a picked source and `shareForCall`.

---

### Task 1: The pure rules (`src/compact.ts`)

**Files:**
- Create: `src/compact.ts`
- Test: `test/compact.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Rect = { x: number; y: number; width: number; height: number };
  export type Side = 'left' | 'right';
  export const PAD = { left: 12, right: 12, top: 8, bottom: 16 }; // web/mini/mini.css #box padding: the card's transparent margin
  export const STRIP = 32, HINT_MS = 5000;
  export function card(win: Rect): Rect;                       // the visible card inside the window (PAD stripped)
  export function tuck(win: Rect, area: Rect, beyond: { left: boolean; right: boolean }): Side | null; // decided on drop
  export function tucked(side: Side, win: Rect, area: Rect): Rect;  // the window's bounds tucked at `side`
  export function untucked(win: Rect, area: Rect): Rect;           // the window's bounds with the card fully in `area`
  export function cardFloor(area: Rect, column: number, stack: number, box: Rect | null): number; // y the stack stands on
  export function shareShown(page: boolean | null, pickedAt: number, now: number): boolean;
  export function shareEnded(last: boolean | null, page: boolean | null): boolean;
  ```
- Semantics:
  - **`tuck`:** `hidden` is how much of `card(win)` lies past `area`'s left or right edge. It returns that side when
    `hidden >= Math.max(40, 0.16 * card.width)` and `!beyond[side]`.
  - **`tucked`:** keeps `STRIP` px of the card on screen at that side. The card's top and bottom are clamped inside
    `area`.
  - **`cardFloor`:**
    - `box` is the card's on-screen box in screen coordinates. It is clipped to `area`.
    - It returns `area` bottom, `area.y + area.height`, when `box` is null, clips to nothing, misses the column
      `[right - column, right]`, or ends at or above `bottom - stack`.
    - Otherwise it returns the clipped box's top.
  - **`shareShown`:** true if `page === true`, or if `now - pickedAt < HINT_MS`.
  - **`shareEnded`:** `last === true && page === false`.

- [ ] **Step 1: Write the failing tests.**
  - Setup: `area = { x: 0, y: 0, width: 1920, height: 1040 }`, and a window `w(x, y)` of 384×150 (card 360×126).

  ```ts
  test('tuck: past the right edge by the threshold', () => {
    expect(tuck(w(1606, 500), area, none)).toBe('right');   // hidden 58 ≥ 57.6
    expect(tuck(w(1605, 500), area, none)).toBe(null);      // hidden 57
  });
  test('tuck: past the left edge by the threshold', () => {
    expect(tuck(w(-70, 500), area, none)).toBe('left');
    expect(tuck(w(-69, 500), area, none)).toBe(null);
  });
  test('tuck: another display past the edge', () => expect(tuck(w(1606, 500), area, { left: false, right: true })).toBe(null));
  test('tuck: a narrow card needs 40 px', () => {         // window 224 wide: card 200, 16% = 32 < 40
    expect(tuck({ x: 1920 + 40 - 212, y: 0, width: 224, height: 150 }, area, none)).toBe('right');
    expect(tuck({ x: 1920 + 39 - 212, y: 0, width: 224, height: 150 }, area, none)).toBe(null);
  });
  test('tucked: the strip, clamped top and bottom', () => {
    expect(tucked('right', w(1700, 1000), area)).toEqual({ x: 1876, y: 906, width: 384, height: 150 });
    expect(tucked('left', w(-100, -50), area)).toEqual({ x: -340, y: -8, width: 384, height: 150 });
  });
  test('tucked: keeps the strip for a new width', () =>
    expect(tucked('right', { x: 1876, y: 300, width: 300, height: 150 }, area).x).toBe(1876));
  test('untucked: the card pulled fully onto the screen', () => expect(untucked(w(1606, 500), area)).toEqual({ x: 1548, y: 500, width: 384, height: 150 }));
  test('cardFloor', () => {
    const box = (x: number, y: number) => ({ x, y, width: 360, height: 118 });
    expect(cardFloor(area, 392, 300, null)).toBe(1040);
    expect(cardFloor(area, 392, 300, box(1544, 906))).toBe(906);   // in the corner
    expect(cardFloor(area, 392, 300, box(1544, 100))).toBe(1040);  // high in the column, clear of the stack
    expect(cardFloor(area, 392, 300, box(100, 906))).toBe(1040);   // outside the column
    expect(cardFloor(area, 392, 300, box(1888, 906))).toBe(906);   // tucked right: its strip counts
    expect(cardFloor(area, 392, 300, box(-328, 906))).toBe(1040);  // tucked left
    expect(cardFloor(area, 392, 300, box(2000, 906))).toBe(1040);  // on another screen
  });
  test('shareShown: the page, or the hint right after a pick', () => {
    expect(shareShown(true, 0, 99_999)).toBe(true);
    expect(shareShown(false, 1000, 5999)).toBe(true);
    expect(shareShown(false, 1000, 6000)).toBe(false);
    expect(shareShown(null, 0, 99_999)).toBe(false);
  });
  test('shareEnded: an unknown state is no end', () => {
    expect(shareEnded(true, false)).toBe(true);
    expect(shareEnded(true, null)).toBe(false);
    expect(shareEnded(false, false)).toBe(false);
    expect(shareEnded(null, false)).toBe(false);
  });
  ```

- [ ] **Step 2: Run the tests and see them fail.**
  - Run: `npx vitest run test/compact.test.ts`
  - Expected: FAIL, the module is missing.

- [ ] **Step 3: Implement `src/compact.ts`** with the signatures and semantics above. Import nothing from Electron.

- [ ] **Step 4: Run the tests and see them pass.**
  - Run: `npx vitest run test/compact.test.ts`
  - Expected: PASS, 10 tests.
  - No commit yet: the module ships with Task 2, its first user.

### Task 2: The compact view tucks, comes first at the bottom right, keeps its bottom edge

**Files:**
- Modify:
  - `src/calls.ts`: `showMini`, `mini:size`, `mini:act`, the `moved` handler;
  - `src/shared/windows.ts`: `MiniView`, `MiniAct`;
  - `src/i18n.ts`;
  - `web/mini/App.vue`, `web/mini/mini.css`;
  - `README.md:53`, `README.uk.md:53`.
- Test: `test/ui/mini.cjs`, `test/ui/mini.shots.cjs`

**Interfaces:**
- Consumes: Task 1 `tuck`, `tucked`, `untucked`, `card`.
- Produces:
  - `MiniView` gains `tucked: '' | 'left' | 'right'`, written out in `windows.ts`, which the pages share; `MiniAct`
    gains `'back'`.
  - In `calls.ts`, `let miniTucked: '' | Side` and `let miniBefore: Rect | null` (the place before the tuck), and a
    `miniBox(): Rect | null` that gives the card's on-screen box. Task 3 hands that box to `toast.ts`.

- [ ] **Step 1: Write the failing page checks** in `test/ui/mini.cjs`.
  - Add `tucked: ''` to `view()`.
  - `tab`:
    - `send({ tucked: 'right' })`: a visible button titled `T('mini.tab')`. Its rect's left edge is within 2 px of the
      card's left edge, and its height equals the card's.
    - `press(T('mini.tab'))`: `called('mini:act')` ends with `['back']`.
    - `send({ tucked: 'left' })`: the tab's right edge is within 2 px of the card's right edge.
    - `send({ tucked: '' })`: no visible tab.
  - `tabBar`: `send({ tucked: 'right', folded: true })`: the tab is over the bar's left edge.
- [ ] **Step 2: Run the checks and see them fail.**
  - Run: `npm run build && ./node_modules/electron/dist/electron.exe test/ui/mini.cjs`
  - Expected: FAIL `tab`, FAIL `tabBar`; the other checks still pass.
- [ ] **Step 3: Write the page.**
  - Add `mini.tab` to `i18n.ts`.
  - In `App.vue`, a no-drag `<button class="tab">` inside `#box`, shown while `view.tucked`:
    - absolute, over the 32 px of the shown card or bar on the side that stays on screen;
    - the arrow points towards the screen (◀ when tucked right);
    - it calls `act('back')`.
  - The look: the variant the user picks in Step 6.
- [ ] **Step 4: Write main** (`calls.ts`).
  - **The `mini` event** carries `tucked: miniTucked`.
  - **`moved`:**
    1. If a guard (`placing`) is set, return: the window is being moved by the code, not by the user.
    2. Find the display that matches the window and its `workArea`. `beyond.left` / `beyond.right` say whether another
       display contains the point 1 px past that edge at the card's middle height.
    3. If `tuck()` gives a side: `miniBefore = untucked(bounds, wa)`, `state.miniAt = miniBefore` (x, y), then set the
       bounds to `tucked(side, bounds, wa)` under the guard, set `miniTucked`, and log `compact view: tucked <side>`.
    4. Otherwise save `state.miniAt` as now.
    5. Send the view at once (call `look()`).
  - **`mini:act` `'back'`:** set the bounds to `miniBefore` under the guard, clear `miniTucked`, log
    `compact view: back`, and send.
  - **`mini:size`:**
    - when the view is visible and tucked, keep the side: `tucked(miniTucked, { ...b, ...size }, wa)`;
    - when visible and not tucked, keep the right edge and the bottom edge;
    - the first place, nothing saved or off every screen, is `x = wa.x + wa.width - size.width - 16`,
      `y = wa.y + wa.height - size.height - 16`.
  - **On close:** clear `miniTucked` and `miniBefore`.
- [ ] **Step 5: Run the checks.**
  - Run: `npx tsc --noEmit -p . && npm run check && npm run build && ./node_modules/electron/dist/electron.exe test/ui/mini.cjs`
  - Expected: every mini check passes.
- [ ] **Step 6: Show the tab's look in 2–3 variants.**
  - Render them with a throwaway shots spec in the scratchpad. Each state's `act` injects one variant's `<style>`.
  - The states: tucked right and left, light and dark.
  - Show the user the pictures, then put only the chosen variant in `mini.css`.
  - Add `tuckedRight` and `tuckedLeft` states to `test/ui/mini.shots.cjs`.
- [ ] **Step 7: Update the README.** One clause in both READMEs at line 53: drag the small window past the left or
  right edge and it tucks away, and its tab brings it back.
- [ ] **Step 8: Run everything.**
  - Run: `npx vitest run && node test/ui/all.cjs`
  - Expected: all pass, and «every page passed».
- [ ] **Step 9: Commit after the user's ok.** Files: `src/compact.ts`, `test/compact.test.ts`, `src/calls.ts`,
  `src/shared/windows.ts`, `src/i18n.ts`, `web/mini/App.vue`, `web/mini/mini.css`, `test/ui/mini.cjs`,
  `test/ui/mini.shots.cjs`, `README.md`, `README.uk.md`. Message: `Tuck the compact call view at a screen edge; first at
  the bottom right`.

### Task 3: The cards stand above the view

**Files:**
- Modify: `src/toast.ts` (`corner`, `placeRing`, new `setMiniBox`), `src/calls.ts` (hand the box over)
- Test: `test/cards.test.ts`

**Interfaces:**
- Consumes: Task 1 `cardFloor`; Task 2 `miniBox()`.
- Produces: `export function setMiniBox(box: Rect | null): void` in `toast.ts`. It stores the box and calls `placeRing()`.
- **`corner(win, height, above)`** places the card at `y = Math.max(wa.y, floor - h - above)`, where
  `floor = cardFloor(wa, CARD, stack, miniBox)` and `stack = Math.max(h + above, the sum of the shown cards' heights)`.
- **`placeRing()`** also re-places the sign-in card, so the whole stack moves when the view does.

- [ ] **Step 1: Write the failing test** `test/cards.test.ts`.
  - Mock `electron`: `screen.getPrimaryDisplay` returns the `workArea` from Task 1's `area`, and `BrowserWindow` is a
    recording class. Mock the modules `toast.ts` imports, as `test/channelToast.test.ts` does.
  - `corner: the view in the corner lifts the card`: `setMiniBox({ x: 1544, y: 906, width: 360, height: 118 })`, then
    `corner(fake, 200)` → `setBounds({ width: 392, height: 200, x: 1528, y: 706 })`.
  - `corner: no view, the floor is the bottom`: after `setMiniBox(null)` → `y: 840`.
  - `corner: a view high up leaves the card down`: box at `y: 100` → `y: 840`.
- [ ] **Step 2: Run the test and see it fail.**
  - Run: `npx vitest run test/cards.test.ts`
  - Expected: FAIL, `setMiniBox` is missing.
- [ ] **Step 3: Implement** `setMiniBox` and the floor in `corner`, and the sign-in card in `placeRing`.
- [ ] **Step 4: Hand the box over in `calls.ts`.** Call `setMiniBox(miniBox())`:
  - after the first placement and after each `mini:size`;
  - after `moved`, a tuck and `'back'`;
  - `setMiniBox(null)` when the view closes.
- [ ] **Step 5: Run the tests and the checks.**
  - Run: `npx vitest run && npx tsc --noEmit -p . && node test/ui/all.cjs`
  - Expected: all pass.
- [ ] **Step 6: Commit after the user's ok.** Files: `src/toast.ts`, `src/calls.ts`, `test/cards.test.ts`. Message:
  `Stand Soroka's cards above the compact call view`.

### Task 4: The cards stay out of a share

**Files:**
- Modify: `src/toast.ts` (`cardWindow`)
- Test: `test/cards.test.ts`

- [ ] **Step 1: Write the failing test.** `cardWindow: out of a share and of screenshots`: `cardWindow()` calls
  `setContentProtection(true)` on the window it makes. The call card, the sign-in card and the message card are all
  made with it.
- [ ] **Step 2: Run the test and see it fail.**
  - Run: `npx vitest run test/cards.test.ts`
  - Expected: FAIL.
- [ ] **Step 3: Implement.** One call in `cardWindow`. Its comment names the side effect: the cards are also gone from
  the user's own screenshots.
- [ ] **Step 4: Run the tests.**
  - Run: `npx vitest run && node test/ui/all.cjs`
  - Expected: all pass. The page checks use `capturePage` and are not affected.
- [ ] **Step 5: Commit after the user's ok.** Files: `src/toast.ts`, `test/cards.test.ts`. Message:
  `Keep Soroka's cards out of a shared screen`.

### Task 5: Recon in a solo meeting (no code)

It waits for the user. They start «Провести собрание сейчас», alone in it.

- [ ] **Step 1: Before the share.** While the user is in the meeting, read the call page through CDP (port 9336), read
  only. Record the share button: its `id`, `data-tid` and `aria-label`.
- [ ] **Step 2: During the share.** The user clicks Teams' Share themselves.
  - Record whether a flyout of Teams' own opens before Soroka's picker.
  - After the pick, record the stop control (`id`, `data-tid`, `aria-label`), and whether it is the same button with a
    new label.
- [ ] **Step 3: After the share.** The user stops the share. Check that the share button's first state comes back.
- [ ] **Step 4: Write the ledger entry.** Record the selectors and a `Ruling:` line for the flyout: whether «Показать
  экран» restores the call window before pressing Share.

### Task 6: The share state and the share button

**Files:**
- Modify:
  - `src/teamsCalls.ts`: `CALL_SEL`, `CallView`, `callView`, `callPress`;
  - `src/shared/windows.ts`: `MiniView.sharing`, `MiniAct 'share'`;
  - `src/calls.ts`: the `mini` event, `mini:act`;
  - `src/i18n.ts`;
  - `web/mini/App.vue`, `web/mini/mini.css`.
- Test: `test/ui/mini.cjs`, `test/ui/mini.shots.cjs`

**Interfaces:**
- Consumes: Task 5's selectors; Task 1 `shareShown`.
- Produces:
  - `CallView.sharing: boolean | null`: true while the stop control is seen, false while the share button is seen,
    null when neither is.
  - `callPress(page, what: 'mic' | 'video' | 'hand' | 'roster' | 'share' | 'stopShare')`.
  - `MiniView.sharing: boolean`: `shareShown(v.sharing, sharePickedAt, Date.now())`.
  - `let sharePickedAt = 0` in `calls.ts`. Task 7 sets it.

- [ ] **Step 1: Write the failing page checks.**
  - Add `sharing: false` to `view()`.
  - `share`: `send({ sharing: false })` shows a button with the text `T('mini.share')` in the card. A press sends
    `['share']`.
  - `stopShare`: `send({ sharing: true })` shows `T('mini.stopShare')` with the class `stop`. A press sends `['share']`.
  - `shareBar`: the same button in the folded bar, by its title.
- [ ] **Step 2: Run the checks and see them fail.**
  - Run: `npm run build && ./node_modules/electron/dist/electron.exe test/ui/mini.cjs`
  - Expected: FAIL `share`, `stopShare`, `shareBar`.
- [ ] **Step 3: Implement the page, then main.**
  - **`teamsCalls.ts`:** the selectors from Task 5.
  - **`mini:act` `'share'`:**
    - while sharing, `callPress('stopShare')`;
    - otherwise `callPress('share')`, after `callWin.restore()` if Task 5 ruled that there is a flyout.
  - **The `mini` event** carries `sharing`.
  - The first look's log line adds `share <state>`.
- [ ] **Step 4: Show the button's look in 2–3 variants** in the card and the bar, sharing and not, light and dark, as in
  Task 2 Step 6. Put the chosen one in `mini.css`, and add `sharing` and `notSharing` states to `mini.shots.cjs`.
- [ ] **Step 5: Run everything.**
  - Run: `npx tsc --noEmit -p . && npm run check && npx vitest run && node test/ui/all.cjs`
  - Expected: all pass.
- [ ] **Step 6: Commit after the user's ok.** Message: `Share and stop sharing from the compact call view`.

### Task 7: Minimize after a pick, come back when the share ends

**Files:**
- Modify: `src/calls.ts` (`pickShare`, `share:pick`, the compact view's `look`), `README.md:53`, `README.uk.md:53`

**Interfaces:**
- Consumes: Task 1 `shareEnded`; Task 6 `CallView.sharing`, `sharePickedAt`.

- [ ] **Step 1: Mark a share for the call.** In `pickShare`, set
  `shareForCall = !!callPage && !!request.frame && webContents.fromFrame(request.frame) === callPage`.
- [ ] **Step 2: The hint after a pick.** In `share:pick`, with a found source and `shareForCall`, set
  `sharePickedAt = Date.now()`.
- [ ] **Step 3: Minimize.** After the callback and `shareWin.close()`, `callWin?.minimize()` under the same condition.
  Log `share: call window minimized after the pick`.
- [ ] **Step 4: Come back when the share ends.** In the compact view's `look`:
  - when `shareEnded(lastSharing, v.sharing)` and `callWin?.isMinimized()`, call `callWin.restore()` and log
    `share: ended, call window back`;
  - `lastSharing` keeps the last non-null `v.sharing`, and resets when the view closes.
- [ ] **Step 5: Update the README.** One clause in both READMEs at line 53: once you share, the call window folds into
  the small one, which has the stop button; when the share ends, the call window comes back.
- [ ] **Step 6: Run everything.**
  - Run: `npx tsc --noEmit -p . && npx vitest run && node test/ui/all.cjs`
  - Expected: all pass.
- [ ] **Step 7: Commit after the user's ok.** Message: `Fold the call into its compact view while sharing`.

### Task 8: Live check

This runs after an install, which the user allows once they have quit Soroka from the tray and are out of calls.

- [ ] **Tuck and stack:** in a call, minimize the call window. The view stands at the bottom right.
  - A message card comes above it.
  - Drag the view past the right edge: it tucks and the cards come down. The tab brings it back.
  - Drag it onto the second monitor, if there is one: it moves and does not tuck.
- [ ] **Protection:** take Win+Shift+S during a card. The card is absent from the screenshot.
- [ ] **Share:** in a solo meeting, share from the picker.
  - The call window minimizes and the view shows «Остановить показ» at once.
  - Stop from the view: the call window comes back.
  - Cancel the picker: nothing minimizes.
- [ ] **Clean up:** move the scratchpad shots and the throwaway shots specs to the Recycle Bin, and report a
  «В корзине:» block.
