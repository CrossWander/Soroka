# Agents through Soroka, the rest — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an agent with Soroka added writes notes into «(вы)», asks a colleague through a card the user sends, gets the
answer back; Gemini CLI and VS Code get Soroka like Claude Code and Codex, and nothing is left after an uninstall.

**Architecture:** three MCP tools beside `draft_reply` (`src/mcp.ts`), forwarded by `Soroka.exe --mcp` (`src/mcpStdio.ts`) to
three new signed API routes (`src/api.ts`); the question lives in its card (`Draft.ask`), its answers are read from the chat
by pure helpers (`src/askAnswers.ts`) and the main-process side (`src/asks.ts`). The setting's program list grows by Gemini
and VS Code (`src/agentAccess.ts`, a new `src/accessRun.ts` shared with `Soroka.exe --mcp-remove`).

**Tech Stack:** Electron 45, TypeScript, Vue 3, vitest, the UI harness in `test/ui/*.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-13-agent-notes-questions-answers-design.md`

## Global Constraints

- Only a note reaches Teams without the user's click; a question goes only by the card's «Надіслати».
- Waits: one call at most 50 s (POST included); a question «fresh» for 10 minutes from `ask.at`; a look every 5 s.
- Notes: at most 20 in a rolling hour; text and question 1–5000 characters.
- Every MCP request carries `?via=mcp` and `project` = `path.basename(process.cwd())` of the MCP process.
- Tool descriptions and answers in English, no Ukrainian button names in them (as `draft_reply`'s test checks).
- The signature in the question's text: a blank line, then `— питає агент з <project>` (three languages by the app's language).
- The log gets counts, numbers and states, never a note's, question's or answer's text.
- Commits only after the user's ok, by path, English messages, no Co-Authored-By. No version bump.

## Review Focus

- A colleague's answer followed by the user's own «дякую» is still the answer (local data read at every look) — test in Task 2.
- A person on «Не в ШІ» answering: the author comes, the text does not — test in Task 2.
- The 21st note in an hour is refused, the next hour's first goes — test in Task 2.
- `answers` with a number of a card that is not this project's question gives «no such question», never another card — test in Task 2.
- A slow POST /ask leaves the wait less time, never more than 50 s in all — test in Task 1.

---

### Task 1: The three tools and the stdio side

**Files:**
- Modify: `src/mcp.ts`, `src/mcpStdio.ts`
- Test: `test/mcp.test.ts`, `test/mcpStdio.test.ts`

