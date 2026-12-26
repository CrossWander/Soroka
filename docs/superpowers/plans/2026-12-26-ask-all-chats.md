# A Question Over All the Chats, and Chat Search for Agents — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a question is answered from every chat and channel Teams keeps on this computer, in the summary tab and by an agent.

**Architecture:** the page's reader (`src/storePage.ts`) gets one more question: the talks that have certain words. `src/store.ts` asks it for
some chats at a time, `src/chatSearch.ts` (new) hides by «Не в ШІ», checks again and cuts long talks. The local API and `src/mcp.ts` give that
to agents as `search_chats`; `src/askAll.ts` (new) puts it between two AI requests for the tab.

**Tech Stack:** Electron 45, TypeScript, Vue, vitest. Nothing new is installed.

**Spec:** `docs/superpowers/specs/2026-12-26-ask-all-chats-design.md`

## Global Constraints

- Nothing is opened in Teams, nothing is marked read, the screen is never read instead.
- The self-chat is not searched.
- «Не в ШІ»: a chat or channel on the list is not searched; a person's messages go before the words are looked for in main, so nothing found
  only by their words comes back.
- The log has counts and milliseconds only: `chats searched: 214 chats, 12 channels, 9 talks, 1640 ms`. No names, no words, no texts.
- A talk: a chat's messages with no pause over 2 hours; in a channel, a post with its replies.
- For the tab: at most 20 talks and 200 messages go to the AI; 5 messages before and after each found one. For an agent: 10 talks, 30 at
  most; around 5, 20 at most.
- The first request holds the question, the talk so far and the date; no messages.
- Every text in `src/i18n.ts` in uk, en, ru. Tests use made-up people («Олена Приклад», «Команда каси»).
- Commits by path, English, no Co-Authored-By.

## Review Focus

- One chat's read fails or hangs: the others come all the same, it is counted as not read, the store stays on — Task 1 test.
- A talk whose words are only in a hidden person's message, or in their name: not found, not counted — Task 1 test.
- `об'єкт` typed with another apostrophe, `ещё` / `еще`, capitals: found — Task 1 test.
- A message in a found talk that imitates the mark, the next message or a number: it stays data — Task 2 and 3 tests.
- The AI's first answer is prose, an empty list, or a word of one letter: the question's own words are searched, never everything — Task 3 test.

---

### Task 1: The talks that have the words

**Files:**
- Create: `src/words.ts`, `src/chatSearch.ts`, `test/chatSearch.test.ts`
- Modify: `src/storePage.ts` (op `search`), `src/store.ts`, `src/channelRead.ts` (its words by `src/words.ts`)
- Test: `test/storePage.test.ts`, `test/chatSearch.test.ts`, `test/channelRead.test.ts`

**Interfaces:**
- `src/words.ts` (no Electron):

```ts
export type Words = string[][]; // all of these, each in one of its variants: «повернен|возврат чек» → [['повернен','возврат'],['чек']]
export const fold: (s: string) => string; // lower case, ё → е, every apostrophe the same
export const wordsOf: (query: string) => Words; // folded; variants of one letter and empty ones dropped
export const hasWords: (said: string, words: Words) => boolean; // said folded already
```

- `src/storePage.ts`:

```ts
// StoreArg: { op: 'search'; suffix: string; ids: string[]; since: number; any: Words[]; by: 'pause' | 'post' }
// root: the post, by 'post'. msgs: the whole talk since then, rich, oldest first
export type StoreTalk = { id: string; root?: string; msgs: StoreMessage[] };
// StoreResult: { found: StoreTalk[]; failed: string[] }
```

- `src/store.ts`:

```ts
// skipped: chats that failed or were not reached in 20 s; null: no local data
export async function search(ids: string[], any: Words[], since: number, by: 'pause' | 'post'): Promise<{ found: StoreTalk[]; skipped: number } | null>;
```

- `src/chatSearch.ts`:

```ts
export type Found = { id: string; title: string; post?: string; runs: StoreMessage[][]; hit: number }; // runs: the pieces of the talk; hit: the first of the queries it has
// newest first within a query; chat: a part of a title (none matches: 404); channels: search them too
export async function searchChats(q: { any: Words[]; days?: number; chat?: string; around: number; channels?: boolean }, now?: number):
  Promise<{ found: Found[]; chats: number; channels: number; skipped: number }>;
```

