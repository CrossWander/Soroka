import { expect, test } from 'vitest';
import { messageFrom } from '../src/storeMap';

// drafts mode: where a card reads its message (watcher.ts scan); in a call nothing opens on screen, it waits for the next look
test('a drafts card reads its message from the data, waits, or opens the chat on screen', () => {
  expect(messageFrom(true, false, false)).toBe('data');
  expect(messageFrom(true, true, true)).toBe('data');
  expect(messageFrom(false, true, false)).toBe('wait'); // not under the user's hands
  expect(messageFrom(false, false, true)).toBe('wait'); // in a call: the next look, 10 s on
  expect(messageFrom(false, false, false)).toBe('screen');
});
