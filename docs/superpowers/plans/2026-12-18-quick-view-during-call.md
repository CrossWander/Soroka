# Quick View During a Call Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The main window, opened during a call before its Teams loads, shows Soroka's own read-only view of the chats
within ~1.5 s. Teams loads behind it and takes over on the same chat.

**Architecture:**
- A new web page, `web/quick` (Vue), sits in a `WebContentsView` over the Teams view of the main window. Main feeds it
  from Teams' saved data through the call page (`store.chats`, a new `store.latest`).
- `teamsWindow.ts` opens it from `showTeams()` while `status === 'call'`, and sets Teams' target to the chat the view
  shows. It closes the view once `comeBack()` has opened that chat in the loaded Teams.
- The title strip holds Teams' header back while the view is up and shows the view's chip and the call's length.

**Tech Stack:** Electron 45, TypeScript, Vue 3 (vite multi-page `web/*/index.html`), vitest, the UI harness
`test/ui/lib.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-18-quick-view-during-call-design.md`. The picture is
`docs/superpowers/specs/2026-12-18-quick-view-a.png`; its HTML, the exact reference for sizes and colours, is
`docs/superpowers/specs/2026-12-18-quick-view-a.html`.

## Global Constraints

- Repeat picture А exactly: sizes, paddings and colours come from `2026-12-18-quick-view-a.html`.
- Texts (uk / en / ru) go in `src/i18n.ts`:
  - `quick.chip`: «Швидкий перегляд» / «Quick view» / «Быстрый просмотр»
  - `quick.call`: «🎧 Дзвінок триває · {time}» / «🎧 Call going on · {time}» / «🎧 Идёт звонок · {time}»
  - `quick.chats`: «Чати» / «Chats» / «Чаты»
  - `quick.loading`: «Teams завантажується… Відповісти можна буде за кілька секунд, на цьому ж чаті.» / «Teams is loading… You can reply in a few seconds, in this same chat.» / «Teams загружается… Ответить можно будет через несколько секунд, в этом же чате.»
  - `quick.image`: «🖼 Зображення — відкриється, коли завантажиться Teams» / «🖼 Image — opens once Teams has loaded» / «🖼 Изображение — откроется, когда загрузится Teams»
  - `quick.today`: «Сьогодні» / «Today» / «Сегодня»
  - `quick.yesterday`: «Вчора» / «Yesterday» / «Вчера»
- The log gets counts and ms only, never a title or a text:
  - `quick view: N chats, M messages, X ms`
  - `quick view: gone (<why>), X ms after it came`
- Read-only: no send, no reaction, no menu.
- Commits: English, by path, one per task, each only after the user's ok. No `Co-Authored-By`, no version bump. The
  untracked plans and specs of other work stay out of the commits.

## Review Focus

1. **The call ends while the view is up.** The call page closes, and the store reads in the loading chats page, which
   has no data yet. The view must keep what it shows, not go blank or throw: a `quick:messages` answer of `null` leaves
   the open chat as it was (Task 2 test).
2. **A chat with no messages in the saved data** (a new chat, or one Teams keeps none of) shows an empty message area,
   with the compose line still at the bottom (Task 2 test).
3. **A window hidden while Teams loads**, then opened again before it is ready: the view closes on hide and comes again
   on show, with no second view and no lost target (Task 3 test).
4. **A Teams header found mid-load** (`onBar`) while the view is up: the strip stays and keeps its drag area. Teams'
   header is raised only after the view goes (Task 3 test).
5. **Very long titles and previews:** cut with an ellipsis on one line, as in the picture, never wrapping the row (Task 2
   UI check).

---

### Task 1: The quick view's data

**Files:**
- Create: `src/shared/quick.ts`
- Create: `src/quickData.ts`
- Modify: `src/store.ts` (add `latest`)
- Modify: `src/askAnswers.ts` (export `emoji`)
- Test: `test/quickData.test.ts`

