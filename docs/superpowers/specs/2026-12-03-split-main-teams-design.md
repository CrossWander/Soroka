# Splitting `src/main.ts` and `src/teams.ts`

Asked for by the user after the pages' move to Vue (2026-12-03). The research below was done read-only on `master` at
674b728 (main.ts 1533 lines, teams.ts 1250); stage 4 (36685d6..6118771) has landed since, so line numbers are a guide
only: find code by its names. The user answered §5's questions on 2026-12-03 («можешь все делать»): see §5, Decided.

**Why:** the two files hold most of the app (2780 of 5900 lines). A change to one feature means reading, and risking,
the others; state has no clear owner; reviews read 1500 lines. **Goal:** the same app, its code in files by what they
do, each with one owner of its state. **Non-goals:** no behaviour change, no new features, no tests that need a shape
change (R1). **Anti-goals:** a move that changes what runs in Teams' page (§0.3), a load-time read through a cycle
(§0.2), a commit that does not compile.

---

## 0. Facts about the code that shape every step

1. **CommonJS output.** `import { x } from './main'` compiles to `main_1.x`, read at the moment of use, so an
   exported `let` that its own module reassigns is seen live by importers. An importer can never *assign* it, though:
   state must stay in the module that writes it, or get a small function seam.
2. **The load-time rule is wider than "never call main at load".** A load-time *read* of an import inside a cycle is
   just as broken, only silent (it reads `undefined` instead of throwing). Today's cases:
   - `main.ts:34` `CONTEXT = { models: usable, … }` reads `aiuse.usable` at load. Safe while it stays in main.
   - `main.ts:1480` `PLAIN = { …, icon: APP_ICON }` reads `APP_ICON` at load. Moved into a module that main
     imports, it reads `main_1.APP_ICON` before main defined it: popup windows would silently lose their icon.
   - teams.ts constants built from `OUT`/`MSG` at load (`TOAST` 515, `CALL_UI` 614, `CALL_SEL` 670, `BOX` 1085).
     Safe after a split only if `teams.ts` (core) never imports the new teams files (no cycle there).
3. **In-page functions are serialized** (`run(fn)` → `` `(${fn})(…)` ``, also `waitFor`, `runOn`). tsc rewrites an
   *imported* name to `x_1.name` wherever it appears, even inside such a function. Today teams.ts imports nothing
   but `storePage`, so this never bites. A new file holding in-page code must not import a name that its in-page
   code uses as a page global: `crypto` (openAt, teams.ts:936), `CSS`, `Range`, `Highlight`, `getSelection`
   (watchJira), `fetch`, `FileReader` (imageData). Breakage shows only at run time, inside Teams.
4. **Only electron-free files can be unit-tested** (vitest runs in Node: `test/seen.test.ts` → `storeMap.ts`,
   `settings.test.ts` → `shared/settings.ts`). main.ts, base.ts and every module importing them cannot be.
   So most of the split brings readability, clear state owners and a smaller blast radius, not tests.
   §4 names the one place where tests are on offer.
