# An agent's answer comes back to the chat: Soroka's MCP server, its first tool

A small change, the first step of «Доступ агентів до Сороки». Builds on `2026-11-13-ask-and-agent-handoff-design.md` and
`2026-12-05-triage-mark-and-ask-with-code-design.md`, and on the user's MCP decisions of 2026-12-07/08 (made in the Soroka
working session, not written down until now).

## What and why

- **Seen elsewhere:** the user's team lead gets a message from the group chat in Telegram, picks an action (look into the
  logs and the like), gets a reply proposed, refines it in a few rounds, and it goes out. The user wants the same on his own
  computer, without Telegram and without a machine that is always on: he turns his computer off.
- **Today:** «↗ Розібрати в агенті» (a card, the summary tab) writes the chat to `chat.md` and opens the user's agent in the
  project folder. There the agent has everything the user connected to it: code, logs, Jira. Nothing brings its answer back:
  the reply is copied into Teams by hand (only the maintainer has a way back, the `teams-bridge` skill's `tb.mjs draft`).
  A question answered in the summary tab has no way to a reply either.
- **Goal:** in the agent's window the user says «закинь у чат», the agent hands Soroka the exact text, and an answer card
  comes into «Відповіді». The user edits it, «✍ Покращити текст» if he likes, and sends it. Under an answer in the summary
  tab, «Відповісти в чат» does the same without an agent.

## The MCP decisions this builds on (the user, 2026-12-07/08)

- An MCP server inside Soroka, for every agent, not a Claude-only skill or plugin.
- Run as `Soroka.exe --mcp` over stdio; that process forwards each call to the running Soroka through its signed local API,
  as `tb.mjs` does. No Node needed; the token never leaves Soroka's processes. HTTP MCP with the token in a header was
  turned down: a program holding the port first would get the token.
- A setting «Доступ агентів до Сороки», off by default: on, Soroka adds itself to the AI programs found, with their own
  commands; off, it takes itself out. Nobody edits a config by hand.
- Only chats that exist; no new chat with someone the user never wrote to.
- Later scope, not this change (handed back to the Soroka session): notes to the user's self-chat, questions to a colleague
  sent after the user's click with «питає агент з <проєкт>», the colleague's answer back to the agent (the agent waits up
  to ~10 min; a tool «відповіді» to look later; Soroka waking the agent comes after).

## Goals, non-goals, anti-goals

- Goals: the way back from the agent's window into the chat; an answer in the summary tab turned into a reply; it works
  for colleagues with whatever tools their own agent has.
- Non-goals: Telegram or any remote control; a background «з інструментами» box (approach 2 below, not picked); the later
  scope above; reading chats over MCP (`chat.md` already carries the chat).
- Anti-goals: anything reaching Teams without the user's «Надіслати»; the API token (`token.txt`) leaving Soroka's own
  processes.

## Approaches

**Where the looking-into happens** (picked: 1).
1. *In the agent's window* — it has the user's own tools and asks before each action; Soroka needs no settings for tools.
2. *In the background, a box «з інструментами»* — no window, but a setting listing allowed tools, and only read-only ones:
   nobody approves each call while the agent reads colleagues' messages. More code and settings.

**How the answer comes back** (picked: B).
- A. *Soroka reads the Claude Code session's transcript* on a button «Забрати відповідь з Claude». No setup, but a trip
  back to Soroka, a guess which message is the reply, Claude Code only.
- B. *Soroka's MCP server with one tool, «a reply draft for a chat»* — the exact text, the card at once, any agent with MCP.

**How the agent reaches Soroka** (decided 2026-12-08: stdio). `Soroka.exe --mcp` (picked) / HTTP `/mcp` with a token in a
header (turned down: the token leaves) / a Node script beside `tb.mjs` (turned down: Node is not everywhere).

## The stdio probe (2026-12-12, Electron 45.6.1, a scratch app, not Soroka)

- `process.stdin` in Electron's main process on Windows ends at once. Reading fd 0 directly
  (`fs.createReadStream(null, { fd: 0 })`) and writing with `fs.writeSync(1, …)` works; Cyrillic intact.
- Electron writes `\r\n` to stdout at start, before any app code, in every mode. Claude Code 2.1.345 (`claude -p` with
  `--mcp-config`) and Codex (`codex exec`) both took it: initialize, tools/list, and in Claude Code a tool call answered.
- First answer ~0.45 s after the spawn; main process ~60 MB; it exits when stdin closes.

## Design

1. **`Soroka.exe --mcp`.** A new entry (`package.json` `main`) sends `--mcp` to an MCP module before anything of the app
   loads: no single-instance lock, no window, no data move, no Teams. The module speaks MCP over stdio (newline-delimited
   JSON-RPC, fd 0 / fd 1, logs to stderr): `initialize` (capabilities: tools), notifications ignored, `ping`, `tools/list`,
   `tools/call`, other methods -32601. It exits when stdin closes.
2. **The tool `draft_reply`** `{ chat, text, note? }`: the MCP process sends a signed `POST /draft` to the running Soroka
   with `token.txt` from Soroka's data folder, and checks the answer's signature, as `tb.mjs` does. It answers «card #N is
   in Soroka's «Відповіді»; nothing is sent until the user clicks «Надіслати»». Soroka not running, a chat not found or
   found twice, the «Не в ШІ» list, «Не використовувати ШІ»: a tool error (`isError`) with the reason. Its description:
   call it only when the user asks to put the reply into the chat; the user sends it. `POST /draft` gains the «Не в ШІ»
   check (`notToAi`) it lacks today: a session must not get round the list.
3. **The setting «Доступ агентів до Сороки»** (`agentAccess`, off), in the agent's section. On: for each program found,
   its own commands — Claude Code `claude mcp remove soroka -s user`, then `claude mcp add -s user soroka -- <exe> --mcp`;
   Codex `codex mcp remove soroka`, then `codex mcp add soroka -- <exe> --mcp`. Off: the remove commands. `<exe>` is
   Soroka's own executable (`process.execPath`; from source, Electron with the app's folder before `--mcp`). The row lists
   each program with «додано» or the error. Claude Code's user scope covers its terminal and VS Code alike. Gemini CLI
   and Copilot in VS Code (both in the 2026-12-08 decision) wait for a later step, pending the user's ok: Gemini is not
   installed here to check, and `code --add-mcp` has no command to take the server out again.
