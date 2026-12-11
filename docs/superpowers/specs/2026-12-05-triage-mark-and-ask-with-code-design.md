# «Можно не отвечать» instead of holding a card back; a question about a chat answered with the project's code

Two features nobody used, brought back to life. Soroka's own review of its unused features (2026-12-05) proposed a way back
for each; the user answered every open point with «давай по твоему выбору», so the recommended picks stand: for «ИИ отбирает,
о чём уведомлять сразу» — «Пометка вместо прятанья», with the trial count of «Пробные дни с отчётом» on top; for «Розібрати
в агенті» — «Спросить с кодом», with the project folder remembered from the first pick. Builds on
`2026-11-13-ask-and-agent-handoff-design.md`; its non-goal «Своего окна чата с агентом в Сороке нет» is narrowed: one answer
per question now comes into the summary tab, and the conversation goes on in Claude.

## What and why

### The triage mark

- **Today:** «ИИ отбирает, о чём уведомлять сразу» (`triage`, off by default) makes each message's card wait up to 20 s
  while the reply model (`draftModel`, often a large one) answers one word, in a new `claude -p` each time. On `fyi` or
  `skip` the card never comes: the message lies in «Ответы» and one card an hour names the chats.
- **Why it went unused:** the maintainer's own log over a month has no `triage:` line. The user pays first and sees nothing:
  what was held back looks like every other card in «Ответы», the hourly card has only chat names, and a wrong call cannot be
  told or fixed, so turning it on risks missing something. It slows the one thing the app is for, the card at once. It
  decides on Teams' cut preview. The setting is last in its section and says nothing of what it does. Its text says
  «каждое личное», while the code sorts group messages too.
- **Why it is worth having:** in that log most personal cards closed as read without an answer, and a rule without AI
  («ок», «спасибо», an emoji) would catch only a few of them.
- **Goal:** the card comes at once, as without the switch. The AI sorts in parallel; a card that waits for nothing from the
  user gets a grey mark «Можно не отвечать», leaves sooner, and sits at the bottom of «Ответы». Every card shows what the AI
  decided, and the setting counts how it did, so in a few days the user knows whether to trust it.

### Ask with code

- **Today:** «↗» on a card and «↗ Розібрати в агенті» in the summary tab write the chat (text, pictures, ray-ids, issue keys)
  to `chat.md` in a folder of its own and open the user's agent in the project folder with a request to read it. With Claude
  Code in an editor that is a new tab with the request filled in, to be sent by hand; the answer stays there.
- **Why it went unused:** in the maintainer's log the few hand-offs were never sent from the editor's tab; the question went
  to Soroka's own AI in the summary tab instead: the answer in place was what was needed. A folder dialog came every time
  (no folder saved). Handed-over files lived an hour.
- **Goal:** the user asks about a chat as always, with a box «смотреть код» ticked. Claude Code reads the chat and the
  project's code, only reading, and the answer comes into the summary tab's talk like any answer. No editor window, no tab to
  send, the focus stays, the chat stays unread. «Продолжить в Claude» opens that same session in a terminal for a deeper look.

## Approaches

