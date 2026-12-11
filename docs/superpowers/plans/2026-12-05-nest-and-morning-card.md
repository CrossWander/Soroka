# Magpie's nest and the morning card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the daily digest becomes a morning card «Поки вас не було» — the unread chats by rules, no AI, only from Teams' local data — and the summary tab and the tray get «★ Сорочине гніздо»: the issue keys, files and links of the last 7 days from every chat and meeting, from Teams' local data only.

**Architecture:** the morning card is the digest's own timer in `summary.ts`; whether it is due is the pure `digest.morningDue` (the store `ok`, the Teams page at least 3 minutes old, the user at the computer and free); the run is `'!'` with `plain: true, local: true`, and `local` makes `chatsRequest`/`readHistory` throw instead of reading a chat on screen; its card is one line per chat (`digest.chatHeads`). The nest: `storePage`, asked with `rich`, keeps each message's `<a href>` (with its words) and `properties.files`, and a file sent alone; `store.allSince` reads every chat of the week, a chat's failure skipped and counted, never turning the store off; the pure `digest.nest` turns them into items; `summary.nest` answers `summary:nest`; the tab draws it in `web/summary/Nest.vue`; links open through `open:link` (`jira.ts`, where Teams' links open), gated by `WEB_LINK` (`teams.ts`). Without `rich` and through `toMessages` every other reader sees what it sees today.

**Tech Stack:** Electron 45, TypeScript 7, Vue 3.5 + Vite 8, vitest 5; the page checks in `test/ui/summary.cjs`, `test/ui/guide.cjs`; pictures by `test/ui/shots.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-05-nest-and-morning-card-design.md` (on top of `2026-12-02-teams-local-data-design.md`)

## Global Constraints

- Teams' IndexedDB is only read: databases opened without a version, `readonly` transactions, closed after each call (`storePage` as it is). In-page code uses nothing from outside itself (`tools/emit-check.cjs`). No Microsoft API calls with the page's tokens.
- Neither feature ever opens a chat, so nothing becomes read: the morning card runs only while `store.state() === 'ok'`, and its request carries `local: true`, so `chatsRequest` and `readHistory` throw rather than read a chat on screen (the timer tries again in 15 minutes); the nest answers `null` without the store. `'!'` still reads the drawn chat list through `store.readChats`, as every reader does: that opens nothing.
- `store.allSince` never turns the store off for a chat: only `conversations()` goes through `call`; each chat's read has its own catch (skipped, counted).
- No AI and no tokens in either: the card is `plain: true`; the nest's items never reach a `Message`, a prompt, `state.json` or the log.
- Logs carry counts only: `morning: <n> chats`, `morning: 0 chats on a new page, again in 5 min`, `morning: opened`, `nest: <chats> chats, <items> items, <k> not read` — never titles, texts, addresses, file names or e-mail.
- Only http(s) addresses open (`WEB_LINK`), as text on the page (no `v-html`), the way Teams' links open (setting `links`: `''` a window of the app with Teams' session, `'browser'` the browser).
- Never steal focus (cards show inactive as all cards do); nothing is sent. The morning card waits for `quiet()` (the quiet hours and «Тиша на годину»), Teams' window out of focus, no full-screen app (`screenBusy()`), the computer in use (`powerMonitor.getSystemIdleState(60) === 'active'`), and never runs in a call (`status === 'ready'`).
- `digestAt` stays off by default; the guide's switch sets `'09:00'`; a time a user set is kept.
- Caps: issues 40, files 100, links 100 (newest); the card's message 5 chats, 90 characters each.
- Order: quiet-and-looks → calls → this wave → ai-revive. The tasks that change files start once both earlier waves are committed: quiet-and-looks gives `quiet()` the tray's hour (`state.quietUntil`), `refreshTray` its «Тиша на годину» item, `web/summary` and `web/guide` the magpie and the icon, `test/ui/lib.cjs` `load(at, over, query)`, `test/ui/summary.cjs` and `shots.cjs` the summary state `calm`, `test/ui/guide.cjs` the `icon` check, `test/ui/toast.shots.cjs` the state `hushed`; calls gives `storePage.ts` op `calls` and `StoreChat.meeting`, `store.ts` its calls and meetings reads, `test/storePage.test.ts` (created there, with a fake IndexedDB), `toast.shots.cjs` the state `missed`, `i18n.ts` and the READMEs their Calls lines. Re-read `src/storePage.ts`, `src/store.ts`, `src/summary.ts`, `src/main.ts` (`refreshTray`, `readHistory`), `src/i18n.ts`, `web/summary/App.vue`, `web/guide/App.vue`, `test/ui/lib.cjs`, `test/ui/shots.cjs`, `test/ui/guide.cjs`, `test/ui/toast.shots.cjs`, `test/storePage.test.ts` before editing them. Task 2 changes no file and may run any time before Task 3. This wave lands before ai-revive, which then edits the same `Ask`, `windowAnswer` and `askFrom` in `src/summary.ts`, puts its controls inside the `<template v-else>` this wave adds to `web/summary/App.vue`, and changes `askAi`'s key type in `src/aiuse.ts`.
- Files are staged whole, so a task starts only when `git status` shows no uncommitted change from another session or task in the files it touches; never `git add -p`/`-i`, never `git stash`. Task 1 and Task 3 share `src/summary.ts`, `src/digest.ts`, `src/main.ts`, `src/i18n.ts`, `README.md`, `README.uk.md`, `test/digest.test.ts`: Task 1's commit lands before Task 3 starts. Tasks 3 and 4 are one commit (they share `src/i18n.ts`): Task 3 ends staged and Task 4 stages on top of it.
- Places are named by function or quoted code, not by line number.
- Texts in uk, en, ru (`src/i18n.ts`). Tasks end staged; commits only after the user's ok, one per feature, English messages, no Co-Authored-By; version bumps are the user's; a picture before every visual commit.
- The repo is public: examples use made-up names; nothing about the user's employer or internal systems.

## Review Focus

