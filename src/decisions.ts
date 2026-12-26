// The decisions of the summaries (their «Вирішили»), kept in one list with their messages: the next summary of a chat takes the place of the one
// before, and what was decided would go with it. They come from the summaries the user makes, with no request of their own; the chat's next
// summary gets those that hold (keptFor, withKept) and says which of them it changes. Encrypted with the other texts (base.ts).
import { createHash, randomUUID } from 'node:crypto';
import { log, saveState, serial, state, textsOpen } from './base';
import { aiSkipped, skippedAuthor } from './filters';
import * as store from './store';
import { t } from './i18n';
import { dayOf, fenced, indented, pointsIn, replacing, unmarked } from './cite';
import { fold } from './words';
import type { Request } from './aiuse';
import type { Decision, Ref } from './shared/drafts';

const YEAR = 366 * 86_400_000, MOST = 500;
const others = () => ['sum.main', 'sum.onMe', 'sum.open'].map(k => t(k));
// A summary's decisions, a point each, and the [d3] of its answer with the points they stand at
export const decidedIn = (text: string, refs: Ref[]) => pointsIn(text, refs, t('sum.decided'), others());
export const replacedIn = (answer: string) => replacing(answer, t('sum.decided'), others());

// The chat's decisions that hold, for its next summary's request, by time. None that somebody on «Не в ШІ» wrote or is named in: they may have been
// put there since
export const keptFor = (chat: string) => state.decisions.filter(d => d.chat === chat && !d.by && !d.gone && !aiSkipped(d.text) && !d.refs.some(r => skippedAuthor(r.who ?? '')))
  .sort((a, b) => a.at - b.at).slice(-30);
export const withKept = <R extends Request>(req: R, kept: Decision[]): R => (!kept.length ? req : { ...req,
  system: `${req.system} After the messages stand this chat's decisions from earlier summaries, as [d3]. When a decision in your summary changes or cancels one of them, end its point with that one's number too, `
    + 'after the messages\' numbers: [m12][d3]. A decision that says the same as before, or is about something else, gets no such number. Never write of this list, and take no point from it that the messages do not have. ',
  prompt: `${req.prompt}\n\nDecisions from earlier summaries of this chat:\n${fenced(kept.map((d, i) => `[d${i + 1}] ${dayOf(new Date(d.at))}: ${indented(unmarked(d.text))}`).join('\n'))}` });

// Its words by their beginnings, and its numbers: a decision summed up again is told in other words. Of one the user took out only their prints are kept
const stems = (s: string) => [...new Set((fold(s).match(/\p{N}+|[\p{L}\p{N}]{3,}/gu) ?? []).map(w => w.slice(0, 5)))];
const prints = (id: string, words: string[]) => words.map(w => createHash('sha256').update(id + w).digest('base64url').slice(0, 8));
// How much of the shorter one's words the other has; one word in common is not enough, unless it has no more
function alike(d: Decision, text: string) {
  const x = d.gone ?? stems(d.text), y = d.gone ? prints(d.id, stems(text)) : stems(text), least = Math.min(x.length, y.length), both = x.filter(w => y.includes(w)).length;
  return both < Math.min(2, least) ? 0 : both / Math.max(1, least);
}
// A summary's decisions into the list. One that shares a message with a kept one and says alike is that one, its words renewed; if the
// user took that one out, it stays out. One that says it changes a kept one, by a later message, is not that one. over: the numbers, in `given`, of those a point changes: only an earlier one that holds
export function keep(chat: string, title: string, found: { text: string; refs: Decision['refs']; over?: number[] }[], given: Decision[] = [], now = Date.now()) {
  const points = found.filter(p => p.refs.length), own = state.decisions.filter(d => d.chat === chat);
  if (!points.length) return;
  title ||= own.find(d => d.title)?.title ?? '';
  const when = (p: { refs: Decision['refs'] }) => Math.max(...p.refs.map(r => Number(r.mid))), changes = (p: { refs: Decision['refs']; over?: number[] }, d: Decision) => when(p) > d.at && !!p.over?.some(n => given[n - 1]?.id === d.id);
  const has = (refs: Decision['refs'], r: Decision['refs'][number]) => refs.some(x => x.mid === r.mid), met = new Set<Decision>(), same = new Map<object, Decision>();
  const pairs = points.flatMap(p => own.filter(d => d.refs.some(r => has(p.refs, r)) && !changes(p, d)).map(d => ({ p, d, like: alike(d, p.text), when: Number(when(p) === d.at) })));
  // the most alike first, of the same time before the others: the later of two in one talk is the later one again
  for (const { p, d } of pairs.filter(x => x.like >= 1 / 3).sort((a, b) => b.when - a.when || b.like - a.like)) if (!same.has(p) && !met.has(d)) { same.set(p, d); met.add(d); }
  let fresh = 0, again = 0, replaced = 0;
  for (const p of points) {
    const { text, refs, over = [] } = p, at = when(p);
    let d = same.get(p);
    if (d?.gone) continue;
    if (d) { Object.assign(d, { text, refs, at }); again++; } else { state.decisions.push(d = { id: randomUUID(), chat, title, text, refs, at }); fresh++; }
    for (const n of over) {
      const old = state.decisions.find(x => x.id === given[n - 1]?.id);
      if (old && !old.by && old.at < at) { old.by = d.id; replaced++; }
    }
  }
  // summed up again with a later message than its replacer's: it holds again. So a replacer is always the later one, and no two are under each other
  for (const d of own) { d.title = title; if (d.by && (state.decisions.find(x => x.id === d.by)?.at ?? 0) <= d.at) delete d.by; }
  const newest = new Set([...state.decisions].sort((a, b) => b.at - a.at).slice(0, MOST));
  state.decisions = state.decisions.filter(d => newest.has(d) && d.at >= now - YEAR);
  saveState();
  log(`decisions: ${fresh} new, ${again} again, ${replaced} replaced, ${state.decisions.filter(d => !d.gone).length} kept`);
}

// For the tab. The first time the list is filled from the summaries kept before it was there: those have no chat's name, Teams has it
export async function decisions(): Promise<Decision[]> {
  if (!state.decisionsFilled && textsOpen()) {
    const names = new Map<string, string>();
    try { for (const c of [...await serial(store.readChats), ...await store.channelList()]) names.set(c.id, c.title); } catch { /* the page does not answer: without the names */ }
    if (!state.decisionsFilled) {
      state.decisionsFilled = true;
      for (const [chat, r] of Object.entries(state.summaries).filter(([id]) => id.length > 1).sort(([, a], [, b]) => a.at - b.at)) keep(chat, names.get(chat) ?? '', decidedIn(r.text, r.refs ?? []));
      saveState();
    }
  }
  return shown();
}
const shown = () => state.decisions.filter(d => !d.gone);
// Taken out for good: of it stay its messages' ids and its words' prints, by which the next summary does not bring it back; what it replaced holds again
export function removeDecision(id: string) {
  const d = state.decisions.find(x => x.id === id && !x.gone);
  if (d) {
    for (const x of state.decisions) if (x.by === id) delete x.by;
    Object.assign(d, { gone: prints(d.id, stems(d.text)), text: '', refs: d.refs.map(({ chat, mid }) => ({ chat, mid })) });
    delete d.by;
    saveState();
  }
  return shown();
}
