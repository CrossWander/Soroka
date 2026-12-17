// A quick reaction from a card (teamsSend.react): the mouse rests on the message, Teams shows its hover bar, the reaction's
// button is pressed where it is and read back. 2026-12-17: a toast's 👍 went nowhere — the press centred the button first, which
// scrolled the message from under the mouse, the bar went, and nothing said the reaction was not there.
import { beforeEach, expect, test, vi } from 'vitest';

const SEL = '[data-tid="message-actions-like"]';
const h = vi.hoisted(() => ({ bar: false, on: false, takes: true, clicks: [] as unknown[][] }));
vi.mock('../src/teams', () => {
  const button = () => ({ getAttribute: (a: string) => (a === 'aria-pressed' ? String(h.on) : null) });
  (globalThis as any).document = {
    getElementById: (id: string) => (id === 'message-body-m1' ? { scrollIntoView() {}, getBoundingClientRect: () => ({ x: 0, y: 0, width: 100, height: 40 }) } : null),
    querySelector: (s: string) => (s === SEL && h.bar ? button() : null),
  };
  const run = async (fn: (a: unknown) => unknown, arg: unknown) => fn(arg);
  const waitFor = async (fn: (a: unknown) => unknown, arg: unknown) => !!(await run(fn, arg));
  return {
    run, waitFor, exists: (s: string) => waitFor(x => !!(globalThis as any).document.querySelector(x), s), fail: (_c: number, m: string) => new Error(m),
    isOpen: async () => true, lastMessages: async () => [{ id: 'm1', mine: false }],
    cdp: async (_m: string, p: { type: string; x: number }) => { if (p.type === 'mouseMoved') h.bar = p.x > 1; }, // on the message: the bar
    click: async (...a: unknown[]) => { h.clicks.push(a); if (h.takes) h.on = !h.on; h.bar = false; }, // Teams hides the bar after a pick
  };
});
const { react } = await import('../src/teamsSend');

beforeEach(() => { Object.assign(h, { bar: false, on: false, takes: true, clicks: [] }); });

test('a quick reaction: its button pressed where it is, nothing scrolled, then read back on', async () => {
  expect(await react({ id: 'c1', title: 'Олена' }, 'yes', 0)).toEqual({ chat: 'Олена', reaction: 'yes', how: 'taken' });
  expect(h.clicks).toEqual([[SEL, 0, undefined, undefined, false]]);
});

test('a reaction Teams did not take: pressed once more, then the card says so', async () => {
  h.takes = false;
  await expect(react({ id: 'c1', title: 'Олена' }, 'yes', 0)).rejects.toThrow('Teams did not take the reaction');
  expect(h.clicks.length).toBe(2);
});

test('a reaction on already is left alone: a press would take it off', async () => {
  h.on = true;
  expect(await react({ id: 'c1', title: 'Олена' }, 'yes', 0)).toEqual({ chat: 'Олена', reaction: 'yes', how: 'on already' });
  expect(h.clicks).toEqual([]);
});
