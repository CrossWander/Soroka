// A reply into a channel post's thread (teamsSend.replyInThread) goes only into the thread's own reply box: one in sight, in the
// thread's view. Two would mean the channel's box too, where a reply goes out as a new post (2026-12-17: sending into channels
// turned on before a test there). Nothing is clicked or typed when it is not certain; the thread's view is closed after.
import { beforeEach, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ boxes: 1, view: true, did: [] as string[] }));
vi.mock('../src/teams', () => {
  const box = { getClientRects: () => [1] };
  (globalThis as any).document = {
    querySelector: (s: string) => (s.startsWith('[data-mid=') ? {} : s === '[data-tid="close-l2-view-button"]' ? (h.view ? { click: () => h.did.push('closed') } : null)
      : s === 'BOX' ? (h.boxes ? box : null) : null),
    querySelectorAll: (s: string) => (s === 'BOX' ? Array.from({ length: h.boxes }, () => box) : []),
  };
  const run = async (fn: (a: unknown) => unknown, arg: unknown) => fn(arg);
  return {
    BOX: 'BOX', run, waitFor: async (fn: (a: unknown) => unknown, arg: unknown) => !!(await run(fn, arg)), fail: (_c: number, m: string) => new Error(m),
    openPost: async () => true,
    click: async (s: string) => { h.did.push(`click ${s}`); }, press: async (k: string) => { h.did.push(`press ${k}`); }, cdp: async () => { h.did.push('cdp'); },
  };
});
const { replyInThread } = await import('../src/teamsSend');

beforeEach(() => { Object.assign(h, { boxes: 1, view: true, did: [] }); });
const p = { conv: '19:c@thread.tacv2', mid: '1766', title: 'POS 2.0 · General' };

test('two reply boxes in sight: nothing sent, nothing clicked, the view closed', async () => {
  h.boxes = 2;
  await expect(replyInThread(p, 'Так')).rejects.toThrow("the thread's reply box not certain (boxes 2, thread view true), not sent");
  expect(h.did).toEqual(['closed']);
});

test('no thread view (the post shown in the channel itself): nothing sent', async () => {
  h.view = false;
  await expect(replyInThread(p, 'Так')).rejects.toThrow("the thread's reply box not certain (boxes 1, thread view false), not sent");
  expect(h.did).toEqual([]);
});
