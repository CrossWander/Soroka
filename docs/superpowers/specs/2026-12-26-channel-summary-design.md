# A channel's summary, with its open questions by age — design (short)

**Asked 2026-12-25:** the fourth of the ideas taken from Beever-AI/beever-atlas, all approved by the user.

## Why

The summary tab knows chats only. A week in a channel is some posts, each with its own thread, and what hurts most is what nobody
answered: a question three weeks old lies far above everything new. An agent can read a channel (`read_channel`), but there is no
summary for the user, and nothing counts how long a question waits.

## What exists (built on, not rebuilt)

- `store.channelThreads` reads a channel's posts with their replies from Teams' local data: nothing opened, nothing marked read.
- `cite.transcript` gives messages their numbers and times, and a point's link opens a channel post's thread (since the question over all
  the chats).
- The summary's request, its sections, «Запитати», the summary without AI, the last summary kept encrypted.

## Approaches to «how long it waits»

| | What | Trade-off |
|---|---|---|
| **A. The AI says which questions are open and by which message, Soroka counts the days from that message's time and puts them in order (recommended)** | the days are exact | whether a question is open is still the AI's judgement |
| B. The AI writes the days itself | nothing to build | it miscounts dates, and one summary differs from the next |
| C. By rules: a «?» and no reply | no AI | «Може, так?» counts, «Підкажіть, хто відповідає за каси» does not |

## The change

### 1. The channels in the list

- Under the chats, a group «Канали»: those Teams keeps here in which something was written in the last 30 days, the latest first.
- The periods for a channel: today, yesterday and today, a week, a month. «Останні N повідомлень», «після мого останнього» and «по питанню» are
  about one line of talk, which a channel does not have.
- «Зробити підсумок», «Вибірка без ШІ», «Відкрити в чаті ШІ» and «Запитати» work as for a chat. «↗ Розібрати в агенті», «дивитись код» and
  «Відповісти в чат» are not shown: an agent gets a post with «↗» on the post itself, and an answer belongs into a thread.

### 2. What is read

- Every post with a message in the period, with its whole thread, so that an answer is not taken for the question's absence.
- **Older posts nobody answered:** those of the last 30 days with no reply at all, up to 20, in a part of their own. Only for «Відкриті питання»:
  without them a week's summary would never show the oldest questions.
- At most 40 posts and 300 messages, the latest first; the status line says when there were more.
- «Не в ШІ» as everywhere: such a channel only without AI, such a person's messages left out before the request. A post whose only answer is by
  such a person is not offered as unanswered.

### 3. What comes back

- The sections as for a chat: «Головне», «Вирішили» (what, who, and why when it was said), «Чекають від мене», «Відкриті питання». Each point with links
  to its messages; a press opens the post's thread.
- «Відкриті питання»: the oldest first, and the link of each says how long it waits: «↗ Ірина, 04.12 10:05 · чекає 22 дні». Soroka counts it from the
  message the AI named; a question with no such message stays without days, at the end.
- **The same in a chat's summary:** its open questions get the days and the order too. Nothing more changes there.
- The status line: «"Команда · Загальний" · 14 постів, 63 повідомлення з 19.12».

The picture was shown to the user together with this design.

## Limits

- Only what Teams keeps on this computer: a channel never opened here may have few posts. The status line gives the date it starts from.
- Whether a question was answered in a chat or by voice, Soroka does not know.
- Pictures and what is inside files are not read.

## Not included

- Several channels in one summary, or channels in «Кілька чатів» and in the digest of the day.
- A reminder that a question waits long; a summary made by itself on a schedule.
- A tool for agents: they read the channel's posts themselves.

## Checked how

Tests: the period, the unanswered older posts, a hidden channel and person (the only answer his too), the limits and what is said of them, the days
over midnight and over a change of the clocks, the order, a question without a number, a chat's summary with the days. The tab's checks and
pictures, light and dark. The requests tried on a real AI with made-up channels. Live: a channel the user knows, for a week.

## Order

1. The channel read into a summary's request, and the days of open questions (for chats at once). 2. The tab: the channels in the list, the links with days.
