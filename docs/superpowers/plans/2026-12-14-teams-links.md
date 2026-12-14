# Teams Links Open in Soroka — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `web+msteams:` / `msteams:` links (an e-mail's «Присоединиться к собранию») open in Soroka's Teams window once
the user picks Soroka in Windows' app choice.

**Architecture:**
- **The rules** live in a new `src/teamsLinks.ts`: parse a link, find it in a command line, decide open, in-call or
  foreign. They are tested alone.
- **The app side** lives in a new `src/linkHandler.ts`:
  - it registers Soroka in HKCU as a capable app at each start;
  - it takes links from `second-instance` and from the start's own `argv`;
  - it opens them through `teamsWindow.ts` (`opening` + `showTeams()`) or shows Soroka's card.
- **The uninstaller** removes the keys.

**Tech Stack:** Electron 45, TypeScript, vitest, NSIS (`build/installer.nsh`), `reg.exe`.

**Spec:** `docs/superpowers/specs/2026-12-14-teams-links-design.md`

## Global Constraints

- **Commits:** only after the user's ok, one per feature, messages in English, no `Co-Authored-By`, by path. No
  version bump.
- **Soroka's Teams host is `TEAMS_URL`** (`https://teams.cloud.microsoft/`). An opened page is always on that host,
  whatever host the link names (`teams.microsoft.com`, `teams.cloud.microsoft` or none).
- **Accepted paths:**
  - `/l/<kind>/...` with `kind` ∈ `meetup-join`, `message`, `chat`, `channel`, `team`, `call`, `file`, `entity`;
  - `/meet/<id>`;
  - plus exactly what Task 1 records, as a ledger ruling.
  - Meeting kinds are `meetup-join` and `meet`.
- **Rejected:** no credentials, no port, no fragment; every other host or scheme is null.
- **The log:** the scheme and the kind only. Never the ids, the query or the tenant.
- **Registry:**
  - only `HKCU\Software\Classes\Soroka.TeamsLink`, `HKCU\Software\Soroka\Capabilities` and the value `Soroka` in
    `HKCU\Software\RegisteredApplications`;
  - never `UserChoice`, never `Software\Classes\web+msteams` / `msteams`;
  - nothing in a dev run (`!app.isPackaged`).
- **The command** is `"<exe>" "%1"`: `%1` last, so Electron's own command-line check refuses Chromium switches after
  it.
- **Texts (uk / en / ru):**
  - `err.teamsLink`: Не вдалося відкрити посилання Teams / Could not open the Teams link / Не удалось открыть ссылку
    Teams;
  - `act.copyLink`: Скопіювати посилання / Copy the link / Скопировать ссылку;
  - `err.linkInCall`: Триває дзвінок — нову зустріч не відкрито / A call is on: the new meeting was not opened / Идёт
    звонок — новая встреча не открыта;
  - `err.linkForeign`: Посилання іншої організації / A link of another organisation / Ссылка другой организации.
  - Reuse a key that exists already.
- **Recon is read only:** a made-up meeting id, never joining, never sending. The in-place check on the user's page
  only after the user's yes.
- `unset ELECTRON_RUN_AS_NODE` before any electron, npm or node run. Content over ~3 KB goes through the Write tool.

## Review Focus

1. **A link with a quote or spaces in it** (`msteams:/l/chat/0/0?x=" --gpu-launcher=calc`): it must never become an
   argument of its own nor a page of anything but Teams. Covered by `teamsLink: a quote or a switch in the text`
   (Task 2) and by `linkInArgv: a switch after the link is not a link` (Task 2).
2. **A meeting link while the call window exists:** it must not open. Covered by `linkVerdict: a meeting during a
   call` (Task 2).
3. **A chat link of another tenant when the signed-in tenant could not be read:** it must count as foreign. Covered by
   `linkVerdict: an unknown own tenant` (Task 2).
4. **A link that starts Soroka cold:** it must open once Teams' page is ready, not before, and not be lost. Covered by
   the live check in Task 5. The code path is Task 4 Step 3.
5. **Soroka updated by its installer:** the keys must stay, because only a real uninstall removes them. Covered by the
   `${ifNot} ${isUpdated}` guard (Task 3 Step 4) and the live check in Task 5.

---

### Task 1: Recon (read only, no code in the repo)

