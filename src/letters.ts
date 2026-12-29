// The letters to the user of the last 7 days, of every mailbox (accounts.ts): the list behind ✉ (notices.ts) has them as the
// mailbox does, read or not, and a new one gets one short card (the user, 2026-12-23: «только не долго светились», «только где я в
// «Кому»», the list «по типу как Gmail»). A click opens the letter on the mail's site. Read by nobody but the user: nothing
// logs a letter's words or gives them to the AI, nor marks one as read but by the user's own click: the letter
// opened (letterOpened), the ones ticked (markRead). On the disk: who, the subject and the link, encrypted; the first words in memory only.
import { powerMonitor, shell } from 'electron';
import { log, errorText, readJson, writeJson, settings } from './base';
import { t } from './i18n';
import { toast, ding } from './toast';
import { quiet, screenBusy } from './filters';
import { accounts, alive, onChange, type Account } from './accounts';
import type { Letter } from './mailbox';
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
// A mailbox is gone: nothing of its letters stays, not their ids either. Of the others' all before this moment are told of
onChange(gone => { if (gone) { told = {}; from(after && Date.now()); } });

// Of one mailbox. By the account itself: a login saved again begins anew
type State = {
  asking: boolean; // one look at a time: with no VPN it takes 15 s
  box: { sign: string; at: number; letters: Letter[] } | null; // as last read; sign: the Inbox's counts then
  lost: boolean; // the letters could not be read the last time: said in the log once, till they are
  blind: boolean; // the server gives no counts: the letters are read every minute then; said once
  marking: Set<string>; // the letters the mailbox is being told of as read: a look meanwhile has them unread still
  said: string; held: number; // the log's last line of the list; the letters whose card waits
};
const states = new WeakMap<Account, State>();

function stateOf(a: Account) {
  let s = states.get(a);
  if (!s) states.set(a, s = { asking: false, box: null, lost: false, blind: false, marking: new Set(), said: '', held: 0 });
  return s;
}

const KEY = 'letter:', keyOf = (l: Letter) => KEY + l.id;
const put = (a: Account, list: Letter[]) => putLetters(a.id, list.map(l => { const letter = l.link || a.page;
  return { key: keyOf(l), title: l.from || t('mail.letter'), text: l.subject, words: l.text, at: l.at, unread: l.unread, open: letter ? { letter } : null }; }));
// The letters as they are now, null when they cannot be read. The Inbox's two counts first, a small answer: the letters themselves
// (up to 100, ~1 KB each) only once those changed, and every 10 minutes, as one read and another marked unread change neither
async function letters(a: Account, s: State) {
  const { box } = s, c = await a.letters!.ask(m => m.counts()), sign = c?.value ?? '';
  if (c && !sign && !s.blind) { s.blind = true; a.say(`the counts not given (${c.why})`); }
  const same = box && sign && sign === box.sign && Date.now() - box.at < AGAIN ? box.letters : null;
  const r = c && !same ? await a.letters!.ask(m => m.letters(new Date(Date.now() - WEEK))) : null;
  if (!alive(a)) return null; // another login saved meanwhile
  const list = same ?? r?.value?.filter(l => l.toMe).map(l => (s.marking.has(l.id) ? { ...l, unread: false } : l)) ?? null;
  if (s.lost !== !list) a.say((s.lost = !list) ? `letters not read${r ? ` (${r.why})` : ''}` : 'letters read again');
  if (!list || same) return list;
  s.box = { sign, at: Date.now(), letters: list };
  put(a, list);
  const line = `${list.length} letters of 7 days, ${list.filter(l => l.unread).length} unread`;
  if (line !== s.said) a.say(s.said = line);
  return list;
}

