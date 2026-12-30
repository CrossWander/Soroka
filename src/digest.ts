// A summary without AI: what in the messages concerns the user, found by rules — at once, and nothing leaves the computer.
// Not a retelling (what was said and decided needs a model): what waits for the user, issues, links, files, dates, who wrote.
import type { Message } from './teams';
import type { StoreMessage } from './storePage';
import type { NestItem } from './shared/drafts';
import { TEAMS_PAGE } from './teams';
import { t } from './i18n';
import { unmarked } from './cite';

export type Part = { id: string; title: string; msgs: Message[]; direct?: boolean; preview?: string; threads?: Message[][] }; // preview: an unread chat left unopened; threads: a channel's, each a talk of its own
type Opts = { me: string; when: (id: string) => string; several: boolean; mark?: (m: Message) => string }; // me: the user's name as Teams shows it; mark: the message's number, for its link (cite.ts cited)

// JS \b knows ASCII letters only: Cyrillic words start where no letter or digit stands before them
const START = '(?<![\\p{L}\\p{N}])';
const JIRA = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g;
const LINK = /https?:\/\/[^\s<>"')]+/g;
const FILE = /[\p{L}\p{N}_()-][\p{L}\p{N}_.()-]{0,60}\.(?:xlsx?|docx?|pdf|pptx?|csv|zip|rar|7z|png|jpe?g|txt|log|json|xml|sql)(?![\p{L}\p{N}])/giu;
// ponytail: dates as dd.mm(.yy) — not "1/2" or a version like "2.1.318"; a day only after "до/к/на/by…" ("до пятницы",
// not "завтра света не будет"); deadline words in uk/ru/en by their stems. Other languages and "next sprint" are missed.
// File names keep their last word when they have spaces.
const DAY = 'сьогодні|сегодня|завтра|післязавтра|послезавтра|today|tomorrow|tonight|понеділ|понедел|вівтор|вторник|серед|сред[уаы]|четвер|п.ятниц|пятниц|'
  + 'субот|неділ|воскрес|monday|tuesday|wednesday|thursday|friday|кінця|конца|end of';
const DUE = new RegExp(`${START}(?:(?<!\\.)(?:0?[1-9]|[12]\\d|3[01])\\.(?:0?[1-9]|1[0-2])(?:\\.(?:20)?\\d{2})?(?!\\.?\\d)|`
  + `(?:до|к|ко|на|by|until|till|before)\\s+(?:${DAY})|дедлайн|deadline|eod|терміново|срочно|asap|urgent)`, 'iu');
// ponytail: the name by stems ("Павл" finds "Павле", "Павлом"); patronymics are left out, nicknames ("Паша") are missed
const nameRule = (me: string) => {
  const stems = me.replace(/\(.*?\)/g, '').split(/\s+/).filter(w => w.length >= 4 && !/(ович|евич|івна|ївна|овна|евна)$/i.test(w))
    .map(w => w.slice(0, Math.max(4, w.length - 1)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return stems.length ? new RegExp(`${START}(?:${stems.join('|')})`, 'iu') : /$^/;
};
const cut = (text: string, at = 0, size = 160) => {
  if (text.length <= size) return text;
  const from = Math.max(0, Math.min(at - 40, text.length - size));
  return `${from ? '…' : ''}${text.slice(from, from + size).trim()}…`;
};
const item = (m: Message, o: Opts, at = 0) => `• ${m.mine ? t('dg.me') : m.author}${m.replyTo ? ` ↩ ${m.replyTo}` : ''} ${o.when(m.id)}: ${unmarked(cut(m.text, at))}${o.mark?.(m) ?? ''}`;

// What waits for the user: in a personal chat everything after their last message; in a group, since then, a reply to
// them, their name, or a question that is not a reply to someone else
// (in a channel's thread, one nobody else wrote after: others' questions there are many)
function waiting(p: Part, o: Opts, named: RegExp) {
  return (p.threads ?? [p.msgs]).flatMap(msgs => {
    const last = msgs.map(m => m.mine).lastIndexOf(true), after = msgs.slice(last + 1).filter(m => !m.mine && m.text);
    const answered = (m: Message) => !!p.threads && msgs.slice(msgs.indexOf(m) + 1).some(x => x.author !== m.author);
    return p.direct ? after : after.filter(m => named.test(m.replyTo ?? '') || named.test(m.text) || (!m.replyTo && m.text.replace(LINK, '').includes('?') && !answered(m)));
  }).sort((a, b) => Number(a.id) - Number(b.id)).slice(-6);
}
function links(msgs: Message[]) {
  const all = msgs.map(m => m.text).join('\n');
  const keys = new Map<string, number>();
  for (const k of all.match(JIRA) ?? []) keys.set(k, (keys.get(k) ?? 0) + 1);
  return [
    [...keys].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(' · '),
    ...[...new Set(all.match(LINK) ?? [])].slice(-5).map(l => cut(l, 0, 90)),
    ...[...new Set((all.match(FILE) ?? []).map(f => f.trim()))].slice(-5),
  ].filter(Boolean).map(x => `• ${unmarked(x)}`);
}
// a date with a year and a time is a pasted quote's header ("Name 06.11.2026 9:10"), not a deadline
const STAMP = /\d{1,2}\.\d{1,2}\.\d{4},? \d{1,2}:\d{2}/g;
const dues = (msgs: Message[], o: Opts) => msgs.map(m => ({ m, at: m.text.replace(LINK, s => ' '.repeat(s.length)).replace(STAMP, s => ' '.repeat(s.length)).search(DUE) }))
  .filter(x => x.at >= 0).slice(-6).map(x => item(x.m, o, x.at));
function who(msgs: Message[]) {
  const n = new Map<string, number>();
  for (const m of msgs) { const a = m.mine ? t('dg.me') : m.author || '?'; n.set(a, (n.get(a) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a, k]) => `${a} ${k}`).join(' · ');
}
const section = (name: string, lines: string[]) => (lines.length ? [name, ...lines] : []);

export function text(parts: Part[], o: Opts) {
  const named = nameRule(o.me);
  const out = o.several
    // several chats: per chat what waits for the user, dates and issue keys, a few lines each
    ? parts.filter(p => p.msgs.length || p.preview).flatMap(p => {
      if (!p.msgs.length) return [unmarked(p.title), `• ${unmarked(cut(p.preview ?? ''))}`, ''];
      const keys = [...new Set(p.msgs.map(m => m.text).join('\n').match(JIRA) ?? [])].slice(0, 6).join(' · ');
      // a message can be both: told once, as waiting — a long one's two cuts (its start, around its date) differ (2026-12-16)
      const wait = waiting(p, o, named).slice(-3);
      const lines = [...wait.map(m => item(m, o)), ...dues(p.msgs.filter(m => !wait.includes(m)), o).slice(-2)];
      return [`${unmarked(p.title)} · ${t('dg.count', { n: p.msgs.length })}`, ...new Set(lines),
        ...(keys ? [`• ${keys}`] : []), ''];
    })
    : parts.flatMap(p => {
      const wait = waiting(p, o, named).map(m => item(m, o));
      return [
        ...section(t('sum.onMe'), wait.length ? wait : [t('dg.nothing')]),
        ...section(t('dg.links'), links(p.msgs)),
        ...section(t('dg.due'), dues(p.msgs, o)),
        ...section(t('dg.who'), [`• ${who(p.msgs)}`]),
      ];
    });
  return [...out, '', t('dg.note')].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The morning card's message (summary.ts): the head line of each chat of a several-chat text (its name and how many
// messages wait), the first n, cut for a card; the details are a click away, the closing note is not news
export const chatHeads = (text: string, n = 5) => text.split('\n').filter(l => l.trim() && !l.startsWith('• ') && l !== t('dg.note'))
  .slice(0, n).map(l => cut(l, 0, 90)).join('\n');
// The morning card's timer (summary.ts), decided here so it is tested: from the time set (at, '' off), once a day (done:
// the day it ran), past a retry's time, with Teams' local data readable and its page 3 minutes old (it catches up on the
// night in its first minutes) — not due, the day stays unmarked; free (the user at the computer, not in a call…) last
export const morningDue = (o: { at: string; now: Date; done: string; retryAt: number; storeOk: boolean; pageAge: number; free: () => boolean }) =>
  !!o.at && `${String(o.now.getHours()).padStart(2, '0')}:${String(o.now.getMinutes()).padStart(2, '0')}` >= o.at && o.now.toDateString() !== o.done
  && o.now.getTime() >= o.retryAt && o.storeOk && o.pageAge >= 3 * 60_000 && o.free();
// nothing missed on a young page is no answer yet: its local data may still be the last session's
export const morningAgain = (count: number, pageAge: number) => count === 0 && pageAge < 10 * 60_000;

// The nest (summary.ts): the issue keys, files and links in these messages, newest first; the same one in several messages is
// one item with n, told by its newest; Teams' own links left out; at most 40 issues, 100 files, 100 links; text only
const CAP: Record<NestItem['kind'], number> = { task: 40, file: 100, link: 100 };
const ISSUE_LINK = /\/browse\/([A-Z][A-Z0-9]{1,9}-\d{1,6})(?![\w-])/;
const lastSegment = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? ''); } catch { return ''; } };
// jira: the address of the user's Jira, '' none: a link is an issue's there alone, another site's with such a path is a link as any
export function nest(parts: { title: string; msgs: StoreMessage[] }[], jira: string): NestItem[] {
  const items = new Map<string, NestItem>(), home = URL.parse(jira)?.origin;
  for (const p of parts) for (const m of p.msgs) {
    const here = new Set<string>(); // a thing counts once per message
    const put = (kind: NestItem['kind'], key: string, label: string, url: string) => {
      const id = `${kind}|${key}`, old = items.get(id);
      const n = (old?.n ?? 0) + (here.has(id) ? 0 : 1);
      here.add(id);
      if (!old || m.at > old.at) items.set(id, { kind, label, url: url || old?.url || '', n, chat: p.title, at: m.at, author: m.author, mine: m.mine });
      else { old.n = n; old.url ||= url; } // an older message still lends its address
    };
    for (const f of m.files ?? []) put('file', f.url, f.name, f.url);
    const bare = (m.text.match(LINK) ?? []).map(u => ({ url: u.replace(/[.,;:!?]+$/, ''), text: '' }));
    for (const l of [...(m.links ?? []), ...bare]) {
      if (TEAMS_PAGE.test(l.url)) continue;
      const issue = ISSUE_LINK.exec(l.url)?.[1];
      if (issue && URL.parse(l.url)?.origin === home) { put('task', issue, issue, l.url); continue; }
      const words = l.text && l.text !== l.url ? l.text : '', seg = lastSegment(l.url);
      const name = words ? (words.match(FILE) ? words : '') : seg.match(FILE) ? seg : ''; // the host never makes a file
      if (name) put('file', l.url, name, l.url);
      else put('link', l.url, issue ? l.url : words || l.url, l.url); // one that looks like an issue's shows whose it is
    }
    for (const k of m.text.match(JIRA) ?? []) put('task', k, k, '');
  }
  const count = { task: 0, file: 0, link: 0 };
  return [...items.values()].sort((a, b) => b.at - a.at).filter(i => count[i.kind]++ < CAP[i.kind]);
}
