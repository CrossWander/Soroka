// A channel post's pictures, read from Teams' local data: their address there (asm.skype.com) answers 401 without Teams'
// token; the page shows the same picture as a blob: copy whose data-orig-src names the same object (seen 2026-12-13).
import { expect, test } from 'vitest';
import { onScreen } from '../src/teams';

test("a picture's local-data address goes to the on-screen copy of the same object; none on screen: as it was", () => {
  const img = (src: string, orig: string | null) => ({ src, getAttribute: (n: string) => (n === 'data-orig-src' ? orig : null) });
  Object.assign(globalThis, { document: { querySelectorAll: () => [
    img('blob:https://teams.cloud.microsoft/aaa', 'https://eu-prod.asyncgw.teams.microsoft.com/v1/x/objects/0-weu-d16-111/views/imgo'),
    img('https://teams.cloud.microsoft/avatar.png', null)] } });
  expect(onScreen(['https://eu-api.asm.skype.com/v1/objects/0-weu-d16-111/views/imgo', 'https://eu-api.asm.skype.com/v1/objects/0-weu-d16-222/views/imgo']))
    .toEqual(['blob:https://teams.cloud.microsoft/aaa', 'https://eu-api.asm.skype.com/v1/objects/0-weu-d16-222/views/imgo']);
});
