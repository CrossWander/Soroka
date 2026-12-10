// The hand-off to the user's AI agent (agents.ts, handoff.ts): a chat or a card handed over with its pictures, the project folder picked, the old hand-offs cleaned
import { dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as teams from './teams';
import * as store from './store';
import { agentPrompt, byQuestion, cleanHandoffs, findMarks, markNames, renderChat, writeHandoff, type ChatLine, type Talk } from './handoff';
import * as agents from './agents';
import { t } from './i18n';
import { log, handle, logged, state, saveState, serial, settings, type Msg } from './base';
import { skippedAuthor, notToAi, forAi } from './filters';
import { toastDraft, keepCard } from './toast';
import { when } from './aiuse';
import { askFrom, range } from './summary';
import { teamsWin, inChat } from './teamsWindow';
import { working } from './titleBar';

// The files handed over to an agent go once their time is up: at start and every hour.
const cleanHandoff = () => cleanHandoffs((Number(settings.handoffKeep) || 24) * 3_600_000); // a broken value: a day, not "never"
cleanHandoff();
setInterval(cleanHandoff, 3_600_000);

handle('agents:list', () => agents.detectAgents());
handle('dir:pick', async () => {
  const r = await dialog.showOpenDialog(teamsWin, { properties: ['openDirectory'], defaultPath: settings.projectDir || state.lastDir || undefined });
  return r.canceled ? undefined : r.filePaths[0];
});

// "Look into it in the agent": the chat goes to the user's own AI agent (agents.ts), to look into with the project's code — its
// messages for the period, their pictures as files, what they carry (ray-ids, stack traces, issue keys, file names) and the
// questions asked about it here, in chat.md of a folder of its own (handoff.ts); the agent opens in the project folder with a
// short request to read it. "Not to AI" holds as everywhere the AI reads. Returns the agent's name.
// A channel's card has no chat to read: its messages go as they are.
type AgentSource = { chatId: string; title: string; period: string; question?: string; history?: Talk[] } | { title: string; msgs: Msg[] };
// The agent chosen in the settings; none chosen (or it is gone): the first one that only fills the request in — one that sends
// at once only when the user chose it
export const pickAgent = () => { const found = agents.detectAgents(); return found.find(a => a.id === settings.agent) ?? found.find(a => !a.now); };
const PICTURE: Record<string, string> = { 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
export async function toAgent(src: AgentSource): Promise<string> {
  if (settings.aiOff) throw new Error(t('toast.aiOff'));
  const agent = pickAgent();
  if (!agent) throw new Error(t('err.noAgent'));
  notToAi(src.title);
  let dir = settings.projectDir;
  if (settings.projectAsk || !dir || !fs.existsSync(dir)) { // before the chat is read: a cancel leaves it unread
    const r = await dialog.showOpenDialog({ title: t('set.projectDir'), properties: ['openDirectory'], defaultPath: state.lastDir || dir || undefined });
    if (r.canceled || !r.filePaths[0]) throw new Error(t('err.noDir'));
    dir = r.filePaths[0];
  }
  const pictures: { name: string; data: Buffer }[] = [];
  let lines: ChatLine[];
  if ('msgs' in src) lines = src.msgs.filter(m => !m.who || !skippedAuthor(m.who)).map(m => ({ author: m.who ?? src.title, mine: false, time: m.time, text: m.text, images: [] }));
  else {
    const { n = 500, gap, ...period } = range(src.period);
    const { msgs, data } = await working(t('busy.handoff', { title: src.title }), () => inChat(src.chatId, async () => {
      const all = await teams.history({ id: src.chatId, title: src.title }, Math.min(n, 500), { ...period, veil: t('veil.reading', { title: src.title }) })
        .catch(e => { throw (e as { switched?: boolean }).switched ? new Error(t('err.chatSwitched')) : e; });
      const msgs = forAi(gap ? byQuestion(all, gap) : all);
      return { msgs, data: await teams.imageData(msgs.flatMap(m => m.images ?? [])) }; // while the chat is open: the pictures are its page's
    }));
    // "Me" for the user's own: Teams lends an own message the author of the one before it
    lines = msgs.map(m => ({ author: m.mine ? 'Me' : m.author || 'Other', mine: m.mine, time: when(m.id), text: m.text,
      images: (m.images ?? []).map(() => { // '' for one Teams did not give
        const d = data.shift();
        if (!d) return '';
        const name = `img-${pictures.length + 1}.${PICTURE[d.slice(5, d.indexOf(';'))] ?? 'jpg'}`;
        pictures.push({ name, data: Buffer.from(d.slice(d.indexOf(',') + 1), 'base64') });
        return name;
      }) }));
  }
  if (!lines.length) throw new Error(t('sum.none'));
  const marks = findMarks(lines.map(l => l.text)), question = 'msgs' in src ? undefined : src.question;
  const md = renderChat({ header: t('agent.header'), title: src.title, period: 'msgs' in src ? '' : t(`summary.${src.period}`), lines, marks,
    talk: 'msgs' in src ? [] : src.history ?? [], fence: crypto.randomBytes(8).toString('hex'), noImage: t('agent.noImage') });
  const folder = writeHandoff(src.title, [{ name: 'chat.md', data: md }, ...pictures]);
  try {
    // t() empties the placeholders it is not given: they go through as they are, for agentPrompt to fill and clean
    const template = t(question ? 'agent.promptAsk' : 'agent.prompt', { file: '{file}', question: '{question}' });
    await agents.launch(agent.id, dir, agentPrompt(template, path.join(folder, 'chat.md'), question),
      pictures.map(p => path.join(folder, p.name)));
  } catch (e) { fs.rmSync(folder, { recursive: true, force: true }); throw e; }
  state.lastDir = dir;
  saveState();
  log(`agent ${agent.id}: ${lines.length} messages, ${pictures.length} pictures, found ${markNames(marks).join('/') || 'nothing'}`);
  // Claude Code stays off in a folder VS Code does not trust (Restricted Mode): the request then goes nowhere, unseen
  return agent.id === 'claude-vscode' ? `${agent.name}. ${t('agent.trust')}` : agent.name;
}
// From a card: by question, or the period picked under ▾
handle('draft:agent', logged('agent', (_e, n: string, period: unknown) => {
  const d = state.drafts[String(n)];
  if (!d) throw new Error(t('err.handled'));
  if (toastDraft === String(n)) keepCard(); // the user waits on its card: it stays
  return toAgent({ chatId: d.chatId, title: d.title, period: ['q', 'd0', 'd7', 'n50'].includes(String(period)) ? String(period) : 'q' });
}));
// From the summary tab: its chat and period, with the talk there; the last question asked is the agent's question
handle('summary:agent', logged('summary agent', async (_e, chatId: string, title: string, period: string, ask: unknown) => {
  const { question, history = [] } = askFrom(ask);
  const real = (await serial(store.readChats)).find(c => c.id === String(chatId)); // "Not to AI" goes by the chat's real name
  return toAgent({ chatId: String(chatId), title: real?.title ?? String(title), period: String(period), question: question ?? history.at(-1)?.q, history });
}));