- [ ] **Step 1: The link's shape.**
  - Write a throwaway Electron script in the scratchpad. It uses a fresh profile in the scratchpad and is never signed
    in.
  - It loads `https://teams.microsoft.com/l/meetup-join/19%3ameeting_RECON00000000%40thread.v2/0?context=%7b%22Tid%22%3a%2200000000-0000-0000-0000-000000000000%22%7d`.
  - It records every `openExternal` permission request (`session.setPermissionRequestHandler`, `details.externalURL`)
    and refuses it.
  - Record in the ledger the scheme and the path shape, with ids as written above.
  - Expected: one `web+msteams:` (or `msteams:`) URL. If its path is not `/l/...` or `/meet/...`, add a `Ruling:`
    widening the accepted paths to exactly that shape.
- [ ] **Step 2: Opening in place.** Only after the user's yes, because it shows on their Teams window for a moment.
  - Through CDP (port 9336), run `history.pushState` to `/l/meetup-join/<made-up id>` on Soroka's Teams page, then a
    `popstate` event.
  - Record whether Teams routes to its meeting screen ("not found" or the join screen of nothing), or does nothing.
  - Go back with `history.back()`.
  - Expected: a `Ruling:` line, «in place» or «reload» (`loadURL`).
- [ ] **Step 3: The signed-in tenant.** Through CDP, read-only:
  - find where the page or Teams' local data (the databases `storePage.ts` reads, or `localStorage`) holds the tenant
    id;
  - record the place, never the value.
  - Expected: a `Ruling:` line naming the source for `teams.signedTenant()`.

### Task 2: The rules (`src/teamsLinks.ts`)

**Files:**
- Create: `src/teamsLinks.ts`
- Test: `test/teamsLinks.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type TeamsLink = { url: string; kind: string; meeting: boolean; tenant: string | null };
  export function teamsLink(arg: string, host: string): TeamsLink | null; // host: TEAMS_URL
  export function linkInArgv(argv: string[]): string | null;              // the whole argument that starts with a scheme
  export function linkVerdict(link: TeamsLink, inCall: boolean, myTenant: string | null): 'open' | 'inCall' | 'foreign';
  ```
- **`tenant`:** the `tenantId` query parameter, or `Tid` of the `context` JSON, or null.
- **`linkVerdict`:**
  - a meeting while `inCall` → `'inCall'`;
  - not a meeting, with `tenant` set and `tenant !== myTenant` → `'foreign'` (with `myTenant` null too);
  - otherwise `'open'`.

