// Letters over IMAP (src/imap.ts) from a made-up server (imapServer.ts): what is asked of it, what becomes of its answers.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { imap } from '../src/imap';
import type { Letters, Login } from '../src/mailbox';
import { imapServer, quoted, standIn, text, word, type Mail } from './imapServer';

const AFTER = new Date('2026-12-17T08:00:00Z'), SINCE = 1766000000000;
const LOGIN: Login = { kind: 'imap', url: '', user: 'me@example.test', password: 'Secr3t-word', server: 'imap.example.test', since: SINCE };
const GMAIL: Login = { kind: 'gmail', url: '', user: 'Olena.Pryklad@gmail.com', password: 'Secr3t-word', since: SINCE };
const CP1251 = Buffer.from('cff0e8e2b3f2', 'hex'), KOI8U = Buffer.from('f0d2c9d7a6d4', 'hex'); // «Привіт»
let logs: string[] = [], boxes: Letters[] = [];
const box = (login = LOGIN) => { const b = imap(login, line => { logs.push(line); }); boxes.push(b); return b; };
const letter = (uid: number, over: Partial<Mail> = {}): Mail => ({ uid, from: 'Olena <olena@example.test>', subject: `Letter ${uid}`, parts: [text(`Words ${uid}`)], ...over });
beforeEach(() => { logs = []; boxes = []; standIn(); });
afterEach(() => { for (const b of boxes) b.close!(); vi.useRealTimers(); vi.restoreAllMocks(); });

test('the Inbox is only looked at: EXAMINE and BODY.PEEK, never SELECT, STORE, CLOSE or BODY[', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10), letter(11, { flags: '\\Seen' })] }), b = box();
  expect(await b.counts()).toEqual({ value: '3/2/5000', why: 'OK', signIn: 'taken' });
  expect((await b.letters(AFTER))!.value).toHaveLength(2);
  await b.counts();
  expect(s.seen.filter(l => l.startsWith('EXAMINE'))).toHaveLength(1);
  expect(s.seen.some(l => l.includes('BODY.PEEK[1]<0.2000>'))).toBe(true);
  expect(s.seen.filter(l => /\b(SELECT|STORE|CLOSE|EXPUNGE|APPEND|COPY|MOVE|DELETE)\b|BODY\[/.test(l))).toEqual([]);
  expect(s.options).toMatchObject({ host: 'imap.example.test', port: 993, servername: 'imap.example.test' });
  expect(s.options!.rejectUnauthorized).not.toBe(false);
  expect(s.options!.ca!.length).toBeGreaterThan(10); // Windows' own list beside the built-in one
  expect(s.seen.join('\n')).not.toContain('imapflow'); // named as itself
});

