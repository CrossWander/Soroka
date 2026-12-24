// Several mailboxes at once (src/accounts.ts): each with its own login, turn and rule for a refused password, so that none waits
// for another, stops with it, or gets its answer. Two made-up Exchange servers by their hosts; one mailbox alone: test/mail.test.ts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { imapServer, standIn } from './imapServer';
import { serverOf } from '../src/shared/mail';

type Req = { host: string; partition: string; logins: unknown[][]; body: string; respond: (status: number, text?: string) => void; fail: () => void };
const h = vi.hoisted(() => ({ dir: '', reqs: [] as any[], servers: {} as Record<string, (r: any) => unknown>, logs: [] as string[], toasts: [] as any[], opened: [] as string[], changes: [] as number[][],
  handlers: {} as Record<string, (...a: any[]) => any>, sender: {}, broken: false,
  link: (() => null) as (...days: Date[]) => unknown, links: [] as string[] }));
vi.mock('electron', () => ({
  net: { request: (o: { url: string; partition: string }) => {
    const on: Record<string, (...a: any[]) => void> = {}, host = new URL(o.url).hostname;
    const r: Req = { host, partition: o.partition, logins: [], body: '', fail: () => on.error!(new Error('off')), respond: (status, text = '') => {
      const hs: Record<string, (a?: unknown) => void> = {};
      on.login!({ isProxy: false, host }, (...a: unknown[]) => { r.logins.push(a); });
      on.response!({ statusCode: status, on: (ev: string, fn: (a?: unknown) => void) => { hs[ev] = fn; } });
      hs.data!(Buffer.from(text)); hs.end!();
    } };
    return { on: (ev: string, fn: (...a: any[]) => void) => { on[ev] = fn; }, setHeader() {}, abort() {}, write: (b: string) => { r.body += b; }, end: () => { h.reqs.push(r); queueMicrotask(() => h.servers[host]?.(r)); } };
  } },
  session: { fromPartition: () => ({ clearAuthCache: async () => {}, closeAllConnections: async () => {} }) }, shell: { openExternal: async (u: string) => { h.opened.push(u); } }, powerMonitor: { getSystemIdleState: () => 'active' },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s: string) => Buffer.from(`enc:${s}`), decryptString: (b: Buffer) => { if (h.broken) throw new Error('key'); return b.toString().slice(4); } } }));
vi.mock('../src/base', () => ({ file: (n: string) => path.join(h.dir, n), log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message, handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; },
  readJson: (n: string, d: object) => { try { return { ...d, ...JSON.parse(fs.readFileSync(path.join(h.dir, n), 'utf8')) }; } catch { return { ...d }; } }, writeJson: (n: string, v: unknown) => fs.writeFileSync(path.join(h.dir, n), JSON.stringify(v)) }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { host?: string }) => (p?.host ? `${k} ${p.host}` : k) }));
vi.mock('../src/panel', () => ({ settingsView: { webContents: h.sender }, settingsPage: 'settings', showSettings() {}, toPanel() {} }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => { h.toasts.push(o); }, ding() {} }));
// a calendar by its link: whatever the test says; the file itself: test/icalLink.test.ts
vi.mock('../src/icalLink', async real => ({ linkUrl: (await real<typeof import('../src/icalLink')>()).linkUrl, icalLink: (l: { ical: string }) => ({ meetings: async (...days: Date[]) => { h.links.push(l.ical); return h.link(...days); } }) }));
vi.mock('../src/filters', () => ({ quiet: () => false, screenBusy: () => false }));
h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-accounts-test-'));
afterAll(() => fs.rmSync(h.dir, { recursive: true, force: true }));

