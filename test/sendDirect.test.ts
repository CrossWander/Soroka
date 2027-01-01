// A message sent by Teams' own command with its chat not opened (src/sendDirect.ts): the page's script runs here against a
// stand-in of Teams' React context with its Apollo client; the chat's local data is a list the client adds to.
import { beforeEach, expect, test, vi } from 'vitest';

type Vars = { convId: string; action: string; message: { clientMessageId: string; messageType: string; content: string } };
const h = vi.hoisted(() => ({ logs: [] as string[], calls: [] as any[], data: [] as { id: string; at: number; mine: boolean; text: string }[] | null, answer: undefined as unknown as (v: any) => unknown, fiber: null as unknown, queued: 0, threads: [] as string[][], typed: [] as unknown[][] }));
vi.mock('../src/base', () => ({ log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, errorText: (e: Error) => e.message }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/teamsWindow', () => ({ withTeams: (fn: () => unknown) => { h.queued++; return fn(); }, inChat: (id: string | undefined, fn: () => unknown) => { h.typed.push(['opened', id]); return fn(); } }));
vi.mock('../src/teamsSend', async () => ({ ...(await vi.importActual<object>('../src/teamsSend')), send: async (c: { id: string }, text: string, o: { quote?: string }) => { h.typed.push(['typed', c.id, text, ...(o.quote ? [o] : [])]); },
  replyInThread: async (p: { conv: string; mid: string }, text: string) => { h.typed.push(['in the thread', p.conv, p.mid, text]); } }));
vi.mock('../src/store', () => ({ latest: async () => h.data && [...h.data], thread: async (conv: string, mid: string) => { h.threads.push([conv, mid]); return h.data && [...h.data]; } }));
vi.mock('../src/teams', async () => ({ ...(await vi.importActual<object>('../src/teams')), sleep: async (ms: number) => { vi.advanceTimersByTime(ms); },
  run: async (fn: unknown, arg: unknown) => {
    vi.stubGlobal('document', { querySelector: (s: string) => (s === '[data-tid="app-bar-wrapper"]' && h.fiber ? { __reactFiber$x: h.fiber } : null) });
    return JSON.parse(JSON.stringify(await (0, eval)(`(${fn})(${JSON.stringify(arg)})`)));
  } }));
const { sendDirect, sendTo, takeBack, asHtml, forClipboard } = await import('../src/sendDirect');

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
  const link = (u: string) => `<a href="${u}" title="${u}">${u}</a>`, wiki = 'https://example.com/Foo_(bar)';
  expect(asHtml(`(${wiki}), ${wiki}/a.`), 'a bracket with its pair in the address').toBe(`<p>(${link(wiki)}), ${link(`${wiki}/a`)}.</p>`);
  expect(asHtml('\tb\tc')).toBe('<p>\u00a0\u00a0\u00a0\u00a0b\u00a0\u00a0\u00a0\u00a0c</p>');
});

