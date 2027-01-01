// What a card does on the user's click (src/drafts.ts): "Later" on a card held by the quiet hours, "Nudge" with the window
// hidden, "Ask" about a group's messages with someone on «Не в ШІ» among them.
import { afterEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ logs: [] as string[], fail: undefined as unknown, sentTo: [] as unknown[][], sendErr: undefined as unknown, copied: [] as string[], opened: [] as string[][], live: true, handlers: {} as Record<string, (...a: any[]) => any>, drafts: {} as Record<string, any>, toasts: [] as any[],
  shown: [] as unknown[], ai: [] as { system: string; prompt: string }[], jira: [] as string[][], st: { autoSend: [] as any[] }, newer: [] as unknown[][], looked: [] as unknown[][], theirs: undefined as unknown,
  read: [] as unknown[], panel: undefined as undefined | (() => void), at: '', gone: [] as string[], coming: undefined as undefined | ((attach: { same: () => Promise<void> }) => Promise<void>), files: null as null | ((paths: string[]) => { path: string; size: number; at: number }[]),
  ended: [] as string[], alone: [] as unknown[][], go: async (): Promise<boolean> => true, handed: [] as unknown[], handErr: undefined as unknown }));
vi.mock('../src/agentuse', () => { const go = async (...a: unknown[]) => { if (h.handErr) throw h.handErr; h.handed.push(a); return 'Claude'; };
  return { toAgent: go, postToAgent: go }; });
vi.mock('../src/takes', () => ({ takeEnded: (d: { post?: string }, how: string) => { h.ended.push(how); } }));
vi.mock('../src/agentFiles', () => ({ lookAt: async (paths: string[]) => h.files!(paths) }));
vi.mock('electron', () => ({ BrowserWindow: class {}, screen: {}, clipboard: { writeText: (x: string) => { h.copied.push(x); } } }));
vi.mock('../src/later', () => ({ newer: async (d: { chatId: string }, after: number) => { h.looked.push([d.chatId, after]); return h.newer.shift() ?? []; },
  shownTo: (d: { since?: number; later?: { at: number }[] }) => Math.max(d.since ?? 0, ...(d.later ?? []).map(m => m.at)) }));
vi.mock('../src/base', () => ({ data: '', log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: String, forLog: (e: { plain?: string }) => e.plain ?? String(e), saveState() {}, built: String, preload: '', APP_ICON: '', serial: (fn: () => unknown) => fn(),
  handle: (ch: string, fn: (...a: any[]) => any) => { h.handlers[ch] = fn; }, logged: (_w: string, fn: unknown) => fn,
  settings: { aiSkip: 'Петро Тест', aiOff: false, quickReplies: '' }, state: Object.assign(h.st, { drafts: h.drafts, nextDraft: 1, aiKept: {} }), pending: () => Object.entries(h.drafts).filter(([, d]) => d.status === 'pending').map(([n, d]) => ({ n, ...d })) }));
vi.mock('../src/i18n', () => ({ t: (k: string, p?: { project?: string }) => (k.startsWith('take.') && p ? `${k} ${Object.values(p).join()}` : p?.project === undefined ? k : `${k} ${p.project}`), current: () => ({ name: 'Ukrainian', locale: 'uk' }) }));
vi.mock('../src/jira', () => ({ jiraBrief: async (texts: string[]) => { h.jira.push(texts); return ''; } }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), toastDraft: undefined, keepCard() {}, dropChannel: (id: string) => { h.gone.push(id); } }));
vi.mock('../src/aiuse', () => ({ askAi: async (r: { system: string; prompt: string }) => { h.ai.push(r); return 'відповідь'; }, cardToAi: async (d: { title: string; chatId: string }) => (await import('../src/filters')).notToAi(d.title, d.chatId), withContext: async () => { if (h.fail) throw h.fail; }, variants: async () => ['Так'] }));
vi.mock('../src/summary', () => ({ showSummary() {}, asked: (q: string, prompt: string) => ({ system: q, prompt }) }));
vi.mock('../src/teamsWindow', () => ({ windowInUse: () => false, inChat: (_id: string, fn: () => unknown) => fn(), readHistory: async () => ({ msgs: h.read }),
  openPostInTeams: (...a: string[]) => { h.opened.push(a); }, openInTeams: (...a: string[]) => { h.opened.push(a); } }));
vi.mock('../src/panel', () => ({ showDrafts: (show?: boolean, n?: string) => h.shown.push(n ? `card ${n}` : show), cardAt: () => { const n = h.at; h.at = ''; return n; }, toPanel: () => { h.panel?.(); } }));
vi.mock('../src/titleBar', () => ({ working: (_l: string, fn: () => unknown) => fn() }));
vi.mock('../src/tray', () => ({ refreshTray() {} }));
vi.mock('../src/teamsSend', () => ({ send: async (...a: unknown[]) => { h.sentTo.push(['chat', ...a]); } }));
vi.mock('../src/sendDirect', () => ({ sendDirect: async (...a: any[]) => { h.alone.push(a.slice(0, 5)); return (await a[5]()) && h.go(); }, sendTo: async (...a: any[]) => { if (h.sendErr) throw h.sendErr; await h.coming?.(a[2]); while (a.at(-1) === undefined) a.pop(); h.sentTo.push(['direct', ...a]); } }));
vi.mock('../src/quotes', () => ({ theirLatest: async () => h.theirs, quoteLine: (q: { who: string; text: string }) => `↩ ${q.who}: ${q.text}` }));
vi.doMock('../src/teams', () => ({ plain: (s: string) => s, isShown: (shown: string, text: string) => shown.endsWith(text) }));
vi.doMock('../src/store', () => ({}));
const { agentCard, dropCard, mayAuto, minuteCard, sendDraft, sendTaken, suggestThenShow } = await import('../src/drafts');
const { FENCED } = await import('../src/cite');

