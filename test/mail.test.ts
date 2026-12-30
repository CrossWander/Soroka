// The mail's calendar (src/mail.ts) and one mailbox's login (src/accounts.ts): kept encrypted, checked against the mail before it is
// saved, and every EWS request signed with it — answered once per request and only for the mail's own host. Several mailboxes: the
// calendars at the end, the logins in test/accounts.test.ts. Made-up address and login only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';

type Info = { isProxy: boolean; host: string; scheme?: string };
const h = vi.hoisted(() => ({ links: 0, big: false, reqs: [] as any[], answer: (_r: any): unknown => undefined, crypt: true, logs: [] as string[],
  handlers: {} as Record<string, (...a: any[]) => any>, dir: '', sender: {}, toasts: [] as any[], dings: [] as boolean[], shown: [] as unknown[][], idle: 'active',
  link: (() => null) as () => unknown, started: [] as any[], ringUp: false, ring: null as object | null, inMeeting: '', callStart: 0, session: [] as string[], stuck: false, list: [] as any[], opened: [] as string[], pages: [] as string[] }));
vi.mock('electron', () => {
  class Req {
    headers: Record<string, string> = {}; body = ''; on_: Record<string, (...a: any[]) => void> = {}; aborted = false; logins: unknown[][] = [];
    constructor(public opts: any) { h.reqs.push(this); }
    setHeader(k: string, v: string) { this.headers[k] = v; }
    on(ev: string, fn: (...a: any[]) => void) { this.on_[ev] = fn; return this; }
    write(b: string) { this.body += b; }
    end() { queueMicrotask(() => void h.answer(this)); }
    abort() { this.aborted = true; }
    login(info: Info) { return new Promise(r => this.on_.login(info, (...a: unknown[]) => { this.logins.push(a); r(a); })); }
    respond(status: number, text: string) {
      const hs: Record<string, (...a: any[]) => void> = {}, res = { statusCode: status, on(ev: string, fn: (...a: any[]) => void) { hs[ev] = fn; return res; } };
      this.on_.response(res); hs.data?.(Buffer.from(text)); hs.end?.();
    }
  }
  const ses = { clearAuthCache: async () => { h.session.push('login forgotten'); if (h.stuck) await new Promise(() => {}); }, closeAllConnections: async () => { h.session.push('connections closed'); } };
  return { net: { request: (o: any) => (h.session.push('request'), new Req(o)) }, session: { fromPartition: (p: string) => (/^mail-\d+$/.test(p) ? ses : null) }, shell: { openExternal: async (u: string) => { h.opened.push(u); } }, powerMonitor: { getSystemIdleState: () => h.idle },
    safeStorage: { isEncryptionAvailable: () => h.crypt, encryptString: (s: string) => Buffer.from(`enc:${s}`), decryptString: (b: Buffer) => b.toString().slice(4) } };
});
vi.mock('../src/base', () => ({ file: (n: string) => path.join(h.dir, n), log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message,
  handle: (c: string, fn: (...a: any[]) => any) => { h.handlers[c] = fn; },
  readJson: (n: string, d: object) => { try { return { ...d, ...JSON.parse(fs.readFileSync(path.join(h.dir, n), 'utf8')) }; } catch { return { ...d }; } },
  writeJson: (n: string, v: unknown) => fs.writeFileSync(path.join(h.dir, n), JSON.stringify(v)) }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { n: number }) => (p ? `${k} ${p.n}` : k) }));
vi.mock('../src/panel', () => ({ settingsView: { webContents: h.sender }, settingsPage: 'settings', showSettings: (...a: unknown[]) => { h.shown.push(a); }, toPanel: (e: string) => { h.pages.push(e); } }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => { h.toasts.push(o); }, ding: (important: boolean) => { h.dings.push(important); } }));
vi.mock('../src/filters', () => ({ quiet: () => false, screenBusy: () => false }));
vi.mock('../src/notices', () => ({ keep: (n: unknown) => { h.list.push(n); }, dropNotices: () => { h.list.push(fs.existsSync(path.join(h.dir, 'mail-login.bin')) ? 'logins changed' : 'no mail'); } })); // its list
// one of these mailboxes has letters over IMAP, and nobody here asks for them; a calendar by a link beside them where the test gives one
vi.mock('../src/icalLink', () => ({ linkUrl: String, icalLink: () => ({ meetings: async () => { h.links++; return h.link(); }, big: () => h.big }) }));
vi.mock('../src/imap', () => ({ imapHost: () => 'imap.example.test', imap: () => ({ page: '', check: async () => ({ value: '0/0', why: 'OK' }), counts: () => { throw new Error('asked'); } }) }));
vi.mock('../src/calls', () => ({ mailMeetingCard: (m: unknown) => { if (!h.ringUp) h.started.push(m); return !h.ringUp; }, inMeeting: (s: string) => !!s && s === h.inMeeting,
  callStart: () => h.callStart, get ring() { return h.ring; } }));
h.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soroka-mail-test-'));
afterAll(() => fs.rmSync(h.dir, { recursive: true, force: true }));
// the app started, with the one mailbox most of these tests have by the names its questions go by here
async function opened() {
  const m = await import('../src/mail'), { accounts, mailOn } = await import('../src/accounts'), one = () => accounts()[0];
  type Ask = NonNullable<NonNullable<ReturnType<typeof one>>['letters']>['ask'];
  return { ...m, accounts, mailOn, ask: ((q: Parameters<Ask>[0]) => one()?.letters!.ask(q) ?? Promise.resolve(null)) as Ask, mailBad: () => !!one()?.letters!.bad(), mailRefused: () => !!one()?.letters!.refused(), mailBack: () => one()!.calendar!.backAt,
    mailSite: () => (one() ? { url: one()!.page, savedAt: one()!.id } : null), mailWeek: () => m.mailWeek(one()?.id ?? 0), readMail: async () => { if (one()) await m.readMail(one()!); } };
}
const mail = await opened();

