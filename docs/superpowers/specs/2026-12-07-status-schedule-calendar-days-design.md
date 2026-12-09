# Status schedule by calendar days — design

Approved by the user 2026-12-07 («да, делай план»). Changes `2026-12-05-status-schedule-days-design.md`.

## Why

On Monday 2026-12-07 the user's «Пн–Пт 18:01–09:01 Не в мережі» did nothing for Monday morning: a window past midnight
belonged to the day it starts on, so Monday 00:00–09:01 was Sunday evening's, and Sunday was not ticked. Ticking Sunday to
fix it reads as nonsense (Sunday is a weekend day with a whole-day window of its own). And a window found late with the user
at the computer was never set. The user's words: Offline after the working day until 9 the next morning; the weekend all
day; Monday as a working day; Soroka checks the day and the time by the computer.

## What changes

1. **Days are calendar days.** A window's times apply inside each ticked day:
   - `from < to` (13:00–14:00): that span of the day;
   - `from > to` (18:01–09:01): the day's morning `00:00–to` and its evening `from–24:00`;
   - `from === to` (00:00–00:00): the whole day.

   «Пн–Пт 18:01–09:01» is then Monday to Friday before 09:01 and after 18:01. Monday morning is Monday's. Saturday morning
   is not this window's (the weekend window covers it). Pieces are keyed as today (`from-to status|day HH:MM`, the morning
   piece starting 00:00), so each is set once.
2. **By the computer's clock, late or not.** The window in force now is set as soon as Soroka sees it: at start, after sleep
   (the minute's look), every minute. The «found over 30 minutes late: only once the computer is left» rule goes. The
   hands rule stays: not while the user has Soroka's Teams window shown and in use (the status menu would open under
   their hands); it waits until they leave it.
3. **Ends rounded to the nearest half hour.** Teams keeps a status until a half-hour slot of today, or «Today» (midnight).
   The end is rounded to the nearest slot (09:01 → 09:00, 14:10 → 14:00, 14:15 → 14:30), not up (09:01 → 09:30 kept the
   user Offline half an hour into the day). A piece whose rounded end is within a minute is not set.
4. **Off or asleep.** Soroka cannot run then; Teams itself shows the user Offline with no client online. The evening piece
   holds to midnight («Today»); the morning piece is set when the computer is on (at 00:00 if running, else at wake).

## Not changing

Which statuses Soroka replaces (only Available or Away, `autoStatus`); once per piece (`state.statusSet`); no nudge inside a
piece set; a status set by hand is never touched; the upper window wins where windows overlap.

## Approaches

- **Calendar days (chosen):** each ticked day's own morning and evening; matches how the user reads the row.
- Belongs to the start day (current): Monday morning needs Sunday ticked; rejected by the user.
- Either day ticked: Monday morning covered, but Saturday morning too from Friday, and the rule is harder to say in a note.

## Risks

- A user who wants Friday night until Saturday 09:00 without a weekend window now needs Saturday ticked (its morning). The
  note in settings says how a window past midnight reads.
- Switched on at 08:40 inside 18:00–09:00: the user shows Offline until 09:00 — what the schedule says, as asked.
