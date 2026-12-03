# Vue Pages: Foundation and Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The settings page is rebuilt one to one in Vue 3 + TypeScript and built by Vite. Each setting is described once, in a shared schema. The pages and the main process share a typed channel contract.

**Architecture:**
- `src/shared/` holds import-free TypeScript: `settings.ts` (the schema with the `Settings` type, defaults, `validate` and `migrate`) and `ipc.ts` (the channel contract, types only).
  - `tsc` compiles it for the main process. Vite bundles the same source into the pages.
- `web/` is Vite's root. `web/shared/` holds the styles, the typed bridge, i18n, the window-top band and the small components. `web/settings/` holds the page.
- Built pages go to `dist/ui/<page>/index.html`. `ownPage()` accepts `dist/ui/` beside `ui/`. The main build stays on `tsc`.

**Tech Stack:** Electron 45.3, TypeScript 7.0.2 (`tsc`, main process), Vue 3, Vite with `@vitejs/plugin-vue`, `vue-tsc` (pages), Vitest (schema tests), a throwaway offscreen Electron harness (screens and behaviour).

**Spec:** `docs/superpowers/specs/2026-12-03-vue-pages-foundation-and-settings-design.md`

## Global Constraints

- **Starting point.** Begin only when `git status` in the repo shows a clean tree on `master`, after these have landed: the window and card fixes, the full-screen fix (if the user approves it), and Task 4 of the Teams-local-data plan (committed or dropped). The «before» page is `ui/settings.html` as committed then.
- **No visible change.** Every section, row, text, state, shortcut, the fade in and out, the window-top band, light and dark, and the narrow layout (≤ 640 px) stay as they are.
- **CSP of the new page:** `default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'`. No inline script and no `unsafe-eval`: templates are compiled at build time.
- **Contracts kept with `main.ts`:**
  - texts through `i18n:get`;
  - `prefers-color-scheme`;
  - `frame:get` and the `frame` event (`html.framed`, `--frame-top`, `--frame-right`);
  - `html.ready` once filled, with a 1 s fallback;
  - `html.leaving` added by `closeSettings()`;
  - `?at=<section>`.
- **The preload stays sandboxed** and imports only `electron` at run time. Its contract import is `import type`.
- **Dependencies:**
  - Vue, Vite, the Vue plugin, `vue-tsc` and Vitest are `devDependencies`, pinned exactly like the existing ones. Vue is bundled into the page, so the installer gets no new runtime package.
  - No Pinia, no router, no UI kit.
- **Public repo:** no company or project names. Commits are in English, with no co-author line, one per task, made only after the user's ok.
- **Nothing gets in the user's way:**
  - harness windows are offscreen (`webPreferences.offscreen: true`) and never shown;
  - a step that opens a window on the user's screen, or restarts the from-source Soroka, asks the user first;
  - the installed Soroka is never killed.
- **Verification commands:**
  - `npx tsc -p . --noEmit` (main);
  - `npm run check` (pages, `vue-tsc`);
  - `npm test` (Vitest);
  - the harness in the scratchpad folder `vue/`, run with `node_modules/electron/dist/electron.exe` and `ELECTRON_RUN_AS_NODE` removed.

## Review Focus

- **A field being typed in or turned down when a save answer or the 3 s status refresh arrives.** Expected: it keeps the user's text. A refused one keeps `aria-invalid="true"` and its text until fixed. Task 4, harness check `keep`.
- **Closing with ✕, Esc or ⚙ while a text field holds unsaved text.** `closeSettings()` blurs the active element, then adds `html.leaving`. Expected: the text is saved first (`settings:set` called). Task 4, harness check `closeSaves`.
- **An old or hand-edited `settings.json`:** old model aliases, ids without a provider, `wakeMode` `off`/`loop`, unknown keys, values of a wrong type. Expected: it loads exactly as today. Migrations apply, unknown keys and wrong types are kept as they are, and nothing is validated on load. Task 2, test `migrate keeps what today keeps`.
- **The guide, sharing the layer.** Expected:
  - the guide's «how to connect» opens the new page at `?at=ai`;
  - the guide itself still loads from `ui/guide.html`;
  - `jira:tokenSet` still accepts the new page as the sender.

  Task 4, live check.
