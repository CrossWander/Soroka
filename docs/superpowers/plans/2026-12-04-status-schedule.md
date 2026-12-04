# Status by a schedule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** two windows in the settings («Обід», «Після роботи»), each with times and a Teams status; at a window's start Soroka sets that status through Teams' own Duration panel until the window's end.

**Architecture:** a pure module (`src/schedule.ts`, no imports) says which window piece is in force and whether Teams' label reads as an automatic status; `teams.ts` gets one in-page function that drives the avatar menu → Duration panel with DOM clicks; the presence timer (`src/presence.ts`) decides when to call it and stops nudging inside a window.

**Tech Stack:** Electron 45, TypeScript 7, Vue 3.5 + Vite 8 (settings page), vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-04-status-schedule-design.md`

## Global Constraints

- Statuses offered: BeRightBack «Скоро повернуся», Away «Немає на місці», Offline «Не в мережі»; `''` = the window is off, the default for both windows.
- Defaults: lunch 13:00–14:00, after work 19:00–09:00.
- Never overwrite a status that is not Available/Away (a meeting, a call, Busy, Do not disturb, one set by hand); never press Teams' «Сбросить статус».
- Only ids and data-tids that do not carry Teams' language; Duration's options by position.
- No Teams menu under the user's hands: hidden/minimized window, or not focused while the computer is idle.
- Functions run in a Teams page must not reference imports.
- Texts in three languages (uk, en, ru), as `src/i18n.ts` keeps them.
- Commits only after the user's ok; English messages; no Co-Authored-By.

## Live facts (Teams page, 2026-12-04, read only)

- Avatar `#idna-me-control-avatar-trigger` (aria-label «Ваш профиль, состояние Доступен » — note the trailing space) → `[data-tid="set-presence-status-menu-item"]` → submenu with `[role="menuitemradio"]` items (`aria-checked="false"` on all while the status is automatic) and `[data-tid="set-availability-duration"]`. DOM `.click()` opens each, in a hidden window too.
- Duration panel `[data-tid="me-control-set-availability"]`: status combobox `#set-availability-choose-availability-dropdown` (a button; its open listbox is the element named by its `aria-controls` while expanded) with options in this order: Доступен, Занят, Не беспокоить, Скоро вернусь, Нет на месте, Не в сети — so BeRightBack = 3, Away = 4, Offline = 5. «Reset after» combobox `#set-availability-clear-availability-after-dropdown` (default «Сегодня»), options: 30 минут, 1 час, 2 часа, Сегодня (3), Эта неделя, Настраиваемое (`[data-tid="me-control-set-availability-menu-item-custom"]`).
- Custom shows a date input (today by default) and a native `select[data-tid="custom-expiry-time-picker"]`: 48 half-hour slots of that day, `value` = epoch ms, past ones `disabled`.
- Done: `#me-control-set-availability-update-availability-button`. Escape four times closes everything.

## Review Focus

1. A window crossing midnight, seen before and after midnight → two pieces with different keys; before midnight it ends at midnight («Сегодня»), after midnight at its `to` (Task 1 tests).
2. The PC switched on at 08:40 inside 19:00–09:00 while the user works → no Offline (Task 1 `startedAgo` + Task 4 gate test by hand).
3. A window end not on a half hour (14:10) → the 14:30 slot; an end after the day's last slot (23:45) → «Сегодня» (Task 3 live check, in-page choice).
4. A status the user forced (aria-checked radio) or a meeting → left alone, no retry storm (Task 3 'manual', Task 4 gate).
5. A permanent failure (a moved selector) → one card per Soroka version and failing step, not one a day (Task 4 live check with a broken selector).

---

### Task 1: The window in force (pure)

**Files:**
- Create: `src/schedule.ts`
- Modify: `src/filters.ts:24-30` (`quiet()` uses `inRange`)
- Test: `test/schedule.test.ts`

**Interfaces:**
- Produces:
  - `export type StatusCategory = 'BeRightBack' | 'Away' | 'Offline'`
  - `export type Piece = { name: 'lunch' | 'offWork'; status: StatusCategory; start: Date; end: Date; key: string }`
  - `export const inRange = (a: string, b: string, now: string): boolean` — `a`/`b`/`now` are `HH:MM`; empty or equal ends → false; crossing midnight when `a > b`.
  - `export function statusWindow(s: { lunchFrom: string; lunchTo: string; lunchStatus: string; offWorkFrom: string; offWorkTo: string; offWorkStatus: string }, now: Date): Piece | null` — lunch is looked at first.
  - `export const autoStatus = (label: string): boolean` — the avatar label ends in Available or Away in ru/uk/en.

- [ ] **Step 1: Write the failing tests** in `test/schedule.test.ts` (local time `new Date(2026, 11, 4, h, m)`):