const BIN = path.join(h.dir, 'mail-login.bin'), NOW = new Date(2026, 11, 23, 10, 0).getTime();
const success = (x: string) => `<s:Envelope><s:Body><m:ResponseMessage ResponseClass="Success">${x}</m:ResponseMessage></s:Body></s:Envelope>`;
const COUNTS = success('<t:UnreadCount>3</t:UnreadCount><t:TotalCount>9</t:TotalCount>');
const works = (r: Req) => r.respond(200, r.body.includes('GetFolder') ? COUNTS : success(''));
const WORK = { kind: 'exchange', url: 'https://work.example.test/owa/', user: 'EXAMPLE\\one', password: 'P1' }, HOME = { kind: 'exchange', url: 'https://home.example.test/owa/', user: 'two', password: 'P2' };
const load = async () => { vi.resetModules(); const m = await import('../src/accounts'); m.onChange(() => { h.changes.push(m.accounts().map(a => a.id)); }); return m; };
const save = (v: object, id?: number) => h.handlers['mail:loginSet']!({ sender: h.sender }, v, id);
const onDisk = () => JSON.parse(fs.readFileSync(BIN, 'utf8').slice(4));
async function two() { const m = await load(); await save(WORK); vi.setSystemTime(NOW + 1000); await save(HOME); h.reqs.length = 0; return { m, work: m.accounts()[0]!, home: m.accounts()[1]! }; }
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  for (const f of fs.readdirSync(h.dir)) fs.rmSync(path.join(h.dir, f));
  Object.assign(h, { reqs: [], servers: { 'work.example.test': works, 'home.example.test': works }, logs: [], toasts: [], opened: [], changes: [], broken: false, links: [], link: () => ({ value: [], why: 'OK', signIn: 'taken' }) });
});
afterEach(() => { vi.useRealTimers(); });

test('the login of the version before is the first mailbox, nothing asked anew; a second beside it keeps it as it was', async () => {
  fs.writeFileSync(BIN, `enc:${JSON.stringify({ url: WORK.url, user: WORK.user, password: WORK.password })}`);
  const at = Math.ceil(fs.statSync(BIN).mtimeMs), m = await load();
  expect(m.accounts().map(a => [a.id, a.kind, a.page, !!a.calendar])).toEqual([[at, 'exchange', WORK.url, true]]);
  expect(h.reqs).toEqual([]);
  vi.setSystemTime(at + 1000);
  await save(HOME);
  expect(onDisk().map((l: { since: number; user: string; password: string }) => [l.since, l.user, l.password])).toEqual([[at, WORK.user, 'P1'], [at + 1000, 'two', 'P2']]);
  expect((await load()).accounts().map(a => a.id)).toEqual([at, at + 1000]);
});

test('two mailboxes: each asked with its own login, in a session of its own', async () => {
  const { work, home } = await two();
  for (const a of [work, home, work]) expect((await a.letters!.ask(b => b.counts()))?.value).toBe('3/9');
  expect(h.reqs.map(r => [r.host, r.logins])).toEqual([['work.example.test', [['EXAMPLE\\one', 'P1']]], ['home.example.test', [['two', 'P2']]], ['work.example.test', [['EXAMPLE\\one', 'P1']]]]);
  const [a, b, c] = h.reqs.map(r => r.partition);
  expect([a === c, a === b]).toEqual([true, false]); // one session would answer the second over a connection signed in as the first
});

test('one that does not answer keeps the other waiting for nothing', async () => {
  const { work, home } = await two();
  h.servers['work.example.test'] = () => {};
  const slow = work.letters!.ask(b => b.counts());
  expect((await home.letters!.ask(b => b.counts()))?.value).toBe('3/9'); // no timer moved
  await vi.advanceTimersByTimeAsync(15_000);
  expect(await slow).toBeNull();
});

test('a refused password stops its own mailbox alone, and says which one it is', async () => {
  const { work, home } = await two();
  h.servers['home.example.test'] = r => r.respond(401);
  await home.letters!.ask(b => b.counts());
  expect([home.letters!.refused(), home.letters!.bad(), work.letters!.refused()]).toEqual([true, false, false]);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  await home.letters!.ask(b => b.counts());
  expect([home.letters!.bad(), work.letters!.bad(), work.letters!.refused(), (await work.letters!.ask(b => b.counts()))?.value]).toEqual([true, false, false, '3/9']);
  expect(h.toasts.map(o => [o.title, o.message])).toEqual([['mail.refused', 'two']]);
  const n = h.reqs.length;
  expect([await home.letters!.ask(b => b.counts()), h.reqs.length]).toEqual([null, n]);
  expect(h.handlers['mail:login']!().map((b: { bad: boolean }) => b.bad)).toEqual([false, true]);
  expect(h.logs.filter(l => l.includes('refused'))).toEqual(['mail (exchange 2): sign-in refused, once more in 10 minutes', 'mail (exchange 2): sign-in refused']);
});

