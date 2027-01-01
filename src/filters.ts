// Which chats Soroka tells the user about (personal, @mentions, keywords, "Never from", "Only from"), what it keeps
// from the AI ("Not to AI"), the quiet hours and the apps over the whole screen.
import { settings, state, log, type Draft } from './base';
import { t } from './i18n';
import { inRange } from './schedule';
import { fold } from './words';
import { other } from './cite';
import type * as teams from './teams';

const list = (s: string) => s.split(/[,;\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A name from a list as a whole word in the text: "Анна" is not in "Ганна", "pos" is in "POS team".
const hasName = (text: string, names: string) => list(names).some(n => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(n)}($|[^\\p{L}\\p{N}])`, 'iu').test(text));
// "Not to AI": the chats and people whose messages never go to the AI — no drafts, summaries, style or Claude sessions.
// A chat by its title; a person also by the messages they write in other chats, which leave the transcript (forAi).
// Matched by any part, unlike the notification filters: better a chat too many kept from the AI than one too few.
// Names are compared in one form: capitals, «ё», the apostrophes, the kinds of space and characters that draw nothing make no difference.
const plain = (s: string) => fold(s.normalize('NFC')).replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(/\s+/g, ' ').trim();
const kept = () => list(settings.aiSkip).map(plain).filter(Boolean);
// Others rename a chat and themselves: the id of what an entry matched once stays kept from the AI (state.aiKept, saved by the watcher's
// look) while that entry is on the list
const remember = (id: string, name: string, names: string[]) => { state.aiKept = { ...Object.fromEntries(Object.entries(state.aiKept).filter(([, n]) => names.includes(n))), [id]: name }; };
// what stands where the name of a chat is not known: nothing, or its id. No entry can match it, so it counts as listed
const unnamed = (title: string) => !title.trim() || /^\d+:\S+@\S+$/.test(title);
// id: the chat's or the channel's, or a person's own (StoreMessage.from)
export const aiSkipped = (title: string, id = ''): boolean => {
  const names = kept();
  if (!names.length) return false;
  const name = plain(title), hit = names.find(n => name.includes(n));
  if (hit && id && state.aiKept[id] !== hit) remember(id, hit, names);
  return !!hit || unnamed(title) || (!!id && names.includes(state.aiKept[id] ?? ''));
};
// An author as Teams shows them: a group's preview often has the first name only, so one word of a listed name counts.
export const skippedAuthor = (who: string, id = '') => !!who.trim() && (aiSkipped(who, id) || kept().some(name => name.split(' ').includes(plain(who))));
export const keptFromAi = (title: string) => Object.assign(new Error(unnamed(title) ? t('err.aiSkipUnknown') : t('err.aiSkip', { title })), { status: 403, plain: 'a chat on the «Не в ШІ» list' });
export const notToAi = (title: string, id = '') => { if (aiSkipped(title, id)) throw keptFromAi(title); };
// Their quotes in someone else's reply go too, one with no author known as well; a message's further quotes (storePage.ts) stand in its text.
// Reactions stay out: they name people, the listed ones too, and no AI needs them
export const forAi = <M extends Pick<teams.Message, 'mine' | 'author' | 'text' | 'replyTo' | 'quote' | 'quotes' | 'from'> & { reactions?: unknown }>(msgs: M[]): M[] => {
  const some = kept().length > 0, hidden = (who: string) => (who.trim() ? skippedAuthor(who) : some);
  return msgs.filter(m => m.mine || !skippedAuthor(m.author, m.from)).map(({ quotes, reactions, ...m }) => ({ ...m,
    ...(m.replyTo !== undefined && hidden(m.replyTo) ? { replyTo: undefined, quote: undefined } : {}),
    ...(quotes?.length ? { text: [...quotes.filter(q => !hidden(q.who)).map(q => `[quotes ${other(q.who) || 'someone'}: "${q.text}"]`), m.text].filter(Boolean).join(' ') } : {}) }) as unknown as M);
};
export const hhmm = (at = Date.now()) => new Date(at).toTimeString().slice(0, 5);
// Quiet hours may cross midnight (22:00–08:00); "Do not disturb" in Teams counts too when the setting says so, and the hour
// from the tray (state.quietUntil).
let teamsDnd = false; // read from the page on every look at the chat list
export const quiet = () => (settings.quietDnd && teamsDnd) || Date.now() < state.quietUntil || inRange(settings.quietFrom, settings.quietTo, hhmm());
// ponytail: "Do not disturb" (and presenting) by the words of a ru/uk/en Teams; another UI language never reads as busy
export const setDnd = (status: string) => { teamsDnd = /не беспокоить|не турбувати|do not disturb|презент|presenting/i.test(status); };
// A game, a video or a presentation over the whole screen, by Windows' own test for holding its notifications
// (SHQueryUserNotificationState: 2 a full-screen app, 3 a full-screen Direct3D game, 4 presentation mode, 7 a full-screen
// Store app). Not Windows, or the call failing: never busy.
let notificationState: (() => number) | null | undefined;
function fullScreenApp() {
  if (notificationState === undefined) try {
    const query = (require('koffi') as typeof import('koffi')).load('shell32.dll').func('long __stdcall SHQueryUserNotificationState(_Out_ int *state)');
    notificationState = () => { const out = [0]; return query(out) === 0 ? out[0] : 0; };
  } catch { notificationState = null; }
  return [2, 3, 4, 7].includes(notificationState?.() ?? 0);
}
// Cards held while an app fills the screen, by "Over full-screen apps": calls — every card; urgent — all but @mentions and
// keyword hits; all — none. They wait as in the quiet hours. The call card is not a card here: it always comes.
let wasFull = false;
export function screenBusy(urgent = false) {
  if (settings.fullScreen === 'all' || (urgent && settings.fullScreen === 'urgent')) return false;
  const full = fullScreenApp();
  if (full !== wasFull) { wasFull = full; log(`full screen: ${full ? 'on' : 'off'}`); }
  return full;
}

export const keywordHit = (c: teams.Chat) => list(settings.keywords).some(k => `${c.title} ${c.preview}`.toLowerCase().includes(k));
// a message for the user (personal, an @mention, a keyword hit); "Every message in group chats" brings a group's others too
export const called = (c: teams.Chat) => c.type === 'direct' || c.mention || keywordHit(c);
export const groupWide = (c: teams.Chat) => settings.groups && c.type === 'group';
export const wanted = (c: teams.Chat) => c.unread && (called(c) || groupWide(c));
// Teams' own note as a chat's last message (a meeting over, someone added): nobody wrote it. The local data has the chat unread
// then, Teams' list does not. ponytail: a message right before the note, in the same look, gets no card; it is in the list
export const teamsNote = (c: teams.Chat) => /^(ThreadActivity|Event)\//.test(c.lastKind ?? '');
// "Never from" (bots, recordings, noisy chats) wins over everything; "Only from": personal messages and @mentions from the
// listed people only; keyword hits always count. A name counts in the chat's title and as the author of its last message
// ("Author: text" in a group's preview), as a whole word: a name in a message's text, or a part of another name, does not.
export const authorOf = (c: Pick<teams.Chat, 'type' | 'preview'>) => (c.type === 'direct' ? '' : /^([^:\n]{1,80}): /.exec(c.preview)?.[1] ?? '');
// Whether a chat's last message is a listed person's: by the name and id Teams' data has (first: it remembers the id), and by the name in the preview
export const lastHidden = (c: Pick<teams.Chat, 'type' | 'preview' | 'lastMine' | 'lastAuthor' | 'lastFrom'>) =>
  (!c.lastMine && skippedAuthor(c.lastAuthor ?? '', c.lastFrom)) || skippedAuthor(authorOf(c));
export const named = (c: teams.Chat, names: string) => hasName(c.title, names) || hasName(authorOf(c), names);
export const listed = (c: teams.Chat) => !named(c, settings.muteFrom) && (!list(settings.onlyFrom).length || keywordHit(c) || named(c, settings.onlyFrom));

// a card the AI does not get: its chat, or the author of the message it answers, is on the "Not to AI" list
export const skipDraft = (d: Pick<Draft, 'title' | 'last' | 'chatId' | 'msgs'>) => aiSkipped(d.title, d.chatId) || skippedAuthor(authorOf({ type: 'group', preview: d.last }))
  || skippedAuthor(d.msgs?.at(-1)?.who ?? '', d.msgs?.at(-1)?.from);
// A card made on request (✨ a reply, ✍ improve) is answered once the user wrote in its chat since it was made (preview: the
// chat's last message then and now; mine: the last is the user's). A Claude session's draft (from 'ai') is not: the user may
// write there before sending it (2026-12-10, two drafts gone unsent); one Soroka prepared unasked (take) is. Either goes after a day untouched, unless reminded, or promised there (marked).
export const requestDone = (d: Pick<Draft, 'preview' | 'from' | 'at' | 'remindAt' | 'take'>, preview: string | undefined, mine: boolean, now: number) =>
  preview !== d.preview && mine && (d.from !== 'ai' || d.take) ? 'answered' as const : now - d.at > 86_400_000 && !d.remindAt && !d.take?.marked ? 'rejected' as const : undefined;
