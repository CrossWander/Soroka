// A made-up IMAP server in memory, given in place of tls.connect (imap.test.ts, accounts.test.ts): no network at all, as an
// antivirus rewrites IMAP even inside the computer. It answers the few requests src/imap.ts makes and keeps every one it got.
import tls from 'node:tls';
import { duplexPair, type Duplex } from 'node:stream';
import { vi } from 'vitest';

type Part = { type: string; charset?: string; encoding?: string; bytes: Buffer; attached?: boolean };
export type Mail = { uid: number; at?: string; flags?: string; from?: string; to?: string; subject?: string; thread?: string; parts?: Part[] };

export const word = (bytes: Buffer | string, charset = 'utf-8') => `=?${charset}?B?${Buffer.from(bytes).toString('base64')}?=`;
export const text = (s: string, over: Partial<Part> = {}): Part => ({ type: 'plain', charset: 'utf-8', encoding: 'base64', bytes: Buffer.from(Buffer.from(s).toString('base64')), ...over });
export const quoted = (bytes: Buffer | string) => Buffer.from([...Buffer.from(bytes)].map(b => `=${b.toString(16).toUpperCase().padStart(2, '0')}`).join('').replace(/(.{72})/g, '$1=\r\n'));

const str = (s?: string) => (s === undefined ? 'NIL' : `"${s.replace(/["\\]/g, '\\$&')}"`);
const person = (s?: string) => { // 'Name <a@b>' or 'a@b', several by a comma
  if (!s) return 'NIL';
  return `(${s.split(',').map(one => { const m = /^(?:(.*) )?<?([^<>\s]*)@([^<>\s]*?)>?$/.exec(one.trim())!; return `(${str(m[1])} NIL ${str(m[2])} ${str(m[3])})`; }).join('')})`;
};
const part = (p: Part) => `("TEXT" "${p.type.toUpperCase()}" ${p.charset ? `("CHARSET" "${p.charset}")` : 'NIL'} NIL NIL ${str(p.encoding ?? '7BIT')} ${p.bytes.length} 1 NIL ${p.attached ? '("ATTACHMENT" NIL)' : 'NIL'} NIL)`;
const structure = (ps: Part[]) => (ps.length === 1 ? part(ps[0]!) : `(${ps.map(part).join('')} "ALTERNATIVE" ("BOUNDARY" "x") NIL NIL)`);

export function imapServer(host: string, over: Partial<ReturnType<typeof make>> = {}) {
  const s = Object.assign(make(host), over);
  servers.set(host, s);
  return s;
}
const make = (host: string) => ({
  host, user: 'me@example.test', password: 'Secr3t-word', gmail: false, validity: 7, unseen: 3, mails: [] as Mail[],
  refuse: '', // the sign-in's NO, whole: '[ALERT] words'
  no: '', // a request that has this in it gets a NO
  bye: false, // shuts down while greeting: before any password
  dies: '', // a request that has this in it breaks the connection
  silent: false, // hears and does not answer
  whole: false, // gives the body whole, whatever was asked for: as an antivirus in the middle does
  off: '', // no connection: the error's code
  seen: [] as string[], logins: [] as string[], sockets: [] as Duplex[], options: null as tls.ConnectionOptions | null,
  drop() { for (const x of this.sockets) x.destroy(); },
  open() { return this.sockets.filter(x => !x.destroyed && !x.readableEnded).length; },
});
const servers = new Map<string, ReturnType<typeof make>>();

export function standIn() {
  servers.clear();
  vi.spyOn(tls, 'connect').mockImplementation(((o: tls.ConnectionOptions, up: () => void) => {
    const s = servers.get(String(o.host)), [client, end] = duplexPair();
    Object.assign(client, { setTimeout() {}, setKeepAlive() {}, setNoDelay() {}, ref() {}, unref() {}, authorized: true, getPeerCertificate: () => ({}), getCipher: () => null, getProtocol: () => null });
    if (!s || s.off) { queueMicrotask(() => client.destroy(Object.assign(new Error('the server\'s own words'), { code: s?.off ?? 'ENOTFOUND' }))); return client; }
    s.options = o;
    s.sockets.push(end);
    serve(s, end);
    queueMicrotask(up);
    return client;
  }) as unknown as typeof tls.connect);
}

