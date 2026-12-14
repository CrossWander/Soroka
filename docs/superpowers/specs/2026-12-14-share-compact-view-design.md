# Sharing from the compact call view, and the view tucked at a screen edge

Date: 2026-12-14. Approved by the user in conversation the same day.

## Why

Stopping a screen share today means bringing the call window back and finding Teams' own stop button: the user called it
inconvenient. Teams desktop does it differently: once you share, the meeting folds into a small window that stays on top,
and the share is stopped from there. The user also wants the small window out of the way when it is not needed, as a
picture-in-picture on an iPhone: pushed past the screen edge, it tucks away and leaves a tab. The user's NeonTunes player
already does this (`WindowEdgePeek.cs`), and that is the model.

## What exists

- **The compact view** (`src/calls.ts` `showMini`, `web/mini/`): a frameless, transparent, always-on-top window. It shows
  while the call window is minimized and closes when the call window comes back (`minimize` / `restore` handlers in
  `popOutCall`). It has two forms. The card shows who speaks, the meeting, the number of people, the time, and Teams'
  own buttons: microphone, camera, hand, people, leave, fold, expand. The bar (folded) shows the buttons alone.
- **Dragging and size:** the user drags the view by its card or bar (`app-region: drag`). The page reports its size
  (`mini:size`). Its place is saved in `state.miniAt` on `moved`. The first time it sits at the top right of the call's
  screen.
- **Content protection:** the view is out of screenshots and out of a shared screen (`setContentProtection`).
- **How the view reads the call:** it learns the call's state from a script in the call page every second
  (`teamsCalls.callView`) and presses Teams' buttons there (`teamsCalls.callPress`, `CALL_SEL`).
- **Sharing:** Teams asks with `getDisplayMedia`, and Soroka's picker answers (`pickShare`, `web/share/`, commit e6e321d).
  Soroka knows when the user picked something (`share:pick`), but Electron does not tell it when the stream ends.

## Goals

1. After a pick in Soroka's picker, the call window minimizes, so the compact view comes up.
2. The compact view has one share button, as Teams' own: «Показать экран», and while a share is on, a red «Остановить
   показ». It is in both the card and the bar.
3. When the share ends (from the view, from Teams, or for any other reason) and the call window is minimized, the call
   window comes back, as in Teams desktop.
4. The compact view tucks at a screen edge, as in NeonTunes, always, not only during a share:
   - it tucks when it is dropped with at least 16% of its width (40 px at least) past the left or right edge of the
     screen it is on;
   - it leaves a 32 px strip with a tab that points back;
   - a click on the tab brings it back to where it was before it tucked.
5. The first time, the compact view appears at the bottom right of the call's screen. After that it appears where the
   user left it, as now.
6. Soroka's cards never cover the compact view. The sign-in card, the message card and the call card stand in a stack at
   the bottom right of the primary screen (`src/toast.ts` `corner()` / `placeRing()`). While the view is in their way,
   the stack stands above the view. When the view moves away, tucks aside or closes, the stack comes back down. This
   was chosen by the user over two other options; see Approaches.
7. Soroka's cards stay out of a shared screen and out of screenshots (`setContentProtection`), as the call window and
   the compact view already do. Today a message card that comes during a share shows its text to everyone in the call.
   Teams' "Presenting" status mutes the cards only in part: it is read from the chats page, which is not loaded during a
   call on machines with 8 GB or less.

## Non-goals

- No floating bar across the top of the screen. The user doubted that one would be convenient.
- No sharing controls beyond start and stop: no sound sharing, PowerPoint Live or whiteboard.
- No tucking at the top or bottom edge, as in NeonTunes.
- No change to the picker itself (e6e321d).
- No content protection for Soroka's other windows: the answers panel, the settings and the summary. The user opens
  those on purpose; a card comes uninvited.

## Anti-goals

- The view must never show in the shared picture. Content protection stays on, and the tab is part of the same window.
- The view must never show the wrong share state for long. Right after a pick it must not offer «Показать экран» while
  the share is already starting.
- The call window must never come back on its own while the user is still sharing.
- The view must never steal focus. It keeps `showInactive`, and pressing Teams' buttons happens in the page.

## Constraints

