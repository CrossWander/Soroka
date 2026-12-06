# Quiet hour and looks: «Тиша на годину» in the tray, «📝 Підсумок» on the quiet card, the magpie on empty screens, the right-click menu

Four small changes from the ideas list of 2026-12-05 (items 13, 11, 12 and 7), taken up by the user; every open question
answered «давай по твоему выбору» (2026-12-05), so each pick below is the recommended one. They build on what exists and
change none of it: the quiet hours (`filters.ts` `quiet()`), the «Поки було тихо» card (`watcher.ts` `remind()`), the
«★ Що я пропустив» summary (`summary.ts`, chat `'!'`) and the picture of Teams' empty screen (`icon.ts` `pickPicture()`).
Small and independent of each other: this note is their whole design.

## What and why

- **Quiet hour.** Today Soroka is hushed only by the quiet hours in the settings or by Teams' «Не турбувати», and nothing
  says it is quiet or till when. Goal: «Тиша на годину» in the tray menu holds Soroka's cards for an hour as the quiet
  hours do; the tray's tooltip says «тихо до 15:40»; during the hour the item reads «Закінчити годину тиші (до 15:40)».
- **Summary on the quiet card.** After quiet hours one card «Поки було тихо — повідомлень: N» names the chats, and a click
  opens «Відповіді» only. Goal: a «📝 Підсумок» button on it opens the summary tab on «★ Що я пропустив», which exists:
  up to 10 unread chats, each since the user's last message, with or without AI, «Не в ШІ» kept. No new prompt or text.
- **The magpie where it is empty.** Empty «Відповіді» is one grey line, an empty «Що я пропустив» one line of text, and the
  guide's head a home-made squiggle. Goal: the magpie on its branch (no bubbles) over «Сорока на варті» and the old text,
  in an empty «Відповіді» and an empty «Що я пропустив» / «Усі чати за сьогодні»; Soroka's own icon in the guide's head.
- **Right-click.** A misspelled word in Teams' field is underlined, but a right-click shows nothing anywhere in Soroka: no
  suggestions, no cut, copy or paste. Spelling is checked in Russian only (both sessions' Preferences list `ru` alone,
  seen 2026-12-05).
  Goal: a right-click in a text field or on selected text gives the spelling's suggestions and «Додати до словника», then
  «Вирізати / Копіювати / Вставити» (cut and paste in a field only); spelling in Ukrainian, Russian and English.
- **Non-goals:** other lengths of quiet (30 minutes, «до кінця дня»: one hour only, the user's pick); Teams' status during
  the hour (only Soroka goes quiet, the user's pick); a tooltip for Teams' «Не турбувати» (it has no end; Teams shows it
  itself); a summary the card's button starts by itself (it opens the tab, the user starts it, the user's pick); the magpie
  over one chat's empty period, over «+» or over an answer; the magpie moving; a menu over Teams' messages (Teams has its
  own) or over links and pictures; a menu on a card's ordinary message line (a click there opens the chat and closes the
  card, so a selection never stays); a dictionary download of Soroka's own; the «Не термінове за годину» card (not asked).
- **Anti-goals:** a call, the weak-connection card, the meeting card, a sign-in card or a «send?» question held by the hour
  (none of them waits for the quiet hours either); Teams' status changed by the hour; a window coming up or focus taken by
  any of the four; a chat read because of the card's button (it only opens the tab); a menu acting on another window than
  the one clicked; Teams' empty-screen picture changed.

## Approaches

- **Quiet hour:** (1) set Teams' «Не турбувати» for an hour and let `quietDnd` hush Soroka — colleagues see it, it goes
  through Teams' status menu and was not wanted; (2) **a timestamp of Soroka's own that `quiet()` reads (chosen)**: one
  place, so everything that waits for the quiet hours waits for the hour, and nothing in `watcher.ts` changes.
- **Quiet card's button:** (1) **open the tab on «Що я пропустив» (chosen, one line)**; (2) start the summary at once — a
  request to the AI on a click, and read on screen the chats turn read; ~5 lines in three files. The user took (1).
- **Magpie to the pages:** (1) **through the page's address, as the strip gets its icon (`?icon=`) (chosen)**; (2) an IPC
  channel — a handler and a contract entry for a static picture; (3) the SVG copied into `web/shared` — the bird's paths
  would live twice (`icon.ts` draws the tray icon from them).
