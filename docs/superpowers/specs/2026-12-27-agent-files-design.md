# A file sent by an agent — design (short)

**Asked 2026-12-27:** an agent was told to send a message with a file; the text went, the file did not: «почему файл не скинул? мне пришлось
вручную отправить». To the proposal: «файлы от агента - было бы не плохо».

## Why

`draft_reply` carries text only, so a report or a log an agent has just made is still attached by hand.

## What exists (built on, not rebuilt)

- Texts go without the chat opened, by Teams' own command (`sendDirect.ts`): the page's Apollo client told `sendMessage`. Teams sends, with no
  request and no token of Soroka's.
- The question in the agent's own session, and the card in «Відповіді» for a program that cannot ask.
- Teams' own upload is a command of the same client: `uploadFile`, with the file in the call's context. `sendMessage` takes `files`, and Teams
  opens them to the chat's people before it sends (its code, 2026-12-27).

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. Teams' own upload command, then `sendMessage` with the files (chosen)** | the file given to an input of Soroka's own that is never shown, uploaded by Teams into the user's OneDrive, sent as a text is | An inner API of Teams: a change of it can break it, and then nothing is sent |
| B. Teams' own input under the compose box of the opened chat | the card waited for there, then Enter | Built first and tried on 2026-12-27: Teams took the file, but its card was not known by its marks, so nothing was sent and the file stayed under the box. The user: «мы же уходили от того чтобы в чат сообщение вписывалось как таковое». Removed |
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
5. Sent with no chat opened and nothing put into a compose box; what the user has open or half-typed does not matter.
   - Teams uploads each file into the folder of the user's OneDrive where it keeps chat files; a name already there gets a number from Teams,
     and # or % in a name becomes _ (Teams puts the name into the upload's address as it is).
     While it uploads, other work with Teams goes on. Up to a minute, a second more for each MB, two at most: the agent's call waits for it.
   - Then one message with the text and all the files. The chat's local data is looked at as for a text: the words and as many files.
   - Not all uploaded, no such command in the page, the page loaded anew: nothing is sent, the card says why. What did get up stays in the OneDrive.
   - Not certain whether the message went: «maybe sent», never «not sent», so nobody sends it twice. It has no other way, so it is never typed.
   - No quote on such a card: a quote needs the chat opened.
6. The log has the number of files and their total size, never a name, an address or a path. An error of Teams' gets there without them.
7. The preview card a file of the user's own gets under the compose box is known now: it stops a quote or a GIF there, as any file of theirs.

One-on-one, group and the user's own chat. Not in a channel's thread at first: a file there goes into the whole team's files.

## What the user should know

Teams puts such a file into the user's OneDrive of the company (the folder of chat files, named in Teams' language) and opens it to the people of the chat, as when it
is attached by hand. Taking the message back does not remove the file from there.

## How it is checked

Each part by a test that fails first; the page's scripts run in the tests against a stand-in of Teams' client. That a file input never put into a
page takes files through the debugger, and that a file changed after that is not read: seen in Electron on 2026-12-27.

Live on 2026-12-27, in the user's own chat «(ви)», with made-up files, no chat opened: a small text one (uploaded in 1 s, sent in 0.5 s), then one of
20 MB with # and % in its name together with a picture (uploaded in 6 s, sent in 0.3 s). The folder's name came from Teams' translation, each
message was found in the chat with its files, and the files open. Not seen yet: whether another person can open them, which the first file the user decides to send
to a colleague will show.
