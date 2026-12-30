// The mail's meetings: the week ahead of every mailbox that has a calendar (accounts.ts), read by itself and kept in a file, and
// the reminders. A month to look at: calendar.ts.
import fs from 'node:fs';
import { file, log, errorText, readJson } from './base';
import { t } from './i18n';
import { toPanel } from './panel';
import { toast, ding } from './toast';
import { accounts, alive, byLink, calendarWord, lost, onChange, tell, type Account } from './accounts';
import { linkIn, meetingChat, type MailMeeting } from './mailbox';
import { mailMeetingCard, inMeeting, callStart, ring } from './calls';
import { changes, due, goesOn, isShown, placeOf, same, span, sure, type Shown } from './meetingsDue';
import { SOON } from './shared/calendar';
import { keep, dropNotices } from './notices';
import { readSealed, writeSealed } from './sealed';

// ---------- the calendar: the meetings of today and the week after ----------
// Read every 2 minutes, as one may be made just before it starts (the user, 2026-12-24), and kept in a file, encrypted as the login: they remind with the VPN off too, on Monday from Friday's read. A read that
// failed changes nothing and is tried again in a minute: nothing tells that the VPN came up.
const KEPT = file('mail-meetings.bin'), OPEN = 'mail-meetings.json'; // OPEN: the version before kept them for anyone to read; taken over once
type Week = { meetings: MailMeeting[]; until: number; at: number }; // until: the end of what was read; at: when it was
let weeks: Map<number, Week> | undefined; // by the mailbox's id; read at the first use, as the logins say whose the version before's one is
function kept() {
  if (weeks) return weeks;
  const open = fs.existsSync(file(OPEN)), k = readJson(OPEN, { weeks: {} as Record<string, Week>, meetings: [] as MailMeeting[], until: 0, at: 0 });
  try { k.weeks = readSealed(KEPT); } catch { /* none, or not given back: read anew */ }
  weeks = new Map(Object.entries(k.weeks).map(([id, w]) => [+id, w]));
  if (k.meetings.length) weeks.set(accounts()[0]?.id ?? 0, { meetings: k.meetings, until: k.until, at: k.at }); // one before that had one mailbox
  if (open && !lost()) try { save(); } catch (e) { log('mail: the meetings not kept:', errorText(e)); }
  for (const m of mailMeetings()) if (!m.link) delete m.link; // looked for again once a run: a newer Soroka may know more links
  return weeks;
}
function save() { // of the calendars there are: one may be taken away from a mailbox that stays
  const all = kept();
  for (const id of all.keys()) if (!accounts().some(a => a.id === id && a.calendar)) all.delete(id);
  if (all.size) writeSealed(KEPT, Object.fromEntries(all)); else fs.rmSync(KEPT, { force: true });
  fs.rmSync(file(OPEN), { force: true });
}
onChange(() => { save(); dropNotices(); });
export const mailMeetings = () => [...kept().values()].flatMap(w => w.meetings);
// One mailbox's with its days, for the calendar (calendar.ts): from the day it was read on, up to `until`
export const mailWeek = (id: number) => {
  const { meetings, until, at } = kept().get(id) ?? { meetings: [], until: 0, at: 0 }, d = new Date(until);
  return { meetings, at, from: d.setDate(d.getDate() - 8), until };
};

const OFTEN = 115_000, SELDOM = 10 * 60_000; // SELDOM: a big calendar by a link
// awayAt: since when reads fail; readAt: the last read that worked; every: how long it is good for; reading: the one going on; said: its line in the log, said
// when it changes. By the account itself: a login saved again begins anew, the next tick reads with it
type State = { awayAt: number; readAt: number; every: number; reading: Promise<void> | null; said: string; late: string[] }; // late: the meetings whose link's question failed last (read)
const states = new WeakMap<Account, State>();
function stateOf(a: Account) {
  let s = states.get(a);
  if (!s) states.set(a, s = { awayAt: 0, readAt: 0, every: OFTEN, reading: null, said: '', late: [] });
  return s;
}

