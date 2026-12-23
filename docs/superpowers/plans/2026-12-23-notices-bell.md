# The Bell: a List of What Came — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 🔔 at the window's top opens a list of the last 7 days' letters, messages, meetings and missed calls; a click on a
line opens what it is about.

**Architecture:** a new `src/notices.ts` keeps the lines (memory and an encrypted file) and opens them; the modules that make the
cards hand it a line each. A new panel page `web/notices` draws them. The page gets ready-made lines and gives back an id
alone: no link and no chat id leaves the main process.

**Tech Stack:** Electron 45 (`safeStorage`), TypeScript, Vue 3, vitest, the UI checks in `test/ui`.

**Spec:** `docs/superpowers/specs/2026-12-23-notices-bell-design.md` (head A: the list has a head of its own)

## Global Constraints

- Never in the log: a name, a subject, a text, a link, a chat id. The log has counts and kinds.
- On disk only through `safeStorage.encryptString`; `isEncryptionAvailable()` false → no file at all, memory only.
- 7 days, 200 lines at most. Of a letter: the sender, the subject, the link; never its first words.
- No server address, company name or login in the repo: tests use `https://mail.example.test/owa/`.
- Every text in `src/i18n.ts` in uk, en, ru. No new dependency. The cards themselves and the tray's list do not change.
- Commits by path, English, no Co-Authored-By, only after the user's ok; `src/calls.ts` without the probe's hunk.

## Review Focus

- The kept file of another Windows account, cut short, or not a list: an empty list and one line in the log, the app starts
  (Task 1 test).
- «Очистити» in the quiet hours: the letters still held do not come back into the list a minute later (Task 2 test).
- A letter that came before the list was last looked at, told of after it: still new, still a dot (Task 1 test).
- A name or a subject with `<b>`, an emoji, 300 characters or nothing at all: text on one line, never a blank one (Task 3 check).
- A line pressed after its 7 days ran out, or twice quickly: nothing breaks, nothing else opens (Task 1 test).

---

### Task 1: The store

**Files:**
- Create: `src/notices.ts`, `src/shared/notices.ts`, `test/notices.test.ts`
- Modify: `src/shared/ipc.ts`, `src/preload.ts` (channels `notices:get`, `notices:open`, `notices:clear`; event `notices`)

**Interfaces:**
- Consumes: `file`, `handle`, `log`, `errorText` (base); `toPanel`, `panelTab` (panel); `pushStrip` (titleBar); `openInTeams`,
  `openActivity`, `showTeams` (teamsWindow); `takeLink` (linkHandler); `teamsArg` (ews).
- Produces:

```ts
// src/shared/notices.ts — what the page gets
export type NoticeKind = 'letter' | 'message' | 'meeting' | 'call';
export type Notice = { id: string; kind: NoticeKind; title: string; text: string; at: number; fresh: boolean; opens: boolean };
// src/notices.ts
export type NoticeOpen = { chat: string; text?: string } | { activity: string } | { letter: string } | { meeting: string } | 'teams' | null;
export function keep(n: { key: string; kind: NoticeKind; title: string; text: string; at?: number; open: NoticeOpen }): void;
export function bellDot(): boolean;      // something fresh, and the list is not on screen
export function noticesSeen(): void;     // the list was left: nothing is fresh any more
export function dropNotices(kinds: NoticeKind[]): void;
// src/shared/ipc.ts
'notices:get': () => Notice[]; 'notices:open': (id: string) => unknown; 'notices:clear': () => unknown;
```

- [ ] **Step 1: Write the failing tests** (`safeStorage` mocked as base64, a real temp folder, fake timers):
  - `keep` of three with `at` 10:00, 12:00, 11:00 → `notices:get` gives 12:00, 11:00, 10:00, each `fresh`, with exactly the keys
    `at, fresh, id, kind, opens, text, title`; `opens` is `false` only for `open: null`.
  - the same `key` twice while fresh → one line, the second's text and time; after `noticesSeen()` a third → two lines.
  - `bellDot()` is `true` after `keep`, `false` while `panelTab === 'notices'`, `false` after `noticesSeen()`; a `keep` with an `at`
    before that moment → `true` again.
  - after a restart (`vi.resetModules`) the lines are there; the file has none of their words in it; 8 days later none is
    left; of 201 the oldest is gone.
  - `isEncryptionAvailable()` false → no file, the lines still in `notices:get`.
  - the file with other bytes, and one holding `{}` → `[]`, one log line, and the next `keep` works.
  - `notices:open`: `{ chat, text }` → `openInTeams(chat, { text, time: '' })`; `{ activity }` → `openActivity`; `{ letter }` →
    `shell.openExternal`; `{ meeting }` with a Teams link → `takeLink('msteams://…')`, with another → `shell.openExternal`; `'teams'` →
    `showTeams`; `null`, an unknown id, a line older than 7 days → nothing called, no throw.
  - `notices:clear` → `[]`, no file, no dot; `dropNotices(['letter', 'meeting'])` leaves the messages and calls.
  - the log of the whole run contains no title, text, link or chat id.
