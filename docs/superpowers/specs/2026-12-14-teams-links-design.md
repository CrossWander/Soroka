# Teams links open in Soroka

Date: 2026-12-14. The user approved the outline in conversation the same day.

## Why

A Teams link in an e-mail ("Join the meeting") opens the separate Teams app, not Soroka, which is the Teams the user
actually works in. The link's path today:

1. The e-mail opens Teams' launcher page in the browser («Присоединитесь к собранию Teams»).
2. The page asks the browser to open a `web+msteams` link.
3. The browser asks: «Разрешить https://teams.microsoft.com открыть ссылку web+msteams используя Microsoft Teams?»,
   with a «Выбрать другое приложение» link and an «Всегда разрешать» box.
4. Windows hands the link to the new Teams (the MSTeams package). Its package claims `web+msteams`, `msteams` and
   `ms-teams`.

Soroka claims no link of any kind, so Windows has no other app to offer.

## Goals

1. **Soroka is offered in Windows' app choice** for `web+msteams` and `msteams` links: the list behind «Выбрать
   другое приложение», and Settings → Default apps → by protocol.
2. **One pick by the user is enough.** After the user picks Soroka once in that list and ticks «Всегда разрешать» in
   the browser, links go to Soroka. Teams' own updates do not take them back, because Windows keeps the user's pick.
3. **A link that comes opens in Soroka's Teams window:**
   - the window comes forward;
   - a meeting link leads to Teams' join screen, and after the join the call goes to its own window as now
     (`popOutCall`);
   - a link to a chat, a message or a channel opens that place.
4. **A link that starts Soroka also opens:** Soroka was not running, Windows started it with the link, and the link
   opens once Teams' page is ready.

## Non-goals

- Soroka does not take the links over silently, by writing itself in as the default behind the user's back. Windows
  protects the user's choice from programs, and the new Teams would write itself back on its next update. The pick
  stays the user's.
- No setting in Soroka's ⚙ for this. The user's pick in Windows is the switch, and the README says how to make it.
- No removal or disabling of the new Teams. The user may turn off its autostart, but Soroka does not touch it.
- No links of other Microsoft apps: Outlook, OneDrive, SharePoint.

## Anti-goals

- **A link must never run anything but a page of Teams.** Any web page or program can launch `web+msteams:` /
  `msteams:` with any text. Soroka opens only a page on its own Teams host (`TEAMS_URL`, today
  `https://teams.cloud.microsoft/`), built from the link's Teams path and query. It drops anything else with a log
  line.
  - Chromium switches put after the link on the command line are refused by Electron's own check of the command line
    (the fix of CVE-2018-1000006): the command keeps `"%1"` last.
  - Soroka checks the link itself as well.
- **The log never holds the link's ids or its query** (meeting ids, tenant and organizer ids). It shows the scheme and
  the link's kind (`l/meetup-join`, `l/message`, `l/chat`, `l/channel`), nothing more.
- **A link must not break a call in progress.** While a call has its own window, the link opens in the chats
  window's page, not in the call's page. A meeting link is not opened at all then (see below): a second Teams client
  in a call would keep a second live microphone.
- **A link must not move Soroka to another organisation.** Soroka has one Teams page; its watchers, `store.ts` and the
  calls all read it. A chat or channel link of a tenant where the user is a guest could switch that page to it.

## The design

### Registration

At each start, Soroka writes its registration to HKCU. This needs no admin rights and is idempotent. The keys:

- `Software\Classes\Soroka.TeamsLink`: the ProgId.
  - `URL Protocol` = ``.
  - `shell\open\command` = `"<Soroka.exe>" "%1"`.
  - `DefaultIcon` = the app's icon.
- `Software\Soroka\Capabilities`:
  - `ApplicationName` = `Soroka`;
  - `ApplicationDescription`;
  - `URLAssociations`: `web+msteams` = `Soroka.TeamsLink`, `msteams` = `Soroka.TeamsLink`.
- `Software\RegisteredApplications`: `Soroka` = `Software\Soroka\Capabilities`.

Soroka never writes `UserChoice` and never overwrites `Software\Classes\web+msteams` / `msteams`: those belong to the
user's pick and to the Teams package. The uninstaller removes the three keys (`build/installer.nsh`,
`customUnInstall`).

This is the builder's call within that rule: the keys are written with `reg.exe` or a small native call. A dev run
(`electron .`) writes nothing, as the update and autostart code already skip a dev run.

### Receiving a link

- **Soroka is running:** `app.on('second-instance', (e, argv) => ...)` finds the link in `argv` and opens it. Without a
  link, it shows the Teams window as now.
- **Soroka was not running:** `main.ts` finds the link in `process.argv` and opens it once Teams' page reports itself
  ready. Soroka uses the same hook it uses to open a chat after the start.
- **`entry.ts`:** a link is not `--mcp` / `--mcp-remove`. Those checks compare whole arguments, so a link never
  matches them.

### Turning a link into a page (a pure function, tested alone)

`teamsLink(arg: string): { url: string; kind: string } | null`:

- It accepts `web+msteams:` and `msteams:` in any case. What follows is the Teams path:
  - with no host, or with `//teams.microsoft.com` or `//teams.cloud.microsoft`;
  - possibly percent-encoded once as a whole.
- It returns the page on Soroka's own Teams host (`TEAMS_URL`) with the original path and query. Soroka's page lives
  on `teams.cloud.microsoft`. Loading `teams.microsoft.com` there would be another origin, with its own storage and
  sign-in, and `store.ts` would read an empty store.
- **Accepted paths:**
  - `/l/<kind>/...`, where `kind` is one of `meetup-join`, `message`, `chat`, `channel`, `team`, `call`, `file`,
    `entity`;
  - `/meet/<id>`, Microsoft's short meeting links;
  - and exactly what the recon step records, if real links take another shape. The widening is written down as a
    ruling, and the host rule stays.
