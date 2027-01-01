# An agent's reply into a channel post's thread, and «Взяв у роботу» on hand-off

Asked for by the user 2026-12-17. An agent handed a channel post (its «↗ Агент», 2026-12-13) tries `draft_reply` or
`tb.mjs send` with the channel's name and gets «no chat matches» every time: Soroka sends into chats only. «все таки нужно
делать, а то всегда пытается через тимс бридж и ничего не находит — это плохо». And when the user hands a post over,
the post should say it is taken, as a colleague does by hand; «если кто-то взял по типу [коллеги], то ничего не пиши, можно
просто просмотреть для меня и все».

## Goals

1. **Reply into the thread.** An agent's reply to a handed-over post becomes a card in «Відповіді», as a chat's does;
   on the user's «Надіслати» it goes into that post's thread. Nothing leaves without the click; the leave «до кінця дня»
   (src/autoSend.ts) stays for one-on-ones only.
2. **«Взяв у роботу».** On «↗ Агент» of a post nobody has taken yet, Soroka replies «Взяв у роботу» in its thread, once
   per post. Taken already by someone, nothing is written: the agent only looks into it for the user.

## Non-goals / anti-goals

- No new post in a channel, no reply into a post that was not handed over, no sending into a channel without either the
  user's click (goal 1) or the user's own «↗ Агент» (goal 2).
- Never Teams' «Reply with quote» in a channel, never a file or a picture, never the user's unsent text in the reply box
  (the same checks as a chat's compose box: a text there stops it).
- No live test in a real channel: only in a channel where the user is alone (the user names it).

## Approach (approved 2026-12-13 as the next step, «нужно делать» 2026-12-17)

- **The post's key.** The hand-off writes into chat.md, outside the colleagues' fence, the post's key
  `post:<channel id>/<post id>` and says: reply with `draft_reply`, `chat` = that key. `POST /draft` takes such a key
  (also from `tb.mjs draft`), checks «Не в ШІ» by the channel's name, and makes a card `<channel> · відповідь у гілку`.
- **Sending.** (Since 2026-12-30 by Teams' own command, nothing opened: 2026-12-26-send-without-opening-design.md; this is what is left when it
  cannot.) The card's «Надіслати» opens the post as Teams' own links do (the channel, the post in sight), opens its
  thread (its hover action «Reply in thread», `message-hover-action-threaded-reply` / `message-actions-threaded-reply`, or
  `response-summary-<post>` when replies are folded), checks the reply box as a chat's, types, sends, closes the thread.
  The 🤖 label setting applies as to every Soroka send.
- **Taken.** Before writing «Взяв у роботу», the thread's replies (Teams' local data, as the hand-off reads them) are
  looked at: a reply from anyone but the post's author whose text has «взя», «візьм», «беру», «в роботу», «в работу»,
  «в роботі» counts as taken (my call: words, not «any reply», since a colleague's question is not taking it). The user's
  own earlier «Взяв у роботу» counts too, so a second «↗» writes nothing. Offered as a button on the hand-off's card from
  2026-12-17, written at once by the press on «↗» since 2026-12-24 (the user's pick).

## Builder's calls

- Selectors and the way to open a post are read from Teams' cached code, then looked at read-only in the main window;
  the send itself first in the user's solo channel.
- Unit tests: the key's parsing and routing in `/draft`, the «taken» rule, the hand-off text; the page steps live.