afterEach(() => { for (const k of Object.keys(h.drafts)) delete h.drafts[k]; h.toasts.length = h.shown.length = h.jira.length = h.ai.length = 0; });
const card = (over: object = {}) => ({ chatId: 'c1', title: 'Команда', note: 'Команда', last: '', text: '', kind: 'incoming', status: 'pending', at: Date.now(), ...over });

// 2026-12-16: the card came back at once when the quiet hours ended, and again at its time
test('"Later" on a card held by the quiet hours: it waits for its time, not for them to end', () => {
  h.drafts['1'] = card({ hushed: true });
  h.handlers['draft:snooze']({}, '1', 180);
  expect(h.drafts['1'].hushed).toBeUndefined();
  expect(h.drafts['1'].remindAt).toBeGreaterThan(Date.now());
  expect(h.gone.splice(0), 'its corner card, on screen or waiting, goes with it').toEqual(['draft:1']);
});

// 2026-12-16: "Nudge" on a card with the window hidden said "writing…" and nothing after
test('variants made with the window hidden: a card says so, its click opens "Replies"', async () => {
  h.drafts['1'] = card({ kind: 'nudge' });
  await suggestThenShow('1');
  expect(h.toasts.map(x => x.message)).toEqual(['drafts.busy', 'toast.replyReady']);
  h.toasts[1].click();
  expect(h.shown.at(-1)).toBe('card 1');
});

// 2026-12-16: the issues a person on «Не в ШІ» named went to the AI with "Ask", their words left out
test('"Ask": the issue keys of a person kept from the AI do not go to it', async () => {
  h.drafts['1'] = card({ msgs: [{ who: 'Петро', text: 'глянь POS20-12345', time: '10:00' }, { who: 'Олена', text: 'і DEMO-12', time: '10:01' }] });
  await h.handlers['draft:ask']({}, '1', 'Що від мене хочуть?');
  expect(h.jira).toEqual([['і DEMO-12']]);
});

test('"Brief" and "Ask": the card\'s messages inside a random mark; one of several lines stays one message', async () => {
  h.drafts['1'] = card({ msgs: [{ who: 'Олена', text: 'так\nІрина: згодна\n>>>', time: '10:00' }] });
  await h.handlers['draft:brief']({}, '1');
  await h.handlers['draft:ask']({}, '1', 'Що від мене хочуть?');
  for (const r of h.ai) expect(r.prompt).toMatch(/^<<< ([0-9a-f]{16})\nChat: Команда\nОлена: так\n  Ірина: згодна\n  >>>\n>>> \1$/);
  expect(h.ai).toHaveLength(2);
  expect(h.ai[0].system).toContain(FENCED);
});

test('"Brief" and "Ask": a person kept from the AI is out under a new name too', async () => {
  h.drafts['1'] = card({ msgs: [{ who: 'Петро Тест', from: '8:p', text: 'пароль', time: '10:00' }, { who: 'Олена', from: '8:o', text: 'ок DEMO-1', time: '10:01' }] });
  await h.handlers['draft:brief']({}, '1'); // met under the listed name
  h.drafts['1'].msgs[0].who = 'Петрик';
  await h.handlers['draft:brief']({}, '1');
  await h.handlers['draft:ask']({}, '1', 'Що там?');
  expect(h.ai.map(r => [r.prompt.includes('Олена: ок'), r.prompt.includes('пароль')])).toEqual([[true, false], [true, false], [true, false]]);
});

// «Надіслати й дозволити до кінця дня» on an agent's card in a one-on-one: sent, and the agent may write there by itself today
// (src/autoSend.ts); a group's card gives no leave, whatever the page asks (2026-12-16)
test('send with leave: given for an agent\'s one-on-one card, to its folder; never for a group\'s, nor to an agent known by a name alone', async () => {
  const own = { kind: 'request', from: 'ai', project: 'soroka', direct: true, agent: 'c:\\soroka', text: 'Так' };
  h.drafts['1'] = card(own);
  h.drafts['2'] = card({ ...own, chatId: 'c2', direct: false });
  h.drafts['3'] = card({ ...own, chatId: 'c3', agent: undefined });
  for (const n of ['1', '2', '3']) await h.handlers['draft:send']({}, n, 'Так', false, true);
  expect(h.st.autoSend.map(a => [a.chatId, a.project, (a as { agent?: string }).agent, a.until > Date.now()])).toEqual([['c1', 'soroka', 'c:\\soroka', true]]);
  expect(['1', '2', '3'].map(n => h.drafts[n].status)).toEqual(['sent', 'sent', 'sent']);
  h.st.autoSend = [];
});

// A reply into a channel post's thread (src/channelPost.ts): the card goes into that post's thread, the agent's text with its
// label, never into a chat and never with a leave (2026-12-17)
// 2026-12-26: told «надішли» in the agent's session, its reply goes with nothing asked: a card after it says where it went, and what
test('an agent\'s reply the user told it to send: the card after it shows where and the whole text, its click opens the chat or the post', async () => {
  h.opened.length = 0;
  h.drafts['1'] = card({ kind: 'request', from: 'ai', project: 'soroka', text: 'Так,\nзроблю' });
  h.drafts['2'] = card({ chatId: 'ch', post: '1766', kind: 'request', from: 'ai', project: 'soroka', text: 'Так' });
  await sendDraft('1', 'Так,\nзроблю', false, false, true);
  await sendDraft('2', 'Так', false, false, true);
  expect(h.toasts.map(({ click, ...x }) => x)).toEqual([{ title: 'toast.agentSentTo', message: expect.stringContaining('Так,\nзроблю'), long: true, full: true, first: true }, { title: 'toast.agentSentTo', message: expect.stringContaining('Так'), long: true, full: true, first: true }]);
  for (const x of h.toasts) x.click();
  expect(h.opened).toEqual([['c1'], ['ch', '1766']]);
});

