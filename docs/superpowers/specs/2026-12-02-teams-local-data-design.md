# Reading Teams from its own local data — design

2026-12-02. Approach agreed with the user: a mixed scheme — read from Teams' local data, act through Teams' UI, fall back to the screen.

## Why

Soroka reads Teams by looking at the screen of its hidden Teams page (the DOM). That costs the user in four ways:

- **Reading marks chats read.** `read`, summaries, «Що я пропустив» and the digest open each chat, and Teams then counts it as read by the user.
- **History is slow.** About 30 s per 100 messages, with a dark veil over the page while it scrolls. A click on another chat meanwhile breaks the run.
- **Only 25 chats are visible.** Teams draws only the first 25 chats of its list. Chats below them do not exist for Soroka. On 2026-11-26 the self-chat fell below them: for about an hour Soroka could not park a hidden window on it, and the open chat's new messages were read silently.
- **Every Teams redesign breaks selectors.** The self-check exists because of this.

Teams web keeps all of this itself in IndexedDB, in its own page. Soroka already runs code in that page over DevTools.

## What was measured (2026-12-02, the user's profile, read only)

- **`conversation-manager` / `conversations`: 466 conversations.**
  - Each record has the last message (id, time, sender, content), `threadType`, `properties.consumptionhorizon` (the read mark) and `threadProperties` (`topic`, `isRead`, `isLastMessageFromMe`, `hasTranscript`).
  - Each record also has `members`. All 367 chats have it; 51 have a `topic`.
- **`replychain-manager` / `replychains-2`: 14 440 reply chains,** keyed `[conversationId, replyChainId]`, with index `latestDeliveryTimeByConversationId`.
  - Each chain's `messageMap` holds the messages: `id` (= ms time), `creator`, `imDisplayName`, `content` (HTML), `messageType`, `originalArrivalTime`, `isSentByCurrentUser`.
  - **Coverage.** For 37 of the 40 newest conversations, the last message was in the cache, chats never opened included. The exceptions are internal `streamof*` streams and one channel topic.
  - **Depth.** Hundreds to 1449 messages per chat, 40–120 days.
- **Speed.** All 1449 messages of a chat read in 130 ms. The screen would take about 7 minutes.
- **Unread.** The read mark ≥ the last message, or the last message is the user's own, means read. This agreed with the chat list on screen for 25 of 25 chats, but none of them were unread at the time.
- **Other stores.**
  - `profiles` / `profiles`: 787 people (`mri`, names, email).
  - `activity-manager` / `feed-items`: 73 Activity items.
  - The self-chat is the conversation `48:notes`.
- **Live updates.** The page gets conversation updates from its worker in batches (an internal `mtmaSubscriptionUtility` subscription). It can be reached only through Teams' internal objects.

## Goals

- Read the chat list, unread state, personal mentions, messages, history and the Activity feed without opening a chat. Soroka's reading never changes what the user has read.
- History for summaries, «Що я пропустив», the digest and `tb.mjs read` in well under a second, with no veil.
- All conversations, not the 25 on screen.
- When the data is missing or its shape changed, every feature still works through the screen as today. The self-check says which path is in use.

## Non-goals

- Sending, reactions, quoting, GIFs, calls, rings and the compose box stay in the UI as today.
- No calls to Microsoft's services with tokens taken from the page. To the company that is a foreign client.
- No new real-time signal. The chat-list MutationObserver (`watchChats`) stays the trigger; data replaces only what is read after it fires.

## Anti-goals (a failure even if it works)

- Writing to Teams' IndexedDB, or opening it in any mode other than `readonly`.
- Anything that moves a read mark.
- Data from it going anywhere the screen-read data does not go today. The "Не в ШІ" list, the AI-off setting and the untrusted-data fencing apply unchanged.

## Constraints

- It runs inside the Teams page, through the existing `run`/`cdp` helpers in `src/teams.ts`. It works only after the page loaded, like everything there.
- **Which database.** Names are `Teams:<manager>:react-web-client:<tenant>:<user>:<locale>`. One profile holds a set per UI locale; this one has both `ru-ru` and `uk-ua`, and Soroka forces `ru-RU`. Pick the locale whose `conversation-manager` has the newest `lastMessageTimeUtc`, never a fixed one.
- **Untrusted content.** Message content is HTML written by other people. It goes through the same text extraction and fencing as screen-read text, never into innerHTML of Soroka's pages.
- **Unknown shape.** The shape is undocumented and can change with any Teams update. Every read validates the fields it uses and throws a `store` error on anything unexpected.

## Design

A new module, `src/store.ts`: Teams' local data, read only. Its functions return Soroka's existing types, so callers change little.

