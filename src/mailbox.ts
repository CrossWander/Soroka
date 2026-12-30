// What Soroka asks of the user's mail, whatever kind it is: the letters, the calendar and the reminders know a mailbox by these
// questions alone (through accounts.ts ask). A kind of mail is a file that answers them, or one side of them: exchange.ts both,
// imap.ts the letters, icalLink.ts the calendar. Apart from Electron.
import type { MailKind } from './shared/mail';

// A meeting as read: start, end epoch ms; response: EWS' MyResponseType (Accept, Decline, Organizer…); link: the join link, ''
// when it has none, undefined while not known: `links` is asked for it then (Exchange has it in the meeting's body alone)
export type MailMeeting = { id: string; changeKey: string; subject: string; start: number; end: number; place: string; cancelled: boolean;
  response: string; allDay: boolean; link?: string };
// toMe: the user is named in «To» themselves — not in «Cc», nor by a group's address; link: the letter's own page, '' when it has none
export type Letter = { id: string; from: string; subject: string; text: string; at: number; link: string; toMe: boolean; unread: boolean };

// url: Exchange's page; password: '' for a calendar alone; server: another mail's; ical: the calendar's secret link; since: when this
// mailbox was first saved, its id
export type Login = { kind: MailKind; url: string; user: string; password: string; server?: string; ical?: string; since: number };
// null: no answer at all. value: null when the answer had none; why: the server's own state, for the log, never a secret;
// signIn: what became of the login, where the answer tells
export type Answer<T> = { value: T | null; why: string; signIn?: 'taken' | 'refused' } | null;
export type Letters = {
  page: string; // where the whole mailbox opens, '' nowhere
  counts(): Promise<Answer<string>>; // differs once the Inbox changed: '3/1204'
  letters(after: Date): Promise<Answer<Letter[]>>; // the newest first
  markRead(ids: string[]): Promise<Answer<true>>; // these letters, in the mailbox itself; one no longer there is no failure
  check(): Promise<Answer<unknown>>; // a login about to be saved: does the mail take it
  close?(): void; // the mailbox is gone or has another login: no connection of its stays
};
export type Calendar = {
  meetings(from: Date, to: Date): Promise<Answer<MailMeeting[]>>; // repeating ones as each of their times
  big?(): boolean; // its whole file comes with each question, and it is a large one: to be asked seldom
  links?(of: MailMeeting[]): Promise<Answer<Map<string, string>>>; // the join links not known yet, by the meeting's id; '' none
};

// XML's entities, once: a value as the server meant it. Throws at a number that is no character's
export const decode = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, hex: string, dec: string, name: string) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec)
    : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: '\'' } as Record<string, string>)[name.toLowerCase()]);
// A letter's sender, subject or first words as one line: without the unseen characters an advert is stuffed with and those that
// turn the text round (a sender could rewrite the card's own words by them); the joiner inside an emoji stays. No longer than a
// list or a card can show, and cut before the work too: a server may send megabytes for a subject
export const oneLine = (s = '') => [...s.slice(0, 4000).replace(/\s+/g, ' ').replace(/[\p{Cc}\u034F]|(?!\u200D)\p{Cf}/gu, '').trim()].slice(0, 255).join('');

// An address as it is compared with another. Gmail's own rule: the dots in a name are nothing, nor is what comes after a +
export function plainAddress(address = '', gmail = false) {
  const [name = '', host = ''] = address.trim().toLowerCase().split('@');
  return gmail ? `${name.split('+')[0]!.replace(/\./g, '')}@${host === 'googlemail.com' ? 'gmail.com' : host}` : `${name}@${host}`;
}

// The join link in a body or a place: Teams' first (its long form or the short one), else Zoom's or Google Meet's; its &amp; as
// the link's &. The host whole: a look-alike would open from the card's Join
const LINKS = [/https:\/\/teams\.microsoft\.com\/(?:l\/meetup-join|meet)\/[^\s"'<>]+/, /https:\/\/(?:[\w-]+\.)*zoom\.us\/j\/[^\s"'<>]+/, /https:\/\/meet\.google\.com\/[\w-]+/];
export const linkIn = (html: string) => { for (const re of LINKS) { const m = re.exec(html); if (m) return m[0].replace(/&amp;/g, '&'); } return ''; };

// A Teams join link as the msteams: link Soroka opens (linkHandler.takeLink, teamsLinks.teamsLink); null for another one
const TEAMS_JOIN = /^https:\/\/teams\.microsoft\.com(\/(?:l\/meetup-join|meet)\/.+)$/;
export const teamsArg = (link: string) => { const m = TEAMS_JOIN.exec(link); return m ? `msteams://teams.microsoft.com${m[1]}` : null; };
// The meeting chat's id a Teams join link carries ('' none): the meeting card of Teams' own chats has it too (calls.ts)
export function meetingChat(link: string) {
  const seg = TEAMS_JOIN.exec(link)?.[1].split('/')[3] ?? '';
  try { return /^19:meeting_[^@]+@thread\.v2$/.test(decodeURIComponent(seg)) ? decodeURIComponent(seg) : ''; } catch { return ''; }
}
