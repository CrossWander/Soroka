# Weak connection: others' cameras off Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** in a call, the first time Teams marks the user's own connection Bad, Soroka turns off others' video (Teams' View → «Другие видео») and says so in a card with a button to turn it back on.

**Architecture:** two in-page functions in a module with no imports (`src/netPage.ts`) read Teams' signal and flip its switch; `teamsCalls.ts` runs them in the call window's page; `calls.ts` `popOutCall` polls every 5 s for the life of the call window and acts once per call.

**Tech Stack:** Electron 45, TypeScript 7, Vue 3.5 (settings page), vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-04-weak-network-video-design.md`

## Global Constraints

- Never the user's own camera: never `#video-button`, never Teams' «Отключить все видео» (`nsi_turn_off_all_video`).
- Never take over a menu the user opened (`[role="menu"]` open → wait).
- Once per call; never turn video off again in a call where the user turned it back on.
- Act only on the user's own indicator at Bad (`isRemoteNsi === false`, `networkStrength === 2`) or a receive-side alert (`[data-tid^="ufd_NetworkRecvCatastrophic"]`); not on Poor, not on others' tiles, not on `ufd_NetworkQuality`.
- Only ids, data-tids and React prop names: nothing in Teams' language.
- Functions run in a Teams page must not reference imports.
- Setting `poorNetVideo`, on by default. Texts in uk, en, ru.
- If the live check shows no fall in the bytes received with others' video off, stop: the feature is dropped (tell the user).
- Built after the status-schedule plan (both touch the schema, the fixture and the general section). Commits only after the user's ok; English messages; no Co-Authored-By.

## Review Focus

1. The View button folded into «Дополнительные действия» at the call window's 1000 px width → the switch still found, or `'missing'` logged with what menus there are, no card (Task 2 live check at 1000 px).
2. A menu the user has open (reactions, More) when the signal comes → `'busy'`, the next tick tries again, the user's menu untouched (Task 2 live check).
3. The user typing in the meeting chat when it acts → focus comes back to the box (Task 2 live check).
4. Incoming video already off (by hand or by policy) → no click, no card (Task 3 live check).
5. The card's button pressed after the call ended or in a later call → nothing happens (Task 3: `callPage === page` guard, checked by hand).

---

### Task 1: The setting

**Files:**
- Modify: `src/shared/settings.ts` (after the status-schedule keys), `web/settings/sections.ts:11`, `src/i18n.ts`
- Test: `test/settings.test.ts:13-19`, `test/ui/fixture.json`, `test/ui/settings.cjs`

**Interfaces:**
- Produces: setting `poorNetVideo: boolean`, default `true`.

- [ ] **Step 1: Write the failing tests:** `poorNetVideo: true` in the defaults object of `test/settings.test.ts`; `"poorNetVideo": true` in `test/ui/fixture.json` after the status-schedule keys; in `test/ui/settings.cjs` one check that the general section has a switch named `poorNetVideo`, after the status-schedule row.
- [ ] **Step 2: Run** `npx vitest run test/settings.test.ts` — Expected: FAIL on the defaults.
- [ ] **Step 3: Implement:** `poorNetVideo: on(true, { name: 'set.poorNetVideo', note: 'set.poorNetVideoNote' })`; general rows `…, 'presence', { custom: 'statusSchedule' }, 'poorNetVideo', 'jiraUrl', …`. i18n (uk, en, ru):
  - `set.poorNetVideo`: «Слабкий інтернет у дзвінку: вимикати відео інших» / "Weak connection in a call: turn others' video off" / «Слабый интернет в звонке: выключать видео других»
  - `set.poorNetVideoNote`: «Коли Teams каже, що зв’язок слабкий, Сорока вимикає камери інших учасників — лише у вас. Звук і показ екрана лишаються, вашу камеру вона не чіпає. Раз за дзвінок; назад — кнопкою на картці або в Teams: Вигляд → Інші відео.» / "When Teams says the connection is weak, Soroka turns off the other people's cameras — for you only. Audio and the shared screen stay, your camera is untouched. Once a call; back by the card's button or in Teams: View → Other videos." / «Когда Teams говорит, что связь слабая, Сорока выключает камеры других участников — только у вас. Звук и показ экрана остаются, вашу камеру она не трогает. Раз за звонок; обратно — кнопкой на карточке или в Teams: Вид → Другие видео.»
- [ ] **Step 4: Run** `npx vitest run`, `npm run check`, `npm run test:ui` — Expected: all PASS.
- [ ] **Step 5: Stage**; commit after the user's ok: `Weak connection in a call: the setting`.

### Task 2: Teams' signal and its switch, in the call page

**Files:**
- Create: `src/netPage.ts` (no imports)
- Modify: `src/teamsCalls.ts` (after `callPress`, `:153`)

