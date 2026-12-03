# The small windows on Vue (stage 3 of the pages' move)

Approved by the user 2026-12-03 («давай»), with the order changed: the small windows go before the toast (now stage 4), so
the guide moves at once, and the code the windows sized to their card share exists before the toast needs it. Stages 1–2
(`2026-12-03-vue-pages-foundation-and-settings-design.md`, `2026-12-03-vue-panel-design.md`) built everything this one
reuses: Vite pages under `web/`, `web/shared/*`, the typed channel contract, the offscreen checks in `test/ui/`.

## What and why

Seven pages in `ui/` still build their DOM by hand and use channels typed `Loose`: the first-run guide (`guide.html`, 199
lines), reactions (`react.html` 95 + `reactions.js`, Teams' 1660 reactions), the screen picker (`share.html`, 59), the
sign-in card (`signin.html`, 90), the strip over Teams when Teams' header is not the title bar (`strip.html`, 79), the
incoming call card (`call.html`, 114), the call's compact window (`mini.html`, 153). They move to Vue as the settings and the
panel did: the same look and behaviour, components instead of hand-built DOM, every channel they use typed.

- **Goal:** parity, proven as before: behaviour checks that pass on the old page and the new, screenshots equal.
- **Non-goals:** no new features. Main's windows stay as they are: sizes, places, transparency, always-on-top, when they
  open and close.
- **Anti-goals:** a text from Teams (a caller's name, Teams' own button labels, a chat title, a window's name) rendered as
  HTML; an event main sends as the page loads (`ring`, `signin`) missed; the call card slower to come up.

## Approaches

1. **One Vite page per window (chosen).** `web/guide/`, `web/react/`, `web/share/`, `web/signin/`, `web/strip/`,
   `web/call/`, `web/mini/`; main loads `built(name)`. Each is its own window with its own life today; that stays.
2. **One page with a route per window.** Rejected: one bundle loaded into seven windows, routing for nothing.
3. **Leave the small windows old.** Rejected: the user wants the guide moved, and `ui/frame.js` / `ui/i18n.js` stay
   duplicated for as long as old pages need them.

## Decided

- Order, one task and one commit each: guide, reactions, screen picker, sign-in, strip, call card, compact call window.
- With the guide moved, `ui/frame.js` goes; `reactions.js` becomes typed data in `web/react/`. `ui/i18n.js` and main's
  `ui()` stay for the toast (stage 4), then go.
- Events main sends right as a page loads (`ring`, `signin`; `mini` and `strip` come later but the same rule holds) are
  listened to before anything is awaited, as `web/summary/preset.ts` does; the page shows the last one it got.
- Each page keeps today's `img-src`: reactions `data:` and Teams' CDN (Teams' own pictures, the font's glyph when they do
  not load), the screen picker `data:` (thumbnails), the strip `data:` (the icon).
- The guide looks like the settings: it takes `web/shared/styles.css` where that is the same, its own CSS where it differs.

## Left to the builder

- Shared parts: only where two pages really share them (no wrapper for one or two callsites). Candidates: the card the
  sign-in and the call card share with the toast (their look and the "fit the window to the card" call), the initials of a
  name (call card, compact window).
- The types of the channels and events, in `src/shared/`, as the panel's were.
