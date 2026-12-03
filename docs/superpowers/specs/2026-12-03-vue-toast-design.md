# The toast on Vue (stage 4, the last of the pages' move)

Asked for by the user 2026-12-03 («начинай») after stage 3. Stages 1–3 built everything this one reuses: Vite pages under
`web/`, `web/shared/*`, the typed channel contract (`src/shared/ipc.ts`, `windows.ts`), the offscreen checks in `test/ui/`
(`all.cjs`, the stub's `answers`/`atLoad`/`slow`/`fail`, `<page>.shots.cjs`).

## What and why

The message card in the screen corner (`ui/toast.html`, 434 lines: ~100 of CSS, ~300 of script) is the last page built by
hand, and the most used. It shows a message or a chat's run of messages, and acts on it in place: reply with ✨ variants,
Teams' quick reactions, «Коротко» (the AI's brief), «Запитати» (a question about the messages, carried on in «Підсумок»),
the agent, «⋯» (all reactions, later, the card's own actions); the guide's sample card explains each button instead of
acting. It moves to Vue as the other pages did: the same look and behaviour, every channel it uses typed. With it,
`ui/toast.html`, `ui/i18n.js`, the `ui/` folder and main's `ui()` go.

- **Goal:** parity, proven as before: checks that pass on the old page and the new one, screenshots equal.
- **Non-goals:** no new features. `src/toast.ts` (the queue, the card window, its place, `life`, the 60 s guard) stays.
- **Anti-goals:** a card that leaves under the user (typing, reading, waiting on what they asked, a menu open) or never
  leaves; a sample card that acts; an answer landing on the next card; a text from Teams rendered as HTML.

## Approaches

1. **One Vite page, `web/toast/`, the card split by what the user does (chosen):** the messages (runs, «↑ N earlier»,
   the brief or answer), the reply row (field, ✨, ➤, quick replies, reactions), the menus. One place for the card's
   timers, the parts take what they show.
2. **One component as the old page.** Rejected: 300 lines of state and DOM; the parts have no state of their own to
   share wrongly, so they split cleanly.
3. **Several agents at once.** Rejected: one page; parallel work on it would only trade parity for speed.

## Decided

- One agent on the most capable model does it in a worktree of its own, the way stage 3's windows were done; the
  controller reviews and puts it on `master`.
- The card's timers (life, the 2-minute idle of an open field, hold while hovered or a menu is open, hold while a request
  waits) are the old page's rules, in one place; the checks drive them with a fake clock, not by waiting.
- `toast` is listened to before anything is awaited (it comes on `did-finish-load`), as `web/summary/preset.ts`.
- The page keeps today's `img-src` (`data:` for the app's icon, Teams' CDN for the quick reactions' pictures, the font's
  glyph when they do not load).
- The sample card stops every click but ✕ in the capture phase, as today.

## Left to the builder

- Where the card's look is shared with the sign-in and call cards (`web/signin`, `web/call`): only if the CSS really is
  the same; otherwise each keeps its own.
- The exact split into components.
