# Meetings from the Mail Calendar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Soroka reads the user's on-premises Exchange calendar over EWS with a login and password kept encrypted, and
reminds of each meeting twice: a short card 15 minutes before, and «зараз» with «Підключитися» at its start.

**Architecture:** A pure module builds the EWS SOAP requests and reads their answers (`src/ews.ts`); a pure one says which
reminders are due (`src/meetingsDue.ts`); `src/mail.ts` holds the Electron side — the secret, the NTLM request through
`net.request`, the 10-minute read, the cache, the cards. The start card is the call card (`src/calls.ts` `ring`).

**Tech Stack:** Electron 45 (`net.request`, `safeStorage`), TypeScript, Vue 3 (settings row, call card), vitest, the
Electron UI checks in `test/ui`.

**Spec:** `docs/superpowers/specs/2026-12-23-mail-meetings-design.md`

## Global Constraints

- No server address, company name or login in the repo — tests use `https://mail.example.test/owa/` and `EXAMPLE\user`.
- The login and password only in `mail-login.bin`, encrypted with `safeStorage`; no plain-text fallback
  (`isEncryptionAvailable()` false → the save fails with a text).
- Never in the log: a subject, a name, a link, the login, the address. Counts and states only.
- Credentials go only to the saved address's origin; no redirect followed; one login answer per request (a second
  `login` event cancels: repeated refusals could lock the account).
- No new dependency. Exception allowed only if the live check (Task 2) shows Chromium's NTLM fails.
- Every text in `src/i18n.ts` in uk, en, ru.
- The 15-minute card: subject and «HH:MM–HH:MM · через N хв», no buttons. The start card: «Зараз», «HH:MM–HH:MM · place»,
  «Підключитися» only with a link; up 10 minutes from the start.
- Nothing holds the reminders back (quiet hours, «Не турбувати», the tray hour, the schedule, a full screen).
- Commits by path, English, no Co-Authored-By, only after the user's ok.

## Review Focus

- A wrong password at save, or after a password change: one refused request, never a retry loop (Task 2, Task 3 tests).
- The VPN off for the day: reminders from the cache read earlier, whatever its age (Task 4 test).
- Subjects and places with `&amp;`, `<`, quotes, Cyrillic: shown as text, decoded once (Task 1 test).
- A meeting moved or edited (new ChangeKey, new start): its body read again, a new pair of cards (Task 3, Task 4 tests).
- Two meetings at once, or a ring up at the start: the second start card waits its turn inside its 10 minutes, never lost
  silently (Task 5 test).

---

### Task 1: EWS requests and answers (pure)

**Files:**
- Create: `src/ews.ts`
- Test: `test/ews.test.ts`

**Interfaces:**
- Produces:
  - `type MailMeeting = { id: string; changeKey: string; subject: string; start: number; end: number; place: string; cancelled: boolean; response: string; allDay: boolean; link?: string }` — `start`/`end` epoch ms; `response` EWS `MyResponseType`; `link` `undefined` = body not read, `''` = read, none.
  - `ewsUrl(owa: string): string` — the origin + `/EWS/Exchange.asmx`; throws on a non-https address.
  - `calendarRequest(from: Date, to: Date): string` — FindItem with CalendarView.
  - `bodiesRequest(items: { id: string; changeKey: string }[]): string` — GetItem, HTML body.
  - `parseMeetings(xml: string): MailMeeting[] | null` — null when the answer is not a success (`ResponseClass="Error"`, no Envelope).
  - `parseBodies(xml: string): Map<string, string>` — item id → the join link found in its body, `''` none.
  - `teamsArg(link: string): string | null` — a `https://teams.microsoft.com/l/meetup-join/…` link as `msteams://teams.microsoft.com/l/…` (what `linkHandler.takeLink` takes), else null.
  - `meetingChat(link: string): string` — the `19:meeting_…@thread.v2` id in a Teams join link (decoded), `''` none.

