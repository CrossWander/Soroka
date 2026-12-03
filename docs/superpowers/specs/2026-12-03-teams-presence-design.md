# Teams' status by the computer, or always available

Asked for by the user 2026-12-03 («делай как написал с настройкой»), after Teams in Soroka kept showing them away while
they worked in other apps. A small change: this note is its whole design.

## What and why

Teams in a web page counts only input inside its own page: its idle tracker listens on `window` for scroll, wheel, touch,
mouse and key events, trusted or not, and 5 minutes without one marks the user inactive (Away). Soroka keeps Teams in a
window the user rarely touches, so the user shows away while working. Teams desktop goes by the whole computer.

- **Goal:** a setting «Статус у Teams»: «Як у Teams на комп’ютері» (default; available while the computer is in use, away
  5-6 minutes after it is left or locked) or «Завжди «Доступний»» (always, locked or not).
- **Non-goals:** no status set by Soroka (Busy, Do not disturb…); a status the user set in Teams by hand stays as Teams
  keeps it. No third «leave it to Teams» choice: that is the behaviour being fixed (add it if asked).
- **Anti-goals:** input that changes anything the user sees in Teams; an error dialog when the page is reloading.

## Approaches

1. **Soroka gives the page the input Teams counts (chosen):** once a minute, when the setting says so, an old-style
   wheel event (`DOMMouseScroll`) on Teams' `window`; nothing else in the page acts on it. While the computer is in use
   means `powerMonitor.getSystemIdleState(60) === 'active'`.
2. **Teams' own machine-activity preference** (`web.trackMachineActivity`). Rejected: it keeps the user available
   whenever the screen is unlocked, also when they left; and it is Teams' hidden preference, not Soroka's.
3. **Real mouse moves through the DevTools protocol.** Rejected: the same result with input the page shows (hover).

## Decided

- `src/presence.ts` holds the timer; `teams.ts` `nudgePresence()` the in-page event (the page's code lives there).
- The setting `presence` (`''` | `'always'`) in the schema, the General section after «Меню Office у Teams», texts in
  three languages.
- Checked by the settings schema test and the pages' checks; live by reading Teams' own idle state before and after.
