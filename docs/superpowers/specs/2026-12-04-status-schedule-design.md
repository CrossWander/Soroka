# Teams' status by a schedule: lunch, after work

Asked for by the user 2026-12-04: «по заданному времени переводить в определённый статус: на обед недоступен, после
работы не в сети или недоступен»; the times are their own, set in Soroka («отдельное время, что настраивается»), not the
quiet hours. This changes a non-goal of `2026-12-03-teams-presence-design.md` («no status set by Soroka»): Soroka now sets
one, at the times the user gave, and nothing else.

## What and why

Teams has no schedule for a status. It has a one-off «Длительность» (Duration): a status with an end time, which the
presence service keeps (`PUT v1/me/forceavailability/` with `desiredExpirationTime`; the server sends back
`forcedAvailabilityExpiryDate`). So a status set at a window's start ends on time on its own, with the PC asleep or off,
and shows on every device the user has (it is the account's status, not this computer's).

- **Goal:** two windows in the settings, each with its times and a status: «Обід» and «Після роботи». At a window's start
  Soroka sets that status through Teams' own Duration panel, until the window's end.
- **Statuses offered:** «Скоро повернуся» (BeRightBack), «Немає на місці» (Away), «Не в мережі» (Offline); «—» = the window
  is off (default for both). Values are Teams' categories.
- **Non-goals:** days of the week, holidays (a window on a day off does no harm; add a mask if asked). Undoing a status when
  the setting is turned off mid-window (it ends at the window's end; Teams' «Сбросить статус» ends it now). The older status
  menu without Duration (see Risks).
- **Anti-goals:** overwriting a status the user chose (Busy, Do not disturb, a meeting, a call, one set by hand); a Teams
  menu opening under the user's hands; a card every minute when something fails.

## Approaches

1. **Set the status with an end time through Duration, once at the window's start (chosen).** Exact time, ends on the
   server, every device, a status the user sets during the window wins for free. Cost: a path of about 8 clicks in Teams'
   menu, which can move with a Teams update.
2. **Only stop Soroka's presence nudge in the window, and let Teams go Away by itself.** No clicks at all. Rejected: only
   Away, about 5 minutes late, never Offline, and Teams on the phone keeps the user Available.
3. **Pick the status at the start, «Сбросить статус» at the end.** Fewer clicks. Rejected: the end needs Soroka awake, a
   PC asleep at the end leaves the status stuck, and the reset would wipe a status the user set during the window.

## Decided

- **Settings** (schema, `src/shared/settings.ts`): `lunchFrom`, `lunchTo`, `lunchStatus`, `offWorkFrom`, `offWorkTo`,
  `offWorkStatus`. Times are `time` (defaults 13:00–14:00 and 19:00–09:00: `time()` takes a default); statuses are `choice`
  (`''` | `BeRightBack` | `Away` | `Offline`, default `''`). One row of its own, `StatusSchedule.vue`, in General after
  «Статус у Teams»: two lines «Обід: [13:00]–[14:00] [status]» and «Після роботи: …», and a note: the status ends on its own
  at the window's end, even with the computer off; Teams takes the end in half hours (14:10 → 14:30); after work it holds
  to midnight and is set again after midnight if the computer is on.
- **The window now** is a pure function (`src/filters.ts`, next to `quiet()`): from the settings and a time, the window in
  force or none: its status, its end as a `Date`, and a key `<window>|<date>`. A window crossing midnight is two pieces with
  two keys: before midnight it ends at midnight («Сегодня» in Teams), after midnight at its `to`. The range test moves out
  of `quiet()` into `inRange(a, b, now)`, which both use. `from === to` or an empty time = off.
- **When Soroka sets it** (the presence timer, `src/presence.ts`, once a minute), all of:
  - a window piece in force whose key is not yet in `state.statusSet`, and `status === 'ready'`;
  - the piece began at most 30 minutes ago, or the computer is idle (`powerMonitor.getSystemIdleState(60) !== 'active'`).
    So a PC woken at 13:20 still gets the lunch status, but a PC switched on at 08:40 inside 19:00–09:00 does not start
    the day Offline: the user is at it (it is set only if they then leave it idle before 09:00);
  - not under the user's hands: the window hidden or minimized (`!windowInUse()`), or not focused while the computer is
    idle (a visible window on a second monitor at lunch);
  - Teams reads the user as Available or Away (Teams' automatic states; ru/uk/en words next to `setDnd` in `filters.ts`,
    the same limit). Any other status (a meeting, a call, Busy, Do not disturb, Be right back or Offline set by hand) →
    wait; the next minute looks again, to the piece's end.
  The key is saved before the clicks, as the digest does; a failure clears it and tries again the next minute, 3 times per
  key at most. The user hears of a failure once per Soroka version and failing step (`state.statusWarned`, as
  `state.checkWarned`): one error card, not in the quiet hours (then the flag stays unset and the next failure outside
  them shows it). The log has every failure.
- **Known limit, my call:** an Available or Away the user forced by hand reads the same as Teams' own, so Soroka replaces
  it for the window and it does not come back after. Nothing in the page tells them apart (seen live 2026-12-04): the
  menu's status radios stay unchecked for a forced status too, and the Duration panel keeps the end it was last given
  after the status has gone (reset, or expired), so it cannot tell either.
- **Inside a window with a status** Soroka does not nudge presence: if setting the status failed, Teams' own Away is the
  fallback, not a fake Available.
- **The clicks** (`teams.ts`, `setStatusUntil(category, end)`, in `serial()`): avatar `#idna-me-control-avatar-trigger` →
  `[data-tid="set-presence-status-menu-item"]` → `[data-tid="set-availability-duration"]` → the status dropdown
  `#set-availability-choose-availability-dropdown` → the category → the «reset after» dropdown
  `#set-availability-clear-availability-after-dropdown` → for an end today «Настраиваемое»
  `[data-tid="me-control-set-availability-menu-item-custom"]` and in `select[data-tid="custom-expiry-time-picker"]` the first
  enabled slot at or after the end; for an end past today «Сегодня» → «Готово» `#me-control-set-availability-update-availability-button`;
  Escape in `finally`. Only ids and data-tids that do not carry Teams' language; a missing step fails 502 «<step> not found
  in Teams», as `step()` does.
- **A status the user changes during the window** stays: the key is marked, Soroka does nothing more in that piece.

## Risks and what is not proven yet

From Teams' cached code only (2026-12-04 recon); one live look at the menu comes before any code: whether the dropdowns are
Fluent comboboxes or native selects and where the category value sits in the DOM, whether «Сегодня» and «Настраиваемое»
sit where the code says, and that the server keeps the end (status set, page reloaded, end reached). The live look needs
Soroka from source with DevTools, so the installed Soroka has to be closed for it (one instance per profile).

Teams' bundle has an older status menu (behind a feature flag) without Duration; then the path fails at step 3 and the
user gets one card per Soroka version. Teams drops a repeat of the same status within 10 seconds; harmless.

## Checks

- `inRange` and the window function: a plain window, a window crossing midnight before and after midnight, `from === to`,
  an empty time, a status `''`.
- The schema test (defaults, choices), the settings page check for the new row, the fixture.
- Live: the read-only look at the menu; then with the user's ok one window a few minutes from now: the status set, the
  end reached with Soroka closed, a status set by hand in the window left alone.
