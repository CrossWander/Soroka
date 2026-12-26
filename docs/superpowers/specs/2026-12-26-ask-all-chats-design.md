# A question over all the chats, and chat search for agents — design (short)

**Asked 2026-12-25:** the third of the ideas taken from Beever-AI/beever-atlas, all approved by the user; the design asked for on
2026-12-26: «пиши дизайн вопроса по всем чатам».

## Why

«Where did we decide about returns?» has no answer in Soroka unless the user remembers the chat. «Запитати» takes one chat, up to 10 ticked
ones, the unread ones, or up to 15 of today's. An agent can search the channels (`read_channel`), but in chats it only reads the last
messages of a chat it can name.

## What exists (built on, not rebuilt)

- Teams keeps messages on this computer (IndexedDB), and `store.ts` reads them: nothing opened, nothing marked read.
- `read_channel` finds posts by parts of words, all of them somewhere in one thread (`channelRead.ts`).
- «За питанням» already cuts a chat into talks by a pause of 2 hours (`handoff.byQuestion`).
- Summaries and answers link their points to messages (`cite.ts`), and the messages go to the AI inside a random mark.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. The AI makes search words out of the question, Soroka finds the talks, the AI answers from them (recommended)** | two short requests; a question in Russian finds messages in Ukrainian | Finds by words: a talk that names the thing quite differently is missed |
| B. The words of the question as they are | one request | «возвраты» never finds «повернення» |
| C. Every chat of the period goes to the AI | nothing to search for | Tens of thousands of tokens a question, and all the chats leave the computer |
| D. An index by meaning (embeddings), as Atlas | finds other wordings | A model and a database of every message, kept up all the time; declined on 2026-12-25 |

An agent needs no first request: it picks the words itself and tries others when nothing is found.

## The change

### 1. The search (both use it)

- **Where:** every chat and meeting chat Teams keeps here. Not the self-chat: notes may hold passwords, and no summary of several chats
  reads it today either.
- **The words:** parts of words, all of them somewhere in one talk, as in `read_channel`; `|` between variants: `повернен|возврат чек`. The
  authors' names and the files' names count too. `read_channel` gets the `|` as well.
- **A talk:** a chat's messages with no pause over 2 hours. A long one is given by its found messages with 5 before and after each.
- **Done inside Teams' page,** chat after chat, so that only what was found leaves it. 1,449 messages took 130 ms (2026-12-02) and about
  14,400 threads are kept, so all of it should take 1–2 seconds: an estimate, the first task measures it.
- **«Не в ШІ»:** a chat on the list is not searched; a person on it is left out before the words are looked for, so a talk found only by
  their words is not found.
- **The log:** `chats searched: 214 chats, 9 talks, 1640 ms`. Neither words nor names.

### 2. `search_chats` for agents

- `query`; `days` (none: everything kept); `chat`, a part of a title; `n` talks (10, up to 30); `around`, messages before and after (5, up to
  20).
- Each talk: the chat, the day and the times, then its messages with authors, inside the mark that says they are data.
- Nothing found: how many chats were searched, and to try other forms of the word and the other language.
- The same switch and rules as the other tools: «Доступ агентів», «Не в ШІ», only when the user asks.

### 3. «★ Спитати всі чати й канали» in the summary tab

- A new line in the list of chats. With it there is only the question: no period, no «Підсумувати», no «Вибірка без ШІ».
- **First request:** the question, the talk so far and today's date, no messages. Back come up to 3 searches, the most exact first, and
  the days when the question names a time («last week»). An answer that cannot be read: the question's own words are used.
- **The search** goes over the chats and the channels, one search after another until 20 talks or 200 messages are gathered, the newest
  first.
- **Second request:** what was found, with times and numbers, and the rules: answer from it only; name the chat; when a later message
  changes a decision, say which one holds; when the answer is not there, say so.
- **The answer** has the links the summaries have; one to a channel message opens its post's thread.
- **The status line** says what was looked for, so a miss can be understood: «Знайдено 9 розмов у 4 чатах і 1 каналі. Слова: повернен /
  возврат, чек».
- A follow-up question searches again, with the talk in mind.
- Nothing found: the second request is not made.

The picture was shown to the user together with this design.

## Limits

- **Only what Teams keeps on this computer.** How far back differs from chat to chat, and one never opened here may have only its last
  messages. The status line and the tool say so when nothing is found.
- Pictures, recordings and what is inside files are not searched.
- Found by words, not by meaning (approach D).

## Not included

- Loading older messages from the server; opening a chat to read more of it.
- Searching without AI in the tab: Teams' own search does that.
- Mail and calendar.

## Checked how

Tests: variants and both languages, all words in one talk and in two, the edge of the 2-hour pause, a hidden chat and a hidden person,
the limits, an unreadable first answer, nothing found, a link into a channel, the log without words. The search itself against made-up
data of the size Teams keeps here, for time. The tab's checks and pictures, light and dark. Live: a question whose answer the user knows,
in the tab and to an agent.

## Order

1. The search, with its time measured. 2. `search_chats`: the user talks to agents daily, and it needs no new screen. 3. The tab.
