// A channel post's pictures, read from Teams' local data: their address there (asm.skype.com) answers 401 without Teams'
// token; the page shows the same picture as a blob: copy whose data-orig-src names the same object (seen 2026-12-13).
import { expect, test } from 'vitest';
import { onScreen, postPictures } from '../src/teams';

test("a picture's local-data address goes to the on-screen copy of the same object; none on screen: as it was", () => {
  const img = (src: string, orig: string | null) => ({ src, getAttribute: (n: string) => (n === 'data-orig-src' ? orig : null) });
  Object.assign(globalThis, { document: { querySelectorAll: () => [
    img('blob:https://teams.cloud.microsoft/aaa', 'https://eu-prod.asyncgw.teams.microsoft.com/v1/x/objects/0-weu-d16-111/views/imgo'),
    img('https://teams.cloud.microsoft/avatar.png', null)] } });
  expect(onScreen(['https://eu-api.asm.skype.com/v1/objects/0-weu-d16-111/views/imgo', 'https://eu-api.asm.skype.com/v1/objects/0-weu-d16-222/views/imgo']))
    .toEqual(['blob:https://teams.cloud.microsoft/aaa', 'https://eu-api.asm.skype.com/v1/objects/0-weu-d16-222/views/imgo']);
});

// A reply behind «N replies» is not drawn in the channel: its picture is looked for in the thread, opened for it and read
// while open (Teams may drop its blob: copies once the view is gone), then closed
const ams = (n: number) => `https://eu-api.asm.skype.com/v1/objects/0-weu-d16-${n}/views/imgo`;
const fakes = (screens: string[][]) => {
  const log: string[] = [];
  return { log, screen: async () => { log.push('screen'); return screens.length > 1 ? screens.shift()! : screens[0]; },
    data: async (srcs: string[]) => { log.push(`data ${srcs.join(',')}`); return srcs.map(s => `d:${s}`); },
    wait: async () => {}, open: async () => { log.push('open'); return async () => { log.push('close'); }; } };
};
test('every picture on screen: no thread opened', async () => {
  const f = fakes([['blob:a', 'blob:b']]);
  expect(await postPictures([ams(1), ams(2)], f.open, f)).toEqual(['d:blob:a', 'd:blob:b']);
  expect(f.log).toEqual(['screen', 'data blob:a,blob:b']);
});
test("a reply's picture not on screen: the thread opens, the picture is read there, then it closes", async () => {
  const f = fakes([['blob:a', ams(2)], ['blob:a', 'blob:b']]);
  expect(await postPictures([ams(1), ams(2)], f.open, f)).toEqual(['d:blob:a', 'd:blob:b']);
  expect(f.log).toEqual(['screen', 'open', 'screen', 'data blob:a,blob:b', 'close']);
});
test("no thread to open, or another site's picture: what there is, as it is", async () => {
  const none = fakes([['blob:a', ams(2)]]);
  expect(await postPictures([ams(1), ams(2)], async () => null, none)).toEqual(['d:blob:a', `d:${ams(2)}`]);
  const web = fakes([['blob:a', 'https://example.com/p.png']]);
  await postPictures([ams(1), 'https://example.com/p.png'], web.open, web);
  expect(web.log).not.toContain('open');
});