- Teams' selectors for the share button and for its stop control are not known yet. Outside a call they do not exist.
  One short solo meeting is needed («Провести собрание сейчас»: only the user is in it) with one share. During it, the
  page is only read through CDP on port 9336, and the selectors and labels are recorded. Calls that send anything to
  other people are not allowed.
- **Recon question:** does Teams web's share button call `getDisplayMedia` at once, or first open a flyout of its own
  (screen, window, PowerPoint Live and so on)? If it opens a flyout, the flyout lands in a minimized call window where
  nobody sees it. Then «Показать экран» in the view must restore the call window and press Teams' share button there,
  so the user sees the flyout. If it calls `getDisplayMedia` directly, the view presses it without restoring.
- Public repo: no names of real people or companies in the code, tests, pictures or this document.
- Electron 45 on Windows. `moved` fires once, when a drag ends; that is the moment to decide on tucking, as NeonTunes
  uses `WM_EXITSIZEMOVE`.
- The look follows the app's rule: the share button's look and the tab's look are shown as pictures, in 2–3 variants,
  before the commit.

## Approaches

1. **The compact view does it (chosen).** Minimize the call window after a pick. Add the share and stop button to the
   existing view. Read the share state with `callView`. Tuck the view at the edge as NeonTunes does. Everything Teams
   desktop users expect sits in one small window that already exists.
2. **A floating bar across the top of the screen** with «Идёт показ · Остановить», as Teams desktop's share tray or
   Chrome's bar. Rejected: the user doubted it is convenient, and it would be a second always-on-top window next to
   the compact view.
3. **A stop button in the tray menu or as a hotkey only.** Rejected: hard to find, and it does not show that a share is
   on.

**The cards and the view in the same corner.** The design review found that the bottom-right first place puts the view
where Soroka's cards stand. The user chose among three options:

1. **The stack stands above the view (chosen).** The cards keep their full size, nothing is held back, and the stack
   comes back down when the corner is free.
2. **The cards turn into one-line chips above the view while it is in the corner**, opening on hover or click, and
   whole again once the corner is free. The incoming call card always stays whole. This is deferred: it can come
   later on top of option 1 if the stack above the view proves bulky.
3. **Message cards wait in the queue while the view is in the corner**, and only the call card shows. Rejected: with
   the view left in the corner, messages would come only after the call.

## The design

### The share state

- `callView` adds `sharing: boolean | null` to its result: `true` while Teams shows its stop control, `false` while it
  shows the share button, `null` when neither is found. `MiniView` carries it.
- **No flicker after a pick:** from a pick until Teams' page shows `sharing: true` (up to a few seconds), main treats the
  share as on. If the page never shows it, main falls back to the page's state after a short limit. The limit is the
  builder's call, about 5 s.

### Start and stop

- **After a pick**, `share:pick` gives Teams the stream, then minimizes the call window. It does this only when the
  picker opened for the call window's page and the call window exists. The existing `minimize` handler shows the view.
- **The view's button:**
  - While the share is on, it sends `mini:act` `'share'`, and main presses Teams' stop control in the call page.
  - While it is off, main presses Teams' share button, or restores the call window first if the recon shows a flyout.
  - `MiniAct` gains `'share'`.
- **When the share ends**, the call window comes back if it is minimized. "Ends" means the page's state goes from
  sharing to not sharing. A share that never came to the page (cancelled in the picker) does not count.

### Tucking at the edge

- **A pure function** decides it. It takes the view's bounds, the work area of the display the view is on, and whether
  another display continues past that edge. It returns `'left' | 'right' | null` and the bounds of the tucked window.
  - The view tucks only where no other display continues past the edge: dragging onto a second monitor is a move,
    not a tuck.
  - The threshold is `max(40, 16% of the width)`, the strip 32 px, the vertical position kept within the work area. The
    numbers come from NeonTunes' `MiniPlayerWindow`: `peekVisibleWidth 32`, `thresholdRatio 0.16`.
- **On `moved`** (the drag ended):
  - if the function says tuck, main remembers the place before the tuck, moves the window, and tells the page the
    side;
  - `state.miniAt` keeps the place before the tuck, not the tucked one, so the next call shows the view whole.
- **The tab** is a no-drag button over the visible strip, drawn by the page while it is tucked: an arrow towards the
  screen, with the tooltip «Вернуть». A click restores the place before the tuck and tells the page that the view is
  no longer tucked.
