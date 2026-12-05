# Status schedule by days Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the two fixed schedule windows become a list of windows, each with its days, times and status (now also «Не турбувати»), and «Статус у Teams» gets days on which Soroka touches the status at all.

**Architecture:** two new setting kinds (`windows`, `days`) in the schema with full checks and a migration from the six old keys; `schedule.ts` finds the window piece in force from the list by weekday; `presence.ts` nudges only on the ticked days; the settings page draws the list (`StatusSchedule.vue`) and the presence row with days (`Presence.vue`), both through one day-toggle component (`Days.vue`).

**Tech Stack:** Electron 45, TypeScript 7, Vue 3.5 + Vite 8, vitest 5; the page checks in `test/ui/settings.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-05-status-schedule-days-design.md` (on top of `2026-12-04-status-schedule-design.md`)

## Global Constraints

- Weekdays are JavaScript's: 0 = Sunday … 6 = Saturday; no repeats; the page shows them Monday first.
- At most 10 windows; a window is exactly `{ days, from, to, status }`; times `HH:MM` or `''`; status `''` | `BeRightBack` | `Away` | `Offline` | `DoNotDisturb`.
- Defaults: windows 13:00–14:00 and 19:00–09:00, status `''`, Mon–Fri; `presenceDays` Mon–Fri.
- Old settings (`lunchFrom … offWorkStatus`) migrate to two windows with all seven days; the six keys are dropped.
- A window belongs to the day it starts; `from === to` is 24 hours from `from`; empty time or status `''` is off; the upper window wins.
- A piece's key is `<from>-<to> <status>|<YYYY-MM-DD> <HH:MM>` of the piece's start.
- Teams' Duration status list (seen live 2026-12-04): Доступен, Занят, Не беспокоить, Скоро вернусь, Нет на месте, Не в сети → DoNotDisturb = 2.
- `src/shared/settings.ts` and `src/schedule.ts` take type imports only; no runtime imports.
- Texts in uk, en, ru; commits only after the user's ok, English messages, no Co-Authored-By.

## Review Focus

1. A window past midnight seen the next morning on a day not ticked (Fri 18:01–09:01 at Sat 01:00 → in force; at Sat 19:00 → none) — Task 1 test `days: a window belongs to the day it starts`.
2. A settings.json from 0.34.0 (all six old keys, some changed) and one that already has `statusWindows` — Task 1 test `migrate: old windows become two, every day`.
3. A list sent by the page or the local API with junk (11 windows, day 7, a repeated day, a fifth field, `'Busy'`, a string, `null` in the list) — refused, nothing saved — Task 1 test `validate: windows and days`.
4. A window above the one in force removed mid-way → the same key, no second set — Task 1 test `key: by the window, not its place`.
5. The page while a list is refused or being edited: the 3 s status refresh does not wipe the row as typed; Sunday toggled saves `0` — Task 2 page checks `statusDays`, `statusRefused`.

---

### Task 1: The windows, the days and the checks in the main process

**Files:**
- Modify: `src/shared/settings.ts` (kinds, `STATUS`, `statusWindows`, `presenceDays`, `Settings`, `validate`, `migrate`; remove the six old keys)
- Modify: `src/schedule.ts` (`statusWindow` over the list; types from settings)
- Modify: `src/presence.ts` (the list; the nudge by days; header comment)
- Modify: `src/teams.ts:303` (`STATUS_AT` gets `DoNotDisturb: 2`)
- Modify: `test/ui/fixture.json` (the six keys → `statusWindows`, `presenceDays` at their defaults)
- Test: `test/schedule.test.ts`, `test/settings.test.ts`

**Interfaces:**
- Produces (in `src/shared/settings.ts`): `export type StatusCategory = 'BeRightBack' | 'Away' | 'Offline' | 'DoNotDisturb'`; `export type StatusWindow = { days: number[]; from: string; to: string; status: '' | StatusCategory }`; `Entry` gains `{ kind: 'windows'; default: StatusWindow[]; text: Text; ai?: Ai }` and `{ kind: 'days'; default: number[]; text: Text; ai?: Ai }`; `Settings[K]` is `boolean` for switch, `StatusWindow[]` for windows, `number[]` for days, `string` otherwise; `export type ScalarKey` = the keys whose value is `string | boolean`; `export const WINDOWS_MAX = 10`.
- Produces (in `src/schedule.ts`): `Piece = { status: StatusCategory; start: Date; end: Date; key: string }` (no `name`); `statusWindow(windows: readonly StatusWindow[], now: Date): Piece | null`; re-exports `type StatusCategory`; `inRange`, `due`, `holdNudge`, `autoStatus` unchanged.