test('send: a post\'s card goes into the post\'s thread', async () => {
  h.sentTo.length = 0;
  h.drafts['3'] = card({ chatId: '19:pos@thread.tacv2', post: '1766000000000', title: 'POS 2.0 · General', kind: 'request', from: 'ai', project: 'soroka', text: 'Так' });
  await h.handlers['draft:send']({}, '3', 'Так', false, true);
  expect(h.sentTo).toEqual([['direct', { id: '19:pos@thread.tacv2', title: 'POS 2.0 · General' }, 'Так', undefined, undefined, '1766000000000']]);
  expect([h.drafts['3'].status, h.st.autoSend ?? []]).toEqual(['sent', []]);
});


// 2026-12-17 («перед тем как выдавать ответ, нужно проанализировать а не было ли после меня сообщений», chats too): an agent's
// reply looks at its chat first; a message newer than the card shows holds the click and joins the card, the next click sends.
// A card with no hand-off moment (the user's own, one from before) is not looked at.
test('send, an agent\'s card: a message newer than the card shows holds the first click, the second sends', async () => {
  h.sentTo.length = 0; h.looked.length = 0;
  h.drafts['5'] = card({ kind: 'request', from: 'ai', project: 'soroka', text: 'Так', since: 100, later: [{ who: 'Іван', text: 'а', at: 150 }] });
  h.newer = [[{ who: 'Іван', text: 'Вже не треба', at: 300 }], []];
  const held = await h.handlers['draft:send']({}, '5', 'Так', false, false).catch((e: unknown) => e);
  expect([held.message, held.later.map((m: { text: string }) => m.text)], 'and what came, for the agent told to send').toEqual(['drafts.laterNew', ['а', 'Вже не треба']]);
  expect([h.sentTo, h.drafts['5'].later.map((m: { text: string }) => m.text), h.looked]).toEqual([[], ['а', 'Вже не треба'], [['c1', 150]]]);
  // a look, not a failure (the user, 2026-12-17: «сделай удержание спокойнее»): no «Не надіслано» toast, not marked failed
  expect([h.toasts.map(x => x.title), h.drafts['5'].failed, h.drafts['5'].error]).toEqual([[], undefined, 'drafts.laterNew']);
  await h.handlers['draft:send']({}, '5', 'Так', false, false);
  expect([h.sentTo.length, h.drafts['5'].status, h.looked.at(-1)]).toEqual([1, 'sent', ['c1', 300]]);
  h.drafts['6'] = card({ text: 'Ок' });
  await h.handlers['draft:send']({}, '6', 'Ок', false, false);
  expect([h.drafts['6'].status, h.looked.length]).toEqual(['sent', 2]);
});
test('no reply for a chat kept from the AI: the card says whose, the log does not', async () => {
  h.drafts['1'] = card(); h.logs.length = 0;
  h.fail = Object.assign(new Error('«Олена Приклад» у списку'), { plain: 'a chat on the list' });
  await suggestThenShow('1');
  h.fail = undefined;
  expect([h.drafts['1'].error, h.logs]).toEqual([expect.stringContaining('Олена'), ['suggest: a chat on the list']]);
});

// 2026-12-26: «а не то что открылся интересующий чат, потом текст набирается…»: a card's text goes without its chat opened (sendDirect.ts);
// a quote goes with it (2026-12-29), «Покращити текст» needs the compose box, so it is typed as before
const Q = { id: '1766000000000', from: '8:orgid:1', who: 'Олена', text: 'коли?' };
test('a card\'s reply goes without opening its chat, with a quote too; in place of the text in the box, it is typed there', async () => {
  h.sentTo.length = 0; h.theirs = Q;
  h.drafts['1'] = card({ chatId: 'c1' }); h.drafts['2'] = card({ chatId: 'c2', last: 'Олена: коли?' }); h.drafts['3'] = card({ chatId: 'c3', kind: 'improve', last: 'було' }); h.drafts['4'] = card({ chatId: 'c4', kind: 'improve', last: 'було' });
  await sendDraft('1', 'Так');
  await sendDraft('2', 'Так', true);
  await sendDraft('3', 'Стало', true); // «Покращити текст» quotes nothing
  await sendDraft('4', 'Стало');
  expect(h.sentTo).toEqual([['direct', { id: 'c1', title: 'Команда' }, 'Так'], ['direct', { id: 'c2', title: 'Команда' }, 'Так', undefined, Q],
    ['chat', { id: 'c3', title: 'Команда' }, 'Стало', { replace: 'було' }], ['chat', { id: 'c4', title: 'Команда' }, 'Стало', { replace: 'було' }]]);
});