- **Menu commands:** (1) Electron's roles (`role: 'copy'`) — they act on the focused window, and a card is not focused
  unless its reply field is open (`toast:focus`); (2) **the clicked page's own `cut()`, `copy()`, `paste()`,
  `replaceMisspelling()` (chosen)**.

## Decided

### Quiet hour

- **Data:** `state.quietUntil` (ms; `0` = off) in `state.json`: an hour started survives a restart. Settings unchanged.
- **`quiet()`** (`src/filters.ts`): true also while `Date.now() < state.quietUntil`, beside the quiet hours and Teams' DND.
  So the hour holds what the quiet hours hold: a message's card (marked `hushed`), snoozed cards, «Досі чекає на вашу
  відповідь», «немає відповіді на ваше питання», mentions in channels, the daily digest, the status schedule's failure
  card, and the missed-call card (`calls.ts` `missedLook`, from the calls wave: it waits for the quiet hours). What never
  asks `quiet()` comes as always: the incoming call card (`calls.ts` `onRing`, `showRing`), the weak-connection card
  (`popOutCall`), the meeting card (`meetingLook`, the calls wave: it comes in quiet hours too), sign-in cards
  (`signin.ts`), the «send?» confirmations of the user's own actions (`toast.ts` `confirmSend`).
- **The end:** when the hour runs out, the next look (within 30 s) brings what waited as one card «Поки було тихо —
  повідомлень: N» (one message: its own card), as after the quiet hours. «Закінчити годину тиші» sets `0` and looks at once
  (`tick()`): what waited comes now, unless the quiet hours still run — then at their end, and the tooltip keeps their end.
- **Tray** (`src/main.ts` `refreshTray`): a new item after «Останні сповіщення»: «Тиша на годину» → now + 60 minutes; during
  the hour «Закінчити годину тиші (до 15:40)» with the hour's own end. Each label carries its own action, fixed when the
  menu is built: the menu is rebuilt at most once a minute, so a stale «Закінчити годину тиші» clicked after the hour ran
  out ends nothing (the hour is over) instead of starting a new one. The tooltip gets ` · тихо до 15:40` after the count
  waiting: the later end of the hour and the quiet hours when both run; nothing for Teams' DND. `quietState(now, until,
  from, to)` in `src/schedule.ts` (pure, tested) gives that end and whether the hour runs; every minute it is compared
  with what was drawn and the menu rebuilt when it changed.
- **Log:** `quiet hour: till HH:MM`, `quiet hour: off`.
- **Texts:** `tray.quietHour`, `tray.quietOff`, `tray.quietTill`; the filters line of `README.md` and `README.uk.md` names the hour.

```
  Відкрити Teams
  Відповіді (3)
  Підсумок чату…
  Останні сповіщення        ▸
  Тиша на годину                 ← during the hour: Закінчити годину тиші (до 15:40)
  Налаштування…
  Путівник…
  …
  tooltip:  Soroka · Teams підключено · чекають відповіді: 3 · тихо до 15:40
```

### «📝 Підсумок» on the quiet card

- `remind()` in `src/watcher.ts`: the card for two or more held messages gets
  `actions: [{ label: '📝 ' + t('act.summary'), run: () => showSummary('!') }]`, the same button the message card has for
  its chat. The card's body still opens «Відповіді»; one held message still comes as its own card (it has 📝 already).
- The tab opens on «★ Що я пропустив» with its hint — or, when the user ever ran one, with the last stored result under
  «Останній підсумок о …» (`App.vue` `showLast`; `state.summaries` keeps it with no age limit). Either way the user starts
  a fresh one. Read from Teams' local data, nothing turns read; read on screen, the chats open and turn read, as the hint
  says.

### The magpie on empty screens, the icon in the guide

- `src/icon.ts`: the picture's parts become constants (its gradients, the two bubbles, the bird on its branch), and
  `pickPicture()` stays the same byte for byte; new `magpiePicture()`: the bird and branch only, cropped to them by a
  `viewBox`, same colours, same light rim (the black bird on a dark page). Both cached, as now.
- `src/main.ts`: the panel's pages load with `?magpie=<magpiePicture()>` (`openPanel`), the guide with `?icon=<APP_ICON_URL>`
  (`showSettings`), as the strip already gets `?icon=`. No IPC.
- **«Відповіді»**, no cards: the picture (about 160 px wide), «Сорока на варті» (`teams.pickTitle`, the title of Teams'
  empty screen) and under it «Відповідей, що чекають, немає», centred. Cards hide all three.
- **«Підсумок»**: the same picture and title over the result's text when «Що я пропустив» (`'!'`) or «Усі чати за сьогодні»
  (`'*'`) came back with count 0. Not for one chat's empty period, not for «+», not for an answer; gone at the next run.
- **Guide**: Soroka's icon (28 px) in place of the squiggle, on every step.
- The three pages' CSP gets `img-src data:` (the strip's and the share window's have it). Static: no motion, no click,
  no focus. No new texts.

```
 ┌ Відповіді │ Підсумок ─────────── ✕ ┐
 │                                    │
 │          ( magpie on a branch )    │
 │           Сорока на варті          │
 │    Відповідей, що чекають, немає   │
