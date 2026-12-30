# The user's own share: a frame, controls and a picture

Approved 2026-12-30 (clickable prototype: variants Н, В, З in the macOS look, frame 4, picture б).

## What the user gets while sharing a screen or a window
- **A red frame** around the screen, or around the one window and moving with it: 5 px for 2.5 s, then 2 px; amber on pause. Gone while the
  window is minimized.
- **Controls** at the right edge, of one of three looks (a setting in «Дзвінки»):
  - `tab` (default): a small tab with a dot and the time; a press slides out a narrow panel (mic, pause, stop, a small picture), folded by a
    press or 3 s after the mouse leaves;
  - `card`: the same tab, upright; a press slides out a card with a large picture;
  - `panel`: always open, at the bottom right, dimmed 2.5 s after the mouse leaves.
  Each can be dragged (the first two up and down) and keeps its place.
- **A row under the chats**: a small live picture (it grows over the list under the mouse), the time, pause, stop.
- The call's pill in the title bar turns red: «Ви показуєте · 3:12»; the call's compact view has the picture, pause and stop too.
- **Pause**: the viewers keep the last frame. **A minimized window**: said so, with a button that brings it back.

## Never in the share
The frame and the controls are windows Windows leaves out of a capture (`setContentProtection`, display affinity 17). For the frame the order
is protection, `showInactive()`, click-through: any other order loses it (measured 2026-12-29). Each window's affinity is read back once it is
shown; one that is not left out is closed at once. No `title` tips in the controls: Chromium draws them in a window of their own, which is
not protected. The viewers do see the chats window with its row if it is on the shared screen.

## How
- `src/shareFrame.ts`: one `BaseWindow` with no page, cut to a ring by `setShape`; a shared window is followed through user32/dwmapi (koffi).
- `src/ownShare.ts`: begins with the pick in Soroka's picker; each second asks Teams in its page (`getAllCalls`: shared, paused, muted), and
  ends when Teams, or the captured track, says so. Pause, resume and stop are Teams' own commands; a stop Teams does not carry out ends the
  captured track itself.
- The picture is Teams' own captured stream, kept by a wrapper of `getDisplayMedia` (`src/teamsPreload.ts`): no second capture. Soroka's own
  windows get a small JPEG a second, only while they show it.
- Pause is off in Teams web: `calling.enableScreenSharePauseResume` joins the settings of `src/callMode.ts`, so it is there with «Вікно
  дзвінка від Teams» on.
- `web/sharing/`: the controls. `src/shareRow.ts`: the row in Teams' page.
- `src/clearWindow.ts`: every see-through window of Soroka's (cards, the compact view, the call's flight, the controls). Fixed on the way: with no
  GPU, as Soroka runs, Windows refuses to keep an Electron `transparent` window out of a capture, so the viewers saw the cards and the compact
  view. An ordinary window whose alpha the compositor takes looks the same and is kept out (measured 2026-12-30).
- Teams asks «you are sharing, leave?» at its Leave: Soroka's own leave (`src/teamsCalls.ts hangUp`) answers it, the user has pressed Leave already.

## Not done
The old way of a call (to be deleted) has no row under the chats and no pause. Frosted glass is not available on Windows 10. Known limits: the tips of
the cards' buttons (`title`) are windows of Chromium's own, seen by the viewers while the mouse rests on a button; on another virtual desktop
the frame and the controls of a shared screen are not there, though the share goes on.
