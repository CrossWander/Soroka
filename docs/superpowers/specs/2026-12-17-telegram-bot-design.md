# Channel posts to Telegram, with an agent's reply options

Asked for by the user 2026-12-17. A colleague (Savich) gets the support channel «POS 2.0 · General» in a Telegram bot and
answers from there: «выглядит удобно и не нужно тимс смотреть — можно ли такое сделать у нас?»

## What and why

- **When it is used:** mostly on the phone, away from the computer: «условно надо отойти в магазин, могу не выключить
  компьютер чтобы если что были ответы». But it works **always**, at the computer too: «через телеграм должно работать
  всегда, а не 5 минут бездействия». The computer stays on; Soroka keeps running.
- **What comes:** every new post of a watched channel, **in full** (no summary: «а зачем короткая выжимка? если можно
  вопрос дать»), and every new reply in its thread («если приходят комменты их тоже отсылать»).
- **Caught always**, whatever the channel's notification setting in Teams («тут бы и так ловить всегда, даже если все
  действия отключены»).
- **For each question, reply options to pick from** («готовь вариант или варианты ответа на выбор и присылай в
  телеграм»), made by an agent with tools: approach 2 below, picked by the user.
- **At once, nothing waits for the computer:** «если с телеграма то должно сразу выполняться в агенте а не ожидать пока
  приду и нажму отправить в условном вс коде». The agent runs in the background by itself (no hand-off into VS Code or a
  terminal that waits for Enter); a tap in Telegram sends at once (no card in «Відповіді» waiting for «Надіслати»).
- **Earlier:** the 2026-12-12 MCP spec ruled Telegram out because the computer is switched off at night. That still holds
  when it is off; this is for the times it is left on.

## Goals, non-goals, anti-goals

- Goals:
  1. A watched channel's new posts and replies reach the user's Telegram within a minute or two, always.
  2. For each one that asks something, an agent reads the thread, looks into code, logs and Jira (read-only), and sends
     what it found plus 1–3 reply options, by itself.
  3. One tap on an option, or the user's own text written as a reply in Telegram, goes into that post's Teams thread at
     once.
- Non-goals (now): refining an option over several rounds in Telegram (Savich's bot does this; later if wanted); chats
  (one-on-ones, group chats); anything while the computer is off or asleep; colleagues (see «Who gets it»).
- Anti-goals:
  - Anything reaching Teams without the user's tap or text in Telegram. The agent never sends, comments or edits
    anything itself: not in Teams, not in Jira, not anywhere.
  - Anything from Telegram waiting for the user at the computer.
  - Anyone but the paired Telegram account controlling the bot.
  - Telegram becoming a way around «Не в ШІ»: no agent run for a channel or author marked so.

## Who gets it

Only the user (2026-12-17: «только у меня и я бы не давал доступа остальным, ведь это будет сугубо мой канал в
телеграм»). The «Telegram» settings group shows only when `settings.json` has a flag set by hand; colleagues' builds show
nothing and run nothing of it. README's «No tools for background AI», CONTRIBUTING and the PR template stay as they are,
and so does `aiuse.ts`'s rule for everything else: the agent run is a path of its own behind that flag, never the `auto`
path of `aiuse.ts`. A code comment at the flag says why it breaks the README's rule and for whom.

## Constraints

- **No time limit** (the user, 2026-12-17: «без ограничений»): Telegram, the wake lock and the agent runs go on at night
  and at weekends as long as the computer is on.
- **The computer is on and Soroka runs.** The Teams session lives only in Soroka; Graph is closed by the tenant's admins.
  Windows going to sleep stops everything, so while Telegram is on, Soroka keeps the computer awake (Electron
  `powerSaveBlocker`, 'prevent-app-suspension'); the screen may still turn off and lock.
- **Telegram's servers** carry the channel's texts and the agent's findings (they may quote logs or code). The user's own
  decision; this is why it stays theirs alone.
- **api.telegram.org is reachable** from the office network (checked 2026-12-17: 302 in 0.8 s). No inbound port: Soroka
  polls Telegram (long polling); a webhook would need a public address.
- **Sending into a channel thread** is real since 683cace (the watch-only switch is gone): `teamsSend.replyInThread`
  types only into the thread's own reply box, one in sight in the thread's view; two boxes (the channel's too, where the
  text would go out as a new post) or no thread view, and nothing is clicked or typed. Goal 3 rides on it as it is.
- **Subscription limits:** every question is a Claude Code run with tools, minutes long. Runs go one at a time.

## Approaches

How the reply options are made (picked by the user: **2**):

1. No tools, like «Запропонувати відповідь» (`claude.ask`): 3 options in ~15 s, cheap, but it cannot look at logs, code
   or Jira; on a support question it guesses or says «посмотрю».
2. **An agent with read-only tools on every question.** Claude Code in the project folder with code, Elasticsearch, Jira
   and Confluence; 1–5 min and more of the limits per question; a reply that asks nothing gets no options.
3. Options from 1 at once, plus «🔍 Розібратися» running 2 on a tap: limits only where needed, but one more round trip
   from the phone. The fallback if the limits run short.

How the agent runs: a headless Claude Code run started by Soroka (picked: the user wants it at once), not the «↗ Агент»
hand-off, which opens the user's agent in VS Code or a terminal and waits there.

How new posts are found:

- **Teams' local data** (picked): the watched channel's reply chains (`replychains-2`, already read by `store.ts`) and its
  conversation's `lastMessage`, polled. Does not depend on Teams' notification setting or toasts; nothing is opened or
  marked read. Open: whether Teams keeps an unopened channel's new posts there (see «Spike first»).
- Teams' toasts and the Activity feed (today's channel cards): only with «Все действия» or banner notifications on, which
  the user does not want to depend on. Kept as they are for the computer.