- **The page from inside `app.asar`:** module scripts with `crossorigin` over `file://`, ASAR integrity on. Expected: the packaged app opens the settings. Task 5.

---

### Task 1: Toolchain, harness and the «before» captures

**Files:**
- Modify: `package.json` (devDependencies; scripts `build`, `start`, `dist`, `check`, `test`)
- Create: `vite.config.ts`, `vitest.config.ts`, `web/tsconfig.json`
- Harness (scratchpad, not committed): `vue/stub-preload.cjs`, `vue/fixture.json`, `vue/shots.cjs`, `vue/compare.cjs`, `vue/behave.cjs`, `vue/before/`

**Interfaces:**
- Produces:
  - `npm run build` stays `tsc` until Task 4 gives Vite its first input. Vite fails with no entry.
  - `npm run check`: `vue-tsc -p web --noEmit`, or the fallback below.
  - `npm test`: `vitest run`.
  - Vite settings: `root: 'web'`, `base: './'`, `build.outDir: '../dist/ui'`, `emptyOutDir: true`, and one input per page (`settings: web/settings/index.html` in Task 4).
  - Vitest settings: `include: ['test/**/*.test.ts']`.
  - Harness CLI:
    - `electron shots.cjs <page.html> <outDir>` writes `<light|dark>-<900|600>-<section>.png` for the 7 sections (`general notify remind replies summary ai teams`), opening each with `?at=`;
    - `electron compare.cjs <dirA> <dirB>` prints the differing pixel count per pair and exits 1 if any differ;
    - `electron behave.cjs <page.html>` prints `PASS`/`FAIL` per check and exits 1 on a failure.
  - The stub preload exposes `window.bridge` with the real `invoke`/`on` shape. Answers come from `fixture.json`, every call is recorded in `window.__calls`, and `i18n:get` returns uk strings from the compiled `dist/i18n.js` (`table()`).
- Fixture (fixed, no user data):
  - settings: today's defaults with `jiraUrl: 'https://jira.example.com'`;
  - status: `teams: 'ready'`, `ready: true`, `version: '0.0.0'`, `spent: 12000`, every self-check part `true`;
  - `ai`: Claude Code ready, Codex signed out, the rest not installed;
  - models: two Claude models `ok` and one refused;
  - agents: one;
  - `jira:token`: `{ user: 'Test User', other: false, bad: false }`;
  - `settings:set` refuses `jiraUrl: 'http://x'` with `Unsupported Jira address`.

- [ ] **Step 1: Install and pin the tools.** Run `npm i -D -E vue vite @vitejs/plugin-vue vue-tsc vitest`, then add the scripts and the three config files.
- [ ] **Step 2: Check `vue-tsc` under TypeScript 7.0.2.** Write a throwaway `web/settings/App.vue` holding a typed prop error, then run `npm run check`.
  Expected: it reports the error.
  If `vue-tsc` cannot run on TypeScript 7 at all, use the fallback: `tools/vue-check/package.json` with `typescript@6` and `vue-tsc`, and `check` runs `npm --prefix tools/vue-check exec vue-tsc -- -p ../../web --noEmit`. Record a ruling in the ledger.
- [ ] **Step 3: Check module scripts over `file://` in Electron 45.**
  - Build a throwaway hello page through Vite under the page CSP above, then load it in the harness with `loadFile`.
  - Expected: the app mounts (`#app` has its text), with no CSP or CORS error in the console. Delete the throwaway files after.
- [ ] **Step 4: Capture the «before».** Run `shots.cjs ui/settings.html vue/before`.
  Expected: 28 PNGs. Running it twice and comparing gives 0 differing pixels: the captures are stable.
