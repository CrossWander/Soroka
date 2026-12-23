# The Mail's Calendar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a second tab «Календар» in the mail's panel: a month with dots, the picked day's meetings under it.

**Architecture:** a new `src/calendar.ts` reads a month over EWS through `mail.ts` `ask()`, keeps it in memory and gives the page
lines without links. `web/notices` gets the tab and a component that draws the month. What both sides must agree on (the days of
the grid, which day a meeting is on) is in `src/shared/calendar.ts`.

**Tech Stack:** Electron 45, TypeScript, Vue 3, vitest, the UI checks in `test/ui`. No date library: `Date` and `Intl`.

**Spec:** `docs/superpowers/specs/2026-12-23-mail-calendar-design.md`

## Global Constraints

- Never in the log: a subject, a place, a link, an id. Counts and the server's status only.
- Links stay in the main process; months in memory only. The reminders and `mail-meetings.json` do not change.
- No server address, company name or login in the repo: tests use `https://mail.example.test/owa/`.
- Every text in `src/i18n.ts` in uk, en, ru. No new dependency.
- «Зустрічей немає» only for a month that was read.
- Days by the local clock (`new Date(y, m, d)`), never by adding 86 400 000: the clock changes twice a year.
- Commits by path, English, no Co-Authored-By, only after the user's ok; `src/teamsWindow.ts` (the black-picture check) stays out.

## Review Focus

- No VPN and ten months flipped through quickly: at most the one being read and the last one are asked for, or the letters and the
  reminders would wait behind ten 15-second requests (Task 1 test).
- A month not read, for the VPN or a refused password: it says so, never «Зустрічей немає» (Task 1 and Task 2 tests).
- A meeting past midnight, a holiday of three days, the day the clock changes: on each of its days and no other (Task 1 test).
- A meeting cancelled only by the word in its subject, or declined: no dot, no line, not in «7 зустрічей» (Task 1 test).
- Another mailbox saved, or none, with months still in memory: nothing of the old one is shown (Task 1 test).

---

### Task 1: The months