test('one changed or removed while it is asked: that answer is none, the other\'s is', async () => {
  const { m, work, home } = await two();
  const held: Req[] = [];
  h.servers = { 'work.example.test': r => { held.push(r); }, 'home.example.test': r => { held.push(r); } };
  let asked = [work.letters!.ask(b => b.counts()), home.letters!.ask(b => b.counts())];
  await vi.advanceTimersByTimeAsync(0);
  await h.handlers['mail:remove']!({ sender: h.sender }, home.id);
  held.forEach(works);
  expect((await Promise.all(asked)).map(r => r?.value)).toEqual(['3/9', undefined]);
  expect([m.alive(home), m.alive(work), h.changes.at(-1), onDisk().length]).toEqual([false, true, [work.id], 1]); // told once the list is the new one
  held.length = 0;
  asked = [work.letters!.ask(b => b.counts())];
  await vi.advanceTimersByTimeAsync(0);
  h.servers['work.example.test'] = works;
  await save({ ...WORK, password: 'N3w' }, work.id); // a new password alone: the same mailbox
  held.forEach(works);
  expect([await asked[0], m.accounts().map(a => a.id), m.alive(work), onDisk()[0].password]).toEqual([null, [work.id], false, 'N3w']);
  await save({ ...WORK, user: 'EXAMPLE\\three' }, work.id); // another one in its place
  expect([m.accounts().length, m.accounts()[0]!.id === work.id]).toEqual([1, false]);
});

test('the names: none for one mailbox; Робоча, Gmail, the domain; two alike by their login; the settings always have one', async () => {
  let m = await load();
  await save(WORK);
  expect([m.accounts()[0]!.name(), h.handlers['mail:login']!()[0]]).toEqual(['', { id: NOW, kind: 'exchange', name: 'mail.work', user: WORK.user, url: WORK.url, host: 'work.example.test', server: '', page: true, letters: true, calendar: true, link: false, bad: false, away: 0, linkBad: false, linkAway: 0 }]);
  vi.setSystemTime(NOW + 1000);
  await save(HOME);
  expect(m.accounts().map(a => a.name())).toEqual(['EXAMPLE\\one', 'two']);
  expect(JSON.stringify(h.handlers['mail:login']!())).not.toMatch(/P1|P2/); // never the passwords
  const of = (kind: string, user: string, since: number) => ({ kind, url: 'https://x.example.test/', user, password: 'P', since });
  fs.writeFileSync(BIN, `enc:${JSON.stringify([of('exchange', 'one', 1), of('gmail', 'a@gmail.example', 2), of('imap', 'b@mail.example', 3)])}`);
  m = await load();
  expect(m.accounts().map(a => a.name())).toEqual(['mail.work', 'Gmail', 'mail.example']);
});

test('each one\'s own page; two saved in the same moment are still two, the same one saved again is one', async () => {
  const { m, home } = await two();
  await h.handlers['mail:open']!({}, home.id);
  await h.handlers['mail:open']!({}, 5);
  expect(h.opened).toEqual([HOME.url]);
  await save({ ...HOME, user: 'four' });
  await save({ ...HOME, user: 'five' });
  expect(new Set(m.accounts().map(a => a.id)).size).toBe(4);
  await save({ ...HOME, password: 'N3w' });
  expect([m.accounts().length, m.accounts()[1]!.id, onDisk()[1].password]).toEqual([4, home.id, 'N3w']);
});

test('the same Exchange by another page of it, as copied from the browser, is the same mailbox', async () => {
  const { m, work } = await two();
  for (const url of ['https://work.example.test/owa', 'https://Work.example.test/owa/#path=/mail']) await save({ ...WORK, url });
  expect(m.accounts().map(a => a.id)).toEqual([work.id, m.accounts()[1]!.id]);
  expect(m.accounts()).toHaveLength(2);
});

test('the disk full while the logins are written: those saved before stay, on the disk too', async () => {
  const { m } = await two(), before = onDisk(), real = fs.writeFileSync;
  const full = vi.spyOn(fs, 'writeFileSync').mockImplementation(((p: string) => { real(p, ''); throw new Error('ENOSPC'); }) as typeof fs.writeFileSync);
  await expect(save({ ...HOME, user: 'three' })).rejects.toThrow('ENOSPC');
  full.mockRestore();
  expect([onDisk(), m.accounts().length]).toEqual([before, 2]);
});