// The user asked an agent for a table: the chat showed its bars and stars (2026-12-28)
const row = (...cells: string[]) => `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`, b = (s: string) => `<strong>${s}</strong>`;
const tableOf = (...rows: string[]) => `<table><tbody>${rows.join('')}</tbody></table>`;
test('an agent\'s Markdown table becomes Teams\' own, the lines around it stay apart from it', () => {
  expect(asHtml('Видано 2:\n\n| Час | Сума, грн |\n|---|---:|\n| 14:58 | 1 500 |\n| 17:06 | **5 688** |\n\nУсе.'))
    .toBe(`<p>Видано 2:<br>&nbsp;</p>${tableOf(row(b('Час'), b('Сума, грн')), row('14:58', '1 500'), row('17:06', b('5 688')))}<p><br>Усе.</p>`);
  expect(asHtml('a | b\n--- | :-:\n1 | 2'), 'without the outer bars').toBe(tableOf(row(b('a'), b('b')), row('1', '2')));
  expect(asHtml('a | b |\n---|---|\n1 | 2 |'), 'with the last bars alone').toBe(tableOf(row(b('a'), b('b')), row('1', '2')));
  expect(asHtml('| a | b |\n|---|---|\n| 1 |\n| x \\| y | <i> | ще |'), 'a short row, a bar in a cell, a long row: nothing lost')
    .toBe(tableOf(row(b('a'), b('b')), row('1', ''), row('x | y', '&lt;i&gt;', 'ще')));
  expect(asHtml('| **a** | `b` |\n|---|---|'), 'a head with marks of its own, no rows').toBe(tableOf(row(b('a'), b('<code>b</code>'))));
  expect(asHtml('🤖 | a | b |\n|---|---|\n| 1 | 2 |'), 'after the agent\'s mark')
    .toBe(`<p><img itemtype="http://schema.skype.com/Emoji" itemid="smilerobot" alt="🤖" title="🤖"> </p>${tableOf(row(b('a'), b('b')), row('1', '2'))}`);
});
test('bars and dashes that are no table stay as written', () => {
  for (const s of ['так | ні', 'a | b\nc | d', 'a | b\n---', 'a | b | c\n|---|---|', '---|---', 'a\n|---|\n|---|x', '|один|\n----']) expect(asHtml(s), s).toBe(`<p>${s.replaceAll('\n', '<br>')}</p>`);
});
test('**bold**, `code`, a heading and a block of code as Teams\' own; stars and hashes of other uses stay', () => {
  expect(asHtml('- **Каса 3**: див. **https://example.com/a** і `a**b**c <x>`')).toBe(`<p>- ${b('Каса 3')}: див. ${b('<a href="https://example.com/a" title="https://example.com/a">https://example.com/a</a>')} і <code>a**b**c &lt;x&gt;</code></p>`);
  expect(asHtml('### **Що** далі\n**`x` і y**')).toBe(`<p>${b('Що далі')}<br>${b('<code>x</code> і y')}</p>`);
  expect(asHtml('Лог:\n```sql\nselect *\n  from | t\n|---|\n<b> **x**\n```\nдалі')).toBe('<p>Лог:</p><pre><code>select *<br>  from | t<br>|---|<br>&lt;b&gt; **x**</code></pre><p>далі</p>');
  for (const s of ['src/**/*.ts і lib/**/*.js', '2 ** 3 ** 4', 'a**b**c', 'слово**а** тут', '**а**слово', '# один', '**', '****', '#1 і #2', '5 * 3', 'одна ` лапка', '```\nне закрито']) expect(asHtml(s), s).toBe(`<p>${s.replaceAll('\n', '<br>')}</p>`);
});
test('Jira\'s own markup is not Teams\': a text written for Jira goes as it is', () => {
  const wiki = ['h2. Що зроблено', '*Каса 3*: {{retry}} і {code:sql}select 1{code}', '||Час||Сума||', '|14:58|1 500|', '|17:06|5 688|', '----', '* пункт', '# перший', '## вкладений', '# другий', '[POS-1|https://example.com/x]'];
  expect(asHtml(wiki.join('\n')).replace(/<a [^>]*>|<\/a>/g, '')).toBe(`<p>${wiki.join('<br>')}</p>`);
});
test('a table in the chat\'s data, read without its bars and stars, is «as written»; other words are not', async () => {
  const text = '**Разом**\n| a | b |\n|---|---|\n| 1 | 2 |';
  h.answer = async () => { sent('Разом a b 1 2'); throw new Error('no answer'); };
  expect(await sendDirect(CHAT, text)).toBe(true);
  h.answer = async () => { sent('Разом a b 1 3'); throw new Error('no answer'); };
  await expect(sendDirect(CHAT, text)).rejects.toThrow('err.sentUnsure');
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
  const err = await sendDirect(CHAT, TEXT).catch(e => e);
  expect([err.message, err.unsure], 'told apart from not sent').toEqual(['err.sentUnsure', true]);
  expect(h.logs.join('\n')).toContain('Field "x" is not defined');
  expect(h.logs.join('\n')).not.toMatch(/Готово|друге/);
  expect(await sendDirect(CHAT, TEXT)).toBe(false);
  expect(h.calls).toHaveLength(1);
  vi.setSystemTime(Date.now() + 11 * 60_000);
  h.answer = async () => { sent(); return { data: { sendMessage: { id: 'm1' } } }; };
  expect(await sendDirect(CHAT, TEXT)).toBe(true);
});

