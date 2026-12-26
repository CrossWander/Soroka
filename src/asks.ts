// What an agent asks of Soroka through its MCP server (mcpStdio.ts) besides a reply card: a note into the user's own chat
// «(вы)», sent at once; a question to a colleague as a card the user sends; the colleague's answers, read from the chat and
// kept in the card (askAnswers.ts has the rules). The log gets numbers and projects, never a text.
import * as teams from './teams';
import * as teamsSend from './teamsSend';
import { sendDirect } from './sendDirect';
import * as store from './store';
import { log, errorText, saveState, serial, state } from './base';
import { t } from './i18n';
import { aiSkipped, skippedAuthor, quiet, screenBusy } from './filters';
import { inChat, readHistory, openInTeams, readsChat } from './teamsWindow';
import { status } from './pageLoad';
import { addDraft } from './drafts';
import { toast, ding } from './toast';
import { showDrafts } from './panel';
import { answersIn, mergeAnswers, newReactions, noteGate, questionView, reactionTitle, readNow, watched, type Question } from './askAnswers';

const notes = noteGate(); // 20 notes a rolling hour at most: a looping agent must not flood «(вы)»
export async function note(text: string, project: string) {
  const now = Date.now();
  if (!notes.take(now)) throw Object.assign(new Error(t('err.noteLimit')), { status: 429 });
  try {
    const self = (await store.chats())?.find(c => c.type === 'self') ?? await teams.selfChat();
    const out = t('mcp.note', { project, text });
    if (!(await sendDirect(self, out))) await inChat(self.id, () => teamsSend.send(self, out));
  } catch (e) { notes.giveBack(now); throw e; }
  log(`note from ${project}`);
}

// The question as an answer card, as the agent wrote it: the 🤖 mark by the label setting, as any AI text (no signature: the
// user, 2026-12-13); the card's note says which agent asks
export function ask(c: teams.Chat, question: string, project: string) {
  const n = addDraft({ chatId: c.id, title: c.title, note: t('mcp.askNote', { project, title: c.title }), last: '', text: question,
    kind: 'request', from: 'ai', preview: c.preview, ask: { project, question, at: Date.now() } });
  toast({ title: t('toast.agentAsks', { project }), message: `${c.title}: ${question}`, tone: 'accent', long: true, click: () => showDrafts(true) });
  log(`question #${n} from ${project}`);
  return n;
}

// This project's questions (q: only that one), newest first, with the answers found so far. The chat is read only with
// Teams ready: during a call its chats page waits unloaded, and a look every 5 s must not bring it back (inCall).
export async function answers(q: string | undefined, project: string): Promise<Question[]> {
  const mine = Object.entries(state.drafts).filter(([n, d]) => d.ask?.project === project && (q === undefined || n === q))
    .sort(([, a], [, b]) => b.ask!.at - a.ask!.at);
  const inCall = status === 'call', canRead = status === 'ready';
  let chats: teams.Chat[] | undefined, changed = false;
  for (const [n, d] of mine) {
    const ask = d.ask!;
    if (!canRead || !ask.sent || aiSkipped(d.title)) continue; // a chat on «Не в ШІ» since the question: not read
    chats ??= await serial(store.readChats);
    const c = chats.find(x => x.id === d.chatId);
    if (!c) continue;
    const key = `${c.time}|${c.preview}`;
    if (!readNow(ask, key, store.state() === 'ok')) continue;
    const { msgs } = await readHistory(c, 30); // Teams' local data, else the screen (the chat opened, marked read)
    const found = mergeAnswers(ask.answers ?? [], answersIn(msgs, ask.sent, skippedAuthor, c.type === 'direct' ? c.title : ''));
    if (found.length !== (ask.answers?.length ?? 0)) log(`question #${n}: ${found.length} answers`);
    changed ||= found.length !== (ask.answers?.length ?? 0) || ask.seen !== key;
    Object.assign(ask, { answers: found, seen: key });
  }
  if (changed) saveState();
  return mine.map(([n, d]) => questionView(n, d, Date.now(), inCall, who => aiSkipped(d.title) || skippedAuthor(who)));
}

// A colleague's reaction to an agent's question other than 👍 or ❤️ (a yes, askAnswers agreed): a card for the user to look at
// (the user's asks, 2026-12-16), opening the chat. Looked
// at each minute for a day after the question went, from Teams' local data only (no chat opened on screen) and with Teams
// ready (not during a call); the answers the agent gets take them too. Quiet hours or a full-screen app: the card comes at
// the first look after them. The card shows everyone, «Не в ШІ» or not: it is the user's own.
async function watchReactions() {
  const now = Date.now(), asked = Object.entries(state.drafts).filter(([, d]) => d.ask && watched(d.ask, now));
  if (!asked.length || status !== 'ready' || store.state() !== 'ok') return;
  const chats = await serial(store.readChats);
  let changed = false;
  for (const [n, d] of asked) {
    const ask = d.ask!, c = chats.find(x => x.id === d.chatId);
    if (!c) continue;
    const { msgs } = await readHistory(c, 30, { local: true }), other = c.type === 'direct' ? c.title : '';
    const answers = mergeAnswers(ask.answers ?? [], answersIn(msgs, ask.sent!, skippedAuthor, other));
    if (answers.length !== (ask.answers?.length ?? 0)) { log(`question #${n}: ${answers.length} answers`); ask.answers = answers; changed = true; }
    const fresh = newReactions(answersIn(msgs, ask.sent!, () => false, other), ask.carded ?? []);
    if (!fresh.length || quiet() || screenBusy()) continue; // a look, not an urgent message: a full-screen app holds it
    ask.carded = [...(ask.carded ?? []), ...fresh.map(a => a.id)].slice(-50);
    changed = true;
    // the user reads that chat in the active window: they see the reaction there (2026-12-18: «я же сижу в чате»)
    if (await readsChat(c.id)) { log(`question #${n}: no card, its chat open in the active window`); continue; }
    log(`question #${n}: a card for ${fresh.length} reaction(s)`);
    ding(true); // an answer to the user's own question
    const open = () => openInTeams(c.id);
    toast({ title: reactionTitle(fresh), message: t('ask.reacted', { question: ask.question }), tone: 'accent', long: true, click: open,
      actions: [{ label: t('act.openTeams'), run: open }] });
  }
  if (changed) saveState();
}
setInterval(() => void watchReactions().catch(e => log('question reactions:', errorText(e))), 60_000);