test('the letters: who, what, the first words, when, read or not; only those with the user in «To»', async () => {
  const html = '<html><head><title>T</title><style>p { color: red }</style></head><body><!-- no --><script>x()</script><p>Рахунок&nbsp;&laquo;А&raquo; &amp; акт</p><p>за\r\n грудень &#8212; ок\u200B</p></body></html>';
  imapServer('imap.example.test', { mails: [
    letter(10, { at: '18-Dec-2026 10:00:00 +0200', from: `${word('Олена Приклад')} <olena@example.test>`, subject: word('Договір'), parts: [text('Доброго дня!\r\n\r\nНадсилаю  версію')], flags: '\\Seen \\Flagged' }),
    letter(11, { at: '19-Dec-2026 10:00:00 +0200', subject: word(KOI8U, 'koi8-u'), from: 'bare@example.test', parts: [{ type: 'plain', charset: 'windows-1251', encoding: 'quoted-printable', bytes: quoted(CP1251) }] }),
    letter(12, { at: '20-Dec-2026 10:00:00 +0200', to: 'Other <other@example.test>, ME@Example.Test', parts: [{ type: 'html', charset: 'utf-8', encoding: '8bit', bytes: Buffer.from(html) }] }),
    letter(13, { at: '21-Dec-2026 10:00:00 +0200', parts: [text('file', { attached: true }), { type: 'html', charset: 'koi8-u', encoding: 'BASE64', bytes: Buffer.from(KOI8U.toString('base64')) }, text('second text')] }),
    letter(14, { to: 'list@example.test' }),
    letter(15, { flags: '\\Deleted' }),
    letter(9, { at: '16-Dec-2026 10:00:00 +0200' }), // the day before: SEARCH knows days, not hours
  ] });
  const r = await box().letters(AFTER);
  expect(r).toMatchObject({ why: 'OK', signIn: 'taken' });
  expect(r!.value).toEqual([
    { id: `${SINCE}:7:13`, from: 'Olena', subject: 'Letter 13', text: 'second text', at: Date.parse('2026-12-21T08:00:00Z'), link: '', toMe: true, unread: true },
    { id: `${SINCE}:7:12`, from: 'Olena', subject: 'Letter 12', text: 'Рахунок «А» & акт за грудень — ок', at: Date.parse('2026-12-20T08:00:00Z'), link: '', toMe: true, unread: true },
    { id: `${SINCE}:7:11`, from: 'bare@example.test', subject: 'Привіт', text: 'Привіт', at: Date.parse('2026-12-19T08:00:00Z'), link: '', toMe: true, unread: true },
    { id: `${SINCE}:7:10`, from: 'Олена Приклад', subject: 'Договір', text: 'Доброго дня! Надсилаю версію', at: Date.parse('2026-12-18T08:00:00Z'), link: '', toMe: true, unread: false },
  ]);
});

test('the search: from the day before, the newest 500 looked at, the newest 100 given; HTML by 8000 bytes', async () => {
  const s = imapServer('imap.example.test', { mails: Array.from({ length: 620 }, (_, i) => letter(1000 + i, { at: `2${i < 300 ? 0 : 1}-Dec-2026 10:00:00 +0200` })) });
  s.mails[619]!.parts = [{ type: 'html', bytes: Buffer.from('<p>Hi') }];
  const got = (await box().letters(AFTER))!.value!;
  expect([got.length, got[0]!.id, got[0]!.text, got[1]!.text]).toEqual([100, `${SINCE}:7:1619`, 'Hi', 'Words 1618']);
  expect(s.seen.find(l => l.startsWith('UID SEARCH'))).toBe('UID SEARCH SINCE 16-Dec-2026');
  const asked = s.seen.filter(l => l.includes('ENVELOPE')).map(l => l.split(' ')[2]!.split(','));
  expect(asked.map(a => [a.length, a[0], a.at(-1)])).toEqual([[500, '1120', '1619']]);
  const bodies = s.seen.filter(l => l.includes('BODY.PEEK'));
  expect(bodies).toHaveLength(2); // the like ones by one request, not one each
  expect(bodies.some(l => l.startsWith('UID FETCH 1619 ') && l.includes('<0.8000>'))).toBe(true);
});

test('the user\'s own letter is found under more letters to lists than are looked at', async () => {
  const lists = Array.from({ length: 600 }, (_, i) => letter(1000 + i, { to: 'list@example.test' }));
  const s = imapServer('imap.example.test', { mails: [letter(10), ...lists] });
  expect((await box().letters(AFTER))!.value!.map(l => l.id)).toEqual([`${SINCE}:7:10`]);
  expect(s.seen.filter(l => l.includes('ENVELOPE')).map(l => l.split(' ')[2])).toEqual(['10']); // the lists' own are not even asked for
  imapServer('imap.gmail.com', { gmail: true, user: GMAIL.user, mails: [letter(10), ...lists] });
  expect((await box(GMAIL).letters(AFTER))!.value).toHaveLength(1);
});

