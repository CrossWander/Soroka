# Several Mailboxes and Letters over IMAP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the work mail and mailboxes of one's own side by side: Gmail, iCloud, ukr.net, Yahoo or any other with IMAP gives its
letters to ✉ and to the cards.

**Architecture:** the saved logins and the questions to them move out of `mail.ts` into `src/accounts.ts`: a list of accounts, each
with its own turn, its own rule for a refused password and its own state. `mail.ts` (the week, the reminders), `letters.ts` and
`calendar.ts` go through that list. `src/imap.ts` is the second kind of `Mailbox`, over the library `imapflow`.

**Tech Stack:** Electron 45, TypeScript, Vue 3, vitest, the UI checks in `test/ui`; new: `imapflow` 2.12.2 (MIT), pinned exactly.

**Spec:** `docs/superpowers/specs/2026-12-23-any-mail-design.md` («Several mailboxes at once», items 2, 4, 5 and 6 of «The change»). The
pictures the user agreed to on 2026-12-23: the choice of kind with its fields, and the list of two mailboxes.

## Global Constraints

- The user's own Exchange connection goes on over the update without signing in again: the files of the version before are read.
- With one mailbox connected everything looks and logs as today: no names of mailboxes, one link in the foot, the same log lines.
- One mailbox never keeps another waiting, and no answer, letter or meeting of one is taken for another's.
- A refused password: once more after 10 minutes, then nothing for that mailbox until its login is saved again.
- Soroka marks nothing as read: the Inbox only by `EXAMINE`, bodies only by `BODY.PEEK`.
- IMAP by TLS on port 993 alone, the certificate always checked, against Node's list and Windows' own.
- Never in the log: an address, a server's name or text, a subject, a sender, a password. The log has counts, states, the kind of
  mail and the server's code in capitals. `imapflow`'s own logger is off.
- Every text in `src/i18n.ts` in uk, en, ru. Tests use `example.test` alone.
- Commits by path, English, no Co-Authored-By, only after the user's ok; `src/teamsWindow.ts` (the black-picture check) stays out.

## Review Focus

- The app password pasted as Google shows it, in four groups with spaces: it works (Task 4 test).
- The VPN off for an hour with both mailboxes connected: Gmail's letters go on coming, the work ones stay in the list as last read,
  and nothing says the mail is broken before its time (Task 1 test).
- The mailbox removed or its password changed while its letters are being read: nothing of the old answer appears (Task 1 test).
- A letter with a broken or unknown charset, an HTML-only one, one cut in the middle of a character, one with no sender or subject: a
  line without the first words at worst, never an error that hides the whole list (Task 3 test).
- A server that is busy or limits sign-ins (`UNAVAILABLE`, `LIMIT`): that is no refused password; no red word, tried again (Task 3 test).

---

### Task 1: Several accounts in the app

**Files:**
- Create: `src/accounts.ts`, `test/accounts.test.ts`
- Modify: `src/mail.ts`, `src/letters.ts`, `src/calendar.ts`, `src/notices.ts`, `src/exchange.ts` (the partition), `src/mailbox.ts` (`Login`,
  `Mailbox`), `src/titleBar.ts` (the import of `mailOn`), `src/shared/ipc.ts`, `src/shared/notices.ts`, `src/shared/calendar.ts`,
  `src/preload.ts`, `src/i18n.ts`, `web/settings/rows/MailLogin.vue` (reads the first of the list; Task 2 draws them all)
- Test: `test/mail.test.ts`, `test/letters.test.ts`, `test/calendar.test.ts`, `test/notices.test.ts`, `test/exchange.test.ts`,
  `test/settingsSet.test.ts` and `test/titleBar.test.ts` (their stand-ins)

**Interfaces:**
- `src/mailbox.ts`: `Login` gets `kind?: 'exchange' | 'gmail' | 'imap'` (none: exchange) and `server?: string`; in `Mailbox` the questions
  `meetings` and `links` become optional (a mailbox without a calendar has neither), and it gets `close?(): void`.
- Produces, `src/accounts.ts`:

```ts
export type Account = { id: number; kind: Kind; page: string; calendar: boolean; // id: when the mailbox was first saved
  name(): string;                       // '' while it is the only one; else «Робоча», «Gmail», the address's domain; two alike: the address
  ask<T>(question: (box: Mailbox) => Promise<Answer<T>>): Promise<Answer<T>>; // as mail.ts ask was, a turn of its own
  refused(): boolean; bad(): boolean; backAt: number };
export const accounts: () => Account[];                 // read from the file at the first call; the same objects till one is saved or removed
export const alive: (a: Account) => boolean;            // still one of them: to be asked after each await
export const mailOn: () => boolean;                     // a login file is there, readable or not
export const lost: () => boolean;                       // it is, but Windows no longer gives it back
export const onChange: (fn: (id: number, gone: boolean) => void) => void; // saved anew, or gone (another mailbox in its place is a gone one)
```

