# New Letters from the Work Mail — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a short card in the corner for each new unread letter with the user in «Кому»; a click opens that letter in the
browser.

**Architecture:** `src/ews.ts` gains one request and its parser (pure). A new `src/letters.ts` asks once a minute through
`src/mail.ts`' signed request, keeps the time of the newest letter told of, and shows the card (`src/toast.ts`).

**Tech Stack:** Electron 45, TypeScript, Vue 3 settings (schema switch), vitest, the UI checks in `test/ui`.

**Spec:** `docs/superpowers/specs/2026-12-23-mail-letters-design.md`

## Global Constraints

- No server address, company name or login in the repo: tests use `https://mail.example.test/owa/` and `EXAMPLE\user`.
- Never in the log or on disk: a sender, a subject, a text, a link. The log has counts; the disk the time alone.
- Nothing of a letter goes to the AI. Nothing marks a letter read: only `FindItem`, never an update.
- A refused password stops the letters too: one refused request, no retry (`src/mail.ts` `bad`).
- Every text in `src/i18n.ts` in uk, en, ru. No new dependency.
- The card: ordinary life (4 s, held under the mouse), no buttons, `ding(false)`.
- Commits by path, English, no Co-Authored-By, only after the user's ok.

## Review Focus

- A letter whose sender or subject is empty, or has `&amp;`, `<`, quotes, Cyrillic, line breaks: shown as text, decoded
  once, no blank card (Task 1, Task 2 tests).
- Back after a weekend with 60 unread letters: one card, not 60, and not again the next minute (Task 2 test).
- A letter with a link that is not the mail's own host: the mail site opens, never that link (Task 2 test).
- Another mailbox saved in the settings: no card for its old unread letters (Task 2 test).
- The calendar and the letters both refused in one minute: one refused request in all, one card (Task 2 test).

---

### Task 1: The request and its answer

**Files:**
- Modify: `src/ews.ts`
- Test: `test/ews.test.ts`

**Interfaces:**
- Produces:
  - `type Letter = { id: string; from: string; subject: string; text: string; at: number; link: string; toMe: boolean }`
  - `lettersRequest(after: Date): string`
  - `parseLetters(xml: string): Letter[] | null` — `null` when any message of the answer is not a success, as `parseMeetings`.