- [ ] **Step 1: Failing tests.** `storePage search: a chat cut into talks by a pause over 2 hours, those with all the words of any query; a post
  with its replies is one talk`; `a chat that cannot be read is named, the others come`. `words: …` (variants, folding, one letter). `searchChats:
  every chat but the self-chat and the hidden; the newest first; the first query's before the second's`; `a hidden person …`; `a long talk: 5 around
  each found message, in pieces`; `all words by authors alone: the whole talk`; `days, a part of a title, none matches`; `the log: counts only`.
  `readChannels: variants`.
- [ ] **Step 2:** `npx vitest run test/chatSearch.test.ts test/storePage.test.ts test/channelRead.test.ts` → FAIL. **Step 3: Implement.**
  In the page the folding is written once more (its function goes there alone); one test runs both over the same texts.
- [ ] **Step 4:** PASS; mutants. Measured: 15,000 made-up messages in 460 chats in a real IndexedDB, in Electron, off screen: the time of a search and
  the longest the page stands still, into the ledger. Over 3 s, or standing still over 200 ms: the raw text is looked at before it is parsed.
- [ ] **Step 5: Commit** — `The talks of all the chats and channels that have certain words, from Teams' local data`

### Task 2: `search_chats` for agents

**Files:** Modify `src/api.ts`, `src/mcp.ts`, `src/mcpStdio.ts`, `src/channelRead.ts` (exports `told`); Test `test/api.test.ts`, `test/mcp.test.ts`

**Interfaces:**
- Consumes: `searchChats`, `wordsOf` (Task 1).
- Produces: `GET /search?query&days&chat&n&around` →

```ts
export type SearchAnswer = { chats: number; total: number; skipped: number; talks: { chat: string; from: number; to: number; runs: ReturnType<typeof told>[][] }[] };
export function searchTool(get: (q: { query: string; days?: number; chat?: string; n: number; around: number }) => Promise<SearchAnswer>): McpTool;
```

- [ ] **Step 1: Failing tests.** The route: the limits, no query refused, a hidden chat never named; what is written in a chat after the search is news to
  the agent's reply (`firstGiven`). The tool: a head with how many of how many, each talk's chat and times, `…` between the pieces, all of it
  inside a random mark; a message's further lines indented; nothing found: how many chats and what to try.
- [ ] **Step 2:** FAIL. **Step 3: Implement.** **Step 4:** PASS, mutants. `read_channel`'s description names `|`.
- [ ] **Step 5: Commit** — `search_chats: an agent finds talks in all the chats by words`

### Task 3: The question in the summary tab

**Files:**
- Create: `src/askAll.ts`, `test/askAll.test.ts`
- Modify: `src/summary.ts` (`windowAnswer`), `src/cite.ts` (`transcript`: a part's `post`), `src/shared/drafts.ts` (`Ref.post`, `Summary.found`),
  `src/shared/ipc.ts`, `src/main.ts` (`summary:open` with a post), `src/i18n.ts`, `web/summary/App.vue`, `web/summary/Cited.vue`, `README.md`,
  `README.uk.md`
- Test: `test/askAll.test.ts`, `test/summary.test.ts`, `test/cite.test.ts`, `test/ui/summary.mts`, `test/ui/shots.mts`

**Interfaces:**

```ts
// src/askAll.ts
export const searchesIn: (answer: string, question: string) => { any: Words[]; days?: number }; // the AI's first answer; not readable: the question's own words
export async function askAll(question: string, history: Talk[], signal?: AbortSignal): Promise<Summary>;
// src/shared/drafts.ts
// Ref.post?: string                                    the message is in this channel post's thread
// Summary.found?: { talks: number; chats: number; channels: number; words: string }
```

- [ ] **Step 1: Failing tests.** `searchesIn` over good JSON, JSON inside prose, prose, empty, one letter, a day out of range. `askAll`: the first request
  has no message in it; the second has the talks in the mark with numbers and the rules; 20 talks and 200 messages at most, the most
  exact first; nothing found: no second request, and the limit is said; stopped between the two: no second one; a channel's link carries its
  post. The page: the line in the picker, with it the question alone; the status line; the links; a follow-up sends the talk; no AI: said so.
- [ ] **Step 2:** FAIL. **Step 3: Implement.** **Step 4:** PASS, all checks, pictures light and dark looked at.
- [ ] **Step 5: Commit** — `A question over all the chats and channels in the summary tab`
