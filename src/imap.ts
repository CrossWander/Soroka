// Any mail with IMAP as a kind of mailbox (mailbox.ts): its letters alone, no calendar. The protocol is imapflow's; TLS only. The
// Inbox is only looked at (EXAMINE, BODY.PEEK): nothing here moves or deletes a letter, nor marks one as read but the one the user
// opened from Soroka, in Gmail (opened). Apart from Electron.
import tls from 'node:tls';
import type { FetchMessageObject, FetchQueryObject, ImapFlow, MessageStructureObject } from 'imapflow';
import { decode, oneLine, type Answer, type Letter, type Login, type Mailbox } from './mailbox';

const DAY = 86_400_000, AGAIN = 10 * 60_000, MOST = 500; // MOST: letters looked at
// The server's own trouble, not a word about the password (imapflow calls any NO to a sign-in a refused one)
const BUSY = new Set(['UNAVAILABLE', 'INUSE', 'LIMIT', 'SERVERBUG', 'CONTACTADMIN', 'THROTTLED', 'OVERQUOTA']);
type Failure = { authenticationFailed?: boolean; responseStatus?: string; serverResponseCode?: unknown; response?: unknown; code?: unknown };
// Gmail says «too many connections» with the same ALERT as «an app password is needed», or with no code at all: by its words then
const later = (e: Failure, why: string) => BUSY.has(why) || (/^(?:ALERT|NO)$/.test(why) && /too many|exceeded|temporar/i.test(String(e.response)));
// the server's code, never its words: they may have the address in them
const codeOf = (e: Failure) => (/^[A-Z-]{2,30}$/.test(String(e.serverResponseCode)) ? String(e.serverResponseCode) : 'NO');
// as Soroka names itself: the library would add its own version and address
const SELF = { name: 'Soroka', version: false as const, vendor: false as const, 'support-url': false as const };

// The part with the letter's words: the first plain text, else the first HTML; not of an attachment or a letter sent inside it
function wordsOf(whole?: MessageStructureObject) {
  const parts = (p: MessageStructureObject): MessageStructureObject[] =>
    (p.disposition === 'attachment' || p.type === 'message/rfc822' ? [] : p.childNodes ? p.childNodes.flatMap(parts) : [p]);
  const all = whole ? parts(whole) : [];
  return all.find(p => p.type === 'text/plain') ?? all.find(p => p.type === 'text/html');
}
const most = (p: MessageStructureObject) => (p.type === 'text/html' ? 8000 : 2000); // bytes: HTML begins with its styles
const NAMED: Record<string, string> = { laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bdquo: '„', copy: '©', reg: '®', trade: '™', euro: '€' };
const bare = (html: string) => html.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/<(head|style|script)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ').replace(/<[^>]*(?:>|$)/g, ' ')
  .replace(/&(?!(?:lt|gt|amp|quot|apos);)([a-z]+\d*);/gi, (_, name: string) => NAMED[name.toLowerCase()] ?? ' ');
// The first words in the beginning of that part, which may end anywhere; '' when they cannot be read
function firstWords(got: Buffer, part: MessageStructureObject) {
  try {
    const raw = got.subarray(0, most(part)).toString('latin1'); // an antivirus in the middle may give the part whole
    const bytes = part.encoding === 'base64' ? Buffer.from(raw, 'base64') : Buffer.from(part.encoding !== 'quoted-printable' ? raw
      : raw.replace(/=[ \t]*\r?\n|=[\da-f]?$/gi, '').replace(/=([\da-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))), 'latin1');
    const text = new TextDecoder(part.parameters?.charset ?? 'utf-8').decode(bytes, { stream: true }); // stream: a character cut in two is left out
    return oneLine(part.type === 'text/html' ? decode(bare(text)) : text);
  } catch { return ''; }
}

export const imapHost = (login: Login) => (login.kind === 'gmail' ? 'imap.gmail.com' : login.server ?? '');

