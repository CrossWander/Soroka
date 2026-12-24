# Meetings from the work mailbox's calendar — design

**Asked 2026-12-22:** «у меня есть рабочая почта, в которой записываются встречи в календаре — может можно сделать, чтобы
Сорока знала об этих встречах и сама писала, что сейчас встреча и нужно подключиться, по ссылке, что откроется сразу в Тимс».
**Picked 2026-12-23:** variant B — Soroka reads the calendar from the mail server itself, «логин и пароль шифровать, в
настройках можно было всё менять, и если нужен реконнект — они сами вставлялись».

## Why

The user learns of these meetings only from the mail site's own reminder sounds; with the site closed they miss meetings.
The meetings are **not in Teams' calendar** («это главная проблема»), so Soroka, which sees only Teams, knows nothing of
them today.

Success: with the mail site closed, a short card comes 15 minutes before a meeting, and at its start one with
«Підключитися»: one click puts the user in the Teams meeting inside Soroka.

## What was checked (2026-12-23)

- The mailbox is on-premises Exchange behind a VPN (Outlook on the web, Exchange 2016: `X-OWA-Version: 15.1`). Its address
  is the user's setting, never in this repo.
- EWS answers at `<origin>/EWS/Exchange.asmx`: `401` with `WWW-Authenticate: Negotiate` and `NTLM` only — no Basic.
- Its certificate is trusted by Windows here (Schannel: `ssl_verify_result=0`): no certificate pinning or extra root needed.
- The Windows account here is local (`USERDOMAIN` = the computer's name), so there is no Windows single sign-on to the mail
  domain: the login and password must be given.
- Classic Outlook is not installed (COM is out); Microsoft Graph needs an admin's consent (out).

## What exists (built on, not rebuilt)

- **The Jira token** (src/jira.ts): a secret encrypted by Windows for this user (safeStorage, DPAPI) in a file of its own,
  bound to the address it was saved for and sent only there, checked against the server before it is saved, never shown
  again, never logged. The mail's login and password follow the same pattern.
- **Teams links from mail open in Soroka** (src/linkHandler.ts `takeLink`, src/teamsLinks.ts): a meeting link joins in
  Soroka, with its verdicts (already in that call, another tenant).
- **Cards** (src/toast.ts `toast`, `ding`): a card in the corner with actions, the calm «тук» (`build/card.wav`), the sound
  setting, quiet hours (src/filters.ts `quiet`) and a full-screen app (`screenBusy`) hold cards back.
- **Settings** (src/shared/settings.ts, web/settings): the Jira address field and its token field are the model for the
  mail's fields.

## The change

1. **Settings, «Пошта (календар)».** Three fields: the mail's address as the user opens it in the browser (the EWS address
   is its origin + `/EWS/Exchange.asmx`), the login (`DOMAIN\user` or `user@domain`, as the mail site takes it) and the
   password. «Зберегти» first reads the calendar with them:
   - it works → saved, encrypted; the section says «Підключено: <login>»;
   - `401` → «Логін або пароль не підходять», nothing saved;
   - no answer → «Пошта не відповідає — увімкнений VPN?», nothing saved.
   Any field can be changed later (saving checks again); «Видалити» removes them. The password is never shown back, never
   in settings.json, never in the log, never sent anywhere but the saved address.
2. **Reading.** Every 2 minutes while Soroka runs (10 at first; the user, 2026-12-24: «опрос редкий»), and once the network is back: the meetings from today 00:00 to the end
   of tomorrow, local time (EWS `FindItem` with a `CalendarView` on the calendar folder: recurring meetings come expanded).
   For a meeting whose join link is not known yet, its body is read once (`GetItem`) to find it. Kept per meeting: its id,
   subject, start, end, location, whether it is cancelled, the user's answer (accepted, declined…), all-day or not, the
   join link. Nothing else.
3. **Signing in.** Electron's own network (`net.request`): its `login` event gets the saved login and password, and
   Chromium does NTLM. Only for the saved address's origin; no redirect followed. No new dependency.
4. **The cache.** The meetings read are kept in a file in the app's data, so reminders still come with the VPN off and after
   a restart. A failed read changes nothing in it.
