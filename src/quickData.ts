// What the quick view draws (src/shared/quick.ts), from Teams' saved data: the chats as the list draws them, a chat's latest
// messages, and the chat it shows first.
import type { Chat } from './teams';
import type { StoreMessage } from './storePage';
import type { QuickChat, QuickMsg } from './shared/quick';
import { emoji } from './askAnswers';

export const toQuickChats = (chats: Chat[]): QuickChat[] =>
  chats.map(({ id, title, preview, time, unread, mention }) => ({ id, title, preview, time, unread, mention }));

// reactions by their emoji, in the order first put, with how many put each
export const toQuickMsgs = (msgs: StoreMessage[]): QuickMsg[] => msgs.map(m => {
  const reactions: QuickMsg['reactions'] = [];
  for (const r of m.reactions ?? []) {
    const e = emoji(r.key), had = reactions.find(x => x.emoji === e);
    if (had) had.count++; else reactions.push({ emoji: e, count: 1 });
  }
  return { id: m.id, at: m.at, author: m.author, mine: m.mine, text: m.text, ...(m.quote !== undefined ? { quote: m.quote } : {}),
    ...(m.replyTo !== undefined ? { replyTo: m.replyTo } : {}), images: m.images.length, files: (m.files ?? []).map(f => f.name), reactions };
});

// the chat shown first: the one Teams is about to open (target), if it is among them; else the newest; none without chats
export const pickOpen = (chats: QuickChat[], target: string) => (chats.some(c => c.id === target) ? target : chats[0]?.id ?? '');