5. **Work in flight (at the time of the research).** Stage 4 (the toast on Vue, the handlers' types) has landed
   since (6118771), so both waves can start. The teams.ts steps touch main.ts only at ~12 call sites (imports).
6. **Comments point at locations** ("main.ts scan", "src/main.ts showReactions", "(teams.watchUi)"). There are
   35 such pointers in src/, web/ and test/. Each step fixes the pointers of what it moves (grep the moved names).

---

## 1. The map today

### 1.1 `src/main.ts` (1533 lines)

| Lines | Section | What it does |
|---|---|---|
| 1-30 | imports | 22 modules; `import './update'`, `'./guide'` for their side effects |
| 32-92 | settings | `CONTEXT`, `quickReplies`, `updateSettings` (fans a change out to tray, theme, AI, Jira, panels, language), `applyTheme`, `applyTeamsLanguage`, `applyAutostart` |
| 94-117 | window state, icons | the `let`s below, `preload`, `image()`, `APP_ICON`, `APP_ICON_URL` |
| 119-145 | tray | `refreshTray` (icon, tooltip, menu); it also calls `pushStrip` |
| 147-197 | title bar | `STRIP`, `bar`/`raised`/`controls`, `top`, `frame`, `sendFrame`, `below`, `overlay`, `caption`, `raise`, `onBar`; IPC `strip:covered`, `frame:get`, `strip:controls` |
| 198-230 | strip and page buttons | `activity`, `panelSeenAt`, `badgeNow`, `stripState`, `pushStrip`, `running`/`once`, `pageUi`, `pushPage`, `working` |
| 231-247 | actions, hotkeys | `ACTIONS`, `HOTKEYS`, `hotkey`; IPC `strip:get`, `strip:act` |
| 249-257 | IPC | `draft:keep` |
| 259-264 | | `TEAMS_PAGE` re-export, `darkSignIn` |
| 265-351 | `createTeamsWindow` | the session (UA, permissions 272-276, telemetry block 280-284, downloads 285-315, sign-in cookies 316-326), then the window and its events 327-350 |
| 352-361 | layout | `teamsView`, `PANEL`, `arriving`, `layout` |
| 362-380 | slide | `sliding`, `slide` |
| 381-386 | | `officeMenuKey`, `applyOfficeMenu` |
| 387-439 | the Teams page | `newTeamsPage` (its events), `takeBack` (the call window's page comes back) |
| 440-454 | `watch` | wires the page's reports: chats → `tick`, rings, Teams toasts, call, sign-in, Jira, Soroka's buttons |
| 456-493 | `pickPicture` | 37 lines of SVG for "nothing open"; `onWatch` |
| 494-547 | showing the page | `leftChat`/`opening`/`touchedAt`/`cameAt`, `showTeams`, `comeBack`, `calling`, `loadedAt`/`loadedMB`, `openInTeams`, `messageIn`, `windowInUse`, `tellHidden` |
| 548-588 | memory | `pageMB`, `kernel32` (koffi), `trimRam`, `memoryBack` |
| 589-625 | lending the page | `inChat`, `readHistory`, `chatsAway`, `chatsBack` |
| 627-667 | actions on the open chat | `currentChat`, `suggestHere`, `suggestThenShow`, `improveHere`, `summaryHere` |
| 669-729 | `connect` | load, reload up to 3×, offline, sign-in wait, back to the chat, "on watch" at launch |
| 731-755 | self-check | `teamsCheck`, `checkTeams`, `checkLine`, `report` |
| 757-845 | the panel | `panelBg`, `motion`, `loaded`, `openPanel`, `closePanel`, `toPanel`, `showDrafts`, `draftsChanged`; IPC `panel:tab`, `panel:close` |
| 846-879 | the settings layer | `settingsPage`, `showSettings`, `closeSettings`; IPC `settings:close` |
| 881-928 | drafts | `marksOf`, `suggest`, `cleanHandoff` (**runs at load**, 917-918), `withLabel`, `addDraft` |
| 930-1008 | cards | `held` (AI triage), `variantsReady`, `announce`, `showReactions`, `react`, `snooze` |
| 1009-1094 | reminders, questions, done cards | `remind`, `nudge`, `MINE`/`mine`, `trackQuestions`, `closeAnswered`, `behindOpen` |
| 1096-1205 | the watcher | `scan`, `tick` |
| 1206-1250 | Activity | `ANNOUNCED`, `checkActivity`, `openActivity`, `startTimer` |
| 1252-1280 | sending | `flat`, `sending`, `sendDraft` |
| 1282-1464 | IPC | 37 handlers: settings, status, AI, agents, cards, reactions, summary; `wholeMsgs`, `cardChat`, `toAgent` (1373-1431) sit among them |
| 1466-1533 | start | app events, `flushSession`, `before-quit`, `MICROSOFT`, `PLAIN`, `openWindow`, `login`, `web-contents-created`, `browser-window-created`, `whenReady` |

**Module state: who writes it, who reads it.** W = writes. "Owner after" points at §2.

| State (line) | Written by | Read by | Owner after |
|---|---|---|---|
| `teamsWin` 95 | createTeamsWindow 327 | everywhere; aiuse, calls, summary | main (window.ts in wave 3) |
| `teamsPage` 96, `teamsView` 352 | newTeamsPage 389/392, takeBack 429 | ~15 places; signin, calls | main |
| `status` 106 | takeBack 435, chatsAway 620, connect 677/698/725 | tray, strip, pushPage, tick, updateSettings…; api, jira, summary | main |
| `quitting` 107 | before-quit 1472 | window close 337; toast | main |
| `panelPages`/`panelTab`/`panelView`/`panelGoing`/`arriving`/`panelSeenAt`/`sliding` | openPanel, closePanel, slide | layout, overlay, badgeNow, stripState, pageUi, updateSettings 53/59; summary (`panelTab`) | main (window.ts in wave 3) |
| `settingsView`/`settingsCover`/`settingsPage` | showSettings, closeSettings | layout, overlay, stripState, pageUi, updateSettings 58; jira | main (window.ts in wave 3) |
| `bar`/`raised`/`controls`/`coverTimer`/`lastOverlay` | onBar, raise, strip:controls, caption | top, frame, overlay, stripState, pageUi | main (window.ts in wave 3) |
| `activity` 198, `running` 208, `lastUi` 220 | working, once, pushPage, **watch 453** | stripState, pageUi | main (window.ts in wave 3) |
| `tray`/`lastTray` | whenReady 1515, refreshTray | refreshTray | main |
| `officeMenuKey` 382 | applyOfficeMenu, dom-ready 414, takeBack 434 | applyOfficeMenu | main |
| `leftChat`/`opening` 495 | takeBack, comeBack, chatsAway, connect, openInTeams 535, **openActivity 1245** | comeBack, connect | main |
| `touchedAt`/`cameAt` 498 | page input 395-396; showTeams 501, **window restore 348** | takeBack, comeBack, connect | main |
| `loadedAt`/`loadedMB` 530 | connect 726, **tick 1177** | connect 717, tick 1177-1179 | main (seam in step M5) |
| `connecting`/`reloadNow` 674 | connect, **ACTIONS.refresh 237** | takeBack 424 | main |
| `chatsComing` 623 | chatsBack | takeBack 424 | main |
| `win32`/`trimmedAt` | kernel32, trimRam | tick 1202 | memory.ts |
| `teamsCheck` 732 | checkTeams | checkLine, status:get 1286 | main |
| `suggesting` 885, `reactWin` 985, `sending` 1255 | suggest, showReactions, sendDraft | same | drafts.ts |
| `chatTitles`/`openLook`/`mentioned`/`relook` | scan | scan, checkActivity 1228 | watcher.ts |
| `timer`/`ticking`/`again` | tick, startTimer | | watcher.ts |
| `activityAt` 1212, `channelCards` | checkActivity, **watch 448** | checkActivity | watcher.ts (seam in step M5) |

The **bold** writers sit in a different part than the state's owner. Each of them needs a seam when the two land
in different files.

### 1.2 `src/teams.ts` (1250 lines)

| Lines | Section |
|---|---|
| 1-27 | types `Chat`, `Message`, `ChatRef`; `fail`, `sleep`, `plain`, `TEAMS_PAGE`, `within` |
| 29-82 | the driver: `wc`, `cdp`, `attach`, `darkenSignIn`, `emulateFocus`, `pageHidden` (HIDE, `telling`), `run`, `storeRun`, `waitFor`, `exists`, `ready` |
| 83-114 | `selfCheck`, `showChats` |
| 116-159 | input: `ownPresses`/`ownPress`, `click`, `KEYS`, `press`, `insertText`, `typeChar` |
| 161-187 | Teams' emoji: `TEAMS_EMOJI`, `typeLine` |
| 189-244 | `chatList`, `bind`/`bindings`, `watchChats`, `MSG`, `OUT` |
| 246-446 | **Soroka's own UI in the page**: types `UiAct`/`Chips`/`BarUi`/`PageUi`/`Bar`, `UI_CSS` (53 lines), `watchUi` (115 lines in-page), `showUi`, `stopUi` |
| 448-504 | **guide bubbles**: `Bubble`, `watchGuide`, `guideBubble` |
| 506-564 | **calls**: `Ring`, `watchRings`, `ringClick` (clears the history veil) |
| 565-597 | Teams' own toasts: `watchToasts` (logged; a mention triggers Activity) |
| 599-633 | **calls**: `joinMeeting`, `HANGUP`/`LEAVE`/`CALL_UI`, `inCall`, `watchCall` |
| 635-661 | `watchSignIn` |
| 663-715 | **the compact call view**: `CallView`, `runOn`, `callView`, `callPress` (on another page's webContents) |
| 716-813 | **Jira in the page**: `watchJira`, `jiraText`, `JIRA_KEY` |
| 814-835 | `trimMemory`, `findChat`, `selfChat`, `myStatus` |
| 836-879 | Teams' settings: `themeFollowed`, `settingsSection`, `followSystemTheme`, `setLanguage` |
| 881-909 | Activity: `activityBadge`, `activity`, `openActivity` |
| 910-975 | navigation: `currentChatId`, `isOpen`, `openChat`, `openAt`, `leftOff`, `backTo` |
| 976-1004 | **"nothing open" cover**: `pickHint` |
| 1006-1083 | reading: `lastMessages`, `imageData`, `history` (+ `veiling`, `VEIL`) |
| 1085-1107 | **the compose box**: `BOX`, `focusBox`, `ensureBoxFocus`, `clearBox`, `boxText`, `boxQuote`, `boxHasFiles` |
| 1109-1151 | **reactions**: `theirLast`, `hoverBar`, `react` |
| 1153-1192 | **sending**: `send` |
| 1194-1248 | **GIFs**: `searchGifs`, `gifSearch`, `sendGif` |

Module state: `wc` (attach), `telling`, `bindings`, `ownPresses` (click), and `veiling`. `history` writes
`veiling` and `ringClick` clears it. That is the only state shared across sections that would land in different files.

### 1.3 Who imports what

**From `./main`** (from grep; all of it is used at call time, nothing at load):

| Module | Names |
|---|---|
| aiuse | teamsWin, refreshTray, toPanel, showSettings, updateSettings, inChat, readHistory |
| api | status, inChat, readHistory, withLabel, addDraft, showDrafts, chatsBack |
| calls | showTeams, teamsView, teamsWin, closeSettings, newTeamsPage, chatsAway, chatsBack, takeBack, APP_ICON, preload, TEAMS_PAGE |
| guide | showSettings, closeSettings |
| jira | APP_ICON, status, settingsView, settingsPage, toPanel |
| signin | refreshTray, PLAIN, teamsPage |
| summary | showTeams, teamsWin, status, inChat, readHistory, working, marksOf, openPanel, panelTab, windowInUse |
| toast | quitting, refreshTray, showDrafts, APP_ICON, APP_ICON_URL, preload, marksOf |

main imports all of them, so every one of these is a cycle through the entry point.

**From `./teams`:** main (≈50 names); calls (`Ring`, `ringClick`, `joinMeeting`, `CALL_UI`, `LEAVE`,
`callView`, `callPress`, `stopUi`, `leftOff`); guide (`Bubble`, `GuideAct`, `guideBubble`, `watchGuide`,
`pickHint`, `leftOff`, `openChat`, `selfChat`, `showChats`); api (`send`, `sendGif`, `gifSearch`, `findChat`,
`Chat`); jira (`watchJira`, `jiraText`, `JIRA_KEY`); store (`chatList`, `storeRun`, types); aiuse (`chatList`,
`Message`). The type-only importers are filters, digest, handoff, storeMap, summary, and the tests.

---

## 2. The proposed split

### 2.1 `teams.ts`: by what the code does to the page

The core keeps the driver and everything that *reads* Teams. The new files only *import from* the core, and the core
imports none of them, so there is no cycle at all. The constants built from `OUT`/`MSG` at load are then safe.

| File | What moves in (teams.ts lines) | Exports | Needs from core |
|---|---|---|---|
| **`teams.ts`** (core, ≈530) | stays: 1-159 minus `insertText`/`typeChar`, 189-244, 565-597, 635-661, 814-975, 1006-1083 | as today, **plus** the driver's primitives: `run`, `cdp`, `bind`, `click`, `press`, `CTRL`, `SHIFT`, `waitFor`, `exists`, `within`, `isOpen`, `sleep`, `MSG`, `OUT`, `BOX` (moved up from 1085), `dropVeil()` | — |
| **`teamsSend.ts`** (≈200) | `insertText`, `typeChar` 155-159; emoji, `typeLine` 161-187; the compose-box helpers 1086-1107; reactions 1109-1151; `send` 1153-1192; GIFs 1194-1248 | `send`, `react`, `boxText`, `gifSearch`, `sendGif` | run, cdp, click, press, CTRL, SHIFT, waitFor, exists, openChat, isOpen, lastMessages, selfChat, plain, fail, sleep, BOX |
| **`teamsUi.ts`** (≈295) | 246-446 (UI_CSS, watchUi, showUi, stopUi, types); guide bubbles 448-504; `pickHint` 976-1004 | `UiAct`, `Chips`, `BarUi`, `PageUi`, `Bar`, `UI_CSS`, `watchUi`, `showUi`, `stopUi`, `Bubble`, `GuideAct`, `watchGuide`, `guideBubble`, `pickHint` | run, bind, BOX |
| **`teamsCalls.ts`** (≈155) | 506-564 (`watchRings`, `ringClick`); 599-633 (`joinMeeting`, `HANGUP`/`LEAVE`/`CALL_UI`, `inCall`, `watchCall`); 663-715 (`callView`, `callPress`) | `Ring`, `watchRings`, `ringClick`, `joinMeeting`, `LEAVE`, `CALL_UI`, `inCall`, `watchCall`, `CallView`, `callView`, `callPress` | run, bind, click, exists, within, chatList, openChat, OUT, MSG, dropVeil |
| **`teamsJira.ts`** (≈105) | 716-813 | `JIRA_KEY`, `watchJira`, `jiraText` | run, bind |

Every new file starts with the repo's usual one-line comment of its responsibility.

**The seam.** `dropVeil()` goes in the core: `if (veiling) { await veiling.page.removeInsertedCSS(veiling.key).catch(() => {}); veiling = null; }`.
`ringClick` becomes `await dropVeil(); await click(…)`. These are the same two statements as before, so behaviour
does not change.

**Where the importers change:**
- main: `watchUi`/`showUi`/`UI_CSS`/`pickHint`/`Bar`/`PageUi`/`UiAct` → teamsUi (lines 152-153, 180, 208-209, 214,
  225, 414, 453, 519, 523, 599, 721); `watchRings`/`watchCall`/`inCall` → teamsCalls (443, 450, 528);
  `send`/`react`/`boxText` → teamsSend (1268, 990, 657).
- calls → teamsCalls and teamsUi (`stopUi`). guide → teamsUi. api → teamsSend. jira → teamsJira.

**What each split buys, and what it costs:**
- *teamsSend*: the code that writes into the user's chats sits in one ~200-line file. That code carries the rules
  "nothing sent without a click" and "the user's unsent text is never sent along or wiped". A change to reading or
  to the UI can no longer touch it, and a review of a sending change reads one file.
  Cost: the core exports its primitives.
- *teamsUi*: Soroka's own look inside Teams (CSS plus DOM building, ~290 lines) is a different kind of code from
  automation. It changes with Soroka's design, not with Teams' markup. Cost: none beyond the imports.
- *teamsCalls*: calls change the most with Teams' updates (0.33.2 rewrote the ring selectors). Their selectors and
  the compact view sit together, and calls.ts reads one file. Cost: the `dropVeil` seam.
- *teamsJira*: one feature with one importer (jira.ts) and its own in-page state. Cost: a small file.
- Shared cost: the core's public surface grows by ~16 names. Anything can then `run()` arbitrary JS in Teams.
  Today that is equally true *inside* teams.ts. Suggested convention, written as one comment in teams.ts: only
  `teams*.ts` use the primitives.

### 2.2 `main.ts`, wave 1: the domain leaves the shell

What stays in main.ts is the shell: the window, the Teams page's life, the tray, the settings fan-out, the
miscellaneous IPC and the start. What leaves is everything that only *uses* the shell.

| File | Moves in (main.ts lines) | Exports | Imports from main (all at call time) | State it owns |
|---|---|---|---|---|
| **base.ts** (+9) | `preload` 108; `image()`, `APP_ICON`, `APP_ICON_URL` 110-117 | same names | — | — |
| **handoff.ts** (+1) | `marksOf` 881 (it is `markNames(findMarks(…))`, both already in handoff.ts; pure) | `marksOf` | — | — |
| **icon.ts** (+30) | `pickPicture` 456-492, with the magpie's four paths taken from icon.ts's own `TAIL`/`BODY`/`WING`/`BEAK` (94-97) | `pickPicture` | — | `pickSvg` |
| **session.ts** (≈110) | the session body of createTeamsWindow 266-326 as `teamsSession()`; `flushSession` 1470; `MICROSOFT`, `PLAIN`, `openWindow`, `login`, `web-contents-created`, `browser-window-created` 1473-1509 | `teamsSession`, `flushSession`, `PLAIN` | `teamsPage` (only for a log line in the download handler) | — (`lastDir` stays local) |
| **memory.ts** (≈50) | 548-588 | `pageMB`, `trimRam`, `memoryBack`, `trimmedAt` | `teamsPage` | `win32`, `trimmedAt` |
| **agentuse.ts** (≈95) | `cleanHandoff` plus its load-time run 915-918; `agents:list`, `dir:pick` 1290-1294; `AgentSource`, `pickAgent`, `PICTURE`, `toAgent` 1373-1431; `draft:agent`, `summary:agent` 1433-1444 | `pickAgent`, `toAgent` | `inChat`, `working`, `teamsWin` | — |
| **drafts.ts** (≈250) | `quickReplies` 36; `draft:keep` 249-257; `suggestThenShow`, `suggestHere`, `improveHere` 635-662; `draftsChanged` 840-844; `suggest` 883-913; `withLabel`, `addDraft` 921-928; `showReactions`, `react`, `snooze` 973-1008; `flat`, `sendDraft` 1252-1280; `drafts:get` 1300; `askedOnCard` … `draft:continue` 1302-1372; `draft:open/snooze/reject` 1445-1447; `draft:handoff` 1455-1460 | `quickReplies`, `addDraft`, `draftsChanged`, `suggest`, `suggestThenShow`, `suggestHere`, `improveHere`, `withLabel` | `working`, `showDrafts`, `toPanel`, `refreshTray`, `inChat`, `readHistory`, `openInTeams`, `currentChat`, `windowInUse` | `suggesting`, `reactWin`, `sending` |
| **watcher.ts** (≈290) | `held`, `variantsReady`, `announce` 930-971; `remind`, `nudge`, `MINE`, `mine`, `trackQuestions` 1009-1063; `closeAnswered` … `tick` 1064-1205; `ANNOUNCED`, `checkActivity` 1206-1244; `startTimer` 1247-1250 | `tick`, `startTimer`, `activityNow` (new seam) | `status`, `teamsWin`, `windowInUse`, `tellHidden`, `inChat`, `reloadIfNeeded` (new seam), `openInTeams`, `openActivity`, `showDrafts` | `chatTitles`, `openLook`, `mentioned`, `relook`, `timer`, `ticking`, `again`, `activityAt`, `channelCards` |

**What stays in main.ts (≈760 lines):** updateSettings and the apply* functions, the tray, the title bar, the
strip/page buttons, ACTIONS/hotkeys, the window half of createTeamsWindow, layout/slide, newTeamsPage, takeBack,
watch, showTeams, comeBack, openInTeams/openActivity/messageIn, tellHidden, inChat/readHistory, chatsAway/chatsBack,
currentChat, `summaryHere` (3 lines), connect and the new `reloadIfNeeded`, the self-check, the panel, the settings
layer, the IPC that serves the shell (`settings:*`, `i18n:get`, `status:get`, `ai:*`, `teams:*`, `report:copy`,
`notify:test`, `style:learn`, `drafts:badge`, `models:*`, `summary:*`, `chats:list`), and the start.

**The two seams in wave 1.** Each one moves a write back to the state's owner. Neither changes behaviour.
- `reloadIfNeeded(): Promise<boolean>` in main holds tick's two page decisions: 1173 (session lost → reconnect)
  and 1174-1182 (3 h old, or grown 300 MB on a low-memory computer → reload). Every line of them stays the same;
  `return` becomes `return true`. tick then says `if (await reloadIfNeeded()) return;`, *inside the same try*, so
  its `finally { ticking = false; … }` still runs. `loadedAt`/`loadedMB` keep a single owner, and the watcher no
  longer knows the page's reload policy.
- `activityNow()` in watcher.ts is `activityAt = 0; void checkActivity().catch(e => log('activity:', errorText(e)));`.
  watch() line 448 becomes `setTimeout(() => { if (status === 'ready') activityNow(); }, 5000)`.
- `openActivity` (1245) stays in main next to `openInTeams`: both write `opening`.

**What each buys, and what it costs:**
- *base/handoff/icon (M0)*: toast, calls, jira and summary stop importing main for constants. The two load-time
  reads in §0.2 can then never become live. The magpie's geometry stops being copied: the empty-state SVG and the
  icon share `TAIL`/`BODY`/`WING`/`BEAK`. icon.ts:27 already says the icon is drawn *from that picture's
  coordinates*, so this is DRY with a reason, not a line move. Cost: base.ts gains 9 lines that are not about data.
- *session.ts*: everything that decides what web pages may do sits in one ~110-line file: permissions, telemetry
  block, downloads, kept sign-in cookies, window.open, navigation guard, the title of web windows. That is the
  security surface, easy to review whole. It has no shared state, so it is the safest move. Cost: `app.on(…)`
  listeners register while main's imports load, a moment earlier than today. Nothing else listens to those events
  (grep), so nothing changes.
- *memory.ts*: the Windows-only FFI (koffi) and the trim policy get one owner, and main loses a `require`.
  Cost: a small file.
- *agentuse.ts*: named after aiuse.ts. aiuse.ts is the app's use of ai.ts; agentuse.ts is its use of
  agents.ts + handoff.ts. Today toAgent sits in the middle of the IPC block. Cost: `cleanHandoff()` runs when
  agentuse loads, before main's body runs. It only deletes old hand-off folders and needs only base.
- *drafts.ts*: one owner for what a card can do: suggest, improve, send, react, snooze, reject, brief, ask, the
  whole text, the hand-off. It also takes the `draft:*` and `react:*` IPC that serves those actions. Cost: ~20
  handlers move (it conflicts with the in-flight handler typing), and the cycle drafts → main → drafts stays
  (call time only).
- *watcher.ts*: the app's core loop sits in one file: see new messages, make or merge cards, announce them, remind,
  close the answered, read Activity. Its nine `let`s get one owner. Cost: the two seams, and the widest import
  list of the new files.

### 2.3 Wave 3 (optional): the window shell

Only worth doing if ~760 lines still feels too big.

**`window.ts` (≈330):** the window's layers and what is where.
- State: teamsWin, panelPages, panelTab, panelView, panelGoing, arriving, panelSeenAt, sliding, settingsView,
  settingsCover, settingsPage, bar, raised, controls, coverTimer, lastOverlay, activity, running, lastUi.
- Code: lines 147-247, 352-380, 543 (`windowInUse`), 757-879, and the window half of createTeamsWindow as
  `createWindow()` (327-337, `resize`).
- Seams it needs, each a one-liner:
  - `reloadTeams()` in main: ACTIONS.refresh writes `reloadNow`.
  - `uiWatched()` in window: watch() resets `lastUi`.
  - `reloadPanels()` in window: updateSettings reloads the panel pages.
  - `wirePage(win)` in main: registers the page's `hide`/`minimize`/`restore`/`focus`/`session-end` listeners
    *after* createWindow. Listener order stays as today: focus → pushStrip first, then the page's; nativeTheme →
    caption first, then darkSignIn.
- Buys: panel animations, the title bar and the settings layer change without touching connect/inChat. Their 19
  `let`s get one owner.
- Costs: the densest two-way coupling of the whole plan (window ↔ page). It needs ~30 cross-imports, and summary,
  jira, aiuse, guide, toast, calls and api retarget their imports. This is the step most likely to break event order.

**`page.ts` (optional after that):** main.ts would keep only the tray, updateSettings, the misc IPC and the start,
~150 lines that **nobody imports**. The class of bug "main_1.x is not a function" leaves the entry point.
Cycles among page/window/drafts would still exist, and the same rule still applies to them.

### 2.4 The import graph after waves 1-2

```
main ──► session, memory, agentuse, drafts, watcher, teams, teamsUi, teamsCalls, … (as today)
watcher ──► drafts, agentuse, handoff(marksOf), toast, summary, aiuse, filters, store, storeMap, teams, base
          └► main (call time: status, teamsWin, windowInUse, tellHidden, inChat, reloadIfNeeded, openInTeams, openActivity, showDrafts)
drafts  ──► teamsSend, toast, summary, aiuse, jira, filters, teams, base └► main (call time)
agentuse ─► agents, handoff, summary, store, filters, teams, toast, base └► main (call time: inChat, working, teamsWin)
session ──► base(APP_ICON, data, settings, ownPage), teams(TEAMS_PAGE), calls(pickShare) └► main (call time: teamsPage)
memory  ──► base(lowMemory), calls(ring, callWin, callPage) └► main (call time: teamsPage)
toast, summary ─► handoff(marksOf)   calls, toast, jira ─► base(APP_ICON, preload)   signin ─► session(PLAIN)   api ─► drafts
teamsSend, teamsUi, teamsCalls, teamsJira ──► teams (core)      teams ──► storePage only (no cycle)
```

The only edge between new files is watcher → drafts; drafts never imports watcher. All the remaining cycles pass
through main and are used at call time only. **The check for every step:** no top-level statement in a moved block
reads or calls a `main` (or other in-cycle) import. Today that holds for everything listed above. `CONTEXT` and
`APP_ICON` are the exceptions, and both are handled.

---

## 3. Steps: one commit each, each compiles, no behaviour change

Every step:
- `npx tsc -p . --noEmit` and `npm test` pass.
- The pointers in comments to the moved names are fixed (grep `main.ts <name>`, `src/main.ts <name>`, `(teams.<name>)`).
- Build and live-test in a **worktree**, never in the repo whose `dist/` the user's app loads.
- The live test runs on the user's own Teams, using the self-chat for anything that sends (CONTRIBUTING).
- A cheap check for pure moves: emit to a temp dir before and after (`npx tsc -p . --outDir <tmp>`). A moved
  function's emitted body must be equal up to its imports' prefixes (`main_1.` → `drafts_1.`).
- For teams steps, also grep the new `.js` for `_1\.`. Every hit must be outside the bodies passed to
  `run`/`waitFor`/`runOn` (§0.3).

**teams.ts first (it does not fight the in-flight main.ts work):**

| # | Commit | Risk | Live check |
|---|---|---|---|
| T1 | `teamsSend.ts`: export the primitives it needs from the core, move BOX up next to OUT | low. The serialization trap (§0.3): teamsSend imports `plain`/`fail`/`sleep`, which its in-page code does not use | send to the self-chat: text, multi-line, 🤖 through `:robot`, a quote reply, a GIF; a quick 👍 and one from the picker; "Improve" replacing typed text; a send refused over the user's unsent text |
| T2 | `teamsUi.ts` (+ guide bubbles, pickHint) | low. The 115-line in-page `watchUi` must keep all its free names unimported | ▤ ⚙ in Teams' header and the window drag; the chips above the compose box; the guide's bubbles; "on watch" at launch |
| T3 | `teamsCalls.ts` + `dropVeil` | low-medium. `veiling` is the one piece of shared state (history ↔ ringClick) | a real incoming call and a meeting: ring card, accept/decline, the call window, the compact view's mic/video/hand; a call arriving while a summary is reading |
| T4 | `teamsJira.ts` | low. Its in-page code uses `CSS`, `Range`, `Highlight` (§0.3) | a chat with a Jira link and a bare key |

**main.ts after the in-flight handler work lands:**

| # | Commit | Risk | Live check |
|---|---|---|---|
| M0a | `preload`, `image`, `APP_ICON`, `APP_ICON_URL` → base.ts; calls imports `TEAMS_PAGE` from teams | very low. APP_ICON is now made at base's load instead of main's; both are before `ready`, as today | tray icon, card icons |
| M0b | `marksOf` → handoff.ts | none | — |
| M0c | `pickPicture` → icon.ts on `TAIL`/`BODY`/`WING`/`BEAK` | none if the string is byte-identical: compare old and new base64 once | "on watch" picture |
| M1 | `session.ts` | low. It must come after M0a (PLAIN reads APP_ICON at load). `teamsSession()` is called at the same point in createTeamsWindow | Microsoft sign-in popup; a link in a message (both "Links" settings); a download (save dialog, copy); microphone in a call; screen-share picker |
| M2 | `memory.ts` | low | hide the window → `trim:` line in the log |
| M3 | `agentuse.ts` | low. `cleanHandoff()` moves from main's body to agentuse's load | "Look into it in the agent" from a card and from Summary; the project-folder picker |
| M4 | `drafts.ts` | medium. The largest IPC move. A handler moved twice throws at start, so a start shows it. ACTIONS imports suggestHere/improveHere | the whole Replies tab: suggest, improve, send, quote, react, snooze, reject, brief, ask, whole text, handoff to an AI site; Ctrl+Shift+R / I |
| M5 | `watcher.ts` with `reloadIfNeeded` + `activityNow` | medium. tick's try/finally must keep `ticking`/`again` right; watch() calls `tick` and `activityNow` at call time | a personal message → card; an @mention in a group; a channel mention through Activity; a reminder; quiet hours; drafts mode; a 3-hour reload (log) |

**Optional, each its own decision:**

| # | Commit | Risk |
|---|---|---|
| W1 | `window.ts` with its four seams (§2.3) | medium-high: event wiring order, the panel's slide, the drag areas (lessons of 2026-11-23/26). Needs a long live session |
| W2 | `page.ts`, leaving main.ts as an entry that nobody imports | medium: 8 importers retarget |
| R1 | `draftRules.ts`, pure, with vitest (§4, last item) | low. It changes code shape (globals become parameters), so it needs its own careful review |

---

## 4. What is not worth splitting

- **A central `ipc.ts`.** Plan B put handlers next to what they serve. A hub of 46 handlers would import every
  module and only move lines.
- **The panel apart from the layout, and the title bar apart from the strip.** layout/caption read
  `panelView`/`arriving`/`panelGoing`/`settingsCover`/`raised`; openPanel/closePanel call layout/caption/pushStrip.
  Split, they would hand their state back and forth. They are one unit: the window (wave 3, if at all).
- **The tray (`refreshTray`, 26 lines).** It is a menu of everything (status, sign-in, drafts, summary, settings,
  guide, recent toasts). It belongs at the composition root.
- **`updateSettings`.** It is a fan-out coordinator: a setting changes and it touches tray, theme, AI, Jira,
  panels, language and Teams. Moving it means importing everything into a new file.
- **`connect` (60 lines) and `scan` (67 lines) broken into smaller functions.** Each is one flow with shared
  locals, and its comments carry the reasons. Pieces would scatter the reasoning.
- **The self-check (25 lines) as a file of its own.** It is small and rides with main, or with page.ts in wave 3.
- **`inChat`/`readHistory` apart from the page.** They lend the page (chatsBack, serial, the chat before) and
  belong to its owner.
- **Splitting the teams core further**, for example into primitives / chat list / navigation / reading /
  Activity / Teams' settings. The primitives without their users are plumbing. Teams' settings (45 lines) and
  Activity (30 lines) are small and change rarely.
- **One shared helper for the seven MutationObserver watchers** (watchChats, Rings, Toasts, Call, SignIn, Jira, Ui).
  The DRY is real, but in-page code must be self-contained (§0.3). A shared helper would need to inject its source
  into each script: clever, and harder to debug at 3 am.
- **`draft:brief` and `draft:ask`.** They share 3 lines (`notToAi`, `wholeMsgs(...).catch`). A helper would weigh
  more than it saves.
- **Pure card rules with tests (R1): only if wanted.** This is the one place where a split buys tests.
  `closeAnswered`'s decision per card (when a card is "answered", "read" or "rejected"), the merge of a new message
  into a card (scan 1148-1158), the snooze time ("tomorrow 9:00", or this morning before 5:00, 999-1005) and
  `trackQuestions` are pure rules buried in Electron code. As `draftRules.ts`, electron-free like storeMap.ts,
  they could get tests. This is not a no-op move: globals become parameters. Without a wish for those tests, it is YAGNI.

---

## 5. Decided (the user, 2026-12-03)

1. **Timing.** Stage 4 has landed, so both waves start now. They run as two lanes side by side (teams, main); the main
   lane is then rebased onto the teams lane, every commit compiling on the way.
2. **How far.** Wave 1 only: T1-T4 and M0a-M5, main.ts at ~760 lines. W1 (`window.ts`) and W2 (`page.ts`) are not
   done now.
3. **Tests for the card rules (R1).** Not in this work; a plan of its own later.
4. **Naming.** Flat `teamsSend.ts`, `teamsUi.ts`, `teamsCalls.ts`, `teamsJira.ts`; Jira's in-page code in `teamsJira.ts`.
5. **Live checks.** The user, on the integrated result (the check lists of §3 in one session); what can be checked on
   the self-chat without the user's hands is checked before that.
6. **Commit grain.** One module per commit, as §3.
