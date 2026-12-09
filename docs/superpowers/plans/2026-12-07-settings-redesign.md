# Settings redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The settings regrouped into eight sections of headed groups, four editor rows folded with a summary, a search
across all sections, and a layer that opens under the title bar so ⚙ closes it.

**Architecture:** The page (web/settings) gets the structure, folds and search: `sections.ts` becomes sections → groups →
rows, a `Fold.vue` wraps the four editors, the search marks rows in the DOM (`data-miss`) and CSS `:has()` hides empty
groups. The main process (src/main.ts) places the settings view under Teams' header and the Teams page's header watcher
(src/teamsUi.ts) closes the settings on a press elsewhere in the header.

**Tech Stack:** Electron 45, TypeScript 7, Vue 3 + Vite, vitest, the page checks in test/ui (offscreen Electron).

**Spec:** `docs/superpowers/specs/2026-12-07-settings-redesign-design.md`

## Global Constraints

- Texts in uk, en and ru (`src/i18n.ts`, `[uk, en, ru]`); no emoji added.
- No new settings; settings.json unchanged, no migration.
- The first-run guide (web/guide), the panel and the strip unchanged beyond the header press.
- Commits only after the user's ok, one per task, English messages, by path (`git commit -m … -- <files>`), no
  Co-Authored-By. The version (0.34.2) is the user's.
- Visual changes: pictures before the commit.
- The full suite: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
  with `ELECTRON_RUN_AS_NODE` unset. Page checks alone: `npm run build && npx electron test/ui/settings.cjs`.

## Review Focus

1. A row hidden for AI (no ready AI, «Не використовувати ШІ») must never show or count in search results.
2. The status refresh every 3 s and every save re-render rows: a search in progress keeps its filter.
3. Show rounds (refresh, save) must not fold an open fold or reset an editor being typed in.
4. Esc in any other field still closes the settings; only the search field with text takes Esc to clear itself.
5. With «Не використовувати ШІ» on, a group whose rows are all hidden by it («Агент» in «ШІ») hides with its heading. (The
   model choices and «Не в ШІ» hide only without a ready AI, as today: their groups stay.)

Each line's check is in the task that owns it (Tasks 1–3).

---

### Task 1: Sections and groups

**Files:**
- Modify: `web/settings/sections.ts` (whole), `web/settings/App.vue`, `web/settings/settings.css`, `src/shared/settings.ts:29,40-41`, `src/i18n.ts` (the `set.*` block)
- Test: `test/ui/settings.cjs`

**Interfaces:**
- Produces: `export type Group = { title?: string; rows: SectionRow[] }` and
  `export const SECTIONS: { id: string; title: string; intro?: string; groups: Group[] }[]` in `sections.ts`.
  Section ids, in order: `general, status, notify, calls, replies, summary, ai, teams`.
- Produces (App.vue markup Tasks 2–4 build on): each section `<section :data-sec="s.id">`; each group
  `<div class="block"><h3 v-if="g.title">…</h3><div class="group">rows</div></div>`.
- Produces: `model(d: string, name: string)` in `src/shared/settings.ts`; `draftModel` → `'set.modelReplies'`,
  `summaryModel` → `'set.modelSummary'`.

- [ ] **Step 1: Write the failing checks** in `test/ui/settings.cjs`, and move the existing ones whose rows move:

