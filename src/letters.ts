// New letters of the work mail: once a minute, one short card for the unread ones in the Inbox with the user in «To» (the user,
// 2026-12-23: «только не долго светились», «только где я в «Кому»»). Its click opens the letter on the mail's site. Read by
// nobody but the user: nothing marks a letter, logs its words or gives them to the AI. Kept for the bell's list (notices.ts,
// encrypted, a week): who, the subject and the link, never the text.
import { powerMonitor, shell } from 'electron';
import { log, errorText, readJson, writeJson, settings } from './base';
import { t } from './i18n';
import { toast, ding } from './toast';
import { quiet, screenBusy } from './filters';
import { lettersRequest, parseLetters, type Letter } from './ews';
import { ask, mailSite } from './mail';
import { keep } from './notices';

// after: the time from which a letter is new; 0: from the next look on (the first one, or switched off since). listed: the
// newest letter in the bell's list: a letter held back from its card is listed as it comes, once
const KEPT = 'mail-letters.json';
let { after, listed } = readJson(KEPT, { after: 0, listed: 0 });
const from = (at: number) => writeJson(KEPT, { after: after = at, listed });

let lost = false; // the letters could not be read the last time: said in the log once, till they are

async function look() {
  const site = mailSite();
  if (!site) return;
  if (!settings.mailLetters) { if (after) from(0); return; }
  if (!after) from(Date.now());
  if (after < site.savedAt) from(site.savedAt);
  if (powerMonitor.getSystemIdleState(300) !== 'active') return; // nobody there: neither the list nor a card of 4 s is seen
  const r = await ask(lettersRequest(new Date(after)));
  const list = r?.status === 200 ? parseLetters(r.text) : null;
  if (lost !== !list) log((lost = !list) ? `mail: letters not read${r ? ` (${r.status})` : ''}` : 'mail: letters read again');
  if (!list?.length) return;
  const lines = list.filter(l => l.toMe && l.at > listed);
  for (const l of lines) keep({ key: `letter:${l.id}`, kind: 'letter', title: l.from || t('mail.letter'), text: l.subject, at: l.at, open: { letter: letterUrl(l.link, site.url) } });
  if (lines.length) { listed = Math.max(...lines.map(l => l.at)); from(after); }
  if (quiet() || screenBusy()) return lines.length ? log(`mail: ${lines.length} new letters in the list, the card held`) : undefined; // what is still unread after it comes as one
  // a second on: the server's times are whole seconds, and the newest one would come again. ponytail: another letter of that
  // same second that arrives after this look is not told of; keep the ids told if that ever matters
  from(Math.max(...list.map(l => l.at)) + 1000);
  const mine = list.filter(l => l.toMe);
  log(`mail: ${list.length} new letters, ${mine.length} to the user, ${list.filter(l => l.link).length} with a link`);
  if (mine.length) show(mine, site.url);
}

const cut = (s: string) => ([...s].length > 96 ? `${[...s].slice(0, 96).join('').trimEnd()}…` : s);
function show(letters: Letter[], site: string) {
  const [l] = letters, n = letters.length, one = n === 1, url = one ? letterUrl(l.link, site) : site;
  const names = letters.slice(0, 3).map(x => cut([x.from, x.subject].filter(Boolean).join(' · ')) || t('mail.letter'));
  toast({ title: `✉ ${one ? l.from || t('mail.letter') : t('mail.letters', { n })}`, tone: 'accent', full: true,
    message: (one ? [cut(l.subject), cut(l.text)] : [...names, n > 3 ? t('mail.lettersMore', { n: n - 3 }) : '']).filter(Boolean).join('\n'),
    click: () => void shell.openExternal(url),
    ...(url === site ? {} : { actions: [{ label: t('mail.box'), run: () => void shell.openExternal(site) }] }) }); // the letter's own page has no way to the mailbox
  ding(false);
}
// The letter's page on the mail's own address: from the server's link its path and query alone, never its host (a server may
// go by an inner name, and a card must open nothing but the mail); one that names no letter: the mail itself
function letterUrl(link: string, site: string) {
  try {
    const own = new URL(site), u = new URL(link, `${own.origin}${own.pathname.replace(/\/?$/, '/')}`);
    return /^https?:$/.test(u.protocol) && /[?&](?:ItemID|id)=/i.test(u.search) ? `${own.origin}${u.pathname}${u.search}` : site;
  } catch { return site; }
}

export function startLetters() {
  let asking = false; // one look at a time: with no VPN it takes 15 s
  const tick = () => {
    if (asking) return;
    asking = true;
    void look().catch(e => log('mail:', errorText(e))).finally(() => { asking = false; });
  };
  tick();
  setInterval(tick, 60_000);
}
