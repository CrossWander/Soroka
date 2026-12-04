# A weak connection in a call: others' cameras off, the shared screen stays

Asked for by the user 2026-12-04: on a weak connection make a call pull less; what matters to them is the screen someone
shares with them («я больше за показ экрана, что показывают мне»). Agreed: «слабый интернет → выключить камеры, показ
экрана остаётся» («ну давай попробуем»). A small change: this note is its whole design.

## What and why

The shared screen's quality is not the receiver's to choose (the sharer's client and Teams' server set it, and the server
already sends less on a weak link). What the receiver can cut is everyone else's camera: Teams' own switch View → «Другие
видео» (`#view-mode-button` → `#incoming-video-button`) stops drawing others' video in this call, on this computer only;
the screen share is driven apart from it (`updateScreenShareStreams` against `…&&this.isIncomingVideoOn`) and takes the
stage. Teams itself only suggests it («Попробуйте отключить входящее видео…»), never does it.

- **Goal:** in a call, the first time Teams marks the user's own connection Bad, Soroka turns others' video off and says
  so in a card «Слабкий інтернет — відео інших вимкнено. Звук і показ екрана лишаються, вашу камеру не чіпали ·
  [Увімкнути відео]». Once per call. A setting, on by default.
- **Non-goals:** a worse shared screen (no such control); a «speaker only» step (dropped: the cameras do not matter to the
  user); acting on Poor, or on other people's bars; doing it only while someone shares (Teams' own hint does not wait for a
  share either; on a weak link without a share the sound gains).
- **Anti-goals:** the user's own camera (never `#video-button`, never Teams' «Отключить все видео», which turns it off
  too); taking over a menu the user opened; turning video off again in a call where the user turned it back on.

## Approaches

1. **Teams' own switch on Teams' own signal (chosen).** Little code, in any language, only this client.
2. **«Speaker only» view first, then the switch.** Dropped: a step for faces the user does not need.
3. **Change what Teams asks its server for (WebRTC subscriptions, bitrate).** Rejected: inside Teams' media code, breaks
   with any Teams update.

## Decided

- **The signal** (Teams' cached code, 2026-12-04): the user's own network-strength indicator,
  `[data-testid="local-nsi"]` whose React props have `isRemoteNsi === false` and `networkStrength === 2` (Bad; Teams holds
  a worse level back 10 s, so a blip never reaches it); or a receive-side alert `[data-tid^="ufd_NetworkRecvCatastrophic"]`
  (Teams shows it instead when the indicator is off for the company). Not the general «Низкое качество сети»: it mixes
  sending and receiving.
- **Watching:** a 5 s poll in the call window's life (`calls.ts` `popOutCall`, cleared when the window closes), one flag
  per call window: the first Bad decides, whatever the outcome.
- **The switch** (`teamsCalls.ts`, next to `callPress`, through `runOn`): `incomingVideo(page, want: 'off' | 'on')`. A menu
  already open → `'busy'` (try the next tick). Open View if the item is not there; read the state from the item's props
  (`isIncomingVideoOn`), since the switch flips and cannot be told «off»; click only if it differs; close the menu; give
  focus back to what had it (a message being typed in the meeting chat). Returns `'off' | 'on' | 'already' | 'missing' |
  'busy'`. Already off (by the user or by policy) → no card; not found → a log line with what menus there are, no card.
- **The card's button** reads the state again and turns video on only if it is off, and only for the same call. No click
  on the card body (a stray click would undo it). Call cards come in quiet hours and over full-screen apps, as the others.
- **Setting** `poorNetVideo` (switch, on), in General after the status rows; texts in three languages.

## Not proven yet, checked live before it ships

Committed before this check at the user's call (2026-12-04: «я бы и по слабому интернету комитил»): only a read-only look
in a real call was done (View on the bar, no indicator on a good connection). What follows is still to be checked.

- That the saving is real: the bytes Soroka receives must fall (Resource Monitor) while the shared screen keeps playing.
  If they do not, the feature is only cosmetic and is dropped.
- That the indicator is on for the user's company (default off in Teams' config; the company can turn it on). If it is
  off, only the rarer receive-side alert triggers it. The user has seen Teams' poor-connection hint in calls (2026-12-04),
  so one of the two signals reaches them; which one, the throttled test shows.
- Where the switch sits at the call window's narrow width (View may fold into «Дополнительные действия»), with the self
  view hidden, and during a screen share.
- How: Soroka from source with DevTools (the installed one closed for the test); a «Meet now» call the user's phone joins
  with its camera and then shares its screen; first the switch alone (off, on), then the connection throttled from DevTools
  (`Network.emulateNetworkConditions` with packet loss, which this Electron applies to WebRTC; confirmed by Teams' Call
  health), or by NetLimiter or clumsy if it does not.
- Settings: the schema test, the fixture, the settings page check.