- [ ] **Step 1: Write the failing tests**

In `test/schedule.test.ts` replace the old fixture `S` and the tests that use it (`lunch…`, `after work…`, `off…`, and the `due`/`holdNudge` setup) with a list, keeping `inRange`, `autoStatus`, `due`, `holdNudge` assertions as they are:

```ts
const W = (days: number[], from: string, to: string, status: StatusWindow['status']): StatusWindow => ({ days, from, to, status });
const WEEK = [1, 2, 3, 4, 5];
const LIST = [W(WEEK, '13:00', '14:00', 'BeRightBack'), W(WEEK, '19:00', '09:00', 'Offline')];
const at = (h: number, m = 0, d = 4) => new Date(2026, 11, d, h, m); // 2026-12-04 is a Friday, 05 Sat, 07 Mon

test('a window on its days only', () => {
  expect(statusWindow(LIST, at(13, 20))!.status).toBe('BeRightBack');
  expect(statusWindow(LIST, at(13, 20, 5))).toBeNull(); // Saturday not ticked
});
test('days: a window belongs to the day it starts', () => {
  const fri = statusWindow(LIST, at(20)), sat = statusWindow(LIST, at(1, 0, 5));
  expect([fri!.start, fri!.end].map(d => d.getTime())).toEqual([at(19), at(0, 0, 5)].map(d => d.getTime()));
  expect([sat!.start, sat!.end].map(d => d.getTime())).toEqual([at(0, 0, 5), at(9, 0, 5)].map(d => d.getTime()));
  expect(statusWindow(LIST, at(19, 30, 5))).toBeNull(); // Saturday evening: no window of its own
  expect(statusWindow(LIST, at(1, 0, 7))).toBeNull(); // Monday 01:00: Sunday's evening, not ticked
});
test('a whole day: from === to', () => {
  const sat = [W([6], '00:00', '00:00', 'DoNotDisturb')];
  expect([statusWindow(sat, at(0, 0, 5))!.start, statusWindow(sat, at(23, 59, 5))!.end].map(d => d.getTime())).toEqual([at(0, 0, 5), at(0, 0, 6)].map(d => d.getTime()));
  const nine = [W([5], '09:00', '09:00', 'Away')];
  expect(statusWindow(nine, at(8, 59))).toBeNull(); // Friday before 09:00: Thursday's day, not ticked
  expect(statusWindow(nine, at(8, 59, 5))!.end.getTime()).toBe(at(9, 0, 5).getTime());
});
test('off: empty time, status none; the upper window wins', () => {
  expect(statusWindow([W(WEEK, '', '14:00', 'Away')], at(13, 20))).toBeNull();
  expect(statusWindow([W(WEEK, '13:00', '14:00', '')], at(13, 20))).toBeNull();
  expect(statusWindow([W(WEEK, '12:00', '15:00', 'Away'), LIST[0]], at(13, 20))!.status).toBe('Away');
});
test('key: by the window, not its place', () => {
  const k = statusWindow([LIST[1]], at(20))!.key;
  expect(statusWindow([W(WEEK, '12:00', '12:30', 'Away'), LIST[1]], at(20))!.key).toBe(k);
  expect(statusWindow([W(WEEK, '19:00', '10:00', 'Offline')], at(20))!.key).not.toBe(k);
  expect(k).toBe('19:00-09:00 Offline|2026-12-04 19:00');
});
```

In `test/settings.test.ts`: the defaults test gets `statusWindows: [{ days: [1, 2, 3, 4, 5], from: '13:00', to: '14:00', status: '' }, { days: [1, 2, 3, 4, 5], from: '19:00', to: '09:00', status: '' }], presenceDays: [1, 2, 3, 4, 5]` in place of the six keys; the two `lunchStatus`/`offWorkStatus` choice lines go; and:

