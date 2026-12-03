# Soroka's pages on Vue — the foundation and the settings — design

2026-12-03. Agreed with the user: the app's own pages move to Vue 3 + TypeScript built by Vite, one page at a time, each
moved one to one (no visible change). This design covers the first step: the shared foundation and the settings page.

## Why

The user wants the app modern and easy to extend, its code kept to SOLID, DRY, YAGNI and DDD. Today:

- **Each setting is described in four places.** Its type and default are in `src/base.ts` (`Settings`, `readJson` defaults).
  Its allowed values are in `OPTIONS` (`base.ts`) or `CHECKS` (`main.ts`). The markup in `ui/settings.html` repeats the
  choices by hand: «never / 1 h / 4 h / a day» is written out twice. Its texts are in `src/i18n.ts`. Adding a setting is
  four edits that must agree.
- **Pages build their DOM by hand.** About 175 of the 398 lines of `ui/settings.html` fill and refill elements: `show()`,
  `showModels()`, `showAi()`, `showToken()`.
- **About 80 channels between the pages and the app are bare strings.** `src/preload.ts` lists them by hand, checked against nothing.
  `bridge.invoke(...)` returns `any` on the page, and the handlers in `main.ts` take `any`. A renamed channel or a changed
  payload breaks only at run time.
- **Each page copies the same styles:** the colour variables, buttons, the on/off switch, the status dot.

## The whole move (order agreed)

1. **The foundation and the settings** (this design).
2. **The panel:** «Відповіді» (`ui/drafts.html`) and «Підсумок» (`ui/summary.html`), with the shared tab head that `ui/panel.js` adds today.
3. **The toast card** (`ui/toast.html`, 434 lines: sizes, animation, timing).
4. **The small windows:** call, compact call view, sign-in, reactions, share, guide, the strip above Teams.

Each step gets its own design note or plan and its own commits. A page not moved yet stays as it is.

## Goals

- **The settings page on Vue.** It is rewritten as Vue single-file components with TypeScript and built by Vite. It looks
  and behaves exactly as today: every section, row, text, state and shortcut.
- **One schema per setting.** The type, the default, the allowed values or the check, the section, the kind of row and the
  text keys live in one entry. These all come from that schema:
  - `main.ts`'s `Settings` type, defaults and validation (`updateSettings`);
  - the page's rows.

  Adding a setting is one schema entry, its place in a section, and its texts.
- **A typed channel contract.** One description of each channel's arguments and result, shared by `main.ts`, the preload
  and the pages. The preload's allow-list is derived from it.
- **A foundation the next pages reuse.** It is made of:
  - a Vite multi-page build;
  - shared components;
  - one shared stylesheet;
  - the texts (`i18n`) and the window-top band (`frame`) as importable modules instead of page scripts.

## Non-goals

- **No change in look or behaviour.** Changes come later, one by one, shown as a picture first.
- **No other page moves in this step.** They keep `ui/*.html` with `i18n.js`, `frame.js` and `panel.js`.
- **The main process build stays as it is.** It is still built by `tsc`. No electron-vite, no dev server with hot reload.
- **No Pinia, router or UI kit.** One small page needs none of them (YAGNI); Vue's own reactivity and props are enough.

## Anti-goals

These count as failure even if the code got cleaner:

- The user notices any difference: a look, a missing behaviour, a text.
- The installer or the installed app breaks. This covers ASAR integrity, loading over `file://`, and the CSP.
- An existing `settings.json` loads differently. The migrations in `base.ts` (old model ids, old `wakeMode`) keep working.

## Constraints

- **Toolchain:** Electron 45.3, Node 24, TypeScript 7.0.2 for the main process (`tsc`).
- **CSP:** the page CSP has `script-src 'self'`. Vue's run-time template compiler would need `unsafe-eval`, so templates
  are compiled at build time.
- **Loading and access:** pages load from `file://` (`ui()` in `base.ts`). `ownPage()` lets only files under `ui/` call
  channels, so the built pages' folder must pass it.
- **Packaging:** electron-builder packs `dist/**` and `ui/**`.
- **Contracts kept with `main.ts`:**
  - texts through `i18n:get`;
  - the theme through `prefers-color-scheme`;
  - the window-top band through `frame:get` and the `frame` event (`html.framed`, `--frame-top`, `--frame-right`);
  - the fade-in once filled (`html.ready`) and the fade-out that `closeSettings()` starts by adding `html.leaving`;
  - `?at=<section>` opens a section (the guide asks for `ai`).
- **The settings layer also shows the guide** (`showSettings('guide')`). The guide stays vanilla until step 4.
- **Public repo:** no internal company or project names.

## Approaches considered

1. **Vite multi-page with Vue single-file components; the main process stays on `tsc`** — chosen. It changes only how
   pages are built. Later pages join the same Vite config.
2. **electron-vite** (main, preload and pages in one tool). It moves the main build too: more change than this needs.
3. **Vue without a build** (the global ES build, templates in the HTML). Rejected: it needs the run-time compiler, so
   `unsafe-eval` in the CSP, and templates are not type-checked.

Other frameworks were not weighed: the user chose Vue.

## Design

### Layout

- **`web/` is Vite's root.**
  - `web/settings/` holds the page: `index.html`, `main.ts` and its components.
  - `web/shared/` holds:
    - components: row, switch, status dot, spinner, the note that opens its full text on click;
    - `styles.css`: the variables and controls of today's `settings.html`;
    - `bridge.ts`: typed `invoke` and `on`;
    - `i18n.ts`: `t`, `plural`, `locale` and a ready promise;
    - `frame.ts`.