```

### The right-click menu

- `src/session.ts`, in `app.on('web-contents-created')`: every page — Teams, the call window, the cards, the panel, the
  settings, the guide, the windows of links — answers `context-menu`, only in an editable field or on selected text;
  elsewhere nothing. Items: up to five suggestions for the misspelled word (`replaceMisspelling`), «Додати до словника»
  (`session.addWordToSpellCheckerDictionary`), a line, then «Вирізати» (in a field only), «Копіювати», «Вставити» (in a
  field only), greyed by `editFlags`.
- Commands go to the page clicked (`wc.cut()`, `wc.copy()`, `wc.paste()`), not by role, and do nothing if that page is gone
  meanwhile (a card's own timer may close it under the open menu). The menu pops at the cursor in that page's window:
  `BrowserWindow.fromWebContents(wc)`, or the Teams window for a view inside it (Teams, the panel, the settings).
- On a card the menu must not take the foreground: cards are `focusable: false` until the reply field opens. Checked live
  (the foreground window before and after a card's menu).
- On a card a selection stays only where a click does not open the chat: the AI brief (`#sum`) and a «send?» card's text.
- Where Teams cancels the right-click (its menu on a message), Electron gets no `context-menu`: Teams' menu only, never two.
- **Spelling:** `setSpellCheckerLanguages` with `uk`, `ru`, `en-US` (those of them in `availableSpellCheckerLanguages`:
  another would throw) on Teams' session and on the default one (Soroka's pages: the cards, the panel, the settings), in
  `teamsSession()`. Electron keeps the list in each session's Preferences. What each session got
  (`getSpellCheckerLanguages()`, and any of the three missing from `availableSpellCheckerLanguages`) and each dictionary
  event (ready, downloading, downloaded, download failed) are logged by session name and language code only
  (`spelling: teams: uk,ru,en-US`, `spelling: own uk: download failed`), never a word.
- **Which checker runs is not known yet.** Electron 45's own docs say that off macOS it downloads Hunspell dictionaries
  from Chromium's CDN (`setSpellCheckerDictionaryDownloadURL`, the `spellcheck-dictionary-download-*` events), yet the
  profile with `ru` on has no `.bdic` file and no `Dictionaries` folder (2026-12-05, again 2026-12-06), as if Windows' own
  checker ran. The live run settles it (the log's `spelling:` lines, the Preferences, a `.bdic` appearing or not, words
  underlined or not), and the code comment then names what it found; until then it names neither as fact.
- **Texts:** `ctx.cut`, `ctx.copy`, `ctx.paste`, `ctx.addWord`.

## Files

| Feature | Files |
|---|---|
| Quiet hour | `src/schedule.ts` (`quietState`, `hhmm` exported), `src/filters.ts` (`quiet`), `src/base.ts` (`state.quietUntil`), `src/main.ts` (tray item, tooltip, the minute's look), `src/i18n.ts`, `test/schedule.test.ts`, `test/quiet.test.ts`, `README.md`, `README.uk.md` |
| Quiet card's button | `src/watcher.ts` (`remind`), `test/ui/toast.shots.cjs` (the card's picture) |
| Magpie | `src/icon.ts`, `src/main.ts` (`openPanel`, `showSettings`), `web/drafts/{App.vue,index.html,drafts.css}`, `web/summary/{App.vue,index.html,summary.css}`, `web/guide/{App.vue,index.html}`, `web/shared/panel.css`, `test/ui/{lib,drafts,summary,guide,shots,guide.shots}.cjs` |
| Right-click | `src/session.ts`, `src/i18n.ts` |