const LOGIN = { url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', password: 'Secr3t!' };
const OK = '<s:Envelope><s:Body><m:FindItemResponseMessage ResponseClass="Success"><t:Items></t:Items></m:FindItemResponseMessage></s:Body></s:Envelope>';
const HOST = { isProxy: false, host: 'mail.example.test', scheme: 'ntlm' };
// the one mailbox changed; '' removes it
const save = (v: object | '', sender: unknown = h.sender) => { const id = h.handlers['mail:login']()[0]?.id; return v ? h.handlers['mail:loginSet']({ sender }, { kind: 'exchange', ...v }, id) : h.handlers['mail:remove']({ sender }, id); };
const saved = () => { try { return JSON.parse(fs.readFileSync(path.join(h.dir, 'mail-login.bin'), 'utf8').slice(4))[0]; } catch { return null; } };

test('saved only once the mail took it: encrypted, the request to EWS on the mail\'s host, in a session of its own', async () => {
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save(LOGIN);
  const r = h.reqs.at(-1);
  expect(r.opts).toMatchObject({ method: 'POST', url: 'https://mail.example.test/EWS/Exchange.asmx', redirect: 'error', partition: expect.stringMatching(/^mail-/) });
  expect(r.headers['Content-Type']).toBe('text/xml; charset=utf-8');
  expect(r.body).toContain('<m:CalendarView');
  expect(r.logins).toEqual([['EXAMPLE\\user', 'Secr3t!']]);
  expect(saved()).toEqual({ ...LOGIN, kind: 'exchange', since: expect.any(Number) });
  expect(await h.handlers['mail:login']()).toMatchObject([{ url: LOGIN.url, user: 'EXAMPLE\\user', host: 'mail.example.test', bad: false }]);
  h.answer = async r => { await r.login(HOST); r.respond(200, 'answer'); };
  expect(await mail.ask(b => b.counts())).toEqual({ value: null, why: '200', signIn: 'taken' }); // later requests signed with the saved login
  expect(h.reqs.at(-1).body).toContain('<m:GetFolder>');
});

test('one answer to the login per request; none to a proxy or another host: a refused password is never sent again', async () => {
  h.answer = async r => { await r.login(HOST); await r.login(HOST); r.respond(401, ''); };
  await expect(save({ ...LOGIN, password: 'wrong' })).rejects.toThrow('set.mailRefused');
  expect(h.reqs.at(-1).logins).toEqual([['EXAMPLE\\user', 'wrong'], []]);
  expect(saved()).toMatchObject(LOGIN); // the one saved before stays
  h.answer = async r => { await r.login({ isProxy: true, host: 'mail.example.test' }); await r.login({ isProxy: false, host: 'other.example.test' }); r.respond(401, ''); };
  await mail.ask(b => b.counts());
  expect(h.reqs.at(-1).logins).toEqual([[], []]);
});

test('not saved: no answer in 15 s (no VPN), no encryption, another page', async () => {
  await save('');
  vi.useFakeTimers();
  h.answer = () => {};
  const p = save(LOGIN);
  const failed = expect(p).rejects.toThrow('set.mailAway');
  await vi.advanceTimersByTimeAsync(15_000);
  await failed;
  expect(h.reqs.at(-1).aborted).toBe(true);
  vi.useRealTimers();
  h.crypt = false;
  const n = h.reqs.length;
  await expect(save(LOGIN)).rejects.toThrow('set.mailNoCrypt');
  h.crypt = true;
  await save(LOGIN, { other: true });
  expect([h.reqs.length, saved()]).toEqual([n, null]);
  expect(await mail.ask(b => b.counts())).toBeNull(); // nothing saved: nothing sent
  expect(h.reqs.length).toBe(n);
});

test('not saved: the server answers, but gives no calendar; the login before stays', async () => {
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save(LOGIN);
  h.logs.length = 0;
  for (const [status, text] of [[200, '<html>sign in</html>'], [503, OK]] as const) {
    h.answer = async r => { await r.login(HOST); r.respond(status, text); };
    await expect(save({ ...LOGIN, user: 'EXAMPLE\\other' })).rejects.toThrow('set.mailAway');
  }
  expect([saved().user, h.logs]).toEqual([LOGIN.user, ['mail: not reachable (200)', 'mail: not reachable (503)']]);
});

test('removed: no login; the log never names the login, the password or the address', async () => {
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save(LOGIN);
  const on = mail.mailOn(); // ✉ in the title bar by it
  await save('');
  expect([on, mail.mailOn()]).toEqual([true, false]);
  expect([saved(), await h.handlers['mail:login']()]).toEqual([null, []]);
  expect(h.logs.join('\n')).not.toMatch(/EXAMPLE|Secr3t|wrong|example\.test/);
  expect(h.logs).toContain('mail: login saved');
  expect(h.logs).toContain('mail: login removed');
});

// ---------- the calendar read and kept ----------
type M = { id: string; key?: string; subject?: string; start?: string; end?: string; place?: string; cancelled?: boolean; response?: string };
const TEAMS = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_AbC%40thread.v2/0';
const item = (m: M, more: string) => `<t:CalendarItem><t:ItemId Id="${m.id}" ChangeKey="${m.key ?? 'K1'}"/>${more}</t:CalendarItem>`;
const success = (x: string) => `<s:Envelope><s:Body><m:ResponseMessage ResponseClass="Success">${x}</m:ResponseMessage></s:Body></s:Envelope>`;
// the mail: its calendar, and the links in its meetings' bodies
const has = (list: M[], links: Record<string, string> = {}) => async (r: any) => {
  await r.login({ ...HOST, host: new URL(r.opts.url).hostname });
  r.respond(200, r.body.includes('<m:FindItem')
    ? success(list.map(m => item(m, `<t:Subject>${m.subject ?? 'Звіт'}</t:Subject><t:Start>${m.start ?? '2026-12-23T12:00:00Z'}</t:Start><t:End>${m.end ?? '2026-12-23T12:30:00Z'}</t:End><t:Location>${m.place ?? ''}</t:Location><t:MyResponseType>${m.response ?? ''}</t:MyResponseType><t:IsCancelled>${!!m.cancelled}</t:IsCancelled>`)).join(''))
    : success(list.filter(m => r.body.includes(`Id="${m.id}"`)).map(m => item(m, `<t:Body BodyType="HTML">${links[m.id] ?? 'Кімната 5'}</t:Body>`)).join('')));
};
const mailHas = (list: M[], links: Record<string, string>) => { h.answer = has(list, links); };
// what it was asked, in order
const asked = (from: number) => h.reqs.slice(from).map(r => (r.body.includes('<m:FindItem') ? 'calendar'
  : `bodies ${[...r.body.matchAll(/ItemId Id="(\w+)"/g)].map((m: string[]) => m[1]).join(' ')}`));
const what = (r: { body: string }) => (r.body.includes('<m:GetFolder>') ? 'counts' : r.body.includes('Id="inbox"') ? 'letters' : 'meetings');
const BROKEN = '&#x110000;'; // no such character: the parser throws
const weeks = () => JSON.parse(fs.readFileSync(path.join(h.dir, 'mail-meetings.bin'), 'utf8').replace(/^enc:/, '')); // decrypted
const kept = (i = 0) => { try { return Object.values<any>(weeks())[i]; } catch { return null; } };
async function signedIn() { h.answer = async r => { await r.login(HOST); r.respond(200, OK); }; await save(LOGIN); }

test('today and the week after read, each body once: again only for a new meeting or a changed one', async () => {
  await signedIn();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) });
  mailHas([{ id: 'A' }, { id: 'B' }], { A: TEAMS });
  let n = h.reqs.length;
  await mail.readMail();
  expect(h.reqs[n].body).toContain(`StartDate="${new Date(2026, 11, 23).toISOString()}" EndDate="${new Date(2026, 11, 31).toISOString()}"`);
  expect(asked(n)).toEqual(['calendar', 'bodies A B']);
  expect(mail.mailMeetings().map(m => [m.id, m.link])).toEqual([['A', TEAMS], ['B', '']]);
  expect(kept().meetings).toEqual(mail.mailMeetings());
  n = h.reqs.length;
  await mail.readMail();
  expect(asked(n)).toEqual(['calendar']); // the same ones: no body asked
  mailHas([{ id: 'A' }, { id: 'B', key: 'K2' }, { id: 'C' }], { A: TEAMS, B: TEAMS });
  n = h.reqs.length;
  await mail.readMail();
  expect(asked(n)).toEqual(['calendar', 'bodies B C']);
  expect(mail.mailMeetings().map(m => [m.id, m.link])).toEqual([['A', TEAMS], ['B', TEAMS], ['C', '']]);
  expect(h.logs).toContain('mail: 3 meetings, 2 with a link');
  vi.useRealTimers();
});