test('one that does not answer: since when, for the settings, from the tenth minute on; an answer ends it', async () => {
  const { m, work } = await two(), away = () => h.handlers['mail:login']!().map((b: { away: number }) => b.away);
  h.servers['work.example.test'] = r => r.fail();
  const since = NOW + 60_000;
  vi.setSystemTime(since);
  await work.letters!.ask(b => b.counts());
  vi.setSystemTime(since + 9 * 60_000);
  await work.letters!.ask(b => b.counts());
  expect(away()).toEqual([0, 0]);
  vi.setSystemTime(since + 10 * 60_000);
  expect(away()).toEqual([since, 0]);
  h.servers['work.example.test'] = works;
  await work.letters!.ask(b => b.counts());
  expect(away()).toEqual([0, 0]);
  expect(m.accounts()).toHaveLength(2);
});

test('a file Windows no longer gives back: said so, no mailbox, ✉ still there', async () => {
  await two();
  h.broken = true;
  const m = await load();
  expect([m.accounts(), m.lost(), m.mailOn()]).toEqual([[], true, true]);
  h.broken = false; // the file was held for a moment
  expect([m.accounts().length, m.lost()]).toEqual([2, false]);
  fs.writeFileSync(BIN, 'enc:garbage');
  const again = await load();
  expect([again.accounts(), again.lost()]).toEqual([[], true]);
  const gone: boolean[] = [];
  again.onChange(g => { gone.push(g); });
  await save(HOME); // the settings' way out
  expect([again.accounts().length, again.lost(), gone]).toEqual([1, false, [true]]); // whichever were there are gone
});

test('a mailbox over IMAP beside the work one: tried before it is saved, no Exchange address asked for; changed or removed, its connection goes', async () => {
  vi.useRealTimers();
  standIn();
  const { m, work } = await two(), gmail = { kind: 'gmail', url: '', user: 'me@gmail.com', password: 'app-word' };
  const s = imapServer('imap.gmail.com', { gmail: true, user: 'me@gmail.com', password: 'app-word' });
  await expect(save({ ...gmail, password: 'wrong' })).rejects.toThrow('set.mailRefusedGmail');
  s.off = 'ECONNREFUSED';
  await expect(save(gmail)).rejects.toThrow('set.mailNoServer imap.gmail.com');
  expect(h.logs.slice(-2)).toEqual(['mail: no connection (ECONNREFUSED)', 'mail: not reachable']);
  s.off = '';
  await save(gmail);
  const a = m.accounts()[2]!;
  expect([a.kind, a.calendar, a.page, h.reqs.length]).toEqual(['gmail', null, 'https://mail.google.com/mail/u/?authuser=me%40gmail.com', 0]);
  expect((await a.letters!.ask(b => b.counts()))!.value).toBe('3/0/5000');
  expect((await work.letters!.ask(b => b.counts()))!.value).toBe('3/9');
  await vi.waitFor(() => expect(s.open()).toBe(1)); // the tries left none behind
  await save({ ...gmail, user: 'Me@Gmail.com' });
  const b = m.accounts()[2]!;
  expect([b === a, b.id === a.id]).toEqual([false, true]);
  await b.letters!.ask(x => x.counts());
  await vi.waitFor(() => expect(s.open()).toBe(1));
  s.off = 'ENOTFOUND'; s.drop();
  await vi.waitFor(async () => { await b.letters!.ask(x => x.counts()); expect(h.logs.at(-1)).toBe('mail (gmail): no connection (ENOTFOUND)'); });
  s.off = '';
  await b.letters!.ask(x => x.counts());
  await h.handlers['mail:remove']!({ sender: h.sender }, b.id);
  await vi.waitFor(() => expect(s.open()).toBe(0));
  expect(h.logs.join()).not.toMatch(/me@gmail|app-word/);
  vi.restoreAllMocks();
});

const OTHER = { kind: 'imap', url: '', user: 'me@example.test', password: 'two words', server: 'imap.example.test' };
async function byImap() {
  vi.useRealTimers();
  standIn();
  return { m: await load(), gmail: imapServer('imap.gmail.com', { gmail: true, user: 'me@gmail.com', password: 'abcdefghijklmnop' }), other: imapServer('imap.example.test', { password: 'two words' }) };
}

