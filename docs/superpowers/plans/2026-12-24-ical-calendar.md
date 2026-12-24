# A Calendar by Its iCal Link — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gmail and other mail get the calendar and the reminders Exchange has, by the calendar's secret iCal link given in the settings.

**Architecture:** a mailbox splits into two lines of questions, letters and calendar, each with its own turn, its own refusal and its
own «since when it does not answer»; for Exchange both are one line, as now. The link is a second kind of calendar: `src/icalLink.ts`
fetches the file, `src/icalWorker.ts` works the meetings out in a worker thread by `src/ical.ts` over the library `ical.js`.

**Tech Stack:** Electron 45, TypeScript, Vue 3, vitest, the UI checks in `test/ui`; new: `ical.js` 2.2.1 (MPL-2.0, no dependencies),
pinned exactly.

**Spec:** `docs/superpowers/specs/2026-12-23-any-mail-design.md` (items 3, 4 and 6 of «The change», «Found out before the code» 1–3, «For the
next steps»). The user's words: «начинай календарь iCal» (2026-12-24).

## Global Constraints

- The link is a secret like the password: in the same encrypted file, never shown back, never in the log or in an error's text; the
  field hides it as a password's does. The log has counts, states and the kind of mail.
- `https:` only (`webcal:` is read as `https:`, also after a redirect), 20 MB at most, 15 s at most for the whole file; no cookies sent.
- The file is asked for every 10 minutes for the reminders, and again when a month is looked at or a meeting is about to start,
  but not twice within 55 s. Worked out again only when its text changed (`DTSTAMP` lines aside: Google writes the time of the answer there).
- The working out goes in a worker thread, one per question, 30 s at most.
- Letters and calendar are connected apart: either may be there without the other, and one failing never stops the other.
- An Exchange mailbox and a Gmail one saved by the version before go on without being saved again; the log lines of Exchange stay as they are.
- Every text in `src/i18n.ts` in uk, en, ru. Tests use `example.test` and made-up people alone.
- Commits by path, English, no Co-Authored-By, only after the user's ok; `src/teamsWindow.ts` (the black-picture check) stays out.

## Review Focus

- One meeting in the file with a broken line or an impossible repeat rule (the library throws at the whole file then): only that meeting is
  missing (Task 2 test).
- Google answers 404 for some minutes though the link is good: the kept week goes on reminding and nothing says the link is dead before an
  hour of it (Task 1 test).
- A calendar added to a Gmail connected before: the app password need not be typed again (Google shows it once), and a changed address
  or server never gets the saved one (Task 4 test).
- A meeting that is in the work calendar and in Gmail's: one card, not two; two different meetings at the same time: a card each (Task 1 test).
- A repeating meeting over the change of the clock, one of its times moved to another week, one deleted: each at its right hour, none
  twice (Task 2 test).

---

### Task 1: Letters and calendar as two lines of a mailbox

**Files:**
- Modify: `src/mailbox.ts`, `src/accounts.ts`, `src/mail.ts`, `src/calendar.ts`, `src/letters.ts`, `src/meetingsDue.ts`, `src/exchange.ts` and
  `src/imap.ts` (the types of what they return), `src/shared/calendar.ts` (`Month.failed`), `web/notices/Calendar.vue` (its word), `src/i18n.ts`
- Test: `test/accounts.test.ts`, `test/mail.test.ts`, `test/calendar.test.ts`, `test/letters.test.ts`, `test/meetingsDue.test.ts`

**Interfaces:**
- `src/mailbox.ts`: `Mailbox` becomes two types, and `Login` gets the link:

```ts
export type Login = { kind: MailKind; url: string; user: string; password: string; server?: string; ical?: string; since: number }; // password '': no letters
export type Letters = { page: string; counts(): …; letters(after: Date): …; opened?(id: string): …; check(): Promise<Answer<unknown>>; close?(): void };
export type Calendar = { meetings(from: Date, to: Date): Promise<Answer<MailMeeting[]>>; links?(of: MailMeeting[]): Promise<Answer<Map<string, string>>>; check(): Promise<Answer<unknown>> };
```

- `src/accounts.ts`: `Account` loses `ask`, `refused`, `bad`, `away`, `backAt` and `calendar: boolean`; each is a line's now:

```ts
export type Line<B> = { ask<T>(question: (box: B) => Promise<Answer<T>>): Promise<Answer<T>>; refused(): boolean; bad(): boolean; away: number; backAt: number };
export type Account = { id: number; kind: MailKind; page: string; name(): string; say(line: string): void; close(): void;
  letters: Line<Letters> | null; calendar: Line<Calendar> | null }; // Exchange: the same line twice
export function tell(key: 'mail.refused' | 'mail.linkGone' | 'mail.notRead' | 'mail.linkNotRead', a?: Account): void; // once a day for each key and mailbox
```

- `src/meetingsDue.ts`: `dueKey` goes; `export type Shown = { what: 'soon' | 'start' | 'beside'; m: MailMeeting }`;
  `isShown(shown: readonly Shown[], what, m): boolean`; `due(meetings, now, shown: readonly Shown[])`.
- `Month.failed: '' | 'mail.refused' | 'mail.linkGone' | 'mail.notRead' | 'mail.linkNotRead'`: the text's key itself, the first in this order among the calendars.
- A line of a link says `refused` by `signIn: 'refused'` as a password's does, and `taken` when the file came. Its rule differs: `bad()` only
  after an hour of refusals, and it is asked on, every 10 minutes; `taken` ends it. A password's rule stays: twice, 10 minutes apart, then nothing.

The rule for «the same meeting», of any two calendars: the same start, and the same id, or the same link when both have one, else the same
subject (case and spaces at the ends aside).

- [ ] **Step 1: the failing tests.** `test/meetingsDue.test.ts`: «a meeting of two calendars is one»: with a start card shown for
  `{ id: 'A', subject: 'Звіт', link: L }`, `due` gives nothing for `{ id: 'B', subject: 'звіт ', link: L }`, nothing for `{ id: 'B', subject: 'Звіт' }` with no link, and
  gives `{ id: 'B', subject: 'Звіт', link: OTHER }` and the same one an hour later. `test/accounts.test.ts`, with a stand-in calendar beside
  imap: «a refused password does not stop the calendar, a dead link does not stop the letters»; «a link is dead after an hour of refusals and is asked on»
  (refusals at 0, 10, … 50 min: `bad()` false, at 60 min true and the card `mail.linkGone` once; `taken` at 70 min: false); «a slow
  file does not hold the letters' question». `test/mail.test.ts`: a link that came with the meeting is not replaced by the kept one of the same id and change key.
- [ ] **Step 2: run them.** `npx vitest run test/meetingsDue.test.ts test/accounts.test.ts test/mail.test.ts`; expected: the new ones fail.
- [ ] **Step 3: implement.** In `accounts.ts` the body of `ask` moves into `line(box, link: boolean, a)`; `account(login)` makes `letters` when there is a
  password, `calendar` from `login.ical` else from Exchange's own box. `calendarOf(login, say): Calendar | null` gives null for `login.ical` till Task 3.
  `mail.ts`, `calendar.ts` and `letters.ts` skip an account without their line. `mail.ts read`: `m.link ??= known`.
- [ ] **Step 4: all checks.** `bash "<scratchpad>/checks.sh"`; expected: build 0, no failed test, UI 334 PASS (nothing visible changed).
- [ ] **Step 5: commit** `The letters and the calendar of a mailbox are asked apart, and a meeting of two calendars reminds once`

### Task 2: The meetings of an iCal file

**Files:**
- Create: `src/ical.ts`, `test/ical.test.ts`
- Modify: `package.json`, `package-lock.json` (`npm install --save-exact ical.js@2.2.1`), `NOTICE` (the library, its licence and where its source is),
  `src/mailbox.ts` and `src/imap.ts` (`plain` moves there as `plainAddress`)

**Interfaces:**
- Produces, `src/ical.ts` (apart from Electron):

```ts
export type Job = { text: string; from: number; to: number; user: string; gmail: boolean; of: number }; // of: the mailbox's id
export function meetingsIn(job: Job): { meetings: MailMeeting[]; broken: number }; // broken: events that could not be read, left out
```

