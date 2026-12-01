# First-Run Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new Soroka user sees the window at once, then a one-time guide to what Soroka adds to Teams with switches for it, and a lighter installer.

**Architecture:** The guide is a page `ui/guide.html` shown in the same layer slot as the settings (`settingsView`), saving through the settings' own IPC. Its step 3 hides the layer and draws bubbles inside the Teams page next to elements Soroka draws itself (`[data-tb-chips]`, `[data-tb-group]`), reporting back through a DevTools binding like the other watchers. A sample message card is an ordinary toast with `sample: true` whose buttons only explain themselves.

**Tech Stack:** Electron 45, TypeScript (`npx tsc`), electron-builder 26.18, plain HTML/JS pages with `ui/i18n.js`.

**Spec:** `docs/superpowers/specs/2026-12-01-first-run-guide-design.md`

## Global Constraints

- Texts in uk, en, ru: `src/i18n.ts` (main) and `ui/i18n.js` (pages), as every other page.
- Theme as the other pages (`prefers-color-scheme`, setting `theme`).
- New IPC channels go into the allowlist in `src/preload.ts`; handlers through `handle()` from `src/base.ts`.
- Settings are written only through `settings:set` (`updateSettings`); Jira sign-in through the existing `jira:login`. `jira:tokenSet` stays limited to the settings page.
- Bubbles anchor only to Soroka's own elements, never to Teams' markup; they never click anything and take no clicks but their own buttons.
- Public repo: no company or project names in code, texts or commits. Commits: English, no co-author line, one per task.
- No test framework in this repo: each task is verified by `npx tsc -p . --noEmit` plus the run named in the task. Live runs on the user's profile need the user to quit Soroka from the tray first; never kill it.

## Review Focus

- The guide closed any way (Пропустити, Готово, ✕, Esc) or Soroka quit mid-guide → it never comes back by itself once closed; quit before closing → it may show once more (state.json may not exist yet). Task 2 step 5 checks both.
- Step 3 with no chat open or AI not ready → no chips: the chips bubble is skipped, the ▤ bubble still shows, the guide never hangs. Task 3 step 4.
- Dark theme and each of uk/en/ru: every guide text, bubble and sample hint translated and readable. Task 2 step 4, Task 3 step 4.
- A real notification arrives while the sample card is up → it waits in the queue as now; the sample card's buttons never reach `draft:*` (`n = 'sample'` is in no draft). Task 4 step 3.
- A bad Jira address or a time typed by hand → `updateSettings`' own error, shown in the guide's status line, nothing half-saved. Task 2 step 4.

---

### Task 0: Sketch of the guide, approved by the user

**Files:** none in the repo (a published Artifact page).

- [ ] **Step 1:** Publish one page (Artifact) with: the guide layer at steps 1, 2 and 4 (light and dark), one bubble pointing at the chips above the compose box, the sample card. Copy from the spec, uk.
- [ ] **Step 2:** Show it to the user; build the layout only after their ok. Record their changes in the plan's tasks before Task 2.

### Task 1: First run: detection, window at once, installer languages

**Files:**
- Modify: `src/base.ts:65` (`firstRun`)
- Modify: `src/main.ts` startup in `app.whenReady()` (around `await serial(() => connect(true))`)
- Modify: `package.json` → `build`

**Interfaces:**
- Produces: `firstRun: boolean` = `!fs.existsSync(file('settings.json')) && !fs.existsSync(file('state.json'))`.

