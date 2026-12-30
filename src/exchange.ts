// On-premises Exchange as a kind of mailbox (mailbox.ts), over EWS: every request signed with the login; the texts are ews.ts'.
// The server takes NTLM only (2026-12-23: 401 with Negotiate and NTLM, no Basic), and this Windows account is not in the
// mail's domain: Chromium signs in with the login given on the request's 'login' event.
import { net, session } from 'electron';
import { ewsUrl, calendarRequest, bodiesRequest, inboxRequest, lettersRequest, itemsRequest, readRequest, parseMeetings, parseBodies, parseInbox, parseLetters, parseItems, allDone } from './ews';
import type { Answer, Calendar, Letters, Login } from './mailbox';

// A SOAP request to EWS with this login: the answer, or null with none in 15 s (no VPN; counted from the start, or one that
// Chromium never took up would stop every read and reminder after it) or a failed request. The login is
// given once per request (a second ask means it was refused: never sent again), only to the mail's host, never a proxy;
// a redirect fails the request. The login Chromium kept from the request before is forgotten first: it sent that one by
// itself, so a refused password went twice, and a new wrong one passed by the old one's word (tried 2026-12-23).
// A session of its own for each login: Windows signs in a connection, not a request, so on a shared one a login's question could go
// over a connection signed in with another's
const MOST = 20 * 1024 * 1024; // of an answer, as of a calendar's file (icalLink.ts)
const sessionOf = (login: Login) => `mail-${login.since}`;
async function post(login: Login, body: string): Promise<{ status: number; text: string } | null> {
  let url: string, host: string;
  try { url = ewsUrl(login.url); host = new URL(url).hostname; } catch { return null; }
  const start = Date.now(), WAIT = 15_000;
  let late: NodeJS.Timeout | undefined;
  const forgotten = await Promise.race([session.fromPartition(sessionOf(login)).clearAuthCache().then(() => true), new Promise<false>(r => { late = setTimeout(r, WAIT, false); })]);
  clearTimeout(late);
  if (!forgotten) return null;
  return new Promise(resolve => {
    const req = net.request({ method: 'POST', url, redirect: 'error', partition: sessionOf(login) });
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
      let size = 0;
      res.on('data', c => { chunks.push(c); if ((size += c.length) > MOST) { req.abort(); none(); } });
      res.on('error', none); // the connection lost mid-answer: not heard here, it would be Electron's error dialog
      res.on('end', () => { clearTimeout(timer); resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', none);
    req.setHeader('Content-Type', 'text/xml; charset=utf-8');
    req.write(body);
    req.end();
  });
}

// The letter's page on the mail's own address: from the server's link its path and query alone, never its host (a server may
// go by an inner name, and a card must open nothing but the mail); '' for one that names no letter
function letterUrl(link: string, site: string) {
  try {
    const own = new URL(site), u = new URL(link, `${own.origin}${own.pathname.replace(/\/?$/, '/')}`);
    return /^https?:$/.test(u.protocol) && /[?&](?:ItemID|id)=/i.test(u.search) ? `${own.origin}${u.pathname}${u.search}` : '';
  } catch { return ''; }
}

export function exchange(login: Login) {
  // An answer the parser throws at (a character code that is none) is one without a value: the login was taken all the same
  async function answer<T>(body: string, parse: (xml: string) => T | null): Promise<Answer<T>> {
    const r = await post(login, body), code = /<\w+:ResponseCode[^<>]*>(Error\w{2,60})</.exec(r?.text ?? '')?.[1];
    const why = `${r?.status}${code ? ` ${code}` : ''}`; // the server's own name for what is wrong
    if (r?.status === 200) {
      let value: T | null = null;
      try { value = parse(r.text); } catch { /* none */ }
      return { value, why, signIn: 'taken' };
    }
    return r && { value: null, why, ...(r.status === 401 ? { signIn: 'refused' } : {}) };
  }
  const box: Letters & Required<Omit<Calendar, 'big'>> = {
    page: login.url,
    counts: () => answer(inboxRequest, xml => parseInbox(xml) || null),
    letters: after => answer(lettersRequest(after), xml => parseLetters(xml)?.map(l => ({ ...l, link: letterUrl(l.link, login.url) })) ?? null),
    async markRead(ids) {
      const now = await answer(itemsRequest(ids), parseItems);
      return now?.value?.length ? answer(readRequest(now.value), xml => allDone(xml) || null) : now && { ...now, value: now.value && true }; // none is there any more: done
    },
    meetings: (from, to) => answer(calendarRequest(from, to), parseMeetings),
    links: of => answer(bodiesRequest(of), parseBodies),
    async check() { // one read of today's meetings
      await session.fromPartition(sessionOf(login)).closeAllConnections(); // one signed in with the login before would answer for this one
      const day = new Date(); day.setHours(0, 0, 0, 0);
      return box.meetings(day, new Date(day.getTime() + 86_400_000));
    },
  };
  return box;
}
