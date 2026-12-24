# Any mail, not only Exchange: IMAP letters and a calendar by link — design

**Asked 2026-12-23:** «это плохо, ведь мне это удобно, для моей конторы это так работает, а если кто-то другой установит и у него
другая почта? явно нужно что-то думать про универсальность». Of the three ways offered (below) the user agreed to the first:
«наверное я согласен с твоим планом».

## Why

✉ with its letters, calendar and reminders works for one kind of mail: Exchange on a company's own server, signed in to with a
password. Anyone else who installs Soroka gets none of it. Success: a person with Gmail, iCloud or a provider's mailbox connects it
in the settings in a few minutes and has the same list, the same calendar and the same reminders. Failure, even if it works: a
connected mailbox that quietly shows old or missing meetings, or a setup so long that nobody finishes it.

## Who gets what

| Mail | Letters | Calendar and reminders |
|---|---|---|
| Exchange on the company's server | as now | as now |
| Gmail | IMAP, an app password | the calendar's secret iCal address |
| iCloud, ukr.net, Yahoo, a provider or a company with IMAP | IMAP, mostly an app password | an iCal link, where the calendar has one |
| Microsoft 365, Outlook.com | no: password sign-in is switched off there | a published calendar's link, where the admin allows it |

Letters and calendar are connected apart: one without the other is fine. People on Microsoft 365 mostly have their meetings in
Teams' own calendar already.

## The change

1. **One seam in the code.** What the list, the calendar and the reminders need of a mailbox becomes one small interface with four
   questions: the Inbox's counts, the letters since a time, the meetings between two times (with their join links), the address of
   the mailbox's page. Today's Exchange code moves behind it as the first answer; nothing changes for the user.
