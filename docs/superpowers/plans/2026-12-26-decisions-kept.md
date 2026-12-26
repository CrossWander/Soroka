# The Decisions Kept, the Replaced Ones Marked — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** what the summaries call a decision stays in one list with links, and a decision that a later one changed stands under it.

**Architecture:** `src/cite.ts` gives a section's points with their links (the parsing `aged` has already). `src/decisions.ts` (new) keeps them in the
encrypted state, gives a chat's kept ones to its next summary's request and marks those the AI says were replaced. The summary tab
gets a list of its own, as the nest has.

**Tech Stack:** Electron 45, TypeScript, Vue, vitest. Nothing new is installed.

**Spec:** `docs/superpowers/specs/2026-12-26-decisions-kept-design.md`

## Global Constraints

- No AI request more than today, nothing read that the user did not ask for.
- Kept: points of «Вирішили» with a link, from the AI's summary of one chat or one channel; not from an agent's, a question's, several chats' or the one without AI.
- With a request: up to 30 of the chat's latest kept decisions, `[d1]`…; none with a link to a message of a person on «Не в ШІ», or with such a name in its words.
- Kept a year, 500 at most, the oldest go first; in `texts.bin`, encrypted.
- ✕ is for good: the same message summed up again does not bring it back, and its words are not kept.
- The log has counts only.
- Every text in `src/i18n.ts` in uk, en, ru. Tests use made-up people («Олена Приклад», «Команда каси»).
- Commits by path, English, no Co-Authored-By.

## Review Focus

- Two decisions from one message, summed up again in another wording: neither is lost, neither is doubled — Task 1 test.
- The AI names a number that was never given, or marks the same decision as changed by itself, or a later one as changed by an earlier one: nothing is struck through — Task 1 test.
- The decision that replaced another is removed: the older one holds again — Task 1 test.
- `[m12, d3]` in one bracket, `[d3]` in another section or alone on a line: no number is left in the summary's text — Task 1 test.
- A summary kept by an older version, without links or of a chat Teams no longer lists: the first fill neither fails nor makes up a name — Task 1 test.

---

### Task 1: Keeping them, and the request

**Files:**
- Create: `src/decisions.ts`, `test/decisions.test.ts`
- Modify: `src/cite.ts` (the section's parsing out of `aged`; `pointsIn`, `replacing`), `src/summary.ts` (`windowAnswer`), `src/base.ts` (`decisions` among the
  encrypted texts, `decisionsFilled`), `src/shared/drafts.ts` (`Decision`), `src/i18n.ts`
- Test: `test/decisions.test.ts`, `test/cite.test.ts`, `test/summary.test.ts`, `test/state.test.ts`

**Interfaces:**

```ts
// src/shared/drafts.ts. at: the time of its first message; by: the one that replaced it; gone: taken out by the user, no words kept
export type Decision = { id: string; chat: string; title: string; text: string; refs: Omit<Ref, 'at' | 'wait'>[]; at: number; by?: string; gone?: true };
// src/cite.ts: a section's points that have links, in one line each, without their marks; and the [d3] taken out of an answer, by the section's point
export function pointsIn(text: string, refs: Ref[], head: string, others: string[]): { text: string; refs: Decision['refs'] }[]; // [] for a point without a link: text ''
export function replacing(answer: string, head: string, others: string[]): { answer: string; over: number[][] };
// src/decisions.ts
export const keptFor: (chat: string) => Decision[];              // what the next request gets, the latest 30, by time
export const withKept: (req: Request, kept: Decision[]) => Request;
export function keep(chat: string, title: string, found: { text: string; refs: Decision['refs']; over?: number[] }[], given?: Decision[], now?: number): void;
export async function decisions(): Promise<Decision[]>;          // for the tab: none gone; the first time filled from the kept summaries
export function removeDecision(id: string): Decision[];
```

A new point is a kept decision again when they share a message and a third of the shorter one's words (stems of 5 letters); its words are then
renewed. A taken-out one matches by its first message alone, after the others. A replaced one must be older than the one that replaces it.

- [ ] **Step 1: Failing tests.** `pointsIn` and `replacing`: marks, second lines, no link, `[m1][d2]`, `[m1, d2]`, `(…[d2])`, a `d` alone on a line, in another section. `keep`: new ones, the same
  message in other words, two from one message, a shared second message, replaced, the wrong ways to replace, the year and the 500, a renamed chat. `removeDecision`. `keptFor`: 30,
  not the replaced, gone or hidden ones. The first fill. `windowAnswer`: the request with and without kept ones, what is kept after it, not for a question, an agent, several
  chats, without AI. `state`: in `texts.bin` alone.
- [ ] **Step 2:** `npx vitest run test/decisions.test.ts test/cite.test.ts test/summary.test.ts test/state.test.ts` → FAIL. **Step 3: Implement.**
- [ ] **Step 4:** PASS; mutants; the request tried on a real AI: one decision changes a kept one, one only looks so, one repeats it.
- [ ] **Step 5: Commit** — `The decisions of the summaries kept, the replaced ones marked`

### Task 2: The list in the tab

**Files:** Create `web/summary/Decisions.vue`, `web/summary/Src.vue` (a message's link, out of `Cited.vue`), `web/summary/decided.ts` (pure: the list by time with the
replaced ones under each, the search, the marked words), `test/decided.test.ts`; Modify `web/summary/App.vue`, `web/summary/Cited.vue`, `src/main.ts`, `src/preload.ts`,
`src/shared/ipc.ts`, `src/i18n.ts`, `README.md`, `README.uk.md`; Test `test/ui/summary.mts`, `test/ui/shots.mts`, `test/ui/fixture.json`

**Interfaces:**
- Consumes: `decisions`, `removeDecision`, `Decision` (Task 1).
- Produces: IPC `decisions:get: () => Decision[]`, `decisions:remove: (id: string) => Decision[]`; the pick `=` in the list of chats.

- [ ] **Step 1: Failing tests and checks.** The order, a chain of three, one whose replacer is gone, the search over the text, the chat, the authors and the replaced ones; the pick after
  «★ Спитати всі…», no period, no AI buttons, the links, ✕, copying what is shown, the empty list, nothing found, without AI.
- [ ] **Step 2:** FAIL. **Step 3: Implement.** **Step 4:** PASS, all checks, pictures light and dark looked at.
- [ ] **Step 5: Commit** — `The decisions in the summary tab`
