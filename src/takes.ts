// "Takes questions itself" (docs/superpowers/specs/2026-12-31-takes-questions-design.md): a new personal message that asks about the code gets its
// answer looked up by Claude Code, and the answer waits on a card for the user's «Надіслати». Nothing is written to a chat, opened or marked read
// here: this file has no way to send. The rules are in takeRules.ts, the look in takeLook.ts. The log has counts, limits and seconds, no name and no word.
import fs from 'node:fs';
import { powerMonitor } from 'electron';
import type * as teams from './teams';
import * as store from './store';
import { t } from './i18n';
import { errorText, log, saveState, settings, state, type Draft } from './base';
import { aiSkipped, forAi, lastHidden, listed, quiet, screenBusy, teamsNote } from './filters';
import { isHanded, newer } from './later';
import { chatKey } from './channelPost';
import { byQuestion } from './handoff';
import { aiInfo, askAi, when } from './aiuse';
import { line, other } from './cite';
import { aboutCode, begunToday, GIVE_UP, LATE, overLimit, sortRequest, type Item } from './takeRules';
import { lookInto } from './takeLook';
import { addDraft, agentCard } from './drafts';
import { callHere, status } from './pageLoad';

const TALK = 2 * 3_600_000, ASKED = 10 * 60_000, SHOWN = 400; // the talk Claude reads and the question on the card: messages no further apart; its characters there
let stop: AbortController | undefined; // the run going on
let atWork = 0; // when it last could work: a while ago means a call, an absence, quiet hours

const on = () => !!settings.takeDirect && !settings.aiOff;
const free = async () => status === 'ready' && settings.presenceDays.includes(new Date().getDay()) && !quiet() && powerMonitor.getSystemIdleState(60) === 'active'
  && aiInfo.some(i => i.id === 'claude' && i.ready) && fs.existsSync(settings.projectDir) && !(await callHere());
const over = (i: Item) => {
  const limit = overLimit(state.takes.items, i, Number(settings.takePerDay), Date.now());
  if (limit) log(`takes: a personal message left, over the limit (${limit})`);
  return !!limit;
};
export const takenToday = () => begunToday(state.takes.items, Date.now()).length;

// At each look of the watcher at the chats, and at once when the setting changes. One run at a time: a look may take 5 minutes, what comes meanwhile waits
export async function takeQuestions(): Promise<void> {
  const { takes } = state, now = Date.now();
  if (!on()) {
    stop?.abort();
    if (takes.on.direct) { delete takes.on.direct; for (const i of takes.items) i.step = 'done'; saveState(); } // on again, it starts from then
    return;
  }
  if (!takes.on.direct) { takes.on.direct = now; saveState(); }
  try {
    if (!(await free())) return;
    const held = atWork ? now - atWork : 0, late = held > 2 * 60_000;
    if (!stop || !late) atWork = now; // a run still going on: the next one takes up what came while it was held
    if (stop) return;
    const { signal } = stop = new AbortController();
    try {
      if (late) log(`takes: at work again after ${Math.round(held / 60_000)} min`);
      takes.items = takes.items.filter(i => now - i.at < 86_400_000);
      const since = Math.max(takes.on.direct, now - (late ? LATE : GIVE_UP));
      for (const c of (await store.chats()) ?? []) if (!signal.aborted && fits(c) && c.lastAt! >= since && !covered(c.id, c.lastId!)) await sort(c, signal);
      for (let i; !signal.aborted && (i = state.takes.items.find(x => x.step === 'look')) && await free();) await look(i, signal);
    } finally { stop = undefined; }
  } catch (e) { log('takes:', errorText(e as Error)); }
}

// A one-on-one whose last word is a colleague's, by what the user set: «Не в ШІ», the people muted, «Лише від». One given to the agent with «↗» is the agent's
const fits = (c: teams.Chat) => c.type === 'direct' && !!c.lastId && !!c.lastAt && !c.lastMine && !teamsNote(c) && listed(c) && !aiSkipped(c.title, c.id) && !lastHidden(c) && !isHanded(chatKey(c.id));
const covered = (conv: string, mid: string) => state.takes.items.some(i => i.conv === conv && Number(i.mid) >= Number(mid));