test('a read that failed changes nothing; bodies not read: the meetings kept, their links asked again', async () => {
  const before = mail.mailMeetings(), file = kept();
  for (const [status, text] of [[500, 'fault'], [200, 'not EWS']] as const) {
    h.answer = r => { r.respond(status, text); };
    await mail.readMail();
  }
  h.answer = r => { r.on_.error(new Error('net::ERR_NAME_NOT_RESOLVED')); };
  await mail.readMail();
  expect([mail.mailMeetings(), kept()]).toEqual([before, file]);
  mailHas([{ id: 'D' }], { D: TEAMS });
  const works = h.answer;
  h.answer = r => (r.body.includes('<m:GetItem') ? r.respond(500, '') : works(r));
  await mail.readMail();
  expect(mail.mailMeetings().map(m => [m.id, m.link])).toEqual([['D', undefined]]);
  h.answer = works;
  await mail.readMail();
  expect(mail.mailMeetings()[0].link).toBe(TEAMS);
  // edited, and its body not read: Join keeps the link it had, and the body is asked for again
  mailHas([{ id: 'D', key: 'K2', subject: 'Інша тема' }], { D: `${TEAMS}?new` });
  const edited = h.answer;
  h.answer = r => (r.body.includes('<m:GetItem') ? r.respond(500, '') : edited(r));
  await mail.readMail();
  expect(mail.mailMeetings().map(m => [m.subject, m.link])).toEqual([['Інша тема', TEAMS]]);
  h.answer = edited;
  await mail.readMail();
  expect(mail.mailMeetings()[0].link).toBe(`${TEAMS}?new`);
  h.answer = works;
  await mail.readMail();
});

test('kept over a restart: there before any read', async () => {
  vi.resetModules();
  const again = await opened();
  expect(again.mailMeetings().map(m => m.id)).toEqual(['D']);
});

test('read at the start, then every 2 minutes, a minute after one that did not work (the VPN came up)', async () => {
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) });
  const n = h.reqs.length, count = () => asked(n).filter(a => a === 'calendar').length;
  h.answer = r => { r.on_.error(new Error('off')); };
  m.startMail();
  await vi.advanceTimersByTimeAsync(0);
  expect(count()).toBe(1);
  mailHas([{ id: 'D' }], { D: TEAMS });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(count()).toBe(2);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(count()).toBe(2);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(count()).toBe(3);
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(count()).toBe(13);
  vi.useRealTimers();
});

test('the password refused twice: no more requests, a card a day while the user is there, till a login is saved again', async () => {
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) });
  h.answer = async r => { await r.login(HOST); r.respond(401, ''); };
  h.idle = 'idle';
  const n = h.reqs.length, told = () => h.toasts.filter(o => o.title === 'mail.refused'); // the kept meeting's own card comes too
  h.toasts.length = 0;
  m.startMail();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect([m.mailBad(), h.reqs.length - n]).toEqual([false, 1]);
  await vi.advanceTimersByTimeAsync(6 * 60_000);
  expect([m.mailBad(), h.reqs.length - n, told().length]).toEqual([true, 2, 0]); // away: the card waits for the user
  h.idle = 'active';
  await vi.advanceTimersByTimeAsync(3 * 60 * 60_000);
  expect([h.reqs.length - n, told().length]).toEqual([2, 1]);
  expect(told()[0]).toMatchObject({ title: 'mail.refused', tone: 'error', long: true, actions: [{ label: 'mail.toSettings' }] });
  told()[0].actions[0].run();
  expect(h.shown).toEqual([['settings', 'mail']]);
  await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
  expect([h.reqs.length - n, told().length]).toEqual([2, 2]);
  expect(m.mailMeetings().length).toBe(1); // what was read before still reminds
  mailHas([{ id: 'E' }], {});
  await save(LOGIN);
  await vi.advanceTimersByTimeAsync(60_000);
  expect([m.mailBad(), m.mailMeetings().map(x => x.id)]).toEqual([false, ['E']]);
  vi.useRealTimers();
});

// A server's or a domain controller's own trouble answers 401 too: one such stopped the mail till a restart
test('one refusal alone: nothing sent for 10 minutes, then once more; taken, all goes on, without a card', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: at(8, 0) });
  Object.assign(h, { toasts: [], idle: 'active' });
  h.logs.length = 0;
  const no = async (r: any) => { await r.login(HOST); r.respond(401, ''); }, away = (r: any) => { r.on_.error(new Error('off')); };
  const n = h.reqs.length, sent = () => h.reqs.length - n;
  h.answer = no;
  m.startMail();
  await vi.advanceTimersByTimeAsync(9 * 60_000);
  expect([sent(), await m.ask(b => b.letters(new Date(0))), sent()]).toEqual([1, null, 1]); // nor the letters
  expect([m.mailBad(), m.mailRefused()]).toEqual([false, true]); // the calendar says why it is not read
  h.answer = away; // no VPN when its time comes: that was not the second try
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(m.mailRefused()).toBe(false);
  mailHas([{ id: 'R' }], {});
  await vi.advanceTimersByTimeAsync(60_000);
  expect([m.mailBad(), m.mailMeetings().map(x => x.id)]).toEqual([false, ['R']]);
  expect(h.logs.filter(l => l !== 'mail: a meeting soon, its card')).toEqual(['mail: sign-in refused, once more in 10 minutes', 'mail: not reachable', 'mail: meetings changed: 1 new, 1 gone', 'mail: 1 meetings, 0 with a link']);
  h.answer = no; // another day's refusal has a second try of its own
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(m.mailBad()).toBe(false);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([m.mailBad(), h.toasts.filter(o => o.title === 'mail.refused').length]).toEqual([true, 1]);
  vi.useRealTimers();
});

test('the server ailing between two refusals: they still count as two, not as a new first one each time', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: at(8, 0) });
  const n = h.reqs.length, answers = (status: number) => { h.answer = async (r: any) => { await r.login(HOST); r.respond(status, ''); }; };
  answers(401);
  await m.ask(b => b.counts());
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  answers(503);
  expect((await m.ask(b => b.counts()))?.why).toBe('503');
  answers(401);
  await m.ask(b => b.counts());
  expect([m.mailBad(), h.reqs.length - n]).toEqual([true, 3]);
  vi.useRealTimers();
});

test('an error of the server\'s own in a 200: the login was taken, the refusal before it forgotten', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: at(8, 0) });
  h.logs.length = 0;
  const answers = (status: number, text = '') => { h.answer = async (r: any) => { await r.login(HOST); r.respond(status, text); }; };
  answers(401);
  await m.ask(b => b.counts());
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  answers(200, OK.replace('"Success"', '"Error"'));
  await m.readMail();
  answers(401);
  await m.ask(b => b.counts());
  expect([m.mailBad(), m.mailRefused()]).toEqual([false, true]); // a first refusal again
  expect(h.logs).toContain('mail: calendar not read (200)');
  vi.useRealTimers();
});