- Opening the channel in the hidden page every few minutes: the fallback if the spike says no. It marks the channel read
  in Teams and must give way to the user working in the Teams window and to calls.

## How it works

### Setup (settings, a «Telegram» group)

- The user makes a bot with @BotFather and pastes its token. The token is kept encrypted (`safeStorage`, as the Jira token
  in `jira.ts`), never in `settings.json`, never logged.
- Pairing: Soroka shows a one-time code; the user sends `/start <code>` to the bot; that Telegram chat id is saved. Updates
  from any other chat are ignored (logged as «not paired», no text).
- Watched channels: picked from the user's channels (Teams' conversations of channel type), by name. «POS 2.0 · General»
  is the user's first.
- A switch «Надсилати в Telegram», off by default; a «Перевірити» button sends a test message.

### Always

- With the switch on, every new post and reply of a watched channel goes to Telegram and gets its agent run, whether the
  user is at the computer or not. Soroka's own cards on the computer stay as they are.

### Messages in Telegram

- **A post:** `<channel> · <author> · <time>`, the thread's subject if it has one, then the full text; its pictures after
  it (from the page as the hand-off gets them, `teams.postPictures`; a picture that does not come is «[зображення]»).
- **A reply in a thread:** a message that is a Telegram reply to the post's message: `<author> · <time>` and its full text.
  A post older than the switch-on (or Soroka's start) gets its message when its first new reply comes, so replies have
  something to hang on.
- **The agent's answer:** a reply to the message it answers: «🤖 Що знайшов: …» (a few lines, `path:line`, issue keys, what
  the logs show), then the options numbered, then buttons `1` `2` `3` and «Не відповідати». Long texts are split at
  Telegram's 4096 characters; buttons go on the last part.
- Texts are sent as plain text (no parse mode): colleagues' text is never markup.
- The user's own messages, the bot's sends into Teams, and «Не в ШІ» authors' messages (as `filters.ts` does) do not get an
  agent run. The user's own replies are not sent to Telegram. The user's own post is sent only as the anchor of its thread,
  «Ваш пост: …», when the first colleague's reply to it comes (my call: those replies are the ones the user waits for
  most, and they need a message to hang on).

### The agent run

- When: a new post, or a new reply in a watched thread. Replies in one thread wait 2 minutes after the last one, so a
  back-and-forth gives one run, not one per line.
- What it gets: the thread so far (post + replies) in `chat.md` of a hand-off folder, as `handOff` writes it today (the
  colleagues' fence, the pictures as files), plus which message is new.
- How it runs: by itself, at once, like `claude.askCode`, in the project folder (`settings.projectDir`; none, or «ask
  every time», gives a Telegram line «папка проєкту не вибрана» instead of options), the summary's model setting, but with
  read-only MCP tools as well: built-in Read, Grep, Glob, plus an allowlist of the user's read-only MCP tools
  (Elasticsearch search, Jira get / search, Confluence get / search and the like). Nothing that writes, sends or runs
  commands. Up to 10 minutes; one run at a time, the rest queued.
- What it returns: JSON — `{ "answer": false }` for a message that asks nothing (a thanks, a colleague who took it), else
  `{ "answer": true, "found": "…", "options": ["…", "…"] }` with 1–3 options in the language of the thread. Anything else
  is shown as it came, with no buttons.
- A failed or timed-out run: one Telegram line «🤖 не вийшло: <why>», no retry.

### Sending

- A tap on `1`–`3`: that option goes into the post's thread at once through `teamsSend.replyInThread` (its checks: the
  thread's own reply box, alone in sight and free), inside `inChat` as the other sends. The Telegram message is edited to «✅ надіслано
  варіант 2» or «⚠️ не надіслано: <why>»; its buttons are removed either way, so a second tap does nothing.
- The user's text sent as a Telegram reply to any message of that thread: goes into the thread as written, at once, same
  checks, same confirmation. A text that replies to nothing: «відповідайте на повідомлення посту».
- «Не відповідати»: the buttons go, nothing is sent.
- The 🤖 label: as Soroka's answer cards apply it today.
- The thread has new replies since the options were made: they are sent anyway (the user saw them in Telegram).
- The user is typing in that channel's reply box in the Teams window at that moment: `replyInThread`'s checks refuse, the
  Telegram message says why; nothing of the user's text is touched.

## Spike first

The plan's first task (my call): with the channel not opened for a day, does Teams' local data get its new posts, and new
replies to older threads, within a minute or two, and does it keep doing so with the window hidden and the screen locked?
Read only, from the running app's local-data reader, no clicks. Yes: the plan goes on as written. No: the plan is amended
for the fallback (open the channel in the hidden page every 2–3 minutes, through the same queue as the sends, giving way to
the user and to calls).

## Testing

My call: receiving and the agent are tested on the real «POS 2.0 · General» without tapping anything (the only sends go
to the user's own Telegram). Sending is tested in the channel where the user is alone; there, and only there, the
user's own posts count as a colleague's, so a post makes a Telegram message with options to tap.

## Left to the builder

- Where the code lives (a `telegram.ts` for the Bot API and a channel watcher beside `store.ts` are the obvious split),
  the polling intervals, the queue.
- How the read-only allowlist is built and shown in the settings, and the exact Claude Code flags. It must hold: no
  built-in tool but Read, Grep, Glob; no MCP tool off the list; the user's own permission rules do not widen it. Prove it
  once with a run that is asked to call a tool off the list and is refused.
- Whether Telegram is called through Electron's `net` (follows the system proxy) or Node's fetch.
- The settings group's look, uk/en/ru texts.