- [ ] **Step 5: Write `behave.cjs` and run it on the old page.** It has these checks:
  - `save`: changing `theme` calls `settings:set {theme:'dark'}`;
  - `refuse`: typing `http://x` in `jiraUrl` gives `aria-invalid` and keeps the text;
  - `keep`: a focused field keeps its text through `settings:set` and status answers;
  - `closeSaves`: text typed in `keywords`, then the script `closeSettings()` runs, calls `settings:set`;
  - `esc`: Esc calls `settings:close`;
  - `at`: `?at=ai` opens «ШІ»;
  - `aiReady`: with `ready:false`, the `data-ai` rows are hidden;
  - `aiOff`: with `aiOff:true`, the AI rows are hidden and its note shows;
  - `models`: «check models» shows the spinner until it answers;
  - `token`: the four Jira-token states;
  - `note`: a short note opens its full text on click and on Enter.

  Run: `electron behave.cjs ui/settings.html`.
  Expected: every check `PASS`. A check that fails on the old page is a broken check: fix the check, not the page.
- [ ] **Step 6: Verify and commit.** Run `npx tsc -p . --noEmit` and `npm test` (with no tests yet, Vitest must exit 0: set `passWithNoTests`).
  Expected: no errors.
  Commit `package.json`, `package-lock.json`, `vite.config.ts`, `vitest.config.ts`, `web/tsconfig.json` (and `tools/vue-check/` if it was used): `Soroka: build tools for the app's pages — Vite, Vue, vue-tsc and Vitest`.

### Task 2: The settings schema

**Files:**
- Create: `src/shared/settings.ts`, `test/settings.test.ts`
- Modify:
  - `src/base.ts`: remove the `Settings` type, `OPTIONS`, the defaults and the migrations; re-export `type Settings`; `settings = migrate(readJson('settings.json', {}))`.
  - `src/main.ts`: remove `isText`, `isTime`, `CHECKS`; `updateSettings` calls `validate`.
  - `src/ai.ts`: `WEB` typed by the schema.

**Interfaces:**
- Produces, in `src/shared/settings.ts`, with no imports:
  - `type Kind = 'switch' | 'text' | 'time' | 'choice' | 'model' | 'agent'`.
  - `SCHEMA`: one entry per key of today's `Settings` (33, plus any added before the start). Each entry holds:
    - `kind` and `default`;
    - `choices?: readonly { value: string; key?: string; label?: string }[]`, a text key or a literal name such as `Українська` or `Claude`;
    - `max?: number`, `long?: true` (a textarea), `pattern?: RegExp`;
    - `text: { name: string; note?: string; short?: string; ph?: string }` (`short`: the short note whose full text is `note`);
    - `ai?: 'ready' | 'on'`, today's `data-ai` / `data-ai-on`.
  - The values: defaults exactly as in today's `base.ts`. Checks exactly as today's `CHECKS`/`OPTIONS`:
    - `jiraUrl`: `''`, or ≤ 200 characters matching `^https://[^\s/]+(/\S*)?$`;
    - `time`: `''` or `HH:MM`;
    - `model`: in `ctx.models()`;
    - `agent`: `''` or in `ctx.agents()`.

    Text keys exactly as `ui/settings.html` uses them.
  - `type Settings = { [K in keyof typeof SCHEMA]: (typeof SCHEMA)[K]['kind'] extends 'switch' ? boolean : string }`.
  - `DEFAULTS: Settings`.
  - `validate(key: string, value: unknown, ctx: { models(): string[]; agents(): string[] }): boolean`. An unknown key is `false`. The `ctx` functions are called only for their own kinds, so `agents()` is not run on every save.
  - `migrate(raw: Record<string, unknown>): Settings`. It is `{ ...DEFAULTS, ...raw }` plus today's three fixes:
    - the `haiku`/`sonnet` aliases;
    - the `claude:` prefix on ids without a provider;
    - a `wakeMode` outside its choices becomes `notify`.

    Unknown keys and wrong types are kept, as `readJson` keeps them today.
