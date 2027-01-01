# Soroka takes work questions itself — design

**Asked 2026-12-31:** «можно ли поставить джобу, что видит присылаемые мне сообщения или сообщения в канале и там сразу брать
в работу, сразу писать и потом в принципе отвечать». Of three variants the user picked Б: Soroka prepares the answer and also
writes «Взяв у роботу» in the channel; the answer goes on the user's «Надіслати». Later the same day they asked to tell two kinds
of channels apart: a **common** one, where many answer, and **their own** one, where Soroka reads, writes «Взяв у роботу» and
answers with the result, all by itself. In the evening, with the personal messages built, they added a kind between the two: Soroka
writes «Взяв у роботу» itself and the user sends the answer, or writes their own. Later that evening, with common channels built and no choice in
them yet, they asked where it was: «а где же выбор как отвечать для канала… почему выбирать можно только канал?». Their answers: the list takes
group chats and single people as well, in place of the switch for personal messages, and all three kinds come now, with no trial week. So a channel or a
group chat has one of three:

| | «Взяв у роботу» in the thread | The answer |
|---|---|---|
| **Лише готувати відповідь** (what it is when added) | never written by Soroka | on a card, the user sends it |
| **Взяти в роботу, відповідь надсилаю я** | written at once, by itself | on a card, the user sends it |
| **Відповідати самій** | written at once, by itself | by itself after a minute with «Не надсилати» |

Where somebody else took the question already, no mark is written in any of them. A person's one-on-one never gets one: a card alone, whatever is set.

![The settings and the cards](2026-12-31-takes-questions.png)

The settings are drawn by the page itself on 2026-12-31, the cards too.

## Why

A work question waits until the user reads it, opens an agent and lets it look into the code. Soroka sees the question first
and has all the pieces to do that look at once, so that the user finds the answer ready and only checks and sends it.

## What we counted first (the user's own Teams, counts only)

- The channel the user named: 53 posts in 60 days, about one a workday, in working hours.
- Of the 17 posts since 12 December somebody else replied to 16 within 4 minutes, 15 times a colleague's automation with a
  «taken» mark. An answer of more than a line was there within 10 minutes.
- The user is named in 3 of the 53 posts, and replies in about a third of the threads.
- Personal chats: the triage finds 14–58 messages a workday that wait for an answer. How many of them the code can answer is
  not known.

So in that common channel the mark would be written about once in three weeks. The use is in personal messages, in a channel where
the user is the one who answers, and in a common one when Soroka has something to add.

## What changes in Soroka's promises

Two of the rules in CONTRIBUTING.md («a change that weakens one of these will not be taken») have to get an exception. Both
exceptions are off until the user turns the setting on, and the new wording goes into CONTRIBUTING.md, SECURITY.md and both
READMEs in the same commit as the code.

| The rule today | The exception |
|---|---|
| Nothing is sent to a chat without the user's click | In a channel or a group chat the user has set to «Взяти в роботу…» or «Відповідати самій»: their «taken» text to a new question. In one set to «Відповідати самій» also one answer there, labelled as an AI's and shown to the user for a minute before it goes. Nowhere else |
| What the app asks an AI on its own goes only to an AI without tools | A question the setting lets in goes to Claude Code that can only read, and only the projects folder without its files of settings and passwords |

What a hostile message can still do, and what stands against it:

- **In a channel where Soroka answers itself: have something said in the user's name, or get code out of the folder,** if the user does not stop it
  within the minute. This is the price of «answers itself» and cannot be brought to zero. Against it: the user picks the channel
  and so who can write there, nobody from outside, the checks before the send (below), the AI label, 3 posts a day from one person.
- **Bring about the mark** in that channel, or in one of the middle kind. Its text is always the user's own. The decision is made from the thread alone:
  nothing about the code, the folders or the user goes into it, as whether the mark appears is a yes or no that everyone sees.
- **Elsewhere: put words of its own on the card, or something out of a file.** The files left out and the check for passwords
  narrow this; neither is complete. The user reads the card before anything goes.
- **Not possible anywhere:** to run, write or open anything, to read outside the folder.

## Approaches

