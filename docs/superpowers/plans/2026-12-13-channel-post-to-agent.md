# «↗ Агент» on a channel post — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** a «↗ Агент» button under every post in Teams' channel view hands the post, its replies and pictures to the agent.

**Architecture:** the page draws the button (teamsUi render) and reports `{conv, mid, total}` through a binding. Main reads
the thread from Teams' local data: a new storePage op `thread`, plus `store.postThread`, which opens the thread when replies are
missing. It hands the thread over through a new AgentSource kind in agentuse.handOff.

**Tech Stack:** Electron 45, TypeScript, vitest.

**Spec:** docs/superpowers/specs/2026-12-13-channel-post-to-agent-design.md

## Global Constraints

- No names or message texts in the log: counts and ids only. Teams' local data is read only.
- Commits only after the user's ok, by path, English, no Co-Authored-By. A picture of the real button before the commit. No version bump.
- Files with CRLF keep CRLF (python edits normalize and restore).

## Review Focus

- A post without `response-surface` or `data-mid` (a system post, a deleted one): no button, nothing sent.
- A forged binding payload (any page script can call it): main rejects anything but the exact shapes.
- Teams re-renders the post: the button comes back once, never twice.
- The thread view opened by Soroka is closed again, even when the read fails.
- A post 8 days old with a reply today: the button is there. A post with its newest reply 8 days ago: none.
- AI turned off while the channel is open: the buttons go at the next push of the page state.

---

### Task 1: the thread from local data

**Files:** Modify `src/storePage.ts` (StoreArg, StoreMessage.subject, the op), `src/store.ts` (`postThread`, `placeOf`).
Test: `test/storePage.test.ts`, new `test/postThread.test.ts`.

**Interfaces:**
- storePage op `{ op: 'thread'; suffix: string; id: string; root: string }` → `{ msgs: StoreMessage[]; oldest: number | null }`.
  It reads `replychains-2` with `IDBKeyRange.only([id, root])` and keeps only the record with `conversationId === id &&
  replyChainId === root`. The messages are filtered and mapped exactly as op `messages` does: the same code, moved into an
  inner helper. `StoreMessage.subject?: string` = the message's `properties.subject` when it is non-empty.
- `store.postThread(conv: string, mid: string, total: number, open: () => Promise<() => Promise<void>>): Promise<teams.Message[] | null>`.
  - It returns null when the store is off.
  - When the replies (messages − 1) are fewer than total, it calls `open()` once, which returns `close`. It reads again every
    500 ms for up to 10 s, until replies ≥ total, then calls `close()` in a finally.
  - The root's subject is prefixed to its text: `${subject}\n\n${text}`.
- `store.placeOf(conv: string): string` = `last?.places[conv] ?? ''`.

- [ ] Test (storePage): two chains in the store, one of another post → op `thread` returns only the asked chain's messages,
  oldest first, the root with `subject`. A system message and a deleted one are out. The fake gets `IDBKeyRange: { only: () => null, bound: () => null }`.
- [ ] Test (postThread): mock `../src/teams` storeRun and `../src/base`.
  - total 0 → one read, open not called.
  - total 3, the first read has root + 2, the second has root + 3 → open once, close once, 4 messages; the root text starts with the subject.
  - The read never fills → close is still called after 10 s (fake timers), and the messages there are returned.
- [ ] Run → FAIL (op/function missing). Implement. Run → PASS.

### Task 2: the button, the binding, the hand-off

**Files:** Modify `src/teamsUi.ts` (UI_CSS `.tb-post`, `PageUi.post`, render, bind `tbPost`, exported `postRef`), `src/titleBar.ts`
(`pageUi().post`), `src/pageLoad.ts` (pass the post handler to watchUi), `src/agentuse.ts` (AgentSource `{ title; post: PostRef }`,
the handOff branch, `postToAgent(ref)`), `src/i18n.ts` (`post.tip`, `err.postNoData`). Test: `test/teamsUi.test.ts`.

**Interfaces:**
- `type PostRef = { conv: string; mid: string; total: number }`.
- `postRef(payload: string): PostRef | null`. It needs JSON with mid `/^\d{1,20}$/`, conv `/^19:[\w.-]{1,200}@thread\.(tacv2|skype)$/`
  and total an integer 0..10000; anything else is null.
- `PageUi.post: { label: string; tip: string } | null`. null when AI is off or no agent is found; the page then removes every `[data-tb-post]`.
- Page render: for each `[data-tid="channel-pane-message"][data-mid]` that has a `[data-tid="response-surface"]` and a
  `[data-tid="channel-message-reaction-summary"]` and whose latest activity is recent, one `button.tb-post[data-tb-post]` right after the reactions row, never a
  second one.
  - Recent: `Date.now() − max(mid, every [id^="timestamp-"] id in the post's li) < 7 days`.
  - A post that ages out loses its button at the next render. Its click calls `w.tbPost(JSON.stringify({conv, mid, total}))`.
- `watchUi(icon, onAct, onBar, onPost: (ref: PostRef) => void)`. pageLoad passes `ref => void postToAgent(ref)`.
- `postToAgent(ref)` in agentuse:
  - it runs toAgent with `{ title: store.placeOf(ref.conv) || 'Teams', post: ref }`;
  - then the toast `card.agentDone` with the name, or an error toast;
  - a second click on the same post while the first runs is ignored.
- handOff `'post' in src`: `working(busy.handoff)` → `store.postThread(...)`. open = a page run that clicks
  `#response-summary-<mid>` and returns a close that clicks `[data-tid="close-l2-view-button"]`. null → `err.postNoData`.
  Then pictures and lines go as in the chat branch: the picture mapping is moved into one helper used by both branches.
- i18n:
  - `post.tip`: «Передати агенту» / "Hand to the agent" / «Передать агенту»;
  - `err.postNoData`: «Локальні дані Teams недоступні — пост не прочитати» / "Teams' local data is not available: the post
    cannot be read" / «Локальные данные Teams недоступны — пост не прочитать». The label reuses `card.agent`.

- [ ] Test (teamsUi): postRef takes the good payload. It returns null for a conv of a chat (`19:x@thread.v2`), an mid with
  letters, total −1 or 1.5, and broken JSON.
- [ ] Run → FAIL. Implement. Run → PASS. Full suite: tsc, vitest, check, test:ui (it includes emit-check of the page functions).
- [ ] Build the installer, install after the user quits from the tray. Live check in pos20.general:
  - the button under each post;
  - a click → the agent opens with chat.md: subject, replies, the picture;
  - a post with collapsed replies → the thread view opens and closes.
- [ ] A screenshot of the real button to the user → after «да», commit the feature by path; the docs go in their own commit.