```ts
test('validate: windows and days', () => {
  const ok = { days: [0, 6], from: '00:00', to: '00:00', status: 'DoNotDisturb' };
  expect(validate('statusWindows', [ok], ctx)).toBe(true);
  expect(validate('statusWindows', [], ctx)).toBe(true);
  expect(validate('statusWindows', [{ ...ok, from: '' }], ctx)).toBe(true);
  expect(validate('statusWindows', Array(11).fill(ok), ctx)).toBe(false);
  for (const bad of [{ ...ok, days: [7] }, { ...ok, days: [1, 1] }, { ...ok, days: [1.5] }, { ...ok, from: '24:00' }, { ...ok, status: 'Busy' },
    { ...ok, extra: 1 }, { days: [1], from: '', to: '' }, null, 'x']) expect(validate('statusWindows', [bad], ctx)).toBe(false);
  expect(validate('statusWindows', 'x', ctx)).toBe(false);
  expect(validate('presenceDays', [], ctx)).toBe(true);
  expect(validate('presenceDays', [0, 1, 2, 3, 4, 5, 6], ctx)).toBe(true);
  for (const bad of [[7], [-1], [2, 2], ['1'], 'x', null]) expect(validate('presenceDays', bad, ctx)).toBe(false);
});
test('migrate: old windows become two, every day', () => {
  const s = migrate({ lunchFrom: '12:00', lunchTo: '13:00', lunchStatus: 'Away', offWorkFrom: '18:01', offWorkTo: '09:01', offWorkStatus: 'Offline' });
  const all = [0, 1, 2, 3, 4, 5, 6];
  expect(s.statusWindows).toEqual([{ days: all, from: '12:00', to: '13:00', status: 'Away' }, { days: all, from: '18:01', to: '09:01', status: 'Offline' }]);
  expect('lunchFrom' in s || 'offWorkStatus' in s).toBe(false);
  expect(migrate({ lunchStatus: 'Away' }).statusWindows[1]).toEqual({ days: all, from: '19:00', to: '09:00', status: '' }); // the rest from the old defaults
  expect(migrate({ statusWindows: [], lunchStatus: 'Away' }).statusWindows).toEqual([]); // already new: kept, old keys dropped
  expect(migrate({}).statusWindows).toEqual(DEFAULTS.statusWindows);
  expect(migrate({}).presenceDays).toEqual([1, 2, 3, 4, 5]);
});
```