test('an answer that cannot be read: no value, though the login was taken; the next question goes', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: at(8, 0) });
  h.logs.length = 0;
  const refuses = () => { h.answer = async (r: any) => { await r.login(HOST); r.respond(401, ''); }; };
  refuses();
  await m.ask(b => b.counts());
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  mailHas([{ id: 'A', subject: BROKEN }], {});
  await m.readMail();
  refuses();
  await m.ask(b => b.counts());
  expect([m.mailBad(), m.mailRefused()]).toEqual([false, true]); // a first refusal again
  expect(h.logs).toContain('mail: calendar not read (200)');
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  mailHas([{ id: 'A' }], {});
  await m.readMail();
  expect(m.mailMeetings().map(x => x.id)).toEqual(['A']);
  vi.useRealTimers();
});

test('for the calendar: the kept week with its days and when it was read, over a restart too', async () => {
  await signedIn();
  vi.resetModules();
  let m = await opened();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0), toFake: ['Date'] });
  mailHas([{ id: 'W' }], {});
  await m.readMail();
  const week = { meetings: [{ id: 'W' }], at: new Date(2026, 11, 23, 10, 0).getTime(), from: new Date(2026, 11, 23).getTime(), until: new Date(2026, 11, 31).getTime() };
  expect(m.mailWeek()).toMatchObject(week);
  vi.resetModules();
  m = await opened();
  expect(m.mailWeek()).toMatchObject(week);
  vi.useRealTimers();
});
test('the calendar on screen is told: the mail answers after it did not, another login; another mailbox takes the kept week with it', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0), toFake: ['Date'] });
  mailHas([{ id: 'W' }], {});
  await m.readMail();
  h.pages = [];
  await m.readMail();
  expect(h.pages).toEqual([]); // nothing was wrong
  h.answer = r => { r.on_.error(new Error('off')); };
  await m.readMail();
  vi.setSystemTime(new Date(2026, 11, 23, 10, 5));
  mailHas([{ id: 'W' }], {});
  await m.readMail();
  expect([h.pages, m.mailBack()]).toEqual([['calendar'], Date.now()]);
  await save({ ...LOGIN, password: 'N3w!' });
  expect([h.pages.length, m.mailMeetings().length]).toEqual([2, 1]);
  await save({ ...LOGIN, user: 'EXAMPLE\\other' });
  expect([h.pages.length, m.mailMeetings(), kept(), m.mailWeek().until]).toEqual([3, [], null, 0]);
  vi.useRealTimers();
});
test('the login removed: its meetings go too, and an answer on its way adds none back', async () => {
  vi.resetModules();
  const m = await opened();
  mailHas([{ id: 'F' }], {});
  const works = h.answer;
  h.answer = async r => { await save(''); await works(r); };
  h.list = [];
  await m.readMail();
  expect(h.list).toEqual(['no mail']); // its letters and meetings leave the list with it, the login gone by then
  expect([m.mailMeetings(), kept(), m.mailBad()]).toEqual([[], null, false]);
  expect(h.logs.join('\n')).not.toMatch(/EXAMPLE|Secr3t|example\.test|Звіт|meetup-join/);
});

// ---------- the reminders ----------
test('15 minutes before: one short card with the subject and the time, no buttons, with the sound; also from the kept ones, without the VPN', async () => {
  await signedIn();
  vi.resetModules();
  let m = await opened();
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 9, 59) });
  const iso = (hour: number, min: number) => new Date(2026, 11, 23, hour, min).toISOString();
  mailHas([{ id: 'A', subject: 'Звіт', start: iso(10, 15), end: iso(10, 45) }, { id: 'B', subject: '', start: iso(12, 0), end: iso(13, 0) }], { A: TEAMS });
  h.toasts.length = 0; h.dings.length = 0;
  m.startMail();
  await vi.advanceTimersByTimeAsync(59_000);
  expect(h.toasts).toEqual([]);
  await vi.advanceTimersByTimeAsync(31_000);
  expect(h.toasts).toEqual([{ title: 'Звіт', message: '10:15–10:45 · mail.soon 15', long: true, first: true }]);
  expect(h.dings).toEqual([true]);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(h.toasts.length).toBe(1);
  vi.clearAllTimers();
  // started again with no VPN, 12:00 near: from the file, the minutes left rounded up; a meeting with no subject named so
  vi.setSystemTime(new Date(2026, 11, 23, 11, 52, 20));
  h.answer = r => { r.on_.error(new Error('off')); };
  vi.resetModules();
  m = await opened();
  m.startMail();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.toasts.slice(1)).toEqual([{ title: 'mail.meeting', message: '12:00–13:00 · mail.soon 8', long: true, first: true }]);
  vi.useRealTimers();
});

const at = (hour: number, min: number, s = 0) => new Date(2026, 11, 23, hour, min, s);
// Soroka started afresh at that time, the mail read
async function startedAt(when: Date) {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: when });
  return m;
}
test('at the start: the card with its time, place and link; again each 30 s while a ring is up, then once', async () => {
  const m = await startedAt(at(9, 59));
  mailHas([{ id: 'A', subject: 'Звіт', start: at(10, 0).toISOString(), end: at(10, 30).toISOString(), place: 'Кімната 5' },
    { id: 'B', subject: '', start: at(10, 0).toISOString(), end: at(11, 0).toISOString() }], { A: TEAMS });
  Object.assign(h, { started: [], ringUp: true });
  m.startMail();
  await vi.advanceTimersByTimeAsync(3 * 60_000);
  expect(h.started).toEqual([]);
  h.ringUp = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.started).toEqual([
    { title: 'Звіт', line: '10:00–10:30 · Кімната 5', link: TEAMS, chat: '19:meeting_AbC@thread.v2', start: at(10, 0).getTime() },
    { title: 'mail.meeting', line: '10:00–11:00', link: '', chat: '', start: at(10, 0).getTime() }]);
  vi.useRealTimers();
});
test('the meeting the user is in already: neither card, nor after they leave it once begun', async () => {
  const m = await startedAt(at(9, 50));
  mailHas([{ id: 'A', subject: 'Звіт', start: at(10, 0).toISOString(), end: at(10, 30).toISOString() }], {});
  Object.assign(h, { started: [], toasts: [], inMeeting: 'Звіт', callStart: at(9, 49).getTime() });
  m.startMail();
  await vi.advanceTimersByTimeAsync(12 * 60_000);
  h.inMeeting = '';
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([h.toasts, h.started]).toEqual([[], []]);
  vi.useRealTimers();
});
// The calendar is read every 2 minutes: one cancelled between two reads must not remind (the user's «главное», 2026-12-23)
test('cancelled since the last read: read again before a card, no card; with no VPN, or an answer that cannot be read, the kept ones still remind', async () => {
  const m = await startedAt(at(9, 40));
  const A = { id: 'A', subject: 'Звіт', start: at(10, 0).toISOString(), end: at(10, 30).toISOString() };
  mailHas([A], {});
  Object.assign(h, { started: [], toasts: [] });
  m.startMail();
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  mailHas([{ ...A, key: 'K2', cancelled: true }], {});
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect([h.toasts, h.started]).toEqual([[], []]);
  vi.clearAllTimers();
  // started again a moment before the meeting: the read on its way is waited for, not the kept list shown
  fs.writeFileSync(path.join(h.dir, 'mail-meetings.json'), JSON.stringify({ meetings: [{ ...m.mailMeetings()[0], cancelled: false }] }));
  vi.setSystemTime(at(9, 58));
  vi.resetModules();
  (await opened()).startMail();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect([h.toasts, h.started]).toEqual([[], []]);
  for (const mail of [() => { h.answer = () => {}; }, () => mailHas([{ ...A, subject: BROKEN }], {})]) { // no VPN: no answer at all; one that cannot be read
    vi.clearAllTimers();
    Object.assign(h, { started: [], toasts: [] });
    mail();
    fs.writeFileSync(path.join(h.dir, 'mail-meetings.json'), JSON.stringify({ meetings: [{ ...m.mailMeetings()[0], cancelled: false }] }));
    vi.setSystemTime(at(9, 58));
    vi.resetModules();
    (await opened()).startMail();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect([h.toasts.length, h.started.length]).toEqual([1, 1]);
  }
  vi.useRealTimers();
});

