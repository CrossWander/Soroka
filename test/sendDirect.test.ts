// A message sent by Teams' own command with its chat not opened (src/sendDirect.ts): the page's script runs here against a
// stand-in of Teams' React context with its Apollo client; the chat's local data is a list the client adds to.
import { beforeEach, expect, test, vi } from 'vitest';

type Vars = { convId: string; action: string; message: { clientMessageId: string; messageType: string; content: string } };
const h = vi.hoisted(() => ({ logs: [] as string[], calls: [] as any[], data: [] as { id: string; at: number; mine: boolean; text: string }[] | null, answer: undefined as unknown as (v: any) => unknown, fiber: null as unknown, queued: 0, typed: [] as unknown[][], threads: [] as string[][] }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/teamsWindow', () => ({ withTeams: (fn: () => unknown) => { h.queued++; return fn(); }, inChat: (id: string | undefined, fn: () => unknown) => { h.typed.push(['opened', id]); return fn(); } }));
vi.mock('../src/teamsSend', async () => ({ ...(await vi.importActual<object>('../src/teamsSend')), send: async (c: { id: string }, text: string) => { h.typed.push(['typed', c.id, text]); },
  replyInThread: async (p: object, text: string) => { h.typed.push(['in the thread', p, text]); } }));
vi.mock('../src/store', () => ({ latest: async () => h.data && [...h.data], thread: async (conv: string, mid: string) => { h.threads.push([conv, mid]); return h.data && [...h.data]; } }));
vi.mock('../src/teams', async () => ({ ...(await vi.importActual<object>('../src/teams')), sleep: async (ms: number) => { vi.advanceTimersByTime(ms); },
  run: async (fn: (arg: unknown) => unknown, arg: unknown) => {
    vi.stubGlobal('document', { querySelector: (s: string) => (s === '[data-tid="app-bar-wrapper"]' && h.fiber ? { __reactFiber$x: h.fiber } : null) });
    return JSON.parse(JSON.stringify(await fn(JSON.parse(JSON.stringify(arg)))));
  } }));
const { sendDirect, sendTo, asHtml } = await import('../src/sendDirect');

const CHAT = { id: '48:notes', title: 'Я' }, TEXT = '🤖 Готово <b>\nдруге';
const client = (name: string) => ({ query() {}, mutate: (o: { mutation: unknown; variables: Vars }) => { h.calls.push([name, o]); return h.answer(o.variables); } });
const sent = (text = TEXT) => { h.data!.push({ id: `m${h.data!.length + 1}`, at: Date.now(), mine: true, text }); };
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(Date.now() + 3_600_000), toFake: ['Date', 'setTimeout'] }); // an hour on: no pause after a failure left from the test before
  h.logs.length = h.calls.length = h.typed.length = h.threads.length = h.queued = 0; h.data = [];
  h.answer = async () => { sent(); return { data: { sendMessage: { id: 'm1' } } }; };
  // a part of the page with a client of its own under the app's
  h.fiber = { memoizedProps: { value: { client: { off: 1 } } }, return: { memoizedProps: { value: { client: client('part') } }, return: { memoizedProps: {}, return: { memoizedProps: { value: { client: client('app') } }, return: null } } } };
});

test('the text as Teams\' HTML: lines, spaces, signs of HTML, a link, Teams\' own emoji as its picture, another emoji as it is', () => {
  expect(asHtml('a <b> & "c"\n  два  пробіли')).toBe('<p>a &lt;b&gt; &amp; &quot;c&quot;<br>\u00a0\u00a0два\u00a0\u00a0пробіли</p>');
  expect(asHtml('див. (https://example.com/a?b=1&c=2).')).toBe('<p>див. (<a href="https://example.com/a?b=1&amp;c=2" title="https://example.com/a?b=1&amp;c=2">https://example.com/a?b=1&amp;c=2</a>).</p>');
  expect(asHtml('🤖 так 🎉')).toBe('<p><img itemtype="http://schema.skype.com/Emoji" itemid="smilerobot" alt="🤖" title="🤖"> так 🎉</p>');
  expect(asHtml('a\n\nb')).toBe('<p>a<br><br>b</p>');
});

test('sent by the app\'s own client, the chat not opened: its id, a new message, the text as HTML; in the queue of the work with Teams', async () => {
  expect(await sendDirect(CHAT, TEXT)).toBe(true);
  expect(h.queued).toBe(1);
  expect(h.calls).toHaveLength(1);
  const [who, { mutation, variables }] = h.calls[0];
  expect(who).toBe('app');
  expect(variables).toEqual({ convId: '48:notes', action: 'Create', message: { clientMessageId: expect.stringMatching(/^\d{15,19}$/), messageType: 'RichText/Html', content: asHtml(TEXT) } });
  const op = mutation.definitions[0], field = op.selectionSet.selections[0];
  expect([mutation.kind, op.operation, field.name.value]).toEqual(['Document', 'mutation', 'sendMessage']);
  expect(op.variableDefinitions.map((v: any) => v.variable.name.value)).toEqual(field.arguments.map((a: any) => a.value.name.value));
  await vi.waitFor(() => expect(h.logs.join('\n')).toMatch(/as written/));
  expect(h.logs.join('\n')).not.toMatch(/Готово|друге|48:notes/);
});