test('the first words not read the first time are read the next', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10), letter(11, { parts: [{ type: 'plain', charset: 'x-unheard-of', bytes: Buffer.from('x') }] })] }), b = box();
  for (const way of ['no', 'dies'] as const) {
    s.validity++;
    s[way] = 'BODY.PEEK';
    await b.letters(AFTER);
    s[way] = '';
    expect([way, (await b.letters(AFTER))!.value!.map(l => l.text)]).toEqual([way, ['', 'Words 10']]);
  }
  s.seen.length = 0;
  await b.letters(AFTER); // read, or read and not understood: not asked for again
  expect(s.seen.filter(l => l.includes('BODY'))).toEqual([]);
});

test('a sender and a subject: one line without unseen, turning or control characters, cut when it has no end', async () => {
  const s = imapServer('imap.example.test', { mails: [
    letter(10, { from: `${word('\u202EOle\u200Bna\u0000\u0007')} <olena@example.test>`, subject: word(`\u2066a\u0000b\u202E ${'x'.repeat(5000)}`) }), letter(11, { from: `${word('\u200B')} <olena@example.test>`, subject: word('👩\u200D💻 ok') }),
  ] });
  const [second, first] = (await box().letters(AFTER))!.value!;
  expect([first!.from, first!.subject.slice(0, 5), first!.subject.length, second!.from, second!.subject]).toEqual(['Olena', 'ab xx', 255, 'olena@example.test', '👩\u200D💻 ok']);
  expect(s.mails).toHaveLength(2);
});

test('a body given whole though its beginning was asked for: cut here', async () => {
  imapServer('imap.example.test', { whole: true, mails: [letter(10, { parts: [text('слово '.repeat(5000))] }), letter(11, { parts: [text(`початок${' '.repeat(3000)}далі`)] })] });
  const [short, long] = (await box().letters(AFTER))!.value!.map(l => l.text);
  expect([short, [...long!].length, long!.startsWith('слово слово')]).toEqual(['початок', 255, true]);
});

test('a letter that cannot be read whole has no first words, the list is there', async () => {
  const cut = Buffer.concat([Buffer.from(`a${' '.repeat(1998)}`), Buffer.from('ї')]); // the 2000 bytes end inside a character
  const s = imapServer('imap.example.test', { mails: [
    letter(10, { parts: [text('x', { charset: 'x-unheard-of' })] }), letter(11, { parts: [{ type: 'plain', charset: 'utf-8', encoding: '8bit', bytes: cut }] }),
    letter(12, { parts: [{ type: 'html', bytes: Buffer.from('<p>bad &#x110000; code') }] }), { uid: 13 }, letter(14, { parts: [{ type: 'plain', bytes: Buffer.alloc(0) }] }),
  ] });
  const by = Object.fromEntries((await box().letters(AFTER))!.value!.map(l => [l.id.split(':')[2], l]));
  expect(Object.keys(by)).toHaveLength(5);
  expect([by[10]!.text, by[12]!.text, by[14]!.text]).toEqual(['', '', '']);
  expect(by[11]!.text).toBe('a');
  expect(by[13]).toMatchObject({ from: '', subject: '', text: '' });
  s.no = 'BODY.PEEK'; // the server fails at the bodies: the letters are there all the same
  expect((await box().letters(AFTER))!.value).toHaveLength(5);
  s.no = 'FLAGS'; // at the flags: read or not is not known, so no list, and the login is not refused by it
  expect(await box().letters(AFTER)).toEqual({ value: null, why: 'NO', signIn: 'taken' });
});

