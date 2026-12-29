// Exchange as one kind of mailbox (src/exchange.ts): what each question answers by what the server says. Made-up server and
// letters. The signed request itself (the login once, the 15 s, the lost connection): test/mail.test.ts; the EWS texts: test/ews.test.ts.
import { beforeEach, expect, test, vi } from 'vitest';
import type { MailMeeting } from '../src/mailbox';

const h = vi.hoisted(() => ({ status: 200, text: '', then: [] as string[], sent: [] as string[], session: [] as string[] }));
vi.mock('electron', () => {
  const ses = { clearAuthCache: async () => { h.session.push('login forgotten'); }, closeAllConnections: async () => { h.session.push('connections closed'); } };
  const request = () => {
    const on: Record<string, (a?: unknown) => void> = {}, hs: Record<string, (a?: unknown) => void> = {};
    const res = { statusCode: h.status, on: (ev: string, fn: (a?: unknown) => void) => { hs[ev] = fn; } }, text = h.text;
    if (h.then.length) h.text = h.then.shift()!; // what the next request gets
    return { on: (ev: string, fn: (a?: unknown) => void) => { on[ev] = fn; }, setHeader() {}, abort() {}, write: (b: string) => { h.sent.push(b); },
      end: () => queueMicrotask(() => { if (!res.statusCode) return on.error!(new Error('off')); on.response!(res); hs.data!(Buffer.from(text)); hs.end!(); }) };
  };
  return { net: { request }, session: { fromPartition: () => ses } };
});
import { exchange } from '../src/exchange';