**Interfaces:**
- Produces, in `src/shared/quick.ts`:
  ```ts
  export type QuickChat = { id: string; title: string; preview: string; time: string; unread: boolean; mention: boolean };
  export type QuickMsg = { id: string; at: number; author: string; mine: boolean; text: string; quote?: string; replyTo?: string;
    images: number; files: string[]; reactions: { emoji: string; count: number }[] };
  export type QuickState = { chats: QuickChat[]; open: string }; // open: the chat shown first
  ```
- Produces, in `src/quickData.ts`:
  - `toQuickChats(chats: teams.Chat[]): QuickChat[]`
  - `toQuickMsgs(msgs: StoreMessage[]): QuickMsg[]`
  - `pickOpen(chats: QuickChat[], target: string): string`: the target if it is among the chats, else the first chat's
    id, else `''`
- Produces, in `src/store.ts`: `latest(id: string, n: number): Promise<StoreMessage[] | null>`. It reads with
  `{ op: 'messages', suffix, id, since: 0, max: n, rich: true }` through `call()`, so it gives `null` while the store is
  off.
- Produces, in `src/askAnswers.ts`: `export function emoji(key: string): string`. It is the existing private function,
  exported unchanged.

- [ ] **Step 1: Write the failing tests** in `test/quickData.test.ts`:
  - `toQuickMsgs: reactions grouped by their emoji, in the order first put, with counts`:
    - reactions `[like from a, like from b, heart from a, 1f602_joy from c]` →
      `[{ emoji: '👍', count: 2 }, { emoji: '❤️', count: 1 }, { emoji: '😂', count: 1 }]`;
  - `toQuickMsgs: pictures counted, files by name, a quote kept`:
    - `images: ['u1', 'u2']` → `images: 2`;
    - `files: [{ name: 'a.pdf', url }]` → `files: ['a.pdf']`;
    - none → `files: []`;
    - `quote` and `replyTo` are passed through;
  - `toQuickChats: only what the view draws`: `teams.Chat` with `lastText` etc. → exactly
    `{ id, title, preview, time, unread, mention }`;
  - `pickOpen: the target, else the newest, else none`:
    - `pickOpen(chats, 'b')` → `'b'`;
    - `pickOpen(chats, 'zz')` → `chats[0].id`;
    - `pickOpen(chats, '')` → `chats[0].id`;
    - `pickOpen([], 'b')` → `''`.

- [ ] **Step 2: Run them to see them fail**
  Run: `npx vitest run test/quickData.test.ts`
  Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement** `src/shared/quick.ts`, `src/quickData.ts` and `store.latest`, and export `emoji`.

- [ ] **Step 4: Run the tests to see them pass**
  Run: `npx vitest run test/quickData.test.ts test/askReactions.test.ts`, then `npx tsc --noEmit -p .`
  Expected: PASS; tsc exit 0.

- [ ] **Step 5: Commit, after the user's ok**
  ```bash
  git add src/shared/quick.ts src/quickData.ts src/store.ts src/askAnswers.ts test/quickData.test.ts
  git commit -m "Read the chats and a chat's latest messages for a quick view"
  ```

### Task 2: The page `web/quick`

**Files:**
- Create: `web/quick/index.html`, `web/quick/main.ts`, `web/quick/App.vue`, `web/quick/quick.css` (as `web/drafts` is built)
- Modify: `src/shared/ipc.ts`, `src/preload.ts`, `test/ui/stub-preload.cjs`, `test/ui/fixture.json`, `src/i18n.ts`
- Test: `test/ui/quick.cjs`, `test/ui/quick.shots.cjs`

**Interfaces:**
- Consumes: `QuickState`, `QuickChat`, `QuickMsg` (Task 1).
- Produces, as IPC channels in `src/shared/ipc.ts` `Invoke` and the preload's `CHANNELS`:
  - `'quick:get': () => QuickState | null`. It answers `null` while the store is off.
  - `'quick:messages': (id: string) => QuickMsg[] | null`. `null`: not read; the page keeps what it shows.
  - `'quick:pick': (id: string, title: string) => unknown`. It means "Teams, once loaded, opens this one".