- `src/mail.ts`: `mailMeetings()` (all accounts'), `mailWeek(id)`, `readMail(a: Account)`, `startMail()`. `src/letters.ts`: as now.
- `src/notices.ts`: `keep({ of, … })`, `putLetters(of: number, letters)`, `dropNotices(of: number)`; a kept line has `of?: number`.
- `Notice` and `Meeting` get `box?: string`, the account's `name()` when there are several.
- IPC: `'mail:login': () => MailBox[]`, `MailBox = { id, kind, name, user, url, host, server, page: boolean, calendar: boolean, bad }`;
  `'mail:loginSet': (value: MailForm, id?: number)`, `MailForm = { kind, url, user, password, server }`, id the one changed;
  `'mail:remove': (id: number)`; `'mail:open': (id: number)`.
- The files: `mail-login.bin` holds a list; an object there is the version before's, an Exchange with `since`, or the file's time when it has
  none. `mail-meetings.json`: `{ weeks: { [id]: { meetings, until, at } } }`; one with `meetings` at the top is the first account's.
  `mail-letters.json` stays as it is: the cards of an account begin at the later of `after` and its `id`.

- [ ] **Step 1: Write the failing tests** in `test/accounts.test.ts` (electron stood in for as in `test/mail.test.ts`, two made-up servers by
  the request's host), one for each line:
  - `'the login of the version before is the first account, nothing asked anew'`: `enc:{url,user,password}` without `since` → one account,
    `id` the file's time; a second one saved → the file holds a list, the first `id` kept.
  - `'two mailboxes: each request with its own login, in a session of its own'`: the requests' `partition` differ and stay the same for
    an account; each host gets its own user alone.
  - `'one that does not answer keeps the other waiting for nothing'`: the first never answers; the second's `ask` resolves with no timer moved.
  - `'a refused password stops its own mailbox alone'`: 401 twice for one → `bad()` of it, the other still asked and not bad.
  - `'changed or removed while it is asked: that answer is none; the other's is'`, with `alive` false for the old object.
  - `'the names: none for one mailbox; Робоча, Gmail, the domain; two alike by their address'`.
  - `'a file Windows no longer gives back: lost, no account, mailOn'`.

- [ ] **Step 2: Write the failing tests of the users:**
  - `test/mail.test.ts`: the week of the version before is the first account's; two calendars read side by side, each kept over a restart;
    a meeting of either reminds; one refused → its card names it, `mail.refused` once a day for each; an account without a calendar is never said to have «meetings not read»; one removed → its meetings gone, the
    other's there.
  - `test/letters.test.ts`: two mailboxes in one list, `putLetters` for each alone; the VPN off for one for an hour → the other's new
    letter has its card, the first one's lines stay; a card's title with the mailbox's name when there are two; the letters told of
    before the update are not told of again; a mailbox without a page → a letter without a link is a line that opens nothing, its card has
    no button and its click opens nothing.
  - `test/calendar.test.ts`: a month of two calendars is one list; one not read → `read` of its days 0, `failed` its reason, the other's
    meetings there; no VPN on one does not hold the other's read; an account without a calendar is never asked for one.
  - `test/notices.test.ts`: `dropNotices(1)` takes the lines of 1 and those without `of`, not those of 2; the unread of all counted.
  - The tests of one mailbox stay as they are but for the calls' form; no expectation of a log line, a card or a request changes.

- [ ] **Step 3: Run them:** `npx vitest run test/accounts.test.ts test/mail.test.ts test/letters.test.ts test/calendar.test.ts test/notices.test.ts`.
  Expected: `accounts` fails to load; the new ones of the others fail.

- [ ] **Step 4: Create `src/accounts.ts`** out of `mail.ts`' login half. `bad`, `refusedAt`, `turn` and `backAt` live in the account's object; a
  save or a removal puts a new object in the list, so `alive` takes the place of the `logins` counter. `exchange.ts` uses the
  session `mail-<since>`: on a shared one Chromium would answer one login's request over a connection signed in with another's.

- [ ] **Step 5: Put `mail.ts`, `letters.ts`, `calendar.ts` and `notices.ts` on the list.** State that was a module's becomes a `Map` by the
  account's id, dropped by `onChange`. `remind` reads again only the accounts whose meetings are due, side by side. Log lines: as
  now for one account; with several ` (gmail)` or another kind after `mail`, a second of a kind numbered.

- [ ] **Step 6: Run all checks** (`checks.sh`, load order). Expected: `build 0`, `check 0`, no failed test or file, `ui: 308 PASS`, 0.

- [ ] **Step 7: Show the user the result; commit after the ok:** `Several mailboxes at once: each with its own login, turn and state`

### Task 2: The list of mailboxes in the settings, and whose a line is

**Files:**
- Modify: `web/settings/rows/MailLogin.vue`, `web/notices/App.vue`, `web/notices/Calendar.vue`, `web/shared/PanelHead.vue`, `src/i18n.ts`
- Test: `test/ui/settings.mts`, `test/ui/notices.mts`, `test/ui/calendar.mts`, `test/ui/shots.mts`, `test/ui/notices.shots.mts`

**Interfaces:** consumes the IPC of Task 1. The form still offers Exchange alone.

- [ ] **Step 1: Write the failing UI checks:** two mailboxes → two lines with their state, «Змінити», «Видалити» and «+ Додати пошту»; one
  added → the form under the list, «Скасувати» closes it, the first line still there; none connected → the form at once, without
  «Скасувати»; one refused → its line in red, the other green; a save that fails → its reason in red beside the fields, what was
  typed kept; «Видалити» sends `mail:remove` with that id. In the list: `box` before the time, and the foot's links by name, each
  sending `mail:open` with its id; one mailbox → neither. No account with a calendar → no «Календар» tab.
- [ ] **Step 2: Run them, see them fail.** `electron.exe test/ui/settings.mts`, `notices.mts`, `calendar.mts`.
- [ ] **Step 3: Write the pages.** Texts (uk): `set.mailLogin` «Пошта»; `set.mailNote` «Можна підключити кілька. Логін і пароль зберігаються
  зашифрованими Windows.»; `set.mailAdd` «Додати пошту»; `set.mailCancel` «Скасувати»; `set.mailHasAll` «Листи, календар і нагадування»;
  `set.mailHasLetters` «Листи»; `mail.work` «Робоча»; `mail.openIn` «Відкрити:».
- [ ] **Step 4: Run all checks; pictures** of the settings and the list, light and dark, 1000 and 600 px wide.
- [ ] **Step 5: Show the pictures; commit after the ok:** `The mailboxes as a list in the settings; whose letter it is, when there are several`

### Task 3: IMAP as a kind of mailbox

**Files:**
- Create: `src/imap.ts`, `test/imap.test.ts`, `test/imapServer.ts` (a made-up IMAP server in memory: `stream.duplexPair()` given in place of
  `tls.connect`, no network, as an antivirus rewrites IMAP even inside the computer)
- Modify: `package.json`, `package-lock.json` (`imapflow` 2.12.2, exactly), `src/ews.ts` (`decode` moves to `src/mailbox.ts`), `src/accounts.ts`
  (the kind picks `exchange` or `imap`)

**Interfaces:**
- Produces, `src/imap.ts`: `imap(login: Login): Mailbox`, with `page`, `counts`, `letters`, `check`, `close`; no `meetings`, no `links`.
- One connection per account, kept between the looks (a sign-in each minute may be taken for an attack), dropped on an error or on
  `close()`. `ImapFlow` with `{ host, port: 993, secure: true, auth, logger: false, disableAutoIdle: true, tls: { ca: [...default, ...system] } }`,
  the lists by `tls.getCACertificates`; loaded with `await import('imapflow')` at the first question. 15 s for a connection and for
  `counts`, 60 s for `letters`; then the connection is closed and the answer is null.
- Answers: `signIn: 'refused'` for `authenticationFailed`, unless `serverResponseCode` is `UNAVAILABLE`, `INUSE`, `LIMIT`, `SERVERBUG`,
  `CONTACTADMIN`, `THROTTLED` or `OVERQUOTA`; `why` the code when it matches `/^[A-Z-]{2,30}$/`, else `NO`. No connection: null, and
  `mail: no connection (<ENOTFOUND…>)` in the log once.
- `counts`: `STATUS INBOX (UNSEEN MESSAGES UIDNEXT)` as `3/1204/5000`.
- `letters(after)`: `SEARCH SINCE`, for Gmail with `gmraw: 'category:primary'`; the last 500; flags for all, the envelope and structure
  only for those not seen before; those with the user in «To», the newest 100; the first words by `BODY.PEEK[part]<0.2000>` of the first
  `text/plain`, else 8000 bytes of `text/html` without its tags, style and script. Id `<since>:<uidValidity>:<uid>`.
- `toMe`: the address in «To», whatever its case; for Gmail without dots, without `+…`, `googlemail.com` as `gmail.com`.
- `link` for Gmail: `page#all/<thread id in hex>`, `page` = `https://mail.google.com/mail/u/?authuser=<address>`; for others `''`,
  and `page` is what was typed, maybe `''`.

- [ ] **Step 1: Write the made-up server and the failing tests** in `test/imap.test.ts`:
  - `'the Inbox is only looked at: EXAMINE and BODY.PEEK, never SELECT, STORE or BODY['` over every request the server got.
  - `'the letters: who, what, the first words, when, read or not; only those with the user in «To»'`, with Cyrillic in base64 and
    quoted-printable, `windows-1251`, `koi8-u`; words from HTML; a body longer than asked for.
  - `'a letter that cannot be read whole has no first words, the list is there'`: an unknown charset, a character cut in two, `&#x110000;`,
    no sender, no subject, no body.
  - `'once read, a letter is not asked for again; its flags are'`; `'another uidValidity: all anew'`.
  - `'refused: once per question, and what is no refusal'`: `AUTHENTICATIONFAILED`, `ALERT` → refused; `UNAVAILABLE`, `LIMIT` → not.
  - `'the connection is kept, one for each account; lost: a new one at the next question; close() closes it'`.
  - `'no answer in 15 s: null, the next question goes'`.
  - `'Gmail: the Primary tab, the letter's own page, dots and + in the address'`.
  - `'nothing of the login or the server's words in the log or in why'`.
- [ ] **Step 2: Run them:** `npx vitest run test/imap.test.ts`. Expected: no `../src/imap`.
- [ ] **Step 3:** `npm install --save-exact imapflow@2.12.2 --ignore-scripts`; `npm audit --omit=dev` → 0.
- [ ] **Step 4: Write `src/imap.ts`;** the tests pass.
- [ ] **Step 5: Run all checks;** then `npm run dist` alone, without installing: `imapflow` is in the asar and loads there under the
  app's fuses (a one-off script with the built `app.asar`).
- [ ] **Step 6: Commit after the ok:** `Letters over IMAP: the second kind of mailbox`

### Task 4: Gmail and other mail in the settings

**Files:**
- Modify: `web/settings/rows/MailLogin.vue`, `src/accounts.ts` (`mail:loginSet` by kind), `src/i18n.ts`, `src/shared/ipc.ts`, `README.md`, `README.uk.md`
- Create: `src/shared/mail.ts`: `serverOf(address: string): { server: string; page: string } | null` for `icloud.com`, `me.com`, `mac.com` →
  `imap.mail.me.com`, `https://www.icloud.com/mail`; `ukr.net` → `imap.ukr.net`, `https://mail.ukr.net`; `yahoo.com`, `ymail.com` →
  `imap.mail.yahoo.com`, `https://mail.yahoo.com`; `gmail.com` → `imap.gmail.com`, `https://mail.google.com`
- Test: `test/accounts.test.ts`, `test/ui/settings.mts`, `test/ui/shots.mts`

- [ ] **Step 1: Write the failing tests.** `mail:loginSet`: a Gmail password with spaces saved without them; a server that is no host name
  (`https://…`, a space, a port) refused before anything is sent; a page that is neither `''` nor `https:` refused; the same address
  and kind twice refused («Цю пошту вже підключено»); refused, busy and no answer each with their own text; the kind changed → another
  mailbox. UI: the three buttons, each with its fields and hint; what was typed stays when switching; the server and the page filled
  in from the address, not over what the user typed; the help link opens `https://support.google.com/accounts/answer/185833`.
- [ ] **Step 2: Run them, see them fail.**
- [ ] **Step 3: Write it.** Texts (uk), as on the picture: `set.mailKindOther` «Інша пошта»; `set.mailHintExchange` «Пошта на сервері компанії:
  листи, календар і нагадування про зустрічі.»; `set.mailHintGmail` «Листи з «Вхідних», вкладка «Основні». Звичайний пароль Google не
  приймає: потрібен пароль застосунку, 16 літер.»; `set.mailHowApp` «Як його отримати»; `set.mailHintOther` «Листи з будь-якої пошти з
  IMAP. Для iCloud, ukr.net і Yahoo сервер підставиться сам; iCloud і Yahoo приймають лише пароль застосунку. Microsoft 365 і
  Outlook.com так не підключаються.»; `set.mailRefusedApp` «Пошта не приймає цей пароль. Можливо, потрібен пароль застосунку, а не
  звичайний.»; `set.mailBusy` «Пошта зараз не пускає: спробуйте за кілька хвилин»; `set.mailNoServer` «Сервер {host} не відповідає:
  перевірте адресу та інтернет». «Увімкнений VPN?» stays for Exchange alone. «Лише Exchange…» leaves the settings and both READMEs.
- [ ] **Step 4: Run all checks; pictures** as in Task 2.
- [ ] **Step 5: Show the pictures; commit after the ok:** `Gmail, iCloud, ukr.net and any mail with IMAP in the settings`

**After the last commit:** a fresh review of the whole range, its findings fixed, then the installation. Live, with the user's own
Gmail beside the work mail: it connects with an app password; the list has both; a letter opens the right one in the right
account; with the VPN off Gmail goes on; one removed leaves the other; with Gmail's tabs
switched off (it sorts by them only in its default Inbox) the letters are still found by `category:primary`, else the filter goes. The user never sends the app password in the chat.
