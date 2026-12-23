// The work mail's calendar (on-premises Exchange, over EWS): the user's login kept encrypted, every request signed with it.
// The server takes NTLM only (2026-12-23: 401 with Negotiate and NTLM, no Basic), and this Windows account is not in the
// mail's domain: Chromium signs in with the login given on the request's 'login' event.
import { net, powerMonitor, safeStorage, session, shell } from 'electron';
import fs from 'node:fs';
import { file, log, handle, errorText, readJson, writeJson } from './base';
import { t } from './i18n';
import { settingsView, settingsPage, showSettings, toPanel } from './panel';
import { toast, ding } from './toast';
import { quiet, screenBusy } from './filters';
import { ewsUrl, calendarRequest, bodiesRequest, parseMeetings, parseBodies, linkIn, meetingChat, type MailMeeting } from './ews';
import { mailMeetingCard, inMeeting, callStart, ring } from './calls';
import { due, dueKey, placeOf, span } from './meetingsDue';
import { SOON } from './shared/calendar';
import { keep, dropNotices } from './notices';

// The login: encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), in a file of its own; never
// in the settings, never in plain text, never in the log, never shown back. Sent only to the mail's own host.
type Login = { url: string; user: string; password: string; since?: number }; // since: when this mailbox was first saved
const LOGIN = file('mail-login.bin');
function saved(): Login | undefined {
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(LOGIN))); } catch { return undefined; }
}
// the saved password refused twice, 10 minutes apart (the first may be the server's own trouble): no request till a login is
// saved again, as repeated refusals could lock the account. ponytail: in memory, so a restart sends it once more
let bad = false;
const AGAIN = 10 * 60_000;
let refusedAt = 0; // the first refusal, till the login is taken
const paused = () => Date.now() - refusedAt < AGAIN;
export const mailBad = () => bad;
export const mailRefused = () => bad || paused(); // no request goes for that reason now
export const mailOn = () => fs.existsSync(LOGIN); // a login is saved, good or refused: ✉ is there

