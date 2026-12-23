# The bell: a list of what came — design

**Asked 2026-12-23:** «а можно как то видеть список того что пришло?», «только как-то по человечески, может на форме сверху
там где настройки», «типа как колокольчик с уведомлениями». The picture was approved the same day: «да, подходит».

> **Changed the same evening: an envelope, the mail alone.** The user: «может все таки не колокольчик стоило делать, а то с
> тимсом перекликается», «зачем нужно там хранить сообщения чатов не понятно, да и упоминания и посты каналов и пропущенные
> звонки есть в тимс». The picture was approved: «да, делай как на картинке». What is below stands, but:
>
> - ✉ in place of 🔔; its dot means a letter or a meeting and nothing else. No mail connected: no ✉.
> - The list is called «Пошта» and has the letters and the mail's meetings alone. Chat messages, mentions, channel posts and
>   missed calls are not in it: Teams has them itself, its own bell among them. Their cards come as before.
> - Lines of those kinds kept by the build before leave the list and the file at the first start.

> **Changed once more that evening: as Gmail on a phone.** The user: «может в почте нужно также красным отображать кол-во не
> прочтенного?», «в принципе лучше было бы отображать по типу как Gmail»; of the two pictures: «делай как Gmail в телефоне».
>
> - **The letters are the mailbox's own:** the Inbox's letters of the last 7 days with the user in «To», read or not, 100 at
>   most. An unread one is bold (sender, subject, the time in colour); its first words are plain under it. A round avatar with
>   the sender's first letters, a calendar for a meeting. No hint and no «Очистити»: the list repeats the mailbox.
> - **✉ has a red count** of the unread ones in place of the dot, «99+» at most; the head says «3 непрочитані».
> - **Read elsewhere, deleted:** so here within a minute. Each minute the Inbox's two counts are asked for (`GetFolder`, a
>   small answer); the letters again only when those changed, and every 10 minutes. Opening the list looks at once, opening a
>   letter 10 s later: the mail's page marks it read. Soroka itself still marks nothing.
> - **The switch «Сповіщати про нові листи»** is the cards' alone: off, the list and the count go on.
> - **A meeting's line** comes with its card as before, never bold, not in the count. Nothing counts as «looked at» any more, so
>   the list stays open when the window is hidden, as the replies do.
> - **On disk** as before, encrypted; the first words in memory only: after a restart they come with the first look.
> - **No VPN:** the list as it was at the last look.
>
> Approaches: the week's letters every minute (up to ~100 KB a time, too much for a weak network); the unread ones every
> minute and the rest now and then (two lists to keep together, a letter read elsewhere before Soroka saw it late by
> minutes); the counts first (chosen).

> **A tab beside it, the same evening:** the mail's calendar (2026-12-23-mail-calendar-design.md). The head has two tabs now,
> «Пошта» and «Календар»; the words «3 непрочитані» became a red number on the first one: there was no room for both.

## Why

A card is on screen for 4–10 seconds and then gone; the tray's «Останні сповіщення» keeps ten titles until a restart, and
nobody looks there. Success: whoever was away or missed a card opens one list at the window's top, sees who wrote and about
what, and gets to it in one click. Failure, even if it works: a list full of Soroka's own service messages, or one more
place that has to be tidied.

## What exists (built on, not rebuilt)

- src/panel.ts: the 360 px panel right of Teams, one page at a time, sliding in and out; `web/drafts` and `web/summary`.
- src/teamsUi.ts and web/strip/App.vue: Soroka's ▤ ⚙ in Teams' header, and the same two while that header is not there.
- src/watcher.ts, src/letters.ts, src/mail.ts, src/calls.ts: where each card is made, with what its click opens.
- src/mail.ts, src/jira.ts: secrets kept in a file encrypted by Windows for this user (`safeStorage`).

## The change

1. **The button:** 🔔 between ▤ and ⚙, in Teams' header and in Soroka's own strip. A dot on it when something came since the
   list was last on screen. A click opens the list, a second one closes the panel.
2. **The list** is a page of the same panel. A line has an icon of its kind, who, the time, and under them the subject or the
   first words, each cut to one line. Days are headings («Сьогодні», «Вчора», a date). New lines are bright until the
   list is left. Under the list: «За 7 днів» and «Очистити».
3. **What is in it:** letters, chat messages, mentions and posts in channels, the mail's meetings, missed calls. Each letter has
   a line of its own, also when one card told of several.
4. **Quiet hours and full-screen apps** hold the cards, not the list: a letter or a chat message is in it as it comes. Channel
   posts, mentions and missed calls come into it with their cards, once the quiet is over.
5. **A click:** a letter opens in the browser; a message or a missed call opens its chat, at the message; a mention opens in
   Activity; a meeting opens by its link, as «Підключитися» does. A line with nothing to open is not a button.
6. **One chat, one new line:** the next message of a chat takes the place of its line while that line is still new; so do a
   channel's mentions and a meeting's two cards. After the list was looked at, a new line comes.
7. **Kept 7 days, 200 lines at most,** in a file encrypted by Windows like the mail's password: a restart loses nothing. If
   Windows cannot encrypt, the list lives in memory only. The log has counts alone, never a name, a subject or a text.
8. **«Очистити»** empties the list and the file. Letters and chats are untouched.

## The panel's head (decided)

The approved picture had «Сповіщення» as a third tab. It does not fit: in the window as it is the panel reaches the top, and
Windows' — ☐ ✕ take 138 of its 360 px. Three tabs with ✕ need 302 px of the 222 left (measured in the built page).

- **A — the list has a head of its own (picked by the user, 2026-12-23):** «Сповіщення» and ✕. «Відповіді» and «Підсумок» stay as they are; ▤ opens them,
  🔔 the list. The least change; from the list to the replies it is one click on ▤.
- **B — the tabs as icons:** all three stay in one row, but «Відповіді» and «Підсумок» lose their words on every page.
- **C — the tabs a row lower:** all three with words, and 34 px less for the content on every page.

## Approaches to the place (decided)

- **The panel (picked by the user).** Room for a week of lines, stays open beside the chats, all its workings exist.
- **A drop-down under the bell.** Closer to other programs, but a new kind of window over Teams, with its own closing rules.
- **A longer tray list.** Titles only, and already there: not «по человечески».

## My calls (to check)

- ▤ while the list is open opens the replies; it closes the panel only when the replies or the summary are up, as now.
- Not in the list: Soroka's own words («Реакцію поставлено», limits, updates), agents' questions and drafts (they are in
  «Відповіді» with a red count), reminders of an old message, a call ringing now (a missed one is in it).
- A chat read in Teams itself stays bright here until the list is opened: the dot says «came», not «unread».
- Letters are asked for in the quiet hours too, for the list; not while the computer is untouched for 5 minutes, then within a
  minute of coming back.
- The mail's login removed in the settings: letters and meetings leave the list with it.
- A meeting's line says its name, time and place, without «Зараз» from the picture: an hour later that would be untrue.
- The dot and no count: a number would grow all day in busy chats.

## This changes an earlier decision

The letters' design kept nothing of a letter on disk but a time. Now the sender, the subject and the link are kept, encrypted,
for 7 days; the letter's first words are not. Told to the user with the picture and approved.

## Not in it

Search, filters by kind, marking a letter read, answering from the list, a sound of its own, other days than the last seven.