2. **IMAP** is the second answer for letters. TLS only (port 993), the certificate checked. The Inbox is opened read-only
   (`EXAMINE`, `BODY.PEEK`): Soroka marks nothing as read but a Gmail letter the user opened from it (their yes, 2026-12-24: Gmail's site does not mark one opened by its link). Counts by `STATUS` once a minute, the week's letters only when they
   changed, as now. «To me» means the user's address is in «To».
3. **An iCal link** is the second answer for meetings. The file is asked for every 2 minutes, one over 2 MB every 10 (it always comes whole),
   and worked out again only when it changed, in a worker thread; repeating meetings are worked out here. Cancelled ones (`STATUS:CANCELLED`) and those the user declined are
   left out, as now. The join link comes from the place, the description or the conference field.
4. **The settings:** for each mailbox first a choice, «Exchange», «Gmail», «Інша пошта», then only the fields that kind needs:
   - Exchange: the address, the login, the password (as now);
   - Gmail: the address, the app password, the calendar's secret address, each with one line on where to get it and a link to
     Google's own help page;
   - other: the address, the password, the IMAP server (filled in for iCloud, ukr.net and Yahoo), the calendar's link, the
     mailbox's page.
   Saving checks each part that was filled in and says which one failed and why: the password, the server, the link.
5. **Opening:** a Gmail letter opens in Gmail by its thread's id, which Gmail gives over IMAP: the letter itself, not a search's list of one. Other webmail has no such link, so there a click
   opens the mailbox's page; with no page given the line is not a button.
6. **The words follow the kind:** «увімкнений VPN?» is said only for Exchange, for the others «немає зв'язку з поштою». The line
   «Лише Exchange…» leaves the settings and the README.

## Several mailboxes at once

**Asked 2026-12-23:** «а если я забью несколько почт сразу, как это будет работать?», and to the picture with several: «да, делаем
несколько почт». The work mail with its reminders stays while a mailbox of one's own is added beside it.

- **The settings:** the mailboxes connected are a list, each with its own state, «Змінити» and «Видалити»; under it «+ Додати пошту»
  opens the choice of kind. While one is added or changed the others go on.
- **The letters** of all are one list by time, the unread ones counted together; beside a line's time is its mailbox: «Робоча» for
  Exchange, «Gmail», else the address's domain. The foot has a link to each mailbox that has a page.
- **The meetings** of all calendars are one month, and each reminds. The same meeting in two calendars reminds once (with the iCal step).
- **Each fails alone:** with no VPN only Exchange is silent; a refused password stops its own mailbox, says which one it is, and
  nothing else. A slow one keeps no other waiting.
- **With one mailbox** everything looks as before: no names, one link.

## Not in it

- Signing in through Google or Microsoft (OAuth). It is the only way to a Microsoft 365 mailbox's letters, but the app must be
  registered with both, Google's check may take weeks, and a company's admin may have to allow it. To come back to when somebody
  needs it; the seam of item 1 is where it would go.
- Folders other than the Inbox; sending, answering, marking as read; making or answering meetings.
- CalDAV. The link covers reading; CalDAV with Google needs OAuth anyway.

## Constraints

- The password and the calendar's link are both secrets (whoever has the link reads the calendar): kept in the same encrypted
  file, never shown back, never in the log, not even inside an error's text. The log has counts, states and the kind of mail.
- A refused password goes by the rule there is: once more after 10 minutes, then nothing until a login is saved again.
- `https:` only for the link (`webcal:` is read as `https:`), 20 MB at most, 15 s at most.
- Nothing about the user's address or domain is sent to a directory service to guess the server: a short built-in table, else typed.
- The user's own Exchange connection, its file and its reminders go on over the update without signing in again.

## Approaches

- **A. IMAP and an iCal link (chosen).** No registration anywhere; covers most mail. The person gets an app password and a link
  themselves, and a work Google account's admin may forbid both.
- **B. «Sign in with Google / Microsoft».** The easiest for the person and the only way for Microsoft 365 letters; the author
  registers and re-verifies the app.
- **C. Exchange only, said openly.** Done already (ede080f); no help to anyone else.

Inside A, **a library or our own code.** IMAP and repeating meetings with time zones are full of special cases, so both come from
tested libraries: `imapflow` (MIT, 2 MB, 8 dependencies of its own; its logger switched off, it would write commands) and `ical.js`
(MPL-2.0, no dependencies). They are the first npm libraries the app itself would carry besides `koffi`. Our own code for Exchange
was right because it needs four fixed requests; here it would not be.

## Found out before the code

1. **Google's secret link is not late** (2026-12-23, a calendar made for it, read once a minute): a meeting added was in it within
   2.5 minutes, one moved after 47 s, one deleted 6 s after. So a cancelled meeting is known by the next read, as with Exchange.
2. **Google sends the whole file each time:** no `ETag`, no `Last-Modified`, `no-store`. It is packed on the way; the text is
   compared here and worked out again only when it changed.
3. **A big calendar must not be worked out in the main process.** Made-up files over ten years with `ical.js`: 2000 meetings and 20
   daily repeating ones took 0.1 s to parse and 1.3 s to work out for five weeks; 8000 and 60 took 0.4 s and 3.7 s. So it runs in a
   worker thread. The library also looks through the whole file for each meeting unless the moved ones (`RECURRENCE-ID`) are handed
   to it: 22 s in place of 3.7 s.

4. **`imapflow` against a made-up server** (2026-12-23): a refused password is sent once per connection; the Inbox is opened with
   `EXAMINE` and read with `BODY.PEEK`; Gmail's tabs can be asked for (`X-GM-RAW category:primary`). It calls a server that is busy
   (`UNAVAILABLE`) a refused login too, so the code decides that by the server's code. Loading it takes 0.24 s: only once a mailbox
   needs it. 2.15.2 came out that very day, so 2.12.2, a month old and tried the same way, is taken.
5. **An antivirus may sit in the middle.** One tried here changed the IMAP requests even inside the computer (its own request added, the
   «first 1000 bytes» taken off). So a longer answer than asked for must do no harm, and certificates are checked against Windows' own
   list too, where an antivirus puts its root.

Still open, for the live check of the finished parts: whether the link has the declined mark and a Meet meeting's join link, and
whether Gmail's letter link opens the letter in the right account. In the tests a made-up IMAP server and made-up files stand in
for the real ones.

## The order

1. The seam, with Exchange behind it: no visible change, all of today's tests stay green.
2. Several mailboxes, then the letters over IMAP together with their settings (2026-12-23: with the settings last, two steps would have
   shown the user nothing and could not be tried).
3. The iCal calendar with its field in the settings.

The texts and the README go with the step that changes them.

Each is a commit or a few of its own, and after each the app is whole.

## For the next steps, from the review of the first (2026-12-23)

- A mailbox must be able to say «no letters» or «no calendar» (one part without the other): no answer is said as «not reachable» now.
- The check on saving gives one answer; the settings have to say which part failed.
- The rule for a refused password covers the whole login. A calendar's link must leave `signIn` out, or its 200 would clear the IMAP
  refusal each time and the second one would never count; and a refused password must not stop the link.
- `exchange(login)` is made anew for each question: what is worked out of a calendar's file has to outlive one question.
- `mail.ts` puts the link it kept over the one just read when the id and the change key match: for a link calendar only where none came.

## Decided with the calendar by a link (2026-12-24)

- A mailbox has two sides, letters and calendar, each asked by itself (`accounts.ts` `Line`); for Exchange both are one.
- What was saved need not be typed again: Google shows an app password once. The saved password goes to its own address and server alone;
  the link stays with another address of the same mailbox, as it is sent to its own host only.
- A link that opens nothing is tried on every 10 minutes and called dead after an hour of refusals in a row: the server may be ailing, and a night asleep
  is no hour. Until then the kept week reminds.
- A meeting in two calendars is one by its start and its join link, or its subject where one of them has no link: one card, with the link of
  whichever has one. In the month it stays on two lines.
- The meetings read are kept encrypted, as the login and the letters' list; before that their file lay open (the user, 2026-12-24: «не хочу
  чтобы данные утекали»). A mailbox removed leaves nothing: neither its login, its meetings and its lines, nor its letters' ids.
- The file is taken meeting by meeting: `ical.js` refuses a whole file for one bad line. Those left out are counted in the log. A moved time
  that cannot be read hides itself, not its series.
- A zone the file names and does not describe is taken from the computer's own list; one nobody knows is the computer's clock.
- The file is asked for by `net.request`: Electron's `net.fetch` does not say where a redirect led, and only `https:` may be followed.

## My calls

- One choice of kind in the settings instead of guessing it by the address: a company's domain says nothing of its server.
- Gmail is a kind of its own only for its hints and its letter link; underneath it is IMAP like the others.
- Of Gmail only the «Primary» tab: adverts and social networks would each get a card. Gmail on a phone tells of the same ones.
- Letters are looked at once a minute as now, not pushed (`IDLE`): one way for every kind.
- With a calendar and no letters ✉ is still there, without a number, and opens the calendar.
