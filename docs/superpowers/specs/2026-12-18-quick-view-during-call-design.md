# Quick view of the chats during a call — design

## Why

During a call the call page lives in its own window, and the main window keeps an unloaded Teams page. That saves ~0.9 GB
for the whole call (approach A of `2026-12-15-calls-one-teams-design.md`). Opening the main window then loads a second
Teams, which takes ~10 s (seen 2026-12-18: shown 07:35:53, connected 07:36:02.8). Until it loads the window is blank.

The user's ask (2026-12-18): «все что было есть на момент запуска созвона, почему нельзя по этому восстановить и потом в
фоне догружать?» The call page already reads Teams' saved data during the call (`call watch: 410 chats from the call page,
1325 ms`). Soroka can show it at once and let the real Teams load behind it.

## Goals

- The main window, opened during a call while its Teams page is not loaded yet, shows Soroka's quick view within ~1.5 s.
  It covers the area below the title strip, where Teams will be.
- The quick view looks like Teams: variant А, picked by the user 2026-12-18. Picture:
  `2026-12-18-quick-view-a.png` (made-up names). Repeat it exactly:
  - on the left, every chat from Teams' saved data, newest first: avatar with initials, title, preview, time, unread in
    bold with a dot, a mention as «@»;
  - on the right, the open chat: its header, then its latest messages. The user's own messages are on the right; others'
    on the left with the author and time. A quote is shown above the reply, reactions as chips, a picture as a dashed
    «🖼 Зображення — відкриється, коли завантажиться Teams» line, and a file as «📎 name»;
  - at the bottom, where the compose box will be: «Teams завантажується… Відповісти можна буде за кілька секунд, на
    цьому ж чаті.»
- The title strip as in the picture, the user's pick (2026-12-18): «Сорока», a chip «Швидкий перегляд» after it, and on the
  right «🎧 Дзвінок триває · 12:40», the call's length counted from its join (`calls.ts` `callJoined`, else `callSince`).
  It shows while the quick view is up, in place of «Підключаюся до Teams…». Teams' header, found mid-load, is not raised
  over the strip while the quick view is up (`titleBar.ts raise` waits). It is raised once the view goes, so the line and
  the strip's drag area never disappear part-way through. *(My call, over a second band inside the quick view: one strip,
  no duplicate drag area or caption colours.)*
- The open chat is the one the main window is about to open anyway: a card's chat (`openInTeams`), else the chat the call
  came over (`leftChat`), else the newest chat.
- A click on another chat in the list shows its messages in the quick view.
- **Teams, once loaded, opens the chat the quick view shows at that moment** (`teams.openAt`, newest messages, as the
  quick view showed them), clicked or not. *(My call.)* Today a load while the window is in sight drops the way back to
  the chat before the call (`connect`: `windowInUse() && forgetLeft()`, rule of 2026-12-16). That rule exists because the
  user may pick a chat in Teams while it loads, and under the quick view they cannot. The rule stays for loads without
  the quick view.
- Only for a chat or no target. A card that opens an Activity item, a channel post or a Teams link
  (`openActivity`, `openPostInTeams`, `takeLink`) gets no quick view: the window stays as today. *(My call: these open
  something that is not a chat, and the quick view would show a different place than Teams then opens.)* So the target
  `openInTeams` sets is kept as a chat id beside its `opening` closure.
- Teams loaded and its chat open: the quick view fades out and its page is closed. It uses no memory after that.

## Non-goals

- Writing, reacting, searching, channels, scrolling back past the messages read (the latest 50 per chat).
- Pictures and avatars' photos: they need Teams' sign-in. Initials and a placeholder line stand in for them.
- Keeping the quick view between calls or caching it to disk.

## Anti-goals

- No second Teams loaded at the call's start, no extra memory once Teams is in.
- No focus taken from the call window, no key or click lost: the quick view only shows, Teams takes over.
- Teams' data stays on the machine: the log gets counts and ms only, never titles or texts.

## Approaches

1. **Soroka's own page from Teams' saved data (picked: variant Г, then its look А).** It is fast (data read in ~1.3 s)
   and clickable, and its data is current as of the call page's last write. It costs a new web page and one more view.
2. **A picture of Teams taken before the call.** It is cheap, but stale and dead: no other chat can be looked at. The user
   found the dimmed picture «что-то мне не нравится».
3. **Keep the second Teams loaded for the whole call.** This was rejected by approach A of 2026-12-15: ~0.9 GB more.

## How it works

- **When.** In `showTeams()` (the tray, a card, the window restored), while `pageLoad.status === 'call'`, the store reads
  in the call page (`teams.readDataIn(callPage)`). It does not open when the store is off: the window stays as today.
- **Page.** It is a new web page, `web/quick` (Vue, like `web/drafts`), in a `WebContentsView` over the Teams view. Its
  bounds come from `panel.ts layout()` (`below(top())`) and its background is `panelBg()`. The view is created when it is
  needed and closed when it is no longer.
- **Data.** Main answers the page over IPC (`src/shared/ipc.ts` contract):
  - `quick:chats` gives `store.chats()`: `teams.Chat[]`, all of them;
  - `quick:messages(id)` gives `store.history({ id }, 50)`, mapped to what the page draws: author, mine, time, text,
    quote, reactions grouped (emoji + count), an image count, file names.
  - The data is read once when the view opens and on each chat click. It is not polled: Teams arrives in ~10 s.
- **Chat picked in the quick view** sets the window's `opening` to `teams.openAt({ id, title })`. `comeBack()` then opens
  it after the load, as it does for a card's chat.
- **Going.** It fades out once `status` is `'ready'` and the quick view's chat is open in Teams (its header in sight,
  or `openAt` done), so Teams shows the same chat under it. It also closes on the window's hide, and when the call ends and its page comes back as the chats page
  (`backFromCall`).
- **Log.** One line on open: `quick view: N chats, M messages, X ms`. One on going: `quick view: gone, Teams ready after
  X ms`.

## Open for the builder

- `store.history` gives no message time and only `rich` reads give file names: extend the read for the quick view.
- Focus, the fade and the bounds beside the panel: as the settings layer does them (`panel.ts`).
- How the fade is done: CSS opacity in the page, then close; or the view closed at once if the motion setting is off.
- The time and day labels: reuse `storeMap.listTime` for the list. Messages get `HH:mm` and a «Сьогодні / Вчора / date»
  divider.
- Avatar colours: a stable colour from the chat id or the author's name.
