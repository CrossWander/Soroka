# One Teams during a call

## Why

A call takes the Teams page to its own window, and 10 s later the main window loads a second Teams for the chats.
Soroka then holds two copies of Teams for the whole call:

- the call's copy, ~1.07 GB;
- the chats' copy, ~0.9 GB.

The whole app comes to ~2.1 GB. Measured on 2026-11-24, and again on 2026-12-15 in a 13-person meeting.

The second load also costs:

- a CPU burst at the start of the call, ~30 % of the machine, during the join;
- a blank main window for ~25 s.

The user asked to cut memory. Outside calls the numbers leave little to win:

- The Teams page stays at 680–930 MB all day, with one spike to 1.4 GB.
- Reloading it when it grows, as low memory mode does, would gain 100–200 MB.
- Soroka's own processes take ~350 MB.

The second Teams during calls is the one large cost.

## Goals

- During a call, one Teams on every machine. The chats page waits unloaded, as it already does on 8 GB machines (`lowMemory`).
- New-message cards still come during the call. They are read from Teams' local data in the call's own page: it is the same Teams client, and it keeps receiving chats in a meeting.
- The chats page loads when something needs it, through the existing `chatsBack` paths:
  - the user opens the main window: from the tray, or a restore from the taskbar. Focus alone is not enough: minimizing the call window hands Windows' focus to the main window behind it, and on 2026-12-15 that loaded the second Teams at once, three times out of three;
  - the user acts on a card;
  - a Claude session or the morning card needs the chats;
  - the call ends.

## Non-goals

- Reloading the page when it grows on large machines: 100–200 MB, measured above.
- Slimming Soroka's own windows and processes.
- Teams' own footprint: ~500–700 MB is the floor.

## Anti-goals

- Nothing in the call page may make the call stutter. A look reads data only: no DOM, no clicks, no views switched. Looks come at most every 10 s.
- The call window looks and behaves as today, apart from how it opens and closes (Motion).

## Approaches

**A. Read Teams' data in the call page (picked).**
- One Teams, and cards keep coming.
- It needs a data-only scan: the chat list on screen is absent in the call page.

**B. The chats page waits unloaded and cards come after the call.**
- This is `lowMemory` today; turning it on everywhere is one line.
- A long meeting hides every message until it ends.
- This is the fallback if the recon shows Teams does not update its data during a meeting.

**C. A blank page on Teams' address that only reads the shared IndexedDB.**
- No load on the call page.
- Teams' service worker may serve its app shell on any of its addresses, so the page may not stay blank (not verified).
- It adds a third kind of page to manage.

**D. Keep as is.**

## How

- **calls.ts.** The chats page no longer loads 10 s after the call starts, on any machine.
- **Watcher, during a call.** While `status` is `'call'` and a call page is up, a light look runs every 10 s:
  - It reads the chats from Teams' data in the call page.
  - The data is not merged with a drawn list, since there is none.
  - The same scan and cards as today follow.
  - Nothing screen-based runs: no status read, no left-off chat, no showing chats, no opening a chat on screen.
  - In drafts mode, a message not yet in the data waits for the next look.
- **Activity mentions.** They are read from the data every 2 minutes, as today, in the same page.
- **store / teams.** The data reads run in a given page: the call page during a call, the chats page otherwise.
- **Store off.** If the data cannot be read in the call page, the store is off and no cards come until the chats page loads. That is today's `lowMemory` behaviour, logged once.
- **Log.** Once per call: `call watch: N chats from the call page`, or why not.
- **Main window.** It hides when the call takes its page, so Windows has nothing to hand the focus to.
  - If it was open before the call, it comes back at the call's end, unless the user opened it during the call: their choice stands.
  - The Teams page that held the call goes back into it and opens the chat from before the call: no reload, no picture (the user's choice after the live look, 2026-12-15). Its cost: the page keeps what the call left in memory until its usual reload.
  - If it was closed, it stays in the tray, and the same page goes back into it unseen.
  - If the chats page was loaded during the call (the user opened the main window), the call's page closes as before.
  - The user's call 2026-12-15, with the motion below. A blank window left behind the call was the other way, and it needed a click to load: a page that never loaded has no renderer and gets no input (checked that day).

## Motion (the user's choice, 2026-12-15, from a demo)

Windows' own open animation of the call window stood out. Windows' transitions go off for that window, and Soroka plays its own motion on a transparent click-through overlay, picked in the settings:

- **«На месте главного окна»** (the default): the call window takes the main window's place, with no motion; after the call the main window takes it back, with the same Teams page. The user's pick after the live look, 2026-12-15: variant A, a picture gliding, showed the call in the main window for ~2 s, then the main window changing behind it, then Teams laying the call out again. The main window closed: out of the button, below.
- **«Из кнопки, как в iOS»**: out of the button pressed (the meeting card's «Присоединиться», or the click in Teams), on a calm spring, ~0.45 s.
- **«Из значка в трее, как в macOS»**: out of the tray icon and back into it, 0.35 s.
- **«Без анимации»**: also whenever Windows' animations are off.

Closing:
- When the main window comes back, it takes its place back at once, with the same Teams page: no reload, the chat from before.
- Otherwise the call window fades in 0.15 s.
- With the tray motion, it goes back into the icon. The demo's other variants (sheet, Dynamic Island, genie, Stage Manager) were turned down: on Windows they tie to nothing, and the genie needs a picture of the window before it shows.

## Recon (2026-12-15, three solo meetings)

Soroka ran with `SOROKA_LOW_MEMORY=1` and the debug port.

1. The call page reads Teams' data itself: 475 chats in 0.4–0.7 s.
2. Whether the call page alone writes new messages is not known. Each time, the focus hand-over loaded the chats page before the message came. The message reached the data during the call.
3. The check moves to a real call: the log line `call watch: …`, and a card for a message to the self chat. If the data does not update, the fallback is B.

## Left to the builder

- Names.
- How the page is passed to the store reads.
- Whether 10 s holds: shorter if a read costs nothing, longer if it shows in the call.