- [ ] **Step 1: Write the failing tests:**
  - `lettersRequest(new Date('2026-12-23T08:00:00Z'))` contains, in this order (the schema's): `<m:FindItem Traversal="Shallow">`,
    the item shape with `item:Subject`, `item:Preview`, `item:DateTimeReceived`, `item:WebClientReadFormQueryString`,
    `message:From` and `<t:ExtendedFieldURI PropertyTag="0x0057" PropertyType="Boolean"/>`;
    `<m:IndexedPageItemView MaxEntriesReturned="100" Offset="0" BasePoint="Beginning"/>`; a restriction joining
    `<t:IsGreaterThan>` on `item:DateTimeReceived` with `2026-12-23T08:00:00.000Z` and `<t:IsEqualTo>` on `message:IsRead` with
    `false`; `<t:FieldOrder Order="Descending">` on `item:DateTimeReceived`; `<t:DistinguishedFolderId Id="inbox"/>`.
  - `parseLetters` of an answer with a `t:Message` to the user (`PropertyTag="0x57"`, `true`), a `t:Message` with no such
    property, a `t:MeetingRequest`, a `t:MeetingCancellation` and a `t:MeetingResponse` → the first three only; `toMe` `true`,
    `false`, by its property; `from` «Олена &amp;amp; Ко» decoded once to «Олена &amp; Ко»; `text` with its line breaks and runs of
    spaces as single spaces; `at` in ms.
  - a letter with no `t:From` or no `t:Subject` → `''` there; `ResponseClass="Error"` → `null`.
- [ ] **Step 2: Run** `npx vitest run test/ews.test.ts` — Expected: FAIL, `lettersRequest is not a function`.
- [ ] **Step 3: Implement** both in `src/ews.ts`, on `soap`, `field`, `decode`, `ok`. The kind of a letter is its element's name:
  `<t:Message>` and `<t:MeetingRequest>` are taken. The sender is `t:Name` inside `t:From`.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** — "Mail: the Inbox's new letters asked for and read".

### Task 2: The card, the switch, the minute

**Files:**
- Create: `src/letters.ts`, `test/letters.test.ts`
- Modify: `src/mail.ts` (`ask`, `mailSite`), `src/main.ts` (`startLetters()` after `startMail()`), `src/shared/settings.ts`,
  `web/settings/sections.ts`, `src/i18n.ts`
- Test: `test/mail.test.ts`, `test/ui/settings.mts`

**Interfaces:**
- Consumes: `lettersRequest`, `parseLetters`, `Letter` (Task 1); `toast`, `ding`; `quiet`, `screenBusy`; `readJson`, `writeJson`.
- Produces in `src/mail.ts`:
  - `ask(body: string): Promise<{ status: number; text: string } | null>` — `ews` with the refusal seen to: `null` with no
    login or while `bad`; a `401` sets `bad`, logs and tells of it as the calendar's read does. The calendar's own reads go
    through it too. An answer to a login replaced meanwhile → `null`.
  - `mailSite(): { url: string; savedAt: number } | null` — the saved address and when it was saved (the login file's mtime).
- Produces in `src/letters.ts`: `startLetters(): void`.
- The setting `mailLetters: on(true, { name: 'set.mailLetters', note: 'set.mailLettersNote' })`, a row of the section `mail`.

- [ ] **Step 1: Write the failing tests** in `test/letters.test.ts` (stand-ins as in `test/mail.test.ts`; `ask` made up, times by
  `vi.useFakeTimers`):
  - First run: nothing older than the start is told; asked at the start and each minute, `after` = the kept time.
  - One new letter to the user → one toast `{ title: '✉ Олена Приклад', message: 'Договір на підпис\n<text, 96 characters at most, cut
    with «…»>', full: true, tone: 'accent' }`, no `actions`, `ding(false)`; the same letter the next minute → nothing. No sender →
    the title is `✉` and `mail.letter`; no subject → the text alone.
  - Its `click` → `shell.openExternal` with its link resolved against the saved address; a link on another host, or `http:`, or
    none → the saved address.
  - Five new → one toast, title `✉ mail.letters 5`, three lines «sender · subject» and `mail.lettersMore 2`; its click → the
    saved address.
  - 60 after a weekend → one toast, the next minute none.
  - A letter not to the user → no toast, and it is not asked for again (`after` moves past it).
  - `quiet()`, `screenBusy()`, or the user away (`getSystemIdleState(300)` not `'active'`) → nothing asked; after it, all still
    unread in one toast.
  - `ask` gives `null` or not EWS → nothing, `after` unchanged.
  - The login saved after the kept time → `after` = when it was saved.
  - `settings.mailLetters` false → nothing asked; on again → nothing older than that moment.
  - Kept on disk: exactly `{ after: <ms> }`; the log has `mail: 5 new letters, 2 to the user` and no sender, subject, text or link.
  - In `test/mail.test.ts`: the calendar's read and `ask` after a refusal → one refused request in all, one card.
- [ ] **Step 2: Run** `npx vitest run test/letters.test.ts test/mail.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** `after` is the newest letter's time plus a second (Exchange gives whole seconds: asked with the
  same second, the newest one would come again).
- [ ] **Step 4: Settings.** The switch under the login; `test/ui/settings.mts`: the section «Пошта» has `mailLetters`, checked.
  Texts: `set.mailLetters` «Сповіщати про нові листи» / «Tell about new letters» / «Уведомлять о новых письмах»; `set.mailLettersNote`
  «Лише непрочитані у «Вхідних», де ви в «Кому». Картка на кілька секунд, клік відкриває лист у браузері.» / «Only unread ones in
  the Inbox with you in To. A card for a few seconds; a click opens the letter in the browser.» / «Только непрочитанные во
  «Входящих», где вы в «Кому». Карточка на несколько секунд, клик открывает письмо в браузере.»; `mail.letter` «Лист» / «Letter» /
  «Письмо»; `mail.letters` «Нових листів: {n}» / «New letters: {n}» / «Новых писем: {n}»; `mail.lettersMore` «…ще {n}» / «…{n} more» /
  «…ещё {n}».
- [ ] **Step 5: Run** every check (build, `npm run check`, vitest, the UI pages) — Expected: exit 0, all pass.
- [ ] **Step 6: Commit** — "Mail: a short card for a new letter to the user".
- [ ] **Step 7: Live check (with the user).** Install after they quit Soroka. They send themselves a letter from another
  address, or wait for one: the card within a minute, the click opens that letter. `soroka.log`: `mail: N new letters, M to the
  user`. If M stays 0 for a letter that is to them, the server gives no mark: then compare the «Кому» names (`item:DisplayTo`)
  with the mailbox owner's, as the spec says.