function serve(s: ReturnType<typeof make>, end: Duplex) {
  const say = (line: string) => { if (!s.silent && !end.destroyed) end.write(Buffer.from(`${line}\r\n`, 'latin1')); };
  let got = '', signing = ''; // signing: the tag of a sign-in whose name and password come on the next line
  let writable = false; // the Inbox opened by SELECT, not only looked at
  end.on('error', () => {});
  end.on('data', d => { got += d.toString('latin1'); let i: number; while ((i = got.indexOf('\r\n')) >= 0) { const line = got.slice(0, i); got = got.slice(i + 2); one(line); } });
  say('* OK ready');
  function one(line: string) {
    if (signing) return signIn(line);
    const [tag, first = '', second = ''] = line.split(' '), cmd = (first === 'UID' ? second : first).toUpperCase();
    s.seen.push(line.slice(tag!.length + 1));
    const ok = (words = 'done') => say(`${tag} OK ${words}`);
    if (s.dies && line.includes(s.dies)) return void end.destroy();
    if (s.no && line.includes(s.no)) return say(`${tag} NO [SERVERBUG] the server's own words for ${s.user}`);
    if (s.bye) { say(`* BYE shutting down\r\n${tag} OK done`); return void end.end(); }
    if (cmd === 'CAPABILITY') { say(`* CAPABILITY IMAP4rev1 ID UNSELECT AUTH=PLAIN${s.gmail ? ' X-GM-EXT-1' : ''}`); return ok(); }
    if (cmd === 'AUTHENTICATE') { signing = tag!; return say('+ '); }
    if (cmd === 'STATUS') { say(`* STATUS INBOX (UNSEEN ${s.unseen} MESSAGES ${s.mails.length} UIDNEXT 5000)`); return ok(); }
    if (cmd === 'EXAMINE' || cmd === 'SELECT') { writable = cmd === 'SELECT'; say(`* ${s.mails.length} EXISTS\r\n* OK [UIDVALIDITY ${s.validity}] x\r\n* OK [UIDNEXT 5000] x\r\n* FLAGS (\\Seen)`); return ok(writable ? '[READ-WRITE] done' : '[READ-ONLY] done'); }
    if (cmd === 'SEARCH') { say(`* SEARCH ${s.mails.filter(m => !/ TO /.test(line) || (m.to ?? s.user).toLowerCase().includes(s.user.toLowerCase())).map(m => m.uid).join(' ')}`); return ok(); }
    if (cmd === 'FETCH') { fetch(line); return ok(); }
    if (cmd === 'STORE') {
      if (!writable) return say(`${tag} NO [CANNOT] only looked at`);
      for (const m of s.mails) if (line.split(' ')[3]!.split(',').includes(String(m.uid))) m.flags = '\\Seen';
      return ok();
    }
    if (cmd === 'LOGOUT') { say('* BYE'); ok(); return void end.end(); }
    ok();
  }
  function signIn(line: string) {
    const tag = signing, [, user, password] = Buffer.from(line, 'base64').toString().split('\0');
    signing = '';
    s.logins.push(user!);
    if (s.refuse) return say(`${tag} NO ${s.refuse}`);
    say(user!.toLowerCase() === s.user.toLowerCase() && password === s.password ? `${tag} OK signed in` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials for ${user}`);
  }
  function fetch(line: string) {
    const ranges = line.split(' ')[3]!.split(',').map(r => { const [a, b = a] = r.split(':').map(Number); return [a!, b!] as const; });
    s.mails.forEach((m, i) => {
      if (!ranges.some(([a, b]) => m.uid >= a && m.uid <= b)) return;
      const body = /BODY\.PEEK\[([\d.]+)\](?:<0\.(\d+)>)?/.exec(line), out = [`UID ${m.uid}`];
      if (line.includes('FLAGS')) out.push(`FLAGS (${m.flags ?? ''})`);
      if (line.includes('INTERNALDATE')) out.push(`INTERNALDATE "${m.at ?? '23-Dec-2026 10:05:00 +0200'}"`);
      if (line.includes('X-GM-THRID') && m.thread) out.push(`X-GM-THRID ${m.thread}`);
      if (line.includes('ENVELOPE')) out.push(`ENVELOPE ("Wed, 23 Dec 2026 10:05:00 +0200" ${str(m.subject)} ${person(m.from)} NIL NIL ${person(m.to ?? s.user)} NIL NIL NIL "<${m.uid}@example.test>")`);
      if (line.includes('BODYSTRUCTURE') && m.parts) out.push(`BODYSTRUCTURE ${structure(m.parts)}`);
      if (body) {
        const p = m.parts?.[Number(body[1]) - 1]; // the made-up letters are one level deep
        const bytes = p && (s.whole ? p.bytes : p.bytes.subarray(0, Number(body[2] ?? 1e9)));
        out.push(`BODY[${body[1]}]<0> ${bytes ? `{${bytes.length}}\r\n${bytes.toString('latin1')}` : 'NIL'}`);
      }
      say(`* ${i + 1} FETCH (${out.join(' ')})`);
    });
  }
}
