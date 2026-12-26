# A Channel's Summary, With Its Open Questions by Age — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the summary tab sums up a channel as it does a chat, and every open question says how many days it waits.

**Architecture:** `src/channelSummary.ts` (new) picks a channel's posts for a period, and the older ones nobody answered, out of what
`store.channelThreads` reads. `src/summary.ts` makes the request of them; `src/cite.ts` puts the open questions of any summary in order and
counts their days from the message each names. The tab gets the channels in its list and the days in the links.

**Tech Stack:** Electron 45, TypeScript, Vue, vitest. Nothing new is installed.

**Spec:** `docs/superpowers/specs/2026-12-26-channel-summary-design.md`

## Global Constraints

- Nothing is opened in Teams, nothing is marked read, the screen is never read instead.
- The channels listed: something written there in the last 30 days, the latest first.
- Periods of a channel: `d0`, `d1`, `d7`, `d30`.
- Read: every post with a message in the period, whole; at most 40 posts and 300 messages, the latest first; the status line says when there were more.
- Older posts nobody answered: the last 30 days, no reply at all, at most 20, for «Відкриті питання» alone.
- «Не в ШІ»: such a channel only without AI; such a person's messages out before the request; a post whose only answer is theirs is not offered as unanswered.
- The days are counted by Soroka, from midnight to midnight; an asked-today question has none; a question with no message stays without days, at the end.
- The log has counts only.
- Every text in `src/i18n.ts` in uk, en, ru. Tests use made-up people («Олена Приклад», «Команда · Загальний»).
- Commits by path, English, no Co-Authored-By.

## Review Focus

- An answer by somebody hidden: the question is neither shown as unanswered nor hinted at — Task 1 test.
- A thread of 200 replies, a bot's post of 20,000 characters: the request stays bounded, the post itself stays — Task 1 test.
- The AI writes the section's name with a colon, or leaves a blank line after it, or names no message: nothing is lost or moved elsewhere — Task 1 test.
- A summary kept by an older version, and one opened again days later: shown as it was made — Task 2 test.
- Teams' local data off or the channel gone: said so, no chat opened on the screen in its place — Task 1 test.

---

### Task 1: The channel in a summary's request, the days of open questions

**Files:**
- Create: `src/channelSummary.ts`, `test/channelSummary.test.ts`
- Modify: `src/storePage.ts` (`conversations` gives the channels' last message time), `src/store.ts` (`channelList`), `src/storeMap.ts` (`shown`, from `askAll.ts`),
  `src/askAll.ts`, `src/chatSearch.ts` (exports `clip`), `src/cite.ts` (`aged`, a part's `note`), `src/summary.ts`, `src/shared/drafts.ts`, `src/i18n.ts`
- Test: `test/channelSummary.test.ts`, `test/cite.test.ts`, `test/summary.test.ts`, `test/storePage.test.ts`

**Interfaces:**

```ts
// src/store.ts: the channels something was written in for the last 30 days, the latest first; Teams gives no times: all, by name. []: no local data
export async function channelList(now?: number): Promise<{ id: string; title: string }[]>;
// src/channelSummary.ts
// parts: the period's posts, each a part with its thread, by the time they were written; old: those nobody answered; of: how many posts the period has;
// from: the earliest message of the period; short: Teams keeps the channel here only since then
export async function channelPosts(id: string, title: string, since: number, plain: boolean, now?: number):
  Promise<{ parts: PostPart[]; old: PostPart[]; of: number; from: number; short: boolean } | undefined>; // undefined: nothing in the period
export type PostPart = { id: string; title: string; post: string; msgs: Message[]; note?: string };
// src/cite.ts: the open questions, the oldest first, each one's first link with the days it waits
export function aged(text: string, refs: Ref[], head: string, now?: Date): { text: string; refs: Ref[] };
// src/shared/drafts.ts: Ref.wait?: number; Summary.posts?: { read: number; of: number }
```

- [ ] **Step 1: Failing tests.** `channelPosts`: the period's posts whole, an old post answered in the period too; the limits (40 posts, 300 messages, 60 a thread
  with the post itself, 1,500 characters a message, 60,000 in all); unanswered ones of the last 30 days (not answered by its own author's addition; not one
  answered by a hidden person); a hidden person's posts out; only theirs in the period: `sum.allSkipped`. `aged`: order, days over midnight and the clocks' change, a colon, a
  blank line, no link, text after the section, links elsewhere unmoved. `windowAnswer` for a channel: the request's rules and parts, links with their post, `posts`, a
  question, without AI (its links open posts), no local data; a chat's summary gets days.
- [ ] **Step 2:** `npx vitest run test/channelSummary.test.ts test/cite.test.ts test/summary.test.ts` → FAIL. **Step 3: Implement.**
- [ ] **Step 4:** PASS; mutants; the request tried on a real AI with a made-up channel.
- [ ] **Step 5: Commit** — `A channel's posts in a summary, and the days its open questions wait`

### Task 2: The tab

**Files:** Modify `src/main.ts` (`chats:list`), `web/summary/App.vue`, `web/summary/Cited.vue`, `src/i18n.ts`, `README.md`, `README.uk.md`; Test `test/ui/summary.mts`,
`test/ui/shots.mts`

**Interfaces:**
- Consumes: `store.channelList`, `Ref.wait`, `Summary.posts` (Task 1).
- Produces: `chats:list` gives channels as `ChatItem` with `type: 'channel'`, after the chats.

- [ ] **Step 1: Failing checks.** The group «Канали» after the chats, none without channels; a channel picked: four periods, the user's other period kept for the chats, no agent, no
  code, no reply; the hint; the status line with posts, and with more than were read; the days in a link; ticking several offers no channel; the last summary of a
  channel; an older version's summary.
- [ ] **Step 2:** FAIL. **Step 3: Implement.** **Step 4:** PASS, all checks, pictures light and dark looked at.
- [ ] **Step 5: Commit** — `Channels in the summary tab`