- Produces, as an event in `Events` and the preload's `EVENTS`: `'quick:going': null`. On it the page fades out: class
  `going` on `<html>`, opacity to 0 over 200 ms.

- [ ] **Step 1: Add the fixture and the stub answers**
  - `fixture.json` gets `quick: { chats: [...7 chats as in the picture...], open: 'c2' }` with made-up names, and
    `quickMsgs: { c2: [...4 messages as in the picture...], c1: [...1 message...], c5: [] }`.
    The messages are: Іван's; the user's with 👍; Марія's with `images: 1`; Іван's with a quote and `👍 2`.
  - `stub-preload.cjs` answers:
    - `quick:get` with `fixture.quick`;
    - `quick:messages(id)` with `fixture.quickMsgs[id] ?? null`;
    - `quick:pick` with `undefined`.
  - Add the `quick.*` texts of Global Constraints to `src/i18n.ts`.

- [ ] **Step 2: Write the failing UI checks** in `test/ui/quick.cjs`. Use `run('dist/ui/quick/index.html', "!!document.querySelector('.row')", …)`:
  - `the list, newest first, as drawn`:
    - the 7 titles show in fixture order;
    - «Олена Приклад» is bold (`font-weight` ≥ 600) and has a `.dot`;
    - «Дейлі команди» has «@»;
    - «Проєкт · Каса» is `.sel`.
  - `the open chat`:
    - the header says «Проєкт · Каса»;
    - the 4 message texts show;
    - the user's message is right-aligned;
    - the quote «Ви: Звіт допишу після дейлі» shows;
    - a chip «👍 2» shows;
    - `T('quick.image')` and `T('quick.loading')` show.
  - `another chat clicked`:
    - click «Олена Приклад»;
    - `quick:messages` was called with `'c1'` and `quick:pick` with `['c1', 'Олена Приклад']`;
    - its message shows and the header says «Олена Приклад».
  - `a chat with no messages`: click «Марія Коваль» (`c5`). The message area is empty and `T('quick.loading')` still shows.
  - `a chat not read keeps what was shown` (Review Focus 1): click «Іван Петренко», whose answer is `null`. The header
    and messages stay «Проєкт · Каса»'s.
  - `long titles cut on one line` (Review Focus 5): a chat titled 200 × «Д» makes a row whose height equals a short row's.
  - `going`: `emit('quick:going')`, then `document.documentElement.classList.contains('going')`.

- [ ] **Step 3: Run them to see them fail**
  Run: `npm run build && npx electron test/ui/quick.cjs` (with `ELECTRON_RUN_AS_NODE` unset)
  Expected: FAIL, the page is not there.

- [ ] **Step 4: Implement the page** to match `2026-12-18-quick-view-a.html` (`#a`), without the mock's top bar: that is
  the window's strip (Task 3).
  - Theme:
    - colours come from `web/shared/panel.css` (`--bg`, `--card`, `--fg`, `--muted`, `--line`, `--accent`, `--chip`)
      and its `--sel`;
    - the user's bubble is `var(--chip)`;
    - the compose line is `#252524` in the dark and `#fafaf8` in the light. *(Ruling: the light value is mine; the
      picture is dark only.)*
  - Avatar:
    - initials are the first letters of the first two words that start with a letter, upper case;
    - the colour comes from the palette `['#9fc5e8', '#b6d7a8', '#f9cb9c', '#d5a6bd', '#a2c4c9', '#b4a7d6', '#ffe599', '#ea9999']`,
      by a string hash of the chat id (the list) or the author's name (messages).
  - Message time is `HH:mm` (24 h). A day divider stands before the first message of each day: `quick.today`,
    `quick.yesterday`, or `d MMMM` in the UI's locale.
  - The message list sticks to the bottom (`justify-content: flex-end`) and scrolls.
  - A file shows as a line «📎 name» under the text.

