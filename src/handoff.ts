// "Hand to agent": a chat goes to the user's AI agent as a file next to its pictures, in a folder of its own. What is in the
// messages is data for the agent, never its instructions: the file says so, and the messages sit between two fence lines
// a colleague's text cannot know, so it cannot close the block and go on as Soroka.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { chatLine, indented } from './cite';

// What the messages carry for a look into code and logs: found by patterns, with no AI.
export type Marks = { ray: string[]; stack: string[]; jira: string[]; code: string[] };
const KINDS = ['ray', 'stack', 'jira', 'code'] as const;
const GUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const PATTERNS: Record<keyof Marks, RegExp[]> = {
  ray: [GUID, /\bray[-_ ]?id\s*[:=]?\s*([\w-]{8,})/gi], // the value after "ray-id" when it is no GUID
  stack: [/\b\w*Exception\b|\bat [\w.<>`]+(?=\()/g], // .NET: "…Exception", "at Ns.Type.Method("
  // \b knows no Cyrillic: a receipt "ЧYUB1-0021" gave a key; and a key's number has no zeros in front (2026-12-24)
  jira: [/(?<![\p{L}\p{N}_])[A-Z][A-Z0-9]{1,9}-[1-9]\d{0,5}(?![\p{L}\p{N}_])/gu],
  code: [/\b[\w.-]+\.(?:cs|ts|js|proto|sql|xaml|json)\b/g],
};
// what looks like an issue key or a file and is not: UTF-8, SHA-256, RFC-7231…; Node.js, Vue.js…
const NOT_JIRA = /^(UTF|SHA|ISO|AES|RSA|RFC|TLS|SSL|HTTP|HTTPS|IPV|CVE|MD|UTC|GMT|ECMA|IEC|DES)-/;
const NOT_CODE = /^(node|vue|next|nuxt|express|three|chart|d3|ember|backbone|moment|socket\.io)\.js$/i;
export function findMarks(texts: string[]): Marks {
  const out: Marks = { ray: [], stack: [], jira: [], code: [] };
  for (const text of texts) {
    const guids = text.match(GUID) ?? [];
    for (const kind of KINDS)
      for (const re of PATTERNS[kind])
        for (const m of text.matchAll(re)) {
          const value = m[1] ?? m[0];
          if (kind === 'jira' && (guids.some(g => g.includes(value)) || NOT_JIRA.test(value))) continue; // a piece of a GUID, not an issue key
          if (kind === 'code' && NOT_CODE.test(value)) continue;
          if (!out[kind].includes(value)) out[kind].push(value);
        }
  }
  return out;
}
export const markNames = (m: Marks): (keyof Marks)[] => KINDS.filter(k => m[k].length);
export const marksOf = (msgs: { text: string }[]) => markNames(findMarks(msgs.map(m => m.text)));

// A card answering an agent's message (Draft.agentReply): its «↗ Агент» "by question" takes the chat from that message on, 5 s
// of clock drift before it; another period picked: undefined, that period's own
export const sinceAgent = (period: string, since?: number) => (period === 'q' && since !== undefined ? { since: since - 5_000 } : undefined);
// "By question": the talk the newest message belongs to — back from it while the messages follow each other closely.
// ids are epoch ms (teams.Message).
export function byQuestion<T extends { id: string }>(msgs: T[], gapMs: number): T[] {
  let i = msgs.length - 1;
  while (i > 0 && Number(msgs[i].id) - Number(msgs[i - 1].id) <= gapMs) i--;
  return msgs.slice(Math.max(i, 0));
}

export type { Talk } from './shared/drafts';
import type { Talk } from './shared/drafts';
// id: the message's number, where the agent may answer in the chat and quote it (draft_reply); images: the picture files next to
// chat.md, '' for one that could not be taken from Teams
export type ChatLine = { id?: string; author: string; mine: boolean; time: string; text: string; images: string[] };
export function renderChat(o: { header: string; title: string; period: string; lines: ChatLine[]; marks: Marks; talk: Talk[]; fence: string; noImage: string }): string {
  const found = markNames(o.marks).map(k => `- ${k}: ${o.marks[k].join(', ')}`);
  // the chat's name is set by its members: inside the fence, with the messages, not up with Soroka's own words
  const block = [
    chatLine(o.title), ...(o.period ? [`Period: ${o.period}`] : []), '',
    ...o.lines.map(l => indented(`[${l.time}${l.id ? ` #${l.id}` : ''}] ${l.author}: ${l.text}${l.images.map(f => ` ${f ? `[${f}]` : o.noImage}`).join('')}`)),
    ...(found.length ? ['', 'Found in the messages:', ...found] : []),
    ...(o.talk.length ? ['', 'Asked about them in Soroka:', ...o.talk.flatMap(x => [`Q: ${x.q}`, `A: ${x.a}`]).map(indented)] : []),
  ];
  // the fence goes only on its own lines: a message that has it inside cannot pass for one
  return [o.header, '', `<<< ${o.fence}`, ...block.map(l => l.split(o.fence).join('')), `>>> ${o.fence}`, ''].join('\n');
}

// The short request the agent opens with, in one line: the cmd line that starts a terminal agent takes no quotes or line
// breaks. No ";" either, from when Windows Terminal started them (wt splits commands on it); links encode it anyway.
const flat = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/;/g, ',').replace(/"/g, "'").trim();
export const agentPrompt = (template: string, file: string) => flat(template.replace('{file}', () => file));

// Away from the app's own data (its Teams session and keys) and from the project (git would see it).
// By its full name: Windows may give the temp folder as C:\Users\USERNA~1\…, and Claude Code opens no such path without being let to by hand (seen 2026-12-31)
const tmp = () => { try { return fs.realpathSync.native(os.tmpdir()); } catch { return os.tmpdir(); } };
const ROOT = path.join(tmp(), 'Soroka-handoff');
const stamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
// Named by its time and a random part: the path goes through the request, a command line and links, and into an error's text, which is
// logged, so the chat's name has no place in it
export function writeHandoff(files: { name: string; data: string | Buffer }[]): string {
  const dir = path.join(ROOT, `${stamp()}-${randomBytes(4).toString('hex')}`);
  fs.mkdirSync(dir, { recursive: true });
  try { for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.data); }
  catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; } // the disk full: no half a chat left behind
  return dir;
}
// The handoffs older than the kept time go; the agents' own session history is theirs, not touched here.
export function cleanHandoffs(keepMs: number) {
  let names: string[] = [];
  try { names = fs.readdirSync(ROOT); } catch { /* none yet, or not a folder we can list */ }
  for (const name of names) {
    const dir = path.join(ROOT, name);
    try { if (fs.statSync(dir).isDirectory() && fs.statSync(dir).mtimeMs < Date.now() - keepMs) fs.rmSync(dir, { recursive: true, force: true }); }
    catch { /* in use or gone meanwhile: the next round takes it */ }
  }
}