// 2026-12-23 review: told apart by the subject alone, the second of two alike had neither card
test('in a call of the same name, but not that meeting: its start card once the call is over; left early: both', async () => {
  let m = await startedAt(at(9, 50));
  mailHas([{ id: 'A', subject: 'Співбесіда', start: at(10, 0).toISOString(), end: at(11, 0).toISOString() }], {});
  Object.assign(h, { started: [], toasts: [], inMeeting: 'Співбесіда', callStart: at(9, 0).getTime() });
  m.startMail();
  await vi.advanceTimersByTimeAsync(12 * 60_000);
  expect([h.toasts, h.started]).toEqual([[], []]);
  h.inMeeting = '';
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.started.map(s => s.title)).toEqual(['Співбесіда']);
  vi.clearAllTimers();
  vi.useRealTimers();
  m = await startedAt(at(9, 50)); // this one opened early and left before its start
  mailHas([{ id: 'A', subject: 'Співбесіда', start: at(10, 0).toISOString(), end: at(11, 0).toISOString() }], {});
  Object.assign(h, { started: [], toasts: [], inMeeting: 'Співбесіда', callStart: at(9, 49).getTime() });
  m.startMail();
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  h.inMeeting = '';
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([h.toasts.length, h.started.length]).toEqual([1, 1]);
  vi.useRealTimers();
});
// Both start cards end 10 minutes in: the first left untouched, the second never came and nothing said so
test('two meetings at once: the second told of in a short card at once, its own after the first', async () => {
  const m = await startedAt(at(9, 59));
  mailHas([{ id: 'A', subject: 'Перша', start: at(10, 0).toISOString(), end: at(10, 30).toISOString(), place: 'Кімната 5' }], {});
  Object.assign(h, { started: [], toasts: [], ringUp: true, ring: { now: true } });
  m.startMail();
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  expect(h.toasts.filter(o => o.message.startsWith('mail.now'))).toEqual([{ title: 'Перша', message: 'mail.now · 10:00–10:30 · Кімната 5', long: true, first: true }]);
  Object.assign(h, { ringUp: false, ring: null });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.started.length).toBe(1);
  vi.useRealTimers();
});
test('the link in the place, where the body has none; the card does not spell it out', async () => {
  const m = await startedAt(at(9, 59));
  mailHas([{ id: 'A', subject: 'Звіт', start: at(10, 0).toISOString(), end: at(10, 30).toISOString(), place: 'Кімната 5; https://us02web.zoom.us/j/1?pwd=x' }], {});
  Object.assign(h, { started: [] });
  m.startMail();
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect(h.started[0]).toMatchObject({ line: '10:00–10:30 · Кімната 5', link: 'https://us02web.zoom.us/j/1?pwd=x' });
  vi.useRealTimers();
});
// Friday's read must remind on Monday with no VPN; past what was read, silence looked like «no meetings»
test('read a week ahead; past what was read with the mail away 10 minutes: a card a day says so', async () => {
  const m = await startedAt(at(17, 0));
  const monday = new Date(2026, 11, 28, 10, 0);
  mailHas([{ id: 'A', subject: 'Звіт', start: monday.toISOString(), end: new Date(2026, 11, 28, 10, 30).toISOString() }], {});
  m.startMail();
  await vi.advanceTimersByTimeAsync(0);
  vi.clearAllTimers();
  h.answer = r => { r.on_.error(new Error('off')); };
  vi.setSystemTime(new Date(2026, 11, 28, 9, 40));
  vi.resetModules();
  Object.assign(h, { started: [], toasts: [], idle: 'active' });
  (await opened()).startMail();
  await vi.advanceTimersByTimeAsync(25 * 60_000);
  expect([h.toasts.map(o => o.title), h.started.map(s => s.title)]).toEqual([['Звіт'], ['Звіт']]);
  vi.clearAllTimers();
  vi.setSystemTime(new Date(2027, 0, 4, 9, 0)); // the week read is over
  vi.resetModules();
  h.toasts = [];
  (await opened()).startMail();
  await vi.advanceTimersByTimeAsync(8 * 60_000);
  expect(h.toasts).toEqual([]); // the VPN may be on its way
  await vi.advanceTimersByTimeAsync(5 * 60 * 60_000);
  expect(h.toasts.map(o => o.title)).toEqual(['mail.notRead']);
  vi.useRealTimers();
});
test('the saved login no longer readable (Windows\' key changed): said as a refused one, nothing asked', async () => {
  fs.writeFileSync(path.join(h.dir, 'mail-login.bin'), 'enc:garbage');
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: at(8, 0) });
  Object.assign(h, { toasts: [], idle: 'active' });
  const n = h.reqs.length;
  m.startMail();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect([h.toasts.map(o => o.title), h.reqs.length - n]).toEqual([['mail.refused'], 0]);
  vi.useRealTimers();
});
test('the connection lost in the middle of an answer: no answer, not an error of the app', async () => {
  await signedIn();
  h.answer = async r => {
    await r.login(HOST);
    const hs: Record<string, (...a: any[]) => void> = {}, res = { statusCode: 200, on(ev: string, fn: (...a: any[]) => void) { hs[ev] = fn; return res; } };
    r.on_.response(res);
    hs.data(Buffer.from('<s:Env'));
    hs.error(new Error('net::ERR_CONNECTION_RESET'));
  };
  expect(await mail.ask(b => b.counts())).toBeNull();
});
// Chromium sends a login it knows by itself (tried 2026-12-23 on a made-up server): a new wrong password was taken as right
// by the old one's word, and after a password change the old one was refused twice
test('each request forgets the login Chromium kept; a login being saved closes the old one\'s connections too', async () => {
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  h.session.length = 0;
  await save(LOGIN);
  await mail.ask(b => b.counts());
  expect(h.session).toEqual(['connections closed', 'login forgotten', 'request', 'login forgotten', 'request']);
  expect(await h.handlers['mail:login']()).toMatchObject([{ url: 'https://mail.example.test/owa/' }]); // the settings fill it in for a change
});

