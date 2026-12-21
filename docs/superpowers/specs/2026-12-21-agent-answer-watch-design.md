# A colleague's answer to an agent's message, back to the agent — design (short)

**Asked 2026-12-21:** «повесить джобу по типу шедулера, что будет проверять чат, в который было отправлено сообщение Сорокой».
The user picked variant A of three: Soroka itself watches and hands the answer to an agent (B, the agent scheduling its own
check, dies with its session; C, resuming the very session, needs a session id the MCP server never gets).

## Why

An agent asks a colleague something (ask_colleague) or answers one (draft_reply) through a card the user sends. The answer
comes hours later, when the agent's session is long closed: today it comes as an ordinary message card, and nothing says
it is the answer an agent waited for, nor gives the agent its own question back.

## What exists (built on, not rebuilt)

- Every new message in a chat already brings a card (watcher.ts scan), and every card has «↗ Агент» (agentuse.ts toAgent:
  the chat into chat.md, the user's agent opened in the project folder).
- An agent's question is watched each minute after its send, from Teams' local data, nothing opened (asks.ts): its answers
  go into the question's card for `answers`, its reactions bring a card. For 1 day (askAnswers.ts watched).
- The user's own question left without an answer brings «Немає відповіді» with «Нагадати» (a ready reminder card the user
  sends) after the settings' «Нагадати, якщо мені не відповіли» (watcher.ts trackQuestions/remind; the user's setting: 240 min).
  An agent's question the user sent is the user's own message, so it is covered already.
- Sent cards stay 7 days (base.ts), with `from: 'ai'`, `project`, the chat; an agent's question has `ask.sent`.

## The change

1. **The answer marked.** A new message's card in a chat where an agent's message (a question or a reply, sent from its card)
   went within the last 3 days, the message after it, says so in its note: «Відповідь на питання агента · <проєкт>» (a
   question) or «Відповідь на повідомлення агента · <проєкт>» (a reply). Nothing else on the card changes.
2. **«↗ Агент» on that card starts from the agent's message:** chat.md holds the agent's own question or reply and
   everything after it (not only the last burst), so the new agent knows what it asked and what came back.
3. **The question watched 3 days** instead of 1 (answers for `answers`, the reaction cards).
4. **No answer:** the existing «Немає відповіді» with the user's own setting — no second timer for agents' questions.

## Non-goals

- No message goes out by itself: the reminder is a card the user sends, as now.
- No new setting; the 3 days are a constant.
- The user's own messages sent from Soroka's cards get no mark (noise).
- Resuming the agent's very session (variant C) — later, if a reliable session id turns up.

## Left to the builder

Where the mark is computed (the scan's card or the announce), the sent time of a reply card (it has none yet: `d.at` is the
card's creation), the texts in uk/en/ru beside the existing card notes, the tests (mark in, mark out after 3 days or for a
message before the agent's, the hand-off's start).
