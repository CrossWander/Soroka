# An agent watches the channel post it was given — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The agent a post was handed to learns of new replies in its thread as they come, and tells the user in its talk.

**Architecture:** The running Soroka answers `GET /post-news` with the replies after the agent last got the post (channelRead.ts, later.ts).
`Soroka.exe --watch-post <key>` asks it every 15 s through the signed API and ends with the news printed; Claude Code runs it in the
background and wakes at its end. The hand-off says so in `task.md`.

**Tech Stack:** TypeScript, Electron 45, vitest.

**Spec:** docs/superpowers/specs/2026-12-26-agent-watches-post-design.md

## Global Constraints

- Looks every 15 s; 20 s more after the first news; ends after 4 h; Soroka closed for 10 min ends it.
- Nothing is opened, marked read or loaded for it: with Teams not ready the answer is «nothing yet».
- «Не в ШІ» holds for the channel (refused) and for people (their replies neither shown nor counted).
- Colleagues' words only inside a random mark, called data. The log has counts, no names, no texts.
- The token never leaves Soroka's processes; the access switch off refuses the command.

## Review Focus

- Soroka restarted while the command waits: it goes on, from the restart, and does not repeat old replies — Task 1 test.
- A hidden person's reply alone: the command does not end, and the agent's reply told to go still stops at it — Task 1 test.
- Two agents on one post, or `read_post` between two looks: a reply is told once, never lost for both — Task 1 test (told once is enough).
- A key with a quote or a space from a careless agent: refused with a word why, no wait of 4 hours — Task 2 test.
- The installer while a command waits: Soroka.exe must not be held — Task 2, look at build/installer.nsh.

---

### Task 1: What is new in a post

**Files:** Modify `src/channelRead.ts`, `src/api.ts`; Test `test/channelRead.test.ts`, `test/api.test.ts`

**Interfaces:**
- Consumes: `sinceFor`, `firstGiven`, `readBy`, `isMark` of `src/later.ts`; `store.thread`; `forAi`.
- Produces: `postNews(key: string): Promise<PostAnswer>` — `messages` the news alone, oldest first, the newest 20, `total` their number;
  `GET /post-news?post=<key>` → that, or `{ channel: '', total: 0, messages: [] }` while Teams is not ready.

- [ ] **Step 1: Failing tests.** `postNews: what came after the agent got the post — the user's own too; not the mark, not an agent's, not a hidden
  person's`; `nothing new: nothing marked as given`; `news told is given (readBy) from before the look`; `a post no agent got since the start counts from the
  first look`; a wrong key 404, a hidden channel 403; the log `post watched` once and `post news: 2 messages`. API: the route answers with
  Teams not ready without waking the chats page; 403 with the access off.
- [ ] **Step 2:** `npx vitest run test/channelRead.test.ts test/api.test.ts` — FAIL. **Step 3: Implement**, the key's checks shared with `readPost`.
- [ ] **Step 4:** PASS. **Step 5: Commit** — `What is new in a channel post since an agent got it, through the local API`

### Task 2: `Soroka.exe --watch-post`

**Files:** Modify `src/entry.ts`, `src/mcpStdio.ts`, `src/mcp.ts`; Test `test/mcpStdio.test.ts`, `test/mcp.test.ts`

**Interfaces:**
- Produces: `watch(get: () => Promise<PostAnswer>, sleep: (ms: number) => Promise<void>, now?: () => number): Promise<string>` in
  `src/mcpStdio.ts`, the text the command ends with; `watchPost(key: string): void`, the process; `postTool(get, watch: string)`: its
  description ends with the command. `forward`'s errors carry the API's `status`.

- [ ] **Step 1: Failing tests.** `watch: ends with the news, those of the next 20 s with them, inside one mark`; `nothing for 4 hours: says so`; `Soroka
  closed for less than 10 minutes: goes on; for longer: ends`; `refused (403, 404): ends at once with the reason`; a 5xx is tried again;
  `read_post`'s description names the command with the program's path in quotes.
- [ ] **Step 2:** FAIL. **Step 3: Implement**: the client of the API (token, port, own userData) shared with `serve()`.
- [ ] **Step 4:** PASS; the built `dist/entry.js --watch-post` against a stand-in API on another port (SOROKA_PORT): output into a file and a pipe.
- [ ] **Step 5: Commit** — `Soroka.exe --watch-post: ends when something new is written under the post, for an agent to run in the background`

### Task 3: The hand-off tells the agent to watch

**Files:** Modify `src/agentuse.ts`, `src/i18n.ts`, `README.md`, `README.uk.md`; Test `test/postToAgent.test.ts`, `test/agentAccess.test.ts`

- [ ] **Step 1: Failing tests.** A post handed to Claude Code with the access on: `task.md` has the command with the post's key; to another agent:
  `read_post` with the key; a chat, or no access: neither. The command's path has forward slashes and quotes (Git Bash and PowerShell).
- [ ] **Step 2:** FAIL. **Step 3: Implement**: `agent.taskWatch` `{command}`, `agent.taskLook` `{key}` in three languages. **Step 4:** PASS, all checks.
- [ ] **Step 5: Commit** — `An agent given a channel post watches its thread and tells the user what is new`