test('what is written with no click is asked about once more as its turn in the queue comes: no longer wanted, nothing is called', async () => {
  let asked = 0;
  expect(await sendDirect(CHAT, TEXT, [], undefined, undefined, async () => { asked++; expect([h.queued, h.calls.length]).toEqual([1, 0]); return false; })).toBe(false);
  expect([asked, h.calls.length]).toEqual([1, 0]);
  expect(await sendDirect(CHAT, TEXT, [], undefined, undefined, async () => true)).toBe(true);
  expect(h.calls).toHaveLength(1);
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

// 2026-12-29: «чтобы ответ от агента мог быть с цитатой сообщения, как это в тимсе»: Teams' own quote (its createBlockquoteTag)
test('a quote stands before the text as Teams\' own; with no command, it is typed with that very message quoted', async () => {
  const quote = { id: '1766000000000', from: '8:orgid:1', who: 'Олена "О" Приклад', text: 'так <b>' };
  await sendTo(CHAT, 'Готово', undefined, quote);
  expect(h.calls[0][1].variables.message.content).toBe('<blockquote itemscope="" itemtype="http://schema.skype.com/Reply" itemid="1766000000000"><strong itemprop="mri" itemid="8:orgid:1">Олена &quot;О&quot; Приклад</strong>'
    + '<span itemprop="time" itemid="1766000000000"></span><p itemprop="preview">так &lt;b&gt;</p></blockquote><p>Готово</p>');
  h.fiber = null;
  await sendTo(CHAT, 'Готово', undefined, quote);
  expect(h.typed).toEqual([['opened', '48:notes'], ['typed', '48:notes', 'Готово', { quote: '1766000000000' }]]);
});

// A reply without its post's id would go out as a new post for the whole channel to see (Teams' code: SendMessageInput.replyChainId)
const CHANNEL = { id: '19:pos@thread.tacv2', title: 'Команда · Загальний' }, POST = '1766000000000', root = () => { h.data = [{ id: POST, at: Date.now(), mine: false, text: 'Питання' }]; };
const reply = () => sendTo(CHANNEL, 'Так', undefined, undefined, POST), OLD_WAY = [['opened', undefined], ['in the thread', CHANNEL.id, POST, 'Так']];
test('a reply into a channel post\'s thread: the channel, the post it answers, told as a channel\'s; looked for in that thread', async () => {
  root(); h.answer = async () => { sent('Так'); return { data: { sendMessage: { id: 'm1' } } }; };
  await reply();
  const { mutation, variables } = h.calls[0][1], field = mutation.definitions[0].selectionSet.selections[0];
  expect(variables).toEqual({ convId: CHANNEL.id, action: 'Create', sendFromChannel_ToBeRefactored: true,
    message: { clientMessageId: expect.any(String), messageType: 'RichText/Html', content: '<p>Так</p>', replyChainId: POST } });
  expect(field.arguments.map((a: any) => a.name.value)).toEqual(expect.arrayContaining(Object.keys(variables)));
  expect([h.threads, h.typed, h.logs.at(-1)]).toEqual([[[CHANNEL.id, POST], [CHANNEL.id, POST]], [], "send: in the thread's data: as written"]);
});
test('a chat\'s message names no post and no channel', async () => {
  await sendTo(CHAT, 'Так');
  const { variables } = h.calls[0][1];
  expect([Object.keys(variables), 'replyChainId' in variables.message, h.threads]).toEqual([['convId', 'action', 'message'], false, []]);
});
test('into a thread that cannot be read here, or with no command: typed in the thread, as before', async () => {
  h.data = null; await reply(); h.data = []; await reply();
  root(); h.fiber = null; await reply();
  expect([h.calls, h.typed]).toEqual([[], [...OLD_WAY, ...OLD_WAY, ...OLD_WAY]]);
});
// the last of these: no other goes this way till Soroka starts again, however long
test('Teams says it is sent and the thread has no such reply: the user is told where to look, the next is typed as before; chats are not concerned', async () => {
  root(); h.answer = async () => ({ data: { sendMessage: { id: 'm1' } } });
  await expect(reply()).rejects.toMatchObject({ message: 'err.threadUnsure', unsure: true });
  expect([h.calls.length, h.typed]).toEqual([1, []]);
  vi.advanceTimersByTime(3_600_000); await reply();
  expect([h.calls.length, h.typed]).toEqual([1, OLD_WAY]);
  h.answer = async () => { sent('Так'); return { data: { sendMessage: { id: 'm2' } } }; };
  await sendTo(CHAT, 'Так'); expect(h.calls.length).toBe(2);
});

test('a message taken back by Teams\' own command: its chat and its id, in the queue; not done is said, with no word of anybody\'s in the log', async () => {
  h.answer = async () => ({ data: { deleteMessage: { id: '1700000000001' } } });
  expect(await takeBack('19:a@thread.tacv2', '1700000000001')).toBe(true);
  const [[, { mutation, variables }]] = h.calls, [op] = mutation.definitions, [field] = op.selectionSet.selections;
  expect([op.operation, op.name.value, field.name.value, field.arguments.map((a: any) => a.name.value)]).toEqual(['mutation', 'ComponentsMessageSharedDeleteMessageMutation', 'deleteMessage', ['convId', 'messageId']]);
  expect(op.variableDefinitions.map((v: any) => v.type.type.name.value)).toEqual(['ID', 'ID']);
  expect([variables, h.queued]).toEqual([{ convId: '19:a@thread.tacv2', messageId: '1700000000001' }, 1]);
  expect(h.logs).toEqual([expect.stringMatching(/^send: a message of Soroka's own taken back by Teams' own command, \d+ ms$/)]);
  for (const answer of [async () => ({ errors: [{ message: 'no' }] }), async () => ({ data: { deleteMessage: null } }), async () => { throw new Error('x'); }, () => new Promise(() => {})]) {
    h.answer = answer;
    const r = takeBack('c', '1');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await r).toBe(false);
  }
  h.fiber = null;
  expect(await takeBack('c', '1')).toBe(false);
  expect(h.logs.slice(1).every(l => l.includes('not taken back: '))).toBe(true);
});
test('copied out of a card: a table and bold for an editor that takes HTML, the text as typed for the rest', () => {
  const text = '🤖 **Каса 3** 🎉\n\n| Час | Сума |\n|---|---|\n| 14:58 | 1 500 |';
  const { 'text/plain': plain, 'text/html': html } = forClipboard(text);
  expect(plain).toBe(text.replaceAll('\n', '\r\n'));
  expect(html, 'an emoji as itself, not as the mark of Teams\' serializer').toBe('<p>🤖 <strong>Каса 3</strong> 🎉<br>&nbsp;</p><table><tbody><tr><td><strong>Час</strong></td><td><strong>Сума</strong></td></tr><tr><td>14:58</td><td>1 500</td></tr></tbody></table>');
  expect(forClipboard('`x`')['text/html']).toBe('<p><code>x</code></p>');
  for (const s of ['Так, о 15:00 🎉', 'два\r\nрядки', '||Час||Сума||\n|14:58|*1 500*|', 'https://example.com/a', '<strong>x</strong>'])
    expect(forClipboard(s), 'nothing to build: text alone').toEqual({ 'text/plain': s.replace(/\r?\n/g, '\r\n') });
});