- **А. Prepares only.** Taken for common channels and personal messages; the second rule still changes.
- **Б. Prepares, and writes the mark in the channel.** Picked first, then replaced by two kinds of channels, then back as the middle one of three.
- **В. Answers itself.** Refused at first: a wrong answer goes out in the user's name, and a colleague's text could steer it. Then
  asked for by the user, for channels they pick themselves. Taken for those only, with the checks and the minute.
- **Г. A button «Взяти в роботу» on the post's card.** One click writes the mark and starts the same look; no rule changes,
  but nothing happens until the user is at the card. The way back if the exceptions are not wanted.

## Behaviour

### What is never taken

- A chat, a channel or a person on «Не в ШІ».
- A thread where someone from outside the organisation wrote; in a group chat, a question of theirs or one they wrote after (its other limits are
  under «A group chat»). Teams keeps the people it has met in `Teams:profiles`, and
  tells them apart there (looked at on 2026-12-31, counts only): 749 of the organisation are `ADUser` and `Member`, one of another
  organisation is `Federated` with its `tenantId`, 71 private accounts are `TflConsumer`, 3 bots are `BOT`. No guest was there; a guest
  is no `Member`. Only `ADUser` with `Member` is taken, so whoever has no record is an outsider too: of the 42 who wrote in the channels in
  60 days that is one, of the 12 in personal chats none.
- The user's own posts, and what the user handed over with «↗ Агент».

### A post in a channel set to «Лише готувати відповідь» (what a channel is when added)

Soroka writes nothing there by itself. Below it is «a common channel».

1. Found in Teams' local data at Soroka's usual look (every 30 s), not from Teams' toasts. New means written after the setting
   was turned on and after the last look, and at most 30 minutes old: a restart takes nothing old.
2. Sorted by the triage model (without tools): is it a question about how the software works, or a report that it does not?
   Anything unclear is a no.
3. 5 minutes after the post, so that whoever usually takes it has had the time, the thread is read again:
   - **Nobody but the author wrote:** Claude looks into the code.
   - **The user wrote:** Soroka stops.
   - **Someone else wrote:** no mark. Soroka waits up to 30 minutes for their answer (a bare «taken» is not one). No answer by
     then: it stops. An answer: Claude looks into the code with that answer in front of it.
4. The result is a card: the answer; or, where someone else answered, a card only if their answer is wrong or leaves out
   something that changes what the asker should do. Agreement, style and extra detail bring no card.

### A post in a channel set to «Взяти в роботу, відповідь надсилаю я»

1. Found and sorted the same way, but with no 5 minutes of waiting.
2. Someone else wrote already: no mark, from here on it goes as in a common channel. Else the mark goes into the thread at once.
3. Claude looks into the code, and there is always a card, as the user has promised an answer in that thread: with the answer, or
   with why there is none. «Надіслати» sends it, «Відхилити» leaves the answer to the user, who may write it in the thread.

### A post in a channel set to «Відповідати самій» («the user's own channel» below)

1. Found and sorted the same way, but with no 5 minutes of waiting: here Soroka is the one who answers.
2. Someone else wrote already: from here on it goes as in a common channel. Else the mark goes into the thread at once.
3. Claude looks into the code. The answer may go by itself only if all of this holds:
   - it came with the files it relied on, nothing in it looks like a password, a key, a token or a connection string, and there is no link in it;
   - the question has no pictures, as Claude has not seen them, and is not more than an hour old when the answer is about to go;
   - a second request, to an AI without tools, reads the question and the answer and finds in it only how the software works: no
     promise, no consent, no order, nothing about people, no long piece of code;
   - nobody wrote in the thread meanwhile, and Teams' own command for a reply is there.
4. Then a card shows the answer for a minute: «Надіслати зараз» and «Не надсилати». Untouched, the answer goes, and a card tells
   where. All of it is looked at once more when its turn in the queue of the work with Teams comes, right before the send, as the mark's
   conditions are too. «Не надсилати» leaves it in «Відповіді» to be changed. The user went away or into a call: the minute starts again after.
5. If one of the conditions fails, the answer waits on the usual card, which says why (with something like a password in it, the
   card comes without the answer, see below). No answer in the code: the card says so and offers «↗ Агент». After a mark there is
   always a card, because the user has promised an answer in that thread.