- [ ] **Step 1: Write the failing tests.**
  - `H = 'https://teams.cloud.microsoft/'`.
  - The made-up tenant `T = '11111111-2222-3333-4444-555555555555'` and meeting `19%3ameeting_ABC%40thread.v2`.
  - The tests:
    - `teamsLink: a meeting, either scheme, any case`: `msteams:/l/meetup-join/<m>/0?context=<{"Tid":T} encoded>` and
      `WEB+MSTEAMS://teams.microsoft.com/l/meetup-join/...` both → `{ url: H + 'l/meetup-join/<m>/0?context=…',
      kind: 'meetup-join', meeting: true, tenant: T }`.
    - `teamsLink: the shape Task 1 recorded` (the ledger's shape, with these ids).
    - `teamsLink: encoded once as a whole` (`msteams:%2Fl%2Fchat%2F0%2F0%3FtenantId%3D…`) → the chat, tenant T.
    - `teamsLink: each kind`: the eight `/l/` kinds, and `/meet/123?p=abc` with kind `meet` and meeting true.
    - `teamsLink: refused`, each → null:
      - `msteams://evil.example/l/chat/0/0`;
      - `msteams:/x/chat`;
      - `msteams:/l/admin/0`;
      - `msteams://user:pw@teams.microsoft.com/l/chat/0/0`;
      - `msteams://teams.microsoft.com:444/l/chat/0/0`;
      - `msteams:/l/chat/0/0#https://evil.example`;
      - `msteams:javascript:alert(1)`;
      - `file:///c:/x`;
      - `''`.
    - `teamsLink: a quote or a switch in the text`: `msteams:/l/chat/0/0?x=" --gpu-launcher=calc` → the url keeps it
      encoded in the query (`%22`), the host is `H`'s, and nothing else.
    - `linkInArgv`:
      - `['Soroka.exe', '--allow-file-access', 'msteams:/l/chat/0/0']` → the link;
      - `['Soroka.exe']` → null;
      - `['Soroka.exe', '--mcp']` → null.
    - `linkInArgv: a switch after the link is not a link`: `['Soroka.exe', 'msteams:/l/chat/0/0', '--gpu-launcher=x']`
      → `'msteams:/l/chat/0/0'`.
    - `linkVerdict`:
      - a meeting outside a call → `'open'`;
      - `linkVerdict: a meeting during a call` → `'inCall'`;
      - a foreign meeting → `'open'`;
      - a chat of tenant T with own T → `'open'`; with own `'other'` → `'foreign'`; with no tenant → `'open'`;
      - `linkVerdict: an unknown own tenant` (a chat of T, own null) → `'foreign'`.
- [ ] **Step 2: Run the tests and see them fail.**
  - Run: `npx vitest run test/teamsLinks.test.ts`
  - Expected: FAIL, the module is missing.
- [ ] **Step 3: Implement `src/teamsLinks.ts`** with the semantics above. Parse with `new URL(path, host)`, check
  `origin`, `username`, `password`, `port`, `hash` and `pathname` against the accepted paths, and import nothing from
  Electron.
- [ ] **Step 4: Run the tests and see them pass.**
  - Run: `npx vitest run test/teamsLinks.test.ts`
  - Expected: PASS.

### Task 3: Registration and its removal

**Files:**
- Create: `src/linkHandler.ts` (its registration part)
- Modify: `build/installer.nsh` (`customUnInstall`)
- Test: `test/teamsLinks.test.ts`

**Interfaces:**
- Produces:
  - `export function linkKeys(exe: string, icon: string): { key: string; name: string; value: string }[]`, pure, in
    `src/teamsLinks.ts`. `name: ''` is the key's default value.
  - `export async function registerLinks(): Promise<void>` in `src/linkHandler.ts`. It returns at once when
    `!app.isPackaged`, writes each entry with `reg add "HKCU\<key>" /v <name>|/ve /d <value> /f` through `execFile`,
    and logs `links: registered` or the error.

- [ ] **Step 1: Write the failing test.** `linkKeys: the capable app and nothing of the user's choice`. For
  `exe = 'C:\\A\\Soroka.exe'` and `icon = 'C:\\A\\icon.ico'` the entries are exactly:
  - `Software\Classes\Soroka.TeamsLink`: `''` = `URL:Teams link`, and `URL Protocol` = `''`;
  - `…\DefaultIcon`: `''` = icon;
  - `…\shell\open\command`: `''` = `"C:\A\Soroka.exe" "%1"`;
  - `Software\Soroka\Capabilities`: `ApplicationName` = `Soroka`, `ApplicationDescription` = `Teams in the tray`;
  - `…\URLAssociations`: `web+msteams` and `msteams` = `Soroka.TeamsLink`;
  - `Software\RegisteredApplications`: `Soroka` = `Software\Soroka\Capabilities`.
  - No key contains `UserChoice`, and none is `Software\Classes\web+msteams` or `Software\Classes\msteams`.
- [ ] **Step 2: Run the test and see it fail.**
  - Run: `npx vitest run test/teamsLinks.test.ts`
  - Expected: FAIL, `linkKeys` is missing.
- [ ] **Step 3: Implement `linkKeys` and `registerLinks`.** `exe = process.execPath`; `icon` is the installed
  `icon-<version>.ico` that `installer.nsh` already names, or `process.execPath` if that is missing.
- [ ] **Step 4: Uninstall.** In `customUnInstall`, inside the existing `${ifNot} ${isUpdated}`:
  - `DeleteRegKey HKCU "Software\Classes\Soroka.TeamsLink"`;
  - `DeleteRegKey HKCU "Software\Soroka\Capabilities"`;
  - `DeleteRegValue HKCU "Software\RegisteredApplications" "Soroka"`.
- [ ] **Step 5: Run the test.**
  - Run: `npx vitest run test/teamsLinks.test.ts && npx tsc --noEmit -p .`
  - Expected: PASS, tsc 0.

### Task 4: Receiving and opening a link

**Files:**
- Modify:
  - `src/linkHandler.ts` (receiving);
  - `src/teamsWindow.ts` (`openLink`);
  - `src/main.ts` (`second-instance`, start);
  - `src/pageLoad.ts` (ready);
  - `src/teams.ts` (`signedTenant`);
  - `src/i18n.ts`;
  - `README.md`, `README.uk.md`.

**Interfaces:**
- Consumes: Task 2 `teamsLink`, `linkInArgv`, `linkVerdict`; Task 1's rulings (in place or reload; the tenant's
  source).