export async function readMail(a: Account) {
  const s = stateOf(a);
  if (a.calendar) await (s.reading ??= read(a, a.calendar, s).finally(() => { s.reading = null; }));
}
async function read(a: Account, calendar: NonNullable<Account['calendar']>, s: State) {
  const from = new Date(), to = new Date(), say = (line: string) => { if (line !== s.said) a.say(s.said = line); };
  from.setHours(0, 0, 0, 0);
  to.setHours(8 * 24, 0, 0, 0); // by the clock
  const r = await calendar.ask(async box => { const got = await box.meetings(from, to); s.every = box.big?.() ? SELDOM : OFTEN; return got; }), list = r?.value;
  if (!alive(a)) return;
  if (calendar.refused()) { s.said = ''; return; } // said by itself
  const week = kept().get(a.id);
  if (!list) {
    s.awayAt ||= Date.now();
    if (Date.now() > (week?.until ?? 0) && Date.now() - s.awayAt >= 10 * 60_000) tell(calendarWord(a), a); // nothing kept for today: said, not silence
    return say(r ? `calendar not read (${r.why})` : 'not reachable');
  }
  const wasAway = s.awayAt > 0, news = week ? changes(week.meetings, list, +from, week.until) : '';
  if (news) a.say(`meetings changed: ${news}`);
  s.awayAt = 0;
  // where a link takes a question of its own (Exchange has it in the body) it is asked for once; again when the meeting changed (its change key)
  const known = new Map(week?.meetings.map(m => [`${m.id}|${m.changeKey}`, m.link]));
  for (const m of list) m.link ??= known.get(`${m.id}|${m.changeKey}`) ?? (linkIn(m.place) || undefined);
  const unread = list.filter(m => m.link === undefined && goesOn(m));
  // Ten at a time, and one by one, last, those whose question failed before: a body too long to come in time costs the others nothing.
  // One failed ends the asking till the next read: with the VPN gone each would be waited for
  const links = new Map<string, string>(), late = s.late.flatMap(id => unread.find(m => m.id === id) ?? []), first = unread.filter(m => !late.includes(m));
  const parts = [...Array.from({ length: Math.ceil(first.length / 10) }, (_, i) => first.slice(i * 10, i * 10 + 10)), ...late.map(m => [m])];
  s.late = late.map(m => m.id);
  for (const part of parts) {
    const b = await calendar.ask(async box => await box.links?.(part) ?? null);
    if (!alive(a)) return;
    s.late = s.late.filter(id => !part.some(m => m.id === id));
    if (!b?.value) { s.late.push(...part.map(m => m.id)); break; } // not read: asked again next time
    for (const [id, link] of b.value) links.set(id, link);
  }
  for (const m of unread) {
    const link = links.get(m.id), was = week?.meetings.find(x => x.id === m.id);
    if (link !== undefined) m.link = link;
    else if (was?.link) Object.assign(m, { link: was.link, changeKey: was.changeKey }); // edited: the link it had, its body asked again by the old key
  }
  s.readAt = Date.now();
  kept().set(a.id, { meetings: list, until: to.getTime(), at: s.readAt });
  save();
  if (wasAway) { calendar.backAt = Date.now(); toPanel('calendar'); } // the calendar on screen asks at once
  say(`${list.length} meetings, ${list.filter(m => m.link).length} with a link`);
}

// ---------- the reminders ----------
// 15 minutes before a meeting: a short card, the subject and the time (the user, 2026-12-23: «без ссылки и прочего»). Not
// held by quiet hours, «Do not disturb» or a full screen: a meeting missed is worse.
// At its start the call card's window (calls.ts mailMeetingCard), with Join; neither while the user is in it. By the call's
// name only, so one alike may be another meeting: its start is taken for met only in a call begun near it.
// ponytail: what was shown is in memory; a restart in a meeting's last 15 minutes shows its card again
const shown: Shown[] = [];
// of two calendars that have it, one may not know the link; from a sure one alone, or a stranger's invitation titled the same would lend its own
const linkOf = (m: MailMeeting) => m.link || mailMeetings().find(x => x.link && goesOn(x) && sure(x) && same(x, m))?.link || '';
const lineOf = (m: MailMeeting) => [span(m), placeOf(m)].filter(Boolean).join(' · ');
// Its line in the list, one for both its cards, and for the same meeting in two calendars; of: whose it is
function list(of: number, m: MailMeeting) {
  const title = m.subject || t('mail.meeting'), link = linkOf(m);
  keep({ of, key: `meeting:${m.start}:${(shown.find(s => same(s.m, m))?.m ?? m).id}`, title, text: lineOf(m), open: link ? { meeting: link } : null });
}
// Each mailbox's by itself: one that does not answer holds nobody else's card
async function remind(id: number) {
  const a = accounts().find(x => x.id === id), meetings = () => kept().get(id)?.meetings ?? [];
  const ahead = due(meetings(), Date.now(), shown);
  if (!ahead.soon.length && !ahead.start.length) return;
  // one cancelled since the last read must not remind: read again first; with no VPN what was kept does, up to 45 s later
  if (a && Date.now() - stateOf(a).readAt > 25_000) await readMail(a);
  const now = Date.now(), { soon, start } = due(meetings(), now, shown);
  for (const m of start) {
    if (isShown(shown, 'start', m)) continue; // twice in one calendar
    if (inMeeting(m.subject)) { if (callStart() >= m.start - SOON) shown.push({ what: 'start', m }); continue; }
    const link = linkOf(m), title = m.subject || t('mail.meeting');
    const line = lineOf(m);
    if (mailMeetingCard({ title, line, link, chat: meetingChat(link), start: m.start })) { shown.push({ what: 'start', m }); list(id, m); }
    else if (ring?.now && !isShown(shown, 'beside', m)) { // two at once: this one's card waits for the other's, which may stay up all its time
      shown.push({ what: 'beside', m });
      toast({ title, message: `${t('mail.now')} · ${line}`, long: true, first: true });
      list(id, m);
    }
  }
  for (const m of soon) {
    if (inMeeting(m.subject) || isShown(shown, 'soon', m)) continue;
    shown.push({ what: 'soon', m });
    log('mail: a meeting soon, its card');
    list(id, m);
    toast({ title: m.subject || t('mail.meeting'), message: `${span(m)} · ${t('mail.soon', { n: Math.ceil((m.start - now) / 60_000) })}`, long: true, first: true });
    ding(true);
  }
}

export function startMail() {
  const failed = (e: unknown) => log('mail:', errorText(e));
  let gone = false;
  const tick = () => {
    const was = gone;
    if ((gone = lost())) { // Windows does not give the logins back: as good as refused; a minute later too, as the file may be held for a moment
      if (was) tell('mail.refused'); else log('mail: login not readable');
    }
    for (const a of accounts()) {
      if (a.letters?.bad()) tell('mail.refused', a);
      if (byLink(a) && a.calendar!.bad()) tell('mail.linkGone', a);
      if (Date.now() - stateOf(a).readAt >= stateOf(a).every) void readMail(a).catch(failed);
    }
  };
  const look = () => { for (const id of kept().keys()) void remind(id).catch(failed); };
  tick();
  setInterval(tick, 60_000);
  look();
  setInterval(look, 30_000);
}
