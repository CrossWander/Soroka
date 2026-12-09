# Network awareness — design

Short design (a small change). The user picked the approach on 2026-12-08: watch the network always (2), show it in the
tray and the header without popups (b).

## Why

On 2026-12-08 the computer woke at 07:11:21 and Soroka reloaded the hidden Teams page 12 s later (its 3-hour refresh,
`reloadIfNeeded`), while Wi-Fi was still coming back. The page reported «connected» at 07:11:52, but the open chat no
longer received messages: new ones showed in the list on the left, not in the chat. The user had to restart Soroka at
07:13. Most likely cause: Teams loaded during the reconnect and never set up its live connection. This is not proven: the
log has no network events.

More generally, Soroka acts on the Teams page (reloads, on-screen reads, sends) without knowing whether there is a network.

## What changes

1. **Soroka knows the network state.** Main process polls `net.isOnline()` every 5 s. The state is **offline** while
   Windows says so, and **settling** for 30 s after it comes back. A wake from sleep (`powerMonitor` `resume`) starts in
   settling too, even if Windows already reports online. The log gets `network: off` and `network: on after N s`.
2. **While offline or settling, Soroka leaves the page alone.**
   - No reload: neither the 3-hour refresh nor the low-memory one, nor «session lost» reconnects.
   - The watcher's look (`tick`) waits.
   - A call's end is not decided: the call window stays until the network is back and the check repeats.
   - A send from a card fails at once with «Немає зв'язку» on the card, as other send failures do. Nothing is queued.
3. **Catching up.** When settling ends after an offline of more than 2 min, or after a wake:
   - Window hidden: the page reloads, as the 3-hour refresh does, now with a working network.
   - Window in use: no reload under the user's hands. The open chat is opened again, so Teams draws its messages afresh.
   - Shorter offline: nothing; Teams catches up by itself.
4. **What the user sees** (no popups):
   - **Tray:** the icon grey, as while starting; the tooltip says «Немає зв'язку».
   - **Header:** a grey dot by ▤ in Teams' header, with the same tooltip. The strip, when it stands in for the header,
     shows the same text in its note.
   - The existing card «Teams can't load, no network» (after 3 failed loads offline) goes. The tray and the header say it
     now.

## Approaches

- **(1) Only after a wake:** delay the post-wake reload until the network is up for 30 s. The smallest change, exactly the
  07:11 case. Not picked: Wi-Fi drops without a sleep would still leave Soroka acting blind.
- **(2) Always (picked):** one network state used by every action that touches the page. Wake is one case of it.

Display:

- **(a) Teams' own banner only:** nothing of Soroka's. Not picked: Teams says nothing while hidden.
- **(b) Tray and header (picked):** quiet. Wi-Fi blinks often, and a popup for each blink would annoy.
- **(c) b plus a card after 2 min offline:** not picked.

## Non-goals

- No checks against Microsoft's servers or any other address. `net.isOnline()` only. A captive portal or a VPN that is
  down count as online.
- No queue of sends made while offline.
- No popups or sounds for the network.

## Left to the builder

- Where the state lives: one small module, e.g. `network.ts`, exporting `online()`, `settled()` and an on-change hook.
- The header dot's exact look: grey, next to ▤, in the strip and bar styles that exist.
- i18n keys for «Немає зв'язку» in uk/en/ru.
- Tests: the state machine (offline → settling → online; wake → settling; catch-up only after >2 min) as a pure
  function with injected time, in the style of `test/calls.test.ts`.