async function look(a: Account, s: State) {
  if (!settings.mailLetters) { if (after) from(0); } // the switch is the cards': the list goes on
  else if (!after) from(Date.now());
  if (powerMonitor.getSystemIdleState(300) !== 'active') return; // nobody there: neither the list nor a card of 4 s is seen
  const list = await letters(a, s);
  if (!list || !after) return;
  const since = Math.max(after, a.id) - 1000; // those there before the mailbox was saved are not new ones
  const fresh = list.filter(l => l.at > since && !told[l.id]), hold = quiet() || screenBusy(); // the server's times are whole seconds
  const unread = fresh.filter(l => l.unread), done = hold ? fresh.filter(l => !l.unread) : fresh;
  if (done.length) { for (const l of done) told[l.id] = l.at; from(after); }
  if (hold) { if (unread.length > s.held) a.say(`${unread.length} new letters, the card held`); s.held = unread.length; return; } // what is still unread after it comes as one
  s.held = 0;
  if (!unread.length) return;
  a.say(`${unread.length} new letters, ${unread.filter(l => l.link).length} with a link`);
  show(unread, a);
}

const cut = (s: string) => ([...s].length > 96 ? `${[...s].slice(0, 96).join('').trimEnd()}…` : s);
function show(letters: Letter[], a: Account) {
  const [l] = letters, n = letters.length, one = n === 1, url = one && l.link || a.page, whose = a.name();
  const names = letters.slice(0, 3).map(x => cut([x.from, x.subject].filter(Boolean).join(' · ')) || t('mail.letter'));
  toast({ title: `✉ ${one ? l.from || t('mail.letter') : t('mail.letters', { n })}${whose ? ` · ${whose}` : ''}`, tone: 'accent', full: true,
    message: (one ? [cut(l.subject), cut(l.text)] : [...names, n > 3 ? t('mail.lettersMore', { n: n - 3 }) : '']).filter(Boolean).join('\n'),
    click: url ? () => { void shell.openExternal(url); letterOpened(one ? keyOf(l) : ''); } : undefined, // a mailbox may have no page
    ...(!a.page || url === a.page ? {} : { actions: [{ label: t('mail.box'), run: () => void shell.openExternal(a.page) }] }) }); // the letter's own page has no way to the mailbox
  ding(false);
}
export function lookNow() {
  for (const a of accounts()) {
    if (!a.letters) continue;
    const s = stateOf(a);
    if (s.asking) continue;
    s.asking = true;
    void look(a, s).catch(e => a.say(errorText(e))).finally(() => { s.asking = false; });
  }
}
// A letter opened on the mail's site by a click here: read in the list and in the count at once. The site marks it itself, Gmail's
// does not and is told; how it is there is seen soon. One with no page of its own opened the mailbox alone: it stays as it is
export function letterOpened(key: string) {
  for (const a of accounts()) {
    const list = states.get(a)?.box?.letters, l = list?.find(x => keyOf(x) === key);
    if (!l?.link || !l.unread) continue;
    l.unread = false;
    put(a, list!);
    if (a.kind === 'gmail') void a.letters!.ask(m => m.markRead([l.id])).then(r => a.say(`the letter opened: ${r?.value ? 'marked read' : `not marked read (${r?.why ?? 'no answer'})`}`), e => a.say(errorText(e)));
  }
  setTimeout(lookNow, 10_000);
}
// The user's word in the list, of these lines: read there and in the count at once, in the mailbox a moment later. Where it was not
// taken they are unread again, and it is said: a click must not look done when it is not
export function markRead(lines: { of?: number; key: string }[]) {
  for (const a of accounts()) {
    const ids = lines.filter(n => n.of === a.id).map(n => n.key.slice(KEY.length)), s = stateOf(a);
    if (!a.letters || !ids.length) continue;
    const show = (unread: boolean) => { if (!s.box) return; for (const l of s.box.letters) if (ids.includes(l.id)) l.unread = unread; put(a, s.box.letters); };
    for (const id of ids) s.marking.add(id);
    show(false);
    void a.letters.ask(m => m.markRead(ids)).catch(e => { a.say(errorText(e)); return null; }).then(r => {
      for (const id of ids) s.marking.delete(id);
      if (!alive(a)) return;
      a.say(`${ids.length} letters ${r?.value ? 'marked read' : `not marked read (${r?.why ?? 'no answer'})`}`);
      if (r?.value) return;
      show(true);
      if (s.box) s.box.sign = ''; // some may be marked all the same: read anew
      lookNow();
      toast({ title: t('mail.notMarked'), message: r ? a.name() : t('set.mailAway'), tone: 'error' });
    });
  }
}
export function startLetters() {
  lookNow();
  setInterval(lookNow, 60_000);
}
