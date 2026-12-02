# Teams Local Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Soroka reads chats, unread state, messages, history and the Activity feed from Teams' own IndexedDB instead of opening chats on its hidden page. Actions stay in the UI, and the screen remains the fallback.

**Architecture:**
- `src/storePage.ts` holds pure, import-free functions that run inside the Teams page (through `run` in `src/teams.ts`). They open Teams' IndexedDB `readonly` and return plain data. A harness can run the same compiled functions over DevTools.
- `src/store.ts` (main process) maps that data to Soroka's existing types (`Chat`, `Message`, `Activity`). It keeps one path per page load (store or screen) and logs why it fell back.
- Callers go through `readHistory` / `readChats` / `readActivity` in `src/main.ts`. These try the store and otherwise run today's screen code.

**Tech Stack:** Electron 45, TypeScript (`npx tsc`), DevTools protocol (`wc.debugger`), IndexedDB in the Teams page.

**Spec:** `docs/superpowers/specs/2026-12-02-teams-local-data-design.md`

## Global Constraints

- Teams' IndexedDB is opened only with `indexedDB.open(name)` and no version, read with `readonly` transactions only, and closed after each call. Never write, never delete, never upgrade: on `onupgradeneeded`, abort the transaction and throw.
- No requests to Microsoft's services with tokens from the page. Only data Teams already stored is read.
- Message HTML is parsed in the page with `DOMParser('text/html')`: inert, nothing loads or runs. Only text and image URLs leave the page. They never go into `innerHTML` of Soroka's own pages.
- Database choice: names `Teams:<manager>:react-web-client:<tenant>:<user>:<locale>`. Use the locale whose `conversation-manager` / `conversations` has the largest `lastMessageTimeUtc`. Pick once per page load.
- The "Не в ШІ" list, the AI-off setting, `forAi`, `notToAi` and the untrusted-data fences apply exactly as today. The digest still sends only previews of unread chats, and style learning still skips unread chats.
- Nothing may get in the user's way:
  - no window is shown and no focus is taken;
  - nothing on the store path opens a chat;
  - harness steps that open a chat run only while the from-source Soroka's window is hidden.
- Public repo: no company or project names in code, texts or commits. Commits are in English, with no co-author line, one per task, made only after the user's ok.
- No test framework. Each task is verified by `npx tsc -p . --noEmit` plus the harness or live run it names.
  - Harnesses live in the scratchpad `mem/` folder and run against the from-source Soroka on the user's profile (DevTools `127.0.0.1:9335`). They use `lib.mjs`'s `teamsCall`.
  - Restarting the from-source Soroka: `Browser.close` over CDP, then relaunch `scratchpad/electron-enc/electron.exe . --remote-debugging-port=9335` with no `ELECTRON_RUN_AS_NODE`. Check the log for `sign-in cookies kept:` > 0.
  - The installed Soroka is never killed.

## Review Focus

- **The store calls a chat read while Teams' list shows it unread** (or the other way, or a mention is missed). Expected: no missed card and no duplicate. That look falls back to the screen and logs `store disagrees`. Task 4 step 4, Task 5 step 2.
- **A message with a quote, a mention, an edit, a deletion, a file, a code block or an image.** Expected: the store's `Message` reads like the screen's, keeping the quote form `replyTo`/`quote`, author and `mine`. Task 1 step 5.
- **Teams renamed or reshaped its data after an update.** Expected: every reader falls back to the screen within the same call, the self-check shows `store MISSING`, and nothing crashes or hangs. Task 1 step 6, Task 2 step 5.
- **A summary period older than the cache.** Expected: what is cached, with the from line saying the cache starts there, and no screen read. Task 2 step 5.
- **Pictures in history for the AI or a hand-off.** Expected: delivered as today. Otherwise the text says a picture is there, not silently dropped. Task 2 step 3.

---

### Task 1: Store readers in the page, and the harness that compares them with the screen

**Files:**
- Create: `src/storePage.ts` (no imports, only functions that `run` can serialize)
- Create: `src/store.ts`
- Harness (scratchpad, not committed): `mem/storecheck.mjs`

**Interfaces:**
- Produces in `src/storePage.ts`, each `(arg) => Promise<…>` taking only plain data:
  - `pageConversations(): Promise<StoreChat[]>`. `StoreChat = { id; threadType; topic?; memberIds: string[]; lastId; lastAt; lastFrom; lastFromName; lastText; lastMine; horizon: number; hidden: boolean; mentionsMe: boolean }`. `lastText` is plain text.
  - `pageMessages({ id, since, max }): Promise<{ msgs: StoreMessage[]; oldest: number | null }>`. `StoreMessage = { id; at; author; mine; text; replyTo?; quote?; images: string[]; kind }`. System kinds are dropped. Ordered oldest first.
  - `pageActivity(): Promise<StoreActivity[]>`, newest first, at most 20.
  - `pageProfiles(ids: string[]): Promise<Record<string, string>>`: `mri` to display name.
