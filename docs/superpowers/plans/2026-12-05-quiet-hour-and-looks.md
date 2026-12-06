# Quiet hour and looks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** «Тиша на годину» in the tray holds Soroka's cards for an hour and the tooltip says till when; the «Поки було тихо» card gets «📝 Підсумок» (opens «★ Що я пропустив»); the magpie stands in an empty «Відповіді» and an empty «Що я пропустив» / «за сьогодні», Soroka's icon in the guide's head; a right-click in a text field or on selected text gives spelling suggestions, «Додати до словника», cut, copy, paste, with spelling in uk, ru, en.

**Architecture:** the hour is one timestamp in `state` that `quiet()` reads, so everything that already waits for the quiet hours waits for it; its end and whether it runs, for the tray, come from a pure function next to `inRange` in `schedule.ts`. The quiet card's button reuses the message card's action and `showSummary('!')`. The magpie is the empty-screen picture without its bubbles (`icon.ts`), given to the panel's pages through their address as the strip gets its icon. The right-click menu is one `context-menu` handler where every page is created (`session.ts`), its commands sent to the page clicked.

**Tech Stack:** Electron 45, TypeScript 7, Vue 3.5 + Vite 8, vitest 5; the page checks in `test/ui/*.cjs`, screenshots by `test/ui/shots.cjs`, compared by `test/ui/compare.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-05-quiet-hour-and-looks-design.md`

## Global Constraints

