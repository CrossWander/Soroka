import { expect, test, vi } from 'vitest';
import { chatHeads, morningDue, morningAgain } from '../src/digest';
import { t } from '../src/i18n';

// The morning card (summary.ts): one line per unread chat of «What did I miss» without AI — its name and how many messages
// wait — cut for a card; the details are a click away, the plain summary's closing note is not news
test('the morning card: one line per chat — its name and count — the first five, each at most 90 characters; never the details or the closing note', () => {
  const long = `Дуже ${'довга '.repeat(20)}назва · 2 msgs`;
  const text = ['Олена Приклад · 2 msgs', '• Олена Приклад 05.12, 08:40: Глянеш?', '', long, '• a', '', 'C · 1 msgs', '', 'D · 1 msgs', '', 'E · 3 msgs',
    '• e', '', 'F · 1 msgs', '', t('dg.note')].join('\n');
  expect(chatHeads(text).split('\n')).toEqual(['Олена Приклад · 2 msgs', `${long.slice(0, 90).trim()}…`, 'C · 1 msgs', 'D · 1 msgs', 'E · 3 msgs']);
  expect(chatHeads(['A · 1 msgs', '• x', '', t('dg.note')].join('\n'))).toBe('A · 1 msgs');
});

const due = { at: '09:00', now: new Date(2026, 11, 7, 9, 1), done: '', retryAt: 0, storeOk: true, pageAge: 5 * 60_000, free: () => true };
test('morningDue: from the time set, once a day; not before it, not when off', () => {
  expect(morningDue(due)).toBe(true);
  expect(morningDue({ ...due, now: new Date(2026, 11, 7, 8, 59) })).toBe(false);
  expect(morningDue({ ...due, done: due.now.toDateString() })).toBe(false);
  expect(morningDue({ ...due, done: new Date(2026, 11, 6).toDateString() })).toBe(true);
  expect(morningDue({ ...due, at: '' })).toBe(false);
});
test('morningDue: Teams\' local data not known yet or off, or a Teams page under 3 minutes old: not due, so the day stays unmarked', () => {
  expect(morningDue({ ...due, storeOk: false })).toBe(false);
  expect(morningDue({ ...due, pageAge: 2 * 60_000 })).toBe(false);
  expect(morningDue({ ...due, pageAge: 0 })).toBe(false);
});
test('morningDue: not while the user is not free, nor before a retry\'s time; free asked last', () => {
  expect(morningDue({ ...due, free: () => false })).toBe(false);
  expect(morningDue({ ...due, retryAt: due.now.getTime() + 60_000 })).toBe(false);
  const free = vi.fn(() => true);
  morningDue({ ...due, at: '', free });
  expect(free).not.toHaveBeenCalled();
});
test('morningAgain: nothing missed on a page under 10 minutes old is tried again; on an older page, or with chats, the day is done', () => {
  expect([morningAgain(0, 4 * 60_000), morningAgain(0, 11 * 60_000), morningAgain(2, 4 * 60_000)]).toEqual([true, false, false]);
});