5. **The reminders: two cards per meeting** (the user, 2026-12-23: «напоминал бы без ссылки и прочего за 10–15 минут до
   встречи»), whatever reminder the meeting itself has:
   - **15 minutes before:** a short card — the subject and «10:00–10:30 · через 15 хв», no buttons; a message card's
     window and life (toast.ts, `long`), the «тук» as an important card's.
   - **At the start:** «зараз» — the subject, the time, the place, «Підключитися» when there is a link. **Its window is the
     call card's**, as «Почалася нарада» (calls.ts `ring`), not a message card: it goes on «Підключитися», its ✕, or 10
     minutes after the start. Message cards do not wait for it.
   One pair per meeting and start time: a meeting moved to another time reminds again. None for a cancelled or declined
   meeting, an all-day one, one already over, or the meeting the user is already in.
   - **Nothing holds either back** — not Teams' «Не турбувати», the tray's quiet hour, the status schedule, the quiet hours or a
     full-screen app (as `meetingLook`'s card now). During the user's own screen share it comes too: every card of
     Soroka's is kept out of a shared screen already (toast.ts `cardWindow`: content protection), so the others never see
     the subject (2026-12-23, found while planning: the wait for the share's end the user approved is not needed).
6. **«Підключитися».** A Teams link → `takeLink`, exactly as a Teams link from mail opens now. Another web link (Zoom and
   the like) → the browser. No link → no button; the card names the place.
7. **The password stops working** (a `401` after it worked, e.g. after a password change): nothing is sent for 10
   minutes, then the login goes once more, as one refusal may be the server's own trouble. Refused again: reading stops —
   repeated refused sign-ins could lock the account — and one card says «Пошта не приймає пароль — онови його в налаштуваннях»,
   its button opening the settings. Saving again resumes reading.
8. **The log:** counts and states only («mail: 5 meetings, 2 with a Teams link», «mail: not reachable», «mail: sign-in
   refused»). Never a subject, a name, a link, a login or the address.

## Approaches

- **A — the mail site inside Soroka**, in a session of its own, signed into once; read hidden every 10–15 minutes. No
  password stored, and the mail's letters would come later from the same page. But it reads the site's internal
  requests (no public API), and its session expires: the user signs in again by hand.
- **B — EWS, the login and password encrypted (picked).** Light (one request, no page), Exchange's official API for
  programs, and the stored login and password sign in again by themselves — the user's «чтобы сами вставлялись». The cost:
  the password is stored (encrypted by Windows, readable only by this user on this computer) and is changed in the
  settings after every password change.
- Ruled out: classic Outlook (not installed), Microsoft Graph (admin consent), Basic auth (the server does not offer it).

## Decided by the user

- Variant B; the login and password stored encrypted; changeable in the settings; used again by themselves on every
  reconnect.
- Two cards: a short one 15 minutes before, no buttons; at the start «зараз» with «Підключитися» in the call card's
  window, up 10 minutes (2026-12-23).
- Nothing holds the reminders back (2026-12-23; their own screen share neither: the cards are out of it).

## My calls (to check)

- Every 10 minutes (2 since 2026-12-24); today and tomorrow.
- 15 minutes (the user said 10–15), not the meeting's own reminder setting; a meeting the user organizes is reminded too.
- Soroka started less than 15 minutes before a meeting → the short card at once, «через N хв»; started during it → the
  start card at once, if it is not more than 10 minutes in.
- A meeting cancelled while the VPN was off is still reminded from the cache (nothing can tell otherwise).
- NTLM: nobody has signed in through Electron's `net.request` yet. The plan's first task is that sign-in, live, with the
  user's login. Should Chromium fail it, a small NTLM client over Node's https is allowed as the one dependency.
- Soroka's own «Почалася нарада» card (calls.ts `meetingLook`, Teams' recurring meetings) and this one for the same
  meeting: one start card. They are matched by the meeting's chat id, which the Teams join link carries
  (`19:meeting_…@thread.v2`); the one already up stays.

## Non-goals

- Letters (important mail in a card, read in it, a link to it): a project of its own, after this one.
- Writing to the calendar: accepting, declining, moving.
- A list of the day's meetings in Soroka.
- Shared or other people's calendars; other mailboxes.

## Anti-goals

- The password in plain text anywhere, in the repo, in the log.
- The account locked by Soroka's retries.
- A reminder for a cancelled or declined meeting read as such.
- The server's address, the company's name or the user's login in this public repo.
- A louder or longer sound than the «тук».

## Constraints

- Electron 45; Windows' encryption (safeStorage) as the Jira token's; no plain-text fallback.
- The UI's three languages (uk, en, ru).
- EWS times are UTC: shown in local time.
- The cache holds meeting subjects: it stays in the app's data, as the Teams data Soroka keeps, and is never logged.

## Left to the builder

- How the EWS XML is read (a few known elements: string matching over the known response shape is enough; a dependency
  only if that proves fragile).
- The file names, the settings section's layout, the card's exact look within the existing card.
- Tests: the EWS request and the parsing on made-up responses (no real meeting data in the repo), the reminder timing, the
  `401` stop. A live check against the user's server, with their own sign-in, before calling it done.