test('a login of each kind: what cannot be right is refused before anything is sent; Gmail\'s password goes without its spaces', async () => {
  const { gmail, other } = await byImap(), GMAIL = { kind: 'gmail', url: '', user: 'me@gmail.com', password: ' abcd efgh ijkl mnop ', server: '' };
  for (const [value, why] of [
    [{ ...GMAIL, user: 'me' }, 'set.mailUserBad'], [{ ...OTHER, user: 'EXAMPLE\\me' }, 'set.mailUserBad'], [{ ...OTHER, user: 'a@b@example.test' }, 'set.mailUserBad'],
    ...['https://imap.example.test', 'imap.example.test:993', 'imap example.test', 'imap.example.test/x', 'localhost', ''].map(server => [{ ...OTHER, server }, 'set.mailServerBad']),
    ...['mail.example.test', 'http://mail.example.test', 'file:///c:/x', 'https://'].map(url => [{ ...OTHER, url }, 'set.mailUrlBad']),
    [{ ...OTHER, password: '' }, 'set.mailRefusedApp'], [{ ...GMAIL, password: '  ' }, 'set.mailRefusedGmail'],
  ] as const) await expect(save(value as object), JSON.stringify(value)).rejects.toThrow(new RegExp(`^${why}$`));
  expect([gmail.sockets.length, other.sockets.length, h.reqs.length]).toEqual([0, 0, 0]);
  await save(GMAIL);
  await save({ ...OTHER, url: ' https://mail.example.test/ ', server: ' IMAP.example.test ' });
  expect(onDisk().map((l: { since: number }) => ({ ...l, since: 0 }))).toEqual([
    { kind: 'gmail', url: '', user: 'me@gmail.com', password: 'abcdefghijklmnop', since: 0 }, { ...OTHER, url: 'https://mail.example.test/', since: 0 }]);
  expect(h.handlers['mail:login']!().map((b: { host: string; server: string; url: string; page: boolean }) => [b.host, b.server, b.url, b.page])).toEqual([
    ['imap.gmail.com', '', '', true], ['imap.example.test', 'imap.example.test', 'https://mail.example.test/', true]]);
});

test('why a login was not saved: the password, a server that lets nobody in now, no answer; only Exchange is about the VPN', async () => {
  const { other } = await byImap();
  other.refuse = '[AUTHENTICATIONFAILED] no';
  await expect(save(OTHER)).rejects.toThrow(/^set.mailRefusedApp$/);
  other.refuse = '[UNAVAILABLE] later';
  await expect(save(OTHER)).rejects.toThrow(/^set.mailBusy$/);
  other.refuse = ''; other.off = 'ENOTFOUND';
  await expect(save(OTHER)).rejects.toThrow(/^set.mailNoServer imap.example.test$/);
  h.servers['work.example.test'] = r => r.fail();
  await expect(save(WORK)).rejects.toThrow(/^set.mailAway$/);
  h.servers['work.example.test'] = r => r.respond(500);
  await expect(save(WORK)).rejects.toThrow(/^set.mailAway$/);
  expect(fs.existsSync(BIN)).toBe(false);
});

test('the same address with another page of its is the same mailbox; changed to another kind it is another one', async () => {
  const { m } = await byImap();
  await save(OTHER);
  const [was] = m.accounts();
  await save({ ...OTHER, url: 'https://mail.example.test/', user: 'ME@example.test' }); // added once more, not changed
  expect(m.accounts().map(a => [a.id === was!.id, a.page])).toEqual([[true, 'https://mail.example.test/']]);
  await save({ kind: 'gmail', url: '', user: 'me@gmail.com', password: 'abcdefghijklmnop', server: '' }, was!.id);
  expect(m.accounts().map(a => [a.id === was!.id, a.kind])).toEqual([[false, 'gmail']]);
});

test('the IMAP server and the page of well-known mail, by the address', () => {
  expect(['me@icloud.com', 'me@Me.com ', 'me@mac.com', 'me@ukr.net', 'me@yahoo.com', 'me@ymail.com', 'me@gmail.com'].map(a => serverOf(a)?.server)).toEqual(
    ['imap.mail.me.com', 'imap.mail.me.com', 'imap.mail.me.com', 'imap.ukr.net', 'imap.mail.yahoo.com', 'imap.mail.yahoo.com', 'imap.gmail.com']);
  expect(serverOf('me@ukr.net')!.page).toBe('https://mail.ukr.net');
  expect(['me@example.test', 'me@', 'ukr.net', '', 'me@constructor'].map(serverOf)).toEqual([null, null, null, null, null]);
});

