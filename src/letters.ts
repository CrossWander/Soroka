// The work mail's letters to the user of the last 7 days: the list behind ✉ (notices.ts) has them as the mailbox does, read or
// not, and a new one gets one short card (the user, 2026-12-23: «только не долго светились», «только где я в «Кому»», the list «по
// типу как Gmail»). A click opens the letter on the mail's site. Read by nobody but the user: nothing marks a letter, logs its
// words or gives them to the AI. On the disk: who, the subject and the link, encrypted; the first words in memory only.
import { powerMonitor, shell } from 'electron';
import { log, errorText, readJson, writeJson, settings } from './base';
import { t } from './i18n';
import { toast, ding } from './toast';
import { quiet, screenBusy } from './filters';
import { inboxRequest, parseInbox, lettersRequest, parseLetters, type Letter } from './ews';
import { ask, mailSite } from './mail';
import { putLetters } from './notices';

// after: a letter received before it gets no card; 0: from the next look on (the first one, or switched off since). told: the
// letters that got theirs, or were read before they could: one marked unread again is no new one. A letter's id, its time
const KEPT = 'mail-letters.json', WEEK = 7 * 86_400_000, AGAIN = 10 * 60_000;
let { after, told } = readJson(KEPT, { after: 0, told: {} as Record<string, number> });
function from(at: number) {
  after = at;
  told = Object.fromEntries(Object.entries(told).filter(([, t]) => t > Date.now() - WEEK - 60_000)); // gone from the list by then
  writeJson(KEPT, { after, told });
}

let box: { of: number; sign: string; at: number; letters: Letter[] } | null = null; // as last read; of: whose (mailSite's savedAt); sign: the Inbox's counts then
let lost = false; // the letters could not be read the last time: said in the log once, till they are
let blind = false; // the server gives no counts: the letters are read every minute then; said once
let said = '', held = 0; // the log's last line of the list; the letters whose card waits

// The letters as they are now, null when they cannot be read. The Inbox's two counts first, a small answer: the letters themselves
// (up to 100, ~1 KB each) only once those changed, and every 10 minutes, as one read and another marked unread change neither
async function letters(site: { url: string; savedAt: number }) {
  if (box?.of !== site.savedAt) box = null;
  const c = await ask(inboxRequest), sign = c?.status === 200 ? parseInbox(c.text) : '';
  if (c && !sign && !blind) { blind = true; log(`mail: the counts not given (${c.status})`); }
  const same = box && sign && sign === box.sign && Date.now() - box.at < AGAIN ? box.letters : null;
  const r = c && !same ? await ask(lettersRequest(new Date(Date.now() - WEEK))) : null;
  if (mailSite()?.savedAt !== site.savedAt) return null; // another login saved meanwhile
  const list = same ?? (r?.status === 200 ? parseLetters(r.text)?.filter(l => l.toMe) : null) ?? null;
  if (lost !== !list) log((lost = !list) ? `mail: letters not read${r ? ` (${r.status})` : ''}` : 'mail: letters read again');
  if (!list || same) return list;
  box = { of: site.savedAt, sign, at: Date.now(), letters: list };
  putLetters(list.map(l => ({ key: `letter:${l.id}`, title: l.from || t('mail.letter'), text: l.subject, words: l.text, at: l.at, unread: l.unread, open: { letter: letterUrl(l.link, site.url) } })));
  const line = `mail: ${list.length} letters of 7 days, ${list.filter(l => l.unread).length} unread`;
  if (line !== said) log(said = line);
  return list;
}

async function look() {
  const site = mailSite();
  if (!site) return;
  if (!settings.mailLetters) { if (after) from(0); } // the switch is the cards': the list goes on
  else if (!after) from(Date.now());
  else if (after < site.savedAt) from(site.savedAt);
  if (powerMonitor.getSystemIdleState(300) !== 'active') return; // nobody there: neither the list nor a card of 4 s is seen
  const list = await letters(site);
  if (!list || !after) return;
  const fresh = list.filter(l => l.at > after - 1000 && !told[l.id]), hold = quiet() || screenBusy(); // the server's times are whole seconds
  const unread = fresh.filter(l => l.unread), done = hold ? fresh.filter(l => !l.unread) : fresh;
  if (done.length) { for (const l of done) told[l.id] = l.at; from(after); }
  if (hold) { if (unread.length > held) log(`mail: ${unread.length} new letters, the card held`); held = unread.length; return; } // what is still unread after it comes as one
  held = 0;
  if (!unread.length) return;
  log(`mail: ${unread.length} new letters, ${unread.filter(l => l.link).length} with a link`);
  show(unread, site.url);
}

const cut = (s: string) => ([...s].length > 96 ? `${[...s].slice(0, 96).join('').trimEnd()}…` : s);
function show(letters: Letter[], site: string) {
  const [l] = letters, n = letters.length, one = n === 1, url = one ? letterUrl(l.link, site) : site;
  const names = letters.slice(0, 3).map(x => cut([x.from, x.subject].filter(Boolean).join(' · ')) || t('mail.letter'));
  toast({ title: `✉ ${one ? l.from || t('mail.letter') : t('mail.letters', { n })}`, tone: 'accent', full: true,
    message: (one ? [cut(l.subject), cut(l.text)] : [...names, n > 3 ? t('mail.lettersMore', { n: n - 3 }) : '']).filter(Boolean).join('\n'),
    click: () => { void shell.openExternal(url); letterOpened(); },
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

let asking = false; // one look at a time: with no VPN it takes 15 s
export function lookNow() {
  if (asking) return;
  asking = true;
  void look().catch(e => log('mail:', errorText(e))).finally(() => { asking = false; });
}
export const letterOpened = () => { setTimeout(lookNow, 10_000); }; // the mail's page marks it read: the list and the count learn that soon
export function startLetters() {
  lookNow();
  setInterval(lookNow, 60_000);
}
