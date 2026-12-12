// Soroka's MCP server, its messages (mcpStdio.ts carries them over stdio): JSON-RPC 2.0 answers to an MCP client — an AI
// agent the user added Soroka to («Доступ агентів до Сороки») — and the one tool so far, draft_reply. Node only: it loads in vitest.
export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown>; run(args: Record<string, unknown>): Promise<string> };

const VERSIONS = ['2025-06-18', '2025-03-26'];
const fail = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

// The answer to one message; undefined for a notification (no id): nothing goes back.
export async function mcpReply(msg: unknown, tools: McpTool[], version: string): Promise<unknown | undefined> {
  const m = msg as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> } | null;
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return fail(m && !Array.isArray(m) ? m.id : null, -32600, 'invalid request');
  if (m.id === undefined) return undefined;
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
  switch (m.method) {
    case 'initialize': {
      const asked = m.params?.protocolVersion;
      return ok({ protocolVersion: VERSIONS.includes(asked as string) ? asked : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'soroka', version } });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = tools.find(t => t.name === m.params?.name);
      if (!tool) return fail(m.id, -32602, `unknown tool: ${String(m.params?.name)}`);
      try {
        return ok({ content: [{ type: 'text', text: await tool.run((m.params?.arguments ?? {}) as Record<string, unknown>) }] });
      } catch (e) { // the agent reads why and tells the user: a tool error, not a protocol one
        return ok({ content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    default: return fail(m.id, -32601, `method not found: ${m.method}`);
  }
}

// draft_reply: the agent's reply as an answer card in «Відповіді»; make() asks the running Soroka for it and gives the card's
// number. Nothing is sent from here: the user sends the card.
export function draftTool(make: (chat: string, text: string, note?: string) => Promise<string>): McpTool {
  return {
    name: 'draft_reply',
    description: 'Put a reply into a Teams chat as a draft card in Soroka. Call it only when the user asks to put the reply into the chat. '
      + 'Nothing is sent: the user reads it, may edit it, and sends it with the card\'s Send button.',
    inputSchema: { type: 'object', properties: {
      chat: { type: 'string', description: 'The chat\'s title, as chat.md names it' },
      text: { type: 'string', description: 'The reply, as it should appear in the chat' },
      note: { type: 'string', description: 'Optional: one line for the card, e.g. what the reply answers' },
    }, required: ['chat', 'text'] },
    async run({ chat, text, note }) {
      if (typeof chat !== 'string' || !chat.trim() || typeof text !== 'string' || !text.trim()) throw new Error('chat and text required');
      if (text.trim().length > 5000) throw new Error('text over 5000 characters');
      const n = await make(chat.trim(), text.trim(), typeof note === 'string' && note.trim() ? note.trim() : undefined);
      return `Card #${n} is in Soroka's replies panel. Nothing is sent until the user clicks its Send button.`;
    },
  };
}