// The scan of 2026-12-30: its answer ended the connection at each look, and every letter after it was not seen for 8 days
test('a letter with an answer past the limits is left out alone, and not asked for again; what was not asked for is not taken', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10), letter(11, { subject: 'x'.repeat(9 << 20) }), letter(12), letter(13)] }), b = box();
  const ids = async () => (await b.letters(AFTER))?.value?.map(l => l.id.split(':')[2]).sort();
  expect(await ids()).toEqual(['10', '12', '13']);
  expect(logs.filter(l => l.includes('past the limits'))).toHaveLength(1);
  s.seen.length = 0;
  expect(await ids()).toEqual(['10', '12', '13']);
  expect(s.seen.filter(l => /ENVELOPE|BODY/.test(l))).toEqual([]);
  s.mails.push(letter(14, { parts: [{ ...text('x'), encoding: '7bit', bytes: Buffer.alloc(9 << 20, 'a') }] })); // an antivirus gives it whole
  s.whole = true;
  expect(await ids()).toEqual(['10', '12', '13', '14']); // without its words
});
test('once read, a letter is not asked for again; its flags are; another uidValidity: all anew', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10), letter(11)] }), b = box();
  await b.letters(AFTER);
  s.seen.length = 0;
  s.mails[0]!.flags = '\\Seen';
  s.mails.push(letter(12));
  const got = (await b.letters(AFTER))!.value!;
  expect(got.map(l => [l.id.split(':')[2], l.unread, l.text])).toEqual([['12', true, 'Words 12'], ['11', true, 'Words 11'], ['10', false, 'Words 10']]);
  expect(s.seen.filter(l => /ENVELOPE|BODY/.test(l)).map(l => l.split(' ')[2])).toEqual(['12', '12']);
  s.seen.length = 0;
  await b.letters(AFTER);
  expect(s.seen.filter(l => /ENVELOPE|BODY/.test(l))).toEqual([]);
  s.validity = 8;
  s.mails[0]!.subject = 'Another';
  const anew = (await b.letters(AFTER))!.value!;
  expect(anew.map(l => l.id)).toEqual([12, 11, 10].map(u => `${SINCE}:8:${u}`));
  expect(anew[2]!.subject).toBe('Another');
});

test('refused: once per question, and what is no refusal', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-24T10:00:00Z') });
  const s = imapServer('imap.example.test');
  for (const [refuse, why] of [['[AUTHENTICATIONFAILED] Invalid credentials', 'AUTHENTICATIONFAILED'], ['[ALERT] Application-specific password required: https://example.test (Failure)', 'ALERT'],
    ['[ALERT] Please log in via your web browser (Failure)', 'ALERT'], ['wrong', 'NO'], ['Login failed, please try again', 'NO']] as const) {
    s.refuse = refuse; s.logins.length = 0;
    expect(await box().counts()).toEqual({ value: null, why, signIn: 'refused' });
    expect(s.logins).toHaveLength(1);
  }
  // the server's own trouble, by its code or, with none that tells, by its words: nothing is said of the password, and it is left alone for a while
  for (const [refuse, code] of [['[UNAVAILABLE] later', 'UNAVAILABLE'], ['[LIMIT] later', 'LIMIT'], ['[INUSE] later', 'INUSE'], ['[ALERT] Too many simultaneous connections. (Failure)', 'ALERT'],
    ['[ALERT] Account exceeded command or bandwidth limits. (Failure)', 'ALERT'], ['Temporary System Error (Failure)', 'NO']] as const) {
    s.refuse = refuse; s.logins.length = 0;
    const b = box();
    expect(await b.counts()).toEqual({ value: null, why: code });
    expect(await b.letters(AFTER)).toEqual({ value: null, why: code });
    expect(s.logins).toHaveLength(1);
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
    s.refuse = '';
    expect(await b.counts()).toMatchObject({ value: '3/0/5000', signIn: 'taken' });
  }
  s.bye = true; s.logins.length = 0; // shut down before a password was sent: no answer
  expect([await box().counts(), s.logins.length]).toEqual([null, 0]);
});