- The page cannot catch a press on a drag area, so the tab is the only way back. That is enough: NeonTunes also brings
  the player back from its tab.
- If the view's size changes while it is tucked (a fold or unfold from the tab side is impossible, but a look can change
  the card's width), the view stays tucked on the same side with the new width.

### The first place

`mini:size`, when nothing has been saved or the saved place is off every screen, puts the view at the bottom right of the
call's screen work area, 16 px from both edges. Before this change it went to the top right. When the view's height
changes (fold, unfold, a look), it keeps its bottom edge, so it does not grow past the taskbar. Before this change it kept
its top edge.

### The cards above the view

- **The stack's floor.** `toast.ts` places the stack from a floor: normally the bottom of the primary screen's work area.
  While the view is visible on the primary screen and its on-screen part would collide with the stack (it crosses the
  card column, the screen's right 392 px, inside the stack's height from the bottom), the floor is the view's top edge.
  The stack never goes past the top of the work area (`corner()` already clamps it).
- **What counts for a tucked view:** only its on-screen part, the 32 px strip. Tucked at the right edge, the strip is in
  the card column. Tucked at the left edge, it is not.
- **How `toast.ts` learns the view's place:** `calls.ts` hands it in the same way it hands the call card
  (`setRingCard`). `toast.ts` does not import `calls.ts`.
- **When the stack moves:** whenever the view shows, ends a drag (`moved`), tucks or comes back, changes size, or
  closes. It also moves when a card comes, changes height or goes, as now (`placeRing`). Cards move only after a drag
  ends, not during it.

### The cards out of a share

`cardWindow()` in `toast.ts` turns on `setContentProtection(true)` for every card made with it. The call card, if it is
made elsewhere, gets the same.

A side effect: the cards are also gone from the user's own screenshots (Win+Shift+S, Snipping Tool) and from any screen
recording. Soroka's page checks and pictures use `capturePage` and are not affected.

### Texts (uk / en / ru)

| Key | uk | en | ru |
|---|---|---|---|
| `mini.share` | Показати екран | Share screen | Показать экран |
| `mini.stopShare` | Зупинити показ | Stop sharing | Остановить показ |
| `mini.tab` | Повернути | Bring back | Вернуть |

### The log

`share: call window minimized after the pick`; `share: ended, call window back`; `compact view: tucked left|right` and
`… back`. Counts and states only, never names or titles.

## Tests

- **Unit tests:** the tuck function.
  - Below and at the threshold, on both sides.
  - Another display past the edge.
  - Clamping to the top and bottom.
  - A narrow card, where the 40 px minimum applies.
- **Unit tests:** the stack's floor.
  - No view, or a view on another screen.
  - A view in the corner.
  - A view high in the card column, clear of the stack.
  - A view tucked right, and one tucked left.
  - A view outside the card column.
- **Page checks** (`test/ui/mini.cjs`):
  - the share button in both the card and the bar, with its two states and the `'share'` act;
  - the tab only while tucked, on the correct side, and its click act.
- **Pictures** (`mini.shots.cjs`): sharing and not sharing; tucked left and right.
- **Live:**
  - the solo meeting for the selectors;
  - then a share from the picker: does the call minimize, does the view appear;
  - stop from the view: does the call window come back;
  - a tuck and a return;
  - a message card during a call: does it stand above the view;
  - a screenshot during a call, Win+Shift+S: is the card absent from it.

## Calls made in the design review (the author's, open to the user)

- **The place before the tuck** is where the view was dropped, pulled fully onto the screen, as NeonTunes' `Restore()`
  does.
- **`sharing: null` is not an end:** the call window never comes back on a state it could not read.
- **The picker opened from the minimized view** stands where the call window was. Electron gives a minimized window's
  restored bounds on Windows.
- **The threshold and the 32 px strip** are measured on the card's visible box, not on the transparent margin around
  it.
- **The work splits in two:**
  - tucking, the first place, the cards above the view and the cards' protection do not wait for the solo meeting;
  - the share button and the share state do.

## Left to the builder

- The exact time limit of the no-flicker hint after a pick.
- How the page learns that it is tucked: a field in the `mini` event or an event of its own.
- The look of the share button and of the tab, shown as 2–3 picture variants before the commit.
- Whether the tucked state also survives the view closing and reopening within the same call. Across calls it does not:
  `miniAt` keeps the place before the tuck.