- It returns null for any other host, scheme, path or kind, and for anything with credentials, a port or a fragment
  that names another site.

The exact shape of the link the launcher page sends is not known yet. A recon step (below) records it once, with ids
cut, and the tests use that shape with made-up ids.

### Opening it

The way into the loaded Teams page is decided by a recon step, because it is not known whether Teams web takes a
`/l/...` deep link without reloading:

1. **In place (preferred):** the loaded page is led to the link in a way Teams' own router accepts, for example its
   launcher route or a `history` navigation that Teams picks up.
2. **Reload (fallback):** `teamsPage.loadURL(url)`, on the same host as the page, so the cookies, the sign-in and
   Teams' local data stay. The cost is 5–10 s of Teams starting again from its cache.

The window comes forward through `showTeams()` either way. A link that fails to open shows Soroka's error card
(«Не удалось открыть ссылку Teams»), and the link is not lost: the card's action copies it.

It does not open the link in the browser. Once the user has ticked «Всегда разрешать», the browser's launcher page
would hand the link straight back to Soroka, again and again.

### A meeting link during a call (the user's choice, 2026-12-14)

The kinds `meetup-join` and `meet` while `callWin` exists:

- the call window comes forward (restore, focus);
- Soroka's card «Идёт звонок — новая встреча не открыта» shows, with «Скопировать ссылку»;
- the link is not opened.

If it was the same meeting, the user is where they wanted to be. Other kinds open in the chats window's page as above.
In the low-memory mode, where that page is not loaded during a call, they wait for it.

### Another organisation's link (the user's choice, 2026-12-14)

- **Meeting links of any organisation open.** Teams joins them as a guest and does not switch the user's
  organisation.
- **Other kinds** (chat, message, channel, team, file, entity) open only when they name no tenant or name the
  signed-in one:
  - The link's tenant comes from its `tenantId` parameter, or from `Tid` in its `context` JSON.
  - Otherwise Soroka's card «Ссылка другой организации» shows, with «Скопировать ссылку», and the link is not opened.
- **The signed-in tenant is read once per start**, from Teams' local data or page. The recon finds where. If it cannot
  be read, a link that names a tenant counts as foreign, which is the safe side.

### Recon (first step, read only)

1. With the user's next meeting e-mail, the user opens the link in the browser and, on the prompt, does not open the
   app. The page source is read for the `web+msteams` link it builds. Its shape is recorded with ids cut.
2. On the running Soroka through CDP (port 9336), it is checked whether Teams web reacts to an in-place navigation to
   a `/l/meetup-join/...` path, using a made-up meeting id, which only shows Teams' "not found". The check never joins
   anything and never sends anything.
3. Where the signed-in tenant id can be read: Teams' local data (`storePage.ts` databases) or the page. Only the
   place is recorded, never the id.

### Texts (uk / en / ru)

| Key | uk | en | ru |
|---|---|---|---|
| `err.teamsLink` | Не вдалося відкрити посилання Teams | Could not open the Teams link | Не удалось открыть ссылку Teams |
| `act.copyLink` | Скопіювати посилання | Copy the link | Скопировать ссылку |
| `err.linkInCall` | Триває дзвінок — нову зустріч не відкрито | A call is on: the new meeting was not opened | Идёт звонок — новая встреча не открыта |
| `err.linkForeign` | Посилання іншої організації | A link of another organisation | Ссылка другой организации |

These keys may exist already; reuse them if they do.

**README (en, uk):** how to make Soroka the app for Teams links. Click «Выбрать другое приложение» in the browser's
prompt, pick Soroka, and tick «Всегда разрешать». Or use Settings → Default apps → Choose default apps by protocol →
`WEB+MSTEAMS` and `MSTEAMS` → Soroka.

## Approaches

1. **Register as a capable app; the user picks once (chosen).** This is Windows' own way for a protocol another app
   also claims. The pick survives updates of the new Teams.
2. **Take the protocols over by writing `Software\Classes\web+msteams` at each start.** Rejected: Windows prefers the
   user's choice and the package's claim, and the new Teams writes itself back. It would also take a choice away from
   the user without asking.
3. **A browser extension that sends Teams links to Soroka.** Rejected: one extension per browser, and links from
   desktop mail clients never pass through it.

## Tests

- **Unit tests:** `teamsLink`.
  - Both schemes, in any case.
  - The recorded shape and an encoded one.
  - Each kind.
  - Another host (`https://evil.example/l/...`) → null.
  - A path outside `/l/` → null.
  - Credentials or a port → null.
  - `javascript:` / `file:` hidden in the text → null.
  - An empty string → null.
- **Unit tests:** finding the link in an `argv`.
  - The link among Chromium's own arguments.
  - No link.
  - `--mcp` with no link.
- **Live:**
  - the pick in Windows' list;
  - a meeting link from an e-mail, with Soroka running and with Soroka quit;
  - a message link;
  - a link while a call has its own window.

## Calls made in the design review (the author's, open to the user)

- **The page's host is Soroka's own** (`teams.cloud.microsoft`), whatever host the link names. Another origin would
  lose the sign-in and Teams' local data.
- **Short meeting links** (`/meet/<id>`) are accepted, and the recon may widen the accepted paths to the recorded shape,
  on the Teams host only.
- **The error card copies the link** instead of opening it in the browser, to avoid the loop described above.

## Left to the builder

- How the keys are written: `reg.exe`, PowerShell or a native call.
- The exact hook that waits for Teams' page to be ready on a cold start.
- Whether an in-place opening is possible. The recon step decides; the fallback is the reload.