test('the connection is kept, one for each account; lost: a new one at the next question; close() closes it', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10)] }), other = imapServer('imap.other.test', { user: 'two@other.test' });
  const a = box(), b = box({ ...LOGIN, user: 'two@other.test', server: 'imap.other.test', since: SINCE + 1 });
  await a.counts(); await a.letters(AFTER); await a.counts(); await b.counts();
  expect([s.sockets.length, s.logins.length, other.sockets.length]).toEqual([1, 1, 1]);
  s.drop();
  await vi.waitFor(async () => expect((await a.counts())?.value).toBe('3/1/5000'));
  expect([s.sockets.length, s.open(), other.sockets.length]).toEqual([2, 1, 1]);
  a.close!();
  await vi.waitFor(() => expect(s.open()).toBe(0));
  expect(await a.counts()).toBeNull(); // a mailbox taken away signs in no more
  expect([s.sockets.length, other.open()]).toEqual([2, 1]);
  expect((await b.counts())!.value).toBe('3/0/5000');
});

test('a login being checked leaves no connection behind', async () => {
  const s = imapServer('imap.example.test');
  expect(await box().check()).toMatchObject({ value: '3/0/5000', signIn: 'taken' });
  await vi.waitFor(() => expect([s.sockets.length, s.open()]).toEqual([1, 0]));
  expect(await box({ ...LOGIN, password: 'wrong' }).check()).toMatchObject({ value: null, signIn: 'refused' });
});

test('no answer in 15 s: null, the next question goes; 60 s for the letters', async () => {
  await import('imapflow');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const s = imapServer('imap.example.test', { mails: [letter(10)] }), b = box();
  const ends = async (q: Promise<unknown>, ms: number) => {
    let done: unknown = 'waits';
    void q.then(v => { done = v; });
    await vi.advanceTimersByTimeAsync(ms - 100);
    const before = done;
    await vi.advanceTimersByTimeAsync(200);
    return [before, done];
  };
  s.silent = true;
  expect(await ends(b.counts(), 15_000)).toEqual(['waits', null]); // no greeting
  s.silent = false;
  expect((await b.counts())!.value).toBe('3/1/5000');
  s.silent = true;
  expect(await ends(b.counts(), 15_000)).toEqual(['waits', null]);
  s.silent = false;
  await b.counts();
  s.silent = true;
  expect(await ends(b.letters(AFTER), 60_000)).toEqual(['waits', null]);
  s.silent = false;
  expect((await b.letters(AFTER))!.value).toHaveLength(1);
  expect(s.open()).toBe(1); // the late ones are closed, not left behind
});

test('no connection: null, said in the log once till it is there again', async () => {
  const s = imapServer('imap.example.test', { off: 'ENOTFOUND' }), b = box();
  expect([await b.counts(), await b.counts()]).toEqual([null, null]);
  s.off = 'CERT_HAS_EXPIRED';
  expect(await b.counts()).toBeNull();
  s.off = '';
  expect((await b.counts())!.value).toBe('3/0/5000');
  s.off = 'CERT_HAS_EXPIRED';
  s.drop();
  await new Promise(r => setTimeout(r, 20)); // seen here before the next question
  await b.counts(); await b.counts();
  expect(logs).toEqual(['no connection (ENOTFOUND)', 'no connection (CERT_HAS_EXPIRED)', 'no connection (CERT_HAS_EXPIRED)']);
});

test('a connection broken off in the middle of a request: no answer, not an empty or a refused one', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10)] }), b = box();
  for (const dies of ['STATUS', 'EXAMINE', 'SEARCH', 'FLAGS', 'ENVELOPE', 'BODY.PEEK']) {
    s.dies = dies;
    expect([dies, await (dies === 'STATUS' ? b.counts() : b.letters(AFTER))]).toEqual([dies, null]);
    s.dies = '';
    expect([dies, (await b.counts())!.value]).toEqual([dies, '3/1/5000']);
  }
  expect((await b.letters(AFTER))!.value).toHaveLength(1);
});

