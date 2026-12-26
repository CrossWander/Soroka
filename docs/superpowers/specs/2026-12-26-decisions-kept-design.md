# The decisions kept, the replaced ones marked — design (short)

**Asked 2026-12-25:** the fifth and last of the ideas taken from Beever-AI/beever-atlas, all approved by the user.

## Why

Every summary has «Вирішили», with links to the messages. The next summary of the same chat takes its place, and the decision is gone with it.
«Why is the limit 1000 and not 500?» means asking an AI again, or looking through the chat. A list of what was decided, kept as the
summaries are made, answers it at once, without AI.

## What exists (built on, not rebuilt)

- A summary of a chat or a channel has the section «Вирішили»; its points have links to their messages (`cite.ts`), and a section is found in
  the text by its name (`aged`).
- The kept texts lie encrypted in `texts.bin`.
- «★ Сорочине гніздо» is a list of its own in the summary tab, picked where the chats are.

## Approaches

| | What | Trade-off |
|---|---|---|
| **A. The decisions come out of the summaries the user makes anyway (recommended)** | no request more, nothing read that the user did not ask for | a chat never summed up has no decisions here |
| B. A button that gathers the decisions of all the chats | the list is full at once | dozens of requests, and all the chats leave the computer; «★ Спитати всі чати й канали» answers a single question already |
| C. Reading in the background | nothing to press | declined on 2026-12-25: tokens and texts sent out unasked |

How a replaced one is known: **the AI is given this chat's kept decisions with the summary's request, and names the one a new decision
replaces.** By rules it cannot be told («1000 грн» replaces «500 грн», «на тій самій касі» does not), and a request of its own would cost twice.

## The change

### 1. What is kept

- After a summary of one chat or one channel: each point of «Вирішили» that has a link, with its links, the chat and its name. A point without
  a link is not kept: it cannot be checked.
- **The same period summed up again** does not double the list: for a message already in it, the newer wording takes the older one's place.
- The request gets up to 30 of the chat's latest kept decisions, numbered `[d1]`…, with the rule: when a new decision changes one of
  them, end the point with its number. Soroka takes the number out of the text and puts the old one under the new one.
- The first start after the update fills the list from the summaries kept already (up to 30 chats, those with links).
- Kept for a year, 500 at most, the oldest go first. Encrypted, as the summaries.

### 2. Where it is seen

- «★ Рішення (з ваших підсумків)» in the list of chats, after «★ Спитати всі чати й канали». No period, no AI buttons.
- A field to search by words (parts of words, as in the other searches), then the decisions, the newest first: the text, the link to its
  message, the chat. A replaced one stands under the one that replaced it: «було: …», struck through, with its own link.
- ✕ takes one out for good (the AI named something that is no decision). «Копіювати» copies what is shown.
- An empty list says where the decisions come from.

### 3. «Не в ШІ»

- Nothing of such a chat or person gets into a summary by an AI, so nothing gets here.
- Put on the list later: the chat's decisions stay in the user's own list and go to no AI. Those with a link to a message of such a person are
  not given with a request.

The picture was shown to the user together with this design.

## Limits

- Only what a summary called a decision. The AI may miss one, or miss that it replaces another; the link is there to check.
- A decision replaced in another chat is not noticed: only the same chat's are given.
- A summary of several chats, the digest and «Що я пропустив» have no «Вирішили» of their own: nothing is taken from them, nor from the summary without
  AI and the answers to questions.

## Not included

- Editing a decision, adding one by hand, export to a file or Confluence.
- A tool for agents: `search_chats` finds the messages themselves.
- A reminder that a decision was broken.

## Checked how

Tests: what is kept and what is not, the same period twice, two decisions in one message, a replaced one and a number that was never given, a hidden
chat and person, the year and the 500, the first fill, a step back to 0.37. The tab's checks and pictures, light and dark. The request tried on a
real AI with a made-up chat where one decision changes another and one only looks so. Live: a chat summed up twice.

## Order

1. Keeping them and the request. 2. The list in the tab.