The existing `migrate keeps what today keeps` loop over `DEFAULTS` stays.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/schedule.test.ts test/settings.test.ts`
Expected: FAIL — `statusWindow` takes the old settings object; `statusWindows`/`presenceDays` unknown.

- [ ] **Step 3: Implement**

- `settings.ts`: `STATUS` gets `'DoNotDisturb'`; `statusWindows` and `presenceDays` take the schedule's texts (`SCHEDULE`) and `{ name: 'set.presenceDays' }`; place `statusWindows` where `lunchFrom` was and `presenceDays` right after `presence`. `validate`: a `days` value is an array of distinct integers 0–6; a `windows` value is an array of at most `WINDOWS_MAX` plain objects whose own keys are exactly `days, from, to, status`, each checked as `days`, `time` and the `STATUS` choice. `migrate`: if `raw` has none of `statusWindows` but any old key, build the two windows from `{ lunchFrom: '13:00', lunchTo: '14:00', lunchStatus: '', offWorkFrom: '19:00', offWorkTo: '09:00', offWorkStatus: '', ...raw }` with days `[0…6]`; then delete the six old keys from the result in every case. Never mutate a default array in place (DEFAULTS' arrays may be the live value).
- `schedule.ts`: per window, the start day is today if `now >= from` and (the window crosses midnight, is a whole day, or `now < to`), else yesterday if it crosses midnight and `now < to`, else none; a window crosses midnight when `from > to`, or when `from === to` and `from !== '00:00'`; the window is in force only if its start day's weekday is in `days`; its end is `to` on the start day, or the next day when it crosses midnight or is a whole day; the piece is that span cut to today (start at most today's midnight, end at most the next midnight). First window in force wins. Key as in Global Constraints.
- `presence.ts`: `statusWindow(settings.statusWindows, now)`; the nudge returns early when `!settings.presenceDays.includes(now.getDay())` (both presence modes); the header names `statusWindows`/`presenceDays`.
- `teams.ts`: `STATUS_AT` gets `DoNotDisturb: 2`.
- `test/ui/fixture.json`: the six keys → `statusWindows` and `presenceDays` at their defaults.

- [ ] **Step 4: Run the tests and the main-process types**

Run: `npx vitest run && npx tsc --noEmit -p .`
Expected: all tests PASS (the old 20 minus the replaced ones, plus the new); tsc prints nothing.

### Task 2: The settings page — windows list, presence days

**Files:**
- Create: `web/settings/rows/Days.vue`, `web/settings/rows/Presence.vue`
- Modify: `web/settings/rows/StatusSchedule.vue`, `web/settings/store.ts` (`useField(key: ScalarKey)`), `web/settings/SettingRow.vue` (`k: ScalarKey`), `web/settings/sections.ts` (`SectionRow` over `ScalarKey`; `'presence'` → `{ custom: 'presence' }`, `Custom` gains `'presence'`), `web/settings/App.vue` (`CUSTOM.presence`), `src/i18n.ts`
- Test: `test/ui/settings.cjs` (`statusSchedule` rewritten; `poorNetVideo`'s "after" anchor becomes the schedule row; new `statusDays`, `statusRefused`, `presenceDays`)

**Interfaces:**
- Consumes: `StatusWindow`, `ScalarKey`, `WINDOWS_MAX`, `SCHEMA.statusWindows.text`, `SCHEMA.presence` from Task 1; `save(patch, field?)`, `state.shown`, `state.settings` from `store.ts`; `locale()` from `web/shared/i18n.ts`.
- Produces: `Days.vue` — `v-model` of `number[]` (props `modelValue: number[]`, `label: string`; emits `update:modelValue` with the days sorted ascending); seven `<button type="button" aria-pressed data-day="<0-6>">` Monday first, labels from `Intl.DateTimeFormat(locale(), { weekday: 'short' })`, first letter upper-case, in a `role="group"` with `aria-label`.
- Field names the checks use: `statusWindows.<i>.from`, `statusWindows.<i>.to`, `statusWindows.<i>.status`; the remove button `aria-label` = `t('set.windowRemove')`; the add button's text `t('set.windowAdd')`; presence days in a group labelled `t('set.presenceDays')`.

- [ ] **Step 1: Write the failing page checks** in `test/ui/settings.cjs`:

- `statusSchedule`: on load two lines with `13:00/14:00` and `19:00/09:00`, five options in each status select, Mon–Fri pressed and Sat/Sun not; «+ вікно» adds a third line and saves a list of 3; «✕» on it saves a list of 2; picking `Away` on line 0 saves `statusWindows[0].status === 'Away'`.
- `statusDays`: clicking Sunday (`[data-day="0"]`) on line 0 saves `days` `[0,1,2,3,4,5]`; at 10 lines the add button is gone (load with 10 windows via the hash override).
- `statusRefused`: with the stub refusing (`settings:set` throws for a list whose window has `from === '13:13'`, added to `stub-preload.cjs` only if it has no refusal hook already) a typed `13:13` stays in the field, marked `aria-invalid`, after a 3.5 s refresh.
- `presenceDays`: the presence row shows its select (`[name="presence"]`) and Mon–Fri pressed; clicking Saturday saves `presenceDays` `[1,2,3,4,5,6]`.
- `poorNetVideo`: "after the status schedule" now anchors on `[name="statusWindows.1.status"]`.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run test:ui`
Expected: the new and rewritten checks FAIL (no such fields); the rest PASS.

- [ ] **Step 3: Implement**

