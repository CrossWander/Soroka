# The call window: Teams' own

Picture: [2026-12-29-call-window-teams-own.png](2026-12-29-call-window-teams-own.png) (a scheme, made-up names).

## Why

Since 2026-11-18 there were 87 commits to `src/calls.ts` and `src/teamsCalls.ts`, and calls still break in new ways. The
user, 2026-12-29: there are many problems that keep turning up and annoy; how should this work properly?

The cause is one. Teams web is told nothing about a second window, so Soroka takes Teams' only page into the call window
and guesses the rest from what the page shows:

- **The start:** by the hang-up button. A call shrunk into Teams' plate or its picture-in-picture had no window (2026-12-29).
- **The end:** by the button gone, the sound, the user's last press, the chat's header. The window stood after a call, or
  closed with the call still on.
- **The crop:** Teams' rail and header are cut off by measured pixels. A folded rail, full screen and tooltips each broke it.
- **The chats:** they go with the page. Hence the hidden main window, the quick view, the second Teams (~0.9 GB) and the
  way back after the call.

Teams has a mode for exactly this: its desktop app's, where the call gets a window from Teams itself. It is off on the web
by two settings.

## What the trial showed (2026-12-29)

Teams web in a separate Electron window, its own profile, the user's sign-in, a meeting with nobody else in it.

| Question | Answer |
|---|---|
| Does Teams ask for a window? | Yes, already at the join screen, by `window.open('about:blank…')` |
| What is in it? | The call only, under a thin strip of Teams' with the meeting's name. No rail, no header |
| The main page meanwhile | Stays on its chat, chats open and work |
| Memory | One Teams renderer, ~1058 MB with the call and the chats |
| Own camera, sharing a screen | Work. The share still comes to Soroka's picker |
| Minimized | The video goes on, no plate, no extra window |
| Closing the window | Teams hangs up by itself: no call in its data 602 ms later |
| «Leave» in Teams' bar | Teams closes the window by itself in 667 ms |
| Is the call on? | Teams' data says so (`getAllCalls`), no guessing |

**The second trial, the same evening** (step 1): picture-in-picture hidden from the main page only, our two values taken out
after the start.

| Question | Answer |
|---|---|
| Does the camera play in the call window? | Yes, 1280×720, at the join screen and in the call |
| Does the next call get a window with our values gone? | Yes, and the one after it |
| «Join» in a meeting's chat | The window at once, no plate |
| Full screen | Works, with two things done by Soroka: the permission is asked by `about:blank?minHeight=…`, not by a bare `about:blank`; and the window is not told that its parent page never sleeps, so covered by another program it stops drawing (`setBackgroundThrottling(false)`) |
| The main window hidden, its page told so | The call's video goes on |
| «Leave» | Teams may put a page of its own in the window after the call («try the new controls»), and the window stays until it is answered. The close after 10 s is needed |
| Which call is whose window? | `getAllCalls` gives a short number, not the window's name. The hang-up button in the window's own page tells |
| The states of `getAllCalls` | 2 joining, 3 in the call, 6 leaving, then none. By Teams' code: 4 and 5 on hold, 10 in the lobby |

**Not checked:** other people's video, an incoming call, a call from a group chat, a join by a link, a second call during
the first, a remote hang-up, Soroka's own buttons in the new window. See «Unknowns».

## Goals

- The call window appears, changes and closes on Teams' own events.
- The chats stay in the main window during a call, in the chat the user left them.
- One Teams in memory, always.
- What the user has today in a call stays: the two buttons, the compact view, the keys, the share picker, the ring and
  meeting cards, the pill, the red dot, the window's kept place.
- If Teams drops the mode, calls go on in the present way, with no new install.

## Non-goals

- New features in the call window.
- One title strip in place of two (Windows' frame and Teams' strip). It can come later, once the window has proved itself.
- Soroka's looks and buttons in Teams' other windows (a chat, a picture).
- Any request to Microsoft's services, or any change to Teams' files.

## Anti-goals

- **A call dropped by Soroka.** The call now lives in the chats' page: loading that page ends the call.
- A call with no window, in either way.
- Anything left in Teams' storage once the mode is off.

## Approaches

**A. Teams' own window (picked by the user, 2026-12-29).**
- Teams makes the window and says when it is over. Most of the guessing goes.
- It rests on two inner settings, not promised by Microsoft: they may vanish. Hence the fallback.

**B. The present way, with the call's state read from Teams' data.**
- The start and the end stop being guesses.
- The crop, the hidden main window, the quick view and the second Teams stay.

**C. Go on fixing one by one.**
- No risk today. The next Teams update brings the next case.