- `src/mailbox.ts`: `plainAddress(address: string | undefined, gmail: boolean): string`.
- A meeting's id: `${of}:${uid}:${ms of the repeat's own time, '' for a single one}`; `changeKey: ''`; `link` always known, `''` when none;
  `response: 'Decline'` when the user's own `ATTENDEE` has `PARTSTAT=DECLINED`, else `''`; `cancelled` by `STATUS:CANCELLED`.
- The file is taken by its `VEVENT` and `VTIMEZONE` blocks, each parsed on its own: the library throws at the whole file for one bad line.
  The moved times (`RECURRENCE-ID`) are handed to their repeating meeting and also listed by themselves; both give the same id, so each is there once.
- The link: `linkIn` over the place, the description, `CONFERENCE`, `X-GOOGLE-CONFERENCE`, `X-MICROSOFT-SKYPETEAMSMEETINGURL`, `URL`. Subject and place by `oneLine`.

- [ ] **Step 1: the failing tests** (`process.env.TZ = 'Europe/Kyiv'`; a helper builds a file of events with the zone's `VTIMEZONE`). One test each:
  - a single meeting in UTC, in a zone, with `DURATION`, with no zone (the computer's own), all day (`VALUE=DATE`: local midnight to midnight, `allDay`);
  - a daily one from 23.10.2026 10:00 Kyiv: 07:00Z on the 24th, 08:00Z on the 25th; out by `EXDATE`; one moved from 23.12 to 30.12: absent on the 23rd,
    there once on the 30th when only that week is asked for; a moved one whose repeating meeting is not in the file; `RANGE=THISANDFUTURE`; `RDATE` keeps the first time;
  - a series begun in 2017 gives only the asked days; one that starts before `from` and goes on into it is there; `start === to` is not;
  - `STATUS:CANCELLED` → `cancelled`; `olena.pryklad+x@gmail.com` declined for the user `olenapryklad@gmail.com` → `'Decline'`, another's refusal is not the user's;
  - the link from each of the six places; an escaped `Звіт\, план` → `Звіт, план`; no `SUMMARY` → `''`;
  - a line without a colon, `RRULE:FREQ=OFTEN`, `DTSTART:2026-12-24` and no `DTSTART`, each in an event of its own beside a good one: the good one alone, `broken: 1`, no throw.
- [ ] **Step 2: run them.** `npx vitest run test/ical.test.ts`; expected: fail, no such module.
- [ ] **Step 3: implement `meetingsIn`.** A repeating one is walked from its start; a time before `from` by more than its length and two days
  is passed by its date alone, without the zone's sum. An event the library throws at is left out and counted.
- [ ] **Step 4: run them, then the measure** (the made-up file of 8000 meetings and 60 repeating ones, `<scratchpad>/icalperf`): tests pass, five weeks in under 6 s.
- [ ] **Step 5: commit** `The meetings of an iCal file: repeating, moved, cancelled and declined ones, with their join links`

### Task 3: A calendar by its link

**Files:**
- Create: `src/icalLink.ts`, `src/icalWorker.ts`, `test/icalLink.test.ts`
- Modify: `src/accounts.ts` (`calendarOf`)

**Interfaces:**
- Consumes: `Calendar`, `Login`, `Answer` (Task 1), `Job`, `meetingsIn` (Task 2).
- Produces: `icalLink(login: Login, say: (line: string) => void): Calendar`; `linkUrl(typed: string): string` (`webcal:` → `https:`; throws for anything
  that is not `https:` then). `check()` is the meetings of the next 7 days.
- Its answers: `null` with no answer (`say('no connection to the calendar')` once till it is back); else `why`: the status (`'404'`), `'page'` (not `BEGIN:VCALENDAR`), `'big'`, `'slow'` (the worker over 30 s),
  `'broken'` (the worker failed), `'OK'`. Events left out are said by their number, once till it changes. `signIn: 'refused'` for 401, 403, 404 and 410 and for `'page'`; `'taken'` when a calendar came, worked out or not.
- `src/icalWorker.ts`: `parentPort!.postMessage(meetingsIn(workerData))`, nothing more. Tried on 2026-12-24: a worker starts from inside the packed `app.asar`.

- [ ] **Step 1: the failing tests**, `net.fetch` and `Worker` stood in for (the stand-in worker runs `meetingsIn`):
  - the request: `https`, `credentials: 'omit'`, `cache: 'no-store'`; an answer that ended on `http:` after a redirect is none;
  - 404 → `{ value: null, why: '404', signIn: 'refused' }`; 503 → no `signIn`; an HTML page → `'page'`; a stream over 20 MB is cut off at 20 MB → `'big'`; no answer in 15 s, the body too → `null`;
  - two questions within 55 s: one request; the same text but for `DTSTAMP`: the worker is not started again for the same days, for other days it is; a changed text: again;
  - a worker silent for 30 s is ended → `'slow'`;
  - nothing `say` was given and no `why` has any part of the link in it, for an error whose message has the link.
- [ ] **Step 2: run them**; expected: fail, no such module.
- [ ] **Step 3: implement**, and `calendarOf` gives `icalLink` for a login with a link.
- [ ] **Step 4: all checks**, then the built one inside a packed app: `electron-builder --dir`'s `app.asar` loaded by a one-off, a made-up file worked out by `dist/icalWorker.js`; expected: its meetings, exit 0.
- [ ] **Step 5: commit** `A calendar by its iCal link, worked out apart from the app's own thread`