4. **The hand-off request** (`agent.prompt`, `agent.promptAsk`, three languages): with «Доступ агентів» on and the agent
   Claude Code or Codex, one more sentence: when I ask for the reply in the chat, pass it with `draft_reply` (server
   `soroka`), chat «<title>». Otherwise unchanged.
5. **«Відповісти в чат» in the summary tab**, beside «Продовжити в Claude», under the last answer to a question about one
   chat — a «дивитись код» answer or one of the AI chosen in the settings, so it works without Claude Code too (the user's
   question, 2026-12-12): a request card for that chat and the reply model's variants with the answer as the user's note —
   the existing `suggest(n, { hint })`, «what the reply must say». The card comes into «Відповіді» as «Запропонувати
   відповідь» does.

## Told to send (2026-12-24)

The first live hand-off of a channel post: the user told the agent to send, and still had to press «Надіслати» twice, the second time
because a colleague had answered meanwhile. The user: «раз уже сказал отправлять», no more asking; and «ответы должны быть на
украинском и человечно».

- **`send: true`** in `draft_reply`: only when the user, in the agent's session and in their own words, told it to send. A card with the
  text and «Скасувати» stands for 10 s, the mouse on it stops the count, then the reply goes as from «Відповіді» (all its checks).
  Cancelled, the reply waits in «Відповіді».
- **Only where the user handed the chat or post over** with «↗», for a day, 10 an hour. The decision of 2026-12-16 stands: an agent does
  not write into groups and channels on its own, since what the others write there could steer it. Elsewhere the card waits for the click.
- **Something new there** since the agent got it, before the count or during it: nothing goes and no card is made. The agent gets the
  messages, as data, and says whether the reply is still needed. Words of someone on «Не в ШІ» it does not get: then a card, for the user.
- **The tone:** the reply is asked for in Ukrainian (in the Ukrainian app; else in the chat's language), short and plain.
- **`task.md`** beside `chat.md` has the user's own words to the agent: the question, how to answer colleagues, how the user answers
  themselves. The request only points there: it goes in a link of about 2048 characters, where a Cyrillic letter takes 6, and
  `chat.md` is colleagues' words, never to be carried out.
- **How sure the agent is** goes to the user, not to the colleagues: an answer sent in the user's name with a mark of its own certainty
  reads as a bot's. The colleagues get as fact only what the agent saw, and in plain words what it did not check where that
  matters; the user gets, in the agent's session, what was checked and what was not.
- **How the user answers at work** (`workStyle`, «Відповіді» in the settings): typed, or built on a click by the AI from the user's own
  messages in channels, with the chats' where those are under 20; not what an AI wrote for them (🤖) nor the «taken» mark. Apart
  from the style of Soroka's own replies: that one, built from the chats, has their jokes, slang and swearing. The language is left
  out of it: most of the user's messages are in Russian, the answers go in Ukrainian.

## To check live

- The terminal agent starts in plan mode (`--permission-mode plan`), Codex in `--sandbox read-only -a on-request`. Whether
  each lets an MCP tool run (Claude Code asking, Codex asking for approval) is checked before anything is committed. If
  Claude Code refuses in plan mode, the user decides between leaving plan mode by hand (Shift+Tab) and marking the tool
  read-only (`readOnlyHint`: it sends nothing, but it does make a card); either is a line.
- The packaged `Soroka.exe` (fuses on, asar integrity) answers over stdio as the scratch app did.

## Left to the builder

File names of the entry and the MCP module, the wording in three languages, the row's look.
