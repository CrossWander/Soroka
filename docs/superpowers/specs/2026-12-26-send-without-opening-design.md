# A message sent without opening its chat — design (short)

**Asked 2026-12-26:** «что еще можно упростить? чтобы не открывалось окно сороки, а сообщение сразу отправлялось в нужно чате. А не то что
открылся интересующий чат, потом текст набирается, потом отправляется, потом возвращается где было». Approved the same day: «делай».

## Why

Soroka sends as a person would: opens the chat in Teams' page, types, presses Enter, brings the user's chat back. That takes seconds, the
view jumps under the user's eyes, and their unsent text in that chat stops the send.

## What exists (built on, not rebuilt)

- Teams' page has a command of its own for this: a quick reply from its notification goes by the `sendMessage` mutation of the page's
  Apollo client, with the chat's id and the text as HTML, whatever chat is open (its code, 2026-12-26).
- Soroka already reaches such commands through the page's React context (`teams.openAt`: Teams' `chatById`).
- Teams makes its own emoji picture out of an element marked with the emoji's name, so 🤖 stays a picture.
- `store.latest` reads a chat from Teams' local data without opening it.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. Teams' own command in its page (chosen)** | the mutation above; the old way when it is not there | An inner command: it may go away with an update of Teams |
| B. A second, hidden Teams for sending | the old way out of sight | Hundreds of MB, as slow as now |
| C. A still picture over the page while Soroka works | nothing seems to jump | As slow as now, unsent text still in the way |

No request of Soroka's own to Microsoft's services and no token taken from the page: Teams sends, as it does its quick replies.

## The change

- **`src/sendDirect.ts`**: the text as Teams' HTML (lines, links, Teams' emoji), the command, its result.
- **The command not found**: the message goes the old way.
- **The command called, no success told**: Soroka looks for the message in the chat's local data for 8 seconds. There: sent. Not there:
  an error that asks to look in the chat. Never typed again by itself: the message could go twice. For the next 10 minutes sends go the
  old way, so the user's next try does not meet the same failure.
- **In three steps**, each after the one before was seen working:
  1. An agent's note into the user's own chat «(ви)».
  2. The reply cards, the agents' replies in chats, the snoozed ones. To see first: whether the chat turns read, as it does now.
  3. The threads of channel posts and «Взяв у роботу»: the channel's id with the post's in the message (`replyChainId`). Not tried live before it
     was turned on (the user, 2026-12-30: there is no channel with them alone): so a reply goes this way only where the thread can be read,
     and is looked for there after; not found, the user is told it may have become a new post, and threads go the old way till a restart.
- **Which chat**: always its id, kept in the card. An agent named a chat by its title, and two chats may have one (a meeting held again):
  the hand-off now gives the chat's key `chat:<id>`, as a post's; of several chats with the very title an agent gives, none is picked to
  write into, it is told their keys to ask the user (the user, 2026-12-26: «чтобы не оказалось что ответ попадет не тому»).
- **As before**: GIFs, a reply with a quote, «Покращити текст» (its text is in the compose box in sight), pictures.
- **The log**: how long it took, whether the chat's data has the message as written; Teams' error without the text.

## Checks

Unit tests: the HTML, the command's variables, no client, a failure with and without the message in the chat, the 10 minutes, the text
never in the log. Live, step 1: an agent's note with 🤖, two lines and a link, with another chat open: it stays open, the note looks as
the typed ones did.
