# The kept texts of chats are encrypted — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Soroka's own copies of chat texts and names lie on the disk encrypted, and the log names no chat.

**Architecture:** `state` stays one object in memory. On the disk `saveState` splits it by key: the six keys with texts go to `texts.bin`
through `sealed.ts` (DPAPI), the rest to `state.json`. The six are read first thing after the app is ready, by a callback base.ts registers
at its load, so before any other module's.

**Tech Stack:** Electron 45 `safeStorage`, TypeScript, vitest.

**Spec:** docs/superpowers/specs/2026-12-25-state-sealed-design.md (e02d436)

## Global Constraints

- The six keys: `drafts`, `seen`, `asked`, `summaries`, `calls`, `autoSend`. The files: `texts.bin`, `texts.bad.bin`, `state.json`.
- Never in plain text instead: with no encryption the texts stay in memory.
- `texts.bin` is written before `state.json` loses the keys, and only when its content changed.
- Nothing is saved before the texts are read.
- The log holds counts, ids and states: no names, no texts.
- Made-up people only in the tests; no company names anywhere.

## Review Focus

- A first start broken off before the guide is closed: `firstRun` lives on `state.json` not being there, so the read at the start must not
  create it — Task 1 test.
- The app killed between the two writes of the first move: the six keys are in both files; the next start doubles no call — Task 1 test.
- `texts.bin` held by another program (an antivirus) at the start: the cards are not lost for good — Task 1 test.
- The disk full while the texts are written: `state.json` keeps what it had — Task 1 test.
- A summary asked for a chat on «Не в ШІ»: its name is in the error the user sees, not in the log — Task 2 test.

---

### Task 1: The six keys in `texts.bin`

**Files:**
- Modify: `src/base.ts` (state, clean-ups, `saveState`), `README.md`, `README.uk.md` (the line «Your data stays local»)
- Test: `test/state.test.ts` (new; the first with the real base.ts: `electron` and `../src/ai` stood in, a folder of its own as userData)

**Interfaces:**
- Consumes: `readSealed(file)`, `writeSealed(file, value)` of `src/sealed.ts`.
- Produces: `state`, `saveState()` as before; `openTexts(): void`, called by base.ts itself in `app.whenReady().then(…)`.

- [ ] **Step 1: The failing tests** — in each: files put into the folder, base.ts loaded anew, `whenReady` resolved by hand.
  - `the texts go to texts.bin, encrypted; state.json has none of the six keys`: after `saveState()`, `JSON.parse(state.json)` has no key
    of the six and no «Олена Приклад»; `texts.bin` decrypted has them all; `state` in memory is whole.
  - `the first start after 0.37.0`: a `state.json` with all six: after ready they are in `texts.bin`, gone from `state.json`, `nextDraft` kept.
  - `a step back and forward`: `texts.bin` has cards 1, 2 and a call; `state.json` has card 3, a newer `seen` of one chat and a call:
    afterwards cards 1, 2, 3, the newer `seen`, both calls.
  - `both files with the same after a kill between the writes`: one call stays one call.
  - `nothing is saved before the texts are read`: `saveState()` before ready writes neither file.
  - `a first start creates no state.json`: ready with an empty folder: neither file is there; `firstRun` is true.
  - `not decrypted: kept aside as texts.bad.bin, one log line, no cards; the next save writes a new texts.bin`.
  - `held by another program: the texts live in memory this run, texts.bin is not touched`: the read throws `EBUSY`.
  - `no encryption: in memory only, state.json without them, one log line`.
  - `the same content is not written again`: two saves, one write of `texts.bin`; a changed card: two.
  - `texts.bin not written (the disk full): state.json keeps what it had`.
  - `the clean-ups of the cards still happen`: `busy` gone, a handled card of 8 days ago gone, a call of 61 days ago gone, 300 of `seen` stay.
- [ ] **Step 2: Run them** — `npx vitest run test/state.test.ts`; expected: FAIL (no `texts.bin`).
- [ ] **Step 3: Implement in `src/base.ts`.** `openTexts()`: no encryption → a log line, `held = true` (texts are not written this run). The file
  read apart from its decryption: a read error → a log line, `held = true`; a decryption or JSON error → renamed to `texts.bad.bin`, a log
  line. Then each key joined, what `state.json` brought over what `texts.bin` had: records by key, lists with equal items once. Then the
  clean-ups of the cards, `seen`, `calls` (moved from the module's load). Then, only if `state.json` had any of the six, `saveState()`, its
  error logged. `saveState()`: nothing before `openTexts`; `texts.bin` first (if not held and changed), then `state.json` without the six.
- [ ] **Step 4: Run them** — PASS; then all: `npx vitest run`, `npm run check`.
- [ ] **Step 5: README, both languages**: the cards, summaries and calls are kept encrypted by Windows for the user's account
  (`texts.bin`); Teams' own data beside them is not, as in any browser.
- [ ] **Step 6: Commit** — `Kept cards, summaries and calls are encrypted by Windows in a file of their own, not plain in state.json`

### Task 2: No chat names in the log, no leftovers of a crash

**Files:**
- Modify: `src/base.ts` (`logged`), `src/summary.ts:51,57`, `src/watcher.ts:335`, `src/filters.ts` (`notToAi`), `src/drafts.ts:283`, `src/ai.ts`
  (`setup`), and whatever else logs an error that names a chat (grep `errorText(e)` by the callers of `notToAi`)
- Test: `test/state.test.ts` (`logged`), `test/summary.test.ts`, the watcher's Activity test (`test/channelToast.test.ts`), the test of `ai.ts`

**Interfaces:**
- Produces: `forLog(e: unknown): string` in `src/base.ts`: the error's `plain` if it has one, else its message.

- [ ] **Step 1: The failing tests**
  - a summary done logs `summary: 3 messages`, a question `question: 3 messages`, a digest `summary: 2 chats`; failed: `summary: <why>`; no title.
  - a chat on «Не в ШІ»: the error's message names it, the log line is `summary: a chat on the «Не в ШІ» list`; the same through `logged`.
  - an Activity card logs `activity: replyToReply in a channel`.
  - `setup(dir)` removes `prompt-….txt` older than a day, leaves a fresh one (a second run may be using it) and every other file.
- [ ] **Step 2: Run them** — FAIL. **Step 3: Implement. Step 4: Run them** — PASS; then everything, UI checks too.
- [ ] **Step 5: Commit** — `The log names no chat; system texts left by a crash go at the start`