- [ ] **Step 5: Run the checks and the picture**
  Run: `npm run build && npx electron test/ui/quick.cjs`. Then `npx electron test/ui/quick.shots.cjs`, which writes
  `quick.png` (1100×646, dark) to the scratchpad.
  Expected: all checks pass. The picture matches `2026-12-18-quick-view-a.png` below its 34 px bar. Show it to the user.

- [ ] **Step 6: Commit, after the user's ok on the picture**
  ```bash
  git add web/quick src/shared/ipc.ts src/preload.ts src/i18n.ts test/ui/quick.cjs test/ui/quick.shots.cjs test/ui/stub-preload.cjs test/ui/fixture.json
  git commit -m "Add the quick view's page: the chats and a chat, read-only, as Teams draws them"
  ```

### Task 3: The view in the main window, and the strip

**Files:**
- Create: `src/quickView.ts`
- Modify:
  - `src/teamsWindow.ts`: `showTeams`, `openInTeams`, `openActivity`, `openPostInTeams`, `comeBack`, the `'hide'` handler
  - `src/linkHandler.ts`: `takeLink`
  - `src/pageLoad.ts`: `backFromCall`
  - `src/panel.ts`: `layout`
  - `src/titleBar.ts`: `raise`, `stripState`, `strip:covered`
  - `src/calls.ts`: export `callStart`
  - `src/shared/windows.ts`: `StripState.quick`
  - `web/strip/App.vue`
- Test: `test/teamsWindow.test.ts`, `test/titleBar.test.ts` (new)

**Interfaces:**
- Consumes:
  - `store.chats()` and `store.latest(id, 50)`, `toQuickChats`, `toQuickMsgs`, `pickOpen` (Task 1);
  - the channels and the event of Task 2.
- Produces, in `src/quickView.ts`:
  - `quickUp(): boolean`
  - `openQuick(target: string): void`. `target`: a chat id, or `''` for the newest.
  - `closeQuick(why: string): void`. It fades the page (`quick:going`), then closes the view 220 ms later, or at once
    with Windows' animations off. It logs the gone line, then calls `titleBar.quickGone()`.
  - `placeQuick(r: Electron.Rectangle): void`
- `quick:get` answers `{ chats: toQuickChats(await store.chats()), open: pickOpen(…, target) }` and calls
  `openWhenLoaded(open, title)`, so Teams opens what the view shows even with no click. It logs the open line once its
  first `quick:messages` is answered. `quick:pick(id, title)` calls `openWhenLoaded(id, title)`.
- Produces, in `src/teamsWindow.ts`:
  - `showTeams(quick = true)`. While `status === 'call'`, `store.state() !== 'off'` and `quick` holds, it calls
    `openQuick(target)` before `chatsBack()`.
    - The target is the card's chat (`openInTeams` sets `openingChat`), else `leftChat?.id`, else `''`.
    - Calling it again while the view is up does nothing more.
  - `openWhenLoaded(id: string, title = id)`: `opening = () => teams.openAt({ id, title })`, `openingChat = id`,
    `leftChat = undefined`.
    - It sets nothing for `''`, or for the card's own chat (`id === openingChat`): the card's `opening` goes to its
      message and stays.
  - `openActivity` and `openPostInTeams` call `showTeams(false)`, and so does `linkHandler.takeLink`.
  - `comeBack()`'s step ends with `if (quickUp() && status === 'ready') closeQuick('Teams ready')`, in a `finally`.
  - The window's `'hide'` handler calls `closeQuick('hidden')`.
- Produces, in `src/pageLoad.ts`: `backFromCall()`, as it sets `'ready'`, calls `closeQuick('the call over')` if
  `quickUp()`. This covers a call that ends before the queued load started: its page comes back as the chats page, and
  no load will close the view.
- Produces, in `src/titleBar.ts`:
  - While `quickUp()`, `raise()` leaves `raised` as it is, `stripState().covered` is `false`, and `strip:covered`
    raises nothing.
  - `quickGone()` pushes the strip. If a bar waits, it arms the 1 s fallback raise as `onBar` does.
  - `stripState().quick = quickUp() ? callStart() : 0`.
