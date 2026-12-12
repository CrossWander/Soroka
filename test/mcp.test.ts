// Soroka's MCP server (`Soroka.exe --mcp`): the JSON-RPC answers and the draft_reply tool, without the stdio around them.
import { expect, test } from 'vitest';
import { draftTool, mcpReply, type McpTool } from '../src/mcp';

const tool = (run: McpTool['run']): McpTool => ({ name: 'echo', description: 'd', inputSchema: { type: 'object' }, run });
const call = (id: number, method: string, params?: unknown) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });

test('initialize: tools only, the client\'s version when known', async () => {
  expect(await mcpReply(call(1, 'initialize', { protocolVersion: '2025-03-26' }), [], '0.35.0')).toEqual({ jsonrpc: '2.0', id: 1,
    result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'soroka', version: '0.35.0' } } });
  expect(await mcpReply(call(2, 'initialize', { protocolVersion: '1999-01-01' }), [], '0.35.0')).toMatchObject({ result: { protocolVersion: '2025-06-18' } });
});

test('notifications: nothing written', async () => {
  expect(await mcpReply({ jsonrpc: '2.0', method: 'notifications/initialized' }, [], '1')).toBeUndefined();
});

test('ping → {}; tools/list gives each tool without run', async () => {
  expect(await mcpReply(call(3, 'ping'), [], '1')).toEqual({ jsonrpc: '2.0', id: 3, result: {} });
  expect(await mcpReply(call(4, 'tools/list'), [tool(async () => '')], '1'))
    .toEqual({ jsonrpc: '2.0', id: 4, result: { tools: [{ name: 'echo', description: 'd', inputSchema: { type: 'object' } }] } });
});

test('tools/call: text content', async () => {
  expect(await mcpReply(call(5, 'tools/call', { name: 'echo', arguments: { a: 1 } }), [tool(async () => 'ok')], '1'))
    .toEqual({ jsonrpc: '2.0', id: 5, result: { content: [{ type: 'text', text: 'ok' }] } });
});

test('tools/call: a tool that throws is a tool error', async () => {
  expect(await mcpReply(call(6, 'tools/call', { name: 'echo', arguments: {} }), [tool(async () => { throw new Error('no chat matches "x"'); })], '1'))
    .toEqual({ jsonrpc: '2.0', id: 6, result: { content: [{ type: 'text', text: 'no chat matches "x"' }], isError: true } });
});

test('errors: unknown tool -32602, unknown method or server/discover -32601, an array or no jsonrpc -32600', async () => {
  const code = async (msg: unknown) => ((await mcpReply(msg, [tool(async () => '')], '1')) as { error?: { code: number } }).error?.code;
  expect(await code(call(7, 'tools/call', { name: 'nope', arguments: {} }))).toBe(-32602);
  expect(await code(call(8, 'resources/list'))).toBe(-32601);
  expect(await code(call(9, 'server/discover'))).toBe(-32601);
  expect(await code([call(10, 'ping')])).toBe(-32600);
  expect(await code({ id: 11, method: 'ping' })).toBe(-32600);
});

test('draftTool: chat and text required, text at most 5000; the card number in the answer', async () => {
  const made: unknown[][] = [];
  const t = draftTool(async (...a) => { made.push(a); return '7'; });
  expect(t.name).toBe('draft_reply');
  const answer = await t.run({ chat: 'Техсинк', text: ' Привіт ' });
  expect(made).toEqual([['Техсинк', 'Привіт', undefined]]);
  expect(answer).toContain('#7');
  expect(answer).toMatch(/nothing is sent/i);
  for (const s of [answer, t.description]) expect(s, 'the app speaks the user\'s language: no Ukrainian button names here').not.toMatch(/[а-яіїєґ]/i);
  for (const bad of [{ chat: 'x', text: '  ' }, { text: 'a' }, { chat: 1, text: 'a' }]) await expect(t.run(bad)).rejects.toThrow('chat and text required');
  await expect(t.run({ chat: 'x', text: 'я'.repeat(5001) })).rejects.toThrow('text over 5000 characters');
  expect(made).toHaveLength(1);
});