- [ ] **Step 1:** In `src/base.ts` change `firstRun` as above, with a comment: settings.json alone misses users who never changed a setting.
- [ ] **Step 2:** In `src/main.ts`, before `await serial(() => connect(true))`: `if (firstRun) showTeams();` (Teams' own loading screen instead of ~5 s of nothing; `connect` then does not hide it, `opened` stays false). Leave `if (firstRun) showSettings(true)` for Task 2 to replace.
- [ ] **Step 3:** In `package.json` → `build` add `"electronLanguages": ["uk", "en-US", "ru"]`.
- [ ] **Step 4:** Run `npx tsc -p . --noEmit` → no output. Run `env -u ELECTRON_RUN_AS_NODE npm run dist`, then `ls release/win-unpacked/locales` → exactly `en-US.pak ru.pak uk.pak`.
- [ ] **Step 5 (needs the user's ok, it opens a window on their screen):** start the unpacked build on a fresh profile next to the installed one: `PORT=8799 release/win-unpacked/Soroka.exe --user-data-dir=<scratchpad>/fresh` → the Soroka window is visible within 2 s with Teams loading (check with the scratchpad `wins.ps1`), not only once Microsoft's sign-in page shows. Close it from its tray icon, delete `<scratchpad>/fresh`. If it quits at once and the installed Soroka comes up instead, Electron did not take `--user-data-dir` (one single-instance lock): stop and report, do not try another way on the user's profile.
- [ ] **Step 6:** Commit `src/base.ts src/main.ts package.json` — "Soroka: the first run shows the window at once, counts a user who never changed a setting as known, and the installer carries Chromium's uk, en and ru only".

### Task 2: The guide page, steps 1, 2, 4

**Files:**
- Create: `ui/guide.html`, `src/guide.ts`
- Modify: `src/main.ts` (`showSettings`, startup, tray menu), `src/jira.ts:92` (token check), `src/preload.ts`, `src/i18n.ts`, `ui/i18n.js`, `ui/settings.html` (drop the welcome line)

**Interfaces:**
- Produces (main.ts): `showSettings(page: 'settings' | 'guide' = 'settings', step?: number): void` — loads `ui/${page}.html` in the layer, `?step=` for the guide; `export let settingsPage: 'settings' | 'guide'`.
- Produces (guide.ts): IPC `guide:get` → `{ ai: { ready: boolean; name: string }; aiOff: boolean; jiraUrl: string; quietFrom: string; quietTo: string; remindAfter: string; digestAt: string }` (ai from the same `aiInfo`/`aiReady()` `status:get` uses: the first program signed in); `guide:close` → `closeSettings(); saveState()`.
- Consumes: `settings:set`, `jira:login`, `settings:close` as they are.

- [ ] **Step 1:** `showSettings(page, step)`, `settingsPage`; in `src/jira.ts` the token check becomes `e.sender !== settingsView?.webContents || settingsPage !== 'settings'`. Startup: replace `if (firstRun) showSettings(true)` with `if (firstRun) showSettings('guide')`. Tray menu: after «Налаштування», `{ label: t('tray.guide'), click: () => showSettings('guide') }`. Remove the `welcome` parameter, `?welcome`, the `#welcome` div and `set.welcome`.
- [ ] **Step 2:** `ui/guide.html` in the look Task 0 approved. Steps:
  1. «Це ваш Teams» — спілкуйтеся як зазвичай. [Далі]
  2. «Що ще вміє Сорока», one line each and a switch: ШІ своєї підписки (shows `ai.name` or «не знайдено» + a link opening the settings at «ШІ»; switch = `aiOff` inverted); Задачі Jira (address field → `jiraUrl`, «Увійти в Jira» → `jira:login`); Тихі години (on → `quietFrom: '19:00', quietTo: '09:00'`, off → both `''`); «Ще чекає відповіді» (on → `remindAfter: '240'`, off → `''`); Дайджест дня (on → `digestAt: '18:00'`, off → `''`). Values shown as `guide:get` returns them.
  3. Only when `ai.ready && !aiOff`: «Де ШІ» [Показати] → `guide:where` (Task 3); else skipped.
  4. «Готово» — решта в ⚙ [Налаштування] (`showSettings()`) [Закрити].
  «Пропустити» on every step, ✕ and Esc → `guide:close`.
- [ ] **Step 3:** i18n keys `guide.*`, `tray.guide` in uk/en/ru; channels `guide:get`, `guide:close`, `guide:where`, `guide:sample` in `src/preload.ts`.
- [ ] **Step 4:** `npx tsc -p . --noEmit` → no output. Build, install after the user quits Soroka; open «Путівник» from the tray: each step in light and dark, uk then en (switch the language in settings); a bad Jira address shows the settings' own error in the guide's status line.
- [ ] **Step 5:** Close the guide with ✕; restart Soroka → no guide; `state.json` exists. (First-run show: Task 1 step 5's fresh profile after a sign-in, only if the user wants to sign in there.)
- [ ] **Step 6:** Commit — "Soroka: a guide on the first run to what Soroka adds to Teams, with its switches; «Guide» in the tray menu opens it again".

### Task 3: Step 3 — bubbles on the real window

**Files:**
- Modify: `src/teams.ts` (bubble + binding), `src/guide.ts` (`guide:where`), `src/teams.ts` `UI_CSS` (bubble style)

**Interfaces:**
- Produces (teams.ts): `type Bubble = { anchor: string; title: string; text: string; next: string; close: string }`; `guideBubble(b: Bubble | null): Promise<boolean>` — draws one bubble next to the first visible match of `b.anchor` (false: no such element, nothing drawn), null removes it; `watchGuide(onAct: (act: 'next' | 'close') => void): Promise<void>` — binding `tbGuide`, called by the bubble's two buttons.
- Consumes: `showSettings('guide', 4)`, `closeSettings()` from Task 2.

- [ ] **Step 1:** `guideBubble`/`watchGuide` as above. The bubble is fixed-position beside the anchor's rect (above it for the chips, below for `[data-tb-group]`), with an arrow; `pointer-events` only on the bubble; removed on `null`, on its own buttons, and when the anchor leaves the page.
- [ ] **Step 2:** `guide:where` (in `serial`): close the layer; if `teams.currentChatId()` is empty, open the self-chat (`teams.openChat(await teams.selfChat())`); wait up to 3 s for `[data-tb-chips]`; bubbles in turn: chips («Покращити текст» · «Запропонувати відповідь»), then `[data-tb-group]` («▤ — підсумок чату, «Що я пропустив»»); chips missing → straight to the second. «Далі» on the last, or «Закрити» on any → `guideBubble(null)`; «Далі» after the last → `showSettings('guide', 4)`. The second bubble also has «Показати приклад» → `guide:sample` (Task 4).
- [ ] **Step 3:** i18n for the bubble texts (uk/en/ru).
- [ ] **Step 4:** `npx tsc -p . --noEmit` → no output. Live (after the user quits Soroka): «Путівник» → step 3 with a chat open, then with no chat open, then with AI switched off (step 3 not offered); the bubbles never block typing in the compose box; dark theme.
- [ ] **Step 5:** Commit — "Soroka: the guide points at the AI buttons above the compose box and at ▤ in the window itself".

### Task 4: The sample card

**Files:**
- Modify: `src/toast.ts` (`Toast.sample`), `ui/toast.html`, `src/guide.ts` (`guide:sample`), `src/i18n.ts`/`ui/i18n.js`

**Interfaces:**
- Produces: `Toast.sample?: boolean`, passed in the card payload; `guide:sample` → `toast({ title: <sample name>, message: <sample text>, sample: true, reply: { n: 'sample', variants: [], ai: true, quick: [], msgs: [<one message>], brief: true, agent: false, marks: [] } })`.

- [ ] **Step 1:** In `ui/toast.html`, when the payload has `sample`, a capture-phase click listener on `#card` stops every button but `close` and shows `t('guide.sample.' + id)` (fallback `guide.sample.other`) in `#hint`; Enter in `#field` and `#ask-field` the same. No `bridge.invoke('draft:…')`, `react:*` or `toast:click` from a sample card.
- [ ] **Step 2:** Texts `guide.sample.*` for the card's buttons (uk/en/ru): what each does on a real card.
- [ ] **Step 3:** `npx tsc -p . --noEmit` → no output. Live: «Показати приклад» → the card in the corner; every button explains itself; `soroka.log` gets no `draft`/`send` line; a test notification («Показати тестове» in settings) while it is up comes after it.
- [ ] **Step 4:** Commit — "Soroka: the guide's sample card shows what each button of a message card does, without calling the AI or sending".