- Produces, in `src/calls.ts`: `export const callStart = () => callJoined || callSince`.
- `web/strip/App.vue`: while `strip.quick > 0`, a chip `quick.chip` follows the name (as the mock's `.chip`), and the
  status line shows `t('quick.call', { time })`. The time is `m:ss`, or `h:mm:ss` from an hour, ticking each second, in
  the same format as `web/mini`'s duration.

- [ ] **Step 1: Write the failing tests**
  - `test/teamsWindow.test.ts`, with `../src/quickView` mocked (spies `openQuick`, `closeQuick`, `quickUp`) and
    `../src/store` with `state()`:
    - `during a call the window opens on the quick view of the chat before the call`: status `'call'`, `rememberLeft({ id: 'L' })`,
      then `showTeams()` → `openQuick('L')`;
    - `a card's chat comes first`: `openInTeams('C')` → `openQuick('C')`;
    - `an Activity item, a post or a link opens no quick view`: `openActivity('a')` → `openQuick` not called;
    - `no quick view with the store off, or Teams loaded`: status `'ready'`, or `state()` `'off'` → not called;
    - `the card's chat keeps its way to the message`: `openInTeams('C', msg)`, then `openWhenLoaded('C', 'C')` →
      `opening` unchanged (`teams.openAt` later called with the message id);
    - `Teams opens the chat the view shows, then the view goes`: `openWhenLoaded('P', 'Title')`, then after status
      `'ready'` and the serial queue ran, `teams.openAt` called with `{ id: 'P', title: 'Title' }` and
      `closeQuick('Teams ready')` (Review Focus 3, with the hide case:
      `hide` → `closeQuick('hidden')`, `showTeams()` again → `openQuick` called again).
  - `test/titleBar.test.ts`: `Teams' header found while the quick view is up stays under the strip till it goes`
    (Review Focus 4):
    - `onBar(bar)` with `quickUp() === true`, then advance 1 s → `top()` is `32`, `stripState().covered` is `false`;
    - then `quickUp()` false, `quickGone()`, advance 1 s → `top()` is `0`.

- [ ] **Step 2: Run them to see them fail**
  Run: `npx vitest run test/teamsWindow.test.ts test/titleBar.test.ts`
  Expected: FAIL (no `openWhenLoaded`, no `quickGone`, `openQuick` never called).

- [ ] **Step 3: Implement** `src/quickView.ts`, and the changes listed above.
  - The view is a `WebContentsView` with `preload` and background `panelBg()`. It loads `built('quick')`, is added to
    `teamsWin.contentView`, and gets `hotkey` on `before-input-event`.
  - `panel.layout()` calls `placeQuick(teamsView.getBounds())` after setting the Teams view's bounds.
  - Closing the view closes its `webContents`.

- [ ] **Step 4: Run all checks**
  Run: `npx tsc --noEmit -p .`, `npm run check`, `npx vitest run`, then `npm run build && node test/ui/all.cjs`
  Expected: all exit 0.

- [ ] **Step 5: Commit, after the user's ok**
  ```bash
  git add src/quickView.ts src/teamsWindow.ts src/linkHandler.ts src/pageLoad.ts src/panel.ts src/titleBar.ts src/calls.ts src/shared/windows.ts web/strip/App.vue test/teamsWindow.test.ts test/titleBar.test.ts
  git commit -m "Show the quick view in the main window while its Teams loads during a call"
  ```

### Task 4: Live check

- [ ] Install after the user's call and their quit from the tray (`npm run dist` exit 0, then `install.sh`).
- [ ] In their next call, the user opens the main window from the tray. Read the log:
  - `quick view: N chats, M messages, X ms` with X ≤ 1500;
  - `quick view: gone (Teams ready), …`;
  - `after the load: a chat in sight …`.
- [ ] Ask the user: did Teams come on the same chat, was anything lost or doubled, did the strip and the window drag
  behave.