1. The morning timer: not due with the store unknown or off, a Teams page under 3 minutes old, before the time, once done that day, before a retry, or while not free (a call, Teams' window focused, `quiet()`, a full-screen app, the computer left) — the day is marked only when due — Task 1 tests `morningDue: …`; nothing missed on a page under 10 minutes old is tried again in 5 minutes, the day unmarked — test `morningAgain: …`; Task 1 Step 6 live «Soroka just started, messages came overnight».
2. The run never opens a chat: `local: true` comes from the timer only (`askFrom` builds its `Ask` without it); `chatsRequest` throws before `inChat` when the store is not `ok`; `readHistory` throws instead of its screen path — read `chatsRequest` and `readHistory`.
3. Nothing missed → no card, `morning: 0 chats` in the log; the card one line per chat, never a detail line or the closing «Без ШІ…» note, cut to 90 — Task 1 test `the morning card: one line per chat…`.
4. `rich` only from the nest: without it `anchors`/`attached` never run, a file alone is dropped, no `links`/`files` on any message; the summaries, the local API (`GET /messages`) and the hand-off read what they read today — Task 3 test `storePage: without rich…`, and `storeMap.toMessages` unchanged.
5. A chat failing in `allSince` is skipped and counted and the store stays `ok` for every other reader; `conversations()` failing → `null` (the store off, as for all) — Task 3 tests `allSince: …`.
6. A quoted reply's link is not the message's own; `mailto:`, `javascript:`, relative and empty `href`s dropped; either quotes; tags inside the words left out; `&amp;` decoded; the sharing link before the file's own address — Task 3 tests `storePage: rich, …`.
7. `digest.nest`: one item per thing across messages and chats, told by the newest; `/browse/KEY` a task and not a link; Teams' own links out; a file named by its words or the address's last segment, never by its host; at most 40 issues — Task 3 tests `nest: …`.
8. Only a web page opens: `openLink` returns unless `WEB_LINK` — Task 3 test `a link from a message opens only as a web page`.
9. The tab with `'#'`: `summary:run` never called, the AI buttons and the question row not rendered, the period disabled; the read starts 300 ms after the pick, so passing over it reads nothing; a click opens only through `open:link` / `open:jira`; `null` shows the no-data line — Task 4 checks `nest`, `nestPass`, `nestOpen`, `nestNone`.

---

### Task 1: The morning card «Поки вас не було»

**Files:**
- Modify: `src/summary.ts` (the timer after `askFrom`; `Range` and `Ask` gain `local`; `chatsRequest`; `windowRequest`'s `'!'` line; the header, `showSummary` and `windowRequest` comments; `auto` leaves `Ask` and `windowAnswer`; imports: `modelFor` and `hhmm` out, `powerMonitor` and `pageAge` in)
- Modify: `src/main.ts` (`pageAge` beside `loadedAt`; `HistoryOpts` and `readHistory`: `local`)
- Modify: `src/digest.ts` (`chatHeads`, `morningDue`, `morningAgain`)
- Modify: `src/aiuse.ts` (`askAi`'s comment: «(drafts mode, "AI sorts", the digest)» → «(drafts mode, "AI sorts")»)
- Modify: `src/i18n.ts` (`toast.morning`; `set.digest`, `set.digestNote`, `guide.digestNote` reworded; `toast.digestReady`, `toast.digestReadyText` removed)
- Modify: `web/guide/App.vue` (`s.digestAt || '18:00'` and `save({ digestAt: form.digest ? '18:00' : '' })` → 09:00)
- Modify: `test/ui/guide.cjs` (`notes`, `switches`), `test/ui/toast.shots.cjs` (state `morning`), `README.md`, `README.uk.md`
- Test: `test/digest.test.ts` (new)

**Interfaces:**
- Produces (in `src/digest.ts`):
  - `export const chatHeads = (text: string, n = 5): string` — the head line of each chat (`<title> · <count>`) of a several-chat plain summary (`text(…, { several: true })`), the first `n`; never a `• ` line, an empty one or `t('dg.note')`; each through the file's own `cut(line, 0, 90)`; joined by `\n`.
  - `export function morningDue(o: { at: string; now: Date; done: string; retryAt: number; storeOk: boolean; pageAge: number; free: () => boolean }): boolean` — `at`: `settings.digestAt` (`''` off); `done`: `state.digestDay`; true from `at` on (`HH:MM` of `now`), when `now.toDateString() !== done`, `now` past `retryAt`, `storeOk`, `pageAge >= 3 * 60_000`, and `free()` — asked last, so the 30 s tick costs what it costs today while off or done.
  - `export const morningAgain = (count: number, pageAge: number): boolean` — `count === 0 && pageAge < 10 * 60_000`: Teams catches up on the night in its first minutes, its local data the last session's till then.
- Produces (in `src/main.ts`): `export const pageAge = (): number` — ms since the Teams page's last load (`loadedAt`), 0 before the first; `HistoryOpts` gains `local?: boolean`: `readHistory` throws where it would read the chat on screen.
- Produces (in `src/summary.ts`): `Range` and `Ask` gain `local?: boolean` (never the screen: the morning card's; `askFrom` never sets it); `windowRequest` passes it in the `'!'` read only; `chatsRequest` throws when it is set and `held` (before `inChat`), and passes it to `readHistory`.
- Consumes: `windowAnswer`, `remember`, `showSummary` (summary.ts), `store.state()`, `pageAge` (main.ts), `powerMonitor.getSystemIdleState`, `quiet`, `screenBusy` (filters.ts), `toast({ …, full: true, long: true })`.

- [ ] **Step 1: Write the failing tests**

`test/digest.test.ts` (imports `chatHeads`, `morningDue`, `morningAgain` from `../src/digest`, `t` from `../src/i18n`, `expect, test, vi` from `vitest`):

```ts
// The morning card (summary.ts): one line per unread chat of «What did I miss» without AI — its name and how many messages
// wait — cut for a card; the details are a click away, the plain summary's closing note is not news
test('the morning card: one line per chat — its name and count — the first five, each at most 90 characters; never the details or the closing note', () => {
  const long = `Дуже ${'довга '.repeat(20)}назва · 2 msgs`;
  const text = ['Олена Приклад · 2 msgs', '• Олена Приклад 05.12, 08:40: Глянеш?', '', long, '• a', '', 'C · 1 msgs', '', 'D · 1 msgs', '', 'E · 3 msgs',
    '• e', '', 'F · 1 msgs', '', t('dg.note')].join('\n');
  expect(chatHeads(text).split('\n')).toEqual(['Олена Приклад · 2 msgs', `${long.slice(0, 90).trim()}…`, 'C · 1 msgs', 'D · 1 msgs', 'E · 3 msgs']);
  expect(chatHeads(['A · 1 msgs', '• x', '', t('dg.note')].join('\n'))).toBe('A · 1 msgs');
});
```

and, with `const due = { at: '09:00', now: new Date(2026, 11, 7, 9, 1), done: '', retryAt: 0, storeOk: true, pageAge: 5 * 60_000, free: () => true };`:
- `morningDue: from the time set, once a day; not before it, not when off` — `due` → true; `now` 08:59 → false; `done: due.now.toDateString()` → false; `done` of the day before → true; `at: ''` → false.
- `morningDue: Teams' local data not known yet or off, or a Teams page under 3 minutes old: not due, so the day stays unmarked` — `storeOk: false` → false; `pageAge: 2 * 60_000` → false; `pageAge: 0` → false.
- `morningDue: not while the user is not free, nor before a retry's time; free asked last` — `free: () => false` → false; `retryAt: due.now.getTime() + 60_000` → false; with `at: ''` a `vi.fn(() => true)` `free` is never called.
- `morningAgain: nothing missed on a page under 10 minutes old is tried again; on an older page, or with chats, the day is done` — `[morningAgain(0, 4 * 60_000), morningAgain(0, 11 * 60_000), morningAgain(2, 4 * 60_000)]` equals `[true, false, false]`.

`test/ui/guide.cjs`: in `notes` the first list asks for `T('guide.digestNote', { at: '09:00' })`; in `switches` the second load is `guide({ quietFrom: '19:00', quietTo: '09:00', digestAt: '09:00' })`, `want`'s first row ends `[{ digestAt: '09:00' }]`, and the check's name ends `…the reminder after 240, the morning card at 09:00); «Saved»`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/digest.test.ts`
Expected: FAIL — `chatHeads`, `morningDue`, `morningAgain` are not exported by `src/digest.ts`.

Run: `npm run test:ui`
Expected: guide `notes` and `switches` FAIL (the note and the patch still say 18:00); every other check PASS.

- [ ] **Step 3: Implement**

- `src/digest.ts`, after `text()`: `chatHeads`, `morningDue`, `morningAgain` as in Interfaces, a comment each (the morning card's message; the timer's decision, kept here so it is tested; the young page).
- `src/main.ts`: `pageAge` beside `let loadedAt = 0, loadedMB = 0;`. `HistoryOpts` gains `local` (its comment: `local: never the screen — the morning card, which nobody asked for, must not open a chat`); `readHistory` takes `local` out with `veil, signal, held`, and where `store.history` gave null, before `const screen = …`: `if (local) throw new Error('Teams\' local data is off: nothing is read on screen');`.
- `src/summary.ts`:
  - `Range` gains `local?: boolean` (in its comment: never the screen, no chat opened — the morning card); `chatsRequest` destructures `local`; right after `const held = store.state() !== 'ok';` comes `if (local && held) throw new Error('Teams\' local data is off: nothing is read on screen');`; its `readHistory` call passes `local` beside `held`.
  - `Ask` gains `local?: boolean`; `windowRequest` destructures it and passes it in the `'!'` line only: `{ n: 100, afterMine: true, signal, plain, session, local }`. `askFrom` stays as it is (it builds a new `Ask` from strings: the page cannot set `local`).
  - the timer (the `setInterval` after `askFrom`), its comment: the morning card «while you were away», once a day at the time set (the guide offers 09:00) or soon after: `'!'`, the unread chats each since the user's last message, by rules (`digest.ts`), no AI, no tokens; only from Teams' local data, which marks nothing read (`local`: a store gone off mid-run fails the run, nothing is opened) — not known yet or off, or the page under 3 minutes old, it waits and the day is not marked; nothing missed on a page under 10 minutes old is tried again in 5 minutes; not in a call, while the user is in Teams' window (they see the chats there), in `quiet()`, over a full-screen app, or with the computer left (the card waits for their return); nothing missed, no card; a failed one again in 15 minutes, 3 times at most.
  - its body: `const now = new Date();` and `if (!digest.morningDue({ at: settings.digestAt, now, done: state.digestDay, retryAt: digestRetry, storeOk: store.state() === 'ok', pageAge: pageAge(), free: () => status === 'ready' && !teamsWin.isFocused() && !quiet() && !screenBusy() && powerMonitor.getSystemIdleState(60) === 'active' })) return;`; the day marked as now (`now.toDateString()`); the run `windowAnswer('!', t('summary.missed'), '', { plain: true, local: true })`; then `digestTries = 0;` — when `digest.morningAgain(r.count, pageAge())`: `state.digestDay = ''; digestRetry = Date.now() + 5 * 60_000; saveState(); log('morning: 0 chats on a new page, again in 5 min'); return;` — else `remember('!', r); log(\`morning: ${r.count} chats\`);` and, when `r.count`, `toast({ title: t('toast.morning', { n: r.count }), message: digest.chatHeads(r.text), full: true, tone: 'accent', long: true, click: () => { log('morning: opened'); showSummary('!', r); } })`; the catch logs `'morning:'` instead of `'digest:'`, its retry as now.
  - the tail the change leaves: `auto` goes from `Ask` and its comment line («auto: the app asks on its own (the digest)…»), `windowAnswer` calls `askAi(req, 'summaryModel', signal)`; `modelFor` and `hhmm` leave their imports (no other use here); `powerMonitor` from `electron`, `pageAge` joins the `./main` import. The header comment ends «…the summary without AI, the morning card»; `showSummary`'s comment says «(the morning card's, or one that went on after the panel was closed)»; `windowRequest`'s comment drops «(the digest)» after `'*'`.
- `src/aiuse.ts`: `askAi`'s comment as in Files.
- `src/i18n.ts`: remove `toast.digestReady`, `toast.digestReadyText`; add and change exactly:

```ts
'toast.morning': ['Поки вас не було · непрочитаних чатів: {n}', 'While you were away · unread chats: {n}', 'Пока вас не было · непрочитанных чатов: {n}'],
'set.digest': ['Зранку: поки вас не було', 'Morning: while you were away', 'Утром: пока вас не было'],
'set.digestNote': ['Щодня в цей час, коли ви за комп’ютером, — картка: непрочитані чати й скільки в кожному нових повідомлень; подробиці — кліком. За правилами, без ШІ й токенів; чати лишаються непрочитаними, тож поки локальні дані Teams не читаються, картки немає. Переказ ШІ — кнопкою в «Підсумку». Порожньо — вимкнено.', 'Every day at this time, once you are at the computer: a card with the unread chats and how many new messages each has; a click shows more. By rules, no AI and no tokens; the chats stay unread, so there is no card while Teams’ local data cannot be read. The AI’s retelling is a button in «Summary». Empty: off.', 'Каждый день в это время, когда вы за компьютером, — карточка: непрочитанные чаты и сколько в каждом новых сообщений; подробности — по клику. По правилам, без ИИ и токенов; чаты остаются непрочитанными, поэтому пока локальные данные Teams не читаются, карточки нет. Пересказ ИИ — кнопкой в «Выжимке». Пусто — выключено.'],
'guide.digestNote': ['О {at} — хто писав вам, поки вас не було; без ШІ', 'At {at}: who wrote to you while you were away; no AI', 'В {at} — кто писал вам, пока вас не было; без ИИ'],
```

- `web/guide/App.vue`: `s.digestAt || '18:00'` → `'09:00'`; `save({ digestAt: form.digest ? '18:00' : '' })` → `'09:00'`.
- `test/ui/toast.shots.cjs`: a state after `confirm`:

```js
    morning: { over: at({ title: T('toast.morning', { n: 3 }), message: ['Олена Приклад · 2 повідомл.', 'Команда продажу · 9 повідомл.', 'Іван Петренко · 1 повідомл.'].join('\n'),
      tone: 'accent', full: true, actions: [], icon, life: 0, closeLabel: T('toast.close') }) },
```

- `README.md`: under **Summaries** the first bullet becomes `- A summary of one chat for a chosen period, of several chats at once, or «What I missed». You can also ask a question about a chat instead.` and after the «Extract, no AI» bullet comes `- «While you were away»: at the time you set (the guide offers 09:00), once you are at the computer, a card lists the unread chats and how many new messages each has. By rules, no AI and no tokens; the chats stay unread.`; in **Privacy and safety** «(reply variants made ahead for new messages, AI sorting, the daily digest)» becomes «(reply variants made ahead for new messages, AI sorting)».
- `README.uk.md`, the same three places: `- Підсумок одного чату за вибраний період, кількох чатів разом або «Що я пропустив». Також можна поставити запитання про чат замість підсумку.`; after the «Вибірка без ШІ» bullet `- «Поки вас не було»: у час, який ви задали (путівник пропонує 09:00), щойно ви за комп’ютером, картка показує непрочитані чати й скільки в кожному нових повідомлень. За правилами, без ШІ й токенів; чати лишаються непрочитаними.`; «(варіанти відповіді, підготовлені наперед для нових повідомлень, відбір ШІ, дайджест дня)» → «(варіанти відповіді, підготовлені наперед для нових повідомлень, відбір ШІ)».

- [ ] **Step 4: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: tsc silent; vitest all pass (the five new among them); vue-check 0 errors; `every page passed`; in-page functions as many as before, 0 problems.

- [ ] **Step 5: A picture for the user** — with `npm run build` done and no `ELECTRON_RUN_AS_NODE` in the environment: `npx electron test/ui/shots.cjs toast dist/ui/toast/index.html <scratchpad>/morning/toast`, the same for `guide` (`dist/ui/guide/index.html`) and `settings` (`dist/ui/settings/index.html`) into `<scratchpad>/morning/guide` and `…/settings`. Expected: `shots: <n>` for each. Show the user `light-392-morning.png`, `dark-392-morning.png`, the guide's `light-1000-s2.png` (the switch «Зранку: поки вас не було», «О 09:00 — …») and the settings' `light-1000-summary.png`; nothing is committed before their ok.

- [ ] **Step 6: Stage, then live once the user has the build** — `git add src/summary.ts src/main.ts src/digest.ts src/aiuse.ts src/i18n.ts web/guide/App.vue test/digest.test.ts test/ui/guide.cjs test/ui/toast.shots.cjs README.md README.uk.md`; the commit waits for the user's ok (Commits below). Live, with the user's ok, on working-day mornings: the user switches «Зранку: поки вас не було» on at 09:00 (⚙ → «Підсумок» or the guide) in a build with this task (Soroka from source with DevTools on 9335, as in `2026-12-02-teams-local-data.md`, if the release is not out).
  - **Soroka just started, messages came overnight** (the usual morning): Soroka quit the evening before, started after 09:00; before it starts the user notes which chats Teams on the phone shows unread.
    Expected: no `morning:` line in `soroka.log` within 3 minutes of `connected`; then, with Teams' window not in focus and the user at the computer, one card «Поки вас не було · непрочитаних чатів: N» with a line per chat, N as Teams shows — or first `morning: 0 chats on a new page, again in 5 min` and the card after it; `morning: N chats` and no AI call; the day's spent tokens (`status:get` `spent`) unchanged; Teams' unread chats unchanged; a click opens the tab on «★ Що я пропустив» with the details and logs `morning: opened`.
  - **Soroka running, the computer left at 09:00**: the card comes only once the user is back (mouse or keys), not before.
  Afterwards the user's settings stay as they chose; the from-source Soroka closed (`Browser.close` over CDP) and the installed one started.

### Task 2: A read-only look at `properties.files` (before any nest code)

**Files:** none (a script in the session scratchpad only).

- [ ] **Step 1:** Any time before Task 3 (it changes no file), with the user's ok and never during a call: the installed Soroka closed from the tray, Soroka from source started with DevTools on 9335 (as in `2026-12-02-teams-local-data.md`; `sign-in cookies kept:` > 0 in the log). Ask the user which chat had a file sent alone this week (or, with their ok, they send one to their self-chat).
- [ ] **Step 2:** Over CDP, in the Teams page, evaluate a read-only script: each `Teams:replychain-manager:*` database opened without a version (abort on `onupgradeneeded`), `replychains-2` read in a `readonly` transaction, the database closed; nothing written. It prints only shapes, never names, addresses or texts:
  - for messages whose `properties?.files` is set: `typeof properties.files`; the keys of its first entry (after `JSON.parse` when a string) and of its `fileInfo` when there; whether `objectUrl`, `shareUrl` and `fileInfo.shareUrl` start with `https://`; `messageType`; for a message whose only content is the file: `content === ''`, else its length and whether it is empty with the tags and `&nbsp;` out;
  - whether reply chains exist for `48:notes` (the self-chat) in the last 7 days: their message count;
  - up to 4 `<a …>` tags as shapes: the attributes' names and order, the `href`'s quote (`"` or `'`), its scheme, whether its host ends in `safelinks.protection.outlook.com`, and the words' length.
  Expected: `string`; keys among `fileName`, `title`, `objectUrl`, `fileInfo` (`shareUrl` in it); https addresses; a file sent alone has `content === ''`; messages for `48:notes`; `href="https://…"`, no SafeLinks.
- [ ] **Step 3:** Write what was seen (field names, the date, Teams' build) into the comment of `attached()` in Task 3, and follow what differs:
  - other field names → `attached()` uses them; a sharing link under another key → it comes first, before `objectUrl` (the file itself may download instead of opening in the viewer);
  - a file alone with `content !== ''` → Teams keeps it today already (its text is `''`): the `messages` filter stays as it is, `rich` only adds `links`/`files`, and the storePage test expects the file alone with and without `rich`;
  - no chains for `48:notes` → the self-chat's notes are not in the nest: tell the user before going on (the spec's «заметки себе» does not hold), and drop «your own notes included» from the README lines;
  - SafeLinks-wrapped `href`s → tell the user; the nest keys and opens them as they are;
  - no message with the field → Task 3 drops `attached()` and its test lines, files come from links only; tell the user before going on.
  Leave the from-source Soroka running for Task 5 if the user agrees, else close it and start the installed one.

### Task 3: The nest's data — `storePage`, `store`, `digest.nest`, IPC, the tray

**Files:**
- Modify: `src/storePage.ts` (header; `StoreMessage`; `StoreArg` messages gains `rich`; `anchors`, `attached`; the `messages` op)
- Modify: `src/store.ts` (`allSince`)
- Modify: `src/teams.ts` (`WEB_LINK` after `DESKTOP_LINK`)
- Modify: `src/digest.ts` (`nest`; imports)
- Modify: `src/shared/drafts.ts` (`NestItem`), `src/shared/ipc.ts`, `src/preload.ts`
- Modify: `src/summary.ts` (`nest`; `chatsBack` and `NestItem` imports)
- Modify: `src/jira.ts` (`openLink`, `open:link`; `openJira` through it; header)
- Modify: `src/main.ts` (`refreshTray`: the nest item; `handle('summary:nest')`)
- Modify: `src/i18n.ts` (`tray.nest`), `README.md`, `README.uk.md`
- Test: `test/storePage.test.ts` (made by the calls wave), `test/allSince.test.ts` (new), `test/links.test.ts`, `test/digest.test.ts`

**Interfaces:**
- Produces (in `src/storePage.ts`): `StoreMessage` gains `links?: { url: string; text: string }[]; files?: { name: string; url: string }[]` — set only with `rich`; the `messages` variant of `StoreArg` gains `rich?: boolean` (the nest's read: links, files, a file sent alone kept; without it `anchors`/`attached` never run and every message is as before).
- Produces (in `src/store.ts`): `allSince(since: number): Promise<{ parts: { title: string; msgs: StoreMessage[] }[]; skipped: number } | null>` — `null`: `conversations()` failed (through `call`: the store off, as for every reader), or every chat's read failed (the store stays as it was).
- Produces (in `src/teams.ts`): `export const WEB_LINK: RegExp` — `/^https?:\/\/\S+$/i`: what an address from a message may open as — a web page, nothing else.
- Produces (in `src/shared/drafts.ts`): `export type NestItem = { kind: 'task' | 'file' | 'link'; label: string; url: string; n: number; chat: string; at: number; author: string; mine: boolean }` — label: the issue key, the file's name, the link's words or address; url `''` for a key seen only in text; n: messages that had it; chat, at, author, mine: of the newest of them.
- Produces (in `src/digest.ts`): `export function nest(parts: { title: string; msgs: StoreMessage[] }[]): NestItem[]` — newest first, kinds mixed.
- Produces (in `src/summary.ts`): `export async function nest(): Promise<NestItem[] | null>`.
- Produces (IPC, `src/shared/ipc.ts` + `CHANNELS` in `src/preload.ts`): `'summary:nest': () => NestItem[] | null`; `'open:link': (url: string) => unknown`.
- Consumes: `toChats`, `conversations`, `call` (store.ts), `teams.storeRun`, `TEAMS_PAGE` (teams.ts), `JIRA`, `LINK`, `FILE` (digest.ts), `range('d7')`, `chatsBack` (main.ts), `webWindow` (jira.ts).

- [ ] **Step 1: Write the failing tests**

`test/storePage.test.ts` (the calls wave made it with a fake IndexedDB): its fake gains a database `Teams:replychain-manager:s` whose `replychains-2` index `latestDeliveryTimeByConversationId` answers `[chain]` — added to that fake, not a second one; `read(rich?)` gives the `msgs` of `storePage({ op: 'messages', suffix: 's', id: 'c', since: 0, max: 10, rich })`. The chain: a message with links of every form, a file sent alone by the user, a reply quoting an older message with a link:

```ts
const chain = { messageMap: {
  a: { id: '1796461200000', originalArrivalTime: 1796461200000, messageType: 'RichText/Html', imDisplayName: 'Олена Приклад', creator: '8:orgid:a',
    content: '<p>Звіт <a href="https://example.com/r?x=1&amp;y=2"><b>тут</b></a>, <a href=\'https://example.com/q\'>план <i>на</i> тиждень</a>, пошта <a href="mailto:a@example.com">a</a> '
      + '<a href="javascript:alert(1)">x</a> <a href="/rel">r</a> <a href="">e</a> <a href="https://example.com/pic"><img src="https://example.com/p.png"></a></p>' },
  b: { id: '1796461260000', originalArrivalTime: 1796461260000, messageType: 'RichText/Html', imDisplayName: 'Марко', creator: '8:orgid:me', isSentByCurrentUser: true,
    content: '', properties: { files: JSON.stringify([
      { fileName: 'Plan.docx', objectUrl: 'https://example.sharepoint.com/Plan.docx', fileInfo: { shareUrl: 'https://example.sharepoint.com/:w:/g/Plan' } },
      { title: 'Notes.txt', objectUrl: 'https://example.sharepoint.com/Notes.txt' }, { fileName: 'x', objectUrl: 'file://c/x' }]) } },
  c: { id: '1796461320000', originalArrivalTime: 1796461320000, messageType: 'RichText/Html', imDisplayName: 'Іван Петренко', creator: '8:orgid:c',
    content: '<blockquote itemtype="http://schema.skype.com/Reply"><a href="https://old.example.com">old</a></blockquote><p>ok</p>' },
} };
```

- `storePage: rich, a link keeps its address and words — tags inside left out, &amp; decoded, either quotes, a picture link without words; mail, script, relative and empty addresses dropped` — `(await read(true))[0].links` equals `[{ url: 'https://example.com/r?x=1&y=2', text: 'тут' }, { url: 'https://example.com/q', text: 'план на тиждень' }, { url: 'https://example.com/pic', text: '' }]`.
- `storePage: rich, a file its name and address — the sharing link before the file itself, https only; a file alone kept` — `[b.text, b.mine, b.links, b.files]` of `(await read(true))[1]` equals `['', true, [], [{ name: 'Plan.docx', url: 'https://example.sharepoint.com/:w:/g/Plan' }, { name: 'Notes.txt', url: 'https://example.sharepoint.com/Notes.txt' }]]`.
- `storePage: without rich the messages are as before — no links or files, a file alone dropped; a quoted reply's link is not the message's own` — `(await read()).map(m => m.text)` equals `['Звіт тут, план на тиждень, пошта a x r e', 'ok']`, none of them has a `links` or `files` key; `(await read(true)).at(-1)!.links` equals `[]`.

`test/allSince.test.ts` (new), mocking `../src/base` (`log`, `errorText: String`) and `../src/teams` (`storeRun`) as `test/disputes.test.ts` does: `storeRun` records its arguments; `op: 'conversations'` answers `{ suffix: 's', me: 'me', places: {}, chats: [A (lastAt an hour ago), B (two hours ago), OLD (ten days ago)] }` as `StoreChat`s (or throws when the test says so); `op: 'messages'` answers `{ msgs: [one at since − 1, one at since + 1], oldest: null }` (or throws for an id the test names). `since` = midnight 7 days back; `beforeEach` calls `reset()`.
- `allSince: the chats with a message since then, each read rich, only their messages since then` — `parts.map(p => [p.title, p.msgs.length])` equals `[['A', 1], ['B', 1]]`, `skipped` 0; the `messages` calls equal `[{ op: 'messages', suffix: 's', id: <A>, since, max: 2000, rich: true }, { …same for B }]`.
- `allSince: a chat that fails is skipped and counted; the store stays on for every other reader` — B's read throws: `{ parts: [A's], skipped: 1 }`, `state()` is `'ok'`.
- `allSince: every chat failing, or Teams' local data off: null` — A's and B's reads throw: `null`, `state()` `'ok'`; `conversations` throws: `null`, `state()` `'off'`.

`test/links.test.ts` — the import gains `WEB_LINK`, and:
- `a link from a message opens only as a web page` — true for `'https://example.com/a?b=1&c=2'`, `'HTTP://x.example/'`, `'http://x'`; false for `'javascript:alert(1)'`, `'file:///C:/x'`, `'ms-word:ofe|u|https://x/a.docx'`, `'mailto:a@b.c'`, `'//example.com'`, `' https://x'`, `'https://x y'`, `'https://x\nfile:///c'`, `''`.

`test/digest.test.ts` — the import line becomes `import { chatHeads, morningDue, morningAgain, nest } from '../src/digest';`, plus `import type { StoreMessage } from '../src/storePage';` and:

```ts
const at = (d: number, h: number) => Date.UTC(2026, 11, d, h);
const msg = (when: number, o: Partial<StoreMessage> = {}): StoreMessage => ({ id: String(when), at: when, author: 'Олена Приклад', from: '8:orgid:a', mine: false,
  text: '', images: [], links: [], files: [], ...o });
const link = (url: string, text = url) => ({ url, text });

test('nest: a labelled link keeps its address; an issue link is a task, not a link; Teams\' own links are left out', () => {
  const items = nest([{ title: 'Олена Приклад', msgs: [
    msg(at(4, 9), { text: 'звіт тут', links: [link('https://example.com/report', 'тут')] }),
    msg(at(4, 10), { text: 'дивись https://jira.example.com/browse/DEMO-12', links: [link('https://jira.example.com/browse/DEMO-12')] }),
    msg(at(4, 11), { text: 'Приєднатися', links: [link('https://teams.microsoft.com/l/meetup-join/19%3ameeting', 'Приєднатися')] }),
  ] }]);
  expect(items.map(i => [i.kind, i.label, i.url])).toEqual([['task', 'DEMO-12', 'https://jira.example.com/browse/DEMO-12'], ['link', 'тут', 'https://example.com/report']]);
});
test('nest: the same address in three messages of two chats is one item ×3, told by the newest', () => {
  const url = 'https://example.com/dash';
  const items = nest([
    { title: 'Команда', msgs: [msg(at(1, 9), { links: [link(url)] }), msg(at(3, 9), { links: [link(url)], author: 'Іван Петренко' })] },
    { title: 'Олена Приклад', msgs: [msg(at(2, 9), { text: `${url}.` })] }, // a bare address in the text: its full stop left out
  ]);
  expect(items).toEqual([{ kind: 'link', label: url, url, n: 3, chat: 'Команда', at: at(3, 9), author: 'Іван Петренко', mine: false }]);
});
test('nest: attachments, links named as files and addresses ending in a file are files, never by their host; the user\'s own marked; newest first', () => {
  const items = nest([{ title: 'Марко (вы)', msgs: [
    msg(at(4, 6), { links: [link('https://foo.log.example.com/x')] }),
    msg(at(4, 7), { links: [link('https://example.sharepoint.com/sites/demo/Shared%20Documents/Q4%20plan.xlsx?d=1')] }),
    msg(at(4, 8), { links: [link('https://example.sharepoint.com/:x:/r/Budget', 'Budget.xlsx')] }),
    msg(at(4, 9), { mine: true, author: 'Марко', files: [{ name: 'Plan.docx', url: 'https://example.sharepoint.com/Plan.docx' }] }),
  ] }]);
  expect(items.map(i => [i.kind, i.label, i.mine])).toEqual([['file', 'Plan.docx', true], ['file', 'Budget.xlsx', false], ['file', 'Q4 plan.xlsx', false],
    ['link', 'https://foo.log.example.com/x', false]]);
});
test('nest: issue keys in the text; at most 40 issues, the newest', () => {
  const many = nest([{ title: 'T', msgs: Array.from({ length: 45 }, (_, i) => msg(at(4, 9) + i, { text: `DEMO-${i + 1} готово` })) }]);
  expect(many).toHaveLength(40);
  expect(many[0]).toMatchObject({ kind: 'task', label: 'DEMO-45', url: '', n: 1 });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/storePage.test.ts test/allSince.test.ts test/links.test.ts test/digest.test.ts`
Expected: FAIL — the messages have no `links`/`files` and the file alone is dropped with `rich`; `allSince` is not exported by `src/store.ts`; `WEB_LINK` not by `src/teams.ts`; `nest` not by `src/digest.ts`. The tests already there still PASS.

- [ ] **Step 3: Implement**

- `src/storePage.ts`:
  - header: «Only text and picture addresses leave the page» → «Only text and the addresses of pictures, links and files (the latter two when asked: `rich`) leave the page».
  - `StoreMessage` and `StoreArg` as in Interfaces, with a comment: `links`: the message's own `<a href>` (http(s)) with their words; `files`: its attachments, name and https address; `rich`: the nest only — every other reader keeps today's messages, and nothing new runs for them.
  - after `pictures`, inside the function: `anchors(html)` — every `/<a\b[^>]*\bhref=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi` as `{ url: decode(href), text: text(inner) }`, kept when `/^https?:\/\//i`; `attached(m)` — in `try`, `raw = m.properties?.files`, `list = typeof raw === 'string' ? JSON.parse(raw) : raw`, each `{ name: flat(String(f?.fileName || f?.title || '')), url: String(f?.fileInfo?.shareUrl || f?.shareUrl || f?.objectUrl || '') }` (the sharing link opens in Office's viewer; the file's own address may download it) kept when it has a name and `/^https:\/\//i`; `catch` → `[]`; its comment says what Task 2 saw (field names, date).
  - the `messages` op's filter: `(m.content ?? '') !== ''` becomes `((m.content ?? '') !== '' || (!!arg.rich && attached(m).length > 0))`; each message gains `...(arg.rich ? { links: anchors(rest), files: attached(m) } : {})` (`rest`: the HTML without the quoted reply, as `text` and `images` use).
- `src/store.ts`, after `history`: `allSince(since)` — `const conv = await call(conversations); if (!conv) return null;`, then for every chat of `toChats(conv, Date.now())` with `(c.lastAt ?? 0) >= since` (chats, meetings and the self-chat: what `conversations` keeps), in order, its own `try { … } catch { skipped++; }` around one `teams.storeRun({ op: 'messages', suffix: conv.suffix, id: c.id, since, max: 2000, rich: true })`, pushed as `{ title: c.title, msgs: msgs.filter(m => m.at >= since) }`; `return skipped && !parts.length ? null : { parts, skipped }`. Comment: the nest's read; `null` = no local data, the nest never reads the screen; a chat's failure (a huge chain, a timeout) is that chat's — not `call`, which would turn the store off for every reader; `// ponytail: one read per chat (~60 a week, 2–4 s); one op over all of them in the page if it gets slow`.
- `src/teams.ts`, after `DESKTOP_LINK`: `WEB_LINK` as in Interfaces, with its comment (an address from someone's message, opened by the nest: a web page in the app's window or the browser, nothing else — no scheme Windows hands to a program, no file, no whitespace).
- `src/digest.ts`: imports `type { StoreMessage } from './storePage'`, `type { NestItem } from './shared/drafts'`, `{ TEAMS_PAGE } from './teams'`. `nest(parts)`, with a comment (the nest: issue keys, files and links in these messages, newest first; the same one in several messages is one item with `n`, told by its newest; Teams' own links left out; at most 40 issues, 100 files, 100 links; text only):
  - a `Map` keyed `<kind>|<key>` (key: the issue key, else the address); for each part and each message a `Set` of keys put already, so a thing counts once per message;
  - `put(kind, key, label, url)`: the first time in the message, `n` + 1; when the message is newer than the item's (`m.at > old.at`) or there is none, the item takes this message's `label`, `chat` (the part's title), `at`, `author`, `mine`, and `url: url || old?.url || ''`;
  - per message, in this order: each of `m.files ?? []` → `put('file', f.url, f.name, f.url)`; each of `m.links ?? []` and each bare address of `m.text.match(LINK)` (`{ url: u.replace(/[.,;:!?]+$/, ''), text: '' }`), skipping `TEAMS_PAGE.test(url)`: a `/\/browse\/([A-Z][A-Z0-9]{1,9}-\d{1,6})(?![\w-])/` match → `put('task', key, key, url)`; else `words` = the link's words when not empty and not the address, `seg` = the address's last path segment (`new URL(url).pathname.split('/').pop()`, `decodeURIComponent`d, both in `try`, `''` on failure); `name` = `words` when `words.match(FILE)`, else, with no words, `seg` when `seg.match(FILE)`; with `name` → `put('file', url, name, url)`, else `put('link', url, words || url, url)` — the host never makes a file;
  - each key of `m.text.match(JIRA)` → `put('task', key, key, '')`;
  - the items sorted by `at` descending, then kept while their kind's count is under its cap (task 40, file 100, link 100).
- `src/shared/drafts.ts`: `NestItem` as in Interfaces, with its comment. `src/shared/ipc.ts`: import `NestItem`; after `'summary:agent'`: `'summary:nest': () => NestItem[] | null; // the nest (summary.ts nest): null without Teams' local data` and, after `'open:jira'`: `'open:link': (url: string) => unknown; // a web page only (WEB_LINK), where Teams' links open`. `src/preload.ts`: both names in `CHANNELS`.
- `src/summary.ts`: `chatsBack` joins the `./main` import, `type NestItem` from `./shared/drafts`; after `askFrom`:

```ts
// «★ Сорочине гніздо»: the issue keys, files and links of the last 7 days in every chat and meeting, the user's own and the
// self-chat too, from Teams' local data only: null without it — the screen is never read for it (every chat would become read).
// Not kept, never to the AI; the log has counts only.
export async function nest(): Promise<NestItem[] | null> {
  await chatsBack(); // during a call the chats page waits unloaded
  const got = await store.allSince(range('d7').since!);
  if (!got) return null;
  const items = digest.nest(got.parts);
  log(`nest: ${got.parts.length} chats, ${items.length} items, ${got.skipped} not read`);
  return items;
}
```

- `src/jira.ts`: the header line «Issue keys found in messages open in Jira; nothing else is opened from here.» → «Issue keys open in Jira, and the nest's links and files where Teams' links open; nothing else is opened from here.»; `WEB_LINK` from `./teams`; a module-local `openLink(url)` — returns unless `WEB_LINK.test(url)`, then `settings.links === 'browser' ? void shell.openExternal(url) : webWindow(url)`; `openJira` ends with `openLink(url)`; `handle('open:link', (_e, url: string) => openLink(String(url)));`.
- `src/main.ts`: `nest` joins the `./summary` import; in `refreshTray` after the `tray.summary` item `{ label: t('tray.nest'), enabled: status === 'ready', click: () => showSummary('#') },`; after `handle('summary:last', …)` `handle('summary:nest', () => nest());`.
- `src/i18n.ts`, after `tray.summary`: `'tray.nest': ['Сорочине гніздо…', 'Magpie’s nest…', 'Сорочье гнездо…'],`.
- `README.md`, under **Summaries** after the «While you were away» bullet: `- «★ Magpie's nest» lists the issue keys, files and links of the last 7 days from every chat and meeting, your own notes included, newest first. It reads Teams' local data only: no chat becomes read, nothing goes to AI. In the summary tab and the tray menu.`; `README.uk.md` in the same place: `- «★ Сорочине гніздо» показує задачі, файли й посилання за останні 7 днів з усіх чатів і зустрічей, разом із вашими нотатками собі, нові згори. Читає лише локальні дані Teams: жоден чат не стає прочитаним, нічого не йде в ШІ. У вкладці «Підсумок» і в меню значка.`

- [ ] **Step 4: Run the tests and the main-process types**

Run: `npx vitest run && npx tsc --noEmit -p .`
Expected: all tests PASS (the eleven new among them); tsc prints nothing.

### Task 4: The nest in the summary tab

**Files:**
- Create: `web/summary/Nest.vue`
- Modify: `web/summary/App.vue`, `web/summary/summary.css`, `src/i18n.ts`
- Modify: `test/ui/fixture.json` (`nest`), `test/ui/shots.cjs` (summary states `nest`, `nestNone`)
- Test: `test/ui/summary.cjs` (`picker` gains the nest; new `nest`, `nestPass`, `nestOpen`, `nestCopy`, `nestNone`, `nestTray`)

**Interfaces:**
- Consumes: `summary:nest`, `open:link` (Task 3); `jira:issue`, `open:jira`; `NestItem`, `JiraIssue` from `src/shared/drafts.ts`; `t`, `locale` from `web/shared/i18n.ts`; `invoke`, `errorText` from `web/shared/bridge.ts`.
- Produces: `Nest.vue`, prop `jiraUrl: string`, no events. 300 ms after it mounts it calls `summary:nest` once (unmounted before: never; an answer after unmounting: dropped). Elements the checks use: `#status` (class `error` for the no-data line) beside a `.spin` while loading; `#nest` holding a `<section>` per group with an `<h3>` (its name), and a `<button type="button" class="item">` per item with `<span class="what">` (the label) and `<span class="where">` (chat · date · author); `#copy` with `t('summary.copy')`.

- [ ] **Step 1: Write the failing page checks**

Re-read `load` in `test/ui/lib.cjs` first (the quiet-and-looks wave gave it a `query`); the checks below pass no query.

`test/ui/fixture.json` gains:

```json
"nest": [
  { "kind": "task", "label": "DEMO-12", "url": "", "n": 3, "chat": "Команда продажу", "at": 1796464800000, "author": "Олена Приклад", "mine": false },
  { "kind": "file", "label": "Звіт за листопад.xlsx", "url": "https://example.sharepoint.com/sites/demo/Report.xlsx", "n": 2, "chat": "Марко (ви)", "at": 1796461200000, "author": "Марко", "mine": true },
  { "kind": "link", "label": "Дашборд продажів", "url": "https://example.com/dash", "n": 1, "chat": "Олена Приклад", "at": 1796457600000, "author": "Олена Приклад", "mine": false },
  { "kind": "link", "label": "https://example.com/spec", "url": "https://example.com/spec", "n": 1, "chat": "Планування релізу", "at": 1796454000000, "author": "Іван Петренко", "mine": false }
]
```

`test/ui/summary.cjs`: in `picker` `want` gets `T('summary.nest')` after `T('summary.several')` and the check's name reads «today, the unread, several, the nest, then the chats; the newest picked». New checks:

```js
  async nest() {
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(700);
    const heads = await js(`[...document.querySelectorAll('#nest h3')].map(h => h.textContent)`);
    const ai = [await seen(T('summary.go')), await seen(T('summary.plain')), await seen(T('summary.handoff')), await seen(T('summary.agent')), await js(`!!document.querySelector('${ask}')`)];
    const issue = await has(`DEMO-12 · ${fixture.jiraIssue.status} · ${fixture.jiraIssue.summary} ×3`);
    const you = (await js(`[...document.querySelectorAll('#nest .where')].map(e => e.textContent)`)).some(s => s.endsWith(` · ${T('nest.you')}`));
    check('nest: picked, it builds itself — issues, files, links; the user\'s own as «ви»; no AI, no period, no run',
      JSON.stringify(heads) === JSON.stringify([T('nest.tasks'), T('nest.files'), T('nest.links')]) && ai.every(x => !x) && issue && you
      && (await js(`document.querySelectorAll('select')[1].disabled`)) && (await called('summary:nest')).length === 1 && !(await called('summary:run')).length,
      JSON.stringify({ heads, ai, issue, you }));
  },
  async nestPass() { // the arrow keys in the closed picker change the chat at once: passing over the nest reads nothing
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(50);
    await pick(fixture.chats[0].id);
    await sleep(700);
    check('nestPass: passing over the nest reads nothing', !(await called('summary:nest')).length);
  },
  async nestOpen() {
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(700);
    for (const text of ['Дашборд продажів', 'Звіт за листопад.xlsx ×2', `DEMO-12 · ${fixture.jiraIssue.status} · ${fixture.jiraIssue.summary} ×3`]) await click(text);
    const got = [await called('open:link'), await called('open:jira')];
    check('nestOpen: a link and a file open by their address, an issue in Jira',
      JSON.stringify(got) === JSON.stringify([[['https://example.com/dash'], ['https://example.sharepoint.com/sites/demo/Report.xlsx']], [['DEMO-12']]]), JSON.stringify(got));
  },
  async nestCopy() {
    await load(undefined, { answers: { 'summary:nest': fixture.nest } });
    await pick('#');
    await sleep(700);
    await js(`Object.defineProperty(navigator.clipboard, 'writeText', { value: async s => { window.__copied = s; } }); 0`);
    await click(T('summary.copy'));
    await sleep(100);
    const text = await js('window.__copied ?? ""');
    check('nestCopy: «Copy» gives the groups, each line with its address', text.startsWith(T('nest.tasks')) && text.includes(T('nest.links')) && text.includes('https://example.com/dash'),
      JSON.stringify(text));
  },
  async nestNone() {
    await load(undefined, { answers: { 'summary:nest': null } });
    await pick('#');
    await sleep(700);
    check('nestNone: without Teams\' local data it says so and lists nothing', await has(T('nest.noData'))
      && !(await js(`document.querySelectorAll('#nest button').length`)) && !(await seen(T('summary.copy'))));
  },
  async nestTray() {
    await load(undefined, { preset: { chatId: '#' }, answers: { 'summary:nest': fixture.nest } });
    await sleep(700);
    check('nestTray: from the tray the tab opens on the nest, built', (await chat()) === '#' && (await called('summary:nest')).length === 1);
  },
```

`test/ui/shots.cjs`, `PAGES.summary.states` gains `nest: { over: { answers: { 'summary:nest': fixture.nest }, preset: { chatId: '#' } } }, nestNone: { over: { answers: { 'summary:nest': null }, preset: { chatId: '#' } } },`.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run test:ui`
Expected: summary's `picker`, `nest`, `nestOpen`, `nestCopy`, `nestNone`, `nestTray` FAIL (no nest option; `nestPass` passes vacuously until then); every other check PASS.

- [ ] **Step 3: Implement**

- `Nest.vue` (comment: the nest in the summary tab — the issue keys, files and links of the last 7 days from every chat and meeting, newest first; a click opens the thing as Teams' links open, an issue in Jira; text only, never HTML):
  - start: in `onMounted` a 300 ms `setTimeout` calls `summary:nest`, cleared in `onBeforeUnmount`, which also sets a `gone` flag; an answer or a failure coming after it is dropped (the arrow keys in the closed picker pick each item they pass).
  - state: `items: NestItem[] | null`, `loading` (true until the answer), status text `t('nest.reading')`, then `t('nest.hint')` (items), `t('nest.empty')` (none), `t('nest.noData')` with `error` (null), `errorText(e)` with `error` (a failed call); `issues: Record<string, JiraIssue | undefined>`.
  - groups: `[['task', 'nest.tasks'], ['file', 'nest.files'], ['link', 'nest.links']]` in this order, each with its items in the order given, a group without items not drawn.
  - with `jiraUrl`, each task's `jira:issue` once (the cards' cache answers repeats); the label of a task is `KEY · status · summary` when Jira gave a summary, else the key; any label gets ` ×n` when `n > 1`.
  - under each: `` `${i.chat} · ${date(i.at)} · ${i.mine ? t('nest.you') : i.author}` `` with `date` as `toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })`.
  - a click: a task → `open:jira` with the key when `jiraUrl`, else `open:link` with its url; a file or link → `open:link` with its url; a button with nothing to open is `disabled`; `title` = the url when there is one.
  - «Копіювати» (`#copy`, shown when a group is): the text is the groups joined by an empty line, each its name then a line per item `` `• ${label}${i.url && i.url !== i.label ? ` ${i.url}` : ''} — ${under}` ``; written with `navigator.clipboard.writeText`, the label turning to `t('summary.copied')` for 1.5 s as in `App.vue`.
- `App.vue`: `import Nest from './Nest.vue'`; `const NEST = { id: '#', title: t('summary.nest') }; // the links, files and issues of the week (Nest.vue)`; `chats.value = [DIGEST, MISSED, SEVERAL, NEST, ...l]`; the period select's `:disabled` gains `|| chat === '#'`; in the template, after the first `.row`, `<Nest v-if="chat === '#'" :jira-url="jiraUrl" />` and `<template v-else>` around everything else under `<main>` (`#pick` through the copy row, the magpie of the quiet-and-looks wave included), so for `'#'` no run button, question, status, output or Jira chips exist.
- `summary.css`, at the end:

```css
/* the nest: a group's name, then a line per thing — what it is (a click opens it) and, under it, the chat, the time, who */
#nest { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
#nest:empty { display: none; }
#nest h3 { margin: 8px 0 2px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; }
#nest .item { display: flex; flex-direction: column; align-items: flex-start; text-align: left; border-color: transparent; background: none; padding: 4px 8px; cursor: pointer; }
#nest .item:hover:not(:disabled) { background: var(--chip); }
#nest .what { overflow-wrap: anywhere; }
#nest .where { font-size: 12px; color: var(--muted); }
```

- `src/i18n.ts`, after `summary.several`, exactly:

```ts
'summary.nest': ['★ Сорочине гніздо (посилання, файли, задачі)', '★ Magpie’s nest (links, files, issues)', '★ Сорочье гнездо (ссылки, файлы, задачи)'],
'nest.reading': ['Збираю гніздо з локальних даних Teams…', 'Gathering the nest from Teams’ local data…', 'Собираю гнездо из локальных данных Teams…'],
'nest.hint': ['За 7 днів з усіх чатів і зустрічей, нові згори. Жоден чат не став прочитаним, нічого не пішло в ШІ.', 'The last 7 days of every chat and meeting, newest first. No chat became read, nothing went to AI.', 'За 7 дней из всех чатов и встреч, новые сверху. Ни один чат не стал прочитанным, ничего не ушло в ИИ.'],
'nest.empty': ['За 7 днів у чатах не було ні посилань, ні файлів, ні задач.', 'No links, files or issues in the chats in the last 7 days.', 'За 7 дней в чатах не было ни ссылок, ни файлов, ни задач.'],
'nest.noData': ['Локальні дані Teams зараз не читаються. Гніздо не читає екран: інакше всі чати стали б прочитаними. Спробуйте після «Перезавантажити Teams».', 'Teams’ local data cannot be read now. The nest does not read the screen: every chat would become read. Try again after «Reload Teams».', 'Локальные данные Teams сейчас не читаются. Гнездо не читает экран: иначе все чаты стали бы прочитанными. Попробуйте после «Перезагрузить Teams».'],
'nest.tasks': ['Задачі', 'Issues', 'Задачи'],
'nest.files': ['Файли', 'Files', 'Файлы'],
'nest.links': ['Посилання', 'Links', 'Ссылки'],
'nest.you': ['ви', 'you', 'вы'],
```

- [ ] **Step 4: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: tsc silent; vitest all pass; vue-check 0 errors; `all passed` for summary and `every page passed`; in-page functions as many as before Task 3, 0 problems.

- [ ] **Step 5: A picture for the user** — `npx electron test/ui/shots.cjs summary dist/ui/summary/index.html <scratchpad>/nest` (after `npm run build`, no `ELECTRON_RUN_AS_NODE`). Expected: `shots: <2 × the entries of PAGES.summary.states>` (count them; 18 with the quiet-and-looks wave's `calm`). Show the user `light-360-nest.png`, `dark-360-nest.png` and `light-360-nestNone.png`, and say in words where the tray item sits (after «Підсумок чату…»); nothing is committed before their ok.

- [ ] **Step 6: Stage** — `git add src/storePage.ts src/store.ts src/teams.ts src/digest.ts src/shared/drafts.ts src/shared/ipc.ts src/preload.ts src/summary.ts src/jira.ts src/main.ts src/i18n.ts README.md README.uk.md web/summary/Nest.vue web/summary/App.vue web/summary/summary.css test/storePage.test.ts test/allSince.test.ts test/links.test.ts test/digest.test.ts test/ui/summary.cjs test/ui/fixture.json test/ui/shots.cjs`; the commit waits for the user's ok.

### Task 5: Live — the nest on the user's week

**Files:** none.

- [ ] **Step 1:** With the user's ok, a working day with Jira reachable, never during a call, the from-source Soroka of Task 2 rebuilt (`npm run build`, restarted as there). The user notes which chats Teams shows unread, then picks «★ Сорочине гніздо» in ▤ → «Підсумок».
Expected: the list within a few seconds; `soroka.log` has `nest: <chats> chats, <items> items, 0 not read` and nothing else of it; Teams' unread chats unchanged. A labelled link shows its address on hover and opens; the file of Task 2 shows by name and opens signed in, in Office's viewer (a window of the app, or the browser with «Посилання: у браузері»); an issue shows its status and title; a meeting invitation is not there.
- [ ] **Step 2:** The same from the tray's «Сорочине гніздо…»: the window comes up on the tab with the nest built.
- [ ] **Step 3:** The from-source Soroka closed (`Browser.close` over CDP), the installed one started; nothing in the user's settings changed.

### Commits (after the user's ok)

1. `Magpie's nest and the morning card: the design and the plan` — the spec and this plan.
2. `Morning card: while you were away, the unread chats by rules at the digest's time, no AI and no tokens` — Task 1.
3. `Magpie's nest: the week's issues, files and links from Teams' local data, in the summary tab and the tray` — Tasks 3 and 4 together (the tray item and `summary:nest` need the page, the page needs the channel; apart, either commit leaves the tab broken). Task 2 and Task 5 change no files.