// What came before the server's NO is kept: one broken letter does not hide the others
async function rows(c: ImapFlow, uids: number[], query: FetchQueryObject, each: (m: FetchMessageObject) => void) {
  try { for await (const m of c.fetch(uids, query, { uid: true })) each(m); } catch (e) { if (!c.usable) throw e; }
}

export function imap(login: Login, say: (line: string) => void): Mailbox {
  const gmail = login.kind === 'gmail', page = gmail ? `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(login.user)}` : login.url;
  // Gmail's own rule: the dots in a name are nothing, nor is what comes after a +
  const plain = (address = '') => {
    const [name = '', host = ''] = address.trim().toLowerCase().split('@');
    return gmail ? `${name.split('+')[0]!.replace(/\./g, '')}@${host === 'googlemail.com' ? 'gmail.com' : host}` : `${name}@${host}`;
  };
  const me = plain(login.user);

  // One connection, kept between the looks: a sign-in each minute may be taken for an attack. After 5 minutes with no question
  // (nobody at the computer) imapflow closes it by itself, and the next question makes another
  let client: ImapFlow | null = null, closed = false;
  let busy: { why: string; at: number } | null = null; // the server would not sign anyone in: left alone for 10 minutes
  let away = ''; // why there is no connection, as said in the log
  const close = () => { client?.close(); client = null; };
  async function timed<T>(ms: number, work: Promise<T>) {
    let late: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([work, new Promise<never>((_, no) => { late = setTimeout(() => { no({ code: 'ETIMEOUT' }); close(); }, ms); })]);
    } finally { clearTimeout(late); }
  }
  async function connected() {
    if (client?.usable) return client;
    const { ImapFlow } = await import('imapflow'); // 0.24 s: only once there is such a mailbox
    if (closed) throw { code: 'closed' }; // taken away meanwhile: signs in no more
    const c = client = new ImapFlow({ host: imapHost(login), port: 993, secure: true, auth: { user: login.user, pass: login.password },
      logger: false, disableAutoIdle: true, clientInfo: SELF,
      tls: { ca: [...tls.getCACertificates('default'), ...tls.getCACertificates('system')] } }); // an antivirus that looks into mail has its root in Windows' list
    c.on('error', () => {}); // the question gets it too; with none asked the next one finds the connection gone
    await timed(15_000, c.connect());
    return c;
  }
  async function question<T>(ms: number, of: (c: ImapFlow) => Promise<T | null>): Promise<Answer<T>> {
    if (busy && Date.now() - busy.at < AGAIN) return { value: null, why: busy.why };
    busy = null;
    try {
      const c = await connected();
      let value: T | null = null, why = 'NO';
      try { value = await timed(ms, of(c)); } catch (e) { if (!c.usable) throw e; why = codeOf(e as Failure); }
      if (value === null && !c.usable) throw { code: 'lost' }; // a request lost with its connection may look like a NO
      away = '';
      return { value, why: value === null ? why : 'OK', signIn: 'taken' };
    } catch (e) {
      close();
      const f = e as Failure, why = codeOf(f), code = /^\w{2,60}$/.test(String(f.code)) ? String(f.code) : '?';
      if (f.authenticationFailed && f.responseStatus) { // answered; without it the server went away before
        if (!later(f, why)) return { value: null, why, signIn: 'refused' };
        busy = { why, at: Date.now() };
        return { value: null, why };
      }
      if (!closed && code !== away) say(`no connection (${away = code})`);
      return null;
    }
  }

  // The letters read before, by their number in the Inbox; validity: whose numbers they are; part: where the first words are, till they are read
  let validity = '', known = new Map<number, { letter: Letter; part?: MessageStructureObject }>();
  async function letters(c: ImapFlow, after: number): Promise<Letter[] | null> {
    const inbox = String((await c.mailboxOpen('INBOX', { readOnly: true })).uidValidity);
    if (inbox !== validity) { validity = inbox; known = new Map(); }
    // SINCE knows the server's days alone: from the day before. Of Gmail only the tab that its own app tells of
    const when = { since: new Date(after - DAY), ...(gmail && c.capabilities.has('X-GM-EXT-1') ? { gmraw: 'category:primary' } : {}) };
    let found = await c.search(when, { uid: true });
    if (!found) return null;
    // more than are looked at, mostly to lists: they would hide the user's own, so the server picks those out
    if (found.length > MOST) found = (await c.search({ ...when, to: login.user }, { uid: true })) || found;
    const uids = found.sort((a, b) => a - b).slice(-MOST), flags = new Map<number, Set<string>>();
    if (uids.length) for (const m of await c.fetchAll(uids, { flags: true }, { uid: true })) if (m.uid && m.flags) flags.set(m.uid, m.flags);
    known = new Map([...known].filter(([uid]) => flags.has(uid)));
    const fresh = uids.filter(uid => flags.has(uid) && !known.has(uid));
    if (fresh.length) await rows(c, fresh, { envelope: true, bodyStructure: true, internalDate: true, threadId: true }, m => {
      if (!m.uid || !m.envelope) return; // another letter's flags, told by the way
      const { from, to, subject, date } = m.envelope, toMe = !!to?.some(x => plain(x.address) === me);
      known.set(m.uid, { part: toMe ? wordsOf(m.bodyStructure) : undefined, letter: { id: `${login.since}:${validity}:${m.uid}`, from: oneLine(from?.[0]?.name) || oneLine(from?.[0]?.address), subject: oneLine(subject),
        text: '', at: +new Date(m.internalDate ?? date ?? NaN), link: gmail && /^\d+$/.test(m.threadId ?? '') ? `${page}#all/${BigInt(m.threadId!).toString(16)}` : '', toMe, unread: false } });
    });
    const mine = [...known].filter(([uid, { letter: l }]) => l.toMe && l.at > after && !flags.get(uid)!.has('\\Deleted')).sort(([i, a], [j, b]) => b.letter.at - a.letter.at || j - i).slice(0, 100);
    const alike = new Map<string, number[]>(); // the letters whose words are in the same place go in one request
    for (const [uid, { part: p }] of mine) {
      const place = p ? `${p.part ?? '1'} ${most(p)}` : '';
      if (place) alike.set(place, [...alike.get(place) ?? [], uid]);
    }
    for (const [place, of] of alike) {
      const [key = '', max] = place.split(' ');
      await rows(c, of, { bodyParts: [{ key, start: 0, maxLength: Number(max) }] }, m => {
        const got = m.bodyParts?.get(key), k = known.get(m.uid);
        if (!m.bodyParts || !k?.part) return;
        if (got) k.letter.text = firstWords(got, k.part);
        k.part = undefined;
      });
    }
    return mine.map(([uid, { letter }]) => ({ ...letter, unread: !flags.get(uid)!.has('\\Seen') }));
  }

  const box: Mailbox = {
    page,
    counts: () => question(15_000, async c => {
      const s = await c.status('INBOX', { unseen: true, messages: true, uidNext: true });
      return s && s.unseen !== undefined && s.messages !== undefined ? `${s.unseen}/${s.messages}/${s.uidNext}` : null;
    }),
    letters: after => question(60_000, c => letters(c, +after)),
    // Gmail does not mark a letter opened by its link (2026-12-24): that one is marked here (the user: «делай отметку прочитанным в самом Gmail»)
    ...(gmail ? { opened: (id: string) => question(15_000, async c => {
      const [, of, uid] = id.split(':');
      try { // the numbers may be other letters' by now
        return String((await c.mailboxOpen('INBOX')).uidValidity) === of && await c.messageFlagsAdd(uid!, ['\\Seen'], { uid: true }) || null;
      } finally { if (c.usable) await c.mailboxOpen('INBOX', { readOnly: true }); }
    }) } : {}),
    async check() { try { return await box.counts(); } finally { close(); } },
    close() { closed = true; close(); },
  };
  return box;
}