test('Gmail: the Primary tab, the letter\'s own page, dots and + in the address', async () => {
  const s = imapServer('imap.gmail.com', { gmail: true, user: GMAIL.user, mails: [
    letter(10, { to: 'olenapryklad+shop@googlemail.com', thread: '1819999999999999998', at: '18-Dec-2026 10:00:00 +0200' }), letter(11, { to: 'someone@gmail.com', thread: '18' }), letter(12, { to: 'OLENA.pryklad@gmail.com', at: '19-Dec-2026 10:00:00 +0200' }),
  ] });
  const b = box(GMAIL);
  expect(b.page).toBe('https://mail.google.com/mail/u/?authuser=Olena.Pryklad%40gmail.com');
  expect((await b.letters(AFTER))!.value!.map(l => l.link)).toEqual(['', `${b.page}#all/${1819999999999999998n.toString(16)}`]);
  expect(s.seen.find(l => l.startsWith('UID SEARCH'))).toContain('X-GM-RAW category:primary');
  s.gmail = false; // the antivirus in the middle may hide what Gmail can do: the whole Inbox then
  expect((await box(GMAIL).letters(AFTER))!.value).toHaveLength(2);
  const other = box({ ...LOGIN, url: 'https://mail.example.test/' });
  expect([other.page, box().page]).toEqual(['https://mail.example.test/', '']);
});

// 2026-12-24: a letter opened by its link stayed unread in Gmail itself. That one alone is marked, by the user's click
test('Gmail: a letter marked read here is so there, no other; the Inbox is only looked at again after', async () => {
  const s = imapServer('imap.gmail.com', { gmail: true, user: GMAIL.user, mails: [letter(10, { thread: '18' }), letter(11, { thread: '19' })] }), b = box(GMAIL);
  const ids = (await b.letters(AFTER))!.value!.map(l => l.id);
  s.seen.length = 0;
  expect(await b.markRead([ids[0]!])).toEqual({ value: true, why: 'OK', signIn: 'taken' });
  expect(s.mails.map(m => m.flags)).toEqual([undefined, '\\Seen']);
  expect(s.seen.filter(l => !/^L(IST|SUB) /.test(l)).map(l => l.replace(/\(.*/, '').trim())).toEqual(['SELECT INBOX', 'UID STORE 11 +FLAGS', 'EXAMINE INBOX']);
  expect((await b.letters(AFTER))!.value!.map(l => l.unread)).toEqual([false, true]);
  s.validity = 8; // the numbers are other letters' now
  s.seen.length = 0;
  expect((await b.markRead([ids[1]!]))!.value).toBe(null);
  expect(s.seen.some(l => l.includes('STORE'))).toBe(false);
  s.validity = 7; s.no = 'STORE';
  expect(await b.markRead([ids[1]!])).toEqual({ value: null, why: expect.any(String), signIn: 'taken' });
  expect(s.seen.at(-1)).toContain('EXAMINE');
});
test('another mail: several letters marked read at once, the rest as they were', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10), letter(11), letter(12)] }), b = box(), ids = (await b.letters(AFTER))!.value!.map(l => l.id);
  s.seen.length = 0;
  expect((await b.markRead([ids[0]!, ids[2]!]))!.value).toBe(true);
  expect(s.mails.map(m => m.flags)).toEqual(['\\Seen', undefined, '\\Seen']);
  expect(s.seen.filter(l => l.includes('STORE'))).toHaveLength(1);
});
test('nothing of the login or the server\'s words in the log or in why', async () => {
  const s = imapServer('imap.example.test', { mails: [letter(10)] }), whys: unknown[] = [];
  const console_ = (['log', 'warn', 'error', 'info'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
  s.refuse = '[me@example.test] Secr3t-word is wrong for me@example.test';
  whys.push(await box().counts());
  s.refuse = ''; s.no = 'STATUS';
  whys.push(await box().counts());
  s.no = 'EXAMINE';
  whys.push(await box().letters(AFTER));
  s.off = 'a word of me@example.test';
  whys.push(await box().counts());
  expect(whys).toEqual([{ value: null, why: 'NO', signIn: 'refused' }, { value: null, why: 'NO', signIn: 'taken' }, { value: null, why: 'SERVERBUG', signIn: 'taken' }, null]);
  expect(logs).toEqual(['no connection (?)']);
  for (const c of console_) expect(c).not.toHaveBeenCalled();
});
