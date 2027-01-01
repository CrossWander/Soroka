// A channel post handed to an agent from its «↗ Агент» (agentuse.ts postToAgent): the key the agent's reply comes back with
// (draft_reply's chat, POST /draft), and whether the post is taken already, so Soroka's «Взяв у роботу» is not written over
// a colleague who took it (the user's ask, 2026-12-17: «если кто-то взял по типу [коллеги], то ничего не пиши»).

import { CHANNEL_ID } from './shared/settings';

// a message of the post's thread as Teams' local data gives it (store.postThread)
type ThreadMsg = { author: string; mine: boolean; text: string };
// post:<channel id>/<post id> — the channel's id as Teams names it, the post's id its time in ms (teamsUi.postRef)
const KEY = new RegExp(`^post:(${CHANNEL_ID.source.slice(1, -1)})/(\\d{1,20})$`);
export const postKey = (conv: string, mid: string) => `post:${conv}/${mid}`;
// a chat's, as the hand-off gives it to the agent: two chats may have one title (teams.findChat)
export const chatKey = (id: string) => `chat:${id}`;
export const fromPostKey = (s: string): { conv: string; mid: string } | null => {
  const m = KEY.exec(s.trim());
  return m ? { conv: m[1], mid: m[2] } : null;
};

// Taken: a reply of the user's own, or one by anyone but the post's author saying they took it (uk/ru words: a colleague's
// question is not taking it). msgs: the post first, then its replies (store.postThread).
export const TOOK = /(?<!\p{L})(?:[ву]зя|візьм|возьм|беру|в\s+робот|в\s+работ)/iu;
export const taken = (msgs: ThreadMsg[]) => msgs.slice(1).some(m => m.mine || (m.author !== msgs[0]?.author && TOOK.test(m.text)));
// What the «taken» check read, for the log, with no names or texts: each reply as who wrote it — P the post's author, me the
// user, O1, O2… everyone else — with * where it says it took the post; the last 20 replies at most
export function threadSeen(msgs: ThreadMsg[] | null | undefined) {
  if (!msgs?.length) return 'nothing';
  const others = new Map<string, string>();
  const who = (m: ThreadMsg) => m.mine ? 'me' : m.author === msgs[0].author ? 'P'
    : others.get(m.author) ?? (others.set(m.author, `O${others.size + 1}`), others.get(m.author)!);
  const r = msgs.slice(1).map(m => who(m) + (TOOK.test(m.text) ? '*' : ''));
  return `${r.length} replies${r.length ? `: ${r.slice(-20).join(' ')}` : ''}`;
}
// «Взяв у роботу» under a post just handed to the agent: written only where nobody took it (agentuse.ts postToAgent). msgs: the
// thread as Teams' local data has it; none: no thread to look at, nothing written
export const markDue = (msgs: ThreadMsg[] | null | undefined) => (!msgs?.length ? 'unread' : taken(msgs) ? 'taken' : 'due');
