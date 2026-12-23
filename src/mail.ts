// The work mail's calendar (on-premises Exchange, over EWS): the user's login kept encrypted, every request signed with it.
// The server takes NTLM only (2026-12-23: 401 with Negotiate and NTLM, no Basic), and this Windows account is not in the
// mail's domain: Chromium signs in with the login given on the request's 'login' event.
import { net, powerMonitor, safeStorage } from 'electron';
import fs from 'node:fs';
import { file, log, handle, errorText, readJson, writeJson } from './base';
import { t } from './i18n';
import { settingsView, settingsPage, showSettings } from './panel';
import { toast, ding } from './toast';
import { quiet, screenBusy } from './filters';
import { ewsUrl, calendarRequest, bodiesRequest, parseMeetings, parseBodies, meetingChat, type MailMeeting } from './ews';
import { mailMeetingCard, inMeeting } from './calls';
import { due, dueKey, span } from './meetingsDue';

// The login: encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), in a file of its own; never
// in the settings, never in plain text, never in the log, never shown back. Sent only to the mail's own host.
type Login = { url: string; user: string; password: string };
const LOGIN = file('mail-login.bin');
function saved(): Login | undefined {
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(LOGIN))); } catch { return undefined; }
}
// the saved password refused: no request till a login is saved again (repeated refusals could lock the account).
// ponytail: in memory, so a restart sends it once more
let bad = false;
export const mailBad = () => bad;