- Consumes nothing from earlier tasks except `npm test`.

- [ ] **Step 1: Write the failing tests** in `test/settings.test.ts`:
  - `defaults are unchanged`: `DEFAULTS` equals the literal object copied from today's `base.ts`, all 33 keys.
  - `every default passes validate`, with `ctx = { models: () => [DEFAULTS.draftModel, DEFAULTS.summaryModel], agents: () => [] }`. The exception is `language`, whose `''` means the system's language and is resolved at start (`main.ts`), as today.
  - `each choice setting lists its choices`:
    - `wakeMode` → `notify drafts monitor`;
    - `language` equals `LANGS` from `src/i18n.ts`;
    - `remindAfter` and `followUpAfter` → `'' 60 240 1440`;
    - `theme` → `'' light dark`;
    - `links` → `'' browser`;
    - `webChat` → `'' claude chatgpt gemini m365 github`;
    - `handoffKeep` → `1 24 168`.
  - `validate refuses wrong types and too-long text`:
    - `style` of 3001 characters, `groups: 'yes'`, `quietFrom: '24:00'`, `jiraUrl: 'http://x'`, a model not in `ctx`, an unknown agent and an unknown key → `false`;
    - `jiraUrl: 'https://jira.example.com'` → `true`.
  - `migrate keeps what today keeps`:
    - `{ draftModel: 'haiku', summaryModel: 'claude-opus-5-5', wakeMode: 'loop', extra: 1, groups: 'x' }` gives `claude:claude-haiku-5-5`, `claude:claude-opus-5-5` and `notify`;
    - `extra: 1` and `groups: 'x'` are kept;
    - every other key keeps its default.
- [ ] **Step 2: Run the tests.** Run `npm test`. Expected: FAIL, because `src/shared/settings` is missing.
- [ ] **Step 3: Write `src/shared/settings.ts`** and wire it in:
  - `base.ts` and `main.ts` as listed under Files;
  - `updateSettings` throws the same errors as today (`err.jiraUrl` for `jiraUrl`, `err.badSetting` otherwise);
  - `ai.ts`: `WEB: Record<Exclude<Settings['webChat'], ''>, string>`, so a provider added on one side only breaks `tsc`.
- [ ] **Step 4: Run the checks.** Run `npm test` and `npx tsc -p . --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Live check.** Ask the user, then restart the from-source Soroka.
  Expected:
  - it starts with the user's `settings.json`, and `soroka.log` gets no new error;
  - in the old settings page, a change saves, and `http://x` in Jira is refused as before;
  - `node tb.mjs chats` works.
- [ ] **Step 6: Commit** `src/shared/settings.ts`, `test/settings.test.ts`, `src/base.ts`, `src/main.ts`, `src/ai.ts`: `Soroka: one schema per setting — type, default, check and texts in src/shared/settings.ts`.

### Task 3: The channel contract

**Files:**
- Create: `src/shared/ipc.ts`
- Modify: `src/preload.ts`, and `src/base.ts` (`handle`)

**Interfaces:**
- Produces, in `src/shared/ipc.ts` (types only):
  - `interface Invoke`: one member per name in today's preload `CHANNELS`, as `(...args) => result`.
    - Exact types for the settings page's channels:
      - `i18n:get`: `() => { lang: string; locale: string; name: string; strings: Record<string, string> }`;
      - `settings:get`: `() => Settings`; `settings:set`: `(patch: Partial<Settings>) => Settings`; `settings:close`: `() => void`;
      - `status:get`: `() => Status`, the object `main.ts` returns today;
      - `models:get` and `models:check`: `() => Record<string, string>`;
      - `agents:list`: `() => { id: string; name: string; now: boolean }[]`;
      - `dir:pick`: `() => string | undefined`;
      - `jira:token`: `() => { user: string; other: boolean; bad: boolean } | null`;
      - `jira:tokenSet`: `(value: string) => void`;
      - `style:learn`: `() => string`;
      - `ai:login` and `ai:install`: `(id: string) => void`;
      - `teams:show`, `teams:check`, `report:copy`, `notify:test`: `() => unknown`;
      - `frame:get`: `() => Frame`, where `Frame = { top: number; right: number }`.
    - Every other channel: `(...a: any[]) => unknown`.
  - `interface Events`: `frame: Frame`; the other names in `EVENTS` are `unknown`.
  - `type Channel = keyof Invoke`, `type EventName = keyof Events`. This is not `Event`, which would shadow the DOM type in the pages.
  - `type Same<A, B>`: true only when `A` and `B` are the same union.
