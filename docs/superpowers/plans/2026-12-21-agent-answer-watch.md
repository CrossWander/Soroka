# A colleague's answer to an agent's message, back to the agent — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a new message in a chat where an agent's message went within 3 days says on its card that it answers the agent, and its «↗ Агент» hands the chat over from the agent's message.

**Architecture:** pure rules in `src/askAnswers.ts` (which sent agent card a new message answers; the 3-day watch) and `src/summary.ts` (the hand-off's range), wired thinly into the send (`drafts.ts`), the scan and the card (`watcher.ts`) and the hand-off (`agentuse.ts`).

**Tech Stack:** Electron 45 + TypeScript, vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-agent-answer-watch-design.md`

## Global Constraints

- 3 days: `AGENT_WATCH_MS = 3 * 86_400_000`, one constant for the mark and the question's watch.
- No second «no answer» timer: the existing one with the user's setting (240 min) stays as is.
- Texts uk/en/ru: «Відповідь на питання агента · {project}» / «An answer to the agent’s question · {project}» / «Ответ на вопрос агента · {project}»; «Відповідь на повідомлення агента · {project}» / «An answer to the agent’s message · {project}» / «Ответ на сообщение агента · {project}».
- The log: counts and numbers only, never a text or a title.

## Review Focus

1. A message that came before the agent's send (the card made late) is not marked — `agentReplyTo` test «before the send».
2. Two agent messages into one chat: the newer one counts — test «the latest».
3. A card the user turned down (rejected) or still pending is not an agent's message — test «only sent».
4. The user picked another period under ▾ on that card: their pick wins — `handoffRange` test.
5. The card's own hint (AI busy, failed, ready) must not hide the mark — the hint joins both (Task 2 step).

---

### Task 1: the rules

**Files:** Modify `src/askAnswers.ts`, `src/summary.ts`, `src/shared/drafts.ts`; Test `test/askAnswers.test.ts`, `test/handoffRange.test.ts` (new)

**Interfaces — Produces:**
- `Draft.sentAt?: number` (shared/drafts.ts): when the card was sent; `Draft.agentReply?: AgentReply` with `export type AgentReply = { project: string; at: number; question: boolean }`.
- `export const AGENT_WATCH_MS = 3 * 86_400_000` and `export function agentReplyTo(drafts: Record<string, Pick<Draft, 'chatId' | 'status' | 'from' | 'project' | 'sentAt' | 'ask'>>, chatId: string, at: number): AgentReply | undefined` (askAnswers.ts): the latest card with `status 'sent'`, `from 'ai'`, this chat, its send (`sentAt ?? ask.sent`) at or before `at` and within `AGENT_WATCH_MS` of it.
- `watched(ask, now)` uses `AGENT_WATCH_MS` instead of a day.
- `export function handoffRange(period: string, since?: number): Range` (summary.ts, Range exported): `since` given and period `'q'` → `{ since: since - 5_000 }` (5 s of clock drift, as answersIn); else `range(period)`.

- [ ] Step 1: tests — `agentReplyTo`: a question 1 day before → `{ project: 'p', at, question: true }`; a reply card (no ask, `sentAt`) → `question: false`; 3 days + 1 ms → undefined; message before the send → undefined; another chat → undefined; `pending` / `rejected` / no `from` → undefined; two sent → the newer. `watched`: sent + 2.5 days true, + 3 days + 1 false (the day case in the reaction test moves to 3 days). `handoffRange`: ('q', 10_000) → `{ since: 5_000 }`; ('d7', 10_000) and ('q', undefined) → `range(...)` of the same period.
- [ ] Step 2: run `npx vitest run test/askAnswers.test.ts test/handoffRange.test.ts` — FAIL (not exported / day watch).
- [ ] Step 3: implement as above.
- [ ] Step 4: the same run — PASS.

### Task 2: wiring

**Files:** Modify `src/drafts.ts` (send), `src/watcher.ts` (scan, announce), `src/agentuse.ts` (draft:agent, handOff), `src/i18n.ts`

**Interfaces — Consumes:** Task 1's names.

- [ ] Step 1: send: `if (d.from === 'ai') d.sentAt = Date.now();` beside `d.status = 'sent'`.
- [ ] Step 2: scan: for the new card and for a message joining a card, `agentReply = agentReplyTo(state.drafts, c.id, c.lastAt ?? Date.now())` — set on the draft when found (a joining message keeps the card's older mark when it finds none); `log(\`card #${n}: answers an agent's ${question ? 'question' : 'message'}\`)` once when set.
- [ ] Step 3: announce: the hint is the mark and the card's own hint joined with « · » (mark first); keys `card.agentQuestion`, `card.agentReply` in i18n.ts with the Global Constraints' texts.
- [ ] Step 4: `AgentSource` chat form gets `since?: number`; handOff takes `handoffRange(src.period, src.since)`; draft:agent passes `since: d.agentReply?.at`.
- [ ] Step 5: `npm run build`, `npm run check`, `npx vitest run`, `node test/ui/all.mts` — all green; a toast shot with the mark for the user (visual change: picture first).