```js
async sections() {
  await load();
  const nav = await js(`[...document.querySelectorAll('nav button')].map(b => b.textContent.trim())`);
  check('sections: eight, in order', JSON.stringify(nav) === JSON.stringify(['general', 'status', 'notify', 'calls', 'replies', 'summary', 'ai', 'teams'].map(s => T(`set.sec.${s}`))), JSON.stringify(nav));
  await load('notify');
  check('sections: the reminders are under «Сповіщення»', !!(await js(`!!document.querySelector('section[data-sec="notify"] [name="remindAfter"]')`)));
  await load('status');
  check('sections: «Статус» has the presence and the schedule', !!(await js(`!!document.querySelector('section[data-sec="status"] [name="presence"]') && !!document.querySelector('section[data-sec="status"] [data-days="statusWindows.0"]')`)));
  await load('calls');
  check('sections: «Дзвінки» has the weak-connection switch', await js(`document.querySelector('section[data-sec="calls"] [name="poorNetVideo"]')?.checked === true`));
},
async groups() {
  const heads = () => js(`[...document.querySelectorAll('section:not([hidden]) .block')].filter(b => b.checkVisibility()).map(b => b.querySelector('h3')?.textContent ?? '')`);
  await load('notify');
  const all = await heads();
  check('groups: «Сповіщення» in its groups', JSON.stringify(all) === JSON.stringify(['', T('set.grp.from'), T('set.grp.when'), T('set.sec.remind'), T('set.sec.ai')]), JSON.stringify(all));
  await load('notify', { status: { ready: false } });
  check('groups: no ready AI hides the «ШІ» group with its heading', !(await heads()).includes(T('set.sec.ai')), JSON.stringify(await heads()));
  await load('ai', { settings: { aiOff: true } });
  const off = await heads();
  check('groups: «Не використовувати ШІ» hides the group left empty («Агент»)', !off.includes(T('set.agent')) && off.includes(T('set.grp.models')), JSON.stringify(off));
},
async modelNames() {
  await load('ai');
  check('modelNames: the two models by their use', await shown(T('set.modelReplies')) && await shown(T('set.modelSummary')));
},
```

