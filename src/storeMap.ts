// Teams' local data (storePage.ts) in Soroka's own shapes: the chat list as the screen shows it (titles, "Вы: …" previews,
// times), messages as lastMessages reads them, Activity kinds as their icons are named on screen. Pure: no Electron, so a
// harness loads it too. Soroka sets Teams' UI language to Russian (base.ts appendSwitch('lang')): the screen's own words are
// Russian, and so are these.
import type { Chat, Message, Activity } from './teams';
import type { StoreChat, StoreMessage, StoreActivity, StoreCall } from './storePage';
import { t } from './i18n';

const ME = 'Вы', SELF = ' (вы)';
const pad = (n: number) => String(n).padStart(2, '0');
// as the chat list writes a message's time: today its time, before that its date (yesterday too, seen 2026-12-02)
export function listTime(at: number, now: number): string {
  const d = new Date(at), today = new Date(now); today.setHours(0, 0, 0, 0);
  if (at >= today.getTime()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
}
export function toChats(data: { me: string; chats: StoreChat[] }, now: number): Chat[] {
  return [...data.chats].sort((a, b) => b.lastAt - a.lastAt).map(c => {
    const self = c.id === '48:notes';
    // a one-on-one chat's id is the two people's ids "@unq.gbl.spaces"; a group's is "@thread.v2" (with or without a topic)
    const type = self ? 'self' : c.type === 'Meeting' ? 'meeting' : c.id.endsWith('@unq.gbl.spaces') ? 'direct' : 'group';
    const mine = c.lastFrom === data.me;
    const unread = !mine && !self && Number(c.lastId) > c.horizon;
    return { id: c.id, title: c.title || c.lastFromName, type, time: listTime(c.lastAt, now), unread, mention: unread && c.mentionsMe,
      // no stored preview (Teams' startup jobs leave some without): as the list draws it, a group's with its author
      preview: c.preview || (mine ? `${ME}: ${c.lastText}` : type !== 'direct' && c.lastFromName && c.lastText ? `${c.lastFromName}: ${c.lastText}` : c.lastText),
      lastId: c.lastId, lastAt: c.lastAt, lastMine: mine, lastAuthor: c.lastFromName, lastFrom: c.lastFrom, lastKind: c.lastKind, lastText: c.lastText };
  });
}

// Whether a chat's last message is the user's own: Teams' local data knows; the drawn list only by Teams' "Вы: …" preview
// (ru/uk/en UI) on a read chat — the preview alone anyone can fake ("You: …", or a guest named "You"), the user's own leaves it read
export const MINE = /^(Вы|Ви|You): /;
export const lastIsMine = (c: Chat) => c.lastMine ?? (!c.unread && MINE.test(c.preview));
// the user's own question a chat ends on (reminders): its whole text from the data; from the drawn list the preview, which
// Teams cuts (a long question may lose its "?")
export const askedText = (c: Chat): string => {
  if (!lastIsMine(c)) return '';
  const text = c.lastText ?? c.preview.replace(MINE, '');
  return text.includes('?') ? text : '';
};

// Where the drawn list and the data disagree on unread or a mention, for chats in both: "<kind> <type> screen=<v> data=<v>
// last=<the data's last message kind>", never titles (it goes to the log)
const FLAGS = ['unread', 'mention'] as const;
const disputes = (screen: Chat[], data: Chat[]) => {
  const byId = new Map(data.map(c => [c.id, c]));
  return screen.flatMap(s => { const d = byId.get(s.id); return d ? FLAGS.filter(k => s[k] !== d[k]).map(k => ({ k, s, d })) : []; });
};
export const compareChats = (screen: Chat[], data: Chat[]): string[] =>
  disputes(screen, data).map(({ k, s, d }) => `${k} ${s.type} screen=${s[k]} data=${d[k]}${d.lastKind ? ` last=${d.lastKind}` : ''}`);
// the same disagreement (chats and values) has the same key, whatever the order; none: ''
export const disputeKey = (screen: Chat[], data: Chat[]): string =>
  disputes(screen, data).map(({ k, s, d }) => `${s.id}|${k}|${s[k]}|${d[k]}`).sort().join(' ');
// every chat of the data, a disputed one as the screen draws it (no lastId: its announcement goes by the drawn preview)
export const mergeChats = (screen: Chat[], data: Chat[]): Chat[] => {
  const drawn = new Map(screen.map(s => [s.id, s]));
  return data.map(d => { const s = drawn.get(d.id); return s && FLAGS.some(k => s[k] !== d[k]) ? s : d; });
};

// reactions: who by their own messages among `all` (the whole read), '' when none of theirs is there. from: the author's id, for «Не в ШІ» (filters.ts forAi)
// The user's own left out (by the id of their messages): no colleague's answer (asks.ts)
export const toMessages = (msgs: StoreMessage[], all: StoreMessage[] = msgs): Message[] => {
  const names = new Map(all.filter(m => m.from && m.author).map(m => [m.from, m.author]));
  const me = new Set(all.filter(m => m.mine && m.from).map(m => m.from));
  return msgs.map(m => {
    const reactions = (m.reactions ?? []).filter(r => !me.has(r.from));
    return { id: m.id, author: m.author, mine: m.mine, text: m.text,
      ...(m.from ? { from: m.from } : {}), ...(m.replyTo !== undefined ? { replyTo: m.replyTo, quote: m.quote } : {}), ...(m.quotes ? { quotes: m.quotes } : {}), ...(m.images.length ? { images: m.images } : {}),
      ...(reactions.length ? { reactions: reactions.map(r => ({ key: r.key, who: names.get(r.from) ?? '', at: r.at })) } : {}), ...(m.ai ? { ai: true as const } : {}) };
  });
};
// A message for an AI, with what the chats' transcripts have not: its subject, its files' names, and its pictures named
export const shown = (msgs: StoreMessage[]): Message[] => toMessages(msgs).map((m, i) => {
  const { subject, files = [], images } = msgs[i]!;
  return { ...m, text: [subject && `«${subject}»`, m.text, ...files.map(f => `[file: ${f.name}]`), ...images.map(() => t('img.marker'))].filter(Boolean).join(' ') };
});

// the icon names checkActivity knows from the screen (watcher.ts ANNOUNCED), by the item's type/subtype
const KINDS: Record<string, string> = {
  'mention/person': 'iconsMention', 'mentionInChat/person': 'iconsMention', 'mention/tag': 'tagIcon',
  'mention/channel': 'everyoneMentionIcon', 'mention/team': 'everyoneMentionIcon', 'mentionInChat/everyone': 'everyoneMentionIcon',
  'follow/channelNewMessage': 'followChannelIcon',
};
// where: a chat's title, or a channel's team and name as the Activity feed writes them
export const toActivity = (items: StoreActivity[], where: (thread: string) => string): Activity[] =>
  items.map(a => ({ id: a.id, kind: KINDS[`${a.type}/${a.subtype}`] ?? `${a.type}/${a.subtype}`, title: a.author, text: a.text, where: where(a.thread), thread: a.thread, read: a.read,
    ...(a.root && /@thread\.(?:tacv2|skype)$/.test(a.thread) ? { post: a.root } : {}) })); // a channel's: the post it is on

// The last message announced per chat (watcher.ts scan): "<its id>|time|preview" from the local data, "time|preview" from the
// drawn list. A look on either path knows what the other announced (a look the two disagree on reads the list): by the id
// when both have one, else as the list shows it. Past midnight the list shows a message's day instead of its time: the same
// preview with a date is the same message, not a new one.
export const seenKey = (c: Chat) => `${c.lastId ? `${c.lastId}|` : ''}${c.time}|${c.preview}`;
export function sameMessage(seen: string | undefined, c: Chat) {
  if (!seen) return false;
  const [, id, shown] = /^(?:(\d{10,})\|)?(.*)$/s.exec(seen)!; // ids are epoch ms; a time "12:30" or date "03.12" never matches
  if (id && c.lastId) return id === c.lastId;
  return shown === `${c.time}|${c.preview}` || (shown.slice(shown.indexOf('|') + 1) === c.preview && !/^\d{1,2}:\d{2}$/.test(c.time));
}

// The chats to pick from (the summary window): the 25 newest, as the drawn list had, and every other one with a message in
// the last 2 weeks; an old chat comes back with its next message. chats: newest first.
export const recentChats = (chats: Chat[], now: number) => chats.filter((c, i) => i < 25 || !c.lastAt || now - c.lastAt < 14 * 86_400_000);

// Teams' call history (storePage op callHistory) as missed-call cards: incoming calls missed in the last day, after since
// (the first start with these cards, state.missedFrom) and not told yet, one card per person or group call with its times in
// order; none once a call with them was taken after it (they called again and the user answered, or the user called
// back). The chat: a group call's thread; a one-on-one's chat id has the caller's guid ("8:orgid:<guid>"); none found: ''.
export type Missed = { ids: string[]; name: string; chatId: string; times: string[]; kind: string };
export function missedCalls(calls: StoreCall[], chats: { id: string }[], seen: readonly string[], now: number, since = 0): Missed[] {
  const at = (c: StoreCall) => Date.parse(c.at) || 0, day = calls.filter(c => now - at(c) < 86_400_000);
  const cards = new Map<string, Missed>();
  for (const c of day.filter(c => c.state === 'Missed' && c.direction === 'Incoming' && c.id && at(c) > since && !seen.includes(c.id)).sort((a, b) => at(a) - at(b))) {
    if (day.some(x => x.state === 'Accepted' && at(x) > at(c) && (c.thread ? x.thread === c.thread : x.from === c.from || x.to === c.from))) continue;
    const guid = c.from.slice(c.from.lastIndexOf(':') + 1), key = c.thread || c.from;
    const card = cards.get(key) ?? { ids: [], name: c.name, kind: c.kind, times: [],
      chatId: c.thread || (guid && chats.find(x => x.id.endsWith('@unq.gbl.spaces') && x.id.includes(guid))?.id) || '' };
    card.ids.push(c.id);
    card.times.push(new Date(at(c)).toTimeString().slice(0, 5));
    cards.set(key, card);
  }
  return [...cards.values()];
}

// Drafts mode (watcher.ts scan): where a card reads its message. From the local data once it has it; else the chat opens
// on screen, but never under the user's hands, nor during a call (the chats page is not there: the next look, 10 s on)
export const messageFrom = (inData: boolean, focused: boolean, inCall: boolean): 'data' | 'wait' | 'screen' =>
  (inData ? 'data' : focused || inCall ? 'wait' : 'screen');
