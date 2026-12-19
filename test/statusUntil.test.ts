// A status until a time through Teams' own Duration panel (src/statusPage.ts, teams.ts setStatusUntil), on a stand-in of
// Teams' page: its avatar menu, the panel's two lists, the time slots and «Done». Review minors of 2026-12-04: a «Done» that
// left the panel open was logged as set and never tried again; the keyboard stayed on the avatar after the menus closed;
// a call taking the page mid-run sent the menus' Escape to the new page, which left them open over the call.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { attach, setStatusUntil } from '../src/teams';
import { statusPage } from '../src/statusPage';

const END = Date.UTC(2026, 11, 19, 15, 0);
type Node = { name: string; isConnected: boolean; attrs: Record<string, string>; getAttribute(k: string): string | null; setAttribute(k: string, v: string): void;
  removeAttribute(k: string): void; focus(): void; click(): void; querySelectorAll?: () => Node[]; querySelector?: () => Node };
let s: { open: boolean; focus: string; doneCloses: boolean; menu: boolean; nodes: Record<string, Node>; lists: Record<string, unknown> };
const node = (name: string, onClick?: (e: Node) => void, attrs: Record<string, string> = {}): Node => {
  const e: Node = { name, isConnected: true, attrs: { ...attrs }, getAttribute: k => e.attrs[k] ?? null, setAttribute: (k, v) => { e.attrs[k] = v; },
    removeAttribute: k => { delete e.attrs[k]; }, focus: () => { s.focus = name; }, click: () => onClick?.(e) };
  return e;
};
// a Fluent combobox: opened by a click, its options listed under the id it names, closed by a pick
const combo = (id: string) => {
  const box = node(id, b => { b.attrs['aria-expanded'] = 'true'; }, { 'aria-controls': id });
  const option = () => node('option', () => { box.attrs['aria-expanded'] = 'false'; });
  const options = [0, 1, 2, 3, 4, 5].map(option), custom = option();
  s.lists[id] = { querySelectorAll: () => options, querySelector: () => custom };
  return box;
};
function teams() {
  s = { open: false, focus: 'compose', doneCloses: true, menu: true, nodes: {}, lists: {} };
  const done = node('done', d => { if (s.doneCloses) { d.isConnected = false; s.open = false; } });
  s.nodes = {
    compose: node('compose'),
    avatar: node('avatar', () => { s.open = true; s.focus = 'avatar'; }),
    '[data-tid="set-presence-status-menu-item"]': node('menu'),
    '[data-tid="set-availability-duration"]': node('duration'),
    '#set-availability-choose-availability-dropdown': combo('statuses'),
    '#set-availability-clear-availability-after-dropdown': combo('after'),
    '#me-control-set-availability-update-availability-button': done,
  };
}
const doc = {
  querySelector(sel: string) {
    if (sel === '#idna-me-control-avatar-trigger') return s.nodes.avatar;
    if (sel === '[data-tid="set-presence-status-menu-item"]') return s.menu ? s.nodes[sel] : null;
    if (sel.includes('me-control-menu-dialog')) return s.open ? {} : null; // teams.ts STATUS_UI: a menu or the panel still open
    if (sel === 'select[data-tid="custom-expiry-time-picker"]') return { options: [{ disabled: false, value: String(END) }], value: '', dispatchEvent() {} };
    if (sel === '[data-tb-focus]') return Object.values(s.nodes).find(n => n.attrs['data-tb-focus'] !== undefined) ?? null;
    return s.nodes[sel] ?? null;
  },
  getElementById: (id: string) => s.lists[id] ?? null,
  get activeElement() { return s.nodes[s.focus]; },
  get body() { return null; },
};
// a page: its scripts run on the stand-in; Escape through its debugger closes what is open, the focus back on the avatar
const page = (url: string, keys: string[]) => ({ getURL: () => url, executeJavaScript: async (code: string) => (0, eval)(code),
  debugger: { isAttached: () => true, attach() {}, sendCommand: async (method: string, p: { type: string; key: string }) => {
    if (method !== 'Input.dispatchKeyEvent' || p.type === 'keyUp') return;
    keys.push(p.key);
    if (p.key === 'Escape') { s.open = false; s.focus = 'avatar'; }
  } } });
beforeEach(() => { vi.useFakeTimers(); teams(); Object.assign(globalThis, { document: doc }); });
afterEach(() => { vi.useRealTimers(); delete (globalThis as { document?: unknown }).document; });

test('a «Done» that leaves the panel open is not taken as set', async () => {
  s.doneCloses = false;
  const kept = statusPage({ index: 2, endMs: END });
  await vi.advanceTimersByTimeAsync(10_000);
  teams();
  const closed = statusPage({ index: 2, endMs: END });
  await vi.advanceTimersByTimeAsync(10_000);
  expect([await kept, await closed]).toEqual(['unconfirmed', 'set']);
});

test('an unconfirmed «Done» fails the try with no step: tried again, no card of a changed menu', async () => {
  s.doneCloses = false;
  attach(page('https://teams.cloud.microsoft/', []) as never);
  const r = setStatusUntil('DoNotDisturb', new Date(END)).then(() => 'set', (e: { step?: string }) => `failed, step ${e.step}`);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await r).toBe('failed, step undefined');
});

test('the keyboard goes back where it was once the menus close', async () => {
  attach(page('https://teams.cloud.microsoft/', []) as never);
  const r = setStatusUntil('DoNotDisturb', new Date(END));
  await vi.advanceTimersByTimeAsync(10_000);
  await r;
  expect([s.open, s.focus]).toEqual([false, 'compose']);
});

test('a call taking the page mid-run: the menus are closed in the page they were opened in', async () => {
  s.menu = false; // the status menu never comes: the run waits, then gives up
  const a: string[] = [], b: string[] = [];
  attach(page('https://teams.cloud.microsoft/', a) as never);
  const r = setStatusUntil('DoNotDisturb', new Date(END)).catch(() => {});
  await vi.advanceTimersByTimeAsync(500);
  attach(page('', b) as never); // the call's own page went to its window: a new one, not loaded yet
  await vi.advanceTimersByTimeAsync(10_000);
  await r;
  expect([a, b, s.open]).toEqual([['Escape'], [], false]);
});
