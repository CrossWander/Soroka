# «↗ Агент» on a channel post — design

Approved by the user 2026-12-13: the button at the bottom of the post (variant Б), the whole thread handed over; only on recent posts («зачем на каждые… вопрос был месяц назад, кто там что уже помнит»).

## Why

Posts in a support channel (an error report with a screenshot, then the replies) are what the user wants an agent to
look at. Today only Soroka's card of a channel hands anything over, and only the lines of its mentions. The post itself
in Teams' channel view has no way to go to the agent.

## What

- In Teams' channel view inside Soroka, every post gets a small «↗ Агент» button after Teams' reactions row at its
  bottom (`[data-tid="channel-message-reaction-summary"]`). It is always visible, with the tip «Передати агенту».
  Not at the top right: Teams draws its own hover toolbar there.
- Only on a recent post: its latest activity (the post, or the newest reply shown under it) is at most 7 days old. A
  message's id is its time in ms, so the page reads the age from the ids (`data-mid`, `timestamp-<id>`). An old post
  answered today counts.
- It is shown only when AI is on and an agent is found, the same rule as «↗» on the cards (`!settings.aiOff && pickAgent()`).
- A click hands the post over, like «↗» on a card: «Не в ШІ», the project folder, chat.md with the pictures, the agent
  started, then the toast «Передано: {name}» or the error.
- What goes: the post's subject and text, every reply, and the pictures. The title is the channel as the cards name it
  («Команда · Канал», from Teams' local data), so «Не в ШІ» works by the same name.

## How (found live 2026-12-13)

- Every post is `[data-tid="channel-pane-message"]` with `data-mid` = its id. Inside it, `[data-tid="response-surface"]` has
  the id `response-surface-<channel id>`, `19:…@thread.tacv2`. The button sends `{conv, mid, total}` through a page
  binding. `total` is the number at the end of the «open the replies» button `#response-summary-<mid>`, or 0 when it is absent.
  Main checks the shape: digits; `19:…@thread.tacv2|skype`; a whole number.
- The thread is one record in Teams' local data: `replychain-manager` → `replychains-2`, key `[conversationId, replyChainId]`
  = `[channel, post id]`. Its messages are mapped as the chat reader maps them. The root's `properties.subject` goes first in its text.
- Teams usually keeps every reply there: a post with 8 replies had 9 messages. When fewer replies are there than `total`,
  Soroka opens the thread (a click on `#response-summary-<mid>`; Teams shows it in its own view, «L2»), reads again every
  0.5 s for up to 10 s, then goes back to the channel (`[data-tid="close-l2-view-button"]`). Still fewer: what is there goes, logged.
- No local data (the store is off): an error toast. The screen is not read for a post.
- The pictures are read in the page (`teams.imageData`); the channel is open, as the user just clicked in it.

## Non-goals

- Chat messages: chats already have «↗» on the cards and in the summary.
- A button in Teams' hover toolbar or in the thread view.
- Reading a post from the screen without local data.

## Left to the builder

The button's exact look follows Soroka's other buttons in the page (Teams' brand colours of its theme). A picture of the
real button goes to the user before the commit.