const LOGIN = { kind: 'exchange' as const, url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', password: 'Secr3t!', since: 1 }, TEAMS = 'https://teams.microsoft.com/meet/123?p=x';
const MEETING: MailMeeting = { id: 'M', changeKey: 'K', subject: 'Звіт', start: 0, end: 1, place: '', cancelled: false, response: 'Accept', allDay: false };
const success = (x: string) => `<s:Envelope><s:Body><m:ResponseMessage ResponseClass="Success">${x}</m:ResponseMessage></s:Body></s:Envelope>`;
const COUNTS = success('<t:TotalCount>1204</t:TotalCount><t:UnreadCount>3</t:UnreadCount>');
const inbox = (links: string[]) => success(links.map((l, i) => `<t:Message><t:ItemId Id="${'ABCDEF'[i]}" ChangeKey="K"/><t:DateTimeReceived>2026-12-23T08:05:00Z</t:DateTimeReceived>`
  + `<t:WebClientReadFormQueryString>${l.replace(/&/g, '&amp;')}</t:WebClientReadFormQueryString></t:Message>`).join(''));
const meeting = (more: string) => success(`<t:CalendarItem><t:ItemId Id="M" ChangeKey="K"/>${more}</t:CalendarItem>`);
const WEEK = meeting('<t:Subject>Звіт</t:Subject><t:Start>2026-12-23T08:00:00Z</t:Start><t:End>2026-12-23T08:30:00Z</t:End>'), BODIES = meeting(`<t:Body BodyType="HTML">${TEAMS}</t:Body>`);
const gives = (status: number, text: string) => { Object.assign(h, { status, text }); }; // 0: no connection
beforeEach(() => { Object.assign(h, { then: [], sent: [], session: [] }); });

test('each question: the value, the server\'s state for the log, whether the login was taken', async () => {
  const box = exchange(LOGIN), day = new Date(2026, 11, 23), all = () => Promise.all([box.counts(), box.letters(day), box.meetings(day, day), box.links([MEETING])]);
  gives(200, COUNTS);
  expect(await box.counts()).toEqual({ value: '3/1204', why: '200', signIn: 'taken' });
  gives(200, inbox(['', '']));
  expect((await box.letters(day))?.value?.map(l => l.id)).toEqual(['A', 'B']);
  gives(200, WEEK);
  expect((await box.meetings(day, day))?.value?.map(m => [m.id, m.link])).toEqual([['M', undefined]]); // its link: a question of its own
  gives(200, BODIES);
  expect([...(await box.links([MEETING]))!.value!]).toEqual([['M', TEAMS]]);
  gives(401, '');
  expect(await all()).toEqual(Array(4).fill({ value: null, why: '401', signIn: 'refused' }));
  gives(503, COUNTS);
  expect(await all()).toEqual(Array(4).fill({ value: null, why: '503' })); // says nothing of the login
  gives(0, '');
  expect(await all()).toEqual([null, null, null, null]);
  gives(200, '<html>sign in</html>');
  expect((await all()).slice(0, 3)).toEqual(Array(3).fill({ value: null, why: '200', signIn: 'taken' }));
  const no = '&#x110000;'; // no such character: the parser throws
  gives(200, meeting(`<t:Subject>${no}</t:Subject><t:Body>${no}</t:Body>`) + `<t:Message><t:ItemId Id="A" ChangeKey="K"/><t:Subject>${no}</t:Subject></t:Message><t:UnreadCount>${no}</t:UnreadCount>`);
  expect(await all()).toEqual(Array(4).fill({ value: null, why: '200', signIn: 'taken' }));
});

// The page is taken from the link, the host always from the settings: a server may name itself by its inner name
test('a letter\'s own page: on the mail\'s address whatever host the link names; a link that names no letter: none', async () => {
  gives(200, inbox(['https://srv01.inner.test/owa/?ItemID=X%2B1', '?ae=Item&a=Open&id=2', 'javascript:alert(1)', 'https://evil.test/login', '', 'foo:.evil.test/?id=1']));
  for (const url of ['https://mail.example.test/owa/', 'https://mail.example.test/owa']) // as typed, with the last slash or without
    expect((await exchange({ ...LOGIN, url }).letters(new Date(0)))?.value?.map(l => l.link)).toEqual(
      ['https://mail.example.test/owa/?ItemID=X%2B1', 'https://mail.example.test/owa/?ae=Item&a=Open&id=2', '', '', '', '']);
});

test('a login about to be saved: the connections of the one before closed first, then one read of today\'s meetings', async () => {
  gives(200, WEEK);
  expect((await exchange(LOGIN).check())?.signIn).toBe('taken');
  expect([h.session, h.sent.length, h.sent[0]!.includes('<m:CalendarView')]).toEqual([['connections closed', 'login forgotten'], 1, true]);
  expect(exchange(LOGIN).page).toBe(LOGIN.url);
});

// The server wants a letter's change key of this moment, so they are asked for first
test('marked read: the letters\' keys asked, then the mark with them; deleted meanwhile: nothing more to do; an error: its own code for the log', async () => {
  const box = exchange(LOGIN), error = (code: string) => `<s:Body><m:ResponseMessage ResponseClass="Error"><m:ResponseCode>${code}</m:ResponseCode></m:ResponseMessage></s:Body>`;
  const items = success('<t:Message><t:ItemId Id="A" ChangeKey="NOW"/></t:Message>');
  gives(200, items); h.then = [success('')];
  expect(await box.markRead(['A'])).toEqual({ value: true, why: '200', signIn: 'taken' });
  expect(h.sent.map(x => /<m:(GetItem|UpdateItem)[ >]/.exec(x)?.[1])).toEqual(['GetItem', 'UpdateItem']);
  expect(h.sent[1]).toContain('<t:ItemId Id="A" ChangeKey="NOW"/>');
  h.sent = [];
  gives(200, error('ErrorItemNotFound'));
  expect([(await box.markRead(['A']))?.value, h.sent.length]).toEqual([true, 1]);
  gives(200, items); h.then = [error('ErrorAccessDenied')];
  expect(await box.markRead(['A'])).toEqual({ value: null, why: '200 ErrorAccessDenied', signIn: 'taken' });
  h.sent = [];
  gives(500, '<s:Fault><detail><e:ResponseCode xmlns:e="x">ErrorInvalidServerVersion</e:ResponseCode></detail></s:Fault>');
  expect([await box.markRead(['A']), h.sent.length]).toEqual([{ value: null, why: '500 ErrorInvalidServerVersion' }, 1]);
  gives(0, '');
  expect(await box.markRead(['A'])).toBeNull();
});