- Produces:
  - `teams.signedTenant(): Promise<string | null>`, read once per start and cached.
  - `teamsWindow.openLink(url: string): void`. It sets `opening` to the in-place navigation or to
    `teamsPage.loadURL(url)`, per Task 1's ruling, then calls `showTeams()`.
  - `linkHandler.takeLink(arg: string): Promise<void>`.
  - `linkHandler.linkReady(): void`, called by `pageLoad.ts` the first time `status` becomes `'ready'`.

- [ ] **Step 1: `takeLink(arg)`.**
  - `teamsLink(arg, TEAMS_URL)`. If it is null, log `links: refused` and show the error card «err.teamsLink».
  - **Before Teams' page is ready** (`status !== 'ready'` and no call), keep it as the one pending link. A newer one
    replaces it.
  - **Otherwise, by `linkVerdict(link, !!callWin, await teams.signedTenant())`:**
    - `'open'`: `openLink(link.url)`, log `links: <scheme> <kind> opened`;
    - `'inCall'`: bring the call window forward (restore, focus), and show the card «err.linkInCall» with «act.copyLink»
      (`clipboard.writeText(arg)`);
    - `'foreign'`: show the card «err.linkForeign» with «act.copyLink».
  - Each card has the `error` tone and `long: true`. The card's title is the text; there is no message body, and the
    link's text is never in a card.
- [ ] **Step 2: `second-instance`.** In `main.ts`, `app.on('second-instance', (_e, argv) => { const l = linkInArgv(argv);
  l ? void takeLink(l) : showTeams(); })`.
- [ ] **Step 3: The cold start.**
  - At start, `const l = linkInArgv(process.argv)`; if found, `takeLink(l)` keeps it pending.
  - `linkReady()` opens the pending link. It is called from `pageLoad.ts` where `status = 'ready'` is set, the first
    time only.
  - `registerLinks()` is called once after `app.whenReady`.
- [ ] **Step 4: Texts and README.**
  - The four keys in `i18n.ts`.
  - In both READMEs, a bullet on how to make Soroka the app for Teams links:
    - «Выбрать другое приложение» in the browser's prompt → Soroka, and tick «Всегда разрешать»;
    - or Settings → Default apps → by protocol → `WEB+MSTEAMS` / `MSTEAMS` → Soroka.
- [ ] **Step 5: Run everything.**
  - Run: `npx tsc --noEmit -p . && npm run check && npx vitest run && npm run build && node test/ui/all.cjs`
  - Expected: all pass, and «every page passed».
- [ ] **Step 6: Commit after the user's ok.** Files: `src/teamsLinks.ts`, `test/teamsLinks.test.ts`,
  `src/linkHandler.ts`, `build/installer.nsh`, `src/teamsWindow.ts`, `src/main.ts`, `src/pageLoad.ts`, `src/teams.ts`,
  `src/i18n.ts`, `README.md`, `README.uk.md`. Message: `Open Teams links in Soroka once the user picks it in Windows`.

### Task 5: Install and live check

The install runs with the existing helper, once the user has quit Soroka from the tray and is out of calls.

- [ ] **The pick:** in the browser's prompt, «Выбрать другое приложение» lists Soroka. Pick it and tick «Всегда
  разрешать».
- [ ] **Soroka running:** a meeting link from an e-mail opens Teams' join screen in Soroka's window. Do not join a real
  meeting unless the user wants to. A message link opens the message.
- [ ] **Soroka quit:** the same meeting link starts Soroka and opens once Teams is ready.
- [ ] **During a call:** a meeting link brings the call window forward and shows «Идёт звонок — новая встреча не
  открыта».
- [ ] **The log:** `links:` lines carry the scheme and the kind only.
- [ ] **After an update** (the next install): the keys are still there (`reg query
  HKCU\Software\Classes\Soroka.TeamsLink`).
- [ ] **Clean up:** move the scratchpad scripts and profile to the Recycle Bin, and report a «В корзине:» block.
