# Agents through Soroka, the rest: notes to self, questions to colleagues, their answers, Gemini and VS Code

The second step of «Доступ агентів до Сороки». Builds on `2026-12-12-agent-reply-through-mcp-design.md` (step 1:
`Soroka.exe --mcp`, the tool `draft_reply`, the setting; commits 27095f7, e411920) and on the user's decisions of 2026-12-07/08
and 2026-12-12.

## What and why

- **Today:** an agent (Claude Code, Codex) with Soroka added can put a reply into a chat as a card; the user sends it. It cannot
  note anything for the user, cannot ask a colleague what it needs to know, and never learns the answer: the user relays both
  ways by hand. Gemini CLI and Copilot in VS Code do not get Soroka at all.
- **Goal:** the agent, in its own window, writes a note into the user's self-chat «(вы)»; asks a colleague in an existing chat
  through a card the user sends; gets the colleague's answer back without the user relaying it. Colleagues using Gemini CLI or
  Copilot in VS Code get the same as Claude Code and Codex.

## The user's decisions

- 2026-12-07: a colleague's answer back to the agent — (1) the agent waits up to ~10 min, (2) a tool «відповіді» to look later;
  (3) Soroka waking the agent comes later, not here.
- 2026-12-08: only existing chats; stdio; the setting registers Soroka with the programs' own commands, among them Gemini CLI
  (`gemini mcp add`) and VS Code (`code --add-mcp`).
- 2026-12-12: notes go to «(вы)» at once, without a click; a question to a colleague goes only after the user's click on its
  card, signed «питає агент з <проєкт>». Approach A for the wait (below). The calls below marked «my call» were shown to the
  user the same day and accepted as a set.

- 2026-12-13, after the live check: no signature in the question — it goes as the agent wrote it, with 🤖 by the label
  setting like any AI text; the card's note in Soroka still names the agent's project.

## Goals, non-goals, anti-goals

- Goals: the three tools below in every agent Soroka is added to; Gemini CLI and VS Code added and taken out like Claude Code
  and Codex; nothing of Soroka left in any of them after it is uninstalled.
- Non-goals: Soroka waking the agent when an answer comes (3, later); a new chat with someone the user never wrote to; reading
  chats over MCP (`chat.md` and the API carry them); following a colleague's answer by Teams' reply threads.
- Anti-goals: anything but a note reaching Teams without the user's click; a looping agent flooding «(вы)»; the agent getting
  text from a chat or a person on «Не в ШІ»; the token leaving Soroka's processes (as step 1).

## Approaches

**How the agent waits for an answer** (picked: A, the user 2026-12-12).
- A. *Each call waits at most 50 s.* No answer yet: it says «still waiting, question #N»; the agent calls `answers` with that
  number again. Soroka counts 10 minutes from the question and, past them, answers at once: «no answer within 10 minutes;
  check later». Works in every agent: Codex cuts a tool call at 60 s (`tool_timeout_sec`, which `codex mcp add` cannot set).
- B. *One call for the whole 10 minutes.* Simpler for the agent, but Codex cuts it after a minute, and Claude Code would need
  registering with a timeout of its own.

**Taking Soroka out of VS Code** (picked, my call, accepted): VS Code has `code --add-mcp` and no command to remove a server.
Soroka removes its own `soroka` entry from VS Code's user `mcp.json`; a file it cannot parse is left as it is and the row says
where it is. Otherwise the entry would outlive Soroka. This departs from «only the programs' own commands».

## Design

### The tools (`src/mcp.ts`, beside `draftTool`; forwarded by `mcpStdio.ts` as `draft_reply` is)

Every request says `?via=mcp`; with «Доступ агентів» off Soroka refuses it (`agentRefused`, already per URL); «Не
використовувати ШІ» refuses all as today. Each request carries `project`: the base name of the MCP process's working folder
(`process.cwd()`), the folder the agent was started in (my call).