- Order: the first of the 2026-12-05 waves (then calls, nest-and-morning, ai-revive); it needs none of them. The calls wave's missed-call card calls the `quiet()` changed here; the nest wave edits `refreshTray` and `web/summary` after this wave's commits.
- Texts in uk, en, ru (`src/i18n.ts`, `[uk, en, ru]`); English for code, comments and commit messages; no Co-Authored-By; version bumps are the user's.
- The repo is public: nothing about the user's employer, internal systems or work processes, never the user's e-mail; no Microsoft API calls; Teams' IndexedDB not touched. Anything that could send goes only to the user's own chat with themselves, and here nothing is sent.
- Nothing here opens a window or takes focus by itself: the magpie is static, the hour opens nothing, the menu comes only on the user's own right-click, and a card's menu leaves the foreground window where it was (Task 6 Step 3).
- `quiet()` by path, not by file: the incoming-call card (`onRing`, `showRing`), the weak-connection card (`popOutCall`), the meeting card (`meetingLook`, calls wave), sign-in (`signin.ts`) and `confirmSend` never ask it; the missed-call card (`missedLook`, calls wave) waits on it, the hour included. The hour never touches Teams' status.
- Never log message texts, words or the e-mail: the hour logs its end time only; spelling logs a session name and language codes only.
- `src/schedule.ts` stays pure (type imports only); `src/icon.ts` stays free of Electron (the build draws the icon with it); `pickPicture()` stays the same byte for byte (Teams' empty screen).
- Files are staged whole, so a task starts only when `git status` shows no uncommitted change from another session or task in the files it touches; never `git add -p`/`-i`, never `git stash`. Two pairs of tasks share a file — Tasks 1 and 3 `src/main.ts`, Tasks 3 and 5 `src/i18n.ts` — so Task 1's commit lands before Task 3 starts, and Task 3's before Task 5 starts. Tasks end staged; each commit names its files (`git commit -m "…" -- <files>`), so another task's staged files stay out of it.
- Commits only after the user's ok, one per feature; a picture before every visual commit. Task 1 is committed on picture A, before its live look (Task 4 Step 2), because Task 3 needs `src/main.ts`: picture A's shots render offscreen at scale 1 (Electron's default), the 28 px icon's softest case. A finding in that live look is fixed in a commit of its own, after the user's ok.
- Live runs only with the user's ok, never during a call; the installed Soroka is quit by the user from the tray and started again after; anything changed for a test is put back.
- Places are named by function or quoted code; the line numbers below are those of 3717e40.

## Review Focus

1. The hour's tray item: each label carries its own action (`startQuietHour`, `endQuietHour`), so a stale «Закінчити годину тиші» clicked after the hour ran out ends nothing — Task 3 code review; the hour running out inside the quiet hours keeps the tooltip's end and turns the item back — test `quietState: …`; `quiet()` true in the hour, false at its end — test `quiet: …` (both Task 3).
2. What never waits for the hour, by path — Task 3 Step 5.
3. The pictures load under the pages' CSP (`img-src data:`); a picture blocked by CSP raises no error — Task 1 checks assert `naturalWidth > 0`.
4. The magpie only over an empty `'!'` or `'*'`: not over one chat's empty period, not over `'+'`, not over an answer, gone at the next run — Task 1 check `calm`.
5. `pickPicture()` byte for byte as before — Task 1 Step 5.
6. Right-click: the command acts on the page clicked and only while it lives (`wc.isDestroyed()`), cut and paste in a field only, the menu in its window at the cursor, the foreground window unchanged by a card's menu, nothing where Teams shows its own — Task 5 code review, Task 6 Step 3.
7. Spelling: the checker and languages as the log shows them, not as assumed; the code comment says only what Task 6 found — Task 6 Step 4.

---

### Task 1: The magpie on empty screens, the icon in the guide

**Files:**
- Modify: `src/icon.ts` (the picture's parts as constants; `magpiePicture`)
- Modify: `src/main.ts:12` (import), `src/main.ts:606` (`openPanel`: `?magpie=`), `src/main.ts:681` (`showSettings`: `?icon=` for the guide)
- Modify: `web/drafts/App.vue`, `web/drafts/drafts.css`, `web/drafts/index.html`; `web/summary/App.vue`, `web/summary/summary.css`, `web/summary/index.html`; `web/guide/App.vue`, `web/guide/index.html`; `web/shared/panel.css`
- Test: `test/ui/lib.cjs` (`load` takes a query), `test/ui/drafts.cjs` (`empty`), `test/ui/summary.cjs` (new `calm`), `test/ui/guide.cjs` (new `icon`), `test/ui/shots.cjs` (drafts `empty`, new summary `calm`), `test/ui/guide.shots.cjs` (`icon` in every state)

**Interfaces:**
- Produces (in `src/icon.ts`): `magpiePicture(): string` — a `data:image/svg+xml;base64,…` URL, cached like `pickPicture`.
- The pages' address: the panel's pages `?magpie=<data URL>`, the guide `?icon=<data URL>`; read as `web/strip/App.vue:10` does: `new URLSearchParams(location.search).get('magpie') ?? undefined`.
- `test/ui/lib.cjs`: `load(at, over, query = {})` — `query` joins the address (`at` and `n` as now).
- `web/summary/App.vue`: `setOut(text: string, nothing = false)` sets the ref `calm` to `nothing`; it is true only from `show()`, for `'!'` or `'*'` with `!r.count` and no question.

- [ ] **Step 0: The design and the plan; the «before»**

On the user's ok: `git add docs/superpowers/specs/2026-12-05-quiet-hour-and-looks-design.md docs/superpowers/plans/2026-12-05-quiet-hour-and-looks.md` and `git commit -m "Quiet hour and looks: the design and the plan" --` the same two files.
Run: `npm run build`, then copy `dist/ui` to `<scratchpad>/look/ui-before`, save `node -e "process.stdout.write(require('./dist/icon.js').pickPicture())" > <scratchpad>/look/pick-before.txt`, and note the counts of `npx vitest run` and `node tools/emit-check.cjs dist dist` (its N).
Expected: the build passes; both are there; vitest 44 passed at 3717e40.

- [ ] **Step 1: Write the failing page checks**

`test/ui/lib.cjs`, `load`:

```js
    async load(at, over, query = {}) { // query: more of the address, as main gives it (magpie, icon)
      await win.loadFile(file, { query: { ...query, ...(at ? { at } : {}), n: String(++loads) }, hash: over ? encodeURIComponent(JSON.stringify(over)) : '' });
```

In `test/ui/drafts.cjs`, `test/ui/summary.cjs` and `test/ui/guide.cjs`, at the top of the checks:

```js
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}`;
// the picture on screen and loaded: a picture the page's CSP blocks is there, with no size
const loaded = sel => `(i => !!i && i.checkVisibility() && i.complete && i.naturalWidth > 0)(document.querySelector(${JSON.stringify(sel)}))`;
```

`drafts.cjs`, `empty` replaced:

```js
  async empty() {
    await load(undefined, { drafts: [] }, { magpie: PIC });
    const none = [await shown(T('drafts.empty')), await shown(T('teams.pickTitle')), await js(loaded('img.magpie'))];
    await load(undefined, undefined, { magpie: PIC });
    const cards = [await shown(T('drafts.empty')), await js(loaded('img.magpie')), await js(`document.querySelectorAll('article').length`)];
    check('empty: no cards — the magpie on watch over the old text; cards hide it', JSON.stringify([none, cards]) === '[[true,true,true],[false,false,4]]',
      JSON.stringify([none, cards]));
  },
```

`summary.cjs`, new:

```js
  async calm() {
    const got = [];
    for (const [chatId, count] of [['!', 0], ['*', 0], ['!', 3], ['c1', 0]]) {
      await load(undefined, { preset: { chatId, result: { text: 'x', count, from: '' } } }, { magpie: PIC });
      got.push([await js(loaded('#out img.magpie')), await seen(T('teams.pickTitle'))]);
    }
    await load(undefined, { preset: { chatId: '!', result: { text: 'x', count: 0, from: '' } } }, { magpie: PIC });
    await click(T('summary.go'));
    await sleep(1200);
    got.push([await js(loaded('#out img.magpie'))]); // the next run's result: gone
    check('calm: the magpie over an empty «what did I miss» or «today» only; gone at the next run',
      JSON.stringify(got) === '[[true,true],[true,true],[false,false],[false,false],[false]]', JSON.stringify(got));
  },
```

`guide.cjs`, new:

```js
  async icon() {
    await load(undefined, guide(), { icon: PIC });
    check('icon: the app\'s icon in the head, loaded', await js(`${loaded('.head img')} && document.querySelector('.head img').getAttribute('src') === ${JSON.stringify(PIC)}`));
  },
```

- [ ] **Step 2: Run them to see them fail**

Run: `npm run test:ui`
Expected: FAIL `empty`, `calm`, `icon` (no such picture); every other check PASS.

- [ ] **Step 3: Implement**

- `src/icon.ts`: cut the template of `pickPicture` into three constants with their text unchanged — `DEFS` (the `<defs>…</defs>`), `BUBBLES` (the two `<rect>`+`<path>` lines of the dots bubble and the two of the incoming message, with the dots), `BIRD` (the `<g transform="translate(28 25)">…</g>`); `pickPicture` joins them back as before (`width="260" height="170"`). New, under it:

```ts
// The magpie alone on its branch, no bubbles, cropped to it: the empty "Replies" and "nothing missed" (main.ts openPanel)
let magpieSvg = '';
export const magpiePicture = () => magpieSvg ||= 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="214" height="118" viewBox="38 44 214 118">
  ${DEFS}
  ${BIRD}
</svg>`).toString('base64');
```

  The `viewBox` holds the branch's round end (x ≈ 39.5), the tail's tip with its rim (x ≈ 249, y ≈ 159) and the head's rim (y ≈ 46); Step 6's pictures confirm nothing is cut.
- `src/main.ts`: `import { pickPicture, magpiePicture } from './icon';`; `openPanel`: `page.webContents.loadFile(built(tab), { query: { magpie: magpiePicture() } }); // the empty screens' magpie (web/drafts, web/summary)`; `showSettings`: `{ query: { ...(at === undefined ? {} : { at: String(at) }), ...(page === 'guide' ? { icon: APP_ICON_URL } : {}) } }`.
- `web/drafts/index.html`, `web/summary/index.html`, `web/guide/index.html`: CSP `default-src 'self'; img-src data:; style-src 'self' 'unsafe-inline'; script-src 'self'` (as `web/strip/index.html`).
- `web/drafts/App.vue`: `const magpie = new URLSearchParams(location.search).get('magpie') ?? undefined;` and the empty line becomes `<p class="empty" id="empty" :hidden="…as now…"><img v-if="magpie" class="magpie" :src="magpie" alt=""><b>{{ t('teams.pickTitle') }}</b>{{ t('drafts.empty') }}</p>`; `drafts.css`: `.empty b` a block line in the text's own colour, the old text muted under it.
- `web/summary/App.vue`: `magpie` as above; `const calm = ref(false)`; `setOut(text, nothing = false)` sets `calm.value = nothing` (every other caller passes none: false), and `showTalk()` sets it false too (a talk is never calm, nor centred); `show()` calls `setOut(r.text, (c.id === '*' || c.id === '!') && !r.count)`; in `#out`'s `v-else`: `<img v-if="calm && magpie" class="magpie" :src="magpie" alt=""><b v-if="calm">{{ t('teams.pickTitle') }}</b>{{ outText }}`, and `#out` gets `:class="{ calm }"`; `summary.css`: `#out.calm` centred, its `b` a block line, the text muted.
- `web/shared/panel.css`: `.magpie { display: block; width: 160px; height: auto; margin: 0 auto 10px; }`.
- `web/guide/App.vue`: `const icon = new URLSearchParams(location.search).get('icon') ?? undefined;` and the head's `<svg …>` becomes `<img :src="icon" width="28" height="28" alt="">`.
- `test/ui/shots.cjs`: `const magpie = require(path.join(__dirname, '..', '..', 'dist', 'icon.js')).magpiePicture(); // as main gives it`; drafts `empty: { over: { drafts: [] }, query: { magpie } }`; summary new `calm: { over: { preset: { chatId: '!', result: { text: stub.T('sum.noneMissed'), count: 0, from: '' } } }, query: { magpie } }`.
- `test/ui/guide.shots.cjs`: `const icon = …png(72)…` as `toast.shots.cjs` makes it; every state's `query` gets `icon` (`s1: { query: { icon }, … }`, `s2: { query: { at: '2', icon }, … }`, …).

- [ ] **Step 4: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: tsc silent; vitest all pass, as many as in Step 0; vue-check 0 errors; `every page passed`; emit-check `in-page (after): N functions run in Teams' page, 0 problems` with N as in Step 0: nothing here runs in Teams' page.

- [ ] **Step 5: Teams' empty screen unchanged**

Run: `node -e "process.stdout.write(require('./dist/icon.js').pickPicture())" > <scratchpad>/look/pick-after.txt && cmp <scratchpad>/look/pick-before.txt <scratchpad>/look/pick-after.txt`
Expected: no output (identical).

- [ ] **Step 6: The pictures, before and after**

With `ELECTRON_RUN_AS_NODE` unset, for each page `p` of `drafts`, `summary`, `guide`: `npx electron test/ui/shots.cjs p <scratchpad>/look/ui-before/p/index.html <scratchpad>/look/before/p` and `npx electron test/ui/shots.cjs p dist/ui/p/index.html <scratchpad>/look/after/p`; then `npx electron test/ui/compare.cjs <scratchpad>/look/before/p <scratchpad>/look/after/p`.
Expected: `DIFF` only for drafts `*-empty.png`, summary `*-calm.png` and every guide state (its head); `same` for the rest. Look at the after `empty`, `calm` and guide `s1` in light and dark: the bird whole (tail tip, branch end, head rim), the icon not blurred at scale 1 (the shots' own, 100 %).

- [ ] **Step 7: Stage** `src/icon.ts src/main.ts web/drafts web/summary web/guide web/shared/panel.css test/ui/lib.cjs test/ui/drafts.cjs test/ui/summary.cjs test/ui/guide.cjs test/ui/shots.cjs test/ui/guide.shots.cjs` — committed after picture A (Task 2 Step 6), before Task 3 starts.

### Task 2: «📝 Підсумок» on the «Поки було тихо» card

**Files:**
- Modify: `src/watcher.ts` (`remind`: the `toast({ title: t('toast.hushed', …) …})` call, line 68)
- Test: `test/ui/toast.shots.cjs` (new state `hushed`, for the picture)

**Interfaces:**
- Consumes: `showSummary(chatId?: string)` (`src/summary.ts`, already imported in `watcher.ts`); the toast's `actions: { label: string; run: () => void }[]`; `t('act.summary')`.

- [ ] **Step 1: The card's picture first** — `test/ui/toast.shots.cjs`, a new state:

```js
    hushed: { over: at({ title: T('toast.hushed', { n: 3 }), message: 'Олена Приклад, Реліз 2.4, Іван Петренко', tone: 'accent', actions: [`📝 ${T('act.summary')}`], icon, life: 0, closeLabel: T('toast.close') }) },
```

  (no unit test: the change is one property joining two parts that work today; vitest reaches neither `watcher.ts` nor the toast window. The button is seen working live, Task 4 Step 4.)

- [ ] **Step 2: Implement** — in `remind()`, the `toast({ title: t('toast.hushed', …), … click: () => showDrafts(true) })` call gets `actions: [{ label: `📝 ${t('act.summary')}`, run: () => showSummary('!') }]`, as `announce()` gives a message card (its `actions:` line). The `hushed.length === 1` branch stays as it is.

- [ ] **Step 3: Run**

Run: `npx tsc --noEmit -p . && npm run test:ui`, then `npx electron test/ui/shots.cjs toast dist/ui/toast/index.html <scratchpad>/look/after/toast`
Expected: tsc silent; `every page passed`; `light-392-hushed.png` and `dark-392-hushed.png` show the card with «📝 Підсумок».

- [ ] **Step 4: Stage** `src/watcher.ts test/ui/toast.shots.cjs` — its commit waits for the card seen live (Task 4 Step 4).

- [ ] **Step 5: Picture A for the user** — side by side from `<scratchpad>/look/before` and `look/after`: drafts `empty` (light, dark), summary `calm` (light, dark), guide `s1` and `s2` at 1000 and 600, and the toast `hushed` (light, dark). Nothing is committed without the user's ok.

- [ ] **Step 6: On the user's ok** — `git commit -m "Empty screens: the magpie on watch in an empty Replies and What did I miss, the app's icon in the guide's head" --` Task 1's files (Step 7's list). Changes asked for go in before the commit, and the picture is shown again. Task 2 stays staged.

### Task 3: «Тиша на годину» in the tray

Starts after Task 1's commit (`src/main.ts`).

**Files:**
- Modify: `src/schedule.ts` (`hhmm` exported; `quietState`; header comment)
- Modify: `src/filters.ts` (`state` into the `./base` import; `quiet` and the comment over it)
- Modify: `src/base.ts` (`state.quietUntil`, after the `statusSet` line)
- Modify: `src/main.ts` (import; `quietLook`, `startQuietHour`, `endQuietHour` above `refreshTray`; its tooltip and a new item; the minute's look in `whenReady`)
- Modify: `src/i18n.ts` (three `tray.*` keys after `tray.none`); `README.md`, `README.uk.md` (the Filters line, line 26 in both)
- Create: `test/quiet.test.ts`
- Test: `test/schedule.test.ts`

**Interfaces:**
- Produces (in `src/schedule.ts`): `export const hhmm = (d: Date): string` (was module-private); `export function quietState(now: Date, until: number, from: string, to: string): { till: Date | null; hour: boolean }` — `hour`: the tray's hour runs (`until > now`); `till`: the later end of the hour and the quiet hours `from`–`to` (as `inRange`; once past `to` they end tomorrow) when both run, the one that runs, `null` when neither. Teams' DND is not in it: it has no end.
- Produces (in `src/filters.ts`): `quiet()` true also while `Date.now() < state.quietUntil`.
- Produces (in `src/base.ts`): `state.quietUntil: number` (ms; `0` off), default `0`.
- Produces (in `src/main.ts`, module-private): `quietLook(): { tip: string; hour: boolean }`, `startQuietHour(): void`, `endQuietHour(): void`.

- [ ] **Step 1: Write the failing tests**

`test/schedule.test.ts`, `quietState` added to the import, and:

```ts
test('quietState: the hour, the quiet hours, the later end; the hour running out inside the quiet hours', () => {
  const ms = (h: number, m = 0, d = 4) => at(h, m, d).getTime();
  const end = (now: Date, until: number, from = '', to = '') => quietState(now, until, from, to).till?.getTime() ?? null;
  expect(end(at(15), ms(16))).toBe(ms(16)); // the hour only
  expect(end(at(15), ms(14))).toBeNull(); // an hour over, no quiet hours
  expect(end(at(12, 30), 0, '12:00', '13:00')).toBe(ms(13));
  expect(end(at(23), 0, '19:00', '09:00')).toBe(ms(9, 0, 5)); // past midnight: the next morning
  expect(end(at(8), 0, '19:00', '09:00')).toBe(ms(9));
  expect(end(at(22, 40), ms(23, 30), '22:00', '09:00')).toBe(ms(9, 0, 5)); // both: the later
  expect(end(at(8, 40), ms(9, 30), '22:00', '09:00')).toBe(ms(9, 30));
  expect(end(at(15), 0, '19:00', '09:00')).toBeNull();
  // the hour ends at 23:30 inside 22:00–09:00: the tooltip's end stays, the item turns back at 23:30 itself
  expect(quietState(at(23, 29), ms(23, 30), '22:00', '09:00')).toEqual({ till: at(9, 0, 5), hour: true });
  expect(quietState(at(23, 30), ms(23, 30), '22:00', '09:00')).toEqual({ till: at(9, 0, 5), hour: false });
});
```

`test/quiet.test.ts`, new: `../src/base` stood in for as `test/disputes.test.ts` does (`vi.hoisted` `settings` `{ quietFrom: '', quietTo: '', quietDnd: false }`, `state` `{ quietUntil: 0 }`, `log`), `quiet` from `../src/filters`, the clock faked (`vi.useFakeTimers()`, `vi.setSystemTime`), 2026-12-04:

`test('quiet: the tray\'s hour holds until its end, not at it; 0 is off; the quiet hours still count', …)`, asserting in order:
- `quietUntil` 16:00: at 15:00 `true`; at 16:00 `false`; at 16:01 `false`;
- `quietUntil` 0, no quiet hours: at 15:00 `false`;
- `quietUntil` 0, `quietFrom` 14:00, `quietTo` 16:00: at 15:00 `true`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/schedule.test.ts test/quiet.test.ts`
Expected: FAIL — `quietState` is not exported; `quiet()` false inside the hour.

- [ ] **Step 3: Implement**

- `src/schedule.ts`: the header adds "…and until when Soroka is quiet, for the tray"; `hhmm` exported; `quietState` under `inRange`, as in Interfaces, from `hhmm`, `inRange` and `atTime`.
- `src/filters.ts`: `quiet` gains `|| Date.now() < state.quietUntil` between Teams' DND and the quiet hours; the comment over it adds "and the hour from the tray (state.quietUntil)". Nothing else there.
- `src/base.ts`: after the `statusSet` line, `quietUntil: 0, // quietUntil: the end of «Тиша на годину» from the tray (ms), 0 when off`.
- `src/main.ts`: `import { quietState, hhmm } from './schedule';`. Above `refreshTray`, under this comment:

```ts
// Soroka's quiet in the tray: the tooltip says till when (the later end of the hour and the quiet hours); the item is
// «Тиша на годину», or «Закінчити годину тиші (до …)» while the hour runs. Each label has its own action: the menu is
// redrawn at most once a minute, and a stale «Закінчити» clicked after the hour ran out ends nothing.
```

  - `quietLook()`: from `quietState(new Date(), state.quietUntil, settings.quietFrom, settings.quietTo)`, `tip` `t('tray.quietTill', { time: hhmm(till) })` or `''`, `hour` as given; `let lastQuiet = ''` beside it.
  - `startQuietHour()`: `state.quietUntil` = now + 60 minutes, `saveState()`, log `quiet hour: till HH:MM`, `refreshTray()`.
  - `endQuietHour()`: `state.quietUntil = 0`, `saveState()`, log `quiet hour: off`, `refreshTray()`, `void tick()` — what waited comes now in one card (`watcher.ts` `remind`), unless the quiet hours still run: then at their end, and the tooltip keeps their end. On a stale item it changes nothing.
  - In `refreshTray`: `const hush = quietLook(); lastQuiet = JSON.stringify(hush);`; the tooltip `` `Soroka · ${head}${count ? t('tray.waiting', { n: count }) : ''}${hush.tip}` ``; after the `tray.recent` item, `hush.hour ? { label: t('tray.quietOff', { time: hhmm(new Date(state.quietUntil)) }), click: endQuietHour } : { label: t('tray.quietHour'), click: startQuietHour },`.
  - In `whenReady`, after `startTimer();`: `setInterval(() => { if (JSON.stringify(quietLook()) !== lastQuiet) refreshTray(); }, 60_000);`
- `src/i18n.ts`, after `tray.none`, exactly:

```ts
  'tray.quietHour': ['Тиша на годину', 'Quiet for an hour', 'Тишина на час'],
  'tray.quietOff': ['Закінчити годину тиші (до {time})', 'End the quiet hour (till {time})', 'Закончить час тишины (до {time})'],
  'tray.quietTill': [' · тихо до {time}', ' · quiet till {time}', ' · тихо до {time}'],
```

- `README.md`, the Filters line: `- Filters: «Only from», «Never from», quiet hours and «Quiet for an hour» in the tray menu. Messages that arrive while it is quiet are announced when the quiet ends; calls always come.`
- `README.uk.md`, the Фільтри line: `- Фільтри «Лише від», «Не сповіщати від», тихі години й «Тиша на годину» в меню трею. Те, що прийшло, поки було тихо, Сорока покаже, щойно тиша скінчиться; дзвінки приходять завжди.`

- [ ] **Step 4: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: tsc silent; vitest all pass, two more than in Task 1 Step 0 (46 at 3717e40); vue-check 0 errors; `every page passed`; emit-check `0 problems`, N unchanged.

- [ ] **Step 5: What never waits for the hour, by path**

Run: `grep -n "quiet()" src/*.ts`; for a hit in `src/calls.ts`, also `grep -nE "^(export )?(async )?function |quiet\(\)" src/calls.ts`.
Expected: hits in `presence.ts`, `summary.ts`, `watcher.ts`; none in `signin.ts`, none in `toast.ts` (`confirmSend`). In `calls.ts` none before the calls wave; after it one, whose nearest `function` line above is `missedLook` — never `onRing`, `showRing`, `popOutCall` (the weak-connection card) or `meetingLook`. Valid whichever wave lands first.

- [ ] **Step 6: Stage** `src/schedule.ts src/filters.ts src/base.ts src/main.ts src/i18n.ts test/schedule.test.ts test/quiet.test.ts README.md README.uk.md` — the commit waits for picture B (Task 4).

### Task 4: Live — the magpie, the hour, the quiet card; picture B, the commits of Tasks 3 and 2

**Files:** none (scripts in the session scratchpad only).

- [ ] **Step 1: Start** — with the user's ok, not during a call: the user quits the installed Soroka from the tray; `npm run build`; Soroka from source through the copy of `electron.exe` with the `EnableCookieEncryption` fuse on (the earlier live runs' copy, or `node_modules/electron/dist` copied to the scratchpad and that one fuse flipped with `@electron/fuses`), `--remote-debugging-port=9335`, no `ELECTRON_RUN_AS_NODE`.
Expected: `sign-in cookies kept:` above 0 in `soroka.log` (else stop: the user would be signed out of Teams), then Teams connected.

- [ ] **Step 2: The magpie, live** — ▤ with no card waiting: the magpie over «Сорока на варті» (main's `?magpie=`); «Що я пропустив» only while Teams shows no unread chat (then nothing opens either way): the magpie in the result; the guide from the tray: the icon at the display's scale. Light and dark by the user's own theme switch, put back after. Nothing moves, nothing takes focus. A finding: told to the user; its fix is a commit of its own (Task 1 is in).

- [ ] **Step 3: The hour** — the user picks «Тиша на годину» in the tray menu.
Expected: `quiet hour: till HH:MM`; the tooltip `… · тихо до HH:MM`; the item «Закінчити годину тиші (до HH:MM)». A screen grab of the tray's corner while the menu is open and while the tooltip shows (`<scratchpad>/look/grab.ps1`: waits, copies the screen's bottom right to a PNG, takes no focus). A personal message during the hour, if one comes: no card, the tray's count grows. Restart in the middle (CDP `Browser.close` on the port's browser websocket, start again): the item still «Закінчити годину тиші (до HH:MM)». A call during the hour, if one comes: its card as always.

- [ ] **Step 4: The end of the hour and the quiet card** — the user picks «Закінчити годину тиші».
Expected: `quiet hour: off`; unless the quiet hours run, within seconds what waited comes: one message as its own card; two chats or more as «Поки було тихо — повідомлень: N» with «📝 Підсумок», which opens the panel on «★ Що я пропустив» with its hint — or the last stored result under «Останній підсумок о …», if one was ever made — and starts nothing. If fewer than two chats wrote during the hour, there is no such card: the hour is started again, in this run or a later one, until it comes; nothing is faked. If it has not come by the end of the run, the user is told and picks: Task 2 committed on picture A alone, or kept staged for another hour (the calls wave waits meanwhile: it edits `test/ui/toast.shots.cjs` too).

- [ ] **Step 5: Picture B and the commits** — the tray menu in both states and the tooltip (Step 3's grabs). On the user's ok: `git commit -m "Tray: Quiet for an hour holds Soroka's cards for an hour, and the tooltip says till when" --` Task 3's files (its Step 6 list); once Step 4's card was seen, or the user picked so: `git commit -m "The while-it-was-quiet card: a Summary button opens What did I miss" -- src/watcher.ts test/ui/toast.shots.cjs`. The dev run may stay up while Task 5 is written.

### Task 5: The right-click menu, spelling in uk, ru, en

Starts after Task 3's commit (`src/i18n.ts`).

**Files:**
- Modify: `src/session.ts` (the Electron import; `t` from `./i18n`; `teamsWin` into the `./main` import; the end of `teamsSession()`; `editMenu` above `app.on('web-contents-created', …)` and one line in it)
- Modify: `src/i18n.ts` (four `ctx.*` keys after `tray.quit`)

**Interfaces:**
- Consumes: `teamsWin` (`./main`: the window of the views — Teams, the panel, the settings); `t` (`./i18n`); `log` (`./base`, imported already); Electron's `ContextMenuParams` (`isEditable`, `selectionText`, `misspelledWord`, `dictionarySuggestions`, `editFlags`), the session's `setSpellCheckerLanguages`, `getSpellCheckerLanguages()`, `availableSpellCheckerLanguages` and its `spellcheck-dictionary-initialized`, `-download-begin`, `-download-success`, `-download-failure` events (`languageCode`).
- Produces (in `src/session.ts`, module-private): `editMenu(wc: Electron.WebContents, p: Electron.ContextMenuParams): void`.
- No unit test: Electron is not stood in for in vitest, and the menu is a dozen lines of data around Electron's calls; the checks are the types and Task 6's live run.

- [ ] **Step 1: Implement**

- `src/session.ts`: `import { app, BaseWindow, BrowserWindow, Menu, dialog, session, shell } from 'electron';`, `import { t } from './i18n';`, `import { teamsPage, teamsWin } from './main';`.
- At the end of `teamsSession()`, for `teams` (`ses`) and `own` (`session.defaultSession`) in turn: first the four dictionary events, each logged as `spelling: <name> <languageCode>: ready | downloading | downloaded | download failed`; then `setSpellCheckerLanguages` with those of `['uk', 'ru', 'en-US']` that are in `availableSpellCheckerLanguages` (another would throw); then `spelling: <name>: <getSpellCheckerLanguages() joined by ','>`, plus `; not available: <codes>` when one of the three is missing. The comment over it says only what is known: "Spelling in Ukrainian, Russian and English, in Teams and in Soroka's own pages (the default session); both had `ru` alone. Which checker runs — Hunspell's dictionaries, downloaded (Electron's docs, off macOS), or Windows' own (no `.bdic` in the profile so far) — the `spelling:` lines tell." Task 6 Step 4 replaces its last sentence with what it found.
- `editMenu`, under this comment:

```ts
// Right-click in a text field or on selected text: the spelling's suggestions and "Add to dictionary", then cut, copy and
// paste, done in the page clicked: a menu role acts on the focused window, and a card is focusable only once its reply
// field opens (toast:focus). The page may be gone under the open menu (a card's own timer): then a pick does nothing.
// Elsewhere no menu; where Teams shows a menu of its own (a message) it cancels the right-click and this one never comes.
```

  - nothing when `!p.isEditable && !p.selectionText.trim()`;
  - items: with `p.misspelledWord`, up to five `p.dictionarySuggestions` (`wc.replaceMisspelling(s)`), «Додати до словника» (`wc.session.addWordToSpellCheckerDictionary(word)`) and a separator; then «Вирізати» (only when `p.isEditable`; enabled by `editFlags.canCut`; `wc.cut()`), «Копіювати» (`canCopy`; `wc.copy()`), «Вставити» (only when `p.isEditable`; `canPaste`; `wc.paste()`);
  - every click starts with `if (wc.isDestroyed()) return;` — Electron throws on a destroyed page, and `src/` has no `uncaughtException` handler: it would be Electron's error dialog;
  - `.popup({ window: BrowserWindow.fromWebContents(wc) ?? teamsWin })` — a view (Teams, the panel, the settings) is in the Teams window; at the cursor.
- In `app.on('web-contents-created', …)`: `wc.on('context-menu', (_e, p) => editMenu(wc, p));`
- `src/i18n.ts`, after `tray.quit`, exactly:

```ts
  'ctx.cut': ['Вирізати', 'Cut', 'Вырезать'],
  'ctx.copy': ['Копіювати', 'Copy', 'Копировать'],
  'ctx.paste': ['Вставити', 'Paste', 'Вставить'],
  'ctx.addWord': ['Додати до словника', 'Add to dictionary', 'Добавить в словарь'],
```

- [ ] **Step 2: Run everything**

Run: `npx tsc --noEmit -p . && npx vitest run && npm run check && npm run test:ui && node tools/emit-check.cjs dist dist`
Expected: tsc silent; vitest all pass, as many as after Task 3; vue-check 0 errors; `every page passed`; emit-check `0 problems`, N unchanged.

- [ ] **Step 3: Stage** `src/session.ts src/i18n.ts` — the commit waits for picture C (Task 6).

### Task 6: Live — the right-click and the spelling; picture C, the last commit

**Files:** none (scripts in the session scratchpad only).

- [ ] **Step 1: Start** — as Task 4 Step 1, on a build with Task 5: the dev run restarted (CDP `Browser.close`, start again); if the user started the installed Soroka meanwhile, they quit it first.
Expected: as there, and the log's `spelling: teams: …` and `spelling: own: …` lines.

- [ ] **Step 2: The foreground watch** — `<scratchpad>/look/fg.ps1`, started from the session's shell (no window of its own), writes the foreground window's handle and process name (no titles) every 200 ms for 3 minutes into `<scratchpad>/look/fg.txt`; it takes no focus. It runs through Step 3 (b) and (c).

- [ ] **Step 3: The right-click** — (a) in Teams' compose box of the user's own chat with themselves, the user types a misspelled word and right-clicks it: suggestions, «Додати до словника», the edit items; a pick replaces the word and Teams' send button reacts to the new text; nothing is sent, the box cleared after. If Teams cancels the right-click there: no menu — noted, no workaround. (b) the same in a card's reply field (a real card or the guide's sample) and in a «Відповіді» field. (c) selected text on a card with no field open: the AI brief (`#sum`) of a message card, if one comes, and a «send?» card made by `node tb.mjs send "<the self chat's title>" "перевірка меню"` — its text selected, «Копіювати» copies exactly it (`Get-Clipboard`), then «Не надсилати» (tb.mjs: not sent); a card's ordinary message line is out of scope (a click there opens the chat). (d) on a Teams message only Teams' own menu, on empty space nothing; on a selection outside a field only «Копіювати»; the menu each time at the cursor in the window clicked. `fg.txt` over (b) and (c): the same foreground window before the right-click, while the menu is open and after the pick (with the reply field open: the card itself, which took focus when the field opened); if it moves to a card, the user is told before any commit. «Додати до словника» only on a word the user wants kept. A screen grab of the menu over a misspelled word.

- [ ] **Step 4: The spelling** — which checker runs and with what: the log's `spelling:` lines (each session's languages; any of the three not available; `ready`, `downloading`, `downloaded`, `download failed` by code), `spellcheck.dictionaries` in both profiles' `Preferences`, any `*.bdic` under the profile folder. In Teams' box a misspelled Ukrainian, Russian and English word each underlined, correct ones not. A settings text field that already holds names or keywords, as it is (nothing typed: a change there is saved): underlined or not. The comment in `teamsSession()` gets its last sentence replaced by what was found (Hunspell's downloads, or Windows' own checker); a language left unchecked (a failed download) is told to the user.

- [ ] **Step 5: Picture C and the commit** — the right-click menu over a misspelled word, a card's menu, the settings field. On the user's ok: `git add src/session.ts` (Step 4's comment) and `git commit -m "Right-click in a text field or on selected text: spelling suggestions, add to dictionary, cut, copy, paste; spelling in Ukrainian, Russian and English" -- src/session.ts src/i18n.ts`. If the user does not want the underlines in the settings, `spellcheck="false"` on the two text fields of `web/settings/SettingRow.vue` goes in first, that file joins the commit, and the picture is shown again.

- [ ] **Step 6: Back as it was** — the dev run quit by CDP `Browser.close`; the user starts the installed Soroka; the hour off (`quietUntil` 0); the theme as the user had it; the self chat's box empty. The three spelling languages stay in both `Preferences` (Electron keeps them): the installed build checks them too from now — told to the user; `["ru"]` is put back only on their word.

### Commits (after the user's ok)

1. `Quiet hour and looks: the design and the plan` — the spec and this plan (Task 1 Step 0).
2. `Empty screens: the magpie on watch in an empty Replies and What did I miss, the app's icon in the guide's head` — Task 1 (after picture A).
3. `Tray: Quiet for an hour holds Soroka's cards for an hour, and the tooltip says till when` — Task 3 (after picture B).
4. `The while-it-was-quiet card: a Summary button opens What did I miss` — Task 2 (after picture A and its card live, Task 4 Step 4).
5. `Right-click in a text field or on selected text: spelling suggestions, add to dictionary, cut, copy, paste; spelling in Ukrainian, Russian and English` — Task 5 (after picture C).
