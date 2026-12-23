# New letters from the work mail — design

**Asked 2026-12-23:** «может сделать чтобы и о сообщениях приходили уведомления в сороке, только не долго светились», «письма
только где я в «Кому»». The first idea (2026-12-22): «важное сообщение с ссылкой на почту или сразу возможностью прочесть в
тосте».

## Why

With the mail site closed the user learns of no letter. Success: a letter addressed to them shows for a moment in the
corner, enough to see who, what about and the first words; one click opens it in the browser. Failure, even if it works: a
stream of cards about mailing lists, or cards that stay in the way.

## What exists (built on, not rebuilt)

- src/mail.ts: the login (encrypted), one signed EWS request at a time (`ews`), the stop at a refused password and its card.
- src/ews.ts: the requests and their answers, pure, tested.
- src/toast.ts: an ordinary card lives 4 s, stays while the mouse is on it, one at a time; the calm «тук» by the sound setting.
- src/filters.ts: `quiet` (quiet hours, «Не турбувати», the tray's quiet hour) and `screenBusy` hold cards.
- src/watcher.ts: after the quiet, one card counts what came («Поки було тихо — повідомлень: N»).

## The change

1. **Which letters.** Unread, in the Inbox, with the user named in «Кому» personally: Exchange's own mark on a letter
   (`PidTagMessageToMe`). A copy («Копія») or a letter to a group address has none. A meeting invitation counts as a
   letter; a cancelled meeting's notice and others' answers to an invitation do not.
2. **Reading** (since the evening of 2026-12-23 otherwise: the mailbox's counts each minute, the week's letters when they
   changed; see the note in 2026-12-23-notices-bell-design.md)**.** Every minute, one small EWS request (`FindItem` on the Inbox: received since an hour before the newest one told of,
   as one held up on its way comes after a later one; 100 at most), with the login of the calendar. It never marks anything read. Asked for: the id, the sender's name, the subject,
   the first 255 characters (`item:Preview`), the time received, the mail site's own link to it.
3. **One new letter:** an ordinary card, 4 s, longer while the mouse is on it: «✉ sender», the subject, about two lines of
   the text. A click opens the letter on the mail site, in the browser. No buttons.
4. **Several at once:** one card, «✉ Нових листів: 3», the first three as «sender · subject», «…ще N» under them. A click opens
   the mail site.
5. **Held back** in the quiet hours, with «Не турбувати» and over a full-screen app, as the messages' cards are, and while the
   user is away (the computer locked, or untouched for 5 minutes): a 4-second card would pass unseen. After it, or
   once the VPN is back, or after a weekend: what is still unread comes as one card (4), not one by one. A letter read
   meanwhile elsewhere does not come.
6. **Settings, «Пошта»:** one switch, «Сповіщати про нові листи», on; «Лише листи, де ви в «Кому»» under it.
7. **The link** opens only if it is https on the mail's own host; else the mail site itself opens.
8. **On disk** only the ids and times of the letters told of in that hour; no sender, subject or text. In the log only counts («mail: 2 new
   letters»). Nothing of a letter goes to the AI.

## Approaches

- **A — asked every minute (picked).** The code of the calendar read again; a card up to a minute late; a dropped VPN
  needs nothing special.
- **B — the server tells (EWS streaming subscription).** At once, but a connection held all day, opened again every 30
  minutes and after every VPN drop, with a check for what was missed between, which is A anyway.
- Ruled out: the calendar's 10 minutes (too late for a letter); the mail site hidden in Soroka (its session expires).

## Decided by the user

- Only letters with them in «Кому»; shown for a short time; variant A (2026-12-23).

## My calls (to check)

- The Inbox only: a letter a mail rule moves to another folder is not shown.
- Meeting invitations are shown; cancellations are not (their «главное» for meetings).
- The «тук» only when the sound setting is «all»: with «important» letters are silent.
- The first run tells of nothing older than itself.

## Not in it

Reading the whole letter in the card, answering, marking read or deleting, «important» letters picked by the AI, other
folders. Each can come later if the short card is not enough.

## To be checked first, live

That this server gives the «Кому» mark, the preview and the link: the plan's first task reads them once and logs only how
many letters have each. No mark → the «Кому» names of the letter are compared with the mailbox owner's name instead.
