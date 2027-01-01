<p align="center"><img src="docs/icon.png" width="112" alt="Soroka's icon: a magpie perched on a chat bubble"></p>

<h1 align="center">Soroka</h1>

<p align="center"><b>English</b> · <a href="README.uk.md">Українська</a></p>

Soroka is a Windows tray app for Microsoft Teams (work or school accounts). It runs Teams on the web inside its own window, which can stay hidden. It brings personal messages, @mentions and calls to small cards in the corner of the screen, and lets you reply, react or get a summary from the card without opening Teams.

Replies and summaries can be written by the AI of the subscription you already pay for: Claude Code, Codex (ChatGPT), Gemini CLI and others. There are no API keys and no extra bills. Nothing goes to a colleague without you, unless you turn that on for a channel or a group chat yourself.

> Soroka is an independent project. It is not affiliated with, endorsed by or supported by Microsoft. It works with the Teams web app as it looks today, so a Teams update can break parts of it until Soroka is updated.

<p align="center"><img src="docs/screenshots/main-en.png" width="820" alt="Soroka's window: Teams' header as the title bar with Soroka's ▤, ✉ and ⚙, Soroka's buttons above the compose box and the Replies panel on the right"></p>

Soroka's window is Teams, with Teams' own header as the window's title bar. Soroka adds ▤, ✉ and ⚙ to it: ▤ opens the Replies panel on the right, ✉ the mail's letters and meetings (once a mailbox is connected), ⚙ the settings. In a chat, buttons above Teams' compose box suggest a reply, improve your text or summarize the chat; without AI only the summary is there. (Teams itself is left out of the picture.)

<p align="center">
  <img src="docs/screenshots/card-en.png" width="392" alt="A message card with an AI reply in the field, quick phrases and reactions">
  <img src="docs/screenshots/call-en.png" width="392" alt="An incoming call card">
</p>

## Features

**Notifications**
- Cards for personal messages, @mentions and keywords, also in group chats; "Every message in group chats" brings all of a group's. Mentions in channels come from Teams' Activity feed.
- Filters: «Only from», «Never from», quiet hours and «Quiet for an hour» in the tray icon's panel. Messages that arrive while it is quiet are announced when the quiet ends; calls always come.
- Reminders. A message that is still unanswered comes back after a set time, and a question of yours that got no reply can be followed up in one click.
- Optionally, the AI marks what needs no answer: such a card leaves sooner and sits at the bottom of «Replies». Every card still comes at once.
- Soroka's cards stand in for Teams' own pop-ups, for calls and meetings too. Important cards (a personal message, a mention of you) come with one soft tap, at most once a minute; Settings → Notifications → «Card sound»: important only, every card or none.