- [ ] **Step 2: Run** `npx vitest run test/notices.test.ts` — Expected: FAIL, cannot find `../src/notices`.
- [ ] **Step 3: Implement.** One array, newest `at` first, read from `notices.bin` at the first use (never at import: `safeStorage` works
  only once the app is ready), pruned at each read and `keep`, written whole at each change to a temporary file and renamed. A
  write that fails is logged by `errorText` and changes nothing else. `id` is `${at}:${key}`. Each change: `toPanel('notices')`, `pushStrip()`.
- [ ] **Step 4: Run** the same — Expected: PASS; `npm run build` — Expected: exit 0 (the channel lists agree).
- [ ] **Step 5: Commit** — "Notices: a week of what came, kept encrypted".

### Task 2: What goes into it

**Files:**
- Modify: `src/watcher.ts` (`announceFound`, `checkActivity`, `toastCard`), `src/letters.ts`, `src/mail.ts` (`remind`, `mail:loginSet`),
  `src/calls.ts` (`missedLook`)
- Test: `test/channelToast.test.ts`, `test/letters.test.ts`, `test/mail.test.ts`, `test/callWindow.test.ts`; `../src/notices` mocked in each
  test that loads one of these modules

**Interfaces:**
- Consumes: `keep`, `dropNotices` (Task 1).
- Produces: the lines, by where they are made:

| Where | key | title | text | at | open |
|---|---|---|---|---|---|
| `announceFound`, each found card, held or not | `chat:<chatId>` | `d.note` | `d.last` | now | `{ chat, text: d.last }` |
| `checkActivity`, before a mention joins its card | `chan:<where>` | `a.where` | `<who>: <text>` | now | `{ activity: a.id }` |
| `toastCard` | `chan:<title>` | the card's | the card's | `came` | `'teams'` |
| `letters.ts`, each letter to the user | `letter:<id>` | `from`, else `mail.letter` | the subject | `l.at` | `{ letter: letterUrl(…) }` |
| `remind`, at the 15-minute, the start and the second card | `meeting:<start>:<title>` | the subject, else `mail.meeting` | time and place | now | `{ meeting: link }` or `null` |
| `missedLook` | `call:<ids[0]>` | the card's | the card's | now | `{ chat }` or `'teams'` |

- [ ] **Step 1: Write the failing tests:**
  - letters: three in one card → three lines with their own times, subjects, links, and none of the first words; `quiet` or
    `screenBusy` → the lines at once, no card; the quiet over → one card, no line twice; `notices:clear` meanwhile (the mock's
    list emptied) → no line comes back; idle → nothing asked, no line; `mailLetters` off → no line; a restart → no line twice.
  - watcher: two mentions of one channel → two `keep` calls with one key; a post's toast → one, `at` the time Teams showed it;
    «Never from» and a channel in sight → none.
  - mail: the 15-minute card and the start card → `keep` twice with one key, `open: { meeting: link }`; no link → `null`; the meeting
    the user is in → none; the login removed → `dropNotices(['letter', 'meeting'])`.
  - calls: a missed call with a chat, and one without.
- [ ] **Step 2: Run** `npx vitest run test/letters.test.ts test/channelToast.test.ts test/mail.test.ts test/callWindow.test.ts` — Expected:
  FAIL, `keep` never called.
- [ ] **Step 3: Implement.** In `letters.ts` the hold for the quiet moves below the request (idle stays above it), and
  `mail-letters.json` becomes `{ after, listed }`: `listed` is the time of the newest letter put into the list; a letter goes into it
  when `toMe` and `at > listed`. The file's head comment and the letters' «nothing keeps its words» say what is kept now.
- [ ] **Step 4: Run** the same, then `npx vitest run` — Expected: PASS, all.
- [ ] **Step 5: Commit** — "Notices: letters, messages, meetings and missed calls go into the list".

### Task 3: The page

**Files:**
- Create: `web/notices/index.html`, `web/notices/main.ts`, `web/notices/App.vue`, `web/shared/day.ts`, `test/ui/notices.mts`,
  `test/ui/notices.shots.mts`
- Modify: `web/shared/PanelHead.vue` (`tab: 'notices'`: its own title and ✕, no other tabs), `web/quick/App.vue` (its `hm`, `dayOf`,
  `dayLabel` move to `web/shared/day.ts`: two users of ten lines), `src/i18n.ts`, `test/ui/stub-preload.cts`, `test/ui/fixture.json`