```ts
const S = { lunchFrom: '13:00', lunchTo: '14:00', lunchStatus: 'BeRightBack', offWorkFrom: '19:00', offWorkTo: '09:00', offWorkStatus: 'Offline' };
const at = (h: number, m = 0, d = 4) => new Date(2026, 11, d, h, m);
test('inRange: plain, across midnight, off', () => {
  expect(inRange('13:00', '14:00', '13:30')).toBe(true);
  expect(inRange('13:00', '14:00', '14:00')).toBe(false);
  expect(inRange('19:00', '09:00', '23:59')).toBe(true);
  expect(inRange('19:00', '09:00', '08:59')).toBe(true);
  expect(inRange('19:00', '09:00', '12:00')).toBe(false);
  expect(inRange('13:00', '13:00', '13:00')).toBe(false);
  expect(inRange('', '14:00', '13:30')).toBe(false);
});
test('lunch: one piece, ends at its end', () => {
  const p = statusWindow(S, at(13, 20))!;
  expect([p.name, p.status, p.start.getTime(), p.end.getTime()]).toEqual(['lunch', 'BeRightBack', at(13).getTime(), at(14).getTime()]);
});
test('after work before midnight ends at midnight, after midnight at its end, with different keys', () => {
  const eve = statusWindow(S, at(20))!, morn = statusWindow(S, at(1, 0, 5))!;
  expect([eve.start.getTime(), eve.end.getTime()]).toEqual([at(19).getTime(), at(0, 0, 5).getTime()]);
  expect([morn.start.getTime(), morn.end.getTime()]).toEqual([at(0, 0, 5).getTime(), at(9, 0, 5).getTime()]);
  expect(eve.key).not.toBe(morn.key);
  expect(statusWindow(S, at(20, 30))!.key).toBe(eve.key); // the same piece a minute later
});
test('off: status empty, times empty or equal, outside', () => {
  expect(statusWindow({ ...S, lunchStatus: '' }, at(13, 20))).toBeNull();
  expect(statusWindow({ ...S, lunchFrom: '' }, at(13, 20))).toBeNull();
  expect(statusWindow(S, at(15))).toBeNull();
});
test('autoStatus: Available or Away only, the label as Teams writes it', () => {
  expect(autoStatus('Ваш профиль, состояние Доступен ')).toBe(true);
  expect(autoStatus('Ваш профиль, состояние Нет на месте')).toBe(true);
  expect(autoStatus('Your profile, status Available')).toBe(true);
  expect(autoStatus('Ваш профіль, стан Немає на місці')).toBe(true);
  for (const s of ['Не беспокоить', 'Занят', 'На собрании', 'Говорю по телефону', 'Скоро вернусь', 'Не в сети', 'Недоступен', ''])
    expect(autoStatus(`Ваш профиль, состояние ${s}`)).toBe(false);
});
```

- [ ] **Step 2: Run** `npx vitest run test/schedule.test.ts` — Expected: FAIL, cannot resolve `../src/schedule`.
- [ ] **Step 3: Implement `src/schedule.ts`** with the signatures above. `key` = `` `${name}|${local YYYY-MM-DD HH:MM of start}` ``. `autoStatus` matches the label's last words after trimming (`/(?:^|[\s,])(доступен|доступний|available|нет на месте|немає на місці|away)$/i`), so «Недоступен» does not count. Then make `quiet()` in `src/filters.ts` call `inRange(a, b, hhmm())` instead of its own test (same behaviour).
- [ ] **Step 4: Run** `npx vitest run` — Expected: all PASS (the existing suites too).
- [ ] **Step 5: Stage** `src/schedule.ts src/filters.ts test/schedule.test.ts`; commit after the user's ok: `Status schedule: the window in force, as a pure function`.

### Task 2: The settings and their row

**Files:**
- Modify: `src/shared/settings.ts:19` (`time(text, d = '')`), `:75` (six keys after `presence`)
- Create: `web/settings/rows/StatusSchedule.vue`
- Modify: `web/settings/sections.ts:8,11`, `web/settings/App.vue:13,23`, `src/i18n.ts` (after `set.presenceNote`, `:389`)
- Test: `test/settings.test.ts:13-19,28-39`, `test/ui/fixture.json:37`, `test/ui/settings.cjs`

**Interfaces:**
- Consumes: `StatusCategory` (Task 1) — the choice values are exactly these.
- Produces: settings keys `lunchFrom`, `lunchTo`, `lunchStatus`, `offWorkFrom`, `offWorkTo`, `offWorkStatus`.

- [ ] **Step 1: Write the failing tests.** In `test/settings.test.ts` add to the defaults object `lunchFrom: '13:00', lunchTo: '14:00', lunchStatus: '', offWorkFrom: '19:00', offWorkTo: '09:00', offWorkStatus: ''`, and:

```ts
expect(choices('lunchStatus')).toEqual(['', 'BeRightBack', 'Away', 'Offline']);
expect(choices('offWorkStatus')).toEqual(['', 'BeRightBack', 'Away', 'Offline']);
```

In `test/ui/fixture.json` add the six keys with the defaults after `"presence"`. In `test/ui/settings.cjs` add one check in the style of `:161`: the general section has a row with 4 `input[type=time]` named after the four time keys and 2 `select`s named `lunchStatus`, `offWorkStatus`, each with 4 options.
- [ ] **Step 2: Run** `npx vitest run test/settings.test.ts` — Expected: FAIL on the defaults and the choices.
- [ ] **Step 3: Implement.**
  - Schema: `lunchFrom: time(T, '13:00')`, `lunchTo: time(T, '14:00')`, `lunchStatus: choice(STATUS, '', T)`, `offWorkFrom: time(T, '19:00')`, `offWorkTo: time(T, '09:00')`, `offWorkStatus: choice(STATUS, '', T)`, with `T = { name: 'set.statusSchedule', note: 'set.statusScheduleNote' }` and `STATUS = [{ value: '', key: 'set.status.none' }, ...keys('set.status.', ['BeRightBack', 'Away', 'Offline'] as const)]`.
  - Row `StatusSchedule.vue`, modelled on `rows/QuietHours.vue`: one `Row` with the name and note, two lines «{set.lunch}: [from]–[to] [select]» and «{set.offWork}: …»; the selects list `SCHEMA.lunchStatus.choices` with `t(c.key)`; every element has `name` = its key and uses `useField`.
  - `sections.ts`: `'statusSchedule'` in `Custom`; the general row list becomes `'links', 'officeMenu', 'presence', { custom: 'statusSchedule' }, 'jiraUrl', …`. `App.vue`: `statusSchedule: StatusSchedule` in `CUSTOM`.
  - i18n (uk, en, ru):
    - `set.statusSchedule`: «Статус за розкладом» / "Status by schedule" / «Статус по расписанию»
    - `set.statusScheduleNote`: «На цей час Сорока ставить статус у Teams сама, до кінця проміжку. Teams сам поверне звичайний статус — навіть якщо комп’ютер вимкнено. Кінець Teams бере з кроком пів години (14:10 → 14:30); після роботи статус тримається до півночі й ставиться знову після неї, якщо комп’ютер увімкнено. Наради, дзвінки й статус, вибраний вручну, Сорока не чіпає.» / "For these hours Soroka sets your status in Teams itself, until the hours end. Teams brings your usual status back on its own, even with the computer off. Teams takes the end in half hours (14:10 → 14:30); after work the status holds to midnight and is set again after it if the computer is on. Meetings, calls and a status you picked yourself stay as they are." / «На это время Сорока ставит статус в Teams сама, до конца промежутка. Teams сам вернёт обычный статус — даже если компьютер выключен. Конец Teams берёт с шагом полчаса (14:10 → 14:30); после работы статус держится до полуночи и ставится снова после неё, если компьютер включён. Совещания, звонки и статус, выбранный вручную, Сорока не трогает.»
    - `set.lunch`: «Обід» / "Lunch" / «Обед»; `set.offWork`: «Після роботи» / "After work" / «После работы»
    - `set.status.none`: «—» ×3; `set.status.BeRightBack`: «Скоро повернуся» / "Be right back" / «Скоро вернусь»; `set.status.Away`: «Немає на місці» / "Appear away" / «Нет на месте»; `set.status.Offline`: «Не в мережі» / "Appear offline" / «Не в сети»
- [ ] **Step 4: Run** `npx vitest run` and `npm run check` and `npm run test:ui` — Expected: all PASS (164 + the new check).
- [ ] **Step 5: Stage**; commit after the user's ok: `Status schedule: lunch and after-work windows in the settings`.

### Task 3: Setting the status through Teams' Duration panel

**Files:**
- Create: `src/statusPage.ts` (no imports, as `src/storePage.ts`: run inside the Teams page by `teams.ts`, or by a harness over DevTools)
- Modify: `src/teams.ts` (after `myStatus`, `:298`)

**Interfaces:**
- Consumes: `StatusCategory` (Task 1).
- Produces:
  - `export const statusPage = async (a: { index: number; endMs: number }): Promise<'set' | 'manual' | { missing: string }>` in `src/statusPage.ts`; `<missing>` one of `avatar`, `status menu`, `duration`, `status list`, `reset list`, `time slot`, `done`.
  - `export async function setStatusUntil(status: StatusCategory, end: Date): Promise<'set' | 'manual'>` in `src/teams.ts` — `run(statusPage, { index, endMs })`; `{ missing }` becomes `fail(502, '<missing> not found in Teams')`; Escape four times in `finally` (`press('Escape')`).