**Replying from a card**
- Reply right in the card. Quick phrases and Teams' quick reactions 👍 ❤️ 😆 are on the card; the full Teams reaction set is in its ⋯ menu.
- ✨ asks the AI for reply variants, and pressing it again shows the next one. Type what the reply should say ("decline politely, I'll do it tomorrow") before ✨ and every variant follows it.
- Your style (Settings → Replies): say how you write to colleagues, or let the AI build it from your messages, and the variants follow it. How you answer at work is a text of its own, for the agents.
- The «Replies» panel next to Teams keeps every card in one place. Cards can be snoozed (30 min, 1 h, 3 h, tomorrow) or sent with a quote. The red number on ▤ counts what waits for your click (an AI session's draft, a reminder, a failed send); a purple dot marks a result you asked for and have not looked at yet. A table or bold text copied from a card pastes into Teams as such, also into a message you are editing.
- Mail (settings → Mail), several mailboxes at once: Exchange on a company's own server gives letters, the calendar and reminders of meetings; Gmail, iCloud, ukr.net, Yahoo and any other mail with IMAP give letters, and the calendar with reminders by its iCal link (Google Calendar: “[Secret address in iCal format](https://support.google.com/calendar/answer/37648)”). Gmail, iCloud and Yahoo take an [app password](https://support.google.com/accounts/answer/185833), not the usual one. Microsoft 365 and Outlook.com no longer take a password from other programs: only their calendar can be connected, by a published link.
- ✉ shows how many letters wait unread, in red, and lists the mail of the last 7 days: the letters where you are in «To», unread ones in bold as in the mailbox itself, and the meetings you were reminded of. «Mark all as read» over the list and the tick on a letter's line mark letters read in the mailbox itself; the work mail's senders get no read receipt from that. Soroka changes nothing else in the mailbox, except that a Gmail letter you open from it is marked read there. A click opens the letter or the meeting; «Open the mail» opens the whole mailbox. Its second tab, «Calendar», shows the mail's calendar by months: a dot for each meeting, the picked day's meetings under it, «Join» on one that is on or starts within 15 minutes; cancelled and declined meetings are left out. The list is kept on your computer, encrypted by Windows (DPAPI), without the letters' text; removing the mail's sign-in in the settings deletes it.
- «Improve my text» above the compose box rewrites what you typed in Teams: fixed, shorter, politer or translated.
- Messages the AI wrote can carry a 🤖 mark. Your own words never get one.

**Summaries**
- A summary of one chat or one channel for a chosen period, of several chats at once, or «What I missed». Up to three can be made side by side: pick another chat and start the next, each comes to its own chat and as a notification. A summary stays in its chat till the next one; «Clear» removes it. You can also ask a question about a chat or a channel instead.
- A channel's summary takes its posts with all their replies, and the older ones nobody answered, from Teams' local data: nothing is opened or marked read. Open questions come the oldest first, each with how many days it waits; in a chat's summary too.
- «★ Ask all chats and channels» answers a question such as «where did we decide about returns?»: the AI picks search words in Ukrainian, Russian and English, Soroka finds the talks that have them, and the AI answers from those talks alone, with links to the messages. It searches what Teams keeps on your computer, opens nothing and marks nothing read; your own notes and what is on «Not to AI» are left out.
- Each point has a link to the message it comes from: a press opens the chat there.
- «★ Decisions» keeps for a year what your summaries had under «Decided», the points that link to a message: search it by words, open the message, see what a newer decision replaced, struck through under it. No AI request of its own; the AI sees only the same chat's decisions, with that chat's next summary.
- With «look at the code» ticked, Claude Code answers your question from the chat and your project's code, only reading; «Carry on in Claude» opens that session in a terminal.
- «Reply in the chat» under an answer about one chat turns it into three reply variants in «Replies».
- «Extract, no AI» works without any AI: it lists what waits for you, tasks, links, files, dates and who wrote.
- «While you were away»: at the time you set (the guide offers 09:00), once you are at the computer, a card lists the unread chats and how many new messages each has. By rules, no AI and no tokens; the chats stay unread.
- «★ Magpie's nest» lists the issue keys, files and links of the last 7 days from every chat and meeting, your own notes included, newest first. It reads Teams' local data only: no chat becomes read, nothing goes to AI. In the summary tab and the tray icon's panel.

<p align="center"><img src="docs/screenshots/summary-en.png" width="360" alt="A chat summary in the panel"></p>

**AI agents**
- «↗ Agent» on a message card, in a summary or on a channel post hands the talk and its pictures to your agent (Claude Code, Codex, Gemini CLI, Cursor or VS Code) in your project's folder. On a channel post it also writes into the thread that you have taken it, with your own text and emoji (Settings → Replies), unless someone already has.
- «Agents' access to Soroka» (Settings → AI, off by default) adds Soroka to Claude Code, Codex, Gemini CLI and VS Code as an MCP server (`Soroka.exe --mcp`). Ask the agent to find where something was said, and it searches all your chats by words; ask about a channel, and it finds a post by a word or reads its whole thread: from Teams' local data, with nothing opened and nothing marked read. What is on «Not to AI» it does not get.
- While the agent works on a channel post you gave it with «↗», it watches the thread: Claude Code tells you at once who added what, the other agents look again between their steps.
- Ask the agent to put its reply into the chat, and it comes as a card with «Send» and «Dismiss», in the corner and in «Replies». Tell it to send, and Soroka asks you first: in the agent's own session for a chat you handed over with «↗», with a card for any other. If something new came in the chat meanwhile, it does not go, and the agent gets that instead.
- The question shows the whole text and the chat it goes to. In a one-on-one the card also has «Send and allow until the end of the day»: till midnight that agent writes there without asking, up to 10 messages an hour, and a card shows each one. An agent whose program cannot show a question leaves a card.
- A table, bold text or code in the agent's reply comes into a chat as Teams' own. The agent can also quote the message it answers: the card shows the quote, and you can take it off before sending.
- A reply can take files along, up to 5 of 50 MB each, though not into a channel's thread. For files Soroka asks every time and shows each one's full path and size; Teams keeps them in your company OneDrive, as it does with a file you attach yourself.
- «Takes questions itself» (Settings → AI, off by default) needs no agent of yours. You add the people, channels and group chats whose questions it takes: when somebody there asks how your code works, Soroka lets Claude Code look into the projects folder, only reading, and brings a card with the answer ready and the files it comes from. You send it, change it, hand the question to your agent or dismiss it. For each channel and group chat you choose how far it goes: only prepare the answer (so at first: nothing is written there, a card comes where nobody replied); write your «On it» and leave the answer to you; or answer by itself too, after a minute on a card where you can stop it, with a first line that says an AI answered from the code and you have not checked it. For each you also set how long others have to take the question first (a minute, or none to five) and how many questions a day it may take, with one more number for all together. What somebody else took is theirs: Soroka writes nothing, and if their «On it» turns out to have come before yours, it deletes yours. One-on-ones never get anything by themselves, nor do group chats with people from outside your organisation. It works on your working days while you are at the computer, not in a call or in quiet hours.
- The agent can also ask a colleague in an existing chat — a card sent on your click, and the answer comes back to the agent — and write a note into your «(you)» chat at once; it cannot read that chat.

**Calls**
- An incoming call or a started meeting shows a card at the bottom right, above the other cards, with Teams' own buttons.
- When someone joins a recurring meeting you joined from Soroka in the last 4 weeks, a card with «Join» (Settings → Calls): Teams itself says nothing when a scheduled meeting starts.
- A call opens in its own window, as in the Teams app, and Teams' header in the main window shows a green pill with the call's time: a click brings the call forward. Screen sharing has a picker of screens and windows.
- While you share a screen or a window, a red frame shows what the others see, and a small tab at the edge of the screen has the microphone, pause, stop and a picture of what they get (Settings → Calls: the tab, a card with a large picture, or a panel at the bottom right). Only you see the frame and the controls. A row under the chats shows the same picture, and when the window you share gets minimized, Soroka says so and offers to bring it back.
- Two buttons over the call, «No video from others» and «Hide the shared screen», take the others' cameras or a shared screen out of the picture, for you only; a second press brings them back. When Teams says the connection is weak, or the network drops in a call, Soroka turns the others' video off by itself, once a call, and a card turns it back on (Settings → Calls).
- A shared screen can go into a window of its own, for a second monitor: the «Content» button in the call's bar, as in the Teams app.
- Minimize the call window and a small one stays on top, as Teams' compact view: microphone, camera, hand, people and leave, who is speaking and how many are in. Drag it past the left or right edge of the screen and it tucks away, leaving a tab that brings it back. Both windows and Soroka's cards stay out of screenshots and of the screen you share.
- A call you missed comes as a card once you are back at the computer, with «Open chat»; none if you have taken a call with that person since.
- During a call Ctrl+Alt+M turns your microphone on or off from any program; the camera has no key until you set one. Click either in Settings → Teams and keys to set your own. When the call window is behind others, its compact view shows for 3 seconds.
- Teams links open in Soroka, an e-mail's «Join the meeting» too, once you pick Soroka for them: on the browser's question «open this link using Microsoft Teams?» click «Choose another app», pick Soroka and tick «Always allow»; or in Windows' Settings → Default apps → Choose default apps by protocol, WEB+MSTEAMS and MSTEAMS → Soroka. A meeting link during a call opens nothing and brings the call forward; a chat link of another organisation is not opened, its card copies it.

- Lock the computer (Win+L) in the middle of a call and your microphone, camera and shared screen can go off, while the call goes on; a card then says what was turned off. Off at first: Settings → Calls.

**Jira** (Server / Data Center)
- Ticket keys and links in chats and cards show the ticket's status and name.
- A personal access token is kept encrypted by Windows (DPAPI) and sent only to the Jira it was saved for.

**Comfort**
- Interface in Ukrainian, English and Russian. When you pick Soroka's language or theme, Teams switches to it too, once; a later change in Teams itself stays.
- A right click on the tray icon opens a small panel: your status in Teams and the choice of another, the replies waiting, a quiet hour, a summary, the nest, the last notifications.
- Hotkeys in the Teams window: Ctrl+Shift+R suggest a reply, Ctrl+Shift+S summary, Ctrl+Shift+I improve my text, F5 reload Teams (also in the tray icon's panel; not during a call).
- A chat opens in its own window by a double click on it in the list, or Ctrl+O for the open one. It stands where you left the last one, a card of that chat brings it up, and after F5 it comes back.
- A call's, a chat's or a shared screen's window can stay on top of all the others: right click on its title → «On top of all windows».
- Ctrl and + or − (or the mouse wheel) make Teams larger or smaller, Ctrl+0 brings it back; Soroka remembers it, for the chats' own windows too.
- A right click on Soroka's icon in the taskbar: new chat, new meeting, calendar.
- The Teams app's keys in place of the web version's: Ctrl+N new chat, Ctrl+E search, Alt+← back, and the arrows back and forward beside the search (turn off in Settings → Teams and keys).
- When hidden, Soroka gives its memory back to Windows (about 250 MB instead of 1.5 GB). «Memory saver» (Settings → General) takes about 150 MB off Soroka itself, for more processor work as it starts; on computers with up to 8 GB it is on by itself.
- No network: after 10 s Teams' header shows «No connection · 3 min» (its tip says since when and what still works) and the tray icon a grey Wi-Fi struck through; short Wi-Fi blinks show nothing. Soroka leaves Teams alone till the network has been back for 30 s or Teams' server has answered for 10 s, and after an outage of over 2 minutes or a sleep it loads Teams afresh. Windows' own verdict counts, as its network icon shows it, and whether Teams' server answers: Soroka asks it every 30 s, with none of your data, so a Wi-Fi that is connected but does not work shows in about a minute.
- During a call the chats stay in the main window as they were: Teams opens the call's window itself, so there is one copy of Teams, and the chat you were in is still there. If the call window ever goes wrong, turn «Call window by Teams» off (Settings → Calls): the call then takes Teams' page with it and the chats load again beside it, as in the versions before; chats and shared screens get no windows of their own then.
- A new version comes as a card: «Install» downloads it from the Releases page, checks the author's signature and Soroka restarts as the new one.

## AI: your own plan, no API keys

Soroka finds the AI programs installed on your computer and uses the plan you are signed in with:

| Program | Plan |
|---|---|
| Claude Code (also the one inside Claude Desktop) | Claude |
| Codex CLI | ChatGPT |
| Gemini CLI | Google |
| GitHub Copilot CLI | GitHub Copilot |
| Cursor CLI (`cursor-agent`) | Cursor |
| Antigravity | Google |
| Ollama | none, runs on your computer |

«Refresh» in Settings → AI updates the programs (Codex is yours to update: `codex update`), then asks each which models your plan includes. You choose one model for replies and one for summaries. If a model hits its limit, the next ready one answers.

Live-tested: Claude Code and Codex. The others follow their documentation.

<p align="center"><img src="docs/screenshots/settings-en.png" width="720" alt="Settings → AI"></p>

Without any AI, Soroka still notifies, lets you reply by hand and makes the extract without AI. «Do not use AI» in the settings turns AI off completely.

## Privacy and safety

- **Nothing goes to a colleague without you.** Cards and the panel send on your click, and what an AI session on your computer wants to send waits for it too. There are two exceptions, both yours to make. In a one-on-one chat where you pressed «Send and allow until the end of the day» that agent's replies go at once till midnight, and a card shows each one. In a channel or a group chat where you let «Takes questions itself» write, your «On it» goes to a new question nobody else took, and, if you chose so, an answer labelled as an AI's after a minute on a card where you can stop it. Files are asked about every time.
- **Where your chats go.** The text of a chat goes only to the AI whose model you chose, under your plan's terms. Ollama keeps it on your computer. Free plans may train on what they get, so use a work plan for work chats.
- **«Not to AI».** Chats and people on this list never reach the AI. Their messages are also cut out of other chats' transcripts.
- **No tools for background AI.** What Soroka asks the AI on its own (reply variants made ahead for new messages, AI sorting) goes only to an AI without tools: Claude, Codex with its tools switched off, or Ollama when you picked it. A message in a chat cannot make the AI run commands, read files or open sites. Gemini, Antigravity, Copilot and Cursor have tools of their own: they answer only on your click, and see chats only after you allow it once. One exception, off until you turn it on: with «Takes questions itself» a colleague's question about the code goes to Claude Code, which can only read, and only your projects folder without its files of settings and passwords; what it found waits on a card for your click, except where you let it answer by itself.
- **Your data stays local.** Your Teams session, settings and the local API token live in `%APPDATA%\Soroka`. Soroka's own copies of your chats — the reply cards, the last summaries, what they decided for a year, the times and names of your calls for 60 days — are encrypted there by Windows for your account (`texts.bin`); AI sessions on your computer read the calls through the local API. What the Teams page itself keeps beside them is not encrypted, as in any browser. Soroka has no server of its own and sends no telemetry; Microsoft's telemetry from the Teams page is blocked and its in-app surveys are not loaded. Once a day it asks GitHub whether a newer version is out; that request carries nothing about you.
- **The local API is local only.** It listens on `127.0.0.1` and needs the token. It turns away requests from browser pages.

## Requirements

- Windows 10 or 11, x64. Other systems are not tested.
- A Microsoft Teams account for work or school.
- Optionally, one of the AI programs above, signed in with its plan.

## Install

1. Download `Soroka-Setup-<version>.exe` from the Releases page, or build it from source (below).
2. Run it. It installs for the current user, without admin rights. The installer is not code-signed, so Windows SmartScreen may warn: choose «More info» → «Run anyway».
3. Sign in to Teams in the window that opens. Soroka then sits in the tray. Open the settings from the tray icon or with ⚙ in the window's title bar.

## Build from source

```bash
npm ci
npm --prefix tools/vue-check ci   # the pages' type check, once
npm start          # run from source
npm run dist       # build release/Soroka-Setup-<version>.exe
```

`release/Soroka-Setup-<version>.exe /S` installs silently.

If you run it from a terminal inside VS Code, remove `ELECTRON_RUN_AS_NODE` first. VS Code sets it, and with it Electron starts as plain Node.

Releases are built by GitHub Actions: push a tag `vX.Y.Z` that matches the version in `package.json`, and [the release workflow](.github/workflows/release.yml) builds the installer and publishes it on the Releases page. It also signs the installer for the update check with the secret `UPDATE_SIGNING_KEY` of the environment `release` and publishes `Soroka-Setup-X.Y.Z.exe.sig` next to it. Installed copies offer an update only with that signature, and never run an installer whose signature does not match.

## Local API for AI sessions

Soroka serves an API on `127.0.0.1:8765` for AI sessions on your computer, such as Claude Code. Every request and every answer is signed with the token in `%APPDATA%\Soroka\token.txt` (HMAC-SHA256); the token itself is never sent. `tb.mts` wraps it:

```bash
node tb.mts chats                         # the chat list: * unread, @ mention
node tb.mts unread                        # unread personal chats and mentions
node tb.mts read "<chat>" [n]             # the last n messages
node tb.mts summary "<chat>" [n] [plain]  # a summary; plain: without AI
node tb.mts draft "<chat>" "<text>"       # a card for you to approve
node tb.mts send "<chat>" "<text>"        # sent after you click «Send» in a card
node tb.mts gifs "<query>"                # find GIFs, sends nothing
node tb.mts notify "<title>" "<text>"     # a card with a message for you
node tb.mts calls [YYYY-MM-DD]            # calls held in Soroka that day: start, end, minutes
```

## How it works

Soroka is an Electron app written in TypeScript. Teams runs as a web page in Soroka's window. Soroka reads the chat list and messages from that page and types and clicks in it through the Chrome DevTools protocol, so it works even while the window is hidden. A plain reply, a note and an agent's files go out by the page's own commands, without opening their chat. A watcher in the page reports new messages at once.

AI programs run as separate processes. A chat's text reaches them on standard input, or as an argument only when no shell is involved, so a message cannot inject commands.

## License

[Apache-2.0](LICENSE). Created by Pavlo Dykalo.

Microsoft and Microsoft Teams are trademarks of the Microsoft group of companies. Other product names belong to their owners.