- [ ] **Step 1: Write the failing tests** in `test/ews.test.ts`, on made-up answers only:
  - `ewsUrl('https://mail.example.test/owa/')` → `'https://mail.example.test/EWS/Exchange.asmx'`; `ewsUrl('http://x/owa')` throws.
  - `calendarRequest(new Date('2026-12-22T22:00:00Z'), new Date('2026-12-24T22:00:00Z'))` contains `<m:CalendarView StartDate="2026-12-22T22:00:00.000Z" EndDate="2026-12-24T22:00:00.000Z"`, `DistinguishedFolderId Id="calendar"`, and the FieldURIs `item:Subject calendar:Start calendar:End calendar:Location calendar:IsCancelled calendar:MyResponseType calendar:IsAllDayEvent`.
  - `parseMeetings` on an answer with two `<t:CalendarItem>` (one `<t:Subject>Звіт &amp; план &lt;Q1&gt;</t:Subject>`, `<t:Start>2026-12-23T08:00:00Z</t:Start>`, `<t:End>2026-12-23T08:30:00Z</t:End>`, `<t:Location>Кімната 5</t:Location>`, `<t:MyResponseType>Accept</t:MyResponseType>`; the other cancelled, all-day) → `[{ id, changeKey, subject: 'Звіт & план <Q1>', start: Date.parse('2026-12-23T08:00:00Z'), end: …, place: 'Кімната 5', cancelled: false, response: 'Accept', allDay: false }, { …, cancelled: true, allDay: true }]`; `link` absent.
  - `parseMeetings` on `ResponseClass="Error"` → `null`; on `''` → `null`.
  - `parseBodies` on a GetItem answer whose HTML body has `href="https://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0?context=%7b%22Tid%22%3a%22t%22%7d&amp;x=1"` → the link with `&amp;` decoded to `&`; a body with `https://us02web.zoom.us/j/123?pwd=x` → that link; a body with none → `''`.
  - `teamsArg` of that Teams link → `'msteams://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0?context=%7b%22Tid%22%3a%22t%22%7d&x=1'`, and `teamsLink(teamsArg(link)!, 'https://teams.microsoft.com')` (src/teamsLinks.ts) is a `meetup-join` meeting; `teamsArg` of the zoom link → `null`.
  - `meetingChat` of the Teams link → `'19:meeting_AbC@thread.v2'`.

- [ ] **Step 2: Run** `npx vitest run test/ews.test.ts` — Expected: FAIL, `Cannot find module '../src/ews'`.