**Interfaces:**
- Produces:
  - `export const netBad = (): boolean` (in-page): any `[data-testid="local-nsi"]` whose React props (walk `__reactFiber$…` `.return`, at most 20 steps, to the first `memoizedProps` that is an object with `networkStrength`) have `isRemoteNsi === false && networkStrength === 2`, or any `[data-tid^="ufd_NetworkRecvCatastrophic"]`.
  - `export const incomingVideo = async (want: 'off' | 'on'): Promise<'off' | 'on' | 'already' | 'missing' | 'busy'>` (in-page): an open `[role="menu"]` → `'busy'`; keep `document.activeElement`; if `#incoming-video-button` is not shown, `.click()` the shown `#view-mode-button`, else first `#callingButtons-showMoreBtn` then `#view-mode-button`, polling up to 15 × 100 ms each; not found → close what it opened, `'missing'`; read `isIncomingVideoOn` from the item's React props (same walk); equal to `want` → `'already'`; else `.click()` it → `want`; then close any menu it opened (`aria-expanded="true"` → click), and give focus back to the kept element if it is still in the page.
  - In `teamsCalls.ts`: `export const callNetBad = (page: WebContents): Promise<boolean> => runOn(page, netBad, null)` and `export const setIncomingVideo = (page: WebContents, want: 'off' | 'on') => runOn(page, incomingVideo, want)`.

- [ ] **Step 1: Write the live check first:** `scratchpad/net/switch.mjs`, which `require`s `dist/netPage.js` and evaluates `incomingVideo` and `netBad` in the call window's page over port 9335 (the target whose URL is Teams' and which shows `#hangup-button`); it prints the result, `#video-button`'s label before and after, and `typeperf "\Network Interface(*)\Bytes Received/sec" -sc 20` once with others' video on and once off. Run after `npx tsc` — Expected: FAIL (`dist/netPage.js` does not exist).
- [ ] **Step 2: Implement** `src/netPage.ts` and the two wrappers.
- [ ] **Step 3: Run the live check with the user:** a «Собрание сейчас» call from Soroka, the user's phone joins with its camera on, then shares its screen. Expected: `'off'` → the phone's camera tile becomes an avatar, the phone's shared screen stays on the stage and keeps moving, `#video-button`'s label unchanged, Teams' View menu reads «Включить остальные видео»; `'off'` again → `'already'`; `'on'` → back. The bytes received fall clearly with video off (else: stop, the feature is dropped). Also: at 1000 px width, with the reactions menu open (`'busy'`), and with the cursor in the meeting chat box (focus comes back). Note which path held (View on the bar, or under More).
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit -p .` — Expected: PASS.
- [ ] **Step 5: Stage**; commit after the user's ok: `Calls: read Teams' weak-connection mark and flip its others'-video switch`.

### Task 3: Acting once per call, and the card

**Files:**
- Modify: `src/calls.ts` (`popOutCall`, `:85-145`), `src/i18n.ts`

**Interfaces:**
- Consumes: `callNetBad`, `setIncomingVideo` (Task 2); `settings.poorNetVideo` (Task 1); `toast`, `log`, `errorText`, `callPage`.

- [ ] **Step 1: Write the live check first:** `scratchpad/net/throttle.mjs` sends to the call page target `Network.enable` and `Network.emulateNetworkConditions { offline: false, latency: 400, downloadThroughput: 40000, uploadThroughput: 40000, packetLoss: 20, packetQueueLength: 30 }`, and `reset` sends the same with `latency: 0, downloadThroughput: -1, uploadThroughput: -1, packetLoss: 0, packetQueueLength: 0`. Throttle during a call on the current build — Expected: Teams shows its weak-connection mark (or Call health shows the loss), Soroka does nothing (FAIL). If Teams shows nothing within a minute, use NetLimiter or clumsy instead (both throttle WebRTC's UDP), and say so in the ledger.
- [ ] **Step 2: Implement** in `popOutCall`: `let netDone = false, netBusy = false; const net = setInterval(tick, 5000)`, `clearInterval(net)` in `win.on('closed')`. `tick`: return if `netDone || netBusy || !settings.poorNetVideo`; `netBusy = true`; if `await callNetBad(page)` (a throw counts as false), `r = await setIncomingVideo(page, 'off')`; `'busy'` → try the next tick; anything else (or a throw) → `netDone = true`, log `call: weak network: <r>`; on `'off'` the card:
  `toast({ title: t('toast.poorNet'), message: t('toast.poorNetText'), long: true, actions: [{ label: t('toast.poorNetOn'), run: () => { if (callPage === page) void setIncomingVideo(page, 'on').then(r => log('call: video back:', r), e => log('call: video back:', errorText(e))); } }] })` — no `click`, not held by quiet hours or a full-screen app (call cards come, `filters.ts:44-45`). `finally netBusy = false`.
  - i18n: `toast.poorNet`: «Слабкий інтернет — відео інших вимкнено» / "Weak connection: others' video is off" / «Слабый интернет — видео других выключено»; `toast.poorNetText`: «Звук і показ екрана лишаються, вашу камеру не чіпали» / "Audio and the shared screen stay; your camera is untouched" / «Звук и показ экрана остаются, ваша камера не тронута»; `toast.poorNetOn`: «Увімкнути відео» / "Turn video back on" / «Включить видео».
- [ ] **Step 3: Run the live check:** throttle during the test call — Expected within about 15 s: the log line `call: weak network: off`, the card, cameras gone, the shared screen playing; «Увімкнути відео» → back; throttled 2 more minutes → no second card. Then a new call with others' video turned off by hand first → `call: weak network: already`, no card. Setting off → nothing.
- [ ] **Step 4: Run** `npx vitest run`, `npm run check`, `npm run test:ui` — Expected: all PASS.
- [ ] **Step 5: Stage**; commit after the user's ok: `Calls: on a weak connection turn others' video off once, with a card to bring it back`.
