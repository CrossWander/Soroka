// An agent follows the post it was given: what the looks of its command give (src/channelRead.ts postNews, src/mcpStdio.ts watch) beside what
// holds its own reply (src/later.ts, the real one here). Found by a review, 2026-12-26: the two had one mark between them.
import { beforeEach, expect, test, vi } from 'vitest';
import type { StoreMessage } from '../src/storePage';

const h = vi.hoisted(() => ({ msgs: [] as unknown[] }));
vi.mock('electron', () => ({}));
vi.mock('../src/base', () => ({ settings: { aiSkip: 'Марко Тест', takenText: '' }, state: { aiKept: {} }, errorText: String, log() {} }));
vi.mock('../src/store', () => ({ channels: async () => ({ '19:c@thread.tacv2': 'Команда · Загальний' }), thread: async () => h.msgs, postThread: async () => h.msgs }));
const KEY = 'post:19:c@thread.tacv2/1000', HIDDEN = { author: 'Марко Тест' };
const m = (at: number, text: string, more: Partial<StoreMessage> = {}) => ({ id: String(at), at, author: 'Олена Приклад', from: more.author ?? 'a', mine: false, text, images: [], files: [], ...more });
const { watch } = await import('../src/mcpStdio');
let news: typeof import('../src/channelRead'), later: typeof import('../src/later');
const started = async () => { vi.resetModules(); news = await import('../src/channelRead'); later = await import('../src/later'); }; // Soroka anew: it keeps nothing of the watch
const said = (text: string) => text.split('\n').filter(l => / Олена Приклад: | Me: /.test(l)).map(l => l.replace(/^.*?: /, ''));
// a run of the command; meanwhile: what happens in its pauses, by their length
const run = (meanwhile: (ms: number) => unknown = () => {}) => { let n = 0; return watch(q => news.postNews(KEY, q), async ms => { if (n++ > 20) throw new Error('goes on'); await meanwhile(ms); }); };
const held = async () => (await later.newer({ chatId: '19:c@thread.tacv2', post: '1000' }, later.sinceFor(KEY)))!.map(x => x.text); // what would stop the agent's reply told to go
beforeEach(async () => { await started(); later.given(KEY, 1100); h.msgs = [m(1000, 'Каса 3 стоїть')]; });

test('a hidden person wrote before the one it tells: told once, by this run and the next; the hidden one still stops the reply', async () => {
  h.msgs.push(m(1110, 'тс', HIDDEN), m(1120, 'полагодили'));
  expect(said(await run())).toEqual(['полагодили']);
  await expect(run()).rejects.toThrow('goes on'); // nothing more to tell
  expect(await held()).toEqual(['тс', 'полагодили']);
});
test('until the command prints, what it found still stops the agent\'s reply; after it, no more', async () => {
  h.msgs.push(m(1110, 'не чіпай, вже полагодили'));
  const waiting: string[][] = [];
  await run(async ms => { if (ms === 20_000) waiting.push(await held()); });
  expect([waiting, await held()]).toEqual([[['не чіпай, вже полагодили']], []]);
});
test('Soroka restarted while the command waits: what was written meanwhile is told, and stops the reply too', async () => {
  const soon = Date.now() - 1000;
  let kept: string[] = [];
  expect(said(await run(async ms => {
    if (ms === 20_000) { kept = await held(); return; }
    if (h.msgs.length === 1) { await started(); h.msgs.push(m(soon, 'лише до третьої')); }
  }))).toEqual(['лише до третьої']);
  expect(kept).toEqual(['лише до третьої']);
});
test('two commands on one post, one left by a closed session: each tells the news', async () => {
  h.msgs.push(m(1110, 'полагодили'));
  let other = '';
  const mine = await run(async ms => { if (ms === 20_000 && !other) other = await run(); });
  expect([said(mine), said(other)]).toEqual([['полагодили'], ['полагодили']]);
});
test('a colleague\'s message through Soroka (🤖) is news as any other; the user\'s own agent\'s is not', async () => {
  h.msgs.push(m(1110, 'вже полагодили', { ai: true }), m(1120, 'перевірив', { ai: true, mine: true }), m(1130, 'дякую'));
  expect(said(await run())).toEqual(['вже полагодили', 'дякую']);
});
test('read_post: a reply still on its way to this computer comes with the next look, and stops the reply', async () => {
  h.msgs.push(m(1200, 'дивлюсь'));
  await news.readPost(KEY, 50);
  h.msgs.push(m(1210, 'написане без мережі'));
  expect(await held()).toEqual(['написане без мережі']);
  expect(said(await run())).toEqual(['написане без мережі']);
});