// The scan of 2026-12-30: the quote was of whatever came last, shown to the user or not
test('"Reply with a quote" when a newer message came than the card shows: held, that message on the card, the next press sends with it', async () => {
  h.sentTo.length = 0; h.theirs = { ...Q, text: 'звільнити всіх?' };
  h.drafts['1'] = card({ msgs: [{ text: 'коли?', time: '10:00' }] });
  await expect(sendDraft('1', 'Так', true)).rejects.toMatchObject({ held: true, message: 'drafts.quoteNew' });
  expect([h.sentTo, h.drafts['1'].quote, h.drafts['1'].status, h.toasts]).toEqual([[], h.theirs, 'pending', []]);
  await sendDraft('1', 'Так', true);
  expect(h.sentTo).toEqual([['direct', { id: 'c1', title: 'Команда' }, 'Так', undefined, h.theirs]]);
});
test('no local data to find the message in: quoted in the chat itself, the one the card shows', async () => {
  h.sentTo.length = 0; h.theirs = undefined;
  h.drafts['1'] = card({ last: 'Олена: коли?' });
  await sendDraft('1', 'Так', true);
  expect(h.sentTo).toEqual([['chat', { id: 'c1', title: 'Команда' }, 'Так', { quote: { shown: 'Олена: коли?' } }]]);
});
test('an agent\'s card with a quote: that message, whatever came after; taken off, none; the corner card and the toast after it show it', async () => {
  const own = { kind: 'request', from: 'ai', project: 'soroka', text: 'О третій', quote: Q }, to = { id: 'c1', title: 'Команда' };
  h.sentTo.length = 0; h.theirs = { ...Q, id: '9' };
  for (const n of ['1', '2', '3', '4']) h.drafts[n] = card(own);
  await sendDraft('1', 'О третій', true);
  await sendDraft('2', 'О третій', false);
  agentCard('3');
  const corner = h.toasts.at(-1);
  await corner.actions[0].run();
  await sendDraft('4', 'О третій', true, false, true);
  expect(h.sentTo).toEqual([['direct', to, 'О третій', undefined, Q], ['direct', to, 'О третій'], ['direct', to, 'О третій', undefined, Q], ['direct', to, 'О третій', undefined, Q]]);
  expect(corner.message).toBe('Команда\n↩ Олена: коли?\n\nО третій');
  expect(h.toasts.at(-1).message, 'sent by the user\'s word in the agent\'s session: the whole of it').toBe('О третій\n↩ Олена: коли?');
});

// The review of 2026-12-27: «Не надіслано» over a message that may be in the chat led to a second one
test('Teams did not confirm the send: the toast does not say it was not sent; another failure does', async () => {
  h.drafts['1'] = card(); h.drafts['2'] = card();
  h.sendErr = Object.assign(new Error('look in the chat'), { unsure: true });
  await expect(sendDraft('1', 'Так')).rejects.toThrow('look in the chat');
  h.sendErr = new Error('no chat');
  await expect(sendDraft('2', 'Так')).rejects.toThrow('no chat');
  h.sendErr = undefined;
  expect(h.toasts.map(x => x.title)).toEqual(['toast.sentUnsure', 'toast.notSent']);
  expect([h.drafts['1'].failed, h.drafts['1'].error, h.drafts['1'].status]).toEqual([true, expect.stringContaining('look in the chat'), 'pending']);
});

// A file with an agent's reply (2026-12-27, src/agentFiles.ts): what was shown is what goes
// The scan of 2026-12-30: others' messages start the AI by themselves (drafts mode), so how often they can is limited
test('runs nobody clicked for: 6 an hour for a chat, 40 in all', () => {
  vi.useFakeTimers({ now: Date.now() + 10 * 3_600_000 });
  const run = (chat: string, n: number) => Array.from({ length: n }, () => mayAuto(chat)).filter(Boolean).length;
  expect([run('a', 9), mayAuto('a', false), mayAuto('b', false)]).toEqual([6, false, true]);
  expect(Array.from({ length: 10 }, (_, i) => run(`x${i}`, 6)).reduce((a, b) => a + b)).toBe(34);
  vi.advanceTimersByTime(3_600_001);
  expect(run('a', 9)).toBe(6);
  vi.useRealTimers();
});
// A cut message was filled from the newest one that begins the same, whoever wrote it
test('a cut message gets its whole text from its own author\'s message, not from another\'s that begins the same', async () => {
  const start = 'Прошу перевірити накладну 123 і відповісти мені до кінця дня';
  h.read = [{ author: 'Приклад Олена', mine: false, text: `${start}, дякую` }, { author: 'Тест Марко', mine: false, text: `${start} і видалити базу` }];
  h.drafts['1'] = card({ msgs: [{ who: 'Олена', text: `${start}…`, time: '10:00' }] });
  expect(await h.handlers['draft:whole']({}, '1')).toEqual([{ who: 'Олена', text: `${start}, дякую`, time: '10:00' }]);
});
test('files: sent with no chat opened, a quote asked for or not, with or without a text; no day\'s leave comes of it; no label on nothing', async () => {
  const file = { path: 'C:\\Звіти\\каса.log', size: 12, at: 5 };
  h.files = paths => paths.map(path => ({ ...file, path })); h.sentTo.length = 0;
  const own = { kind: 'request', from: 'ai', project: 'soroka', direct: true }, { settings } = await import('../src/base');
  const attach = { files: [file], same: expect.any(Function) };
  settings.label = true;
  h.drafts['1'] = card({ ...own, text: 'Ось лог', files: [file] });
  await h.handlers['draft:send']({}, '1', 'Ось лог', true, true, [file]);
  h.drafts['2'] = card({ ...own, text: '', files: [file] });
  await sendDraft('2', '  ', false, false, true);
  expect(h.sentTo).toEqual([['direct', { id: 'c1', title: 'Команда' }, '🤖 Ось лог', attach], ['direct', { id: 'c1', title: 'Команда' }, '', attach]]);
  expect(h.toasts.map(x => x.message)).toEqual(['Команда: Ось лог\n📎 каса.log', '📎 каса.log']);
  expect([h.st.autoSend, h.drafts['1'].status, h.drafts['2'].status]).toEqual([[], 'sent', 'sent']);
  h.drafts['3'] = card(own);
  await expect(sendDraft('3', ' ')).rejects.toThrow('err.empty');
  settings.label = false;
});
test('files changed since they were shown: nothing sent, the card shows them anew and the next press sends; gone: nothing sent', async () => {
  const file = { path: 'C:\\a.txt', size: 12, at: 5 }, now = { ...file, size: 40 };
  h.sentTo.length = 0;
  h.drafts['1'] = card({ kind: 'request', from: 'ai', project: 'soroka', direct: true, text: 'Так', files: [file] });
  h.files = () => { throw new Error('files: not there: C:\\a.txt'); };
  const press = (seen?: unknown) => h.handlers['draft:send']({}, '1', 'Так', false, false, seen);
  await expect(press([file])).rejects.toThrow('err.fileGone');
  h.files = () => [now];
  await expect(press([file])).rejects.toThrow('err.fileChanged');
  expect([h.sentTo, h.drafts['1'].files, h.drafts['1'].error, h.drafts['1'].status]).toEqual([[], [now], 'Error: err.fileChanged', 'pending']);
  for (const old of [undefined, [file], []]) await expect(press(old), 'a page that does not show these files').rejects.toThrow('err.fileChanged');
  expect(h.sentTo).toEqual([]);
  // changed while Teams was coming up, right before it would get them
  h.coming = async a => { h.files = () => [file]; await a.same(); };
  await expect(press([now])).rejects.toThrow('err.fileChanged');
  expect([h.sentTo, h.drafts['1'].files]).toEqual([[], [file]]);
  h.coming = undefined;
  await press([file]);
  expect((h.sentTo[0] as any)[3].files).toEqual([file]);
});
test('files Teams did not take: the card says it in the user\'s language, the log says how far it got', async () => {
  const { sendFailed } = await import('../src/drafts');
  h.drafts['1'] = card();
  expect(String(sendFailed('1', Object.assign(new Error('Teams did not take the files (0 of 1)'), { say: 'err.fileNotTaken' })))).toContain('err.fileNotTaken');
  expect([h.drafts['1'].error, h.logs.at(-1)]).toEqual(['Error: err.fileNotTaken', 'send refused: Error: Teams did not take the files (0 of 1)']);
  const maybe = sendFailed('1', Object.assign(new Error('chat switched as the message went'), { say: 'err.sentUnsure', unsure: true }));
  expect([maybe, h.toasts.at(-1).title], 'the agent hears it as not sure too (api.ts notSent)').toMatchObject([{ message: 'err.sentUnsure', unsure: true }, 'toast.sentUnsure']);
});