test('only the settings page saves or removes; the log has neither the login, the password nor the address', async () => {
  const { m, home } = await two();
  await h.handlers['mail:loginSet']!({ sender: {} }, { ...WORK, user: 'other' });
  await h.handlers['mail:remove']!({ sender: {} }, home.id);
  expect(m.accounts().length).toBe(2);
  expect(h.logs.join()).not.toMatch(/EXAMPLE|two|P1|P2|example\.test/);
});

// ---------- a calendar by its link ----------
const ICAL = 'https://calendar.example.test/private-0123/basic.ics', ME = 'olena@gmail.com';
const linked = async (o: object = {}) => { // as saved by the settings: letters over IMAP and a calendar by a link
  fs.writeFileSync(BIN, `enc:${JSON.stringify([{ kind: 'gmail', url: '', user: ME, password: 'app-word', ical: ICAL, since: 1, ...o }])}`);
  const m = await load();
  return { m, a: m.accounts()[0]! };
};
const meets = (a: { calendar: { ask: (q: (c: any) => any) => Promise<any> } | null }) => a.calendar!.ask(c => c.meetings(new Date(), new Date()));

test('a refused password does not stop the calendar; a dead link does not stop the letters; neither waits for the other', async () => {
  const { m, a } = await linked();
  expect([a.letters!.bad(), a.calendar!.refused(), m.byLink(a)]).toEqual([false, false, true]);
  const no = async () => ({ value: null, why: 'AUTH', signIn: 'refused' as const });
  await a.letters!.ask(no);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  await a.letters!.ask(no);
  expect([a.letters!.bad(), (await meets(a))!.value]).toEqual([true, []]);
  expect(a.letters!.bad()).toBe(true); // the calendar taken says nothing of the password
  const { a: b } = await linked();
  h.link = () => new Promise(() => {});
  void meets(b);
  expect((await b.letters!.ask(async () => ({ value: '1', why: 'OK' })))!.value).toBe('1');
});

test('a link is called dead after an hour of refusals, not before, and tried on; its card once a day', async () => {
  const { m, a } = await linked(), dead = { value: null, why: '404', signIn: 'refused' };
  h.link = () => dead;
  for (let min = 0; min < 60; min += 10) {
    expect([await meets(a), a.calendar!.bad(), m.calendarWord(a)]).toEqual([dead, false, 'mail.linkNotRead']);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
  }
  expect(h.toasts).toEqual([]);
  await meets(a);
  expect([a.calendar!.bad(), a.calendar!.refused(), m.calendarWord(a), h.toasts.map(o => [o.title, o.actions?.length])]).toEqual([true, false, 'mail.linkGone', [['mail.linkGone', 1]]]);
  await meets(a);
  expect([h.toasts.length, h.links.length, h.logs]).toEqual([1, 8, ['mail: the calendar\'s link has opened nothing for an hour']]);
  h.link = () => ({ value: null, why: '503' }); // trouble of its own: the hour goes on, nothing is taken back
  await meets(a);
  expect(a.calendar!.bad()).toBe(true);
  h.link = () => ({ value: [], why: 'OK', signIn: 'taken' });
  await meets(a);
  expect([a.calendar!.bad(), a.calendar!.away]).toEqual([false, 0]);
  h.link = () => dead;
  await meets(a);
  expect(a.calendar!.bad()).toBe(false); // another hour
});

test('a calendar alone: no letters, nothing asked of the mail\'s server; its page still opens', async () => {
  const { a } = await linked({ password: '' });
  expect([a.letters, (await meets(a))!.value, a.page]).toEqual([null, [], 'https://mail.google.com/mail/u/?authuser=olena%40gmail.com']);
});

const GM = { kind: 'gmail', url: '', user: 'me@gmail.com', password: 'abcd efgh ijkl mnop', server: '', ical: '' }, CAL = 'webcal://calendar.example.test/private-0123/basic.ics';
const listed = () => h.handlers['mail:login']!().map((b: Record<string, unknown>) => [b.letters, b.calendar, b.link]);

test('a calendar added to a mailbox saved before: its password stays, nothing is asked of the letters, the same mailbox', async () => {
  const { m, gmail } = await byImap();
  await save(GM);
  const [was] = m.accounts(), n = gmail.sockets.length;
  await save({ ...GM, password: '', ical: ` ${CAL} ` }, was!.id);
  expect([onDisk()[0].password, onDisk()[0].ical, m.accounts().map(a => a.id), gmail.sockets.length - n]).toEqual(['abcdefghijklmnop', CAL.replace('webcal', 'https'), [was!.id], 0]);
  expect([listed(), h.links.length]).toEqual([[[true, true, true]], 1]); // the link alone was tried
  await save({ ...GM, password: 'abcdefghijklmnop' }, was!.id); // and a new password alone keeps the link
  expect([onDisk()[0].ical.startsWith('https://'), h.links.length]).toEqual([true, 1]);
  await save({ ...GM, password: '', ical: null }, was!.id);
  expect([listed(), onDisk()[0].password]).toEqual([[[true, false, false]], 'abcdefghijklmnop']);
});

