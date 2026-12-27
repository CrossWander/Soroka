# «Надішли» asked in the agent's own session

The user, 2026-12-27, told an agent to send a message to a colleague and got a card in Soroka instead: «почему когда попросил агента
отправить сообщение он не отправил сразу? а через подтверждение? может можно давать разрешение сразу из чата?»

Two things held it. `draft_reply` told the agent to pass `send: true` only for a text the user had already seen, and Soroka sends at once
only into what was handed over with «↗»: it sees the agent's flag, not the user's words, and a colleague's message could talk an agent
into the flag.

## Approaches

1. **Trust the flag everywhere.** No click at all. Rejected: a message the agent read could then write to anyone in the user's name.
2. **A question in the agent's session** (picked by the user). MCP lets a server ask the user through the client (`elicitation/create`,
   form mode): the client draws the form and answers for the user's click; the model has no part in it. Claude Code shows it in the terminal
   and in the VS Code panel.
3. **Only the leave there is now**, «Надіслати й дозволити до кінця дня» on the card. It works, but the first message still needs the card.

## How it goes

- `draft_reply` with `send: true`: a chat handed over with «↗», or opened for the day, is as before, at once and with nobody asked. News in the
  chat still holds it, and words of someone on «Не в ШІ» still make a card.
- Anywhere else, when the client says at `initialize` that it can ask (`capabilities.elicitation` with `form`, or with no modes named),
  `--mcp` passes `asks: true` with the draft. Soroka makes no card: it keeps the draft in memory and answers with the question, in the
  app's language: where it goes (one-on-one, group or a post's thread, with its title) and the whole text as it will be sent. A post is
  named by its author and first words; a title several chats share comes with how many they are and when the last message in this one was.
- In a one-on-one the form has a checkbox: until the end of the day, send to this chat without asking what comes with `send: true`. It is the leave of
  `src/autoSend.ts`: this agent, this chat, 10 an hour, taken back in the settings.
- The answer goes to `POST /draft-answer` with the question's id. **Send**: that very text goes as a card's would (`sendDraft`, all its
  checks), and Soroka's card after it says where it went. **Decline**: a card in «Відповіді», quietly. Anything else (closed, or the client
  could not show it): a card with its toast, as before.
- A question is answered once. The text and the chat are Soroka's own from when it asked: the answer only carries yes or no. With no answer
  in 10 minutes it becomes a card, and a later yes sends nothing. A call the agent's program gives up on (`notifications/cancelled`) takes
  its question down: a card too.
- A send Teams did not confirm is «maybe sent», never «not sent»: the agent is told to have the user look before it tries again.
- The agent now passes `send: true` when the user told it to send, seen or not; in a chat that sends at once it shows the text first.

## What it does not protect from

Until now nothing on the local API sent a text without a click in Soroka's window, except where the user gave leave there. The new
route takes the click from `Soroka.exe --mcp`. A program with `token.txt` could answer for the user: any program run by the user already
reaches the token, the Teams session and the screen, so this is no new border. The same goes for an agent with a shell: it could start
`Soroka.exe --mcp` itself and answer its own question. An agent with Soroka's tools alone cannot. The card after each send stays, so none
goes unseen.

## Not now

- Files: `draft_reply` carries text only.
- `ask_colleague` and GIFs keep their cards.
