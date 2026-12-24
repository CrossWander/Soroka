// The user's mailboxes: each one's login, kept encrypted, and the questions to its letters and its calendar. Several at once (the
// user, 2026-12-23): none waits for another, stops with it or gets its answer. What a mailbox is asked: mailbox.ts; how it
// answers: exchange.ts, imap.ts, icalLink.ts; who asks: mail.ts (the week, the reminders), calendar.ts, letters.ts.
import { powerMonitor, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import { file, log, handle } from './base';
import { t } from './i18n';
import { settingsView, settingsPage, showSettings, toPanel } from './panel';
import { toast } from './toast';
import { quiet, screenBusy } from './filters';
import { ewsUrl } from './ews';
import { exchange } from './exchange';
import { icalLink, linkUrl } from './icalLink';
import { imap, imapHost } from './imap';
import type { Answer, Calendar, Letters, Login } from './mailbox';
import type { Month } from './shared/calendar';
import type { MailKind } from './shared/mail';

// What is asked of one side of a mailbox, one question at a time: neither side waits for the other or stops with it
export type Line<B> = {
  ask<T>(question: (box: B) => Promise<Answer<T>>): Promise<Answer<T>>;
  refused(): boolean; // no request goes now, as the password was refused
  bad(): boolean; // nor will one till a login is saved again; a calendar's link: it has opened nothing for an hour, and is tried on
  away: number; // since when it does not answer, 0 it does; a link: since when it gives no meetings
  backAt: number; // since when it is worth asking again: it answers after it did not, or has a new login
};
// A mailbox as the rest of the app knows it. A login saved again makes a new one in its place, with the same id when only the
// password changed: what was asked of the old one is dropped (alive)
export type Account = {
  id: number; kind: MailKind; // id: when the mailbox was first saved; letters older than that are not new
  page: string; // where the whole mailbox opens, '' nowhere
  name(): string; // whose a line is: '' while this is the only mailbox
  say(line: string): void; // to the log: which mailbox by its kind and number, never its address
  letters: Line<Letters> | null; // null: it has none
  calendar: Line<Calendar> | null; // by a link of its own; Exchange has one login for both: the same line twice
  close(): void; // it is gone, or another took its place
};
type Own = Account & { login: Login };

// The logins: encrypted by Windows for the user's account on this computer (safeStorage: DPAPI), in a file of their own; never
// in the settings, never in plain text, never in the log, never shown back. Each sent only to its mail's own host.
const LOGIN = file('mail-login.bin');
let all: Own[] | undefined; // read at the first use: safeStorage works only once the app is ready
let unreadable = false;
function own() {
  if (all && !unreadable) return all;
  unreadable = false;
  try {
    const got = fs.existsSync(LOGIN) ? JSON.parse(safeStorage.decryptString(fs.readFileSync(LOGIN))) : [];
    // the version before kept one Exchange login, first without the time it was saved at: the file's own then
    all = (Array.isArray(got) ? got : [{ kind: 'exchange', since: Math.ceil(fs.statSync(LOGIN).mtimeMs), ...got }]).map((l: Login) => account(l));
  } catch { unreadable = true; all = []; } // tried again at the next look: the file may be held for a moment
  return all;
}
export const accounts = (): Account[] => own();
export const alive = (a: Account) => accounts().includes(a); // to be asked after each await
export const mailOn = () => fs.existsSync(LOGIN); // a login is saved, good or refused: ✉ is there
export const lost = () => { own(); return unreadable; }; // it is, but Windows does not give it back

const label = (l: Login) => (l.kind === 'gmail' ? 'Gmail' : l.kind === 'imap' ? l.user.split('@').at(-1)! : t('mail.work'));
const nameOf = (a: Own) => (own().filter(x => label(x.login) === label(a.login)).length > 1 ? a.login.user : label(a.login));

const AGAIN = 10 * 60_000, GONE = 60 * 60_000, ASLEEP = 20 * 60_000;
function line<B>(box: B, a: () => Account, { link = false, bad = false } = {}): Line<B> {
  // the saved password refused twice, 10 minutes apart (the first may be the server's own trouble): no request till a login is
  // saved again, as repeated refusals could lock the account. ponytail: in memory, so a restart sends it once more
  // A link that opens nothing locks nothing: it is tried on (icalLink.ts), and called dead only after an hour, as the server may be ailing
  // The hour is of refusals in a row: with no answer for 20 minutes in between (asleep, no network) it begins anew
  let refusedAt = 0, answeredAt = 0; // refusedAt: the first refusal, till the login is taken
  const paused = () => Date.now() - refusedAt < AGAIN;
  let turn: Promise<unknown> = Promise.resolve();
  const l: Line<B> = { backAt: 0, away: 0,
    bad: () => bad,
    refused: () => !link && (bad || paused()),
    // One question at a time, so a refused password goes once. null: no answer, refused (said here), or the login changed meanwhile
    ask(question) {
      const r = turn.then(async () => {
        if (l.refused() || !alive(a())) return null; // one that waited its turn is not sent with another login
        const r = await question(box);
        if (!alive(a())) return null;
        l.away = (link ? r?.value : r) ? 0 : l.away || Date.now();
        if (link && Date.now() - answeredAt > ASLEEP) refusedAt = 0;
        if (r) answeredAt = Date.now();
        if (r?.signIn === 'taken') { refusedAt = 0; bad = false; }
        if (r?.signIn !== 'refused') return r;
        if (link) {
          refusedAt ||= Date.now();
          if (!bad && Date.now() - refusedAt >= GONE) { bad = true; a().say('the calendar\'s link has opened nothing for an hour'); tell('mail.linkGone', a()); }
          return r;
        }
        if (!refusedAt) { refusedAt = Date.now(); a().say('sign-in refused, once more in 10 minutes'); return null; }
        bad = true;
        a().say('sign-in refused');
        tell('mail.refused', a());
        return null;
      });
      turn = r.catch(() => {});
      return r;
    } };
  return l;
}
const lettersOf = (login: Login, say: (line: string) => void): Letters => (login.kind === 'exchange' ? exchange(login) : imap(login, say));
function account(login: Login, refused = false): Own { // refused: its password is, already
  const work = login.kind === 'exchange' ? exchange(login) : null, box = work ?? imap(login, line => a.say(line)), both = work && line(work, () => a);
  const a: Own = { login, id: login.since, kind: login.kind, page: box.page,
    letters: both ?? (login.password ? line(box, () => a, { bad: refused }) : null),
    calendar: both ?? (login.ical ? line(icalLink(login, line => a.say(line)), () => a, { link: true }) : null),
    name: () => (own().length > 1 ? nameOf(a) : ''),
    say(line) {
      const alike = own().filter(x => x.kind === a.kind), n = alike.indexOf(a);
      log(`mail${own().length > 1 ? ` (${a.kind}${n > 0 ? ` ${n + 1}` : ''})` : ''}: ${line}`);
    },
    close: () => box.close?.() };
  return a;
}
// Why a calendar gives no meetings, as a text's key
export const byLink = (a: Account) => a.calendar !== null && a.calendar as unknown !== a.letters;
export const calendarWord = (a: Account): Exclude<Month['failed'], ''> =>
  (byLink(a) ? (a.calendar!.bad() ? 'mail.linkGone' : 'mail.linkNotRead') : a.calendar?.refused() ? 'mail.refused' : 'mail.notRead');

// The password refused, the calendar's link dead, or no meetings read for today: said once a day for each mailbox, while the user is there to see it —
// nothing new reminds of a meeting then. a: none when the logins themselves cannot be read
const told = new Map<string, string>();
export function tell(key: Exclude<Month['failed'], ''>, a?: Account) {
  const id = `${a?.id ?? 0} ${key}`, day = new Date().toDateString();
  if (told.get(id) === day || quiet() || screenBusy() || powerMonitor.getSystemIdleState(60) !== 'active') return;
  told.set(id, day);
  toast({ title: t(key), message: a?.name() ?? '', tone: 'error', long: true,
    actions: key === 'mail.refused' || key === 'mail.linkGone' ? [{ label: t('mail.toSettings'), run: () => showSettings('settings', 'mail') }] : undefined });
}

// ---------- the settings ----------
let changed = () => {};
export const onChange = (fn: () => void) => { changed = fn; }; // a mailbox saved or removed, the list the new one already
function change(next: Own[]) {
  if (next.length) {
    const bin = safeStorage.encryptString(JSON.stringify(next.map(a => a.login))), tmp = `${LOGIN}.tmp`;
    fs.writeFileSync(tmp, bin, { mode: 0o600 }); // the disk full or a crash in the middle: the old one is whole (as notices.ts save)
    try { fs.renameSync(tmp, LOGIN); } catch { fs.writeFileSync(LOGIN, bin, { mode: 0o600 }); fs.rmSync(tmp, { force: true }); }
  } else fs.rmSync(LOGIN, { force: true });
  for (const a of all ?? []) if (!next.includes(a)) a.close();
  all = next; unreadable = false;
  changed();
  toPanel('calendar');
}
const inSettings = (e: { sender: unknown }) => e.sender === settingsView?.webContents && settingsPage === 'settings'; // the guide shares the layer, not this

const awayOf = (l: { away: number } | null) => (l?.away && Date.now() - l.away >= AGAIN ? l.away : 0);
handle('mail:login', () => own().map(a => ({ id: a.id, kind: a.kind, name: nameOf(a), user: a.login.user, url: a.login.url, host: a.kind === 'exchange' ? new URL(a.login.url).hostname : imapHost(a.login) || label(a.login),
  server: a.login.server ?? '', page: !!a.page, letters: !!a.letters, calendar: !!a.calendar, link: byLink(a), bad: !!a.letters?.bad(), away: awayOf(a.letters),
  linkBad: byLink(a) && a.calendar!.bad(), linkAway: byLink(a) ? awayOf(a.calendar) : 0 })));
// The whole mailbox in the browser: a letter's own page there has no way to it (Exchange 2016, 2026-12-23)
handle('mail:open', (_e, id) => { const a = own().find(x => x.id === id); if (a?.page) void shell.openExternal(a.page); });
// One mailbox by what it is, not by its password or the page typed
const keyOf = (l: Login) => [l.kind, l.kind === 'exchange' ? new URL(l.url).origin : '', l.user.toLowerCase(), l.server ?? ''].join('\n');
const ADDRESS = /^[^\s@\\]+@[^\s@]+\.[^\s@]+$/, HOST = /^(?=.{4,253}$)[a-z\d-]+(?:\.[a-z\d-]+)+$/;
// Why a part of a login was not taken, '' it was: r is its answer to a question
function wrongLetters(login: Login, r: Answer<unknown>, refused: string) {
  if (r?.signIn === 'refused') { log('mail: sign-in refused'); return refused; }
  if (r?.value) return '';
  log(`mail: not reachable${r ? ` (${r.why})` : ''}`);
  return login.kind === 'exchange' ? t('set.mailAway') : r ? t('set.mailBusy') : t('set.mailNoServer', { host: imapHost(login) });
}
function wrongCalendar(r: Answer<unknown>) {
  if (r?.value) return '';
  log(`mail: the calendar's link not taken (${r?.why ?? 'no answer'})`);
  return t(r?.why === 'page' ? 'set.mailIcalPage' : r?.signIn === 'refused' ? 'set.mailIcalDead' : r && /^[a-z]+$/.test(r.why) ? 'set.mailIcalUnread' : 'set.mailIcalAway');
}
// Saves a login the mail takes, each part that was typed tried first; id: the mailbox it is in place of
handle('mail:loginSet', async (e, value, id) => {
  if (!inSettings(e)) return;
  const { kind } = value, exch = kind === 'exchange', refused = t(exch ? 'set.mailRefused' : kind === 'gmail' ? 'set.mailRefusedGmail' : 'set.mailRefusedApp');
  const password = kind === 'gmail' ? value.password.replace(/\s/g, '') : value.password; // Google shows an app password in four groups
  let ical = exch ? '' : value.ical?.trim() ?? '';
  const login: Login = { kind, url: kind === 'gmail' ? '' : value.url.trim(), user: value.user.trim(), since: Date.now(), password,
    server: kind === 'imap' ? value.server.trim().toLowerCase() || undefined : undefined };
  if (!exch && !ADDRESS.test(login.user)) throw new Error(t('set.mailUserBad')); // the letters to the user are found by it
  if (exch || login.url) try { ewsUrl(login.url); } catch { throw new Error(t('set.mailUrlBad')); }
  if (ical) try { ical = linkUrl(ical); } catch { throw new Error(t('set.mailIcalBad')); }
  // Whose place it takes, the one being changed first
  const same = (a: Own) => keyOf(a.login) === keyOf(login), takes = () => own().filter(a => a.id === id || same(a)).sort((a, b) => +(b.id === id) - +(a.id === id)), was = takes();
  // What was saved stays where nothing was typed: Google shows an app password once. The password goes to its own address and server
  // alone, the link to nobody but its own host: another address of the same mailbox keeps it, as its field says
  const mine = was.find(a => !exch && a.kind === kind && a.login.password && a.login.user.toLowerCase() === login.user.toLowerCase() && a.login.server === login.server);
  login.password ||= mine?.login.password ?? '';
  if (!exch && value.ical !== null) ical ||= was.find(a => a.kind === kind && a.login.ical)?.login.ical ?? '';
  if (!exch && !login.password && was.some(a => a.login.password)) throw new Error(t('set.mailPasswordAgain')); // or its letters would be gone without a word
  if (ical) login.ical = ical;
  if (kind === 'imap' && (login.password || !ical) && !HOST.test(login.server ?? '')) throw new Error(t('set.mailServerBad'));
  if (!login.user || !(login.password || ical)) throw new Error(refused);
  if (!safeStorage.isEncryptionAvailable()) throw new Error(t('set.mailNoCrypt')); // never kept in plain text instead
  while (own().some(a => a.id === login.since)) login.since++;
  login.since = own().find(same)?.id ?? login.since; // a new password alone: the letters since the refusal are still told of
  const say = (line: string) => log(`mail: ${line}`), day = new Date();
  const wrong = await Promise.all([
    password ? lettersOf(login, say).check().then(r => wrongLetters(login, r, refused)) : '',
    ical && value.ical ? icalLink(login, say).meetings(day, new Date(day.getTime() + 7 * 86_400_000)).then(wrongCalendar) : '']);
  if (wrong.some(Boolean)) throw new Error(wrong.filter(Boolean).join('\n'));
  const list = own(), old = takes(), made = account(login, !password && !!mine?.letters?.bad());
  for (const l of [made.letters, made.calendar]) if (l) l.backAt = Date.now();
  for (const key of told.keys()) if (key.startsWith(`${made.id} `)) told.delete(key);
  change(old.length ? list.flatMap(a => (a === old[0] ? [made] : old.includes(a) ? [] : [a])) : [...list, made]);
  made.say('login saved');
});
handle('mail:remove', (e, id) => {
  if (!inSettings(e) || !own().some(a => a.id === id)) return;
  change(own().filter(a => a.id !== id));
  log('mail: login removed');
});