- **`conversations(): Promise<Chat[]>`.** All chats, meetings and channel topics, newest first.
  - Title: `threadProperties.topic`; else the names of the other members from `profiles`; else `imDisplayName` of the last message from someone else.
  - `type` maps to `direct` / `group` / `meeting` / `self` as `chatList` does today.
  - `unread`: the read mark is before the last message, and the last message is not the user's own.
  - `mention`: the last unread message mentions the user (a Mention element with the user's `mri`). This must agree with Teams' own personal-mention mark; check it.
- **`messages(c: ChatRef, n, opts): Promise<Message[]>`.** The same options as `history` (`since`, `afterMine`). Built from `replychains-2` through the conversation index, oldest first.
  - Content HTML becomes the same `Message` that `lastMessages` builds today: author, `mine`, text, `quote`/`replyTo` for quoted replies, `images` for inline pictures.
  - System messages (`ThreadActivity/*`, `Event/*`) are dropped.
- **`activity(): Promise<Activity[]>`.** From `feed-items`, mapped to the same kinds `checkActivity` reads today.
- **Self-chat.** `selfChat()` resolves to `48:notes` from data.

**Wiring.** Where a caller reads (`chatList` in scan, `/chats`, `/unread`, `findChat`; `history` and `lastMessages` in summaries, drafts' context, `/messages`, style learning; `activity` in `checkActivity`), it asks the store first and falls back to the current screen code when the store throws.

- `inChat` / `restoreChat` wrap a read only when the screen path is used. Data reading needs no chat opened, no veil and no parking afterwards.
- `currentChatId`, `lastMessages` for the chat the user is looking at, and everything that acts stay on the screen.

**Self-check.** `selfCheck` adds `store ok` or `store –` with the reason. The settings «Перевірка» and «звіт для автора» show it.

## Calls made after the builder check (the designer's, not the user's)

1. **Keys and strings.**
   - `Chat` gets structured fields from the store: last message id, its time, `mine`, author. They are absent on the screen path.
   - The display strings stay, formatted like the screen: `Вы: ` / `Ви: ` / `You: ` for the user's own last message, `Author: ` in groups, `HH:MM` today. `mine()` and `authorOf` keep working on either path.
   - The de-dup key `state.seen[id]` becomes the message id when the store gave one. A one-time migration may repeat a card for a chat unread across the upgrade; that is accepted.
   - The path is sticky per page load: after a store failure, the screen is used until the next load. One look and the next never flip between paths.
   - Untitled groups are named the way the screen names them: the other members' names joined with ", ". The "Не в ШІ" and mute matching then sees the same titles.
2. **The cache holds less than asked.** Return what is there with the oldest cached time; do not fall back to the screen, which would mark chats read.
   - Summaries and «Що я пропустив» say so in their header ("кеш Teams — з DD.MM").
   - `afterMine` with no own message in the cache reads the whole cache.
3. **Which conversations.** Each caller keeps today's set: chats and meetings (`direct` / `group` / `meeting` / `self`), not hidden ones. Channels stay with the Activity feed, as today. The only difference is that the set is all of them, not the 25 drawn.
   - `findChat` prefers an exact title, then the newest match among several. A 409 lists the 5 newest matches.
   - A chat that is not drawn can be read. Sending to it fails as today, with "did not open".
4. **Guard against data that is quietly wrong.** Each scan compares the store's unread and mention with the marks on the drawn chats. On a disagreement, that look uses the screen and logs `store disagrees: …`. The self-check shows the count. There is no user setting.
5. **Guards that exist only because reading opens a chat.**
   - Relaxed on the store path:
     - `checkActivity` may run while the window is in use;
     - drafts mode may scan while the window has focus;
     - `closeAnswered` treats a card's chat as read by the user when Soroka did not open it (flagged per card).
   - Kept, since they limit what reaches the AI: the digest sends only previews of unread chats; style learning skips unread chats.

## Left to the builder

- Unread and mentions against real unread chats: compare with the chat list's own marks on a working day and log differences. Note `threadProperties.isRead` and `isLastMessageFromMe` too.
- How fast a new message reaches `replychains-2` without the chat being opened. A watcher was running when this was written. If it can lag, scan reads the chat list from data and messages from the screen until data has the message (compare ids).
- Content parsing against the screen: for the same chats, the store's `Message` list next to `lastMessages`/`history`. Quotes, mentions, edited and deleted messages, attachments, images, code blocks.
- Inline images: the data has their URLs. The page may need its own fetch to read them for the AI, as `imageData` does today.
- The self-chat parking itself still clicks a list item, which may not be drawn (the 25-chat limit). Whether data's `48:notes` can be opened another way (Teams search, a route) is open; the fallback is today's behaviour, logged.
- Meeting transcripts (`hasTranscript`): a pointer for the meeting-recap work, not part of this change.

## Approaches considered

1. **Screen only (today).** It works, but costs the four things in "Why".
2. **Teams' local data for reading, UI for actions, screen as fallback (chosen).** Big gains for reading at no new risk to actions. The cost is a second reading path to keep alive, behind the self-check.
3. **Teams' internal services or Microsoft's APIs.** Rejected: the internal objects are fragile, and token calls look like a foreign client to the company.