**Interfaces:**
- Consumes: `notices:get`, `notices:open`, `notices:clear`, `panel:close`, the event `notices`.
- Texts (uk / en / ru): `notices.head` «Сповіщення» / «Notifications» / «Уведомления»; `notices.hint` «Усе, що Сорока показувала картками.
  Клік відкриває лист, чат або зустріч.» / «Everything Soroka showed as cards. A click opens the letter, the chat or the meeting.» /
  «Всё, что Сорока показывала карточками. Клик открывает письмо, чат или встречу.»; `notices.days` «За 7 днів» / «The last 7 days» /
  «За 7 дней»; `notices.clear` «Очистити» / «Clear» / «Очистить»; `notices.empty` «За 7 днів нічого не приходило.» / «Nothing came in the last 7
  days.» / «За 7 дней ничего не приходило.»

- [ ] **Step 1: Write the failing checks** in `test/ui/notices.mts`, 360 × 600:
  - lines of today, yesterday and 5 days ago → three headings, «Сьогодні», «Вчора» and a date, the lines under their own;
  - a line is a `<button>` with its kind's icon, title, time and text, each on one line with «…»; with `opens: false` it is not a
    button and takes no focus; `<b>`, an emoji and 300 characters are plain text; nothing is wider than 360;
  - Tab reaches the lines in their order, Enter calls `notices:open` with that line's id, once;
  - fresh lines differ from the others in colour and weight, and their `aria-label` says so;
  - «Очистити» calls `notices:clear`; after it the empty text, without «Очистити»; ✕ calls `panel:close`;
  - the event `notices` brings a new line without moving the scroll;
  - `frame { top: 48, right: 138 }`: the title and ✕ end left of 222 px, in uk, en and ru.
- [ ] **Step 2: Run** `npm run build && npx electron test/ui/notices.mts` — Expected: FAIL, no such page.
- [ ] **Step 3: Implement**, the look of the approved picture (`panel.css` colours; the four icons as inline SVG).
- [ ] **Step 4: Run** the same and `test/ui/drafts.mts`, `summary.mts`, `quick.mts` — Expected: PASS. Shots, light and dark: the list,
  empty, framed. **Show them to the user.**
- [ ] **Step 5: Commit** — "Notices: the list's page in the panel".

### Task 4: The bell

**Files:**
- Modify: `src/panel.ts` (`Tab`, `showNotices`, `noticesSeen()` where the tab is left), `src/titleBar.ts` (`ACTIONS.bell`, `drafts`,
  `stripState`, `pageUi`), `src/teamsUi.ts` (`UiAct`, `BarUi`, the button), `src/shared/windows.ts` (`StripState`), `web/strip/App.vue`,
  `web/strip/state.ts`, `src/i18n.ts`, `README.md`, `README.uk.md`
- Test: `test/titleBar.test.ts`, `test/ui/strip.mts`, `test/ui/strip.shots.mts`

**Interfaces:**
- Consumes: `bellDot`, `noticesSeen` (Task 1); the page `notices` (Task 3).
- Produces: `Tab = 'drafts' | 'summary' | 'notices'`; `showNotices(): void`; in `StripState` and `BarUi` `bell: { dot: boolean; open: boolean }`,
  and `panel` is now «the replies or the summary are up»; `BarUi.tips.bell`; text `strip.bellTip` «Сповіщення за 7 днів» / «Notifications of the last 7
  days» / «Уведомления за 7 дней».

- [ ] **Step 1: Write the failing tests:**
  - `titleBar.test.ts`, by the panel's state: closed → `bell` opens the list, `drafts` the replies; the list up → `bell` closes, `drafts` opens the
    replies; the replies or the summary up → `bell` opens the list, `drafts` closes. `strip:get` has `bell.dot` from `bellDot()`, and `panel` is
    `false` while the list is up.
  - `strip.mts` `teamsBar` and the strip's own checks: ▤, 🔔, ⚙ in this order; the dot only with `bell.dot`; `aria-pressed` by
    `bell.open`; a click gives `bell`; with the quick view's header the group still ends where Teams' own group ends.
- [ ] **Step 2: Run** `npx vitest run test/titleBar.test.ts` and `npx electron test/ui/strip.mts` — Expected: FAIL, no `bell`.
- [ ] **Step 3: Implement.** The bell is an SVG in both places (`createElementNS` in Teams' page, which takes no HTML strings), stroke
  `currentColor`, 24 × 24: `M12 3.5a6 6 0 0 0-6 6V14l-1.7 3h15.4L18 14V9.5a6 6 0 0 0-6-6z` and `M9.8 20a2.4 2.4 0 0 0 4.4 0`; the dot is ▤'s. README:
  the bell beside ▤ and ⚙, and what is kept on disk, in both languages.
- [ ] **Step 4: Run** all checks (build, `npm run check`, vitest, every UI page) — Expected: all pass. Shots of the strip and of
  Teams' header. **Show them to the user.**
- [ ] **Step 5: Commit** — "The bell in the window's top opens the list". Then the final review and the install.

## Live check (with the user)

A letter and a chat message: the dot, both lines, each opens its own; a restart: both still there; «Очистити»; the window
narrowed to its least width: ⋯ and the photo in Teams' header are not under — ☐ ✕.
