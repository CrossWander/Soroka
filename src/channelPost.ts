// A channel post handed to an agent from its «↗ Агент» (agentuse.ts postToAgent): the key the agent's reply comes back with
// (draft_reply's chat, POST /draft), and whether the post is taken already, so Soroka's «Взяв у роботу» is not written over
// a colleague who took it (the user's ask, 2026-12-17: «если кто-то взял по типу Савич, то ничего не пиши»).

// Channels are only looked at and logged until a test in a channel where the user is alone (2026-12-17: «пока просто
// просматривай работу каналов или логируй»): no «Взяв у роботу» written, a post's card copies its text and opens the post
const CHANNEL_SEND = false;
export const channelSends = () => CHANNEL_SEND;

// a message of the post's thread as Teams' local data gives it (store.postThread)
type ThreadMsg = { author: string; mine: boolean; text: string };
// post:<channel id>/<post id> — the channel's id as Teams names it, the post's id its time in ms (teamsUi.postRef)
const KEY = /^post:(19:[\w.-]{1,200}@thread\.(?:tacv2|skype))\/(\d{1,20})$/;
export const postKey = (conv: string, mid: string) => `post:${conv}/${mid}`;
export const fromPostKey = (s: string): { conv: string; mid: string } | null => {
  const m = KEY.exec(s.trim());
  return m ? { conv: m[1], mid: m[2] } : null;
};

// Taken: a reply of the user's own, or one by anyone but the post's author saying they took it (uk/ru words: a colleague's
// question is not taking it). msgs: the post first, then its replies (store.postThread).
const TOOK = /взя|візьм|возьм|беру|в\s+робот|в\s+работ/i;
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
// «Взяв у роботу» under a post just handed to the agent: written only where nobody took it. read: the thread as Teams' local
// data has it (null: none); send: the reply into its thread. No thread to look at: nothing written ('unread').
export async function claim(read: () => Promise<ThreadMsg[] | null | undefined>, send: () => Promise<unknown>) {
  const msgs = await read();
  if (!msgs?.length) return 'unread';
  if (taken(msgs)) return 'taken';
  await send();
  return 'sent';
}