test('no such command in the page: false, for the caller to type it as before', async () => {
  h.fiber = { memoizedProps: { value: {} }, return: null };
  expect(await sendDirect(CHAT, TEXT)).toBe(false);
  h.fiber = null; // no app bar yet
  expect(await sendDirect(CHAT, TEXT)).toBe(false);
  expect(h.calls).toHaveLength(0);
});

// Typed again after a call that may have worked, the message would go twice
test('the command failed and the chat has no such message: said so, never typed; the next 10 minutes go the old way', async () => {
  h.answer = async () => { throw new Error(`Variable "$message" got invalid value { content: "<p>Готово; друге</p>" }; Field "x" is not defined`); };
  await expect(sendDirect(CHAT, TEXT)).rejects.toThrow('err.sentUnsure');
  expect(h.logs.join('\n')).toContain('Field "x" is not defined');
  expect(h.logs.join('\n')).not.toMatch(/Готово|друге/);
  expect(await sendDirect(CHAT, TEXT)).toBe(false);
  expect(h.calls).toHaveLength(1);
  vi.setSystemTime(Date.now() + 11 * 60_000);
  h.answer = async () => { sent(); return { data: { sendMessage: { id: 'm1' } } }; };
  expect(await sendDirect(CHAT, TEXT)).toBe(true);
});

test('an error, but the message is in the chat: sent', async () => {
  h.answer = async () => { sent(); throw new Error('Network request failed'); };
  expect(await sendDirect(CHAT, TEXT)).toBe(true);
});

test('the same text sent before does not count, nor a new message with other words, nor a colleague\'s', async () => {
  sent();
  h.answer = async () => { sent('інше'); h.data!.push({ id: 'theirs', at: Date.now(), mine: false, text: TEXT }); return { errors: [{ message: 'refused' }] }; };
  await expect(sendDirect(CHAT, TEXT)).rejects.toThrow('err.sentUnsure');
});

test('no local data to look in, no answer of the command in time: not sure, never "sent"', async () => {
  h.data = null;
  h.answer = () => { queueMicrotask(() => vi.advanceTimersByTime(20_000)); return new Promise(() => {}); };
  await expect(sendDirect(CHAT, TEXT)).rejects.toThrow('err.sentUnsure');
  expect(h.logs.join('\n')).toContain('no answer');
});

test('the local data read only after the command: an older message with the same words is not taken for this one', async () => {
  sent();
  const old = h.data; h.data = null;
  h.answer = async () => { h.data = old; throw new Error('refused'); };
  await expect(sendDirect(CHAT, TEXT)).rejects.toThrow('err.sentUnsure');
});

test('an answer without the message is no success', async () => {
  h.answer = async () => ({ data: { sendMessage: null } });
  await expect(sendDirect(CHAT, TEXT)).rejects.toThrow('err.sentUnsure');
});

test('sendTo: the command there, no chat opened; not there, typed in the chat as before; not confirmed, an error and nothing typed', async () => {
  await sendTo(CHAT, TEXT);
  expect([h.calls.length, h.typed]).toEqual([1, []]);
  const fiber = h.fiber;
  h.fiber = null;
  await sendTo(CHAT, TEXT);
  expect(h.typed).toEqual([['opened', '48:notes'], ['typed', '48:notes', TEXT]]);
  Object.assign(h, { fiber, typed: [], answer: async () => { throw new Error('refused'); } });
  await expect(sendTo(CHAT, TEXT)).rejects.toThrow('err.sentUnsure');
  expect(h.typed).toEqual([]);
});

// A reply without its post's id would go out as a new post for the whole channel to see (Teams' code: SendMessageInput.replyChainId)
test('a reply into a channel post\'s thread: the channel, the post it answers, told as a channel\'s; looked for in that thread', async () => {
  const CHANNEL = { id: '19:pos@thread.tacv2', title: 'Команда · Загальний' };
  await sendTo(CHANNEL, 'Так', '1766000000000');
  const { mutation, variables } = h.calls[0][1], field = mutation.definitions[0].selectionSet.selections[0];
  expect(variables).toEqual({ convId: '19:pos@thread.tacv2', action: 'Create', sendFromChannel_ToBeRefactored: true,
    message: { clientMessageId: expect.any(String), messageType: 'RichText/Html', content: '<p>Так</p>', replyChainId: '1766000000000' } });
  expect(field.arguments.map((a: any) => a.name.value)).toEqual(Object.keys(variables));
  expect(h.threads[0]).toEqual(['19:pos@thread.tacv2', '1766000000000']);
  expect(h.typed).toEqual([]);
  h.fiber = null; // no command here: typed in the thread, as before
  await sendTo(CHANNEL, 'Так', '1766000000000');
  expect(h.typed).toEqual([['opened', undefined], ['in the thread', { conv: '19:pos@thread.tacv2', mid: '1766000000000', title: 'Команда · Загальний' }, 'Так']]);
});

test('a chat\'s message names no post and no channel', async () => {
  await sendTo(CHAT, 'Так');
  expect(Object.keys(h.calls[0][1].variables)).toEqual(['convId', 'action', 'message']);
  expect(h.calls[0][1].variables.message).not.toHaveProperty('replyChainId');
  expect(h.threads).toEqual([]);
});