Triage (the review's three):

1. **A mark instead of holding back (chosen).** Removes both reasons it was never turned on: the fear of missing something
   (nothing is hidden) and the delay (nothing waits). Its marks are the trial of approach 2 for free.
2. **Trial days with a report.** On its own it only counts; taken as the count under approach 1.
3. **Hidden, but visible and fixable** («ИИ отложил» group, «Это было важно»). A step of its own later, and only if a week
   of marks proves right.

Hand-off (the review's three):

1. **«Спросить с кодом»: the answer in Soroka (chosen),** with the folder remembered. Removes the step where every request
   stopped: the editor's tab.
2. **The request on the clipboard** for a Claude session already open. Not chosen.
3. **Recipes by what the chat carries** (a template for a ray-id, one for an issue key). Not chosen: ray-ids and issue keys
   are rare in the cards.

## Decided

### The triage mark

- **What is sorted:** every card a look finds, as the old hold sorted them: a personal message (`incoming`) and a group's
  message that only «Все сообщения из групп» brings (`fyi`; it gets no AI reply unasked and no reminder anyway, so the mark
  only shortens its card and moves it down). Not an @mention or a keyword hit (`urgent`), not a message that joins a card
  already up or waiting its turn (`carded`, checked before the card is announced), not a chat or author on «Не в ШІ»
  (`skipDraft`); the switch on and an AI without tools ready (`askAi(…, auto = true)`, as before). The text now says
  «сообщение: личное, а со «Все сообщения из групп» — и групповое».
- **Nothing waits:** `tick()` announces the card (or marks it `hushed` in quiet hours) first, then sorts without awaiting,
  3 sorts at once at most (a burst's rest stays unmarked: the safe outcome). The verdict reaches the card as the drafts-mode
  variants do (`variantsReady`): a card waiting its turn in `toastQueue` gets the mark and the short life; the card on screen
  gets the event `toast:mark { n }`. A card that comes later (quiet hours, a snooze) carries the mark from the start.
- **What the AI reads:** the last 6 messages, whole: drafts mode's context when the card has it (read for the card already),
  else Teams' local data (`store.history`) when its newest one is the card's message (matched by text as `drafts.ts`
  `wholeMsgs` does: Teams' «…» cut aside, emoji aside; a card of only an emoji never matches); otherwise the card's own text as
  before. Sorting never opens a chat.
- **Its own model:** a setting `triageModel` (kind `model`, default `claude:claude-haiku-5-5`), right under the switch,
  separate from `draftModel`. `modelFor`, `askAi` and `checkModels` take it as they take the other two. No stand-in: while
  that model is not usable on its own (signed out, past its limit, not in the plan), nothing is sorted — the first model
  ready could be the slowest and dearest, once for every message. The model row says why it is not ready.
- **The verdict:** the same three words (`reply`, `fyi`, `skip`, «when unsure, reply»). `fyi` or `skip` = the mark. No word
  found, a failure or a timeout (60 s; nothing waits for it now) = nothing: no mark, not counted, logged.
  A newer message in the chat meanwhile (`d.last` changed) drops the verdict (`settle`). If the card is up or waiting its
  turn, the merged card is not sorted again (it is `carded`): it stays unmarked, and a mark it had leaves with the new
  message. A newer message to a card gone to «Ответы» already is sorted anew.
- **The mark on screen:**
  - the card: a grey chip «Можна не відповідати» at the end of its title row; a card that comes marked lives 4 s, a card
    marked while up leaves 4 s after the mark, never later than its own 10 s would end; held by the mouse, the reply field,
    a menu or a request, it gets its 4 s once let go. A card the user reacted to keeps its 10 s. A newer message joining the
    card takes the chip off and gives it its 10 s again. A marked card back from «⏰ Пізніше» keeps its 10 s (`d.back`);
  - «Ответы»: marked cards at the bottom, under a line «Можна не відповідати»; a card holding the user's own text (`kept`)
    stays where it is, so the field being typed in keeps its focus;
  - no «Досі чекає на вашу відповідь» reminder for a marked card (`reminded = true`, as the old hold did), said in the note.
- **Switching off brings everything back:** the waiting cards lose the mark (`triage` and `reminded` cleared, their reminder
  counting from then, as after the quiet hours); handled cards keep it for the count. The note says so.
- **The trial count, without counters of its own:** the cards already keep the verdict (`Draft.triage = { day, answer }`)
  and their end (`status`), for a week (`base.ts`). A second store of counters per day would drift from them. Under the
  switch, while it is on: on the last day before today with sorted cards (today, until there is one) — M sorted, N marked, K
  of those the user answered anyway (`answered` in Teams or `sent` from Soroka):
  «Пт, 04.12: ШІ позначив 34 з 50 повідомлень; ви відповіли на 2 з них».
- **The old path goes:** the up-to-20-s wait, `Draft.held`, the hourly round-up card and its text `toast.held`. A card
  `held` in an old `state.json` and still waiting comes as the «Пока было тихо» card once (`hushed`), since the round-up that
  would have brought it is gone.
- **Texts:** the name, the short and the full note say what it does now (uk, en, ru): the short one «a marked one leaves
  sooner», the full one «4 s after the mark, never later than usual»; the README line too.
- **Log:** `triage: <word> in <s> s`, so the time a mark takes is known; no message texts.

```
Card:      [🐦 Олена Приклад                 Можна не відповідати]  ✕
           Дякую, отримала!
           ↗ ▾  ⋯                                 ✨  Відповісти

Replies:   [card] [card] [card]
           Можна не відповідати
           [card] [card]

Settings → Notifications:
           ШІ позначає, на що можна не відповідати                                   [■]
           Картка приходить одразу; позначена йде раніше й стоїть унизу «Відповідей»
           Пт, 04.12: ШІ позначив 34 з 50 повідомлень; ви відповіли на 2 з них
           Модель для позначки                                            [Haiku 5.5 ▾]
```

### Ask with code

- **On screen:** in the summary tab, beside «Запитати», a box «дивитись код» (`#code`), shown while Claude Code is ready, AI
  is on and one chat is picked (not today's, the unread or several: as «↗»). Not remembered between openings: a forgotten tick
  would make every question a minutes-long run. Ticked, «Запитати» asks Claude Code; the status line says «Claude читає «…» і
  код проєкту… до 5 хв» and «Зупинити» stops it, during the folder dialog and the reading too. The answer joins the talk like
  any answer; under it «Продовжити в Claude» while the last answer is a code one. Finished unseen, it comes as today's
  «Відповідь готова» card, which opens the talk with the button.
- **Under it:** `summary:run` with `ask.code`. `windowAnswer` hands it to `agentuse.codeAnswer`: the chat and period are
  written as for «↗» (`chat.md` fenced, what it carries, the talk so far), but read through `readHistory` — Teams' local data,
  as every summary and question reads: no chat opened, none marked read (a chat read on screen would send the colleague a
  read receipt and close its cards in «Ответы» as read), its pictures as «[зображення]» in the text. Only with the local data
  off is it read on screen, with its pictures. Then `claude.askCode` runs Claude Code in the project folder:
  `-p [--model M] --tools Read,Grep,Glob --add-dir <hand-off folder> --append-system-prompt-file <file> --strict-mcp-config --setting-sources "" --output-format json`,
  the question on stdin as «↗»'s request with the question (`agent.promptAsk`). Read, Grep and Glob only: no commands, no
  edits, no web, no MCP, none of the user's settings (their hooks, their permission rules). The session is kept (no
  `--no-session-persistence`); its id comes from the JSON answer. 5 minutes at most; «Зупинити» kills the run's process tree
  (`execText`). The model: the summary model when it is Claude's, else Claude Code's own.
- **«Продовжити в Claude»:** `summary:resume(session)` → `agents.resume(dir, session)`: a terminal of its own in that folder,
  `claude --permission-mode plan --resume <id>`, as the terminal agent starts today. Plan mode: the session read colleagues'
  messages, so it acts only after the user approves its plan. The id goes into a cmd line, so `agents.resume` takes only a
  session id as Claude Code prints it (`isSessionId`). The session's folder is remembered for this run of the app; after a
  restart, the settings' folder.
- **The folder:** the first folder picked becomes `projectDir`, unless «Питати папку щоразу» is on. For «↗» too.
- **«↗» on cards and «↗ Розібрати в агенті» stay as they are:** they hand over to the agent picked in the settings (Codex,
  Gemini, Cursor, VS Code) for anyone who works there, read on screen with the pictures.

```
Summary tab:
  [Олена Приклад ▾] [по питанню — поточна розмова ▾]
  [Зробити підсумок] [Вибірка без ШІ] [Відкрити в чаті ШІ] [↗ Розібрати в агенті]
  [Де рахується підсумок звіту?                   ] ☑ дивитись код  [Запитати]
  ┌──────────────────────────────────────────────────────────────┐
  │                                  Де рахується підсумок звіту? │
  │ У src/report/total.ts:42 — сума береться з …                  │
  └──────────────────────────────────────────────────────────────┘
  [Копіювати] [Продовжити в Claude]
```

## Non-goals

- Triage: holding back or hiding again (approach 3, a later step and the user's call); «Это было важно» and a per-chat
  «always at once» list; sorting @mentions or keyword hits; sorting a card again when a newer message joins it while it is
  up; skipping the drafts-mode variants of a marked card (they start before the verdict); the AI's reason on the card.
- Ask with code: other AIs than Claude Code; the chat's pictures as files (read from the local data they stay in Teams; «↗»
  still hands them over); the answer in a message card (it takes minutes, and the card blocks the queue); a follow-up
  continuing the same session in Soroka (each question is a new run with the talk in `chat.md`; «Продовжити в Claude» is the
  way to go on); edits or commands; a model setting of its own; the clipboard hand-off and the recipes.

## Anti-goals

- A card later than without the switch; a message hidden or dropped; a mark on an @mention.
- Claude Code changing a file, running a command, reaching the web or an MCP server because of what a chat says; a resumed
  session acting before the user approves its plan.
- A code question marking the chat read.
- Anything sent to Teams; a window taking the focus without the user's click; message texts or the user's e-mail in the log.

## Data and files

- `Draft.triage?: { day: string; answer: boolean }` replaces `held` (`src/shared/drafts.ts`); `ToastView.reply.noAnswer?`
  (`src/shared/windows.ts`); event `toast:mark`, channel `summary:resume`, `Status.triage` (`src/shared/ipc.ts`,
  `src/preload.ts`); `Summary.resume?` and `Preset.resume?` (the session «Продовжити в Claude» opens; `resume`, since
  `summary.ts`'s `Ask.session` already means «a Claude session asks»), `SummaryAsk.code?`.
- Settings: `triageModel` (new); `projectDir` written by the first pick.
- New: `src/triage.ts` (pure: the request, the verdict, the local-data match, the verdict onto its card, the marks taken
  off, the trial count; tested as it is), `web/settings/rows/Triage.vue` (the switch with the count line).
- Changed: `src/watcher.ts`, `src/aiuse.ts`, `src/main.ts` (status, the switch going off), `src/base.ts` (old `held` cards),
  `src/claude.ts` (`result`, `isSessionId` exported and tested), `src/agents.ts`, `src/agentuse.ts`, `src/summary.ts`,
  `src/shared/settings.ts`, `src/i18n.ts`, `web/toast/*`, `web/drafts/App.vue`, `web/summary/App.vue`,
  `web/settings/sections.ts`, `web/settings/App.vue`, the READMEs, the tests.

## Risks

- **The mark's time.** Claude Code starts a process and Haiku answers in a few seconds: on a card already up, the mark
  comes ~3–6 s in, and that card gains little. Cards waiting their turn in a busy hour and cards from the quiet hours gain the
  whole 6 s. The log keeps the seconds per verdict.
- **A wrong mark** on a message that needs an answer: its card leaves sooner, sits at the bottom and gets no reminder. It is
  still shown, and the trial line shows how often the user answered marked ones. Switching off takes the marks off.
- **Cost:** one short request per message sorted (tens a day), on the plan's fast model; none while it is not usable.
- **Local data:** a failed read turns the store off until the page reloads (`store.ts`'s rule for every reader); sorting
  adds reads. A code question with the store off reads on screen, and that chat becomes read.
- **Claude Code's flags** (`--append-system-prompt-file`, `--tools`, `--setting-sources`, `--add-dir`) are checked against
  `claude --help`, then one read-only probe (a word in a hand-off `chat.md`, read from another folder) shows that print mode
  reads there with no prompt or allow rule, before the code. Without the `-file` form, the text goes as
  `--append-system-prompt`.
- **Output size:** `--output-format json` prints every event, file contents read included: the run's buffer is 32 MB.
- **Sessions in the user's Claude Code history:** wanted, `--resume` needs them.
- **Project instructions:** whether Claude Code reads the project's `CLAUDE.md` with `--setting-sources ""` depends on its
  version; either way is fine.
- **Imports:** `summary.ts` and `agentuse.ts` import each other; neither calls the other at load (the repo's rule for
  `main.ts`).
- **Order:** the last of the 2026-12-05 waves. Quiet-and-looks (`remind()`'s «Пока было тихо» card, `web/drafts`,
  `web/summary`), calls and nest-and-morning (`summary.ts`'s `Ask` and `windowAnswer`, `web/summary`) land first; this one
  re-reads the files they share before editing them.

## Checks

- `triage`: the verdict word (and none); the local data's newest matched to the card's cut message (and not when it lags,
  is the user's own, or the card is only an emoji); the verdict onto its card (dropped for an older message; the mark and no
  reminder for fyi/skip); the marks taken off when switched off (pending cards only, the reminder from then); the trial count
  (the last day before today, else today; answered = in Teams or sent; read is not).
- `claude`: a code question's arguments, exactly (`Read,Grep,Glob`, the hand-off folder, `--strict-mcp-config`,
  `--setting-sources ""`, no `--no-session-persistence`); `isSessionId` (a uuid only: not a cmd injection, not empty, no
  trailing newline); `result` (one object or the last of a list, the tokens counted, an error answer thrown).
- `settings`: the defaults with `triageModel`.
- Page checks: the card's mark and its 4 s; the mark on a card under the mouse, its menu or its field (no timer, 4 s once let
  go), on one reacted to (its 10 s), late in its life (its own end); a newer message taking the mark off; «Ответы» with the
  marked ones at the bottom and a card with the user's text in place; the count line and the model row; the box «дивитись
  код», the run with `code`, «Продовжити в Claude» with its session, no box for several chats or without Claude Code.
- Pictures before each visual commit: the card with the mark, «Ответы», Settings → Notifications; the summary tab with the box
  and a code answer.
- Live, with the user's ok: the switch on for a working day (marks on «спасибо», none on a question; switched off, the marks
  gone; the next day's line); one code question in the user's project folder (an answer, the folder unchanged, the chat still
  unread, «Продовжити в Claude» opens the session).
