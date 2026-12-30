// A calendar by its secret iCal link (mailbox.ts Calendar): Google's «Secret address in iCal format», a published Outlook calendar, any
// other's. The whole file comes at each question, as Google knows no «changed since»; the meetings are worked out in a thread of
// their own (icalWorker.ts), and only once the file changed. The link is as secret as a password: whoever has it reads the
// calendar. So it is never logged, nor any error's own text, which may have it inside.
import { net } from 'electron';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Job, meetingsIn } from './ical';
import type { Answer, Calendar, Login, MailMeeting } from './mailbox';

const MOST = 20 * 1024 * 1024, WAIT = 15_000, WORK = 30_000, FRESH = 55_000, AGAIN = 10 * 60_000, BIG = 2 * 1024 * 1024; // BIG: some 1500 meetings
const GONE = new Set(['401', '403', '404', '410', 'page']); // the link opens no calendar

// The link as typed; throws at one that is none
export function linkUrl(typed: string) {
  const url = new URL(typed.trim().replace(/^webcal:/i, 'https:'));
  if (url.protocol !== 'https:') throw new Error('not https');
  return url.href;
}

// The file, or why there is none: the server's status, 'page' for something else than a calendar, 'big'. Rejects with no answer.
// Not net.fetch: its answer does not say where a redirect led (Electron 45)
const read = (url: string) => new Promise<{ text: string } | { why: string }>((done, none) => {
  const req = net.request({ url, redirect: 'manual', credentials: 'omit', cache: 'no-store' });
  const end = (r: { text: string } | { why: string }) => { clearTimeout(late); done(r); };
  const fail = (code: string) => { clearTimeout(late); none(new Error(code)); };
  const late = setTimeout(() => { fail('ERR_TIMED_OUT'); req.abort(); }, WAIT); // from the start, to the file's last byte
  req.on('redirect', (_status, _method, to) => { if (to.startsWith('https:')) return req.followRedirect(); fail('ERR_NOT_HTTPS'); req.abort(); });
  req.on('error', e => fail(/\bERR_[A-Z_]+/.exec(e.message)?.[0] ?? '?'));
  req.on('response', res => {
    if (res.statusCode !== 200) { end({ why: String(res.statusCode) }); return req.abort(); }
    const chunks: Buffer[] = [];
    let size = 0;
    res.on('data', c => { chunks.push(c); if ((size += c.length) > MOST) { end({ why: 'big' }); req.abort(); } });
    res.on('error', () => fail('ERR_LOST')); // in the middle of the file: not heard here, it would be Electron's error dialog
    res.on('end', () => { const text = new TextDecoder().decode(Buffer.concat(chunks)); end(/^\s*BEGIN:VCALENDAR/i.test(text) ? { text } : { why: 'page' }); });
  });
  req.end();
});

// A thread for one question, ended with it: a file may take longer than any answer is waited for
const workOut = (job: Job) => new Promise<ReturnType<typeof meetingsIn> | 'slow' | 'broken'>(done => {
  const worker = new Worker(path.join(__dirname, 'icalWorker.js'), { workerData: job });
  let over = false;
  const end = (r: ReturnType<typeof meetingsIn> | 'slow' | 'broken') => { if (over) return; over = true; clearTimeout(late); void worker.terminate(); done(r); };
  const late = setTimeout(end, WORK, 'slow');
  worker.once('message', end);
  worker.once('error', () => end('broken'));
  worker.once('exit', () => end('broken'));
});

export function icalLink(login: Login, say: (line: string) => void): Calendar {
  const url = linkUrl(login.ical!), gmail = login.kind === 'gmail';
  let file = '', readAt = 0; // the last calendar that came, and when
  let trouble: { answer: Answer<never>; at: number } | null = null; // answered, but with no calendar: not asked again for 10 minutes
  let away = false, unread = 0; // as said in the log
  const known = new Map<string, { answer: Answer<MailMeeting[]>; at: number }>(); // by the days asked for, of this file
  async function fresh(): Promise<Answer<never> | 'have it'> {
    if (trouble && Date.now() - trouble.at < AGAIN) return trouble.answer;
    if (!trouble && readAt && Date.now() - readAt < FRESH) return 'have it';
    let r;
    try { r = await read(url); } catch (e) {
      if (!away) say(`no connection to the calendar (${(e as Error).message})`);
      away = true;
      return null;
    }
    away = false;
    if ('why' in r) {
      trouble = { at: Date.now(), answer: { value: null, why: r.why, ...(GONE.has(r.why) ? { signIn: 'refused' as const } : {}) } };
      return trouble.answer;
    }
    trouble = null; readAt = Date.now();
    const text = r.text.replace(/\nDTSTAMP[^\n]*(?=\n)/g, ''); // Google writes there when it answered: another each time
    if (text !== file) { file = text; known.clear(); }
    return 'have it';
  }
  return {
    big: () => file.length > BIG,
    async meetings(from, to) {
      const r = await fresh();
      if (r !== 'have it') return r;
      const days = `${+from} ${+to}`, k = known.get(days);
      if (k && (k.answer!.value || Date.now() - k.at < AGAIN)) return k.answer;
      const got = await workOut({ text: file, from: +from, to: +to, user: login.user, gmail, of: login.since });
      const answer: Answer<MailMeeting[]> = typeof got === 'string' ? { value: null, why: got, signIn: 'taken' } : { value: got.meetings, why: 'OK', signIn: 'taken' };
      known.set(days, { answer, at: Date.now() });
      if (typeof got !== 'string' && got.broken !== unread) say(`meetings of the calendar's file not readable: ${unread = got.broken}`);
      return answer;
    },
  };
}