**Files:**
- Create: `src/shared/calendar.ts`, `src/calendar.ts`, `test/calendar.test.ts`
- Modify: `src/meetingsDue.ts` (`due`'s filter), `src/mail.ts` (`lineOf`), `src/ews.ts` (`calendarRequest`), `src/notices.ts`
  (`notices:open`), `src/shared/ipc.ts`, `src/preload.ts`, `src/main.ts` (the import), `test/ews.test.ts`

**Interfaces:**
- Consumes: `ask(body)`, `mailSite()`, `mailBad()`, `mailMeetings()` (mail.ts); `parseMeetings` (ews.ts); `inMeeting(title)`
  (calls.ts); `toPanel(event)` (panel.ts).
- Produces, `src/shared/calendar.ts`:

```ts
export type Meeting = { id: string; title: string; place: string; start: number; end: number; allDay: boolean; join: boolean };
// at: when the month was read, 0 never (the meetings are then those kept for the reminders)
export type Month = { meetings: Meeting[]; at: number; reading: boolean; failed: '' | 'away' | 'refused' };
export function monthDays(year: number, month: number): number[]; // each day's start, whole weeks from a Monday; month 0–11
export const onDay: (m: { start: number; end: number }, day: number) => boolean;
```

- Produces, IPC: `'calendar:get': (year: number, month: number) => Month`, `'calendar:join': (id: string) => unknown`, event
  `calendar` (a read ended: the page asks again).
- Produces, `src/meetingsDue.ts`: `goesOn(m: MailMeeting): boolean` (not cancelled by the mark or the word, not declined), used by
  `due` too; `placeOf(m: MailMeeting): string` (the place without a link in it), used by mail.ts `lineOf` too.
- Produces, `src/notices.ts`: `openMeeting(link: string)`, the body of `notices:open` for a meeting.

- [ ] **Step 1: Write the failing tests for the days** in `test/calendar.test.ts` (`process.env.TZ = 'Europe/Kyiv'` before any
  `Date`, as in `test/meetingsDue.test.ts`)

```ts
test('the grid: whole weeks from Monday', () => {
  const d = (y: number, m: number) => { const all = monthDays(y, m); return [all.length, new Date(all[0]!).toDateString(), new Date(all.at(-1)!).toDateString()]; };
  expect(d(2026, 11)).toEqual([35, 'Mon Nov 30 2026', 'Sun Jan 03 2027']);
  expect(d(2027, 1)).toEqual([28, 'Mon Feb 01 2027', 'Sun Feb 28 2027']); // four weeks exactly
  expect(d(2027, 4)).toEqual([42, 'Mon Apr 26 2027', 'Sun Jun 06 2027']);
  for (const m of [2, 9]) expect(monthDays(2027, m).every(t => new Date(t).getHours() === 0)).toBe(true); // the clock changes
});
test('a meeting is on each of its days and no other', () => {
  const at = (d: number, h = 0) => new Date(2026, 11, d, h).getTime(), days = (m: { start: number; end: number }) => [22, 23, 24, 25, 26].filter(d => onDay(m, at(d)));
  expect(days({ start: at(23, 10), end: at(23, 11) })).toEqual([23]);
  expect(days({ start: at(23, 23), end: at(24, 1) })).toEqual([23, 24]);
  expect(days({ start: at(23), end: at(26) })).toEqual([23, 24, 25]); // three whole days: the end is not one of them
  expect(days({ start: at(23), end: at(23) })).toEqual([23]);
});
```

- [ ] **Step 2: Run** `npx vitest run test/calendar.test.ts`. Expected: FAIL, `src/shared/calendar` not found.
- [ ] **Step 3: Implement** `monthDays` and `onDay`. Run again. Expected: PASS.
- [ ] **Step 4: Write the failing tests for the reading**, with `ask`, `mailSite`, `mailBad`, `mailMeetings`, `inMeeting`,
  `toPanel`, `handle` made up as in `test/letters.test.ts`. The tests and what each asserts:
  - `'a month: asked once, given without links'`: the first `calendar:get(2026, 11)` gives `{ at: 0, reading: true }`; after the
    answer `toPanel('calendar')` was called once and the next get gives the meetings, sorted all-day first, then by start; no
    value in the JSON holds `https:`; the request's range is `monthDays`' first day to the day after its last.
  - `'again after 5 minutes, not before'`: gets at 0:00, 4:59 and 5:00 send 2 requests.
  - `'flipped through ten months with no answer: two requests'`: ten gets in a row, `ask` hanging for 15 s; `ask` was called for
    the first month and the last one only.
  - `'no answer: away, tried again in a minute, said once in the log'`: `failed: 'away'`, `at: 0`; the meetings are
    `mailMeetings()` of that month; ten minutes of gets log one `mail: the calendar not read (no answer)`.
  - `'a month read before and no answer now'`: the old meetings, the old `at`, `failed: 'away'`.
  - `'a refused password'`: `mailBad()` true gives `failed: 'refused'`.
  - `'not shown: cancelled by the mark, by the word, declined'`: `IsCancelled`, `«Скасовано: Звіт»`, `response: 'Decline'` are not
    in the answer; `Tentative` and `NoResponseReceived` are.
  - `'another mailbox, or none'`: `savedAt` changed: the old month's meetings are not given; `mailSite()` null: `{ meetings: [],
    at: 0, reading: false, failed: 'away' }` and no request.
  - `'join'`: `join` is true only for an id whose link is known in `mailMeetings()` and with `inMeeting` false; `calendar:join(id)`
    opens a Teams link through `takeLink`, another one in the browser, an unknown id does nothing, twice within a second opens once.
  - `'the log'`: `mail: the calendar read, 3 meetings`; no subject in any line.
  In `test/ews.test.ts`: `calendarRequest` asks for `MaxEntriesReturned="1000"` (a busy month past 200 would lose its last days).
- [ ] **Step 5: Run** both files. Expected: FAIL, `src/calendar` not found; the ews test on 200.
- [ ] **Step 6: Implement** `src/calendar.ts`: a `Map` of months by `savedAt|year-month` (so another mailbox never matches), each
  `{ meetings, at, tried, failed }`. A get returns what is kept and starts a read when `at` is older than 5 minutes and `tried`
  than 1. One read at a time; a month wanted meanwhile replaces the one waiting. Then `goesOn`, `placeOf`, `openMeeting`, 1000.
- [ ] **Step 7: Run** `npx vitest run`, `npm run check`, the load-order script. Expected: all pass, 0, `read while still loading: 0`.
- [ ] **Step 8: Commit** after the user's ok: `The mail's calendar by months: read on demand, one request at a time`

### Task 2: The tab

**Files:**
- Create: `web/notices/Calendar.vue`
- Modify: `web/shared/PanelHead.vue`, `web/notices/App.vue`, `src/i18n.ts`, `test/ui/notices.mts`, `test/ui/notices.shots.mts`,
  `README.md`, `README.uk.md`, `docs/superpowers/specs/2026-12-23-notices-bell-design.md` (a «Changed» note: the count on the tab)