- [ ] **Step 3: Implement `src/ews.ts`.** Plain string templates (namespaces `soap` http://schemas.xmlsoap.org/soap/envelope/, `t` …/exchange/services/2006/types, `m` …/messages; header `<t:RequestServerVersion Version="Exchange2013"/>`; CalendarView `MaxEntriesReturned="200"`; GetItem `BaseShape IdOnly`, `BodyType HTML`, `AdditionalProperties item:Body`). Reading by regex over the known shape: each `<t:CalendarItem>…</t:CalendarItem>`, its `<t:ItemId Id ChangeKey>`, each field; one XML-entity decoder (`&lt; &gt; &amp; &quot; &apos; &#N; &#xN;`) applied once per value. Links: the first `https://teams.microsoft.com/l/meetup-join/[^\s"'<>]+`, else `https://[\w.-]*zoom\.us/j/[^\s"'<>]+`, else `https://meet\.google\.com/[\w-]+`; `&amp;` decoded.

- [ ] **Step 4: Run** `npx vitest run test/ews.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** `src/ews.ts test/ews.test.ts` — "Mail: EWS calendar requests and their answers read".

### Task 2: The login, the signed request and the settings row — and the live sign-in check

**Files:**
- Create: `src/mail.ts`, `web/settings/rows/MailLogin.vue`
- Modify: `src/shared/ipc.ts` (channels), `src/preload.ts` (allowed channels), `web/settings/sections.ts` (Custom `'mailLogin'`, group `{ title: 'set.mail', rows: [{ custom: 'mailLogin' }] }` at the end of the `calls` section), `web/settings/App.vue` (CUSTOM `mailLogin: MailLogin`), `src/i18n.ts`, `src/main.ts` (import `./mail` so its handlers register), `test/ui/stub-preload.cts`
- Test: `test/mail.test.ts`, `test/ui/settings.mts`

**Interfaces:**
- Consumes: `ewsUrl`, `calendarRequest`, `parseMeetings` (Task 1).
- Produces:
  - `ews(body: string): Promise<{ status: number; text: string } | null>` in `src/mail.ts` — a POST of the SOAP body to the saved address with the saved login; `null` when there is no login saved or no answer in 15 s (no VPN).
  - IPC `'mail:login': () => { user: string; host: string; bad: boolean } | null` and `'mail:loginSet': (value: { url: string; user: string; password: string } | '') => unknown` (`''` removes).
  - `mailBad(): boolean`, `setMailBad(on: boolean): void` — the saved password refused (Task 3 sets it).

- [ ] **Step 1: Write the failing tests** in `test/mail.test.ts` (mock `electron`: `net.request` returns a fake request that records `url`, `method`, headers, the written body, lets the test fire `login` and `response`; `safeStorage` with a reversible fake; `session.fromPartition`; mock `./base` `file` to a temp dir):
  - `mail:loginSet` with `{ url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', password: 'p' }`, the fake answering 200 with a FindItem success → `mail-login.bin` written, `safeStorage.encryptString` given JSON with `url`, `user`, `password`; the request went to `https://mail.example.test/EWS/Exchange.asmx`, `POST`, `Content-Type: text/xml; charset=utf-8`, `redirect: 'error'`, a `partition` of its own (not `persist:teams`).
  - The fake asks `login` twice in one request → the first callback gets `('EXAMPLE\\user', 'p')`, the second gets no arguments (cancel).
  - A `login` event for another host or `isProxy: true` → callback with no arguments.
  - The answer 401 → `mail:loginSet` rejects with `t('set.mailRefused')`, nothing written; no answer in 15 s (fake timers) → rejects with `t('set.mailAway')`, nothing written; `safeStorage.isEncryptionAvailable()` false → rejects with `t('set.mailNoCrypt')`, no request made.
  - `mail:loginSet('')` → the file removed; `mail:login` → `null`. After a good save `mail:login` → `{ user: 'EXAMPLE\\user', host: 'mail.example.test', bad: false }`.
  - The log (mock `log`) never contains `EXAMPLE`, `user`, `mail.example.test`, `p`.

- [ ] **Step 2: Run** `npx vitest run test/mail.test.ts` — Expected: FAIL, `Cannot find module '../src/mail'`.

- [ ] **Step 3: Implement in `src/mail.ts`** the saved login (`file('mail-login.bin')`, as `jira.ts` `jiraSaved`), `ews(body)` (`net.request({ method: 'POST', url, partition: 'mail', redirect: 'error' })`, login answered once per request and only for the saved origin and not a proxy, abort at 15 s), the two handles (`mail:loginSet` only from the settings page, as `jira:tokenSet`; the check is one `calendarRequest` for today; `parseMeetings` must not be null). Log lines: `mail: login saved`, `mail: login removed`, `mail: sign-in refused`, `mail: not reachable`.

- [ ] **Step 4: Run** `npx vitest run test/mail.test.ts` — Expected: PASS.

- [ ] **Step 5: The settings row.** `MailLogin.vue` as `JiraToken.vue`: saved and working → a StatusDot «Підключено: {user} · {host}» and «Видалити»; else three inputs (address `type="url"`, login, password `type="password"`, all `autocomplete="off"`) and «Зберегти»; `bad` → the warning `set.mailRejected`. The fields keep no password after a save. Texts in `src/i18n.ts` (uk / en / ru):
  - `set.mail`: «Пошта (календар)» / «Mail (calendar)» / «Почта (календарь)»
  - `set.mailNote`: «Зустрічі з календаря робочої пошти: картка за 15 хв і на початку. Логін і пароль зберігаються зашифрованими Windows.» / «Meetings from the work mail's calendar: a card 15 min before and at the start. The login and password are kept encrypted by Windows.» / «Встречи из календаря рабочей почты: карточка за 15 мин и в начале. Логин и пароль хранятся зашифрованными Windows.»
  - `set.mailUrl` «адреса пошти, як у браузері» / «the mail's address, as in the browser» / «адрес почты, как в браузере»; `set.mailUser` «логін» / «login» / «логин»; `set.mailPassword` «пароль» / «password» / «пароль»; `set.mailSave` / `set.mailDelete` as `set.jiraTokenSave` / `set.jiraTokenDelete`
  - `set.mailOk`: «Підключено: {user} · {host}» / «Connected: {user} · {host}» / «Подключено: {user} · {host}»
  - `set.mailRefused`: «Логін або пароль не підходять» / «The login or password is not accepted» / «Логин или пароль не подходят»
  - `set.mailAway`: «Пошта не відповідає — увімкнений VPN?» / «The mail does not answer: is the VPN on?» / «Почта не отвечает — включён VPN?»
  - `set.mailNoCrypt`: as `set.jiraTokenNoCrypt`
  - `set.mailRejected`: «Пошта не приймає пароль — збережіть новий» / «The mail no longer takes the password: save a new one» / «Почта не принимает пароль — сохраните новый»
  Register the channels in `src/shared/ipc.ts` and `src/preload.ts`; answer them in `test/ui/stub-preload.cts` from `fixture.mail` (`'mail:loginSet'`: sleep 300, undefined).

- [ ] **Step 6: The UI check** `mail()` in `test/ui/settings.mts`, as `token()`: `load('calls', { mail: { user: 'EXAMPLE\\user', host: 'mail.example.test', bad: false } })` → «Підключено: EXAMPLE\user · mail.example.test» shown, no password field, «Видалити» shown; `{ mail: null }` → three fields and «Зберегти»; `bad: true` → `set.mailRejected` shown and the fields. Run: `npm run build` then `timeout 180 node -e "const r=require('child_process').spawnSync(require('electron'),['test/ui/settings.mts'],{stdio:'inherit'});process.exit(r.status??1)"` — Expected: every line PASS, the new `mail:` among them.

- [ ] **Step 7: Run** `npm run check` and `npx vitest run` — Expected: exit 0, all pass.

- [ ] **Step 8: Commit** the task's files — "Mail: the login kept encrypted, checked against the mail, set in the settings".

- [ ] **Step 9: Live sign-in check (stop here for the user).** Install (`running.ps1` = 0 after the user quits from the tray → `npm run dist` exit 0 → `install.sh`). The user saves their login in Settings → Дзвінки → Пошта, with the VPN on. Expected: «Підключено: …», and in `soroka.log` `mail: login saved` with no `refused`. If Chromium's NTLM is refused with a password that works in the browser: stop, tell the user, and plan the one dependency (an NTLM client over Node's `https`) before Task 3.

### Task 3: The 10-minute read, the cache, the refused password

**Files:**
- Modify: `src/mail.ts`
- Test: `test/mail.test.ts`

**Interfaces:**
- Consumes: `ews`, `mailBad`/`setMailBad` (Task 2); `calendarRequest`, `bodiesRequest`, `parseMeetings`, `parseBodies` (Task 1); `onNetChange`, `online` (src/network.ts); `toast` (src/toast.ts); `showSettings` (src/panel.ts).
- Produces: `mailMeetings(): MailMeeting[]` — the cache (today and tomorrow, as last read); `readMail(): Promise<void>`; `startMail(): void` (called from `src/main.ts` after `startNetwork()`).

- [ ] **Step 1: Write the failing tests** in `test/mail.test.ts`:
  - `readMail()` at `2026-12-23T10:00` local asks `calendarRequest(today 00:00 local, the day after tomorrow 00:00 local)`, then one `bodiesRequest` with only the meetings whose `link` is not known; their links land in `mailMeetings()`; `mail-meetings.json` written; a second `readMail()` with the same ChangeKeys asks no bodies; a meeting whose ChangeKey changed has its body read again.
  - A read with no answer (null) or an unreadable answer → `mailMeetings()` unchanged, the file unchanged.
  - A 401 after a saved login → `mailBad()` true, one toast with `tone: 'error'`, title `t('mail.refused')` and one action `t('mail.toSettings')` that calls `showSettings('settings', 'calls')`; the next `readMail()` makes no request; a new `mail:loginSet` clears `mailBad()`.
  - A fresh start with `mail-meetings.json` present: `mailMeetings()` has its meetings before any read.
  - The log line after a read: `mail: 5 meetings, 2 with a link` form only.

- [ ] **Step 2: Run** `npx vitest run test/mail.test.ts` — Expected: FAIL on the new tests.

- [ ] **Step 3: Implement** `readMail` (skip when no login or `mailBad()`), the cache via `readJson`/`writeJson('mail-meetings.json', …)`, `startMail` (a read now, every 10 minutes, and on `onNetChange` when `online()`). Texts: `mail.refused` «Пошта не приймає пароль — оновіть його в налаштуваннях» / «The mail does not take the password: update it in the settings» / «Почта не принимает пароль — обновите его в настройках»; `mail.toSettings` «Налаштування» / «Settings» / «Настройки». Ruling to keep: `mailBad` lives in memory — a restart tries once more (one refused sign-in per start).

- [ ] **Step 4: Run** `npx vitest run test/mail.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** `src/mail.ts src/main.ts src/i18n.ts test/mail.test.ts` — "Mail: the calendar read every 10 minutes and kept; a refused password stops it".

### Task 4: Which reminders are due, and the 15-minute card

**Files:**
- Create: `src/meetingsDue.ts`
- Modify: `src/mail.ts`, `src/i18n.ts`
- Test: `test/meetingsDue.test.ts`, `test/mail.test.ts`

**Interfaces:**
- Consumes: `MailMeeting` (Task 1); `mailMeetings` (Task 3); `toast`, `ding` (src/toast.ts).
- Produces:
  - `due(meetings: MailMeeting[], now: number, shown: ReadonlySet<string>): { soon: MailMeeting[]; start: MailMeeting[] }` — keys `soon|<id>|<start>` and `start|<id>|<start>`.
  - `span(m: MailMeeting): string` — «HH:MM–HH:MM» in local time.

- [ ] **Step 1: Write the failing tests** in `test/meetingsDue.test.ts` (a meeting `start = T`, `end = T + 30 min`, `response: 'Accept'`):
  - `now = T − 16 min` → nothing; `T − 15 min` and `T − 1 min` → `soon`; `T` and `T + 9 min 59 s` → `start`; `T + 10 min` → nothing.
  - With `soon|id|T` in `shown` at `T − 5 min` → nothing; a meeting moved to `T + 60 min` (same id) at `T + 45 min` → `soon` again.
  - Cancelled, `response: 'Decline'`, `allDay`, or `end <= now` → never.
  - `response: 'Organizer'`, `'Tentative'`, `'NoResponseReceived'`, `'Unknown'` → reminded.
  - `span` of 08:00Z–08:30Z under `TZ=Europe/Kyiv` → `'10:00–10:30'` (set `process.env.TZ` in the test file's first line, before any Date use).

- [ ] **Step 2: Run** `npx vitest run test/meetingsDue.test.ts` — Expected: FAIL, `Cannot find module`.

- [ ] **Step 3: Implement `src/meetingsDue.ts`.**

- [ ] **Step 4: Write the failing test** in `test/mail.test.ts`: with the cache holding a meeting at `now + 15 min`, the 30-second tick (fake timers) gives one `toast({ title: subject, message: '10:00–10:30 · через 15 хв', long: true })` with no `actions` and no `click`, and one `ding(true)`; the next tick gives none.

- [ ] **Step 5: Implement** the tick in `startMail` (`setInterval` 30 s; `shown` a Set in memory, keys added as cards go out). Text `mail.soon`: «через {n} хв» / «in {n} min» / «через {n} мин», `n` = minutes left, rounded up.

- [ ] **Step 6: Run** `npx vitest run test/meetingsDue.test.ts test/mail.test.ts` — Expected: PASS.

- [ ] **Step 7: Commit** `src/meetingsDue.ts src/mail.ts src/i18n.ts test/meetingsDue.test.ts test/mail.test.ts` — "Mail: a short card 15 minutes before a meeting".

### Task 5: The start card and «Підключитися»

**Files:**
- Modify: `src/calls.ts` (ring, `ringAction`, new exports), `src/shared/windows.ts` (`RingView.now?: boolean`), `web/call/App.vue` (the line), `src/mail.ts` (the tick's `start`), `src/i18n.ts`
- Test: `test/callWindow.test.ts` (or a new `test/mailCard.test.ts` with calls.ts' existing mocks), `test/mail.test.ts`, `test/ui/call.mts`

**Interfaces:**
- Consumes: `teamsArg`, `meetingChat` (Task 1); `span` (Task 4); `takeLink` (src/linkHandler.ts).
- Produces in `src/calls.ts`:
  - `mailMeetingCard(m: { title: string; line: string; link?: string; chat: string; start: number }): boolean` — shows the start card unless a ring is up or `meetingsShown` has `${chat}|${start}`; true when shown (or already shown by Teams' own meeting card for that chat, then nothing shown); adds `${chat}|${start}` to `meetingsShown`; closes itself 10 minutes after `start`.
  - `inMeeting(subject: string): boolean` — a call window open whose `callName(page title)` equals the subject.
  - The ring gains `link?: string; now?: boolean`; `ringView` passes `now`.

- [ ] **Step 1: Write the failing tests:**
  - `mailMeetingCard({ title: 'Звіт', line: '10:00–10:30 · Кімната 5', link: L, chat: '19:meeting_AbC@thread.v2', start })` → `ring` is `{ kind: 'meeting', title: 'Звіт', message: '10:00–10:30 · Кімната 5', live: false, now: true, link: L, buttons: [{ label: t('mail.join'), reject: false }] }` and no `chatId`; a second call → false; with `ring` up (an incoming call) → false and the meeting not marked, so the next tick shows it.
  - `meetingsShown` already holding `19:meeting_AbC@thread.v2|<start>` (Teams' own card came) → no card.
  - No link → `buttons: []`.
  - `ring:click` 0 on that card with a Teams link → `takeLink(teamsArg(L))` once and the ring closed; with a zoom link → `shell.openExternal(link)`, never `takeLink`.
  - In `test/mail.test.ts`: a meeting whose subject `inMeeting` (the user joined early) → neither card, both keys marked; else `mailMeetingCard` called with `line` = `span` plus ` · place` when there is one, `chat` = `meetingChat(link)` or `''`.

- [ ] **Step 2: Run** `npx vitest run test/callWindow.test.ts test/mail.test.ts` — Expected: FAIL on the new tests.

- [ ] **Step 3: Implement** in `src/calls.ts` (`ringAction`: a ring with `link` → `closeRing()`, then `teamsArg(link)` → `takeLink`, else `shell.openExternal(link)`; `took` set as for a join) and `src/mail.ts`. Texts: `mail.join` «Підключитися» / «Join» / «Подключиться»; `mail.now` «Зараз» / «Now» / «Сейчас».

- [ ] **Step 4: The card's line** in `web/call/App.vue`: `r.now` → `t('mail.now')` in place of `what`. UI check in `test/ui/call.mts`: a ring `{ kind: 'meeting', title: 'Звіт', message: '10:00–10:30 · Кімната 5', live: false, now: true, buttons: [{ label: 'Підключитися', reject: false }] }` shows «Зараз · 10:00–10:30 · Кімната 5» and one green button; with `buttons: []` only ✕. Run `npm run build` and `call.mts` — Expected: all PASS.

- [ ] **Step 5: Run** `npm run check`, `npx vitest run`, `node test/ui/all.mts` — Expected: exit 0, all pass.

- [ ] **Step 6: Commit** the task's files — "Mail: «Зараз» at a meeting's start with Join through Soroka's Teams".

- [ ] **Step 7: Live check (with the user).** Install as in Task 2 Step 9. With a meeting in the mail calendar (the user may make a test one 20 minutes ahead with a Teams link): the short card at −15 min, «Зараз» at the start, «Підключитися» joins in Soroka; `soroka.log` has only `mail:` counts and states.
