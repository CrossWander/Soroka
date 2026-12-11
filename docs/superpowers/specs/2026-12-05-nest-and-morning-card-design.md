# The magpie's nest and the morning card «while you were away»

Two things from the review of 2026-12-05, both answered by the user with «давай по твоему выбору» (every open question
took the recommended pick):

- **The nest** (picked: «Из списка чатов «Выжимки» и из меню значка»; «Все, включая ваши и заметки себе (ваши помечены
  «вы»)»): the links, files and Jira-style issue keys of the last week, from every chat and meeting, in one place.
- **The morning card** (picked: «Утро: «пока вас не было»» over «Без расписания: кнопкой из трея» and «Пятница: неделя по
  задачам Jira»): the daily digest stops being an 18:00 AI retelling of today's chats nobody switched on, and becomes a card
  around 09:00 with what waits for the user since yesterday, without AI. «Если за неделю утренняя карточка не приживётся,
  сделать второе: удалить таймер и оставить кнопку в трее» — that is a later change, not this one.

Builds on `2026-12-02-teams-local-data-design.md` (reading Teams' IndexedDB, read only, no chat marked read). A small change
each: this note is their whole design.

## What and why

- **The nest.** Links get lost in chats: a labelled link («тут») shows only its words in a summary, because `storePage`
  drops `href`; a file sent alone is dropped as a message with no text (the `messages` op's filter
  `(m.content ?? '') !== ''`); `digest.links()` keeps 5 per chat. The nest gathers them from Teams' local data, so nothing
  opens and nothing becomes read.
- **The morning card.** The digest was never switched on (`digestAt` empty, `digestDay` empty); its 18:00 run read today's
  chats into Opus (10–30 thousand tokens) and the card said only «Чатів: 12. Нажмите». What the user really misses — the
  unread chats from the night — went into it as one preview each. Soroka starts at 09:00–09:35 every working day; the card
  comes a few minutes later, once Teams has caught up on the night, from the '!' view («Що я пропустив»), by rules
  (`digest.ts`), 0 tokens.
- **Non-goals:** the nest to the AI, a saved nest, channels in the nest (the store reads chats and meetings only), pictures
  (their addresses open only inside Teams), a weekly «В гнезде N блестяшек» card, hiding false issue keys, leaving out the
  chats of «Никогда от» (that list is about cards; the nest is a lookup the user opens, as the summaries are, and they read
  those chats too), a cap on Jira requests at once (at most 40 small reads as the user, only on the user's own pick); the morning card
  with AI, a second card later in the day, moving a time a user already set (18:00 stays 18:00), the tray-item fallback, a
  weekday filter (on a weekend the card comes only to a user at the computer with unread chats).
- **Anti-goals:** a chat becoming read because the nest or the card looked at it (neither ever opens a chat); a link from
  someone's message run as anything but a web page; tokens spent without a click.

## Approaches

- **One read per chat (picked) or one op over every chat inside the page.** Per chat reuses the `messages` op as it is, and a
  chat's failure stays that chat's; one op is faster, but new in-page code and all or nothing. Later, if it gets slow.
- **`links`/`files` only when asked (`rich`, picked) or on every message.** Every reader (the watcher every 2 s, the
  summaries, the API, Claude sessions) would parse anchors and carry more JSON for nothing, and a failure in the new code
  would fail every read and turn the store off.
- **`nest` in `digest.ts` (picked) or a module of its own.** It is one pure function on digest's own `JIRA`, `LINK` and
  `FILE` rules.
- **The digest's timer and `digestAt` (picked) or a new timer and setting.** The once-a-day mark, the retries and the waits
  are there; a new setting would leave a dead one.
- **The card from Teams' local data only (`local`, picked) or falling back to the screen as summaries do.** A run nobody
  asked for, while the user is away, would open chats and mark them read; failing is cheaper — it tries again.

## Decided

### The nest («★ Сорочине гніздо»)

- **Where:** a pseudo-chat `'#'` in the summary tab's picker, after «★ Кілька чатів…»: «★ Сорочине гніздо (посилання,
  файли, задачі)»; and «Сорочине гніздо…» in the tray menu after «Підсумок чату…» (same `enabled` as it), opening the tab on
  it (`showSummary('#')`).
- **On screen:** picked, it builds itself — no button, no AI — once it has stayed picked for 300 ms (the arrow keys in the
  closed picker pick each item they pass; passing over it reads nothing). The period select is disabled; «Зробити підсумок»,
  «Вибірка без ШІ», «Відкрити в чаті ШІ», «↗ Розібрати в агенті» and the question row are not shown. Three groups in this
  order, each only when it has items: «Задачі», «Файли», «Посилання». A line per thing, newest first: what it is (for an
  issue `KEY · status · summary` when Jira answers, else the key) with `×N` when it came in N messages; under it, small, the
  chat, the date and time, and the author of its newest message («ви» for the user's own). A click opens it; the address
  shows on hover. «Копіювати» copies the list as text (group names, each line with its address and where it came from).

```
[★ Сорочине гніздо (посилання, файли, задачі) ▾]  [за тиждень ▾]   (period disabled)
За 7 днів з усіх чатів і зустрічей, нові згори. Жоден чат не став прочитаним, нічого не пішло в ШІ.
ЗАДАЧІ
  DEMO-12 · In Progress · Звіт по продажах ×3
  Команда продажу · 05.12, 10:00 · Олена Приклад
ФАЙЛИ
  Звіт за листопад.xlsx ×2
  Марко (ви) · 05.12, 09:00 · ви
ПОСИЛАННЯ
  Дашборд продажів
  Олена Приклад · 05.12, 08:00 · Олена Приклад
[Копіювати]
```

- **What counts:** every chat, meeting chat and the self-chat with a message since midnight 7 days back (as the tab's «за
  тиждень», `range('d7')`), all of their messages since then, the user's own included.
  - a link: an `<a href>` of the message's own HTML (not of a quoted reply), http(s) only, either quotes, with its words
    (tags inside left out; a picture link has none); a bare address in the text too (a full stop or comma after it left out);
  - a task: a link to `…/browse/KEY` (it is not also a link), or a key in the text (the summaries' rule,
    `[A-Z][A-Z0-9]{1,9}-\d{1,6}`);
  - a file: an attachment from the message's `properties.files` (its name; its sharing link, which opens in Office's viewer,
    before the file's own address; https only); or a link whose words are a file name (the summaries' `FILE` rule:
    «Budget.xlsx»), or with no words, whose address ends in one (its last path segment: «Q4 plan.xlsx») — never by its host
    (`foo.log.example.com` is a link);
  - Teams' own links (meeting invitations, its pages: `TEAMS_PAGE`) are left out;
  - the same thing (an issue by its key, the rest by address) in several messages is one line with `n`, told by its newest;
    once per message.
  - At most 40 issues (Jira is asked about each), 100 files, 100 links: the newest.
- **Jira:** only with the Jira address set; through `jira:issue` as the cards do (as the user, cached 5 minutes); not signed
  in or away: the key alone. A click opens the issue as the cards do (`open:jira`); with no Jira address, a key that came as a
  link opens that link, a bare key does nothing.
- **Opening a link or file:** `open:link` in the main process, a web page only (`WEB_LINK`: http(s), no whitespace), where
  Teams' links open (setting «Посилання»): in a window of the app with Teams' session (SharePoint opens signed in), or in the
  browser. The same window Jira uses.
- **Only Teams' local data:** `store.state()` off, or every chat's read failing → the nest says so (`nest.noData`) and shows
  nothing; the screen is never read for it (every chat would become read). One chat failing (a huge chain, a timeout) is
  skipped and counted in the log; it never turns the store off for the other readers — only the list of chats goes through
  the store's on/off switch. During a call the chats page loads first, as for any read.
- **Data path (my call):** `storePage`'s `messages` op takes `rich` (the nest alone asks): then each message gets `links` and
  `files`, and a message with a file and no text is kept. Without it nothing new runs and every message is as today, and
  `toMessages` stays as it is, so the summaries, the local API (`GET /messages`) and the hand-off read exactly what they read
  today: links and files never reach a `Message`, never an AI. One `storeRun` per chat of the week.
- **Privacy:** the list lives in the tab only: not in `state.json`, not in the log (the log line is `nest: <chats> chats,
  <items> items, <k> not read`), never to the AI. Text only on the page (no `v-html`).
- **Unverified:** `properties.files`. Teams' own code reads it as `JSON.parse(e.properties?.files ?? "[]")` with `fileName`,
  `title`, `objectUrl`, `shareUrl` (the sharing link maybe under `fileInfo`); the IndexedDB records were never looked at. A
  read-only look comes before any code: the entries' and `fileInfo`'s keys, the `content` of a message that is only a file,
  whether the self-chat has reply chains, the shapes of `<a>` tags. Without the field, files come only from links.

### The morning card («Поки вас не було»)

- **The timer** (`summary.ts`, the digest's own, every 30 s): the same time setting `digestAt`, the same once-a-day mark
  (`state.digestDay`), retries (15 minutes, 3 times) and waits (a call; Teams' window in focus — the user is looking at the
  chats themselves —; `quiet()`: the quiet hours and «Тиша на годину»; a full-screen app). New, and decided by a pure
  function (`digest.morningDue`) so it is tested:
  - it runs only while `store.state() === 'ok'` and the Teams page is at least 3 minutes old (Teams catches up on the night
    in its first minutes; its local data is the last session's until then) — otherwise it waits and the day is not marked,
    so a store that comes back later that day still brings the card;
  - it waits for the user at the computer (Windows' idle state `active`): the card is for their return;
  - the run is `'!'` with `plain: true` and `local: true`: the unread chats (up to 10), each from the user's last message,
    by `digest.ts` rules, from Teams' local data only — a store going off mid-run fails the run (tried again in 15 minutes)
    instead of reading the chats on screen. 0 tokens, no chat opened, nothing marked read;
  - nothing missed on a page under 10 minutes old: the day stays unmarked and it looks again in 5 minutes; on an older page
    nothing missed is the day's answer.
- **The card:** only when `r.count > 0` (nothing missed, no card). Title «Поки вас не було · непрочитаних чатів: {n}»;
  message: one line per chat — its name and how many messages wait since the user's last one — the first 5, each cut to
  90 characters, no details and no closing «Без ШІ…» note, lines kept (`full`); accent, 10 s, then in the tray's «Останні
  сповіщення» (`long`), never takes focus (as every card). A click opens the summary tab on «★ Що я пропустив» with this
  result (`showSummary('!', r)`): who wrote what and what waits, by rules; there «Зробити підсумок» is the AI's retelling, on
  the user's click. The result is kept as the last of '!' (`remember`), so picking «Що я пропустив» later shows it with its
  time.

```
┌──────────────────────────────────────────────┐
│ Поки вас не було · непрочитаних чатів: 3   ✕ │
│ Олена Приклад · 2 повідомл.                   │
│ Команда продажу · 9 повідомл.                 │
│ Іван Петренко · 1 повідомл.                   │
└──────────────────────────────────────────────┘
```

- **The setting:** `digestAt` stays where it is (⚙ → «Підсумок») and stays off by default; its name and note change to
  «Зранку: поки вас не було» and what the card is. The guide's switch turns it on at 09:00 (was 18:00) and its note says
  «О {at} — хто писав вам, поки вас не було; без ШІ». A time a user already set is kept; the release text says the digest
  became this card.
- **The log:** `morning: <n> chats` when it ran, `morning: 0 chats on a new page, again in 5 min`, `morning: opened` on a
  click — counts only, so a week later the user and I can see whether it took.
- **README** (`README.md` and `README.uk.md`): the digest leaves the «background AI» list; the card and the nest get a line
  each under «Summaries».

## Files touched

- Morning card: `src/summary.ts` (timer, `local`), `src/main.ts` (`pageAge`, `readHistory`'s `local`), `src/digest.ts`
  (`chatHeads`, `morningDue`, `morningAgain`), `src/aiuse.ts` (a comment), `src/i18n.ts`, `web/guide/App.vue`,
  `test/digest.test.ts` (new), `test/ui/guide.cjs`, `test/ui/toast.shots.cjs`, `README.md`, `README.uk.md`.
- Nest: `src/storePage.ts`, `src/store.ts` (`allSince`), `src/teams.ts` (`WEB_LINK`), `src/digest.ts` (`nest`),
  `src/summary.ts` (`nest`), `src/jira.ts` (`openLink`, `open:link`), `src/main.ts` (tray item, `summary:nest`),
  `src/preload.ts`, `src/shared/ipc.ts`, `src/shared/drafts.ts` (`NestItem`), `src/i18n.ts`, `web/summary/App.vue`,
  `web/summary/Nest.vue` (new), `web/summary/summary.css`, `test/storePage.test.ts` (made by the calls wave),
  `test/allSince.test.ts` (new), `test/links.test.ts`, `test/digest.test.ts`, `test/ui/summary.cjs`, `test/ui/fixture.json`,
  `test/ui/shots.cjs`, `README.md`, `README.uk.md`.

## Risks

1. **The order of the waves:** quiet-and-looks, then calls, then this, then ai-revive. `storePage.ts` gets `op: 'calls'` and
   the meeting read from the calls wave, which also makes `test/storePage.test.ts`; `web/summary`, `web/guide` and the page
   checks get the magpie of empty screens and the tray menu «Тиша на годину» from quiet-and-looks. Both come first and are
   re-read; ai-revive comes after and re-reads `summary.ts` (`Ask`, `windowAnswer`, `askFrom`) and `web/summary/App.vue`.
2. **`properties.files` unseen** (above): a read-only look first.
3. **Teams' catch-up after its load:** 3 minutes, and 10 for «nothing missed», are a guess; the live check of a morning with
   messages from the night tells. Too short → a card with fewer chats than Teams shows.
4. **Speed:** one read per chat of the week; ~60 chats ≈ 2–4 s. Slower → one op over all chats inside the page.
5. **Jira:** up to 40 requests as the user; with Jira away the keys come alone. False keys like `UTF-8` or `ISO-9001` show
   as issues, as they do in the summaries today.
6. **Addresses from other people's messages:** only a web page opens, only as text on the page, the same way a click in
   Teams opens it.
7. **The count on the card is at most 10:** '!' reads the 10 newest unread chats; the card lists 5 of them.
8. **A late card:** Soroka started at 14:00, Teams' window in focus all morning, or the user away → the card comes at the
   first free moment; still «while you were away».
9. Noticed, not touched: the tab's «★ Усі чати за сьогодні (дайджест)» and «ШІ складає дайджест дня…» still say «дайджест»
   for the '*' item; say if they should change.

## Checks

- `digest.chatHeads`: a line per chat, the first five, each at most 90 characters, no details, never the closing note.
- `digest.morningDue`: from the time set, once a day, not when off; not with the store unknown or off, nor on a page under 3
  minutes old (the day unmarked); not while not free, nor before a retry; `free` asked last. `digest.morningAgain`: nothing
  missed on a page under 10 minutes old → again.
- `storePage`: with `rich`, a link's address and words (tags inside out, either quotes, `&amp;` decoded, a picture link
  without words), mailto, `javascript:`, relative and empty addresses left out; a file's name and its sharing link before
  its own address, https only; a file alone kept; without `rich` the messages as before; a quoted reply's link not the
  message's own.
- `store.allSince`: the week's chats only, read with `rich`, their messages since then; a chat failing skipped and counted,
  the store still on; every chat failing, or the store off → `null`.
- `WEB_LINK`: http(s) only, no whitespace, no other scheme.
- `digest.nest`: a labelled link keeps its address; `/browse/KEY` is a task and not a link; Teams' links out; the same
  address in three messages of two chats is one line ×3 told by the newest; a bare address loses its full stop; attachments,
  file-named links and addresses ending in a file are files, a host never makes one; the user's own marked; at most 40 issues.
- Page checks: the picker has the nest; picked, it calls `summary:nest` once and never `summary:run`, shows the three groups,
  an issue with its status and ×3, «ви», no AI buttons, the period disabled; passing over it calls nothing; clicks call
  `open:link` / `open:jira`; «Копіювати» gives the text; `null` → the no-data line, no list; the tray's preset opens it
  built. The guide's switch saves 09:00 and its note says 09:00.
- Pictures before merging: the card, the guide's step 2, the settings' «Підсумок» section; the nest in light and dark, and
  its no-data state.
- Live: Soroka started in the morning with messages from the night — no run in its first 3 minutes, then one card, Teams'
  unread markers unchanged, no tokens; the computer left at the time — the card on the return; the nest on a week with a
  file and a labelled link — both open, counters unchanged.
