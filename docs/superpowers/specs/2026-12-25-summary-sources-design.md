# A summary shows where it comes from — design (short)

**Asked 2026-12-25:** after a look at Beever-AI/beever-atlas («что из него можно почерпнуть для Сороки?») the user wants all the
ideas found in it, one after another. This is the first; the rest, with their order, are at the end. Atlas' code is no use here: it is
a server with four databases that reads every message through an AI all the time, and enters Teams as a bot, with an administrator.

## Why

A summary says «the update goes in on Friday», and to check it the user scrolls the chat. The AI cannot help: it gets the author and
the text only, so it has nothing to point at, and «tomorrow» in a week's chat has no day to count from.

## What exists (built on, not rebuilt)

- `Message.id` is the message's id in Teams and its time; `teams.openAt(chat, mid)` opens a chat at a message, as Teams' own
  notifications do. The panel stays open beside it.
- `Summary.text` is plain text and goes to many places: the panel, «Копіювати», the toast, the morning card, `chat_summary` for agents,
  the next question's history, «Відповісти в чат».
- chat.md for agents closes the messages with a random mark (handoff.ts), so no message can end the block itself.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. Soroka numbers the messages, the AI names the numbers, Soroka checks them (recommended)** | an exact message, a made-up number is dropped | about 8 more tokens a message (an estimate), some 4,000 for the longest chat of 500 |
| B. The AI quotes, Soroka looks for the words | nothing added to the request | A retelling, often in another language, has no words to find |
| C. A second request matches the points with the messages | the summary itself is not touched | Twice the wait and the plan's limit |

## The change

### What the AI gets

```
Today is Fri, 25 Dec 2026, 22:40. Messages: 42, from 19.12, 09:00 to 25.12, 15:10
<<< 5f0c9a1e77b2d430
Chat: Команда каси
— Thu, 24 Dec 2026 —
[m31] 16:20 Ірина Зразок: Ліміт без чека лишаємо
— Fri, 25 Dec 2026 —
[m32] 09:12 Олена Приклад (replying to Марко Тест: "…"): Каса 3 знову без повернень,
  на терміналі «немає зв’язку»
>>> 5f0c9a1e77b2d430
```

- Every message has its time, every day its line. The numbers run through all the chats of one request.
- A message's further lines are indented and a `[m12]` in its text becomes `(m12)`: it cannot pose as the next message.
- The random mark goes round the messages everywhere an AI gets them: one chat, several (they have none today), the reply variants, a
  card's «Коротко» and «Запитати», the sorting. The chat's name, which others give, goes inside; so do the Jira texts.
- «Відкрити в чаті ШІ» gets the times and the mark, not the numbers: that answer never comes back to Soroka.

### What it is told

- End each point with the number of the message it comes from, `[m12]`, two or three when needed; never a number that is not there.
- Say the thing itself, not «Олена shared a link» or «Марко mentioned that»; who said it only for a decision, a promise or a task.
- Leave out greetings, thanks, «+1», «ок».
- A decision: with its reason when it was given; when it was not, say so, and never supply one.
- «Tomorrow», «on Friday» count from the day of their own message: give the date.
- Open questions: who asks, whom they wait for, the oldest first.
- Names, product words and issue keys as they are written, not translated.

### What comes back

- Soroka takes the marks out of the text and keeps them beside it: `Summary.refs`, each with its place in the text, the chat, the
  message, the author. **`text` stays clean**, so every other place that takes it is left as it is.
- A number not given in this request is dropped, a repeated one in the same point is told once, three a point at most.
- A point without a number stays, with no link. The log has counts only: `summary sources: 9 points, 8 with a link, 0 unknown numbers`.
- The kept last summary keeps its links. A follow-up question's history goes to the AI without them: the numbers change every time.

### On the page

- After a point, a small button with who wrote it and when, `↗ Олена, 14:32`; for another day, `↗ Олена, 24.12 16:20`; `↗ я, 14:32` for the
  user's own message. Its tip: the full name, the date and the time, «відкрити в чаті». The user picked this look (2026-12-25) out of
  three pictures; the time alone and plain numbers were the others.
- The name on the button is the given name: many companies write people as «Приклад Олена Іванівна», so it is the word before the
  patronymic, and the first word where there is none.
- A click opens the chat in Teams at that message. During a call the chat opens once Teams' page is back, as from a card.
- The answers of «Запитати» have the same buttons.
- «Вибірка без ШІ» has them too, `↗` alone, since its lines name the author and the time already. There they are exact: no AI is asked.

## Limits

- A link shows which message the AI names, not that it retold it right. It makes the check one click long.
- An unread chat that «today» reads by its preview only has no message to link to.
- «Дивитись код» and a card's own «Запитати» have no links: the first names files, the second has its messages in sight.
- A small local model may leave the numbers out: the summary is then as today.
- Opening a chat marks it read in Teams, as any opening does.
- In a window narrower than 720 px the panel lies over Teams, as it does today, and the message is under it until the panel is closed.

## Checked how

Tests: the numbering over several chats, a made-up and a repeated number, a mark before a full stop, a message that imitates the next
one or the closing mark, the clean text in all its other uses, the history without numbers, the time of today and of another day, the given name, the page's buttons.
Live: links to a message of today and of a week ago, and how many points get one with the user's own model (the log's line).

## After this one, each with a design of its own

1. **The kept texts sealed.** The last summaries (up to 30 chats), the reply cards with their pieces of chats, the user's question
   still unanswered and the beginnings of last messages lie in `state.json` as plain text; the letters' list is encrypted already.
   Before the decisions, which would add to them.
2. **A question over all the chats:** «де ми вирішили про повернення?». Today a question takes one chat, 10 picked, 10 unread or 15 of
   today. Soroka looks for the words in Teams' local data and gives the AI only what it found. For agents, a tool that searches the
   chats, as `read_channel` does the channels.
3. **A channel's summary:** topics, decisions with who and why, open questions by age, all with links. Today the tab knows chats only.
4. **The decisions kept:** «Вирішили» of every summary in one list with links, one that a later message cancels marked so. Sealed, and
   nothing from «Не в ШІ».

**Not taken from Atlas:** reading every message in the background (the plan's limit, and texts sent out unasked), its databases and
graph, «who is the expert», the search for disagreements (its own documentation says it is not shipped).