- Produces in `src/store.ts`:
  - `type StoreState = 'unknown' | 'ok' | 'off'`;
  - `store.state(): StoreState`, `store.reason(): string`, and `store.reset()`, called on every page load (`connect`);
  - `store.chats(): Promise<teams.Chat[] | null>`, `store.history(c: {id,title}, n, { since, afterMine }): Promise<{ msgs: teams.Message[]; cacheFrom?: number } | null>` and `store.activity(): Promise<teams.Activity[] | null>`. `null` means "use the screen".
  - `store.check(): Promise<boolean>`.
  - `teams.Chat` gains optional `lastId?: string; lastAt?: number; lastMine?: boolean; lastAuthor?: string`, set on the store path only.

- [ ] **Step 1:** Write `mem/storecheck.mjs`. It `require`s `dist/storePage.js` and runs each function in the Teams page with `Runtime.evaluate(\`(${fn})(${JSON.stringify(arg)})\`, awaitPromise, returnByValue)`. It prints:
  - **(a)** for each of the drawn chats (`[role="treeitem"][data-item-type="chat"]`): the screen's `unread` and `mention` next to the store's, with the store's title, `HH:MM` time and preview next to the screen's;
  - **(b)** for one read direct chat, one read group and one read meeting chat (picked from the store where `lastAt <= horizon`), only while the Soroka window is hidden:
    - `node tb.mjs read "<title>" 30` with `PORT=8765` and APPDATA as is (the from-source Soroka serves 8765);
    - against `pageMessages` for that id, diffed by message id: author, mine, text, quote;
  - **(c)** `pageActivity()` ids against `state.activitySeen` in `%APPDATA%/Soroka/state.json`.
  - It prints no message texts, only `same` / `differs: <field>` per item and counts.