Move: `statusSchedule`, `statusDays`, `statusAllDay`, `statusRefused`, `presenceDays` load `'status'` instead of the default
(the first check's label: «…, in Status»); `poorNetVideo` loads `'calls'` and checks only that the switch is on.

- [ ] **Step 2: Run, see them fail**

Run: `npm run build && npx electron test/ui/settings.cjs`
Expected: FAIL on `sections`, `groups`, `modelNames` and the moved checks (sections `status`, `calls` do not exist).

- [ ] **Step 3: Rewrite `SECTIONS`** with the spec's table (§3): every section's `rows` become `groups`; group titles are the
  keys `set.jira`, `set.grp.from`, `set.grp.when`, `set.sec.remind`, `set.sec.ai`, `set.grp.writes`, `set.grp.models`,
  `set.agent`, `set.grp.other`, `set.grp.teams`, `set.grp.keys`; the first group of a section has none. `notify` keeps its
  `intro`. `{ custom: 'modelsCheck', ai: 'on' }` goes with the models.

- [ ] **Step 4: Render the groups in `App.vue`** as in Interfaces; `<section :data-sec="s.id" …>`.

- [ ] **Step 5: CSS in `settings.css`:** `.block > h3` a small heading (13 px, 600, muted-foreground, `16px 0 6px 2px`);
  a block whose group has no row left in sight hides:
  `.block:not(:has(> .group > :not([hidden], .note))) { display: none; }`

- [ ] **Step 6: `model(d, name)`** in `src/shared/settings.ts`; `set.model` removed from `src/i18n.ts` if nothing else uses it.

- [ ] **Step 7: Texts** in `src/i18n.ts`: `set.sec.status` Статус/Status/Статус · `set.sec.calls` Дзвінки/Calls/Звонки ·
  `set.grp.from` Від кого/From whom/От кого · `set.grp.when` Коли/When/Когда · `set.grp.writes` Як пише ШІ/How the AI
  writes/Как пишет ИИ · `set.grp.models` Моделі/Models/Модели · `set.grp.other` Інше/Other/Другое · `set.grp.teams`
  Teams/Teams/Teams · `set.grp.keys` Клавіші/Keys/Клавиши · `set.modelReplies` Для відповідей/For replies/Для ответов ·
  `set.modelSummary` Для підсумків/For summaries/Для выжимок.

- [ ] **Step 8: Run the page checks, then the full suite**

Run: `npm run build && npx electron test/ui/settings.cjs`, then the Global Constraints suite.
Expected: `all passed` / every step green.

- [ ] **Step 9: Pictures, then commit after the user's ok**

```bash
git commit -m "Settings: eight sections of headed groups — Status and Calls of their own, the reminders under Notifications, the two models by their use" -- web/settings/sections.ts web/settings/App.vue web/settings/settings.css src/shared/settings.ts src/i18n.ts test/ui/settings.cjs
```

### Task 2: Folded rows

**Files:**
- Create: `web/settings/Fold.vue`
- Modify: `web/shared/i18n.ts:14`, `web/settings/store.ts` (`state.section`), `web/settings/App.vue` (sets it),
  `web/settings/rows/StatusSchedule.vue`, `web/settings/rows/Style.vue`, `web/settings/SettingRow.vue` (long text),
  `src/i18n.ts`
- Test: `test/ui/settings.cjs`

**Interfaces:**
- Consumes: `SECTIONS`, the `.group` markup (Task 1).
- Produces: `Fold.vue` with props `{ name: string; note?: string; full?: string; summary: string }` and a default slot (the
  editor). Root `<div class="fold">`; head `<button class="row fold-head" :aria-expanded>` holding `<span class="text">`
  (name, short note), `<span class="sum">` (summary) and a chevron; body `<div class="fold-body" v-show="open">` with the
  `full` note first, then the slot. Folds when `state.section` changes, never on show rounds.
- Produces: `plural(n: number, noun = 'msg')` in `web/shared/i18n.ts` — `` `${n} ${strings[`${noun}.${rule}`] ?? strings[`${noun}.other`]}` ``;
  existing calls unchanged.
- Produces: `state.section: string` in `store.ts` (the open section's id), set by `App.vue`'s `open()`.

- [ ] **Step 1: Write the failing checks**

```js
async folds() {
  const vis = sel => js(`(e => !!e && e.checkVisibility())(document.querySelector(${JSON.stringify(sel)}))`);
  await load('status');
  check('folds: the schedule opens folded, its summary «вимкнено»', !(await vis('[name="statusWindows.0.from"]')) && await shown(T('set.off')));
  await js(`__find(${JSON.stringify(T('set.statusSchedule'))}).click()`); await sleep(150);
  const open = await vis('[name="statusWindows.0.from"]');
  await sleep(3500); // a status refresh: a show round
  const kept = await vis('[name="statusWindows.0.from"]');
  await js(`__find(${JSON.stringify(T('set.statusSchedule'))}).click()`); await sleep(150);
  check('folds: a click opens it, a refresh keeps it open, a click folds it', open && kept && !(await vis('[name="statusWindows.0.from"]')), JSON.stringify({ open, kept }));
  await load('status', { settings: { statusWindows: [{ days: [1], from: '12:00', to: '13:00', status: 'Away' }, { days: [1], from: '18:00', to: '09:00', status: 'Offline' }, { days: [1], from: '', to: '', status: '' }] } });
  check('folds: the summary counts the windows with a status', await shown(`2 ${T('win.few')}`));
  await load('replies');
  const empty = [await shown(T('set.quickDefault')), await shown(T('set.notSet'))];
  await load('replies', { settings: { quickReplies: 'Так\nНі\n\nДякую', tones: 'Олег: коротко', style: 'Коротко.' } });
  const full = [await shown(`3 ${T('phrase.few')}`), await shown(`1 ${T('person.one')}`), await shown(T('set.described'))];
  check('folds: replies, tones and style sum up their text', [...empty, ...full].every(Boolean), JSON.stringify({ empty, full }));
  await js(`__find(${JSON.stringify(T('set.quick'))}).click()`); await sleep(150);
  await js(`__find(${JSON.stringify(T('set.sec.general'))}).click()`); await sleep(150);
  await js(`__find(${JSON.stringify(T('set.sec.replies'))}).click()`); await sleep(150);
  check('folds: a section opens with its folds folded', !(await vis('[name="quickReplies"]')));
},
```

Update: the status checks of Task 1 unfold the schedule after `load('status')`
(`__find(T('set.statusSchedule')).click()`); `statusRefused` also checks the fold is still open after its 3.8 s wait;
`styleLearn` unfolds «Ваш стиль» first.

- [ ] **Step 2: Run, see them fail**

Run: `npm run build && npx electron test/ui/settings.cjs`
Expected: FAIL on `folds` (no fold, no `win.*` texts).

- [ ] **Step 3: `plural(n, noun)`** in `web/shared/i18n.ts`.

- [ ] **Step 4: `Fold.vue`** per Interfaces; `state.section` in the store, set in `App.vue`'s `open()` and at start.

- [ ] **Step 5: The four rows in folds:**
  - `StatusSchedule.vue`: `<Fold :name="t(text.name)" :note="t(text.short!)" :full="t(text.note!)" :summary>` around `.windows`;
    summary: windows with a status → `plural(n, 'win')`, none → `t('set.off')`.
  - `Style.vue`: its textarea, «Вивчити…» and its note inside a `Fold`; summary `t(text ? 'set.described' : 'set.notSet')`.
  - `SettingRow.vue`, `kind === 'text' && long` (quickReplies, tones): the textarea inside a `Fold`; summary from the
    non-empty lines — `quickReplies`: `plural(n, 'phrase')` / `t('set.quickDefault')`; `tones`: `plural(n, 'person')` /
    `t('set.notSet')`.
  - The fold keeps `:hidden` (the AI rows: Style, tones) on its root.

- [ ] **Step 6: CSS:** `.fold-head` as a row (full width, no border, left-aligned, pointer); `.sum` muted; the chevron turns
  with `[aria-expanded="true"]`; `.fold-body` padded as a row's content.

- [ ] **Step 7: Texts:** `set.off` вимкнено/off/выключено · `set.quickDefault` стандартні/default/стандартные · `set.notSet`
  не задано/not set/не задано · `set.described` описано/described/описан · `win.one|few|many|other` вікно, вікна, вікон,
  вікна / window, windows, windows, windows / окно, окна, окон, окна · `phrase.*` фраза, фрази, фраз, фрази / phrase,
  phrases, phrases, phrases / фраза, фразы, фраз, фразы · `person.*` людина, людини, людей, людини / person, people,
  people, people / человек, человека, человек, человека.

- [ ] **Step 8: Run the page checks, then the full suite** — Expected: `all passed` / green.

- [ ] **Step 9: Pictures (status folded and open, replies), then commit after the user's ok**

```bash
git commit -m "Settings: the status schedule, quick replies, style and tones fold into one line with a summary, opened in place" -- web/settings/Fold.vue web/shared/i18n.ts web/settings/store.ts web/settings/App.vue web/settings/rows/StatusSchedule.vue web/settings/rows/Style.vue web/settings/SettingRow.vue web/settings/settings.css src/i18n.ts test/ui/settings.cjs
```

### Task 3: Search

**Files:**
- Modify: `web/settings/App.vue`, `web/settings/settings.css`, `src/i18n.ts`
- Test: `test/ui/settings.cjs`

**Interfaces:**
- Consumes: `section[data-sec]`, `.block`, `.group` (Task 1), `.fold` / `.fold-head .text` (Task 2), `state.section`.
- Produces: the field `<input type="search" name="find">` at the top of `nav`, under its heading.

- [ ] **Step 1: Write the failing checks**

```js
async search() {
  const found = () => js(`[...document.querySelectorAll('.group > *')].filter(c => c.checkVisibility()).length`);
  await load();
  await type('find', 'Jira'); await sleep(200);
  const n = await found();
  check('search: matches from every section (names and notes), counted in the title', n >= 3 && await shown(T('set.jira')) && await shown(T('set.links'))
    && !(await shown(T('set.language'))) && (await js(`document.querySelector('h2')?.textContent`)) === T('set.found', { n }), String(n));
  await sleep(3500); // a status refresh re-renders rows
  check('search: a refresh keeps the filter', (await found()) === n && !(await shown(T('set.language'))));
  await type('find', 'щщщ'); await sleep(200);
  check('search: nothing found says so', await shown(T('set.notFound')) && (await found()) === 0);
  await js(`__find(${JSON.stringify(T('set.sec.teams'))}).click()`); await sleep(200);
  check('search: a section clicked clears it', (await js(`document.querySelector('[name="find"]').value`)) === '' && (await js(`document.querySelector('h2')?.textContent`)) === T('set.sec.teams'));
  await load('notify', { status: { ready: false } });
  await type('find', T('set.triage').slice(0, 6)); await sleep(200);
  check('search: a row hidden for AI stays hidden', !(await shown(T('set.triage'))));
},
async searchKeys() {
  await load();
  await key('F', ['control']);
  check('searchKeys: Ctrl+F puts the cursor in the search', await js(`document.activeElement?.name === 'find'`));
  await type('find', 'Jira'); await sleep(150);
  await key('Escape');
  const cleared = await js(`document.querySelector('[name="find"]').value === ''`);
  check('searchKeys: Esc with text clears it, the settings stay', cleared && !(await calls()).some(c => c[0] === 'settings:close'));
  await key('Escape');
  check('searchKeys: Esc again closes', (await calls()).some(c => c[0] === 'settings:close'));
  await load();
  await type('jiraUrl', 'x'); await key('Escape');
  check('searchKeys: Esc in another field closes', (await calls()).some(c => c[0] === 'settings:close'));
},
```

- [ ] **Step 2: Run, see them fail** — Expected: FAIL (no `[name="find"]`).

- [ ] **Step 3: The search in `App.vue`:**
  - `query` ref bound to the field; `open(id)` clears it.
  - Searching: every section shown (`:hidden="!query && s.id !== current"`), its title as an `h3.sec` above its blocks; the
    page title `t('set.found', { n })`, or `t('set.notFound')` in a `p` when `n` is 0; `intro` hidden.
  - Marking, after each query change and after each show round and status refresh (watch `state.shown`, `state.status`,
    then `nextTick`): each `.group > *` gets `data-miss` unless its `.text` (a fold's head `.text`; else its own text)
    contains the query, case-insensitive; `.note` children always missed. A section with no `.group > :not([hidden],
    [data-miss], .note)` gets `data-miss` too. Query empty: every `data-miss` removed.
  - `n` = the `.group > *` in sight (`checkVisibility()`).
  - Keys: Ctrl+F (by `code === 'KeyF'`) focuses and selects the field; Esc in the field with text clears it and stops there;
    Esc elsewhere as now.

- [ ] **Step 4: CSS:** `[data-miss] { display: none !important; }`; Task 1's block rule gains it,
  `:not([hidden], [data-miss], .note)`; the field as the mockup (full width of the menu,
  6px 10px, rounded 5px); `.searching .intro { display: none; }`.

- [ ] **Step 5: Texts:** `set.find` Знайти налаштування/Find a setting/Найти настройку · `set.found` Знайдено: {n}/Found:
  {n}/Найдено: {n} · `set.notFound` Нічого не знайдено./Nothing found./Ничего не найдено.

- [ ] **Step 6: Run the page checks, then the full suite** — Expected: `all passed` / green.

- [ ] **Step 7: Pictures (a search with results, nothing found), then commit after the user's ok**

```bash
git commit -m "Settings: a search over every section at the top of the menu, Ctrl+F; Esc clears it first" -- web/settings/App.vue web/settings/settings.css src/i18n.ts test/ui/settings.cjs
```

### Task 4: The window — ⚙ stays, one scroll by the column

**Files:**
- Modify: `web/settings/App.vue` (✕ out, the filler), `web/settings/main.ts` (no `watchFrame`), `web/settings/settings.css`
  (`.framed` rules out, the pane's width), `src/main.ts:301-306,701-712,247-255`, `src/teamsUi.ts:13-14` and the header part
  of `watchUi`'s page script
- Test: `test/ui/settings.cjs`

**Interfaces:**
- Produces: `UiAct` gains `'closeSettings'`; `ACTIONS.closeSettings = () => closeSettings()` in `src/main.ts`.

- [ ] **Step 1: Write the failing check; drop `close` and `frame`**

```js
async column() {
  await load();
  const [right, inner] = await js(`[document.querySelector('.pane').getBoundingClientRect().right, document.querySelector('.inner').getBoundingClientRect().right]`);
  check('column: the scroll area ends by the column, not at the window edge', right - inner <= 20 && right < 980, `${right} ${inner}`);
  await load('notify');
  await js(`document.querySelector('.rest').dispatchEvent(new WheelEvent('wheel', { deltaY: 200, bubbles: true }))`); await sleep(200);
  check('column: the wheel over the empty part scrolls it', (await js(`document.querySelector('.pane').scrollTop`)) > 0);
  check('column: no ✕', !(await js(`!!document.querySelector('[title=${JSON.stringify(T('toast.close'))}]')`)));
},
```

- [ ] **Step 2: Run, see it fail** — Expected: FAIL on `column`.

- [ ] **Step 3: The page:** the ✕ out (Esc stays); `.pane` shrink-wraps the column (`flex: 0 1 auto`; `.inner` and the footer
  `width: 700px; max-width: 100%`), so its scroll bar sits by it; a
  `<div class="rest" @wheel.passive="e => pane!.scrollBy(0, e.deltaY)">` after it takes the rest; `watchFrame()` and the
  `.framed` rules out; the narrow-window media query keeps working (the filler hidden there).

- [ ] **Step 4: The main process (`src/main.ts`):**
  - `layout()`: `settingsView?.setBounds(settingsPage === 'settings' ? below(raised?.height ?? STRIP) : r)`.
  - `showSettings()`: the `settingsCover` timer only for `page === 'guide'`.
  - `ACTIONS.closeSettings`.

- [ ] **Step 5: The header press (`src/teamsUi.ts`):** `'closeSettings'` in `UiAct` and `UI_ACTS`; in `watchUi`'s page script,
  once per page (a flag on `window`), a capture `pointerdown` listener on `document`: settings open (`__tbUi.bar.settings`),
  the target inside `[data-tb-bar]` and not inside `[data-tb-act="settings"]` → `w[name]?.('closeSettings')`.

- [ ] **Step 6: Run the page checks, then the full suite** — Expected: `all passed` / green.

- [ ] **Step 7: Pictures (the settings under Teams' header, with ⚙ pressed), then commit after the user's ok**

```bash
git commit -m "Settings: open under the title bar, ⚙ closes them as ▤ the panel, a press elsewhere in Teams' header too; one scroll by the column" -- web/settings/App.vue web/settings/main.ts web/settings/settings.css src/main.ts src/teamsUi.ts test/ui/settings.cjs
```

### Task 5: Live check

Needs the user's ok to close the installed Soroka.

- [ ] **Step 1:** `npm run dist`; once the user quits Soroka from the tray, install `release/Soroka-Setup-0.34.1.exe //S` and
  start it.
- [ ] **Step 2 (the user):** ⚙ opens the settings under Teams' header with ⚙ pressed; ⚙ again closes them; open, press Teams'
  search → the settings close, the search works; open, press ▤ → the settings close, the panel opens; Esc closes; the search
  field and a fold work; the window's — ☐ ✕ keep the header's colours.
- [ ] **Step 3:** the log (`%APPDATA%\Soroka\soroka.log`) has no new errors since the start.

Not in this plan: `docs/screenshots/settings-en.png` in the README shows the old settings — offer to retake it after.