- **`src/shared/`** holds what both sides import: the settings schema and the channel contract. `tsc` compiles it for the
  main process. Vite imports the same TypeScript source.
- **Built pages go to `dist/ui/`.** `ui()` and `ownPage()` accept `dist/ui/` as well as `ui/`. When the move ends, `ui/`
  is gone.
- **Scripts:**
  - `build` runs `tsc`, then `vite build`; `start` and `dist` include it;
  - `check` type-checks the pages with `vue-tsc`;
  - `test` runs Vitest.

### Settings schema (`src/shared/settings.ts`)

**One entry per setting holds:**
- the value kind: on/off, text, a choice, a time, a model;
- the default;
- either the allowed choices or a pure check (maximum length, the Jira address pattern, the time format);
- the text keys: name, note, placeholder, and the texts of the choices;
- flags: hidden without a ready AI (today `data-ai`), hidden while AI is off (today `data-ai-on`).

**Checks that need the main process's state stay in `main.ts`** and are passed in: models offered by the AIs (`usable()`),
agents found (`agents.detectAgents()`).

**Derived from the schema:**
- the `Settings` type;
- the defaults;
- `validate(key, value)`;
- the choices list that replaces `OPTIONS`. It is used by `updateSettings` and by the `wakeMode` migration in `base.ts`.

**The sections** are a list of `{ id, title, intro?, rows }`. A row is either a setting's key or the name of a custom row.
The row order lives there.

**Custom rows are Vue components:**
- Jira token;
- AI programs;
- model check;
- agent;
- project folder;
- style with «learn it»;
- Teams state;
- self-check;
- shortcuts;
- test notification.

### Channel contract (`src/shared/ipc.ts`)

- **What it describes:** each channel's argument list and result type, and each event's payload.
- **Types only.** The preload runs sandboxed: that is Electron's default, and nothing sets `sandbox: false`. A sandboxed
  preload can `require` only `electron` and a few built-ins, so it cannot import the contract at run time.
  - It keeps its literal channel and event lists.
  - A type-only check makes `tsc` fail unless those lists equal the contract's names exactly, in both directions.
  - A renamed, added or removed channel then breaks the build, not the page.

  (My call. Rejected alternatives: bundling the preload, which changes the main build; asking the main process for the
  list with `sendSync`, which adds a channel; turning the sandbox off.)
- **Who uses it:**
  - the preload's allow-lists are checked against it (above);
  - `handle()` in `base.ts` is typed by it;
  - pages call `invoke('settings:set', patch)` and get `Settings` back.
- **Typed exactly now — the channels the settings page uses:** `i18n:get`, `settings:get`, `settings:set`, `settings:close`,
  `status:get`, `models:get`, `models:check`, `agents:list`, `dir:pick`, `jira:token`, `jira:tokenSet`, `style:learn`,
  `ai:login`, `ai:install`, `teams:show`, `teams:check`, `report:copy`, `notify:test`, `frame:get`, and the event `frame`.
- **The other channels** are listed with loose types until their page moves.

### Proof of «one to one»

- **Screens:**
  - Before the rewrite, the old page is captured to PNG with a fixed payload, no Teams and no user data. The payload
    covers settings, status, models, agents and the Jira token state. Captures are taken per section, light and dark,
    Ukrainian, wide and narrow (≤ 640 px).
  - After the rewrite, the new page is captured the same way and compared pixel by pixel. Every difference is either
    fixed or explained.
  - The harness is a throwaway Electron script with a stub `bridge`. It is not committed.
- **Behaviour, live on the user's from-source Soroka:**
  - saving on change; a refused value turns red and stays to be fixed;
  - the Jira token: save, delete, «works», «another address», «refused»;
  - «check models» with its spinner; «learn my style»;
  - AI program rows and «Sign in»; «Do not use AI» hides the AI rows; no ready AI hides the `data-ai` rows;
  - the status refreshes every 3 s;
  - Esc and ✕ close; `?at=ai` opens the AI section;
  - fade in and out; the window-top band;
  - a language change redraws in the new language; dark and light themes.
- **Unit tests (Vitest, the builder's call, cheap next to Vite):**
  - every default passes `validate`;
  - each choice setting lists its choices;
  - `validate` refuses wrong types and too-long text;
  - an old `settings.json` fixture loads as today.

### Check first, before building on it

- **`vue-tsc` under TypeScript 7.0.2.** Fallback if it does not run: a separate TypeScript 6 used only by `vue-tsc`.
- **Vite's module scripts over `file://` in Electron 45** under the page CSP, including the `crossorigin` attribute Vite adds.
- **ASAR integrity with the new files:** build the installer once and start the installed app.

### Starting point

The work runs on `master`, the user's only branch. It starts once the uncommitted work of the Teams-local-data plan has
landed, so no commit mixes the two:

- the window and card fixes, committed 2026-12-03;
- Task 4, the shadow chat list: committed after a working day of data, or dropped.

The «before» for every comparison is the settings page as committed at that point. If Task 4 lands, its rule is part of
it: a lost `store` part is not shown as broken in the self-check. (My call.)

## Left to the builder

- Component boundaries inside the settings page, beyond the shared ones named above.
- The exact Vite config and file names inside `web/`.
- Which pure checks move into the schema. Only checks that need the main process's state stay in `main.ts`.