6. One answer by itself for a post. What is asked further in the thread gets a card, as in a common channel.

The answer begins with a line of its own: «🤖 Відповів ШІ за кодом (гілка master), я ще не перевіряв». The answer follows on the next line. The line stays with the
switch of the 🤖 mark off: the readers must know that no person has read it.

The mark and the answer go only by Teams' own command, with nothing opened. If the command is not there, nothing is written and the
card says so; the way of today (open the post and type) is never used without the user.

Local data may lack a reply that is already in Teams, and then the mark would land under someone's answer. Today that is
settled by opening the thread, which the background must not do. The log counts how often it happens (`late`).

### A personal message

The one-to-one chats of the people added. New messages get the same sorting as posts, by a request of their own: it does not need the switch
«ШІ позначає…» and also sees a message that joins a card already up. With a yes, Claude looks at once; nothing is written to the
chat. The message's own card comes as always, the answer's card when it is ready. No answer in the code, or the user wrote
meanwhile: no card.

### A group chat

It goes as a channel of its kind does, with these differences, as a chat has no threads:

- A question is what one person wrote with no more than 10 minutes between their messages. Shorter than 15 characters, it is not given to the AI; nor is more
  than twenty an hour from one chat, as a chat that lively is mostly talk.
- Whatever others write after it counts as their reply. So where people keep writing, an answer that would go by itself turns into a card.
- The mark («Взяв у роботу», in the chat's own words) and the answer quote the question, or nobody would know what they are about. Nothing to quote: no mark.
- After a mark or an answer by itself, what the same person asks within the hour gets a card: most likely it is about the same.
- With someone from outside in it Soroka writes nothing there by itself, whatever is set: they would read it. Told by the people of the chat, of whom Teams'
  data often has a part only (looked at on 2026-12-31: one of 38 chats had some), and by who wrote the last 100 messages. Of a chat whose people Teams has
  not loaded yet its data names the user alone (20 of the 38 in a fresh profile, 2027-01-01): a card only there too, until the list comes.
- Claude reads the talk around the question, without the words of anyone from outside, and is told by number which message the question begins with.

### Where Claude works: in the background, not in VS Code

A link can only fill a request in into Claude Code in VS Code; the user presses Enter there. The terminal starts at once, but
brings a window up over the user's work. So for these questions Soroka runs Claude Code itself, with no window, as the
summary's «look at the code» does today. VS Code need not be open; if it is, the two do not touch each other. The plan of the
user's own sign-in pays, as everywhere in Soroka. What this Claude lacks, and the user's session has:

- The files are read as they lie on the disk, so on the branch checked out now. The card and the answer's first line name it
  (Soroka reads it itself from the repository's `HEAD`).
- No logs, no databases, no Jira, no skills. A question that needs them ends in «Відповіді в коді немає» with «↗ Агент», which
  opens VS Code with the question filled in, as today.

### The look into the code

- The existing headless Claude Code (`askCode`): reading only, 5 minutes at most, none of the user's settings, no MCP, no web.
- Tried on 2026-12-31 with version 2.1.358: a file outside the project folder is refused, by reading and by searching. `.env` and
  `appsettings.json` inside it are read, unless denied; denied, both stay closed. So this look denies the files that usually
  hold settings and passwords: `.env*`, `*.env`, `.mcp.json`, `appsettings*.json`, `local.settings.json`, `launchSettings.json`, `*.config`,
  `*.yml`, `*.yaml`, `.npmrc`, `*.pubxml`, `*secret*`, `*credential*`, `*.pem`, `*.pfx`, `*.p12`, `*.key`, `.git`.
  Tried the same day on a made-up project with 18 such files: asked by reading, by searching and by odd paths (short names, other
  capitals, a network path), Claude brought back none; without the list the search brought back all 18.
- Colleagues' words go only into `chat.md`, never into the request itself: Claude Code opens a file named there by «@».
- Pictures of a post are not fetched, as that opens its thread. Claude is told that there is one, and the card says it was not seen.
- Nothing stays: no session in Claude Code's history, and the hand-off folder goes when the look is over.
- The folder is «Папка проєктів» of the settings, also with «Питати папку щоразу» on. None set: the group asks for one.

The answer comes back in separate fields, so that notes for the user cannot slip into the text that is sent: the answer, by the
rules an agent's reply has now (`agent.taskReply`, the user's work style), and the files it relied on. It is cleaned of characters
the card does not show (`asShown`). An answer with something like a password, a key, a token or a connection string is not shown:
the card says why and offers «↗ Агент».

### The card

The agent's card that exists, in the corner and in «Відповіді», with «Надіслати» and «Відхилити». New on it: when the mark was
written, who answered already, «Дивився: …» with the files, and «↗ Агент» in place of «Надіслати» where there is no answer. Those
lines are for the user only and are never sent. A message that came after the look began holds the send, as today. The reply
goes into the post's thread, with 🤖. The local API lists such a card without its text, so other AI sessions do not read it.

### When it works

- On the weekdays picked in «Статус у Teams» (`presenceDays`), outside the quiet hours, with the user at the computer.
- During a call, and while the user is away, nothing is written and nothing is looked into. What came meanwhile is taken
  up after it if it is under an hour old.
- One look at a time, at most 2 an hour from one chat (not in the user's own channel), 3 a day from one person, and the setting's
  number a day in all. Over a limit, nothing is marked either.
- Without Claude Code signed in, or with «Не використовувати ШІ», the group is hidden like the other AI settings.

## Settings

«ШІ», a new group «Сама береться за питання» after «Агент»:

| Row | Values |
|---|---|
| Канали, чати й люди | a list to add from: channels, group chats, people written with in the last 30 days; none at first, 50 at most |
| each added channel and group chat, a row of its own with ✕ | Лише готувати відповідь (the default) · Взяти в роботу, відповідь надсилаю я · Відповідати самій |
| each added person, a row of its own with ✕ | a card alone, nothing to choose |
| Не більше на день | 5 · 10 (the default) · 20, with how many went today |

With nothing in the list nothing is on: no main switch is needed. «Не більше на день» shows once something is on.
Turning a channel or a group chat to one of the two that write by themselves asks once, saying what will go out without a click. The mark's text is
the one set in «Відповіді».

## What the log tells

In counts only, apart for posts, group chats and personal messages: seen, let in, taken by others, looks done, cards shown, sent, sent after a change, dismissed; marks
written, those that came under a reply not here yet; answers that went by themselves and those stopped. If most cards are dismissed, the sorting is tightened. A
channel is worth turning to «Відповідати самій» when nearly all of its cards were sent with no change. The week of trial first planned was dropped by the user.

## Order of work

1. How an outside person is told in Teams' local data.
2. The sorting, the look and the card for personal messages, with the second exception's wording.
3. Common channels, with «someone else took it».
4. The list with people and group chats in it, and the two kinds that write by themselves: the mark, then the checks and the minute, with the first exception's wording.

## Non-goals

- No answer goes out by itself in a common channel or chat, nor in a one-on-one.
- No typing into VS Code's window for the user.
- No mail, no Jira.
- No look on a schedule and no digest of missed questions.
- No other AI than Claude Code for the look: only its reading has been checked to stay in the folder.

## Left to the builder

The module (one new file beside `watcher.ts` is enough), how the last look is kept (a time a channel will do: a post's id is its
time), the wording of the two AI requests, the patterns for passwords, the texts in Ukrainian, English and Russian.

To be tested without fail: nothing is written in a common channel or a personal chat; in the middle kind the mark alone, never an
answer; in the user's own one the mark is the user's text, and mark and answer go once each, also after a restart; each failed condition turns the send into a card; «Не надсилати»
stops it; the AI's line is always there; no mark where anyone but the author wrote; «Не в ШІ», an outside person and a chat not in the list are
never let in; a call, an away user and each limit hold everything; a password in the answer never reaches the card; the arguments
of the look hold the denied files and keep no session; the request holds no word of a colleague.

## Decided by the user

The first exception is wider than the design began with: where they set it so, a text written by an AI goes out in the user's name after a minute with no
click. They asked for it on 2026-12-31, for channels and group chats they pick themselves, and for now, not after a trial.
