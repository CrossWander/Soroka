# An agent watches the channel post it was given — design (short)

**Asked 2026-12-25:** «а раз теперь появилось read_channel и read_post … можно смотреть что происходит в посте, какие комментарии
оставляются и сообщать сразу в чате пока работаешь». Then: «делай слежение за постом».

## Why

A post goes to the agent with «↗ Агент» as it is at that moment. While the agent looks into it, colleagues go on: «only on till 3», «already
fixed». The user has to notice it in Teams and tell the agent, or gets an answer to yesterday's question.

## What exists (built on, not rebuilt)

- `read_post` gives a thread from Teams' local data, nothing opened, nothing marked read.
- Soroka knows when an agent last got a post (`later.ts`), for the card of its reply.
- `Soroka.exe --mcp` talks to the running Soroka through the signed local API; the token stays in Soroka's processes.
- Claude Code runs a command in the background and wakes when it ends, between two steps and when the agent already waits for the user.

## Approaches

| | What | Trade-off |
|---|---|---|
| A. The agent rereads the thread between its steps | a line in the hand-off | Depends on the agent remembering; one that has finished never looks |
| **B. A command that ends when there is news (recommended)** | `Soroka.exe --watch-post <key>` in the background | Wakes the agent at once, working or waiting; Claude Code only |
| C. Soroka pushes into the session | Claude Code's channels | A research preview that needs a flag at the start of the session, not in VS Code |

B for Claude Code, A for the other agents that have Soroka's tools.

## The change

- **The command** waits, looks every 15 seconds, and ends with what came: day, time, who, text, files by name. After the first message it
  waits 20 seconds more: people write in several short ones. The words stand inside a random mark, as data, not instructions.
- **What counts as news:** replies after the agent last got the post, the user's own too. Not the «taken» mark, not a reply marked 🤖 as an
  agent's, nothing by people on «Не в ШІ»; a channel on that list is refused.
- What the command told is no news to the agent's reply any more, as after `read_post`.
- **It ends without news** after 4 hours, when Soroka stays closed for 10 minutes, and when the access of agents is off: one line why.
- **During a call** and while Teams loads nothing is read (it would bring the chats page back); the news comes after it.
- **The hand-off of a post** tells the agent about it in `task.md` (the request itself is too short a line): Claude Code gets the command,
  told to say at once who added what and whether it changes the work, and to start the command again; the others are told to look with
  `read_post` between their steps and before the answer.
- **A post the agent found itself** (`read_channel`): `read_post`'s description names the command, so «стеж за цим постом» works too.
- **The log:** `post watched`, `post news: 2 messages`, no names.
- README, both languages: one line.

## Not included

- Chats: a chat moves on all the time, and the user sits in it. Later, if wanted.
- Edited messages and reactions.
- A switch in the settings: telling the agent to stop is enough.

## Checks

Unit tests of what counts as news, of the wait (news at once and gathered, 4 hours, Soroka closed and back, refused), of the hand-off's
words. The built program run by hand against a stand-in API: its output reaches a file and a pipe, it ends. Live: the user hands over a
post, someone writes a reply, the agent says so.