// Is the newest message a question about the code? Every one gets its item, a «no» too: it is asked about once
async function sort(c: teams.Chat, signal: AbortSignal) {
  const msgs = (await store.history(c, 15))?.msgs, m = msgs?.at(-1);
  if (!msgs || m?.id !== c.lastId) return; // the list is ahead of the messages: the next look has it
  const i: Item = { key: chatKey(c.id), place: 'direct', conv: c.id, mid: m!.id, at: Number(m!.id), from: m!.from ?? '', step: 'done' };
  if (i.from && (await store.known([i.from]))?.has(i.from) && !over(i)) {
    const says = await askAi(sortRequest(c.title, forAi(msgs).slice(-6).map(line), false), 'triageModel', AbortSignal.any([signal, AbortSignal.timeout(60_000)]), true)
      .catch(e => { log('takes: not sorted:', errorText(e)); return ''; });
    if (signal.aborted) return;
    if (aboutCode(says)) i.step = 'look';
    if (says) log(`takes: a personal message is ${i.step === 'look' ? 'a question about the code' : 'none'}`);
  }
  state.takes.items.push(i);
  saveState();
}

async function look(i: Item, signal: AbortSignal) {
  i.step = 'done'; // saved before the look begins: whatever stops it, it does not begin again
  const c = (await store.chats())?.find(x => x.id === i.conv), all = c && (await store.history(c, 100))?.msgs;
  const theirs = all?.slice(all.findLastIndex(m => m.mine) + 1) ?? [], mid = theirs.at(-1)?.id;
  if (!c || !mid || !fits(c) || Date.now() - i.at > LATE || over(i)) return saveState(); // answered, given to the agent or too old while it waited
  const before = Math.max(0, ...state.takes.items.filter(x => x !== i && x.conv === i.conv).map(x => Number(x.mid)));
  i.mid = mid; // what came after the sorting is in this look
  const at = i.looked = Date.now();
  saveState();
  const asked = forAi(byQuestion(theirs, ASKED)), pictures = asked.reduce((n, m) => n + (m.images?.length ?? 0), 0);
  const got = await lookInto({ title: c.title, pictures, second: false, lines: forAi(byQuestion(all!, TALK)).map(m => ({ author: m.mine ? 'Me' : other(m.author) || 'Other', mine: m.mine, time: when(m.id), text: m.text, images: (m.images ?? []).map(() => '') })) }, signal);
  const later = await newer({ chatId: c.id }, Number(mid)).catch(() => null);
  if (later?.length) i.mid = String(later.at(-1)!.at); // on this card: no question of its own
  saveState();
  const none = signal.aborted ? 'switched off' : later?.some(m => m.mine) ? 'the user wrote meanwhile' : isHanded(i.key) ? 'given to the agent meanwhile' : got.why === 'none' ? 'the code does not tell' : got.why === 'failed' && 'it failed';
  log(`takes: a look of ${Math.round((Date.now() - at) / 1000)} s, ${none ? `no card: ${none}` : got.why ? `a card with no answer: ${got.why}` : `a card, ${got.files.length} files`}`);
  if (none) return;
  const said = asked.filter(m => Number(m.id) > before).map(m => m.text).join('\n');
  const n = addDraft({ chatId: c.id, title: c.title, note: c.title, to: t('agent.toOne', { title: c.title }), last: said.length > SHOWN ? `${said.slice(0, SHOWN)}…` : said, text: got.answer, kind: 'request', from: 'ai',
    project: 'Claude', preview: c.preview, since: Number(mid), ...(later?.length && { later }), take: { files: got.files, branch: got.branch, ...(pictures && { pictures }), ...(got.why && { why: got.why }) } });
  if (quiet() || screenBusy()) { state.drafts[n].hushed = true; saveState(); } else agentCard(n); // held: the watcher shows it after them
}

// How such a card ended (drafts.ts)
export const takeEnded = (d: Pick<Draft, 'chatId' | 'title' | 'post'>, how: 'sent' | 'changed' | 'dismissed' | 'handed') => log(`takes: the card of a ${d.post ? 'post' : 'personal message'} ended: ${how}`);
