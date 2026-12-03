# The panel on Vue (stage 2 of the pages' move)

Approved by the user 2026-12-03 («да подходит план»). Stage 1 (the foundation and the settings) is
`2026-12-03-vue-pages-foundation-and-settings-design.md`; this one reuses everything it built: Vite pages under `web/`,
`web/shared/*` (bridge, i18n, frame, Row/Note/StatusDot, styles), the typed channel contract, the offscreen checks in `test/ui/`.

## What and why

The panel on the right of the Teams page has two tabs, each its own page: «Відповіді» (`ui/drafts.html`, 170 lines) and
«Підсумок» (`ui/summary.html`, 218), with one head on both (`ui/panel.js`: the tabs, the count of cards waiting, ✕). They
build their DOM by hand and use 20 channels typed `Loose`. They move to Vue as the settings did: the same look and the same
behaviour, components instead of hand-built DOM, every channel they use typed.

- **Goal:** parity, proven the way stage 1 proved it: screenshots of the old and the new page equal, and behaviour checks
  that pass on both.
- **Non-goals:** no new features. The panel in `src/main.ts` (one `WebContentsView` per tab, kept till the panel closes, so a
  summary goes on while «Відповіді» is shown) stays as it is.
- **Anti-goals:** a message's text rendered as HTML (`v-html`); a card losing what the user typed when the list refreshes.

## Approaches

1. **Two Vite pages and one shared head component (chosen).** `web/drafts/`, `web/summary/`, `web/shared/PanelHead.vue`.
   Main loads `built('drafts')` / `built('summary')`. Nothing changes in how the panel lives.
2. **One page with both tabs.** Rejected: main keeps each tab's page alive on purpose (a running summary); one page would
   change that for no gain.
3. **Leave the panel for later.** Rejected: the user's order is settings → panel → toast → small windows.

## Decided

- The card of an answer is a component (`DraftCard.vue`); the list keeps a card per `n` and updates it in place, as today.
  A card's field keeps the user's text: the app's text replaces only the app's own older text (today's `placed` rule).
- The summary page splits by what the user does: the chat and the period, the buttons, the talk/result. The preset
  (`summary:preset`) is listened to before anything is awaited, as today (it comes right after the load).
- Types the pages need (`Draft`, `Msg`, `Summary`, the summary preset, the chat picker's item) move into `src/shared/`, the
  way `AiInfo` did; `src/base.ts` re-exports them.
- The picker's list is the app's (`chats:list`: the 25 newest chats and every other one with a message in the last 2 weeks,
  commit after `ab4418c`), not the page's concern.

## Left to the builder

- Shared components beyond the head: only where two pages really share markup (rule: no wrapper for one or two callsites).
- How the panel's colours sit next to `web/shared/styles.css` (the panel's palette has `--card`, `--chip`, `--error`).
- Whether `ui/frame.js` and `ui/i18n.js` can go (other `ui/` pages may still load them).