### Task 4: The link in the settings, and ✉ without letters

The picture for the user's ok: `<scratchpad>/ical-shots/ical.png` (seven states).

**Files:**
- Modify: `src/shared/mail.ts`, `src/accounts.ts`, `src/i18n.ts`, `web/settings/rows/MailForm.vue`, `web/settings/rows/MailLogin.vue`, `web/notices/App.vue`,
  `README.md`, `README.uk.md` (line 35), the spec (what the plan decided)
- Test: `test/accounts.test.ts`, `test/ui/settings.mts`, `test/ui/notices.mts`, `test/ui/shots.mts`, `test/ui/fixture.json`

**Interfaces:**
- `MailForm` gets `ical: string | null`: `''` the saved one stays, `null` the calendar is taken away. `password: ''`: the saved one stays.
- `MailBox` gets `letters: boolean`, `link: boolean` (the calendar is by a link), `linkBad: boolean`, `linkAway: number`; `calendar`, `bad` and `away` stay, the last two the letters' own (Exchange: both).
- `mail:loginSet`: the saved password is used only for the same kind, address and server, the saved link for the same kind and address. Only what was typed is checked, both parts
  at once; any part failing saves nothing, and the error has a line for each. A password refused before and not typed anew stays refused.
- Texts, uk (en and ru alike): `set.mailHintGmail` and `set.mailHintGmailCal`, `set.mailHintOther` and `set.mailHintOtherCal`, `set.mailHowIcal` «Де її взяти» → `https://support.google.com/calendar/answer/37648`,
  `set.mailIcal` «адреса календаря iCal (необов’язково)», `set.mailIcalKept` «календар збережено; нова адреса його замінить», `set.mailKept` «пароль збережено», `set.mailIcalOff` «Прибрати календар»,
  `set.mailHasCalendar` «Календар і нагадування», `set.mailIcalGone` «Адреса календаря більше не діє: збережіть нову»; on saving, each beginning with «Календар: »: not a link, a page and not a file, not in force, too big, no answer.
  Google calls the field «Закрита адреса у форматі iCal», «Закрытый адрес в формате iCal», «Secret address in iCal format».

- [ ] **Step 1: the failing tests.** `test/accounts.test.ts`: a link added to a saved Gmail with an empty password keeps the password, the id and asks IMAP nothing; a changed server with an empty password is refused and nothing is sent; both parts wrong → two lines, nothing
  saved; a calendar alone → `letters: false`, no question to IMAP ever; `ical: null` leaves the letters; the link is in no line of the log and not in `mail:login`'s answer. UI: the field in Gmail and other mail, not in Exchange; saved: its placeholder and «Прибрати календар»; Save works with the address and the link
  alone; the notes of the list for each state; ✉ with no letters anywhere opens on the calendar, with both tabs there.
- [ ] **Step 2: run them**; expected: the new ones fail.
- [ ] **Step 3: implement**, by the picture.
- [ ] **Step 4: all checks**, and the pictures of the real page against the agreed one.
- [ ] **Step 5: commit** `The calendar's iCal link in the settings of Gmail and other mail, with or without letters`

## After the tasks

- A fresh review of the four commits, as after the step before; its findings fixed in one commit.
- Live, by the user, on the test calendar «Soroka test»: a meeting today with a card 15 minutes before and at its start; one with Meet: whether the link has its
  join link; one declined: whether the link says so; one deleted 5 minutes before its start: no card. Then the test calendar's link is taken out.

## My calls

- The kept password and link need not be typed again: Google shows an app password once.
- The link asked for in a password's field: a calendar's address on a shared screen would give the calendar away.
- A dead link is said after an hour and not after two tries: a hiccup on the server's side must not call a good link dead. Whether Google has them was not tried.
- A zone named in the file but not described there is taken for the computer's own; the standard requires the description.
- A meeting in two calendars stays on two lines in the month, each with its mailbox's name; only the cards are one.
