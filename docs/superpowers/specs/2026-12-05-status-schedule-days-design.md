# The status schedule: windows of the user's own, by days of the week; Teams' status by days

Asked for by the user 2026-12-05: more windows than two, or other ones («может людям нужно больше или нужно другие
вовсе»); each by days of the week («с днями недели прям хорошо, условно на выходных статус точно не должен меняться»);
«Не беспокоить» among the statuses; and the presence setting by days too («да, и вторую тоже, по дням недели»). Builds on
`2026-12-04-status-schedule-design.md`: what it decided stands unless changed here; its non-goal «days of the week» is
lifted. A small change: this note is its whole design.

## What and why

- **Goal:** the two fixed windows (lunch, after work) become a list the user fills: each window is its days (Mon…Sun),
  its times and its status; «+ window» adds one, «✕» removes one. «Статус у Teams» (presence: Soroka keeps the user
  Available) gets days too: on a day not ticked Soroka does not touch the status at all, and Teams on the web goes Away
  by itself, as it does without Soroka.
- **Statuses:** «Скоро повернуся» (BeRightBack), «Немає на місці» (Away), «Не в мережі» (Offline), and now «Не турбувати»
  (DoNotDisturb). «—» = the window is off.
- **Non-goals:** names for windows (the days and times say which is which); «Зайнятий» (Busy: not asked); holidays, dates,
  a calendar; reordering windows (overlap is settled by order; a user who needs another order removes and adds).
- **Anti-goals:** Soroka changing the status on a day the user left unticked; the windows a user has today changing days
  without their doing; everything the first design ruled out (a status the user chose overwritten, a Teams menu under the
  user's hands, a card every minute on a failure).

## Approaches

1. **A list of windows, every day.** Simple, but neither a weekend nor a short Friday can be set. Dropped by the user.
2. **A list of windows, each with its days (chosen).**
3. **One «working days» setting that gates both the nudge and the windows.** One place to tick, but a Friday-only window
   or a weekend window is impossible, and the nudge and the windows are two different things. Rejected: days go on each.

Storage, my call: **typed list settings** (a new kind each: `windows`, `days`) rather than one text value like
`1-5 13:00-14:00 Away; …`, which would be a small language to parse and check while the page edits fields anyway.

## Decided

- **Settings** (`src/shared/settings.ts`):
  - `statusWindows`, kind `windows`: `{ days: number[]; from: string; to: string; status: '' | StatusCategory }[]`. Days
    are JavaScript weekdays (0 = Sunday … 6 = Saturday), no repeats; times `HH:MM` or `''`; at most 10 windows; exactly
    these four fields. Default: today's two defaults (13:00–14:00 and 19:00–09:00, status `''`), Mon–Fri.
  - `presenceDays`, kind `days`: weekdays as above. Default Mon–Fri.
  - `Settings` maps `windows` to that array and `days` to `number[]`; `validate` checks both kinds fully (a page or the
    local API may send anything).
  - **Migration** (`migrate`): a settings.json with any of `lunchFrom … offWorkStatus` and no `statusWindows` → two windows
    from those values with **all seven days**, so the user's schedule does not change by itself; the six old keys are
    dropped. `presenceDays` absent → Mon–Fri for everyone, the user's call: an update stops the weekend nudge (say so in
    the release text).
- **A window** (`src/schedule.ts`):
  - belongs to the day it starts: its days are checked for that day; past midnight, a window that crosses it checks
    yesterday's weekday (Friday's 18:01–09:01 runs to Saturday 09:01; Saturday has no evening of its own unless ticked);
  - `from === to` is a whole day: 24 hours from `from` (00:00–00:00 is the calendar day); an empty time or status `''`
    is off;
  - where windows overlap, the one higher in the list wins;
  - a piece's key is `<from>-<to> <status>|<date> <time>` of the piece's start, not the row's place: removing a row above
    does not set a window again, and a window edited mid-way is a new one (set if still due: within 30 minutes of its
    start, or once the computer is left), which also settles the deferred minor «mid-window edits wait for the next
    window»;
  - pieces across midnight, `due`, `holdNudge`, `autoStatus` as before.
- **Presence** (`src/presence.ts`): the minute's nudge only when today's weekday is in `presenceDays`, in both modes
  (by the computer's use, always). The windows do not look at `presenceDays`; each has its own days.
- **«Не турбувати»:** Teams' Duration panel lists Available, Busy, Do not disturb, Be right back, Away, Offline, so DND is
  position 2 (3–5 are proven live); one read-only look confirms it before the code. With «Тихо, коли в Teams „Не
  турбувати“» on, Soroka's cards are quiet in a DND window too (`quiet()` reads Teams' DND): wanted. A DND the schedule
  set is not Teams' own (`autoStatus`), so a window right after it waits until it ends.
- **The page:** `StatusSchedule.vue` draws a line per window: seven day toggles (`Пн … Нд`, `aria-pressed`), from, to,
  status, «✕»; «+ вікно» under the list (hidden at 10). Any change saves the whole list; a list refused → the footer says
  why and the line stays as typed, marked, as `useField` does for one field. «Статус у Teams» becomes a row of its own
  (`Presence.vue`): its choice and the same day toggles. The toggles are one component (`Days.vue`, two users). Texts in
  three languages; the schedule's note says: a window's days, a window past midnight belongs to its start day, the upper
  one wins, 00:00–00:00 is all day, Teams takes the end in half hours; the presence note: on other days Soroka leaves the
  status to Teams.

```
Статус у Teams        [Як у Teams на комп'ютері ▾]   Пн Вт Ср Чт Пт Сб Нд
Статус за розкладом   Пн Вт Ср Чт Пт Сб Нд   [13:00]–[14:00]  [Немає на місці ▾]  ✕
                      Пн Вт Ср Чт Пт Сб Нд   [18:01]–[09:01]  [Не в мережі ▾]     ✕
                      + вікно
```

Left to the builder: where the day toggles go if a line does not fit the column (above the times is fine).

## Checks

- `schedule`: a window only on its days; past midnight the start day counts; 00:00–00:00 and 09:00–09:00 as whole days;
  the upper window wins; the key unchanged when a row above goes, changed when the window is edited; DND's position.
- `settings`: `validate` for `windows` (a good list, 11 windows, a day 7, a repeated day, a bad time, an unknown status,
  a fifth field, not an array) and `days`; `migrate` from the old keys (all days, old keys gone) and for a new user.
- The settings page check: «+ вікно» adds a saved line, «✕» removes it, a day toggle and the presence days are saved.
- Live: a read-only look at the Duration panel's list (DND's place); then, with the user's ok, one DND window a few
  minutes ahead.
