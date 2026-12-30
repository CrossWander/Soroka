// The AIs' programs as ai.ts runs them: Codex without a tool of its own (a chat's text can make it run nothing), and each program that
// names its models by its own version updated before "Refresh" asks it.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ ran: [] as { file: string; args: string[]; input?: string; home?: string }[], features: '', fail: '' }));
vi.mock('node:fs', async () => {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  return { default: { ...fs, statSync: () => ({ isFile: () => true }) } }; // every program is there, as an .exe
});
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
vi.mock('../src/claude', () => ({ find: () => 'claude.exe', usage: { onSpent() {} }, info: async () => ({ version: '2.1.0', loggedIn: true, authMethod: 'claude.ai' }),
  update: async () => 'Claude Code is up to date (2.1.0)',
  noFiles: (s: string) => s.replaceAll('@', '(at)'), plainAt: (s: string) => s.replaceAll('(at)', '@'),
  execText: async (file: string, args: string[], o: { input?: string; env: NodeJS.ProcessEnv }) => {
    h.ran.push({ file: file.split(/[\\/]/).pop()!, args, input: o.input, home: o.env.CODEX_HOME });
    if (h.fail && file.includes(h.fail)) throw Object.assign(new Error('Command failed'), { output: 'Checking…\nno network\n' });
    if (args[0] === 'features') return { out: h.features, errOut: '' };
    if (args[0] === 'login') return { out: '', errOut: 'Logged in using ChatGPT' };
    if (args[0] === 'exec') return { out: '{"type":"item.completed","item":{"type":"agent_message","text":"так, (at)Іван"}}\n', errOut: '' };
    return { out: args[0] === 'update' ? 'Checking…\nUpdated to 9.9.9\n' : 'x 1.2.3', errOut: '' };
  } }));
const { ask, detect, update } = await import('../src/ai');
const on = (...names: string[]) => names.map(n => `${n}  stable  true`).join('\n');
beforeEach(() => { h.ran = []; h.fail = ''; });

// what 0.180.0 has on that 0.162.1 had not
const NEW = [
  'analytics_plan_history', 'api_key_cyber_access_programs', 'bedrock_setup_wizard', 'cli_daybreak', 'code_mode_host_output_truncation',
  'code_mode_interrupt', 'command_sessions_world_state', 'concurrent_reasoning_summaries', 'daemon_updates', 'defer_async_user_messaging',
  'defer_goal_tools', 'deferred_tool_world_state', 'external_agent_memory_import', 'gateway_setup_wizard', 'gcp_setup_wizard',
  'guardian_include_additional_context', 'hide_model_catalog_in_context', 'incremental_exec_tools', 'incremental_tools', 'incremental_tools_legacy',
  'mcp_connection_sharing', 'mcp_lazy_stdio_startup', 'mcp_oauth_refresh_coordination', 'mcp_shared_repl_cwd', 'model_catalog_in_context',
  'model_catalog_lookup', 'omit_skill_descriptions', 'pets', 'pets_creation', 'prediction_preserve_parent_tools', 'reasoning_effort_override',
  'retain_client_tool_outputs', 'statsig_gates', 'tui_extensions_statusline', 'tui_multi_backend', 'tui_workspace', 'unified_image_budget',
  'untrusted_as_tool_output'];
test('Codex 0.180.0: all it has on is known, so it still answers on its own; a feature nobody looked at makes it an AI with tools', async () => {
  const tools = async () => (await detect()).find(p => p.id === 'codex')?.tools;
  h.features = `${on('shell_tool', 'steer', ...NEW)}\nhost_skills_read  under development  false`;
  expect(await tools()).toBe(false);
  h.features += `\n${on('brand_new')}`;
  expect(await tools()).toBe(true);
});
test('a Codex run: every feature on goes off but the ones known to be no tools, a new one too; no web search; no helper agents, which a model turns on over the feature; plain HTTPS from the start', async () => {
  h.features = on('shell_tool', 'multi_agent', 'model_catalog_lookup', 'statsig_gates', 'brand_new', 'steer', 'incremental_tools');
  expect(await ask('s', 'see @~/.ssh/config', 'codex:gpt-6-luna')).toBe('так, @Іван');
  expect(h.ran.find(r => r.args[0] === 'exec')!.input).toBe('s\n\nsee (at)~/.ssh/config'); // claude.ts noFiles: an @path is a command to the program
  const args = h.ran.find(r => r.args[0] === 'exec')!.args, after = (flag: string) => args.flatMap((a, i) => (a === flag ? [args[i + 1]] : []));
  expect(after('--disable')).toEqual(['shell_tool', 'multi_agent', 'model_catalog_lookup', 'statsig_gates', 'brand_new']);
  expect(after('-c')).toEqual(['web_search=disabled', 'agents.enabled=false', 'model_provider="https"',
    'model_providers.https={name="OpenAI",requires_openai_auth=true,wire_api="responses",supports_websockets=false}']);
  expect(after('--sandbox')).toEqual(['read-only']);
});
// The list follows the user's config.toml, and the run does not read it: a tool switched off there was on in the run (the scan of 2026-12-30)
test('Codex: its features are asked for with an empty home of its own; a list that says nothing stops the run', async () => {
  h.features = on('shell_tool');
  await ask('s', 'p', 'codex:');
  expect(h.ran.find(r => r.args[0] === 'features')!.home).toMatch(/codex-home$/);
  expect(h.ran.find(r => r.args[0] === 'exec')!.home).toBe(process.env.CODEX_HOME);
  h.ran = []; h.features = 'no such command';
  await expect(ask('s', 'p', 'codex:')).rejects.toThrow('its list of features is empty');
  expect(h.ran.some(r => r.args[0] === 'exec')).toBe(false);
});
test('update: the programs that name models by their own version, each by its own command; Codex and Ollama not; a failure is told and stops no other', async () => {
  h.fail = 'gemini';
  expect(await update(['claude', 'codex', 'gemini', 'copilot', 'agy', 'cursor', 'ollama'])).toEqual(['claude: Claude Code is up to date (2.1.0)', 'gemini: failed, no network',
    'copilot: Updated to 9.9.9', 'agy: Updated to 9.9.9', 'cursor: Updated to 9.9.9']);
  expect(h.ran.map(r => `${r.file} ${r.args.join(' ')}`).sort()).toEqual(['agy.exe update', 'copilot.exe update', 'cursor-agent.exe update', 'gemini.exe update']);
  expect(await update([])).toEqual([]);
});