- `preload.ts`:
  - `CHANNELS` and `EVENTS` stay literal arrays, declared `as const`;
  - `const channelsMatch: Same<(typeof CHANNELS)[number], Channel> = true` (and the same for events), so `tsc` fails on a difference in either direction;
  - the contract comes in with `import type` only.
- `handle<C extends Channel>(channel: C, fn: (e, ...a: Parameters<Invoke[C]>) => ReturnType<Invoke[C]> | Promise<Awaited<ReturnType<Invoke[C]>>>)`.

- [ ] **Step 1: Write `ipc.ts` and type the preload.** Then add a fake name `'x:y'` to `CHANNELS` and run `npx tsc -p . --noEmit`.
  Expected: FAIL at `channelsMatch`. Remove the name.
- [ ] **Step 2: Check the other direction.** Remove a real name from `CHANNELS`. Expected: FAIL. Restore it.
- [ ] **Step 3: Type `handle()`** and run `npx tsc -p . --noEmit`.
  Expected: no errors. If a `handle()` sits on a name outside the preload's list, no page can call it: record that as a ledger ruling and leave the handler in place.
- [ ] **Step 4: Check the compiled preload.** Check that `dist/preload.js` holds no `require` other than `electron`.
- [ ] **Step 5: Commit** `src/shared/ipc.ts`, `src/preload.ts`, `src/base.ts`: `Soroka: typed channels between the pages and the app — a renamed or missing channel breaks the build`.

### Task 4: The settings page on Vue

**Files:**
- Create in `web/shared/`:
  - `styles.css`: the variables and controls of today's page, moved as they are;
  - `bridge.ts`: `invoke<C extends Channel>(c: C, ...a: Parameters<Invoke[C]>): Promise<Awaited<ReturnType<Invoke[C]>>>` and `on<E extends EventName>(e: E, fn: (p: Events[E]) => void): void`;
  - `i18n.ts`: `ready: Promise<void>`, `t(key, vars?)`, `plural(n)`, `locale()`; it sets `<html lang>`;
  - `frame.ts`: `watchFrame(): void`, the same as `ui/frame.js`;
  - components `Row.vue`, `Switch.vue`, `StatusDot.vue`, `Spinner.vue`, `Note.vue`.
- Create in `web/settings/`:
  - `index.html` with the CSP above;
  - `main.ts`: it waits for i18n, sets `document.title`, calls `watchFrame()`, sets the 1 s `ready` fallback and mounts;
  - `App.vue`;
  - `sections.ts`;
  - `SettingRow.vue`, `ModelSelect.vue`;
  - custom rows: `JiraToken.vue`, `AiPrograms.vue`, `ModelsCheck.vue`, `Agent.vue`, `ProjectDir.vue`, `Style.vue`, `TeamsState.vue`, `SelfCheck.vue`, `Keys.vue`, `NotifyTest.vue`, `QuietHours.vue`.
- Modify:
  - `src/base.ts`: `page(name)` returns `path.join(__dirname, 'ui', name, 'index.html')`; `ownPage` accepts both `ui/` and `dist/ui/`;
  - `src/main.ts` `showSettings`: the settings load `page('settings')`, the guide still loads `ui('guide.html')`;
  - `vite.config.ts`: the `settings` input;
  - `package.json`: `build` becomes `tsc && vite build`, and `start` and `dist` call `npm run build` instead of bare `tsc`.