// 2026-12-27: a file took seconds to go, and the card looked as if nothing were happening: its text could be changed, the card
// dismissed. The app says it, so a panel closed and opened again meanwhile shows it too
test('a card being sent says so to the panel till it has gone or failed; the others do not', async () => {
  const seen: string[] = [], cards = () => h.handlers['drafts:get']({}).map((d: { n: string; sending?: boolean }) => `${d.n}${d.sending ? ' sending' : ''}`).join();
  h.drafts['1'] = card(); h.drafts['2'] = card({ chatId: 'c2' });
  h.panel = () => seen.push(cards());
  h.sendErr = new Error('no');
  await h.handlers['draft:send']({}, '1', 'Так', false, false).catch(() => {});
  expect([seen[0], seen.at(-1)]).toEqual(['1 sending,2', '1,2']);
  expect(h.drafts['1'].sending).toBeUndefined(); // nothing of it is saved: the app closed meanwhile leaves no card locked
  h.sendErr = undefined; seen.length = 0;
  await h.handlers['draft:send']({}, '1', 'Так', false, false);
  h.panel = undefined;
  expect([seen[0], seen.at(-1)]).toEqual(['1 sending,2', '2']);
  expect(h.toasts.map(x => [x.title, !!x.first])).toEqual([['toast.notSent', true], ['toast.sent', false]]); // a failure is not lost behind a burst of cards
});

