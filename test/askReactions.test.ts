// A colleague's reaction to an agent's question, other than a plain yes, brings the user a card (asks.ts watchReactions, each
// minute). It is no urgent message: an app over the whole screen holds it ("Over full-screen apps: urgent only", the default).
import { afterEach, expect, test, vi } from 'vitest';

const SENT = Date.UTC(2026, 11, 16, 10, 0);
const MSGS = [{ id: String(SENT), author: 'Вы', mine: true, text: 'Реліз у четвер?', reactions: [{ key: 'surprised', who: '', at: SENT + 60_000 }] }];
const h = vi.hoisted(() => ({ toasts: [] as unknown[], fullScreen: false, reading: '', history: null as null | (() => Promise<{ msgs: unknown[] }>) }));
// serial: the app's queue, one task after another (base.ts)
const q = vi.hoisted(() => ({ tail: Promise.resolve() as Promise<unknown> }));
vi.mock('../src/base', () => ({ log() {}, errorText: String, saveState() {},
  serial: (fn: () => unknown) => { const r = q.tail.then(fn); q.tail = r.catch(() => {}); return r; },
  state: { drafts: { 3: { chatId: 'c1', title: 'Олена Приклад', ask: { project: 'p', question: 'Реліз у четвер?', at: 0, sent: Date.UTC(2026, 11, 16, 10, 0) } } } } }));
vi.mock('../src/store', () => ({ state: () => 'ok', readChats: async () => [{ id: 'c1', title: 'Олена Приклад', type: 'direct' }] }));
vi.mock('../src/teamsWindow', () => ({ openInTeams() {}, inChat() {}, readsChat: async (id: string) => id === h.reading, readHistory: () => (h.history ? h.history() : Promise.resolve({ msgs: MSGS })) }));
// as the filter does with fullScreen 'urgent': an app over the whole screen holds what is not urgent
vi.mock('../src/filters', () => ({ aiSkipped: () => false, skippedAuthor: () => false, quiet: () => false, screenBusy: (urgent = false) => !urgent && h.fullScreen }));
vi.mock('../src/pageLoad', () => ({ status: 'ready' }));
vi.mock('../src/toast', () => ({ toast: (o: unknown) => h.toasts.push(o), ding() {} }));
vi.mock('../src/i18n', () => ({ t: (k: string) => k }));
for (const m of ['teams', 'teamsSend', 'drafts', 'panel']) vi.doMock(`../src/${m}`, () => ({}));
vi.useFakeTimers({ now: SENT + 120_000 });
await import('../src/asks');
const { state } = await import('../src/base');

afterEach(() => { h.toasts.length = 0; h.fullScreen = false; h.history = null; h.reading = ''; delete (state.drafts[3].ask as { carded?: string[] }).carded; });

test('a reaction\'s card waits while an app is over the whole screen, and comes after it', async () => {
  h.fullScreen = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.toasts).toHaveLength(0);
  h.fullScreen = false;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.toasts).toHaveLength(1);
});

// Teams' data slow to answer (up to 30 s a script): the next minute's look does not run beside the first, and the reaction
// is carded once
test('a look still reading: the next minute\'s skips, one card', async () => {
  const waiting: (() => void)[] = [];
  h.history = () => new Promise(r => waiting.push(() => r({ msgs: MSGS })));
  await vi.advanceTimersByTimeAsync(120_000);
  h.history = null;
  for (const go of waiting) go();
  await vi.advanceTimersByTimeAsync(0);
  expect(h.toasts).toHaveLength(1);
});

// 2026-12-18 («я же сижу в чате, почему летят сообщения»): the user reads the question's chat in the active window — they see
// the reaction there; no card now, nor later for the same reaction
test('the question\'s chat open in the active window: no card, and none for that reaction after', async () => {
  h.reading = 'c1';
  await vi.advanceTimersByTimeAsync(60_000);
  h.reading = '';
  await vi.advanceTimersByTimeAsync(60_000);
  expect(h.toasts).toHaveLength(0);
});
