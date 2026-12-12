# Agent reply through MCP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `Soroka.exe --mcp` serves one MCP tool, `draft_reply`, which puts the agent's reply into a chat as an answer card; the setting «Доступ агентів до Сороки» adds Soroka to Claude Code and Codex; «Відповісти в чат» under an answer in the summary tab turns it into reply variants.

**Architecture:** a pure module `src/mcp.ts` (JSON-RPC handling and the `draft_reply` tool's arguments and answer) driven by `src/mcpStdio.ts` (fd 0 / fd 1 transport; the tool forwards to the running Soroka as a signed `POST /draft`, the `tb.mjs` protocol). A new entry `src/entry.ts` routes `--mcp` there before `./main` and its single-instance lock load. `src/agentAccess.ts` builds and runs the add/remove commands per agent; `summary:reply` in `src/drafts.ts` makes or reuses a request card and runs `suggest(n, { hint })`.

**Tech Stack:** Electron 45, TypeScript 7, Vue 3.5 + Vite 8, vitest 5; page checks `test/ui/*.cjs`, pictures `test/ui/shots.cjs`. No new dependency (no MCP SDK).

**Spec:** `docs/superpowers/specs/2026-12-12-agent-reply-through-mcp-design.md`

## Global Constraints

- Nothing reaches Teams from MCP: `draft_reply` only makes a card through `POST /draft` (`addDraft`, `from: 'ai'`); no send tool.
- `token.txt` is read only by Soroka's own processes; the MCP process signs with it exactly as `tb.mjs` does (HMAC-SHA256 of method, path, time, a 32-hex nonce; the answer's `x-sig` checked) and never prints it.
- The MCP process reads fd 0 with `fs.createReadStream(null, { fd: 0 })` and writes with `fs.writeSync(1, …)` (`process.stdin` ends at once in Electron's main process on Windows); logs go to stderr only; it exits when fd 0 ends.
- `--mcp` loads nothing of the app: `src/entry.ts` requires `./mcpStdio` or `./main`, never both; `src/mcp.ts` and `src/mcpStdio.ts` import no `./base`, no `./main`.
- MCP protocol versions: the client's if `2025-06-18` or `2025-03-26`, else `2025-06-18`. Unknown methods with an id: -32601; `server/discover` included (Claude Code sends it).
- Server name `soroka`; Claude Code at user scope; agents in this step: Claude Code and Codex only.
- `src/mcp.ts` and `src/agentAccess.ts` runtime-import only node: they load in vitest.
- Prompts and the tool's description in English; texts in uk, en, ru; logs get methods, tool names, card numbers and errors, never a draft's text.
- New settings go into `test/ui/fixture.json` and `test/settings.test.ts`'s defaults. Full suite: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run build && node tools/emit-check.cjs dist dist && npm run test:ui`, with `ELECTRON_RUN_AS_NODE` unset.
- Files staged whole; a task starts only when `git status` shows no other change in its files; never `git add -p`, never `git stash`. Places named by function or quoted code. Before touching `src/agentuse.ts`, `src/claude.ts`, `web/summary/App.vue` or `src/i18n.ts`, ask the Soroka session whether its wave-4 hotfix (live check 2026-12-14) is in them.
- Tasks end staged; commits only after the user's ok, by path, English messages, no Co-Authored-By; versions are the user's; a picture of every visual change before its commit.

## Review Focus

1. Soroka not running, or another program on its port: the tool answers an error («Soroka is not running» / «the answer was not signed by Soroka»), the MCP process stays up for the next call — Task 2 test `forward: …`.
2. A line on fd 0 that is not JSON, an empty line, two messages in one chunk, one message split across chunks: the bad line gets -32700, the rest are answered in order — Task 2 test `lines: …`.
3. The agent's arguments wrong (no chat, blank text, numbers, over 5000 characters): a tool error, no request to Soroka — Task 1 test `draftTool: …`.
4. «Доступ агентів» switched on with a program whose `mcp add` fails (not signed in, config locked): the other program still gets it, the row shows that one's error, the setting stays on — Task 3 test `apply: …`.
5. «Відповісти в чат» while a pending request card for that chat exists: the same card gets the variants, no second card — Task 4 by reading `replyFrom`, page check `reply`.

---

### Task 1: MCP messages, pure

**Files:**
- Create: `src/mcp.ts`
- Test: `test/mcp.test.ts`

**Interfaces:**
- Produces: `export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown>; run(args: Record<string, unknown>): Promise<string> }`; `export async function mcpReply(msg: unknown, tools: McpTool[], version: string): Promise<unknown | undefined>` (`undefined` = nothing to write: a notification); `export function draftTool(make: (chat: string, text: string, note?: string) => Promise<string>): McpTool` (`make` resolves the card number).

- [ ] **Step 1: Write the failing tests** in `test/mcp.test.ts`:
  - `initialize: tools only, the client's version when known` — `{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }` → `{ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'soroka', version: '0.35.0' } } }`; `'1999-01-01'` → `'2025-06-18'`.
  - `notifications: nothing written` — `{ jsonrpc: '2.0', method: 'notifications/initialized' }` → `undefined`.
  - `ping → {}`; `tools/list` → `result.tools` = `[{ name, description, inputSchema }]`, no `run`.
  - `tools/call: text content` — `run` resolves `'ok'` → `result: { content: [{ type: 'text', text: 'ok' }] }`.
  - `tools/call: a tool that throws is a tool error` — `run` rejects `new Error('no chat matches "x"')` → `result: { content: [{ type: 'text', text: 'no chat matches "x"' }], isError: true }`.
  - `errors: unknown tool -32602, unknown method or server/discover -32601, an array or no jsonrpc -32600`.
  - `draftTool: chat and text required, text at most 5000; the card number in the answer` — `run({ chat: 'Техсинк', text: ' Привіт ' })` calls `make('Техсинк', 'Привіт', undefined)`; `make` resolving `'7'` → the answer holds `#7` and `Надіслати`; `{ chat: 'x', text: '  ' }`, `{ text: 'a' }`, `{ chat: 1, text: 'a' }`, text of 5001 characters reject `chat and text required` / `text over 5000 characters`, `make` not called.
- [ ] **Step 2: Run** `npx vitest run test/mcp.test.ts` — FAIL: cannot find `../src/mcp`.
- [ ] **Step 3: Implement `src/mcp.ts`.** Errors as `{ jsonrpc, id, error: { code, message } }`. `draftTool`: name `draft_reply`; description `Put a reply into a Teams chat as a draft card in Soroka. Call it only when the user asks to put the reply into the chat. Nothing is sent: the user reads it, may edit it, and sends it with «Надіслати».`; schema `chat` (the chat's title as chat.md names it), `text`, `note` (optional); answer `Card #<n> is in Soroka's «Відповіді». Nothing is sent until the user clicks «Надіслати».`
- [ ] **Step 4: Run** `npx vitest run` — PASS.

### Task 2: `Soroka.exe --mcp`

**Files:**
- Create: `src/mcpStdio.ts`, `src/entry.ts`
- Modify: `package.json` (`"main": "dist/entry.js"`), `src/api.ts` (`POST /draft`: `notToAi(c.title)` after `find`)
- Test: `test/mcpStdio.test.ts`

**Interfaces:**
- Consumes: Task 1 `mcpReply`, `draftTool`.
- Produces: `export function lineReader(onLine: (line: string) => void): (chunk: string) => void`; `export async function forward(path: string, body: unknown, { token, port, fetchFn }: { token: string; port: number; fetchFn?: typeof fetch }): Promise<any>` (throws `Soroka is not running` on a refused connection, `the answer was not signed by Soroka` on a bad `x-sig`, the API's `error` text on a non-2xx); `export function serve(): void` (reads `token.txt` from `app.getPath('userData')`, `PORT` env or 8765).

- [ ] **Step 1: Write the failing tests** in `test/mcpStdio.test.ts`:
  - `lines: split, joined, blank skipped` — chunks `'{"a":1}\n{"b"'`, `':2}\n\n'` give lines `['{"a":1}', '{"b":2}']`; a `\r\n` ending is trimmed.
  - `forward: signs like tb.mjs, checks the answer` — a `fetchFn` stub records headers: `x-nonce` 32 hex, `x-ts` now, `x-sig` = HMAC(token, `POST\n/draft\n<ts>\n<nonce>`); a stub answer signed right resolves its JSON; signed wrong rejects `the answer was not signed by Soroka`; a stub throwing `ECONNREFUSED` rejects `Soroka is not running`; a 403 `{ error: 'у списку «Не в ШІ»' }` rejects with that text.
- [ ] **Step 2: Run** `npx vitest run test/mcpStdio.test.ts` — FAIL.
- [ ] **Step 3: Implement.** `serve()`: `app.disableHardwareAcceleration()`; `lineReader` over the fd 0 stream; each line `JSON.parse` (a bad one → `{ jsonrpc: '2.0', id: null, error: { code: -32700 } }`), `mcpReply(msg, [draftTool((chat, text, note) => forward('/draft', { chat, text, note }, …).then(r => r.draft))], app.getVersion())`, the answer written as one line; fd 0 `end` → `app.exit(0)`. `entry.ts`: `if (process.argv.includes('--mcp')) require('./mcpStdio').serve(); else require('./main');`.
- [ ] **Step 4: Run** the full suite — PASS. Then by hand: `npm run build`, and with `ELECTRON_RUN_AS_NODE` unset, `claude -p --model haiku --mcp-config <a file: command electron.exe, args [<repo>, "--mcp"]> --strict-mcp-config --setting-sources "" --no-session-persistence --allowedTools mcp__soroka__draft_reply -- "Call draft_reply with chat 'nonexistent-xyz' and text 'test'; reply with what it returned."` — the answer names the error (`Soroka is not running`, or `no chat matches` when Soroka runs); no card made.

### Task 3: «Доступ агентів до Сороки»; the hand-off sentence

**Files:**
- Create: `src/agentAccess.ts`, `web/settings/rows/AgentAccess.vue`
- Modify: `src/shared/settings.ts` (`agentAccess: on(false, { name: 'set.agentAccess', note: 'set.agentAccessNote' }, 'on')` after `agent`), `src/main.ts` (`updateSettings`: a change of `agentAccess` calls `accessChanged`), `src/agentuse.ts` (`accessChanged`, `access:state`; `toAgent` adds the sentence), `src/shared/ipc.ts`, `src/preload.ts`, `web/settings/sections.ts` (`Custom` gets `'agentAccess'`; the `set.agent` section: `{ custom: 'agentAccess' }` after `{ custom: 'agent' }`), `src/i18n.ts`, `README.md`, `README.uk.md` (the hand-off paragraph), `test/ui/fixture.json`
- Test: `test/agentAccess.test.ts`, `test/settings.test.ts`, `test/ui/settings.cjs`

**Interfaces:**
- Produces: `export type AccessAgent = 'claude' | 'codex'`; `export function accessCommands(agent: AccessAgent, on: boolean, launch: string[]): string[][]` (argument lists after the program name, run in order); `export async function applyAccess(on: boolean, deps: { found: AccessAgent[]; launch: string[]; run(agent: AccessAgent, args: string[]): Promise<void> }): Promise<Record<string, string>>` (agent → `''` done, or the error); IPC `'access:state': () => Record<string, string>` (the last result, per agent found).

- [ ] **Step 1: Write the failing tests** in `test/agentAccess.test.ts`:
  - `accessCommands: remove first, then add; off only removes` — `accessCommands('claude', true, ['C:\\S\\Soroka.exe', '--mcp'])` = `[['mcp', 'remove', 'soroka', '-s', 'user'], ['mcp', 'add', '-s', 'user', 'soroka', '--', 'C:\\S\\Soroka.exe', '--mcp']]`; `('codex', true, l)` = `[['mcp', 'remove', 'soroka'], ['mcp', 'add', 'soroka', '--', ...l]]`; `('claude', false, l)` = `[['mcp', 'remove', 'soroka', '-s', 'user']]`.
  - `apply: a failing remove is ignored; one agent's failing add leaves the other done` — `run` rejecting every `remove` and the codex `add` with `Error('config locked')` → `{ claude: '', codex: 'config locked' }`.
  - `test/settings.test.ts` `defaults are unchanged`: `agentAccess: false`.
- [ ] **Step 2: Run** `npx vitest run test/agentAccess.test.ts test/settings.test.ts` — FAIL.
- [ ] **Step 3: Implement.** `src/agentAccess.ts` stays pure; the wiring lives in `src/agentuse.ts` as `export function accessChanged(on: boolean)`, which `updateSettings` calls at run time (an `export function`, never at module load: the modules import from `./main`). `run` through the program on PATH (`onPath`, as `agents.ts` finds them), 30 s each, no shell. `launch` = `app.isPackaged ? [process.execPath, '--mcp'] : [process.execPath, app.getAppPath(), '--mcp']`. Found = `claude` on PATH → `'claude'`, `codex` → `'codex'`. The hand-off: with `settings.agentAccess` and the agent `claude-terminal`, `claude-vscode` or `codex`, the template gets `' ' + t('agent.mcp', { title: src.title })` before `agentPrompt`. `AgentAccess.vue`: the toggle as other `on` rows, under it one line per program found: «Claude Code — додано» / «Codex — <error>»; hidden with no program found. Texts: `set.agentAccess` «Доступ агентів до Сороки»; `set.agentAccessNote` «Агент (Claude Code, Codex) може покласти відповідь у «Відповіді». Сам нічого не надсилає»; `set.accessDone` «додано»; `agent.mcp` «Коли я попрошу відповідь у чат, передай її інструментом draft_reply (сервер soroka), чат «{title}».»; en and ru alike.
- [ ] **Step 4: Page check** `agentAccess` in `test/ui/settings.cjs`: stub `access:state` `{ claude: '', codex: 'config locked' }` → the row shows «додано» and «config locked»; `{}` → the lines are hidden.
- [ ] **Step 5: Run** the full suite — PASS.

### Task 4: «Відповісти в чат» in the summary tab

**Files:**
- Modify: `src/drafts.ts` (`replyFrom`, handler `summary:reply`), `src/shared/ipc.ts`, `src/preload.ts`, `web/summary/App.vue`, `src/i18n.ts`
- Test: `test/ui/summary.cjs`, `test/ui/stub-preload.cjs` if it lists invokes

**Interfaces:**
- Produces: `replyFrom(chatId: string, title: string, answer: string): Promise<void>`; IPC `'summary:reply': (chatId: string, title: string, answer: string) => unknown`.

- [ ] **Step 1: Write the failing page check** `reply`: after an answer to a question about one chat, `#reply` is visible; a click calls `summary:reply` with `['c1', <the chat's title>, <the last answer>]`; for «★ Усі чати за сьогодні» or with no question asked it is hidden.
- [ ] **Step 2: Run** `npm run build && npx electron test/ui/summary.cjs` — `reply` FAILS.
- [ ] **Step 3: Implement.** `replyFrom`: the real title from `store.readChats`, `notToAi`; the pending card of that chat that is not `improve` (as `suggestHere` finds it), else `addDraft` with `context` and `last` from `readHistory({ id, title }, 15)` through `forAi`/`line`, as `suggestHere` builds them; then `suggest(n, { hint: answer })` and `showDrafts()`. Page: `#reply` beside `#resume`; `summary.reply` «Відповісти в чат» / «Reply in the chat» / «Ответить в чат»; tip `summary.replyTip` «Три варіанти відповіді за цією відповіддю — у «Відповіді»»; shown when `talk` has an answer, `chat.value.length > 1`, not `aiOff`; disabled while `running`.
- [ ] **Step 4: Run** the full suite — PASS.

### Task 5: Pictures, live, staged

- [ ] **Step 1: Pictures.** Settings, the agent section: «Доступ агентів» off, on with both «додано», on with an error; summary: a talk with a code answer, «Продовжити в Claude» and «Відповісти в чат»; light and dark. Show them to the user; changes go back to Task 3 or 4.
- [ ] **Step 2: Packaged stdio.** `npm run dist`; with the user's ok, install it (the user quits the tray). `claude mcp get soroka` after switching «Доступ агентів» on shows `Soroka.exe --mcp`, `codex mcp get soroka` too; off → both gone; on again → one entry each.
- [ ] **Step 3: Plan mode and Codex approval.** In a terminal `claude --permission-mode plan`: «call draft_reply for chat "(вы)" with text "тест"». A card in «Відповіді» → note it, reject the card. Refused → stop and ask the user: Shift+Tab by hand, or `annotations: { readOnlyHint: true }`. The same in `codex --sandbox read-only -a on-request`: it asks, the user approves, the card comes.
- [ ] **Step 4: The whole way.** «↗» on a card of a chat the user picks → in the agent «закинь у чат» → the card; the user sends or rejects. «Відповісти в чат» under an answer → a card with three variants.
- [ ] **Step 5:** Ask the user whether «Доступ агентів» stays on.
- [ ] **Step 6: Stage** after the user's ok: Commit 1 the spec and this plan; Commit 2 `src/mcp.ts src/mcpStdio.ts src/entry.ts src/agentAccess.ts src/api.ts src/main.ts src/agentuse.ts src/drafts.ts src/shared/settings.ts src/shared/ipc.ts src/preload.ts src/i18n.ts web/settings web/summary package.json README.md README.uk.md test/mcp.test.ts test/mcpStdio.test.ts test/agentAccess.test.ts test/settings.test.ts test/ui/fixture.json test/ui/settings.cjs test/ui/summary.cjs` (plus `test/ui/stub-preload.cjs`, `test/ui/shots.cjs` if changed). One code commit: Tasks 3 and 4 share `src/i18n.ts`, `src/shared/ipc.ts`, `src/preload.ts`, and files are staged whole.
- [ ] **Step 7: Hand over.** A message to the Soroka session: what was done (commits, the MCP module and entry, `POST /draft` with «Не в ШІ», the setting, what was checked live and what not), and the later scope of the spec's «MCP decisions» for it to carry on.

## Commits

1. `Agent reply through MCP: the design and the plan`
2. `Soroka.exe --mcp: the agent puts a reply into the chat as an answer card (draft_reply); «Доступ агентів до Сороки» adds Soroka to Claude Code and Codex; «Reply in the chat» under an answer in the summary tab`
