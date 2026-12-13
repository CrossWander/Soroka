// UI_CSS: Teams' own toasts stay out of sight under Soroka's cards — the toast and its backplate, which draws a call's
// caller photo as its background (2026-12-11) — except for the moment Soroka presses a call's button in one (data-tb-press).
import { expect, test } from 'vitest';
import { UI_CSS, postRef } from '../src/teamsUi';

test("Teams' toasts and their backplate (a call's caller photo) are hidden, but while Soroka presses a button in one", () => {
  const rule = UI_CSS.split('}').find(r => r.includes('"notification-wrapper"'))!;
  for (const id of ['notification-wrapper', 'notification-wrapper-backplate'])
    expect(rule, id).toContain(`html:not([data-tb-press]) [data-testid="${id}"]`);
  expect(rule).toContain('visibility: hidden !important; opacity: 0 !important; pointer-events: none !important;');
});

// A channel post's «↗ Агент» (2026-12-13): any script of the page can call the binding, so only these exact shapes go on
test("postRef: a channel and a post id with the replies' count; anything else is dropped", () => {
  const ref = { conv: '19:1k6eGk78F6qEjXguncL-HK0oM9p4mUwwWKYQZPHKyyk1@thread.tacv2', mid: '1796636714287', total: 8 };
  expect(postRef(JSON.stringify(ref))).toEqual(ref);
  expect(postRef(JSON.stringify({ ...ref, extra: 'x' }))).toEqual(ref);
  for (const bad of [{ ...ref, conv: '19:abc@thread.v2' }, { ...ref, conv: '19:a b@thread.tacv2' }, { ...ref, mid: '12a' }, { ...ref, mid: 12 },
    { ...ref, total: -1 }, { ...ref, total: 1.5 }, { ...ref, total: '3' }, { ...ref, total: 10_001 }])
    expect(postRef(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull();
  expect(postRef('{')).toBeNull();
  expect(postRef('null')).toBeNull();
});