**Interfaces:**
- Consumes: Task 1's IPC and `src/shared/calendar.ts`; `dayLabel`, `dayOf`, `hm` (web/shared/day.ts).
- Produces: `PanelHead` with `tab: 'drafts' | 'summary' | 'notices' | 'calendar'` and the event `tab` for the mail's two.

Texts (uk, en, ru):

| key | | | |
|---|---|---|---|
| `cal.tab` | Календар | Calendar | Календарь |
| `cal.prev` / `cal.next` | Попередній місяць / Наступний місяць | Previous month / Next month | Предыдущий месяц / Следующий месяц |
| `cal.none` | Зустрічей немає | No meetings | Встреч нет |
| `cal.allDay` | весь день | all day | весь день |
| `cal.on` | триває | now | идёт |
| `cal.at` | Оновлено: {t} | Updated: {t} | Обновлено: {t} |
| `cal.reading` | Читаю… | Reading… | Читаю… |
| `cal.old` | Не оновлено | Not updated | Не обновлено |
| `meet.one` / `few` / `many` / `other` | зустріч / зустрічі / зустрічей / зустрічі | meeting / meetings ×3 | встреча / встречи / встреч / встречи |

Kept as they are: `quick.today` (the button), `mail.notRead`, `mail.refused`, `mail.join`, `unread.*` (the badge's `aria-label`).

- [ ] **Step 1: Write the failing UI checks** in `test/ui/notices.mts` (the made-up app answers `calendar:get`):
  - `tabs`: «Пошта» with a red `3`, `aria-label` «Пошта, 3 непрочитані»; none unread: no badge; 100: `99+`; «Календар» pressed
    shows the grid and no letter, «Пошта» pressed brings the list back; ✕ closes from both.
  - `framed` in uk, en, ru with 100 unread: ✕ ends left of 222 px, the tabs do not touch it.
  - `month`: the title «Грудень 2026» (no «р.»), Monday's column first, 35 days; ‹ › ask for the neighbouring month (12 → 1 turns
    the year); «Сьогодні» comes back; a pale day pressed turns the month and is picked.
  - `dots`: 0, 1, 3, 4 and 7 meetings give 0, 1, 3 dots, 3 and «+1», 3 and «+4»; the day's `aria-label` «17 грудня, 7 зустрічей».
  - `day`: the heading «17 грудня, четвер · 7 зустрічей»; seven lines, the all-day one first; the last one reachable by the
    list's own scroll while the grid stays; a subject with `<b>`, an emoji and 300 characters on one line, no wider than 360 px.
  - `now`: over: pale; going on: «триває» and «Підключитися»; in 14 minutes: the button; in 20 minutes, and with `join: false`:
    none. The button sends that id to `calendar:join`.
  - `not read`: `at: 0` with `reading`: «Читаю…»; `away`: `mail.notRead`; `refused`: `mail.refused`; `at` set and nothing that
    day: «Зустрічей немає».
  - `keys`: Tab enters the grid once, → ↓ move by 1 and 7 days, past the month's end the month turns; the next Tab leaves it.
  - `low window`: at 360 × 312 the day's last meeting can be scrolled to.
  - The checks that read `.ptabs h1` and `.pcount` now read the tab and its badge.
- [ ] **Step 2: Run** `npx vite build`, then `electron.exe test/ui/notices.mts`. Expected: the new
  checks FAIL, the list's own pass.
- [ ] **Step 3: Implement.** `Calendar.vue` holds the shown year and month, the picked day and `now` (every 30 s); it asks
  `calendar:get` on opening, on a turn, on the event `calendar` and each minute (the app reads only what is 5 minutes old). An
  answer for a month no longer shown is dropped. The month's name: `toLocaleDateString(locale(), { month: 'long' })` with a capital
  letter and the year after it. Colours only from `--accent`, `--chip`, `--muted`, `--line`.
- [ ] **Step 4: Run** the page's checks. Expected: PASS.
- [ ] **Step 5: Pictures** through `test/ui/shots.mts`: today, a day of seven, a month not read, the head at the window's top, in both
  themes; beside the approved `cal2-dark.png`. Show them to the user.
- [ ] **Step 6: Docs:** one sentence on the tab in both READMEs; the note in the bell's spec.
- [ ] **Step 7: Run** `checks.sh`. Expected: build 0, check 0, all tests and UI checks pass.
- [ ] **Step 8: Commit** after the user's ok: `The mail's calendar beside the letters: a month with dots, the picked day's meetings`

## Live check, after the install

- The log: `mail: the calendar read, N meetings`; December's days against the mail's own page.
- A month flipped to January and back; the VPN off: a day of next week still there, a day of January says it was not read.
- «Підключитися» on a real meeting going on.
