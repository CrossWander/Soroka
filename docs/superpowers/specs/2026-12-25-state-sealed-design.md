# The kept texts of chats are encrypted — design (short)

**Asked 2026-12-25:** the second of the five ideas from beever-atlas, all approved by the user. They do not want data to leak
(2026-12-24, about the mail). Mail logins, meetings and letters are encrypted already; what Soroka keeps of the chats is not.

## What lies in plain text now

`state.json`, ~200 KB on the user's computer:

| Key | What it holds |
|---|---|
| `drafts` | the reply cards: names, the message, the last messages before it, the reply variants; a handled card stays a week |
| `summaries` | the last summary of each chat, with its links |
| `seen` | the time and the beginning of the last message of 300 chats |
| `asked` | the user's own questions still unanswered |
| `calls` | the times and names of the calls, 60 days |
| `autoSend` | whom an agent may write to by itself: names |

`soroka.log`: a chat's name in two kinds of lines, `summary <name>: …` (`question`, `code question` too) and `activity: … in <name>`.

One system text for Claude (`prompt-*.txt`, no messages in it) was left behind by a crash.

## What this protects from, and what it does not

- **It does:** the file copied, synced, put into a backup or sent with a bug report; another account of this computer; an agent or a
  program that reads files it comes across. The file opens only for the user's Windows account on this computer.
- **It does not:** a program run by the user that sets out to decrypt it. Windows gives the key to any program of that account.
- **Teams' own copy stays as it is:** the Teams page keeps ~100 MB of messages beside it, not encrypted, as in any browser. Soroka
  cannot change that; whoever has the whole folder has them. What goes from plain text are Soroka's own copies, and what Teams does
  not have at all: summaries, reply variants, questions to the AI.

## Approaches

| | What | Trade-off |
|---|---|---|
| A. All of `state.json` encrypted | one file | One unreadable file loses the window places and counters too; nothing can be looked at when something breaks |
| **B. The six keys in an encrypted file of their own (recommended)** | `texts.bin` beside `state.json` | Two files; the six keys are there only after the app is ready |
| C. Keep no texts at all | nothing to encrypt | The cards and the last summaries are gone at each restart |

## The change (B)

- `texts.bin` is written by `sealed.ts` (Windows' own encryption, DPAPI), as the mail's files are. `state.json` keeps the rest: numbers,
  window places, ids. In memory nothing changes: `state` stays one object, and no other file of the code knows.
- Windows' encryption works only once the app is ready (tried: before that it throws). So the six keys are read first thing after it,
  before the tray, Teams and the local API start. The clean-ups of the cards, now at the module's load, move there. Until then
  `saveState` writes nothing, or an early save would wipe the cards.
- `texts.bin` is written only when its content changed. 200 KB take ~1 ms to encrypt.
- **The first start of the new version:** the six keys still in `state.json` go into `texts.bin`, and only then leave `state.json`.
- **Back to 0.37.0 and forward again:** the old version starts without cards and writes its own into `state.json`. The next start of the
  new one adds them to those of `texts.bin`; the plain ones are the newer and win.
- **`texts.bin` cannot be read** (another computer or account, a damaged file): it is renamed to `texts.bad.bin`, not written over, one
  log line says why, and Soroka starts without cards. `nextDraft` lives in `state.json`, so card numbers are not given out twice.
- **Windows cannot encrypt** (not seen on a real computer): the texts stay in memory, never in plain text; one log line.
- **The log:** both kinds of lines lose the name: `summary: 42 messages`, `activity: replyToReply in a channel`.
- **`prompt-*.txt`** older than a day go at the start.
- README, both languages: the line «Your data stays local» says what is encrypted and that Teams' own data is not.

## Not included

- `events.log`: written only in the «monitor» mode, made for Claude sessions to read, off for this user.
- `settings.json`: the user's own words (keywords, «Не в ШІ», the reply style), no messages.
- The hand-off folder of an agent (`%TEMP%\Soroka-handoff`): the agent must read it; it goes after a day, as set.
- The names in the log so far: they go as the log turns over (2 MB). The free space of the disk is not wiped.

## Checks

Unit tests: what each file holds (no text, no name in `state.json`), the move from 0.37.0, back and forward, an unreadable file, no
encryption, no save before the read, an unchanged content not written again, the log lines. Live: after the install the cards and the
last summaries are in place, and `state.json` has none of the six keys.
