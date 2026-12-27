# A file sent by an agent — design (short)

**Asked 2026-12-27:** an agent was told to send a message with a file; the text went, the file did not: «почему файл не скинул? мне пришлось
вручную отправить». To the proposal: «файлы от агента - было бы не плохо».

## Why

`draft_reply` carries text only, so a report or a log an agent has just made is still attached by hand.

## What exists (built on, not rebuilt)

- Sending into the opened chat (`teamsSend.ts`): the chat opened, the compose box checked, the text typed, Enter, the message waited for. GIFs go
  this way already. The quick way without opening the chat (`sendDirect.ts`) takes text only.
- The question in the agent's own session, and the card in «Відповіді» for a program that cannot ask.
- Teams' web client has a file input behind «Upload from this device»; Chromium's `DOM.setFileInputFiles` gives a file to it as the user's
  choice in the dialog would. **Not tried yet in Teams.**

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. Teams' own upload in the opened chat (recommended)** | the file given to Teams' input, its card in the compose box waited for, then sent | The chat is opened for it, seconds more; a change of Teams' page can break it |
| B. The file pasted into the compose box | a paste event with the file in it | The same opened chat; the whole file goes through the page's script first |
| C. An upload of Soroka's own to OneDrive | a request with a token taken from the page | Against the rule of 2026-12-02: no calls to Microsoft with the page's tokens |

## The change

1. `draft_reply` gets `files`: up to 5 full paths, 50 MB each. With them `text` may be empty.
2. **Always asked.** Neither «↗» nor the leave until the end of the day sends a file by itself: a file leaving the computer is more than a
   text. The question names each file by its full path and size, and has no checkbox. No question in that program: a card with the same.
3. What was shown is what goes: size and time of change are kept from the question and compared before the send, and once more right before Teams gets
   the file. Changed: nothing is sent, the card shows the file as it is now, and the next «Надіслати» sends that. Only a place that shows the
   files can send them: a toast of such a card has no Reply, and a new message in the chat gets a card of its own.
4. Refused before asking, with the reason to the agent: not a full path, not there, a folder, empty, a network path (`\\server\…`; not even
   looked at, a look would hand that server the user's Windows sign-in), a name with a line break, a right-to-left mark or a character
   that is not drawn, anything of Soroka's own data folder. A link is followed: the file it leads to is what the question names and what goes.
5. Sent the opened way: the user's unsent text or attachment in that chat stops it, as it stops a GIF. The files
   go in first and the text after them, so anything written there meanwhile is the user's: it stays and nothing is sent. The file's card not
   ready in a minute (a second more for each MB, two minutes at most: the agent's call waits for it), or Teams refusing it (its size, the
   company's rules): the card is taken out of the box, nothing is sent, the answer card says why.
   - The page is Soroka's own all that time. The user's click that needs it (Join, a link, a card's chat) cuts the upload short: nothing is sent,
     the card says to press again.
   - Another chat opened meanwhile: nothing is given, typed or cleared there. What stayed in the first chat's box is taken out by the next send
     there, while it is exactly what Soroka left.
   - Not certain whether it went (the box emptied by itself, another chat in sight right after Enter, no answer to the agent in time): «maybe
     sent», never «not sent», so nobody sends it twice.
6. The log has the number of files and their total size, never a name or a path.

One-on-one, group and the user's own chat. Not in a channel's thread at first: a file there goes into the whole team's files.

## What the user should know

Teams puts such a file into the user's OneDrive of the company («Microsoft Teams Chat Files») and opens it to the people of the chat, as when it
is attached by hand. Taking the message back does not remove the file from there.

## How it is checked

First a trial in the user's own chat «(ви)» with a small made-up text file: whether Teams takes a file given this way, how its card is told ready,
whether the hidden window is enough. If Teams does not take it, B is tried in the same trial; if neither works, nothing is built and the
user is told. Then the code, each part by a test that fails first, and a live send into «(ви)».