## How

### The mode

- A small script for the Teams page runs before Teams' own, on Teams' hosts only. It merges two values into
  `localStorage['tmp.settings']`: `calling.simplifiedCallingWindowingMode = 'MultiWindowExperience'` and
  `host.isNewContextSupportEnabled = true`. Both are needed: with the first alone the call stayed in the page.
- Teams keeps values of its own under that key, so ours are merged in. Teams reads the key once, at its start: ours are
  taken out as soon as it has started. Nothing is left for an older Soroka or for the mode turned off.
- **Picture-in-picture is taken away from the main page only.** Today `NO_PIP` (`3e1fd8f`) takes it from the whole renderer,
  and then the call window shows no video. Left in the main page, it catches a call from a group chat's button: Teams asks for
  a picture-in-picture window in any mode (read in Teams' code). So the same script hides it from the main page, and the call
  window keeps its own.
- The script gets in by a preload of two lines (tried: it runs before the page's own scripts, the first load included, and
  not in the call window). It is asked for at every load, so a change of mode is a reload, not a new page.

### One rule: a call is on

`calling()` says yes when a call window is open or Teams' data has a call (`getAllCalls`). A page that has crashed has no call.
While it says yes, these wait for the call's end:

- every load of the Teams page: `connect()`, and the two that go past it today, `loadTeams()` in `signin.ts` and the change
  of Teams' language in `main.ts`;
- a change of mode, and the way back after a call that went the old way;
- giving memory back: `trimMemory` and `trimRam` run when the main window is hidden and every 10 minutes. Now the call lives
  in that page and would stutter.

### Which way a call goes

1. **After each load** Soroka reads whether the mode holds: `coreSettings`, found in the page the way `teamsClient.ts` finds
   the client, and Teams' `windowingMode`. If not, calls go the old way, with one line in the log.
2. **A call starts, Teams asks for its window:** the new way. Nothing else to do.
3. **Teams has a call, and no window was asked for within 2 s** (a call from a group chat may start in Teams' plate). Soroka
   presses the plate's own button, as `callBack` does today. By Teams' code it opens the call's window in this mode.
4. **Still none after 2 s more:** the old way (`popOutCall`) takes this call. After it the page is replaced by a new one, not
   taken back. Two such calls in a row turn the mode off until Soroka starts again: one slow start does not.
5. **By the user:** a switch in «Calls», «Вікно дзвінка від Teams», on. It is there while the new way proves itself and goes
   with the old code. It takes hold at once, or after the call if one is on.

In the new mode only step 4 calls `popOutCall`. The card's «Accept» and «Join» do not, or both ways would run at once. A window
asked for after the old way has started is refused and logged.

### The windows Teams opens

- `session.ts` `openWindow` refuses `about:` today. It lets one in only from the main Teams page, and only in this mode.
- `session.ts` gives permissions by the asking page's address, and here it is `about:blank`. A window Soroka itself let in from
  the Teams page gets the same permissions as Teams. Full screen is the one to test.
- The second setting allows second windows in general. By Teams' config the chats' «Open in new window» stays off on the
  web; meeting forms and app tabs may open so (not checked).
- **The call's window** is told by the join screen or the hang-up button in it, looked for as it opens.
- **Any other** gets a plain window with Soroka's icon, Teams' title and size. It is logged by its kind, with no names.

### The call window's life

| Event | What Soroka does |
|---|---|
| Teams asks for the window | Puts it into its own window: the kept place and size, hidden from captures, the red dot, the keys. Closes a waiting meeting card |
| `getAllCalls` has the call | The clock and the pill start; the entry for the day's calls begins |
| `getAllCalls` is empty again | The pill goes at once. The window is Teams' to close |
| Teams' window still stands 10 s later | Soroka closes it, but only with the network settled and no join screen in it. Else it waits: closing hangs up |
| Teams closes the window | The end: the entry is written, the compact view and the share picker close, a waiting Teams link opens (`linkReady`), waiting loads run |
| The user closes the window, or «Leave» in the compact view | Closes Teams' page in it, Teams hangs up |
| The Teams page crashes | The call is lost with it. Its window is closed, the page loads again |
| Soroka quits | Closes the window, waits for the hang-up up to 1 s |
| The window is gone and Teams still has the call | Logged, and step 3 above again |

`getAllCalls` is asked every 2 s while a call window is open. It replaces the four timers that watch the page today. A call
with no window (step 3) is noticed by the same question, asked after a press that starts a call and when the plate appears.

**A second call.** It rings in the main page, so its card's buttons are pressed there, not in the call window as today. Teams
may open a second window, the first call on hold. Each gets its frame. The compact view, the keys and the pill follow the
newest one, and go back to the first when it closes.

### The main window

- It is not hidden for a call, and `status` stays `ready`: cards, replies, summaries and agents work as outside a call.
- No quick view, no second Teams, no way back after the call.
- F5 and the tray's reload during a call: a card «Під час дзвінка Teams не перезавантажується», nothing else.
- The 3-hour, memory and network reloads, and links that need a load: after the call, as they wait today.
- «Join» on a meeting's card opens the meeting's chat in the main window. The chat the user was in comes back after it.
- If the Teams page crashes, the call goes with the chats. Before, a crash took one of the two.

### What moves, what stays, what goes

- **Moves to the new window, the same for the user:** the two buttons, the compact view, the microphone and camera keys,
  others' video off on a weak network, «Сховати показ», full screen. They already take the page as an argument. Two differences:
  - the buttons' click goes through `opener`, where Soroka's binding is;
  - the traffic line reads the connections in the main page and the shared screen's tile in the call window.
- **Stays:** the ring and meeting cards, the share picker, the missed calls, the kept place, `state.calls`.
- **Motion** («Calls» → `callMotion`). Today's `main` puts the call in the main window's place, which is now taken by the
  chats. It becomes «From the main window»: the call grows out of it to its own kept place, and the main window stays. The
  button, the tray and «off» work as now.
- **Goes, in step 3:** the crop, the page's moves there and back, the start and end guesses, the plate and banner watch, the
  early window of the card, the quick view, reading Teams' data in the call page. About 1,200 lines with their tests.

The new way lives in a file of its own, `src/callWindow.ts`. What both ways need (dressing the window, the network watch,
the entry of the day) is taken out of `popOutCall` once, not copied.

### The log

One word tells the ways apart, and each unknown has its line:

- `call window: mode on` / `mode off: <why>` after each load;
- `call window: Teams' own, 340 ms after the press` · `Teams' other window: <kind>`;
- `call window: joined` · `over, by Teams` / `by the user` / `closed after 10 s with no call` / `the page crashed`;
- `call window: none asked for, the plate pressed` · `none asked for, the old way`;
- `teams page: load waits, a call is on (<who asked>)`.

## Steps

1. **One more trial (done, 2026-12-29: see above)**, before any of the app's code: the separate window, a meeting with nobody else in it.
   Picture-in-picture hidden from the main page only: does the camera still play in the call window? If not, the main page
   keeps it and only its request for such a window is refused, and that is tried the same way. Our two values taken out
   after the start: does the next call still get a window? Full screen. It needs the user's sign-in there once more.
2. **The new way, the old one behind it.** Ready to install on its own.
3. **The old way deleted**, with its switch and the quick view. After a week of the user's calls with no `the old way` in
   the log and no complaint, on the user's word.

## Unknowns, and how they are answered

The first four can be seen in the user's own calls on the first day. If one fails, the switch gives the old way back.

| Unknown | How it is seen | If it fails |
|---|---|---|
| Others' video plays | The first meeting with cameras on | The switch off; the cause looked for |
| A group chat's call opens the window, at once or by the plate's button | `Teams' own` or `the plate pressed` in the log | The old way takes the call |
| An incoming call, a join by a link or from the meeting card | `Teams' own` after the press | The same |
| Soroka's buttons and compact view work in it | A press of each, its line in the log | Hidden in this window until fixed |
| The window is asked for within 2 s of the call | The line's ms | The time is raised by what the log shows |
| `getAllCalls` keeps the call through a reconnect, the lobby and a transfer | Its states in the log, `over` with the call still on | The close after 10 s is dropped |
| A second call rings in the main page | The first such call | The press is tried in the call window too |
| Teams told it is hidden (`pageHidden`) with the main window closed: does the call mind? | Others' video with the main window closed | Not told while a call is on |
| Soroka's reading of chats in the same page: does the call stutter? | By ear in the first meetings; `readHistory` during a call is logged with its time | Reading on screen waits for the call's end |
| The time from the press to the window | The line's ms | Over ~1 s: an empty window at once, as now |

## Checks before the first install

- Unit: the settings' merge and removal; telling the call's window from another; the order of the life's events; which way a
  call goes, with a late window and two failures in a row; each load and each trim waiting during a call.
- Electron, no Teams: a page that opens `about:blank` as Teams does, put into Soroka's window, closed from both sides, taken
  to full screen, its page crashed.
- Then the user's own calls, by the table above.

## Left to the builder

- Whether `getAllCalls` is asked or subscribed to, if a subscription is as short.
- The other windows' exact size and place.