// The calendar and the letters ask in the same minute: a refused password goes once for both (repeats could lock the account)
test('one request at a time: the password refused to one is not sent by the next', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  vi.useFakeTimers({ now: at(8, 0) });
  Object.assign(h, { toasts: [], idle: 'active' });
  h.answer = async r => { await r.login(HOST); r.respond(401, ''); };
  const n = h.reqs.length, both = () => Promise.all([m.readMail(), m.ask(b => b.letters(new Date(0)))]);
  expect([(await both())[1], h.reqs.length - n, m.mailBad(), h.toasts]).toEqual([null, 1, false, []]);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([(await both())[1], h.reqs.length - n, m.mailBad(), h.toasts.map(o => o.title)]).toEqual([null, 2, true, ['mail.refused']]);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([(await both())[1], h.reqs.length - n]).toEqual([null, 2]);
  vi.useRealTimers();
});
// Chromium not answering at all: the letters and every meeting's reminder waited for it until a restart
test('a request that never settles is given up after 15 s: the next one goes', async () => {
  await signedIn();
  vi.useFakeTimers();
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  h.stuck = true;
  const n = h.reqs.length, one = mail.ask(b => b.counts()), two = mail.ask(b => b.letters(new Date(0)));
  await vi.advanceTimersByTimeAsync(14_000);
  h.stuck = false;
  await vi.advanceTimersByTimeAsync(2_000);
  expect([await one, (await two)?.why, h.reqs.slice(n).map(what)]).toEqual([null, '200', ['letters']]);
  vi.useRealTimers();
});
test('a request that waited its turn while another login was saved is not sent with that one', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  let go = () => {};
  const held = new Promise<void>(r => { go = r; });
  h.answer = async r => { await r.login(HOST); if (what(r) === 'counts') await held; r.respond(200, OK); };
  const n = h.reqs.length, one = m.ask(b => b.counts()), two = m.ask(b => b.letters(new Date(0)));
  await new Promise(r => setTimeout(r));
  await save({ ...LOGIN, user: 'EXAMPLE\\other' });
  go();
  expect([await one, await two, h.reqs.slice(n).some(r => what(r) === 'letters')]).toEqual([null, null, false]);
});
// The letters since the refusal are still the user's: a new password alone is not another mailbox
test('a new password for the same mailbox keeps the time it was saved at; another user moves it', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened();
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save('');
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0), toFake: ['Date'] });
  await save(LOGIN);
  const first = m.mailSite()!.savedAt;
  vi.setSystemTime(new Date(2026, 11, 23, 12, 0));
  await save({ ...LOGIN, password: 'N3w!' });
  const same = m.mailSite()!.savedAt;
  await save({ ...LOGIN, user: 'EXAMPLE\\other' });
  expect([first, same, m.mailSite()!.savedAt]).toEqual([new Date(2026, 11, 23, 10, 0).getTime(), first, new Date(2026, 11, 23, 12, 0).getTime()]);
  vi.useRealTimers();
});
test('an answer to a login changed meanwhile is none; the site as saved, and when', async () => {
  await signedIn();
  vi.resetModules();
  const m = await opened(); // the one the settings' save goes to
  let go = () => {};
  const held = new Promise<void>(r => { go = r; });
  h.answer = async r => { await r.login(HOST); if (what(r) === 'letters') await held; r.respond(200, OK); };
  const slow = m.ask(b => b.letters(new Date(0)));
  await save(LOGIN);
  go();
  expect(await slow).toBeNull();
  expect(m.mailSite()).toEqual({ url: LOGIN.url, savedAt: expect.any(Number) });
  await save('');
  expect(m.mailSite()).toBeNull();
});
// 15 minutes before and at the start: one meeting, one line (its key) with the link, true an hour later too: no «now», no «in 15 min»
test('the list: a meeting by its name, time, place and link, the same line for both cards; none for the one the user is in', async () => {
  const m = await startedAt(at(9, 44));
  mailHas([{ id: 'A', subject: 'Звіт', start: at(10, 0).toISOString(), end: at(10, 30).toISOString(), place: 'Кімната 5' },
    { id: 'B', subject: '', start: at(10, 0).toISOString(), end: at(11, 0).toISOString() },
    { id: 'C', subject: 'Своя', start: at(10, 0).toISOString(), end: at(11, 0).toISOString() }], { A: TEAMS });
  Object.assign(h, { started: [], toasts: [], list: [], inMeeting: 'Своя', callStart: at(9, 50).getTime() });
  m.startMail();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  const key = (id: string) => `meeting:${at(10, 0).getTime()}:${id}`, A = { of: m.accounts()[0]!.id, key: key('A'), title: 'Звіт', text: '10:00–10:30 · Кімната 5', open: { meeting: TEAMS } },
    B = { of: A.of, key: key('B'), title: 'mail.meeting', text: '10:00–11:00', open: null };
  expect(h.list).toEqual([A, B]);
  await vi.advanceTimersByTimeAsync(15 * 60_000);
  expect(h.list).toEqual([A, B, A, B]);
  h.inMeeting = '';
  vi.useRealTimers();
});
// 2026-12-23: a letter opens in a page of its own with no way to the mailbox: «давай вариант А», a button for the whole mail
test('the whole mailbox opens at its address; no login: nothing', async () => {
  await save('');
  h.opened = [];
  await h.handlers['mail:open']({}, 1);
  expect(h.opened).toEqual([]);
  h.answer = async r => { await r.login(HOST); r.respond(200, OK); };
  await save(LOGIN);
  await h.handlers['mail:open']({}, h.handlers['mail:login']()[0].id);
  expect(h.opened).toEqual([LOGIN.url]);
});

// ---------- several mailboxes ----------
const HOME = { url: 'https://home.example.test/owa/', user: 'EXAMPLE\\home', password: 'P2' }, LETTERS = { kind: 'imap', url: '', user: 'home@example.test', password: 'P2', server: 'imap.example.test' };
const no = async (r: any) => { await r.login({ ...HOST, host: new URL(r.opts.url).hostname }); r.respond(401, ''); }, off = (r: any) => { r.on_.error(new Error('off')); };
const each = (work: (r: any) => unknown, home: (r: any) => unknown) => { h.answer = r => (r.opts.url.includes('//mail.') ? work : home)(r); };
const times = (when: Date) => ({ start: when.toISOString(), end: new Date(when.getTime() + 30 * 60_000).toISOString() });
// Soroka started afresh with the work mailbox and another beside it
async function two(when: Date, other: object = HOME) {
  await signedIn();
  vi.useFakeTimers({ now: when });
  each(has([]), has([]));
  await h.handlers['mail:loginSet']({ sender: h.sender }, { kind: 'exchange', ...other });
  vi.resetModules();
  const m = await opened();
  Object.assign(h, { started: [], toasts: [], list: [], idle: 'active' });
  h.logs.length = 0;
  return m;
}
async function without() { for (const { id } of h.handlers['mail:login']()) await h.handlers['mail:remove']({ sender: h.sender }, id); vi.useRealTimers(); }