## Checks

- `schedule`: `quietState` — the end: the hour alone, the quiet hours alone (also past midnight), both (the later end),
  neither; the hour running out inside the quiet hours: the end stays, `hour` turns false (the item turns back).
- `quiet` (`base` stood in for, a fake clock): true inside the hour, false at its end and after, false when off.
- Page checks: the magpie in an empty «Відповіді» and gone with cards; over an empty `'!'` and `'*'`, not over a result,
  not over one chat's empty period; the guide's head icon. Each asserts the picture loaded (`naturalWidth > 0`), which
  only the CSP's `img-src data:` allows.
- Screenshots before and after: differences only in the empty «Відповіді», the empty «Що я пропустив» and the guide's head;
  `pickPicture()` byte for byte the same.
- Types for `session.ts` and `watcher.ts` (`npx tsc`); the whole suite as always.
- Live, with the user's ok and never during a call: the hour on, its tooltip and item, kept across a restart, ended by
  «Закінчити годину тиші» with the held card and its «📝 Підсумок» (that card's commit waits for this); the magpie in the
  real panel, light and dark; the guide's icon at the display's scale; right-click in Teams' field, in a card's reply
  field, on a card's AI brief or «send?» text, in a «Відповіді» field, on a Teams message; the foreground window unchanged
  by a card's menu; the spelling's checker and languages; a settings text field with the new languages.

## Risks

- **Quiet hour:** cards already queued on screen (up to 5) still show when the hour starts — as with the quiet hours. The
  tooltip and the item may lag the real end by up to a minute; a stale item does what its label says, so it does no harm.
  After the hour the held cards come within 30 s (the look).
- **Quiet card's button:** without Teams' local data «Що я пропустив» opens the chats on screen and they turn read (the
  tab's hint says so). It takes up to 10 unread chats, also ones the card did not name (muted in Soroka): wider than the
  card. An old stored result may open in place of the hint (above); if it reads as this card's answer, a preset flag that
  skips `showLast` is one line in `apply()` — not added now (the pick: the button only opens the tab).
- **Magpie:** without `img-src data:` the picture does not load and says nothing — the checks assert it loads. The 72 px
  icon drawn at 28 px may look soft at 100 % scale; then `png(56)`, one line. The before/after shots show that case
  before the magpie's commit: they render offscreen at scale 1 (Electron's default there). The panel's pages are made once per opening;
  the picture is static anyway. An SVG in `<img>` keeps its gradient ids to itself.
- **Right-click:** if Teams cancels the right-click in its own field, the menu shows only on Soroka's pages and cards —
  checked live first, no workaround. If the checker is Hunspell and its download is blocked, that language stays
  unchecked (logged as `spelling: <session> <code>: download failed`); no text leaves either way, only the dictionary is fetched.
  «Додати до словника» goes to the checker's own word list (which one, the live run shows). A card's life timer
  (`web/toast/card.ts`: `mouseleave` → `arm`) may close a card under its open menu: the pick then does nothing, never an
  error dialog; holding the card would change `card.ts`, which the triage wave edits — not here (main's `toast:hold`
  only stretches main's own 60 s guard, not this timer). A native menu owned by a
  `focusable: false` card might activate it: if the live check shows the foreground moving, the user is told before any
  commit. If a view's window is not found, the menu pops in the Teams window, at the cursor all the same. A native menu
  holds the keyboard while it is open — on the user's own right-click only.
- **Spelling in Soroka's own fields:** the default session gets the three languages too, so Latin names and keywords in
  the settings («Не сповіщати від», «Лише від», keywords) may be underlined now (only the Jira fields have
  `spellcheck="false"`). Shown in the right-click's picture; if unwanted, `spellcheck="false"` on the two text fields of
  `web/settings/SettingRow.vue`, on the user's word.