// A SOAP request to EWS with this login: the answer, or null with none in 15 s (no VPN) or a failed request. The login is
// given once per request (a second ask means it was refused: never sent again), only to the mail's host, never a proxy;
// a redirect fails the request.
function post(login: Login, body: string): Promise<{ status: number; text: string } | null> {
  return new Promise(resolve => {
    let url: string, host: string;
    try { url = ewsUrl(login.url); host = new URL(url).hostname; } catch { return resolve(null); }
    const req = net.request({ method: 'POST', url, redirect: 'error', partition: 'mail' });
    const timer = setTimeout(() => { req.abort(); resolve(null); }, 15_000);
    let asked = false;
    req.on('login', (info, answer) => {
      if (asked || info.isProxy || info.host !== host) return answer();
      asked = true;
      answer(login.user, login.password);
    });
    req.on('response', res => {
      const chunks: Buffer[] = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', () => { clearTimeout(timer); resolve(null); });
    req.setHeader('Content-Type', 'text/xml; charset=utf-8');
    req.write(body);
    req.end();
  });
}
export const ews = (body: string) => { const login = saved(); return login ? post(login, body) : Promise.resolve(null); };

handle('mail:login', () => {
  const s = saved();
  if (!s) return null;
  try { return { user: s.user, host: new URL(s.url).hostname, bad }; } catch { return null; }
});
// Saves a login the mail takes ('' removes it): one read of today's meetings with it first. Only from the settings page.
handle('mail:loginSet', async (e, value) => {
  if (e.sender !== settingsView?.webContents || settingsPage !== 'settings') return; // the guide shares the layer, not this
  if (value === '') fs.rmSync(LOGIN, { force: true });
  else {
    const login = { url: String(value.url).trim(), user: String(value.user).trim(), password: String(value.password) };
    try { ewsUrl(login.url); } catch { throw new Error(t('set.mailUrlBad')); }
    if (!login.user || !login.password) throw new Error(t('set.mailRefused'));
    if (!safeStorage.isEncryptionAvailable()) throw new Error(t('set.mailNoCrypt')); // never kept in plain text instead
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const r = await post(login, calendarRequest(day, new Date(day.getTime() + 86_400_000)));
    if (r?.status === 401) { log('mail: sign-in refused'); throw new Error(t('set.mailRefused')); }
    if (!r || r.status !== 200 || !parseMeetings(r.text)) { log(`mail: not reachable${r ? ` (${r.status})` : ''}`); throw new Error(t('set.mailAway')); }
    fs.writeFileSync(LOGIN, safeStorage.encryptString(JSON.stringify(login)), { mode: 0o600 });
  }
  if (value === '') { meetings = []; fs.rmSync(file(KEPT), { force: true }); } // no login: nothing to remind of
  bad = false; told = ''; readAt = 0; logins++; // the next tick reads with it
  log(value === '' ? 'mail: login removed' : 'mail: login saved');
});

// ---------- the calendar: today's and tomorrow's meetings ----------
// Read every 10 minutes and kept in a file: they remind with the VPN off too. A read that failed changes nothing and is
// tried again in a minute: nothing tells that the VPN came up.
const KEPT = 'mail-meetings.json';
let meetings = readJson(KEPT, { meetings: [] as MailMeeting[] }).meetings;
let readAt = 0, reading: Promise<void> | null = null, said = ''; // the last read that worked; the one going on; its line in the log, said when it changes
let logins = 0; // counts the logins saved and removed: an answer to the one before is dropped
export const mailMeetings = () => meetings;
const say = (line: string) => { if (line !== said) log(said = line); };

export async function readMail() {
  if (!bad) await (reading ??= read().finally(() => { reading = null; }));
}
async function read() {
  const at = logins, from = new Date(), to = new Date();
  from.setHours(0, 0, 0, 0);
  to.setHours(48, 0, 0, 0); // the end of tomorrow, by the clock
  if (!saved()) return;
  const r = await ews(calendarRequest(from, to));
  if (at !== logins) return;
  if (r?.status === 401) { bad = true; say('mail: sign-in refused'); return tellBad(); }
  const list = r?.status === 200 ? parseMeetings(r.text) : null;
  if (!list) return say(r ? `mail: calendar not read (${r.status})` : 'mail: not reachable');
  // a meeting's body is read once, for its link; again when the meeting changed (its change key)
  const known = new Map(meetings.map(m => [`${m.id}|${m.changeKey}`, m.link]));
  for (const m of list) { const link = known.get(`${m.id}|${m.changeKey}`); if (link !== undefined) m.link = link; }
  const unread = list.filter(m => m.link === undefined);
  const b = unread.length ? await ews(bodiesRequest(unread)) : null;
  if (at !== logins) return;
  const links = b?.status === 200 ? parseBodies(b.text) : new Map<string, string>(); // not read: asked again next time
  for (const m of unread) { const link = links.get(m.id); if (link !== undefined) m.link = link; }
  meetings = list;
  writeJson(KEPT, { meetings });
  readAt = Date.now();
  say(`mail: ${list.length} meetings, ${list.filter(m => m.link).length} with a link`);
}

// The password refused: said once a day, while the user is there to see it — with it nothing new reminds of a meeting
let told = '';
function tellBad() {
  const day = new Date().toDateString();
  if (told === day || quiet() || screenBusy() || powerMonitor.getSystemIdleState(60) !== 'active') return;
  told = day;
  toast({ title: t('mail.refused'), message: '', tone: 'error', long: true, actions: [{ label: t('mail.toSettings'), run: () => showSettings('settings', 'mail') }] });
}

// ---------- the reminders ----------
// 15 minutes before a meeting: a short card, the subject and the time (the user, 2026-12-23: «без ссылки и прочего»). Not
// held by quiet hours, «Do not disturb» or a full screen: a meeting missed is worse.
// At its start the call card's window (calls.ts mailMeetingCard), with Join; neither for the meeting the user is in.
// ponytail: what was shown is in memory; a restart in a meeting's last 15 minutes shows its card again
const shown = new Set<string>();
async function remind() {
  const ahead = due(meetings, Date.now(), shown);
  if (!ahead.soon.length && !ahead.start.length) return;
  // one cancelled since the last read must not remind: read again first; with no VPN what was kept does, 15 s later
  if (Date.now() - readAt > 60_000) await readMail();
  const now = Date.now(), { soon, start } = due(meetings, now, shown);
  const joined = (m: MailMeeting) => inMeeting(m.subject) && !!shown.add(dueKey('soon', m)).add(dueKey('start', m));
  for (const m of start) {
    if (joined(m)) continue;
    const link = m.link ?? '';
    if (mailMeetingCard({ title: m.subject || t('mail.meeting'), line: [span(m), m.place].filter(Boolean).join(' · '), link, chat: meetingChat(link), start: m.start }))
      shown.add(dueKey('start', m));
  }
  for (const m of soon) {
    if (joined(m)) continue;
    shown.add(dueKey('soon', m));
    log('mail: a meeting soon, its card');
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