**Interfaces:**
- Consumes: `Question`, `Answer` types from `src/askAnswers.ts` (Task 2; create the file with the types first if Task 2 is not done).
- Produces:
  - `noteTool(note: (text: string) => Promise<void>): McpTool` — name `note_to_self`.
  - `askTool(ask: (chat: string, question: string) => Promise<string>, wait: (n: string, budgetMs: number) => Promise<string>, now?: () => number): McpTool` — name `ask_colleague`.
  - `answersTool(wait: (n: string, budgetMs: number) => Promise<string>, list: () => Promise<string>): McpTool` — name `answers`, argument `question` (number or string), optional.
  - `waitAnswer(n: string, budgetMs: number, look: (n: string) => Promise<Question | undefined>, opts?: { sleep?: (ms: number) => Promise<void>; now?: () => number; everyMs?: number }): Promise<string>`.
  - `answersText(qs: Question[]): string`.
  - `answerLines(reply: (msg: unknown) => Promise<unknown | undefined>, write: (o: unknown) => void): (line: string) => void` in `mcpStdio.ts`.
  - API bodies: `POST /note?via=mcp {text, project}` → `{noted: true}`; `POST /ask?via=mcp {chat, question, project}` → `{question: n}`; `POST /answers?via=mcp {q?, project}` → `{questions: Question[]}` (POST, not the spec's GET: `forward` signs POSTs — ruling).

- [ ] **Step 1: Write the failing tests** in `test/mcp.test.ts`:
  - `noteTool`: text required, 5000 max, trimmed; answer `Noted in the user's Teams chat «(you)».`; no Cyrillic in description/answer.
  - `askTool`: chat and question required; `ask` gets trimmed args; `wait` gets the card number and `50_000 − (time the ask took)`: with `now` stepping 0 → 20_000, `wait` gets `30_000`.
  - `answersTool`: `{ question: 7 }` → `wait('7', 50_000)`; `{}` → `list()`.
  - `waitAnswer` with a fake clock and sleep: returns at once on `state: 'answered'`, `'rejected'`, `fresh: false`, or `inCall`; otherwise looks every 5 s and stops before passing the budget (budget 12_000 → 3 looks); `look` → `undefined` gives `No question #7 from this project.`
  - `answersText`: the next step per state — `unsent` + fresh: `Call answers with question 7 to keep waiting`; `sent` + fresh: the same; not fresh and no answers: `No answer within 10 minutes` and `tell the user`; `rejected`: `The user did not send question #7.`; answered: each `who: text`; a hidden one: `who: (text hidden by the user's «Not to AI» list)`; `inCall`: `Soroka is in a call`.
  In `test/mcpStdio.test.ts`: `answerLines` — a call whose reply resolves after 50 ms does not hold a second line's reply (the second is written first); a bad line writes the -32700 parse error.

- [ ] **Step 2: Run** `npx vitest run test/mcp.test.ts test/mcpStdio.test.ts` — Expected: FAIL, the new exports are missing.

- [ ] **Step 3: Implement** the Produces above in `src/mcp.ts`; in `mcpStdio.ts` replace the `queue` with `answerLines` (each line answered on its own; JSON-RPC ids pair the answers) and register the three tools: `project = path.basename(process.cwd())`; `look = n => forward('/answers?via=mcp', { q: n, project }).then(r => r.questions[0])`; `list = () => forward(…{ project }).then(r => answersText(r.questions))` (empty list: `No questions from this project in the last 7 days.`). Descriptions as the spec's «Tool descriptions».

- [ ] **Step 4: Run** `npx vitest run test/mcp.test.ts test/mcpStdio.test.ts && npx tsc --noEmit -p .` — Expected: PASS, tsc clean.

### Task 2: The routes, the question in its card, its answers

**Files:**
- Create: `src/askAnswers.ts` (pure, loads in vitest), `src/asks.ts` (main process)
- Modify: `src/shared/drafts.ts` (types), `src/api.ts`, `src/drafts.ts` (`sendDraft`, two lookups), `src/watcher.ts:217`, `src/i18n.ts`
- Test: `test/askAnswers.test.ts`, `test/agentAccess.test.ts` (the refusal of the new routes)

**Interfaces:**
- Produces:
  - `src/shared/drafts.ts`: `export type Answer = { id: string; who: string; text: string; hidden?: boolean }`; `export type Asked = { project: string; question: string; at: number; sent?: number; seen?: string; answers?: Answer[] }`; `Draft.ask?: Asked`.
  - `src/askAnswers.ts`: `FRESH_MS = 600_000`; `type Question = { n: string; chat: string; question: string; state: 'unsent' | 'rejected' | 'sent' | 'answered'; fresh: boolean; answers: Answer[]; inCall?: boolean }`;
    `noteAllowed(times: number[], now: number): number[] | null` (the hour's times with `now` added, or null at 20);
    `answersIn(msgs: { id: string; author: string; mine: boolean; text: string }[], sent: number, hidden: (who: string) => boolean): Answer[]` (not mine, `Number(id) > sent − 5000`, the last 20);
    `mergeAnswers(kept: Answer[], found: Answer[]): Answer[]` (by id, kept first);
    `readNow(ask: Asked, entryKey: string, local: boolean): boolean` (`!!ask.sent && (local || entryKey !== ask.seen)`; ruling: the spec's «last message newer than ask.sent» is dropped — the drawn list has no message time to compare, the key change covers it);
    `questionView(n: string, d: Draft, now: number, inCall?: boolean): Question` (answered if any answers; pending → unsent; `ask.sent` → sent; else rejected);
    `replyCard(d: Pick<Draft, 'kind' | 'ask'>): boolean` (`kind !== 'improve' && !ask`).
  - `src/asks.ts`: `note(text: string, project: string): Promise<void>`, `ask(chat: string, question: string, project: string): Promise<string>`, `answers(q: string | undefined, project: string, inCall: boolean): Promise<Question[]>`.

- [ ] **Step 1: Write the failing tests** in `test/askAnswers.test.ts`:
  - `noteAllowed`: 20 times within the hour → null; the oldest 61 min ago → allowed, the list without it plus now.
  - `answersIn`: `[mine question id 1000, colleague id 2000, mine «дякую» id 3000]`, sent 1000 → the colleague's only; a colleague's id 900 with sent 1000 → kept (5 s drift), id −6000 relative → dropped; a hidden author → `{ who, text: '', hidden: true }`; 25 answers → the last 20.
  - `mergeAnswers`: kept `[a]`, found `[a, b]` → `[a, b]`; found without `a` (scrolled out) → `[a, b]`.
  - `readNow`: unsent → false; local → true; screen → only when the key differs from `seen`.
  - `questionView`: the four states; `fresh` false at `at + 600_001`; `inCall` passed through.
  - `replyCard`: improve → false; with ask → false; incoming → true.
  In `test/agentAccess.test.ts`: `agentRefused` refuses `/note?via=mcp`, `/ask?via=mcp`, `/answers?via=mcp` while off.

- [ ] **Step 2: Run** `npx vitest run test/askAnswers.test.ts test/agentAccess.test.ts` — Expected: FAIL (no module).

- [ ] **Step 3: Implement** `src/askAnswers.ts`, the types, then `src/asks.ts`:
  - `note`: `noteAllowed` over a module-level list (refused: `t('err.noteLimit')`); the self-chat `(await store.chats())?.find(c => c.type === 'self') ?? await teams.selfChat()`; `inChat(self.id, () => teamsSend.send(self, t('mcp.note', { project, text })))`; log `note from <project>`.
  - `ask`: `find` + `notToAi` as `/draft`; `addDraft({ chatId, title, note: t('mcp.askNote', { project }), last: '', text: `${question}\n\n— ${t('mcp.signed', { project })}`, kind: 'request', from: 'ai', preview: c.preview, ask: { project, question, at: Date.now() } })`; the toast as `/draft` (`t('toast.agentAsks', { project })`); log `question #n from <project>`.
  - `answers`: the cards with `ask.project === project` (with `q`: only that number, else every one, newest first); for each sent one and not `inCall`: the chat from `store.readChats`, `key = time|preview`; `readNow` → `store.history(c, 30)` when `store.state() === 'ok'`, else `readHistory(c, 30)` and `ask.seen = key`; `ask.answers = mergeAnswers(kept, answersIn(msgs, ask.sent, skippedAuthor))`; `saveState()` when changed; return `questionView`s.
  - `api.ts`: the `agentRefused` check moves to the top, after the signature, for every route; `POST /answers` before `chatsBack` (`status === 'call'` → `inCall`), `POST /note` and `POST /ask` after it; each validates its body with `need`.
  - `drafts.ts`: `sendDraft` success with `d.ask` → `d.ask.sent = Date.now()`; lines 36 and 57 use `replyCard`; `watcher.ts:217` too.
  - `i18n.ts`: `mcp.note` `📝 агент з {project}: {text}`, `mcp.signed` `питає агент з {project}`, `mcp.askNote` `Агент з {project} питає`, `toast.agentAsks` `Агент з {project} хоче спитати`, `err.noteLimit` `Не більше 20 нотаток на годину` — three languages.

- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit -p .` — Expected: all PASS, tsc clean.

### Task 3: The ask card

**Files:**
- Modify: `web/drafts/DraftCard.vue`, `test/ui/fixture.json` (a card with `ask`), `test/ui/drafts.cjs`, `test/ui/shots.cjs` (drafts state `ask`)

- [ ] **Step 1: Write the failing UI check** `ask` in `test/ui/drafts.cjs`: on the card with `ask`, `.suggest`, `.react`, `.quote`, `.quick button`, `.variants button` and the «↗» link are hidden; the field holds the text with the signature; «Надіслати», «Відхилити», «Відкрити чат», the snooze select are shown.
- [ ] **Step 2: Run** `npm run build && npx electron test/ui/drafts.cjs` — Expected: FAIL on `ask`.
- [ ] **Step 3: Implement** `const asks = computed(() => !!props.d.ask)` in `DraftCard.vue`, joined to the existing `:hidden` of those elements; variants and quick replies not drawn for it.
- [ ] **Step 4: Run** the suite: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run build && npm run test:ui && node tools/emit-check.cjs dist dist` — Expected: exit 0, every page passed.
- [ ] **Step 5: Shots** `npx electron test/ui/shots.cjs drafts dist/ui/drafts/index.html <scratchpad>` (light and dark); show the user.
- [ ] **Step 6: Commit after the user's ok** (Tasks 1–3, one feature), by path:
  `git add src/mcp.ts src/mcpStdio.ts src/askAnswers.ts src/asks.ts src/shared/drafts.ts src/api.ts src/drafts.ts src/watcher.ts src/i18n.ts web/drafts/DraftCard.vue test/mcp.test.ts test/mcpStdio.test.ts test/askAnswers.test.ts test/agentAccess.test.ts test/ui/fixture.json test/ui/drafts.cjs test/ui/shots.cjs && git commit -m "…" -- <same files>`

### Task 4: Gemini CLI, VS Code, uninstall

**Files:**
- Create: `src/accessRun.ts` (Node, no Electron), `src/mcpRemove.ts`
- Modify: `src/agentAccess.ts`, `src/agentuse.ts`, `src/entry.ts`, `build/installer.nsh`, `web/settings/rows/AgentAccess.vue`, `src/i18n.ts` (`set.agentAccessNote`), `README.md`, `README.uk.md`
- Test: `test/agentAccess.test.ts`

**Interfaces:**
- Produces:
  - `AccessAgent = 'claude' | 'codex' | 'gemini' | 'vscode'`; `ACCESS_AGENTS` with all four.
  - `accessCommands('gemini', on, launch)`: remove `['mcp', 'remove', '-s', 'user', 'soroka']`, add `['mcp', 'add', '-s', 'user', 'soroka', …]` — whether `--` goes before the command is read from Gemini CLI's source (`packages/cli/src/commands/mcp/add.ts`) in Step 1, and the test pins what it says.
  - `accessCommands('vscode', on, launch)`: remove `['mcp.json', 'remove']` (Soroka's own removal, `args[1] === 'remove'` like the others), add `['--add-mcp', JSON.stringify({ name: 'soroka', command: launch[0], args: launch.slice(1) })]`.
  - `withoutSoroka(text: string): string | null` — the file without `servers.soroka`, indented as it was (a tab or the spaces it uses); null when there is none; throws on what does not parse.
  - `codeCli(cmdText: string): [string, string] | null` — Code.exe and cli.js, relative to the .cmd's folder, from its `"%~dp0..\Code.exe" "%~dp0..\<hash>\resources\app\out\cli.js"` line.
  - `applyAccess`: a remove error carrying `report: true` is reported (the VS Code file it could not parse, with its path); other remove errors are ignored as now.
  - `tellsAgent`: `gemini` → `gemini`.
  - `src/accessRun.ts`: `accessFound(): AccessAgent[]` (`claude`, `codex`, `gemini` by their names, `vscode` by `code`), `runAccess(agent: AccessAgent, args: string[]): Promise<void>` (VS Code remove: edit `%APPDATA%\Code\User\mcp.json`, a parse failure throws with `report: true` and the path; VS Code add: Code.exe with `[cli.js, ...args]` and `ELECTRON_RUN_AS_NODE=1`, no cmd.exe; the rest: `ai.run(onPath([agent]), args, { timeout: 30_000 })`).
  - `src/mcpRemove.ts`: `removeAll(): Promise<void>` — `applyAccess(false, { found: accessFound(), launch: [], run: runAccess })`, logs to stderr, then `app.exit(0)`; `entry.ts` sends `--mcp-remove` to it before anything of the app loads.

- [ ] **Step 1: Read Gemini CLI's `mcp add` source** (web, the `google-gemini/gemini-cli` repository) for how arguments after the command pass; write down the finding in the ledger.
- [ ] **Step 2: Write the failing tests** in `test/agentAccess.test.ts`: gemini and vscode commands as above (the JSON round-trips with a path holding spaces and backslashes); `withoutSoroka` on a tab-indented file with two servers → the other kept, tabs kept; no `soroka` → null; a file with a `//` comment → throws; `codeCli` on the real line `"%~dp0..\Code.exe" "%~dp0..\c1c08d4bc3\resources\app\out\cli.js" %*` → `['..\\Code.exe', '..\\c1c08d4bc3\\resources\\app\\out\\cli.js']`; `applyAccess(false, …)` with a vscode remove throwing `report: true` → its message in the result; `tellsAgent('gemini', true, { gemini: '' })` → true.
- [ ] **Step 3: Run** `npx vitest run test/agentAccess.test.ts` — Expected: FAIL.
- [ ] **Step 4: Implement** the Produces; `agentuse.ts` `accessChanged` uses `accessFound`/`runAccess`; `installer.nsh` `customUnInstall` runs only `"$INSTDIR\Soroka.exe" --mcp-remove` (not on update, as now); `AgentAccess.vue` names `gemini: 'Gemini CLI'`, `vscode: 'VS Code'`; `set.agentAccessNote` (three languages): an agent (Claude Code, Codex, Gemini, VS Code) can put a reply or a question to a colleague into «Відповіді» — they go only on your click — and write a note into your «(ви)» chat at once; the READMEs' agents line says the same.
- [ ] **Step 5: Run** the full suite (as Task 3 Step 4) — Expected: exit 0.
- [ ] **Step 6: Live, VS Code only** (installed here; nothing sent anywhere): with the dev build, the switch on → `mcp.json` has `soroka`, off → gone, the user's other servers untouched (diff of the file before and after). The user's own file: copy it to the scratchpad first, restore it if anything differs beyond `soroka`.
- [ ] **Step 7: Commit after the user's ok**, by path: `src/accessRun.ts src/mcpRemove.ts src/agentAccess.ts src/agentuse.ts src/entry.ts build/installer.nsh web/settings/rows/AgentAccess.vue src/i18n.ts README.md README.uk.md test/agentAccess.test.ts`.

### Task 5: Docs and the final review

- [ ] **Step 1:** commit the spec and this plan after the user's ok (`docs: …`).
- [ ] **Step 2:** the whole-range review (`review-package` from e411920 to HEAD) by a fresh reviewer on the most capable model; one fix pass for Critical/Important, each RED→GREEN.
- [ ] **Step 3:** the installer (`npm run dist`) and the install waiter only when the user asks; the live check of the spec's «To check live» is separate (Monday or later), with the user for the colleague's answer.