test('two calendars: read side by side, each kept over a restart; one removed takes its own meetings alone', async () => {
  let m = await two(at(8, 0));
  each(() => {}, has([{ id: 'H' }])); // the work one says nothing
  m.startMail();
  await vi.advanceTimersByTimeAsync(0);
  expect(m.mailMeetings().map(x => x.id)).toEqual(['H']); // no timer moved
  each(has([{ id: 'W' }], { W: TEAMS }), has([{ id: 'H' }]));
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  vi.clearAllTimers();
  expect(h.logs.slice().sort()).toEqual(['mail (exchange 2): 1 meetings, 0 with a link', 'mail (exchange): 1 meetings, 1 with a link', 'mail (exchange): not reachable']);
  vi.resetModules();
  m = await opened();
  const [work, home] = m.accounts();
  expect([m.mailMeetings().map(x => x.id).sort(), kept(0).meetings.length, kept(1).meetings.length]).toEqual([['H', 'W'], 1, 1]);
  await h.handlers['mail:remove']({ sender: h.sender }, work!.id);
  expect([m.mailMeetings().map(x => x.id), kept(0).meetings[0].id, kept(1), m.accounts()[0]!.id]).toEqual([['H'], 'H', undefined, home!.id]);
  await without();
});
test('the week the version before kept is the first mailbox\'s, over a second one saved beside it too', async () => {
  let m = await two(at(8, 0));
  each(has([{ id: 'W' }]), has([]));
  await m.readMail();
  fs.writeFileSync(path.join(h.dir, 'mail-meetings.json'), JSON.stringify(kept())); // as it was: its three fields alone
  vi.resetModules();
  m = await opened();
  const [work, home] = m.accounts();
  expect([m.mailWeek().meetings.length, m.mailMeetings().map(x => x.id)]).toEqual([1, ['W']]);
  await (await import('../src/mail')).readMail(home!);
  expect([m.mailMeetings().map(x => x.id), Object.keys(weeks())]).toEqual([['W'], [`${work!.id}`, `${home!.id}`]]);
  await without();
});
test('a meeting of either reminds; a mailbox that does not answer holds nobody else\'s card', async () => {
  const m = await two(at(9, 40));
  const W = { id: 'W', subject: 'Робоча', ...times(at(10, 0)) }, H = { id: 'H', subject: 'Своя', ...times(at(10, 0)) };
  each(has([W]), has([H]));
  m.startMail();
  await vi.advanceTimersByTimeAsync(4 * 60_000 + 59_000);
  expect(h.toasts).toEqual([]);
  each(() => {}, has([{ ...H, subject: 'Своя, інша' }])); // no VPN
  await vi.advanceTimersByTimeAsync(1_000);
  expect(h.toasts.map(o => o.title)).toEqual(['Своя, інша']);
  await vi.advanceTimersByTimeAsync(30_000);
  expect([h.toasts.map(o => o.title), h.list.map(l => l.of)]).toEqual([['Своя, інша', 'Робоча'], [m.accounts()[1]!.id, m.accounts()[0]!.id]]);
  await without();
});
test('a meeting near: its own mailbox alone is read again before the card, one cancelled a minute ago gets none', async () => {
  const m = await two(at(9, 40));
  each(has([{ id: 'W', ...times(at(10, 0)) }]), has([{ id: 'H', ...times(at(12, 0)) }]));
  m.startMail();
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  const n = h.reqs.length;
  await vi.advanceTimersByTimeAsync(60_000);
  expect([h.toasts.length, h.reqs.slice(n).map(r => new URL(r.opts.url).hostname)]).toEqual([1, ['mail.example.test']]);
  await vi.advanceTimersByTimeAsync(13 * 60_000 + 59_000);
  h.started = [];
  each(has([{ id: 'W', ...times(at(10, 0)), cancelled: true }]), has([]));
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(h.started).toEqual([]);
  await without();
});
test('refused, both: a card for each with its name, once a day; the meetings not read: which mailbox', async () => {
  const m = await two(at(8, 0));
  each(no, no);
  m.startMail();
  await vi.advanceTimersByTimeAsync(3 * 60 * 60_000);
  const cards = () => h.toasts.map(o => `${o.title} ${o.message}`).sort();
  expect(cards()).toEqual(['mail.refused EXAMPLE\\home', 'mail.refused EXAMPLE\\user']);
  await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
  expect(cards().length).toBe(4);
  vi.clearAllTimers();
  each(off, has([]));
  vi.resetModules();
  h.toasts = [];
  (await opened()).startMail();
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(cards()).toEqual(['mail.notRead EXAMPLE\\user']);
  await without();
});
test('a mailbox without a calendar: never asked for one, nor said to have its meetings «not read»', async () => {
  const m = await two(at(8, 0), LETTERS), n = h.reqs.length;
  each(has([]), off);
  expect(m.accounts().map(a => !!a.calendar)).toEqual([true, false]);
  m.startMail();
  await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
  expect([h.toasts, h.reqs.length - n, h.logs]).toEqual([[], 61, ['mail (exchange): 0 meetings, 0 with a link']]);
  await without();
});
test('the same meeting in both calendars: one card before it, one at its start', async () => {
  const m = await two(at(9, 40));
  each(has([{ id: 'W', subject: 'Звіт', ...times(at(10, 0)) }]), has([{ id: 'H', subject: 'Звіт', ...times(at(10, 0)) }, { id: 'I', subject: 'Інша', ...times(at(10, 0)) }]));
  h.started = [];
  m.startMail();
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(h.toasts.map(o => o.title).sort()).toEqual(['Інша', 'Звіт']);
  await vi.advanceTimersByTimeAsync(15 * 60_000);
  expect(h.started.map(o => o.title).sort()).toEqual(['Інша', 'Звіт']);
  await without();
});
test('a calendar by a link that answers 404: what was read goes on reminding, no word of it for an hour, then a card a day', async () => {
  vi.useFakeTimers({ now: at(8, 0) });
  fs.writeFileSync(path.join(h.dir, 'mail-login.bin'), `enc:${JSON.stringify([{ ...LETTERS, ical: 'https://calendar.example.test/a.ics', since: 3 }])}`);
  const start = at(9, 30).getTime(), of = { changeKey: '', subject: 'Звіт', start, end: start + 30 * 60_000, place: '', cancelled: false, response: '', allDay: false };
  h.link = () => ({ value: [{ ...of, id: 'A', link: '' }, { ...of, id: 'B', subject: 'Інша', link: TEAMS }], why: 'OK', signIn: 'taken' });
  Object.assign(h, { toasts: [], started: [], idle: 'active' });
  h.logs.length = 0;
  vi.resetModules();
  const m = await opened();
  m.startMail();
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([m.mailMeetings().map(x => x.link), h.logs]).toEqual([['', TEAMS], ['mail: 2 meetings, 1 with a link']]);
  h.link = () => ({ value: null, why: '404', signIn: 'refused' });
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  expect([h.toasts, h.logs.at(-1)]).toEqual([[], 'mail: calendar not read (404)']);
  await vi.advanceTimersByTimeAsync(21 * 60_000);
  const titles = () => h.toasts.map(o => o.title);
  expect(titles().sort()).toEqual(['mail.linkGone', 'Інша', 'Звіт']);
  await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
  expect(titles().filter(x => x === 'mail.linkGone')).toHaveLength(2);
  h.link = () => null;
  await without();
});
test('the calendar taken away from a mailbox that stays: its meetings go, no card of them comes', async () => {
  vi.useFakeTimers({ now: at(8, 0) });
  const start = at(9, 0).getTime(), one = { id: 'A', changeKey: '', subject: 'Звіт', start, end: start + 30 * 60_000, place: '', cancelled: false, response: '', allDay: false, link: '' };
  const login = { ...LETTERS, since: 3, ical: 'https://calendar.example.test/a.ics' };
  fs.writeFileSync(path.join(h.dir, 'mail-login.bin'), `enc:${JSON.stringify([login])}`);
  h.link = () => ({ value: [one], why: 'OK', signIn: 'taken' });
  Object.assign(h, { toasts: [], started: [], idle: 'active' });
  vi.resetModules();
  const m = await opened();
  m.startMail();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(m.mailMeetings()).toHaveLength(1);
  await h.handlers['mail:loginSet']({ sender: h.sender }, { ...login, password: '', ical: null }, 3);
  expect([m.accounts().length, m.mailMeetings(), fs.existsSync(path.join(h.dir, 'mail-meetings.bin'))]).toEqual([1, [], false]);
  await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
  expect([h.toasts, h.started]).toEqual([[], []]);
  h.link = () => null;
  await without();
});
test('a meeting of two calendars whose first copy has no link: Join by the other\'s, on the card and in the list', async () => {
  const m = await two(at(9, 40));
  each(has([{ id: 'W', subject: 'Звіт', ...times(at(10, 0)) }]), has([{ id: 'H', subject: 'Звіт', response: 'Accept', ...times(at(10, 0)) }], { H: TEAMS }));
  h.started = []; h.list = [];
  m.startMail();
  await vi.advanceTimersByTimeAsync(25 * 60_000);
  expect(h.started.map(o => [o.title, o.link])).toEqual([['Звіт', TEAMS]]);
  expect(h.list.filter(l => l.key).map(l => l.open)).toEqual([{ meeting: TEAMS }, { meeting: TEAMS }]);
  expect(new Set(h.list.filter(l => l.key).map(l => l.key)).size).toBe(1); // one line for both cards and both calendars
  await without();
});
// The scan of 2026-12-30: anyone's invitation comes to the calendar by itself, titled as its sender likes
test('an invitation not answered, or declined, lends its link to no meeting titled the same', async () => {
  for (const response of ['NoResponseReceived', 'Tentative', 'Decline']) {
    const m = await two(at(9, 40));
    each(has([{ id: 'W', subject: 'Звіт', response: 'Accept', ...times(at(10, 0)) }]), has([{ id: 'H', subject: 'Звіт', response, ...times(at(10, 0)) }], { H: TEAMS }));
    h.started = []; h.list = [];
    m.startMail();
    await vi.advanceTimersByTimeAsync(25 * 60_000);
    expect(h.started.map(o => [o.title, o.link]), response).toEqual([['Звіт', '']]);
    await without();
  }
});
test('one body too long to come costs its own meeting the link, not the others: they are asked for in parts, that one last', async () => {
  await signedIn();
  mailHas([...Array.from({ length: 12 }, (_, i) => ({ id: `L${i}` })), { id: 'P', place: TEAMS }, { id: 'N', response: 'Decline' }], Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`L${i}`, TEAMS])));
  const works = h.answer;
  h.answer = r => (r.body.includes('<m:GetItem') && r.body.includes('Id="L3"') ? r.respond(500, '') : works(r));
  const n = h.reqs.length;
  for (let i = 0; i < 4; i++) await mail.readMail();
  expect(asked(n).slice(0, 4)).toEqual(['calendar', 'bodies L0 L1 L2 L3 L4 L5 L6 L7 L8 L9', 'calendar', 'bodies L10 L11']); // a link in the place, or a declined one: not asked for
  expect(mail.mailMeetings().filter(m => !m.link).map(m => m.id)).toEqual(['L3', 'N']);
});
test('the kept meetings are encrypted; the open file of the version before is taken over once and goes', async () => {
  const m = await two(at(8, 0)), files = () => fs.readdirSync(h.dir).filter(f => f.startsWith('mail-meetings'));
  each(has([{ id: 'W', subject: 'Таємна' }]), has([]));
  await m.readMail();
  const bin = fs.readFileSync(path.join(h.dir, 'mail-meetings.bin'), 'utf8');
  expect([bin.startsWith('enc:'), bin.includes('Таємна'), files()]).toEqual([true, true, ['mail-meetings.bin']]);
  const before = JSON.stringify({ weeks: { [m.accounts()[0]!.id]: { ...kept(), meetings: [{ ...kept().meetings[0], id: 'before' }] } } });
  const again = async () => { vi.resetModules(); const n = await opened(); return n.mailMeetings().map(x => x.id); };
  fs.writeFileSync(path.join(h.dir, 'mail-meetings.json'), before);
  fs.rmSync(path.join(h.dir, 'mail-meetings.bin'));
  expect([await again(), files(), kept().meetings[0].id, await again()]).toEqual([['before'], ['mail-meetings.bin'], 'before', ['before']]);
  // Windows does not give the logins back for a moment: whose the meetings are is not known, and none is thrown away
  fs.writeFileSync(path.join(h.dir, 'mail-meetings.json'), before);
  const logins = fs.readFileSync(path.join(h.dir, 'mail-login.bin'));
  fs.writeFileSync(path.join(h.dir, 'mail-login.bin'), 'enc:?');
  expect([await again(), files()]).toEqual([['before'], ['mail-meetings.bin', 'mail-meetings.json']]);
  fs.writeFileSync(path.join(h.dir, 'mail-login.bin'), logins);
  expect([await again(), files()]).toEqual([['before'], ['mail-meetings.bin']]);
  await without();
  expect(files()).toEqual([]);
});
test('a calendar by a link: every 2 minutes, a big one every 10, as its whole file comes each time; what changed goes to the log in numbers', async () => {
  vi.useFakeTimers({ now: at(8, 0) });
  const one = (id: string, o: object = {}) => ({ id, changeKey: '', subject: 'Таємна', start: at(14, 0).getTime(), end: at(14, 30).getTime(), place: '', cancelled: false, response: '', allDay: false, link: '', ...o });
  const gives = (...list: object[]) => { h.link = () => ({ value: list, why: 'OK', signIn: 'taken' }); };
  fs.writeFileSync(path.join(h.dir, 'mail-login.bin'), `enc:${JSON.stringify([{ ...LETTERS, since: 3, ical: 'https://calendar.example.test/a.ics' }])}`);
  gives(one('A'), one('B'));
  Object.assign(h, { idle: 'active', links: 0, big: false });
  h.logs.length = 0;
  vi.resetModules();
  const m = await opened();
  m.startMail();
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([h.links, h.logs]).toEqual([6, ['mail: 2 meetings, 0 with a link']]); // the first read is no change
  gives(one('A', { start: at(15, 0).getTime(), end: at(15, 30).getTime() }), one('C'));
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  gives(one('A', { response: 'Decline' }), one('C'));
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  expect(h.logs.slice(1)).toEqual(['mail: meetings changed: 1 new, 1 moved, 1 gone', 'mail: meetings changed: 1 called off']);
  h.big = true;
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  h.links = 0;
  await vi.advanceTimersByTimeAsync(30 * 60_000);
  expect(h.links).toBe(3);
  h.big = false; h.link = () => null;
  await without();
});