test('the saved password goes to its own server and address alone', async () => {
  const { m, other } = await byImap(), evil = imapServer('imap.other.test', { password: 'two words' });
  await save(OTHER);
  const [a] = m.accounts(), n = other.sockets.length;
  for (const o of [{ server: 'imap.other.test' }, { user: 'you@example.test' }, { server: 'imap.other.test', ical: CAL }]) await expect(save({ ...OTHER, ical: '', password: '', ...o }, a!.id), JSON.stringify(o)).rejects.toThrow(/^set.mailPasswordAgain$/);
  expect([evil.sockets.length, other.sockets.length - n, h.links.length, m.accounts()[0] === a]).toEqual([0, 0, 0, true]);
  h.servers['work.example.test'] = h.servers['home.example.test'] = works; // Exchange's is typed again, whatever changed
  await save(WORK);
  const asked = h.reqs.length;
  for (const o of [{}, { url: HOME.url }]) await expect(save({ ...WORK, ...o, password: '' }, m.accounts()[1]!.id)).rejects.toThrow(/^set.mailRefused$/);
  expect(h.reqs.length).toBe(asked);
});

test('what is wrong with each part, a line for each; nothing is saved', async () => {
  const { gmail } = await byImap();
  gmail.refuse = '[AUTHENTICATIONFAILED] no';
  const why = async (answer: unknown, o: object = {}) => { h.link = () => answer; return save({ ...GM, password: '', ical: CAL, ...o }).then(() => 'saved', (e: Error) => e.message); };
  expect(await why({ value: null, why: '404', signIn: 'refused' }, { password: 'x' })).toBe('set.mailRefusedGmail\nset.mailIcalDead');
  expect(await why({ value: null, why: 'page', signIn: 'refused' })).toBe('set.mailIcalPage');
  expect(await why({ value: null, why: 'big' })).toBe('set.mailIcalUnread');
  expect(await why({ value: null, why: 'slow', signIn: 'taken' })).toBe('set.mailIcalUnread');
  expect([await why(null), await why({ value: null, why: '503' })]).toEqual(['set.mailIcalAway', 'set.mailIcalAway']);
  for (const ical of ['http://calendar.example.test/a.ics', 'my calendar']) expect(await why(null, { ical })).toBe('set.mailIcalBad');
  expect([fs.existsSync(BIN), h.logs.join().includes('0123')]).toEqual([false, false]);
});

test('a calendar alone, of Gmail and of any other mail: no server is asked for, no letters; the address still is', async () => {
  const { m, gmail, other } = await byImap();
  await save({ ...GM, password: '', ical: CAL });
  await save({ ...OTHER, password: '', server: '', ical: CAL });
  await expect(save({ ...OTHER, user: 'me', password: '', ical: CAL })).rejects.toThrow('set.mailUserBad');
  expect([listed(), m.accounts().map(a => a.letters), gmail.sockets.length + other.sockets.length]).toEqual([[[false, true, true], [false, true, true]], [null, null], 0]);
  expect(h.handlers['mail:login']!().map((b: { host: string }) => b.host)).toEqual(['imap.gmail.com', 'example.test']);
  expect(JSON.stringify(h.handlers['mail:login']!())).not.toMatch(/private-0123|calendar\.example/);
  await save(GM); // the letters added to it later
  expect(listed()[0]).toEqual([true, true, true]);
});

test('a password refused before is not sent again because a calendar was added', async () => {
  const { m, gmail } = await byImap();
  await save(GM);
  gmail.refuse = '[AUTHENTICATIONFAILED] no'; gmail.drop();
  vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
  const [a] = m.accounts();
  await a!.letters!.ask(b => b.counts());
  vi.setSystemTime(Date.now() + 10 * 60_000);
  await a!.letters!.ask(b => b.counts());
  expect(a!.letters!.bad()).toBe(true);
  await save({ ...GM, password: '', ical: CAL }, a!.id);
  const n = gmail.sockets.length, [b] = m.accounts();
  expect([b!.letters!.bad(), await b!.letters!.ask(x => x.counts()), gmail.sockets.length - n, (await meets(b!))!.value]).toEqual([true, null, 0, []]);
});