1. **`note_to_self { text }`** → `POST /note?via=mcp { text, project }`. Soroka sends `📝 <агент з <project>>: <text>` (three
   languages by the app's language) into the self-chat (`store.chats()` type `self`, else `teams.selfChat()`) through
   `inChat` + `teamsSend.send`, without the AI label (only the user reads it). At most 20 an hour, counted in memory
   (my call); past that, a tool error saying so. Text 1–5000 characters. A compose box holding the user's own unsent text
   refuses as for cards (`boxTaken`): the tool error says so. Tool text: «Noted in the user's Teams chat «(you)».»
2. **`ask_colleague { chat, question }`** → `POST /ask?via=mcp { chat, question, project }`. The chat by `find` as `/draft`
   does (existing chats only, `notToAi`). Soroka adds a card: `kind: 'request'`, `from: 'ai'`, `note` «Агент з <project>
   питає», `text` = the question, a blank line, `— питає агент з <project>` (the signature in the text: what goes is what the
   user sees, and the user may edit it — my call), and a new field `ask: { project, at }` (`at` = when asked). A toast as for
   `/draft`, its click opens «Відповіді». Answer `{ question: n }` (the card's number). Then the MCP process waits as
   `answers` with that number does, and its text is that of `answers`.
3. **`answers { question? }`** → `GET /answers?via=mcp&q=<n>` or `&project=<project>`.
   - With a number: the question's state and answers. While nothing came and the question is younger than 10 minutes (from
     `ask.at`), the MCP process asks again every 5 s, up to 50 s for this call; past 10 minutes it answers at once.
   - Without: every question of this project of the last 7 days (cards keep 7 days, `base.ts`), newest first, with its
     state and answers; no wait.
   - States: waiting for the user to send it; not sent (rejected, or a day untouched); sent, no answer yet; answered. The
     texts tell the agent what to do next: call again with the number, stop and tell the user, or check later.

**Tool descriptions** say: `note_to_self` — only for what the user asked to note or be reminded of, sent at once, at most 20 an
hour. `ask_colleague` — only when the user asks to ask someone; it goes after the user's click, signed; waits up to 50 s, then
keep waiting with `answers` and the number, up to 10 minutes from asking. `answers` — as above.

### The answer (main process)

- When the card is sent (`sendDraft` success) and has `ask`, Soroka sets `ask.sent` (now). A rejected card or one gone after a
  day is «not sent».
- `GET /answers` for a sent question reads the chat (my call, after the builder check: an answer must not be lost when the
  user writes in the chat — «дякую» — before the agent looks again):
  - Teams' local data on: the chat's history from it at every look (`store.history`, cheap, no chat opened).
  - Local data off: on screen (`readHistory`), which opens the chat and Teams marks it read — accepted, the user asked for the
    answer — and only when the chat's entry in the list (time and preview) changed since the last read of this question
    (`ask.seen`) and its last message is newer than `ask.sent`: right after the click the user's own question is the newest,
    and every 5 s would open the chat for nothing.
- Answers: the messages not the user's whose id, Teams' server time in ms, is past `ask.sent − 5 s` (the id is that time, as
  `aiuse.ts` `when(id)` already takes it; the 5 s cover the clock's drift, a colleague's message in the 5 s before the click
  is taken too). In a group every such message counts, up to the last 20, each with its author. A person on «Не в ШІ»: the
  author, «text hidden»; the chat itself cannot be on the list (`ask_colleague` refused it).
- Answers found are kept in the card (`ask.answers`, with `ask.seen`), so a later message in the chat or a restart does not
  lose them; each look adds the new ones.
- During a call Soroka does not load the chats for a look (every other API request does, `chatsBack`): `answers` gives what
  is kept and says «Soroka is in a call: look again after it» (my call: a poll every 5 s would bring the chats page into
  every call, what 02f9e39 took out).

### Notes for the builder (from the builder check)

- Ask cards are left out wherever the code takes «the chat's pending card» to answer the chat: `suggestHere`, `replyFrom`,
  `nudge`, as in the watcher; else AI reply variants land in a question.
- The MCP process answers a call while another waits (no 50 s wait holds the stdio queue); the POST and the wait together stay
  under 50 s (Codex: 60 s).
- An ask card sent as written gets the 🤖 label as any AI card does (the `label` setting).
- The 20 notes an hour: a rolling hour.

### The card

- An ask card is never taken by the chat's next message: the watcher's «one card per chat» (`old`) skips cards with `ask`, as
  it skips `improve`; the colleague's message makes its own card. `closeAnswered` closes an ask card only after a day
  untouched (`requestDone` with `from: 'ai'` does already: check it covers it).
- On an ask card the buttons that answer the chat go: ✨ variants, 😊, «quote», quick replies, «↗ Розібрати в агенті». Left:
  the field, «Надіслати», «Відхилити», «Відкрити чат», «Нагадати пізніше». A picture before the commit.

### Gemini CLI and VS Code («Доступ агентів до Сороки», `agentAccess.ts`)

- `AccessAgent` gains `gemini` and `vscode`; found by `onPath(['gemini'])` and `onPath(['code'])`.
- Gemini: remove `mcp remove -s user soroka`; add `mcp add -s user soroka <exe> --mcp` — how Gemini CLI passes an argument
  starting with `--` (`--` before the command or not) is read from its source, not guessed; Gemini is not installed here, so
  it is not checked live.
- VS Code: add `--add-mcp {"name":"soroka","command":"<exe>","args":["--mcp"]}` (from source: Electron and the app's folder
  first, as `launch()`); remove = Soroka deletes `servers.soroka` from `%APPDATA%\Code\User\mcp.json` (a pure function over
  the file's text, tested; JSON with comments or anything that does not parse: left, the row says the path). Which file
  `--add-mcp` writes when VS Code has profiles is checked live (VS Code is installed here); the JSON argument must reach Code
  intact through `code.cmd`.
- Uninstall: `build/installer.nsh` `customUnInstall` runs `"$INSTDIR\Soroka.exe" --mcp-remove`, which takes Soroka out of
  every program found, the VS Code file too, and exits (an entry like `--mcp`: no window, no single-instance lock, nothing
  of the app loaded). It replaces the per-program commands there now.
- The setting's note (`set.agentAccessNote`) and the READMEs say what agents can now do: a reply or a question to a colleague
  as a card, sent only on the user's click; a note into «(вы)» at once.

## To check live

- Claude Code and Codex start `Soroka.exe --mcp` in the project folder (`project` from `process.cwd()`); if one does not,
  ask the client its roots (`roots/list`) instead.
- A note from Claude Code into «(вы)»; the twenty-first in an hour refused.
- A question: only in «(вы)» while testing alone (its card, the click, the signature in Teams); an answer from a colleague
  only with the user, on a chat the user picks.
- VS Code: `code --add-mcp` adds it, Copilot sees the tools, switching off removes the entry; uninstall leaves nothing in
  Claude Code, Codex, VS Code.

## Left to the builder

The routes' and fields' exact names beyond those above, the wording in three languages, the order of the work.
