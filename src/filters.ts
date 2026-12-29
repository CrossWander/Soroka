// Which chats Soroka tells the user about (personal, @mentions, keywords, "Never from", "Only from"), what it keeps
// from the AI ("Not to AI"), the quiet hours and the apps over the whole screen.
import { settings, state, log, type Draft } from './base';
import { t } from './i18n';
import { inRange } from './schedule';
import type * as teams from './teams';

const list = (s: string) => s.split(/[,;\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A name from a list as a whole word in the text: "Анна" is not in "Ганна", "pos" is in "POS team".
const hasName = (text: string, names: string) => list(names).some(n => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(n)}($|[^\\p{L}\\p{N}])`, 'iu').test(text));
// "Not to AI": the chats and people whose messages never go to the AI — no drafts, summaries, style or Claude sessions.
// A chat by its title; a person also by the messages they write in other chats, which leave the transcript (forAi).
// Matched by any part, unlike the notification filters: better a chat too many kept from the AI than one too few.
export const aiSkipped = (title: string) => list(settings.aiSkip).some(name => title.toLowerCase().includes(name));
// An author as Teams shows them: a group's preview often has the first name only, so one word of a listed name counts.
export const skippedAuthor = (who: string) => !!who.trim() && (aiSkipped(who) || list(settings.aiSkip).some(name => name.split(/\s+/).includes(who.trim().toLowerCase())));
export const keptFromAi = (title: string) => Object.assign(new Error(t('err.aiSkip', { title })), { status: 403, plain: 'a chat on the «Не в ШІ» list' });
export const notToAi = (title: string) => { if (aiSkipped(title)) throw keptFromAi(title); };
// their quote in someone else's reply goes too
export const forAi = <M extends Pick<teams.Message, 'mine' | 'author' | 'replyTo' | 'quote'>>(msgs: M[]) => msgs.filter(m => m.mine || !skippedAuthor(m.author))
  .map(m => (m.replyTo && skippedAuthor(m.replyTo) ? { ...m, replyTo: undefined, quote: undefined } : m));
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
export const named = (c: teams.Chat, names: string) => hasName(c.title, names) || hasName(authorOf(c), names);
export const listed = (c: teams.Chat) => !named(c, settings.muteFrom) && (!list(settings.onlyFrom).length || keywordHit(c) || named(c, settings.onlyFrom));

// a card the AI does not get: its chat, or the author of the message it answers, is on the "Not to AI" list
export const skipDraft = (d: Pick<Draft, 'title' | 'last'>) => aiSkipped(d.title) || skippedAuthor(authorOf({ type: 'group', preview: d.last }));
// A card made on request (✨ a reply, ✍ improve) is answered once the user wrote in its chat since it was made (preview: the
// chat's last message then and now; mine: the last is the user's). A Claude session's draft (from 'ai') is not: the user may
// write there before sending it (2026-12-10, two drafts gone unsent). Either goes after a day untouched, unless reminded.
export const requestDone = (d: Pick<Draft, 'preview' | 'from' | 'at' | 'remindAt'>, preview: string | undefined, mine: boolean, now: number) =>
  preview !== d.preview && mine && d.from !== 'ai' ? 'answered' as const : now - d.at > 86_400_000 && !d.remindAt ? 'rejected' as const : undefined;