test('a calendar that gives no meetings, for the settings: since when, then that its address is dead', async () => {
  const { a } = await linked(), of = () => { const [b] = h.handlers['mail:login']!(); return [b.away, b.linkAway, b.linkBad]; };
  h.link = () => ({ value: null, why: '404', signIn: 'refused' });
  await meets(a);
  vi.setSystemTime(NOW + 9 * 60_000);
  expect(of()).toEqual([0, 0, false]);
  vi.setSystemTime(NOW + 10 * 60_000);
  expect(of()).toEqual([0, NOW, false]);
  for (let i = 1; i <= 6; i++) { vi.setSystemTime(NOW + i * 10 * 60_000); await meets(a); }
  expect(of()).toEqual([0, NOW, true]);
});

test('a dead link\'s hour is of refusals in a row: a night asleep or an hour with no network is none', async () => {
  const { a } = await linked(), dead = { value: null, why: '404', signIn: 'refused' };
  h.link = () => dead;
  await meets(a);
  vi.setSystemTime(NOW + 15 * 60 * 60_000); // the computer slept
  await meets(a);
  expect(a.calendar!.bad()).toBe(false);
  h.link = () => null;
  for (let i = 0; i < 6; i++) { vi.setSystemTime(Date.now() + 10 * 60_000); await meets(a); } // no network for an hour
  h.link = () => dead;
  await meets(a);
  expect(a.calendar!.bad()).toBe(false);
  for (let i = 0; i < 6; i++) { h.link = () => (i > 0 && i < 4 ? { value: null, why: '503' } : dead); vi.setSystemTime(Date.now() + 10 * 60_000); await meets(a); }
  expect(a.calendar!.bad()).toBe(true); // its own trouble in between is an answer too
});

test('another address of the same mailbox keeps its calendar; one put in place of another mailbox keeps that one\'s letters', async () => {
  const { m, gmail } = await byImap();
  await save({ ...GM, password: '', user: 'mw@gmail.com', ical: CAL }); // a slip in the address
  await save({ ...GM, password: '', ical: '' }, m.accounts()[0]!.id);
  expect([listed(), onDisk()[0].user, onDisk()[0].ical.startsWith('https://'), h.links.length]).toEqual([[[false, true, true]], 'me@gmail.com', true, 1]);
  await save(GM, m.accounts()[0]!.id);
  expect(listed()).toEqual([[true, true, true]]); // the letters with another address: not a word lost
  await save({ ...GM, password: '', user: 'other@gmail.com', ical: CAL });
  const n = gmail.sockets.length;
  await save({ ...GM, password: '', ical: '' }, m.accounts()[1]!.id); // the second one becomes the first one's address
  expect([listed(), onDisk()[0].password, gmail.sockets.length - n]).toEqual([[[true, true, true]], 'abcdefghijklmnop', 0]);
  // of two calendars the one being changed stays; one of another kind takes no link along
  await save({ ...GM, password: '', user: 'third@gmail.com', ical: CAL.replace('0123', '4567') });
  await save({ ...GM, password: '', ical: '' }, m.accounts()[1]!.id);
  expect([listed(), onDisk()[0].ical.includes('4567')]).toEqual([[[true, true, true]], true]);
  await save({ ...OTHER, ical: '' }, m.accounts()[0]!.id);
  expect(listed()).toEqual([[true, false, false]]);
});

test('whoever listens is told whether a mailbox is gone: removed, or another in its place; not of one added or saved again', async () => {
  const { m } = await byImap(), gone: boolean[] = [];
  h.changes = [];
  m.onChange(g => { gone.push(g); });
  await save(GM);
  await save(GM, m.accounts()[0]!.id);
  await save({ ...OTHER, password: '', server: '', ical: CAL });
  expect(gone).toEqual([false, false, false]);
  await save({ ...GM, password: '', user: 'you@gmail.com', ical: CAL }, m.accounts()[1]!.id);
  await h.handlers['mail:remove']!({ sender: h.sender }, m.accounts()[0]!.id);
  expect([gone, h.changes.length]).toEqual([[false, false, false, true, true], 5]); // the first one who listens is still told
});