- `Days.vue` as in Interfaces; buttons styled as small toggles (`aria-pressed="true"` filled with `--accent`), no new CSS file.
- `StatusSchedule.vue`: a local copy of `state.settings.statusWindows` (deep copy), refilled on every `state.shown` round unless focus is inside the row or the last save of the list was refused (then kept as typed until a save succeeds); each line: `Days`, from, to, status select (the `STATUS` choices, `t(c.key)`), «✕»; under the list «+ вікно» while fewer than `WINDOWS_MAX` (a new line: Mon–Fri, empty times, status `''`). Every change (a field's `change`, a toggle, add, remove) saves the whole list with `save({ statusWindows })`; refused → `aria-invalid="true"` on the line's inputs. Same `Row … tall` with the short and full notes. If a line does not fit the column, the day toggles go on their own line above the times.
- `Presence.vue`: one `Row` with the presence select (through `useField('presence')`, as `SettingRow` draws a choice) and `Days` bound to `presenceDays`, saved with `save({ presenceDays })`; note as the schema's.
- `store.ts`: `useField(key: ScalarKey)`.
- `sections.ts`, `App.vue`: the presence row is the custom `presence`.
- `src/i18n.ts`: remove `set.lunch`, `set.offWork`; add and change exactly:

```ts
'set.status.DoNotDisturb': ['Не турбувати', 'Do not disturb', 'Не беспокоить'],
'set.windowAdd': ['+ вікно', '+ window', '+ окно'],
'set.windowRemove': ['Прибрати вікно', 'Remove the window', 'Убрать окно'],
'set.presenceDays': ['Дні', 'Days', 'Дни'],
'set.statusScheduleShort': ['Статус на ці дні й години; наприкінці Teams сам поверне звичайний, навіть із вимкненим комп’ютером.', 'The status for these days and hours; at the end Teams brings the usual one back itself, even with the computer off.', 'Статус на эти дни и часы; в конце Teams сам вернёт обычный, даже с выключенным компьютером.'],
'set.statusScheduleNote': ['У позначені дні на цей час Сорока ставить статус у Teams сама, до кінця проміжку. Teams сам поверне звичайний статус — навіть якщо комп’ютер вимкнено. Кінець Teams бере з кроком пів години (14:10 → 14:30). Проміжок через північ належить дню, коли починається: до півночі статус тримається, після неї ставиться знову, якщо комп’ютер увімкнено. 00:00–00:00 — увесь день. Де проміжки перетинаються, діє вищий. Наради, дзвінки, «Зайнятий», «Не турбувати» й інші статуси, крім «Доступний» і «Немає на місці», Сорока не чіпає.', 'On the days ticked, for these hours Soroka sets your status in Teams itself, until the hours end. Teams brings your usual status back on its own, even with the computer off. Teams takes the end in half hours (14:10 → 14:30). Hours past midnight belong to the day they start on: the status holds to midnight and is set again after it if the computer is on. 00:00–00:00 is the whole day. Where hours overlap, the upper line wins. Meetings, calls, Busy, Do not disturb and any status but Available and Away stay as they are.', 'В отмеченные дни на это время Сорока ставит статус в Teams сама, до конца промежутка. Teams сам вернёт обычный статус — даже если компьютер выключен. Конец Teams берёт с шагом полчаса (14:10 → 14:30). Промежуток через полночь относится к дню, когда начинается: до полуночи статус держится, после неё ставится снова, если компьютер включён. 00:00–00:00 — весь день. Где промежутки пересекаются, действует верхний. Совещания, звонки, «Занят», «Не беспокоить» и другие статусы, кроме «Доступен» и «Нет на месте», Сорока не трогает.'],
```

  and `set.presenceNote` gets, at its end: uk ` У непозначені дні Сорока статус не чіпає.`, en ` On days not ticked Soroka leaves your status to Teams.`, ru ` В неотмеченные дни Сорока статус не трогает.`

- [ ] **Step 4: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: tsc silent; vitest all pass; vue-check 0 errors; `all passed` / `every page passed`; in-page functions 58, 0 problems.

- [ ] **Step 5: A picture for the user** — the General section of the settings page at the app's width (from the built page under the UI stand-in), as a PNG in the session scratchpad; the user sees it before any commit.

### Task 3: Live — «Не турбувати» from a window, days kept

**Files:** none (scripts in the session scratchpad only).

- [ ] **Step 1:** With the user's ok, the installed Soroka closed and Soroka from source started with DevTools on 9335 (never during a call): the settings page shows the user's two windows migrated with all seven days (their settings.json has the old keys) — read from the page, nothing changed.
- [ ] **Step 2:** With the user's ok, add a window for today's weekday, from the next minute + 1 to + 30 minutes, «Не турбувати»; with Teams' window hidden, wait for `status: DoNotDisturb until HH:MM` in `soroka.log` and Teams' avatar reading «Не беспокоить»; then remove the window and reset the status by Teams' own «Сбросить статус» (the user's or by hand in the page with their ok).
Expected: the log line, the avatar label; nothing else changed.
- [ ] **Step 3:** Put the user's own settings back as they were before the test (`settings.json` backup taken in Step 1), restart the installed Soroka.

### Commits (after the user's ok)

1. `Status schedule by days: the design and the plan` — the spec and this plan.
2. `Status schedule: windows of the user's own by days, Do not disturb, and presence by days` — Task 1 and Task 2 together (the page needs Task 1's keys; apart, either commit leaves the settings page broken).