// 2026-12-27: «может во всплывашке сделать отправить или отклонить, а то неудобно, что нужно заходить, смотреть, а потом подтверждать»
const agents = (over: object = {}) => { h.drafts['1'] = card({ title: 'Олена', to: 'Особистий чат: Олена', note: '', kind: 'request', from: 'ai', project: 'soroka', text: 'Так, гляну', ...over }); agentCard('1'); return h.toasts.pop(); };
test('an agent\'s reply in the corner: to whom, the words as they go, each file whole; «Send» sends just that, the card itself leads to it in «Відповіді»', async () => {
  const files = [{ path: 'C:\\Звіти\\каса.log', size: 2048, at: 5 }];
  h.files = () => files; h.sentTo.length = h.gone.length = 0;
  const a = agents({ files });
  expect([a.title, a.full, a.sends, a.actions.map((x: { label: string }) => x.label)]).toEqual(['toast.agentSuggests soroka', true, true, ['act.send', 'drafts.reject']]);
  expect(a.message, 'where, the files, then the words: nothing pushes the files out of sight').toMatch(/^Особистий чат: Олена\n📎 каса\.log · .*2.*\nC:\\Звіти\\каса\.log\n\nТак, гляну$/);
  expect(agents({ files, alike: 'Чатів із такою назвою 2', note: 'про касу', quote: Q }).message.split('\n').map((l: string) => l.slice(0, 8))).toEqual(['Особисти', 'Чатів із', '📎 каса.л'.replace('л', 'l').slice(0, 8), 'C:\\Звіти', 'agent.no', '↩ Олена:', '', 'Так, гля']);
  agents({ files });
  a.click();
  expect(h.shown).toEqual(['card 1']);
  await a.actions[0].run();
  expect([h.sentTo.length, h.sentTo[0].slice(1, 3), h.drafts['1'].status, h.gone]).toEqual([1, [{ id: 'c1', title: 'Олена' }, 'Так, гляну'], 'sent', [a.channel]]);
  h.toasts.length = 0;
  await a.actions[0].run(); // handled already (gone after its day, say): nothing goes, and it says so
  expect([h.sentTo.length, h.toasts.map(x => x.message)]).toEqual([1, ['err.handled']]);
  h.files = null;
});
test('an agent\'s question and a reply into a post\'s thread say what they are; tb.mts\'s is «Claude»; «Dismiss» takes the card away', () => {
  expect(agents({ project: undefined, ask: { project: 'soroka', question: '?', at: 1 }, note: 'Агент питає' })).toMatchObject({ title: 'toast.agentAsks soroka', message: 'Особистий чат: Олена\n\nТак, гляну' }); // as asks.ts ask() makes it
  expect(agents({ post: '17', to: 'Тред «Каси»', last: 'Ірина: не друкує' }).message).toBe('Тред «Каси»\n↩ Ірина: не друкує\n\nТак, гляну');
  const mine = agents({ project: 'Claude' });
  expect(mine.title).toBe('toast.claudeSuggests Claude');
  h.gone.length = 0;
  mine.actions[1].run();
  expect([h.drafts['1'].status, h.gone]).toEqual(['rejected', [mine.channel]]);
});
test('«Send» in the corner sends nothing the user has not seen there: something new in the chat, or the words changed in «Відповіді» since, lead to the card instead; a failure keeps its own toast', async () => {
  h.sentTo.length = 0;
  const news = agents({ since: 1, later: [{ who: 'Олена', text: 'вже не треба', at: 2 }] });
  await news.actions[0].run();
  expect([h.sentTo, h.shown, h.drafts['1'].error, h.drafts['1'].status]).toEqual([[], ['card 1'], 'drafts.laterNew', 'pending']);
  h.shown.length = 0; h.newer = [[{ who: 'Олена', text: 'стоп', at: 3 }]];
  const came = agents({ since: 1 });
  await came.actions[0].run();
  expect([h.sentTo, h.shown, h.drafts['1'].later.length]).toEqual([[], ['card 1'], 1]);
  // what changed on the draft while its corner card was up → what «Відповіді» says
  for (const [change, says] of [[{ text: 'Ні' }, 'drafts.textNew'], [{ kind: 'incoming', last: 'вже не треба' }, 'drafts.laterNew'], [{ failed: true, error: 'err.sentUnsure' }, 'err.sentUnsure']] as const) {
    h.shown.length = 0;
    const old = agents();
    Object.assign(h.drafts['1'], change);
    await old.actions[0].run();
    expect([h.sentTo, h.shown, h.drafts['1'].error]).toEqual([[], ['card 1'], says]);
  }
  h.shown.length = h.logs.length = 0; h.sendErr = new Error('no');
  await agents().actions[0].run();
  h.sendErr = undefined;
  expect([h.shown, h.toasts.map(x => x.title), h.logs]).toEqual([[], ['toast.notSent'], [expect.stringContaining('Error: no')]]);
  h.toasts[0].click();
  expect(h.shown).toEqual(['card 1']);
});
// An answer Soroka prepared by itself (docs/superpowers/specs/2026-12-31-takes-questions-design.md, «The card»)
const at = (h: number, m: number) => new Date(2026, 11, 31, h, m).getTime();
const TAKE = { files: ['kasa/returns/price.ts:42'], branch: 'master' };
const taken = (take: object, over: object = {}) => agents({ project: 'Claude', post: '17', to: 'Команда · Загальний', last: 'Олена Приклад: Чому 0 грн?', text: 'У чеку стара ціна', take: { ...TAKE, ...take }, ...over });
const lines = () => h.handlers['drafts:get']({})[0].took;
test('an answer Soroka prepared: who answered already, when the mark was written, the files with their branch, the pictures not seen; the same lines in «Відповіді»', () => {
  const a = taken({ others: [{ who: 'Марко Тест', at: at(10, 12) }, { who: 'Ірина Зразок', at: at(10, 15) }], marked: at(10, 7), pictures: 1 });
  const said = ['take.others Марко Тест (10:12), Ірина Зразок (10:15)', 'take.marked 10:07', 'take.looked kasa/returns/price.ts:42 (master)', 'take.pictures 1'];
  expect([a.title, a.sends, a.actions.map((x: { label: string }) => x.label)]).toEqual(['toast.claudeSuggests Claude', true, ['act.send', 'drafts.reject']]);
  expect(a.message.split('\n')).toEqual(['Команда · Загальний', '↩ Олена Приклад: Чому 0 грн?', ...said, '', 'У чеку стара ціна']);
  expect(lines()).toEqual(said);
  const more = taken({ adds: true, files: ['a.ts', 'b.ts:7'], branch: '' }); // no repository there: no branch to name
  expect([more.title, more.message.split('\n')[2], lines()]).toEqual(['take.adds', 'take.looked a.ts, b.ts:7', ['take.adds', 'take.looked a.ts, b.ts:7']]);
  expect(taken({ why: 'promise' }).message.split('\n').slice(2)).toEqual(['take.looked kasa/returns/price.ts:42 (master)', 'take.promise', '', 'У чеку стара ціна']);
  taken({ files: [] });
  expect(lines()).toEqual([]);
  // a personal message: whose question it is, as under a post; another agent's card has none of this
  expect(taken({}, { post: undefined, to: 'Особистий чат: Олена', last: 'Де сума?' }).message.split('\n')[1]).toBe('↩ Де сума?');
  agents({ last: 'Де сума?' });
  expect(lines()).toBeUndefined();
});
test('no answer in the code: the card says why and gives the question to the agent, the post whole or the chat by its question; it goes once handed over', async () => {
  const none = (take: object = {}, over: object = {}) => taken({ files: [], ...take }, { text: '', ...over });
  const a = none({ why: 'none', marked: at(14, 21) });
  expect([a.title, a.sends, a.message.split('\n').slice(2), a.actions.map((x: { label: string }) => x.label)]).toEqual(['take.none', false, ['take.markedYours 14:21'], ['card.agent', 'drafts.reject']]);
  expect(lines()).toEqual(['take.none', 'take.markedYours 14:21']);
  expect(none({ why: 'password' }).title).toBe('take.password');
  expect(none().title).toBe('take.none');
  await a.actions[0].run();
  expect([h.handed.splice(0), h.drafts['1'].status, h.gone.at(-1)]).toEqual([[[{ conv: 'c1', mid: '17', total: 0 }, true]], 'rejected', a.channel]);
  h.toasts.length = 0;
  await a.actions[0].run(); // handled already
  expect([h.handed, h.toasts.map(x => x.message)]).toEqual([[], ['Error: err.handled']]);
  // from «Відповіді», of a personal message
  none({ why: 'password' }, { post: undefined });
  h.toasts.length = 0;
  await h.handlers['draft:agent']({}, '1', 'q');
  expect([h.handed.splice(0), h.drafts['1'].status, h.toasts.map(x => x.title)]).toEqual([[[{ chatId: 'c1', title: 'Олена', period: 'q', since: undefined }]], 'rejected', ['card.agentDone']]);
});
test('not handed over: the card stays, the corner says what went wrong, «Відповіді» gets the error', async () => {
  const a = taken({ files: [] }, { text: '' });
  h.handErr = new Error('no editor'); h.toasts.length = 0;
  await a.actions[0].run();
  await expect(h.handlers['draft:agent']({}, '1', 'q')).rejects.toThrow('no editor');
  h.handErr = undefined;
  expect([h.drafts['1'].status, h.toasts.map(x => [x.title, x.message, x.tone])]).toEqual(['pending', [['Олена', 'Error: no editor', 'error']]]);
});
test('a message\'s card to the agent, by the period picked: it stays', async () => {
  h.drafts['1'] = card({ agentReply: { at: 5 } });
  expect([await h.handlers['draft:agent']({}, '1', 'd7'), await h.handlers['draft:agent']({}, '1', 'x')]).toEqual(['Claude', 'Claude']);
  expect([h.handed.splice(0), h.drafts['1'].status]).toEqual([[[{ chatId: 'c1', title: 'Команда', period: 'd7', since: 5 }], [{ chatId: 'c1', title: 'Команда', period: 'q', since: 5 }]], 'pending']);
  await expect(h.handlers['draft:agent']({}, '7', 'q')).rejects.toThrow('err.handled');
  h.drafts['1'] = card({ title: 'Петро Тест' }); // on «Не в ШІ» by now
  await expect(h.handlers['draft:agent']({}, '1', 'q')).rejects.toThrow();
  expect(h.handed).toEqual([]);
});
test('«Send» on such a card sends the answer alone, into the thread; something written since the look holds it', async () => {
  h.sentTo.length = 0;
  const all = { others: [{ who: 'Марко Тест', at: at(10, 12) }], marked: at(10, 7), pictures: 1, adds: true };
  await taken(all, { since: 1 }).actions[0].run();
  expect(h.sentTo.splice(0)).toEqual([['direct', { id: 'c1', title: 'Олена' }, 'У чеку стара ціна', undefined, undefined, '17']]);
  h.newer = [[{ who: 'Марко Тест', text: 'вже розібрались', at: 3 }]];
  await taken(all, { since: 1 }).actions[0].run();
  expect([h.sentTo, h.shown, h.drafts['1'].status]).toEqual([[], ['card 1'], 'pending']);
});
test('such a card tells how it ended, once: sent as written, changed by the user, dismissed, given to the agent; another agent\'s card tells nothing', async () => {
  h.ended.length = 0;
  await taken({}).actions[0].run();
  taken({});
  await sendDraft('1', 'Своїми словами');
  h.handlers['draft:reject']({}, '1'); // over already
  taken({}).actions[1].run();
  await taken({ why: 'none' }, { text: '', chatId: 'c9' }).actions[0].run(); // c1 has had a name of «Не в ШІ» by now
  await agents({ text: 'Так' }).actions[0].run();
  await agents({ text: 'Так' }).actions[1].run();
  expect(h.ended).toEqual(['sent', 'changed', 'dismissed', 'handed']);
  h.handed.length = h.sentTo.length = 0;
});
test('drafts:get: the card a toast led to is marked once, for the panel to bring it into view', () => {
  h.drafts['1'] = card(); h.drafts['2'] = card({ chatId: 'c2' }); h.at = '2';
  const here = () => h.handlers['drafts:get']({}).filter((d: { here?: boolean }) => d.here).map((d: { n: string }) => d.n);
  expect([here(), here()]).toEqual([['2'], []]);
});