- [ ] **Step 1: Write the live check first** (no unit test can reach Teams' page): `scratchpad/status/set.mjs`, which `require`s `dist/statusPage.js` and evaluates `(${statusPage})(${JSON.stringify(arg)})` in the Teams page over port 9335 with BeRightBack (index 3) until the next half hour, then reads the avatar label and opens the status submenu to read which radio is `aria-checked`. Run it after `npx tsc` — Expected: FAIL (`dist/statusPage.js` does not exist).
- [ ] **Step 2: Implement** `statusPage`: polling up to 20 × 100 ms for each element, as `teamsCalls.callPress` does: avatar → status menu item → if any `[role="menuitemradio"][aria-checked="true"]` return `'manual'` → Duration → status combobox, click option `index` of the listbox named by its `aria-controls` → «reset after» combobox: if (after clicking Custom) a slot of `custom-expiry-time-picker` exists with `!disabled && Number(value) >= endMs`, set the select's `value` to the first such and dispatch a bubbling `change`; otherwise (end at or after the next midnight, or past the last slot) reopen the combobox and pick option 3 («Сегодня») → click Done → `'set'`. Then `setStatusUntil` with index from `{ BeRightBack: 3, Away: 4, Offline: 5 }`.
- [ ] **Step 3: Run the live check with the user's ok** (it sets their real status for minutes): Expected — the avatar reads «Скоро вернусь»; the BeRightBack radio is `aria-checked="true"` (if not, drop the `'manual'` branch and write that in the spec's known limit); the next run of the script returns `'manual'`; at the slot time the status goes back to automatic with the dev Soroka closed. Then once with Offline and an end of 23:45 → «Сегодня» picked.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit -p .` — Expected: PASS, no type errors.
- [ ] **Step 5: Stage**; commit after the user's ok: `Teams: set a status until a time through Teams' Duration panel`.

### Task 4: The schedule at work

**Files:**
- Modify: `src/presence.ts`, `src/base.ts:76` (state `statusSet: [] as string[]`, `statusWarned: ''`), `src/i18n.ts` (two toast texts)

**Interfaces:**
- Consumes: `statusWindow`, `autoStatus`, `Piece` (Task 1); `setStatusUntil` (Task 3); `myStatus`, `serial`, `windowInUse`, `teamsWin`, `status`, `quiet`, `toast`, `state`, `saveState`.

- [ ] **Step 1: Write the live check first:** with the dev Soroka, `lunchStatus = 'BeRightBack'` and a lunch window starting at the next minute and ending at the next half hour, the window hidden. Expected now: nothing happens (FAIL).
- [ ] **Step 2: Implement** in the presence timer, every minute:
  - `piece = statusWindow(settings, new Date())`; no nudge while `piece` is not null.
  - Apply when all hold: `!state.statusSet.includes(piece.key)`; `status === 'ready'`; `Date.now() - piece.start.getTime() <= 30 * 60_000 || idle !== 'active'`; `!windowInUse() || (!teamsWin.isFocused() && idle !== 'active')` (`idle = powerMonitor.getSystemIdleState(60)`).
  - In `serial()`: `autoStatus(await myStatus())` or return (the next minute looks again); mark the key (keep the last 6, `saveState()`); `await setStatusUntil(piece.status, piece.end)`; log `status: <status> until HH:MM (set|manual)`.
  - On a throw: log it; up to 3 tries per key (a counter in memory, the key unmarked between tries); after the third the key stays marked, and if `state.statusWarned !== ` `${app.getVersion()}|${step}` and `!quiet()`, one card `{ title: t('toast.statusFailed'), message: t('toast.statusFailedText', { step }), tone: 'error' }` and the flag set.
  - i18n: `toast.statusFailed`: «Статус за розкладом не поставився» / "The scheduled status was not set" / «Статус по расписанию не поставился»; `toast.statusFailedText`: «Teams змінив меню ({step}). Статус лишився, як був.» / "Teams changed its menu ({step}). Your status stays as it was." / «Teams изменил меню ({step}). Статус остался как был.»
- [ ] **Step 3: Run the live check** — Expected: within 2 minutes of the window's start the status reads «Скоро вернусь», the log has one `status:` line; a status changed by hand in Teams during the window stays; with the Duration data-tid changed in `dist/statusPage.js` (a throwaway edit, rebuilt after), three tries, one card, and none after a Soroka restart in the same version.
- [ ] **Step 4: Run** `npx vitest run`, `npm run check`, `npm run test:ui` — Expected: all PASS.
- [ ] **Step 5: Stage**; commit after the user's ok: `Status schedule: set the status at a window's start, leave the user's own alone`.