- [ ] **Step 2:** Run it before `src/storePage.ts` exists. Expected: it exits with `Cannot find module …dist/storePage.js`.
- [ ] **Step 3:** Implement `src/storePage.ts`. How to derive each field:
  - **Read mark.** `horizon` is the first `;` field of `properties.consumptionhorizon`.
  - **Mine.** `lastMine` is `lastMessage.fromUserId` (or `from`) equal to the `48:notes` conversation's `lastMessage.fromUserId`.
  - **Mentions.** `mentionsMe` means `lastMessage.content` has an element with `itemtype="http://schema.skype.com/Mention"` whose `itemid` maps (through the message's `properties.mentions` JSON) to the user's mri.
  - **Messages.** `pageMessages` reads `replychains-2` through `latestDeliveryTimeByConversationId` with `IDBKeyRange.bound([id, since], [id, Infinity])`, flattens the `messageMap`s and drops `messageType` matching `^(ThreadActivity|Event)/`.
  - **Text.** Text is the parsed body's `innerText` equivalent (`textContent` with `<br>`/`<p>` as line breaks, whitespace collapsed as `flat()` does on screen).
  - **Quotes.** A `<blockquote itemtype="http://schema.skype.com/Reply">` becomes `replyTo` (its author) and `quote` (its text) and is removed from `text`.
  - **Images.** `<img>` srcs not matching `/emoticons/` and without `itemtype` containing `Emoji`.
  - **Edits and deletions.** An edited message keeps its newest content. A deleted one (`deletionInfo` set or empty content with `deletiontime`) is dropped.
  - **Activity.** `pageActivity` maps `activity-manager` / `feed-items` to `{ id: activityId, kind, title, text, where }`. `kind` maps the item's activity type to the icon names `checkActivity` knows (`iconsMention`, `everyoneMentionIcon`, `tagIcon`, `followChannelIcon`). Fix the mapping from step 4's output, so that ids match `activitySeen`.
- [ ] **Step 4:** Implement `src/store.ts`.
  - The path is chosen at the first call after `reset()`: `ok` if `pageConversations` returns at least one chat, `off` with the reason otherwise.
  - Any later error sets `off` until the next `reset()` and logs `store off: <reason>`.
  - Titles follow the spec, calls 1 and 3: the topic, else the other members' names joined with `", "`, else `lastFromName`.
  - `time` is `HH:MM` for today, else the screen's date form: copy what the drawn list shows, e.g. `Вчера`, `dd.mm`, so that `trackQuestions`' "today" regex keeps working.
  - `preview` is `Вы: ` / `Ви: ` / `You: ` (by Teams' UI language, `ru` here) plus `lastText` when mine; `Author: text` in groups.
  - `type` maps `48:notes` → `self`, `Meeting` → `meeting`, a chat with a topic or 3+ members → `group`, otherwise `direct`.
  - Hidden chats and `Topic` / `Space` / `streamof*` are left out.
- [ ] **Step 5:** Run `npx tsc -p .`, then `node mem/storecheck.mjs`.
  - **(a)** Expected: every drawn chat `same` for unread and mention. Title, time and preview `same` for at least 23 of 25. List each difference and fix the mapping until only Teams-cut previews differ.
  - **(b)** Expected: `same` for all messages of the three chats, except where the screen cuts or shows a picture placeholder. Record each kind of difference in the ledger.
  - **(c)** Expected: every store activity id that is older than the last Soroka check appears in `activitySeen`.
  - **Pictures.** Run `imageData` on one store image URL in the page. Record whether it returns data without the chat open. If not, Task 2 uses the text marker.
- [ ] **Step 6:** In the harness, run `pageConversations` against a renamed database part (pass a wrong manager name through a test-only argument `{ manager }`, default `conversation-manager`). Expected: it rejects at once with a message naming the missing database, and does not hang. `store.ts` must turn that into `off`.
- [ ] **Step 7:** Commit `src/storePage.ts src/store.ts src/teams.ts` (the `Chat` type): "Soroka: read Teams' own local data (chats, messages, Activity) — readers only, not used yet".

### Task 2: History from the store: summaries, «Що я пропустив», the digest, cards, `tb.mjs read`, hand-off

**Files:**
- Modify: `src/main.ts`. Add `export async function readHistory(c, n, opts & { veil?: string; signal? }): Promise<{ msgs: teams.Message[]; cacheFrom?: number }>` next to `inChat`. Use it in `wholeMsgs` (~1290) and the hand-off (~1362). Also `connect`, which calls `store.reset()`.
- Modify: `src/summary.ts:71`, `src/summary.ts:106`, `src/aiuse.ts:185` (`withContext`), `src/api.ts:77` (`/messages`).
- Modify: `src/i18n.ts`: `sum.cacheFrom` (uk/en/ru: "з {when} — раніше в кеші Teams немає" / "from {when} — Teams' cache has nothing earlier" / "с {when} — раньше в кэше Teams ничего нет"), and `img.marker` ("[зображення]" / "[picture]" / "[изображение]").

**Interfaces:**
- Consumes: `store.history`, `store.state` (Task 1).
- Produces: `readHistory` as above.
  - On the store path it never calls `inChat`, `openChat`, `restoreChat` or the veil.
  - On `null` it runs `inChat(c.id, () => teams.history(c, n, opts))` exactly as today and returns `{ msgs }`.

- [ ] **Step 1:** In `summary.ts:79`, when `cacheFrom` is set and the period's start is earlier than it, `from` is `t('sum.cacheFrom', { when: when(String(cacheFrom)) })`.
- [ ] **Step 2:** Replace each `inChat(id, () => teams.history(...))` listed above with `readHistory(...)`.
  - The digest loop in `summary.ts:98-112` calls `readHistory` per chat, without the surrounding `inChat(undefined, …)` when `store.state() === 'ok'`. Keep it otherwise.
  - `keepUnread` stays as is.
  - `learnStyle` (`aiuse.ts:215`) reads each chat with `readHistory(c, 60)` and keeps `mine` texts. On the store path it opens no chat.
- [ ] **Step 3:** Pictures, as decided in Task 1 step 5.
  - If `imageData` works on store URLs, the hand-off keeps calling it.
  - Otherwise, a store message with images gets `img.marker` appended to its text once per picture, and `images` is emptied on the store path.
- [ ] **Step 4:** Run `npx tsc -p . --noEmit`. Expected: no output.
- [ ] **Step 5:** Live check. Restart the from-source Soroka, then:
  - `node tb.mjs read "<a read chat>" 100` → under 2 s, and the hidden page's chat is unchanged. Check `currentChatId` over CDP before and after.
  - `node tb.mjs summary "<an unread chat>" 30 plain` → the chat is still unread on screen afterwards (harness (a)), and no veil appeared.
  - Force `store.state()` to `off` (rename the manager in a scratch build, or call `store.reset()` with a bad manager through a test hook removed before commit), then repeat `read`. Expected: the screen path, as today, and the log shows `store off:`.
  - A summary for "30 days" in a chat whose cache is shorter → the from line says the cache starts there.
- [ ] **Step 6:** Commit: "Soroka: history comes from Teams' local data — summaries, «what I missed», the digest and reading no longer open chats or mark them read; the screen stays the fallback".

### Task 3: Activity from the store: no clicks on the hidden page

**Files:**
- Modify: `src/main.ts` `checkActivity` (~1179).

**Interfaces:**
- Consumes: `store.activity()` (Task 1).
- Produces: `readActivity(): Promise<teams.Activity[]>`. It is `store.activity()`, else today's `serial(teams.activity + restoreChat)`.

- [ ] **Step 1:** In `checkActivity`, use `readActivity()`. On the store path, drop the `windowInUse()` condition (no view switching) and read every 2 min instead of 10. `activityBadge` is a screen read and is still used only on the screen path.
- [ ] **Step 2:** Run `npx tsc -p . --noEmit` → no output. Restart and run for 30 min hidden. Expected in the log: no `activity:` lines duplicated against today's, and the hidden page never shows Activity. Check `document.querySelector('[data-tid="activity-feed-list-item"]')` is null on every 5-min CDP probe.
- [ ] **Step 3:** Commit: "Soroka: channel mentions come from Teams' local Activity data — the hidden page is no longer switched to Activity every 10 min".

### Task 4: The chat list from the store, in shadow

**Files:**
- Modify: `src/main.ts` `scan` (~1078) and `tick`; `src/teams.ts` nothing.
- Modify: `src/main.ts` `checkTeams`/`checkLine`, adding a `store` key. Modify `src/i18n.ts` `diag.store` (uk "дані Teams", en "Teams data", ru "данные Teams").

**Interfaces:**
- Consumes: `store.chats()` (Task 1).
- Produces: `compareChats(screen: teams.Chat[], data: teams.Chat[]): string[]`. It lists differences on `unread` / `mention` for ids in both lists, as `"<kind> <type> screen=<v> data=<v>"`, never titles.

- [ ] **Step 1:** In `scan`, after `teams.chatList()`, call `store.chats()` (when `ok`) and `compareChats`. Log `store disagrees: <n>: <list>` when non-empty, and keep a counter `storeDisagree` shown in `checkLine` as `store ok (N disagreements)`. Cards still come from the screen list.
- [ ] **Step 2:** `checkTeams` sets `teamsCheck.store = store.state() === 'ok' ? true : store.state() === 'off' ? false : null`.
- [ ] **Step 3:** Run `npx tsc -p . --noEmit` → no output.
- [ ] **Step 4:** Live: leave the from-source Soroka running a working day (the user works as usual). Expected:
  - `grep -c "store disagrees" soroka.log` is 0;
  - or every line is explained and fixed in `storePage.ts` / `store.ts`, then this step repeats.
- [ ] **Step 5:** Commit: "Soroka: the chat list from Teams' local data runs alongside the screen and logs any disagreement; cards still come from the screen".

### Task 5: The chat list from the store drives cards (after Task 4 is clean and the user's ok)

**Files:**
- Modify: `src/main.ts`:
  - `scan`, `sameMessage`, `closeAnswered`, `tick`;
  - `/chats`, `/unread`, `findChat`, `chats:list`, `currentChat`;
  - `src/summary.ts:133,153`, `src/aiuse.ts:215`, `src/api.ts:62-63`.

**Interfaces:**
- Consumes: `store.chats()`, `compareChats` (Tasks 1, 4).
- Produces:
  - `readChats(): Promise<teams.Chat[]>` = `store.chats()` when `ok` and `compareChats` against the drawn chats is empty, else `teams.chatList()`;
  - `state.seen[id]` holds `lastId` on the store path, `time|preview` on the screen path;
  - `Draft.opened?: boolean` is set when Soroka opened the chat for that card.

- [ ] **Step 1:** Replace every `teams.chatList()` listed above with `readChats()`.
  - `findChat` prefers an exact title, then the newest of several matches. A 409 lists the 5 newest.
  - `sameMessage(seen, c)` compares `seen === c.lastId` when `c.lastId` exists, else today's rule.
  - `restoreChat` finds the self-chat in `readChats()` (type `self`, id `48:notes`), so it is known even when not drawn. Opening it still clicks its list item. When that item is not drawn, log `self-chat not drawn` (as today's failure) and leave the window as today.
- [ ] **Step 2:** Spec call 5, store path only:
  - drafts mode no longer skips the scan while the window is focused, and reads the message from `store.history`, not `openChat` + `lastMessages`;
  - `closeAnswered` treats `!c.unread` as read by the user when `!d.opened`.
  - The screen path is unchanged.
- [ ] **Step 3:** Run `npx tsc -p . --noEmit` → no output. Live, half a day:
  - every personal message and @mention the user gets has its card once (they confirm);
  - no card repeats after the upgrade beyond one per chat unread across it;
  - a chat below the 25 drawn gets its card. Ask the user to write from a chat they have not used for weeks, or check one from the store list with `lastAt` > the 25th drawn chat's.
- [ ] **Step 4:** Commit: "Soroka: new messages are found in Teams' local data — all chats, not the 25 drawn; the screen takes over when the two disagree".

---

Execution: inline (superpowers:executing-plans), per the user's «на твое усмотрение». Tasks 4 and 5 wait on a working day of live data, and Task 5 also on the user's ok.