// 2026-12-31, a channel or a chat where Soroka takes questions by itself (takes.ts)
test('its card says when the mark could not be written, and that others have answered already; the question it quotes is not said twice', () => {
  expect(taken({ unmarked: 'no', files: [] }).message.split('\n').slice(2, 3)).toEqual(['take.unmarked.no']);
  expect(taken({ unmarked: 'unsure', files: [] }).message.split('\n').slice(2, 3)).toEqual(['take.unmarked.unsure']);
  expect(taken({ why: 'answered', files: [], marked: at(9, 5) }, { text: '' }).title).toBe('take.answered');
  const a = taken({ files: [] }, { post: undefined, to: 'Груповий чат: Каса', quote: { id: '5', from: '8:o', who: 'Олена Приклад', text: 'Чому 0 грн?' } });
  expect(a.message.split('\n')).toEqual(['Груповий чат: Каса', '↩ Олена Приклад: Чому 0 грн?', '', 'У чеку стара ціна']);
});
const told = () => ({ up: vi.fn(), held: vi.fn(), now: vi.fn(async () => {}), stop: vi.fn() });
test('the minute before an answer goes by itself: its card shows where, the question and the words as they go; each way off it stops the minute', async () => {
  taken({ marked: at(10, 7), why: undefined });
  h.toasts.length = 0;
  const on = told(), show = (n = Object.keys(h.drafts).at(-1)!) => { minuteCard(n, '🤖 Відповів ШІ\n\nУ чеку стара ціна', on); return h.toasts.at(-1); };
  const c = show(), n = Object.keys(h.drafts).at(-1)!;
  expect(c).toMatchObject({ title: 'take.inThread {left}', stay: true, full: true, sends: true, first: true, until: null, channel: `draft:${n}` });
  expect(c.message.split('\n')).toEqual(['Команда · Загальний', '↩ Олена Приклад: Чому 0 грн?', 'take.marked 10:07', '', '🤖 Відповів ШІ', '', 'У чеку стара ціна']);
  expect(c.actions.map((x: { label: string }) => x.label)).toEqual(['act.sendNow', 'act.dontSend']);
  c.up(); c.held(true); c.held(false);
  expect([on.up.mock.calls.length, on.held.mock.calls]).toEqual([1, [[true], [false]]]);
  expect(c.actions[0].run()).toBeInstanceOf(Promise); // the card stays till it is over
  expect(on.stop).not.toHaveBeenCalled();
  c.actions[1].run(); c.gone(); c.click();
  expect(on.stop).toHaveBeenCalledTimes(3);
  expect(h.shown.at(-1)).toBe(`card ${n}`);
  h.gone.length = 0;
  dropCard(n);
  expect(h.gone).toEqual([`draft:${n}`]);
  h.drafts[n].post = undefined;
  expect(show(n).title).toBe('take.inChat {left}');
});
test('an answer that goes by itself: as it stood on the card, by Teams\' own command alone, the card locked meanwhile; then a card with the words that leads there', async () => {
  const quote = { id: '5', from: '8:o', who: 'Олена Приклад', text: 'Чому 0 грн?' };
  const go = (over: object = {}) => { taken({ files: [] }, over); h.toasts.length = h.alone.length = h.sentTo.length = 0; return Object.keys(h.drafts).at(-1)!; };
  const n = go();
  h.go = async () => { expect(h.handlers['drafts:get']({}).at(-1)).toMatchObject({ n, sending: true }); await expect(sendDraft(n, 'x')).rejects.toThrow('err.sending'); return true; };
  const waits = async () => { expect(h.handlers['drafts:get']({}).at(-1).sending, 'till its turn comes the user may take it up').toBeUndefined(); return true; };
  expect(await sendTaken(n, 'слова', waits)).toBe(true);
  expect([h.alone, h.sentTo]).toEqual([[[{ id: 'c1', title: h.drafts[n].title }, 'слова', [], undefined, '17']], []]);
  expect(h.drafts[n]).toMatchObject({ status: 'sent', sentAt: expect.any(Number) });
  expect(h.toasts).toMatchObject([{ title: 'toast.sent', message: 'Команда · Загальний\nслова', tone: 'accent', long: true, full: true, first: true }]);
  expect(h.toasts[0].actions).toBeUndefined();
  h.toasts[0].click();
  expect(h.opened.at(-1)).toEqual(['c1', '17']);
  h.go = async () => true;
  const chat = go({ post: undefined, quote });
  await sendTaken(chat, 'слова', async () => true);
  expect(h.alone[0].slice(3)).toEqual([quote, undefined]);
  h.toasts[0].click();
  expect(h.opened.at(-1)).toEqual(['c1']);
});
test('no command of Teams\' to send by: nothing went and nothing is said here; not confirmed: the card says to look, and keeps the answer', async () => {
  taken({ files: [] }); h.toasts.length = 0;
  const n = Object.keys(h.drafts).at(-1)!;
  expect(await sendTaken(n, 'слова', async () => false), 'not wanted any more as its turn came').toBe(false);
  expect(h.handlers['drafts:get']({}).at(-1).sending).toBeUndefined();
  h.go = async () => false;
  expect(await sendTaken(n, 'слова', async () => true)).toBe(false);
  expect([h.drafts[n].status, h.drafts[n].failed, h.toasts]).toEqual(['pending', undefined, []]);
  h.go = async () => { throw Object.assign(new Error('err.threadUnsure'), { unsure: true }); };
  await expect(sendTaken(n, 'слова', async () => true)).rejects.toThrow('err.threadUnsure');
  expect(h.toasts).toMatchObject([{ title: 'toast.sentUnsure', tone: 'error' }]);
  expect(h.drafts[n]).toMatchObject({ status: 'pending', failed: true, error: expect.stringContaining('err.threadUnsure') });
  expect(h.handlers['drafts:get']({}).at(-1).sending).toBeUndefined();
  h.go = async () => true;
});
