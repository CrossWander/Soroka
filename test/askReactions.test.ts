// A colleague's reaction to an agent's question, other than a plain yes, brings the user a card (asks.ts watchReactions, each
// minute). It is no urgent message: an app over the whole screen holds it ("Over full-screen apps: urgent only", the default).
import { afterEach, expect, test, vi } from 'vitest';

const SENT = Date.UTC(2026, 11, 16, 10, 0);
const h = vi.hoisted(() => ({ toasts: [] as unknown[], fullScreen: false, reads: 0, chats: null as null | (() => Promise<unknown[]>) }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {}, serial: (fn: () => unknown) => fn(),
  state: { drafts: { 3: { chatId: 'c1', title: 'Олена Приклад', ask: { project: 'p', question: 'Реліз у четвер?', at: 0, sent: Date.UTC(2026, 11, 16, 10, 0) } } } } }));
vi.mock('../src/store', () => ({ state: () => 'ok', readChats: () => { h.reads++; return h.chats ? h.chats() : Promise.resolve([{ id: 'c1', title: 'Олена Приклад', type: 'direct' }]); } }));
vi.mock('../src/teamsWindow', () => ({ openInTeams() {}, inChat() {},
  readHistory: async () => ({ msgs: [{ id: String(SENT), author: 'Вы', mine: true, text: 'Реліз у четвер?', reactions: [{ key: 'surprised', who: '', at: SENT + 60_000 }] }] }) }));
// as the filter does with fullScreen 'urgent': an app over the whole screen holds what is not urgent
vi.mock('../src/filters', () => ({ aiSkipped: () => false, skippedAuthor: () => false, quiet: () => false, screenBusy: (urgent = false) => !urgent && h.fullScreen }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), ding() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
for (const m of ['teams', 'teamsSend', 'drafts', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
vi.useFakeTimers({ now: SENT + 120_000 });
await import('../src/asks');
const { state } = await import('../src/base');

afterEach(() => { h.toasts.length = 0; h.fullScreen = false; h.reads = 0; h.chats = null; delete (state.drafts[3].ask as { carded?: string[] }).carded; });

test('a reaction\'s card waits while an app is over the whole screen, and comes after it', async () => {
  h.fullScreen = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.toasts).toHaveLength(0);
  h.fullScreen = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.toasts).toHaveLength(1);
});