// A SOAP request to EWS with this login: the answer, or null with none in 15 s (no VPN; counted from the start, or one that
// Chromium never took up would stop every read and reminder after it) or a failed request. The login is
// given once per request (a second ask means it was refused: never sent again), only to the mail's host, never a proxy;
// a redirect fails the request. The login Chromium kept from the request before is forgotten first: it sent that one by
// itself, so a refused password went twice, and a new wrong one passed by the old one's word (tried 2026-12-23).
async function post(login: Login, body: string): Promise<{ status: number; text: string } | null> {
  let url: string, host: string;
  try { url = ewsUrl(login.url); host = new URL(url).hostname; } catch { return null; }
  const start = Date.now(), WAIT = 15_000;
  let late: NodeJS.Timeout | undefined;
  const forgotten = await Promise.race([session.fromPartition('mail').clearAuthCache().then(() => true), new Promise<false>(r => { late = setTimeout(r, WAIT, false); })]);
  clearTimeout(late);
  if (!forgotten) return null;
  return new Promise(resolve => {
    const req = net.request({ method: 'POST', url, redirect: 'error', partition: 'mail' });
    const none = () => { clearTimeout(timer); resolve(null); };
    const timer = setTimeout(() => { req.abort(); none(); }, WAIT - (Date.now() - start));
    let asked = false;
    req.on('login', (info, answer) => {
      if (asked || info.isProxy || info.host !== host) return answer();
      asked = true;
      answer(login.user, login.password);
    });
    req.on('response', res => {
      const chunks: Buffer[] = [];
      res.on('data', c => chunks.push(c));
      res.on('error', none); // the connection lost mid-answer: not heard here, it would be Electron's error dialog
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', none);
    req.setHeader('Content-Type', 'text/xml; charset=utf-8');
    req.write(body);
    req.end();
  });
}
// A request with the saved login, for the calendar and the letters (letters.ts): one at a time, so a refused password goes
// once. null: no login, no answer, refused (said here), or the login changed meanwhile.
let turn: Promise<unknown> = Promise.resolve();
export function ask(body: string) {
  const at = logins; // as asked: one that waited its turn is not sent with another login
  const r = turn.then(async () => {
    const login = saved();
    if (!login || bad || paused() || at !== logins) return null;
    const r = await post(login, body);
    if (at !== logins) return null;
    if (r?.status === 200) refusedAt = 0;
    if (r?.status !== 401) return r;
    if (!refusedAt) { refusedAt = Date.now(); say('mail: sign-in refused, once more in 10 minutes'); return null; }
    bad = true;
    say('mail: sign-in refused');
    tellBad();
    return null;
  });
  turn = r.catch(() => {});
  return r;
}
// The mail's address as saved, and since when this mailbox is: letters older than that are another one's
export function mailSite() {
  const s = saved();
  try { return s ? { url: s.url, savedAt: s.since ?? Math.ceil(fs.statSync(LOGIN).mtimeMs) } : null; } catch { return null; }
}

handle('mail:login', () => {
  const s = saved();
  if (!s) return null;
  try { return { url: s.url, user: s.user, host: new URL(s.url).hostname, bad }; } catch { return null; }
});
// The whole mailbox in the browser: a letter's own page there has no way to it (Exchange 2016, 2026-12-23)
handle('mail:open', () => { const site = mailSite(); if (site) void shell.openExternal(site.url); });
// Saves a login the mail takes ('' removes it): one read of today's meetings with it first. Only from the settings page.
handle('mail:loginSet', async (e, value) => {
  if (e.sender !== settingsView?.webContents || settingsPage !== 'settings') return; // the guide shares the layer, not this
  if (value === '') fs.rmSync(LOGIN, { force: true });
  else {
    const login = { url: String(value.url).trim(), user: String(value.user).trim(), password: String(value.password) };
    try { ewsUrl(login.url); } catch { throw new Error(t('set.mailUrlBad')); }
    if (!login.user || !login.password) throw new Error(t('set.mailRefused'));
    if (!safeStorage.isEncryptionAvailable()) throw new Error(t('set.mailNoCrypt')); // never kept in plain text instead
    await session.fromPartition('mail').closeAllConnections(); // one signed in with the login before would answer for this one
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const r = await post(login, calendarRequest(day, new Date(day.getTime() + 86_400_000)));
    if (r?.status === 401) { log('mail: sign-in refused'); throw new Error(t('set.mailRefused')); }
    if (!r || r.status !== 200 || !parseMeetings(r.text)) { log(`mail: not reachable${r ? ` (${r.status})` : ''}`); throw new Error(t('set.mailAway')); }
    const was = saved(), since = was?.url === login.url && was.user === login.user ? mailSite()?.savedAt : undefined; // a new password alone: the letters since the refusal are still told of
    fs.writeFileSync(LOGIN, safeStorage.encryptString(JSON.stringify({ ...login, since: since ?? Date.now() })), { mode: 0o600 });
    if (since === undefined) forget(); // another mailbox
  }
  if (value === '') forget(); // no login: nothing to remind of
  bad = false; refusedAt = 0; told = ''; readAt = 0; logins++; // the next tick reads with it
  back();
  log(value === '' ? 'mail: login removed' : 'mail: login saved');
});

// ---------- the calendar: the meetings of today and the week after ----------
// Read every 10 minutes and kept in a file: they remind with the VPN off too, on Monday from Friday's read. A read that
// failed changes nothing and is tried again in a minute: nothing tells that the VPN came up.
const KEPT = 'mail-meetings.json';
let { meetings, until, at: keptAt } = readJson(KEPT, { meetings: [] as MailMeeting[], until: 0, at: 0 }); // until: the end of what was read; at: when it was
for (const m of meetings) if (!m.link) delete m.link; // looked for again once a run: a newer Soroka may know more links
let awayAt = 0; // since when reads fail
let readAt = 0, reading: Promise<void> | null = null, said = ''; // the last read that worked; the one going on; its line in the log, said when it changes
let logins = 0; // counts the logins saved and removed: an answer to the one before is dropped
export const mailMeetings = () => meetings;
// The same with its days, for the calendar (calendar.ts): from the day it was read on, up to `until`
export const mailWeek = () => { const d = new Date(until); return { meetings, at: keptAt, from: d.setDate(d.getDate() - 8), until }; };
function forget() { meetings = []; until = keptAt = 0; fs.rmSync(file(KEPT), { force: true }); dropNotices(); }
// Since when the mail is worth asking again: it answers after it did not, or has another login; the calendar on screen asks at once
let backAt = 0;
export const mailBack = () => backAt;
function back() { backAt = Date.now(); toPanel('calendar'); }
const say = (line: string) => { if (line !== said) log(said = line); };

export async function readMail() {
  if (!bad) await (reading ??= read().finally(() => { reading = null; }));
}
async function read() {
  const at = logins, from = new Date(), to = new Date();
  from.setHours(0, 0, 0, 0);
  to.setHours(8 * 24, 0, 0, 0); // by the clock
  if (!saved()) {
    if (!fs.existsSync(LOGIN)) return;
    bad = true; // Windows no longer gives it back: as good as refused
    say('mail: login not readable');
    return tellBad();
  }
  const r = await ask(calendarRequest(from, to));
  if (at !== logins || bad || paused()) return;
  const list = r?.status === 200 ? parseMeetings(r.text) : null;
  if (!list) {
    awayAt ||= Date.now();
    if (Date.now() > until && Date.now() - awayAt >= 10 * 60_000) tell('mail.notRead'); // nothing kept for today: said, not silence
    return say(r ? `mail: calendar not read (${r.status})` : 'mail: not reachable');
  }
  const wasAway = awayAt > 0;
  awayAt = 0;
  // a meeting's body is read once, for its link; again when the meeting changed (its change key)
  const known = new Map(meetings.map(m => [`${m.id}|${m.changeKey}`, m.link]));
  for (const m of list) { const link = known.get(`${m.id}|${m.changeKey}`); if (link !== undefined) m.link = link; }
  const unread = list.filter(m => m.link === undefined);
  const b = unread.length ? await ask(bodiesRequest(unread)) : null;
  if (at !== logins) return;
  const links = b?.status === 200 ? parseBodies(b.text) : new Map<string, string>(); // not read: asked again next time
  for (const m of unread) { const link = links.get(m.id); if (link !== undefined) m.link = link || linkIn(m.place); }
  meetings = list; until = to.getTime(); keptAt = readAt = Date.now();
  writeJson(KEPT, { meetings, until, at: keptAt });
  if (wasAway) back();
  say(`mail: ${list.length} meetings, ${list.filter(m => m.link).length} with a link`);
}

// The password refused, or no meetings read for today: said once a day, while the user is there to see it — nothing new
// reminds of a meeting then
let told = '';
function tell(key: 'mail.refused' | 'mail.notRead', actions?: { label: string; run: () => void }[]) {
  const day = `${key} ${new Date().toDateString()}`;
  if (told === day || quiet() || screenBusy() || powerMonitor.getSystemIdleState(60) !== 'active') return;
  told = day;
  toast({ title: t(key), message: '', tone: 'error', long: true, actions });
}
const tellBad = () => tell('mail.refused', [{ label: t('mail.toSettings'), run: () => showSettings('settings', 'mail') }]);

// ---------- the reminders ----------
// 15 minutes before a meeting: a short card, the subject and the time (the user, 2026-12-23: «без ссылки и прочего»). Not
// held by quiet hours, «Do not disturb» or a full screen: a meeting missed is worse.
// At its start the call card's window (calls.ts mailMeetingCard), with Join; neither while the user is in it. By the call's
// name only, so one alike may be another meeting: its start is taken for met only in a call begun near it.
// ponytail: what was shown is in memory; a restart in a meeting's last 15 minutes shows its card again
const shown = new Set<string>();
const lineOf = (m: MailMeeting) => [span(m), placeOf(m)].filter(Boolean).join(' · ');
// Its line in the list, the same for both cards
function list(m: MailMeeting) {
  const title = m.subject || t('mail.meeting');
  keep({ key: `meeting:${m.start}:${title}`, title, text: lineOf(m), open: m.link ? { meeting: m.link } : null });
}
async function remind() {
  const ahead = due(meetings, Date.now(), shown);
  if (!ahead.soon.length && !ahead.start.length) return;
  // one cancelled since the last read must not remind: read again first; with no VPN what was kept does, up to 45 s later
  if (Date.now() - readAt > 60_000) await readMail();
  const now = Date.now(), { soon, start } = due(meetings, now, shown);
  for (const m of start) {
    if (inMeeting(m.subject)) { if (callStart() >= m.start - SOON) shown.add(dueKey('start', m)); continue; }
    const link = m.link ?? '', title = m.subject || t('mail.meeting');
    const line = lineOf(m);
    if (mailMeetingCard({ title, line, link, chat: meetingChat(link), start: m.start })) { shown.add(dueKey('start', m)); list(m); }
    else if (ring?.now && !shown.has(dueKey('beside', m))) { // two at once: this one's card waits for the other's, which may stay up all its time
      shown.add(dueKey('beside', m));
      toast({ title, message: `${t('mail.now')} · ${line}`, long: true });
      list(m);
    }
  }
  for (const m of soon) {
    if (inMeeting(m.subject)) continue;
    shown.add(dueKey('soon', m));
    log('mail: a meeting soon, its card');
    list(m);
    toast({ title: m.subject || t('mail.meeting'), message: `${span(m)} · ${t('mail.soon', { n: Math.ceil((m.start - now) / 60_000) })}`, long: true });
    ding(true);
  }
}

export function startMail() {
  const tick = () => {
    if (bad) tellBad();
    else if (Date.now() - readAt >= 10 * 60_000) void readMail().catch(e => log('mail:', errorText(e)));
  };
  const look = () => void remind().catch(e => log('mail:', errorText(e)));
  tick();
  setInterval(tick, 60_000);
  look();
  setInterval(look, 30_000);
}