- Delete: `ui/settings.html`

**Interfaces:**
- Consumes `SCHEMA`, `Settings` (Task 2), and `Invoke`, `Events`, `Frame` (Task 3).
- `sections.ts`:
  - `SECTIONS: { id: string; title: string; intro?: string; rows: (keyof Settings | { custom: CustomRow; ai?: 'ready' | 'on' })[] }[]`;
  - the order of sections and rows is exactly today's;
  - `CustomRow` is the union of the custom row names above.
- `SettingRow.vue` renders any schema key by its `kind`:
  - a switch makes the whole row a label;
  - `text` (`long`: textarea), `time`, `choice` and `model` (`ModelSelect`);
  - `wakeMode`'s note is `set.note.<value>`;
  - `aiOff`'s note shows only while AI is off.
- `App.vue`:
  - owns `settings`, `status` (refreshed every 3 s), `models`, `agents` and the footer line;
  - `save(patch, field?)` keeps today's rules: a refused field gets `aria-invalid` and keeps its text, and a focused field is not overwritten;
  - text fields save on `change`; `style` saves on `blur`.

  These are my calls, beyond the spec:
  - `sections.ts` lives in `web/settings/`, not in the schema, because only the page reads it;
  - the quiet-hours pair is one custom row, `QuietHours`.

- [ ] **Step 1: Run the harness on the missing page.** Run `electron behave.cjs dist/ui/settings/index.html`.
  Expected: FAIL (no page).
- [ ] **Step 2: Build the shared modules, the page and the `base.ts`/`main.ts` changes.** Then run `npm run build && npm run check && npx tsc -p . --noEmit`.
  Expected: no errors.
- [ ] **Step 3: Run the behaviour checks.** Run `electron behave.cjs dist/ui/settings/index.html`.
  Expected: every check `PASS`.
- [ ] **Step 4: Compare the screens.** Run `shots.cjs dist/ui/settings/index.html vue/after`, then `compare.cjs vue/before vue/after`.
  Expected: 0 differing pixels. Otherwise fix each difference, or explain it in the ledger as a ruling. Only a difference that no person could see may stand, for example anti-aliasing at one pixel.
- [ ] **Step 5: Run the tests.** Run `npm test`. Expected: PASS.
- [ ] **Step 6: Live check.** Ask the user, restart the from-source Soroka and open the settings with the user watching. Check:
  - every section shows and switches;
  - the window-top band;
  - fade in and out;
  - Esc;
  - a language change redraws the page in the new language;
  - the guide opens and its «how to connect» lands on «ШІ»;
  - a Jira token is saved and then deleted.
- [ ] **Step 7: Commit** the `web/` files, `src/base.ts`, `src/main.ts`, `vite.config.ts` and the deletion of `ui/settings.html`: `Soroka: the settings page on Vue — same look and behaviour, rows from the settings schema`.

### Task 5: The packaged app

**Files:** none (verification only).

- [ ] **Step 1: Build the unpacked app.** Run `npm run build && npx electron-builder --win --dir`.
  Expected: `release/win-unpacked/resources/app.asar` holds `dist/ui/settings/index.html` and its `assets/`.
- [ ] **Step 2: Run the packaged app.** Ask the user, stop the from-source Soroka (`Browser.close` over CDP), start `release/win-unpacked/Soroka.exe`, and have the user open ⚙.
  Expected:
  - no «ASAR Integrity Violation»;
  - the settings show and save;
  - `soroka.log` gets no new error.
- [ ] **Step 3: Restore the from-source Soroka.** Quit the packaged one from its tray and start the from-source Soroka again.
- [ ] **Step 4: Record the result.** Write it in the ledger. There is no commit unless a fix was needed; a fix gets its own commit after the user's ok.
