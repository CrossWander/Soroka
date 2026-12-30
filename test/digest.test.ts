import { expect, test, vi } from 'vitest';
import { chatHeads, morningDue, morningAgain, nest, text } from '../src/digest';
import type { StoreMessage } from '../src/storePage';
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

// Several chats without AI: a message that waits for the user and has a date far into a long text was two lines, one cut
// at its start and one around the date (2026-12-16)
test('several chats without AI: a long message that waits for the user and names a date is told once', () => {
  const long = `Олено, глянь, будь ласка, ${'деталі звіту за місяць '.repeat(8)}і відправ до п'ятниці`;
  const p = { id: 'c', title: 'Іван Петренко', direct: true, msgs: [{ id: '1', author: 'Іван Петренко', mine: false, text: long }] };
  const lines = text([p], { me: 'Олена Приклад', when: () => '05.12, 10:00', several: true }).split('\n').filter(l => l.startsWith('• '));
  expect(lines).toHaveLength(1);
});

// The links go under the numbers' reading too (summary.ts cited): an address of a message that ends as our number stays whole
test('without AI: an address with [m1] in it gets no link to a message', () => {
  const p = { id: 'c', title: 'Іван Зразок', direct: true, msgs: [{ id: '1', author: 'Іван Зразок', mine: false, text: 'див. https://wiki.example.test/a[m1]' }] };
  expect(text([p], { me: 'Олена Приклад', when: () => '05.12, 10:00', several: false })).not.toContain('[m1]');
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

// The nest: issue keys, files and links of the last days, newest first; the same one in several messages is one item
const at = (d: number, h: number) => Date.UTC(2026, 11, d, h);
const msg = (when: number, o: Partial<StoreMessage> = {}): StoreMessage => ({ id: String(when), at: when, author: 'Олена Приклад', from: '8:orgid:a', mine: false,
  text: '', images: [], links: [], files: [], ...o });
const link = (url: string, text = url) => ({ url, text }), JIRA = 'https://jira.example.com/';

test('nest: a labelled link keeps its address; an issue link is a task, not a link; Teams\' own links are left out', () => {
  const items = nest([{ title: 'Олена Приклад', msgs: [
    msg(at(4, 9), { text: 'звіт тут', links: [link('https://example.com/report', 'тут')] }),
    msg(at(4, 10), { text: 'дивись https://jira.example.com/browse/DEMO-12', links: [link('https://jira.example.com/browse/DEMO-12')] }),
    msg(at(4, 11), { text: 'Приєднатися', links: [link('https://teams.microsoft.com/l/meetup-join/19%3ameeting', 'Приєднатися')] }),
  ] }], JIRA);
  expect(items.map(i => [i.kind, i.label, i.url])).toEqual([['task', 'DEMO-12', 'https://jira.example.com/browse/DEMO-12'], ['link', 'тут', 'https://example.com/report']]);
});
// The scan of 2026-12-30: any site's address became the one behind an issue's key
test('nest: a link with an issue\'s path is an issue in the user\'s Jira alone; another site\'s, or with no Jira set, is a link with its address in sight', () => {
  const evil = 'https://jira.example.com.evil.test/browse/DEMO-12', msgs = [msg(at(4, 9), { links: [link(evil, 'DEMO-12')] }), msg(at(4, 10), { text: 'DEMO-12 готово' })];
  expect(nest([{ title: 'T', msgs }], JIRA).map(i => [i.kind, i.label, i.url])).toEqual([['task', 'DEMO-12', ''], ['link', evil, evil]]);
  const own = 'https://jira.example.com/browse/DEMO-1';
  expect(nest([{ title: 'T', msgs: [msg(at(4, 9), { links: [link(own, 'задача')] })] }], '').map(i => [i.kind, i.label])).toEqual([['link', own]]);
});
test('nest: the same address in three messages of two chats is one item ×3, told by the newest', () => {
  const url = 'https://example.com/dash';
  const items = nest([
    { title: 'Команда', msgs: [msg(at(1, 9), { links: [link(url)] }), msg(at(3, 9), { links: [link(url)], author: 'Іван Петренко' })] },
    { title: 'Олена Приклад', msgs: [msg(at(2, 9), { text: `${url}.` })] }, // a bare address in the text: its full stop left out
  ], JIRA);
  expect(items).toEqual([{ kind: 'link', label: url, url, n: 3, chat: 'Команда', at: at(3, 9), author: 'Іван Петренко', mine: false }]);
});
test('nest: attachments, links named as files and addresses ending in a file are files, never by their host; the user\'s own marked; newest first', () => {
  const items = nest([{ title: 'Марко (вы)', msgs: [
    msg(at(4, 6), { links: [link('https://foo.log.example.com/x')] }),
    msg(at(4, 7), { links: [link('https://example.sharepoint.com/sites/demo/Shared%20Documents/Q4%20plan.xlsx?d=1')] }),
    msg(at(4, 8), { links: [link('https://example.sharepoint.com/:x:/r/Budget', 'Budget.xlsx')] }),
    msg(at(4, 9), { mine: true, author: 'Марко', files: [{ name: 'Plan.docx', url: 'https://example.sharepoint.com/Plan.docx' }] }),
  ] }], JIRA);
  expect(items.map(i => [i.kind, i.label, i.mine])).toEqual([['file', 'Plan.docx', true], ['file', 'Budget.xlsx', false], ['file', 'Q4 plan.xlsx', false],
    ['link', 'https://foo.log.example.com/x', false]]);
});
test('nest: issue keys in the text; at most 40 issues, the newest', () => {
  const many = nest([{ title: 'T', msgs: Array.from({ length: 45 }, (_, i) => msg(at(4, 9) + i, { text: `DEMO-${i + 1} готово` })) }], JIRA);
  expect(many).toHaveLength(40);
  expect(many[0]).toMatchObject({ kind: 'task', label: 'DEMO-45', url: '', n: 1 });
});

// A channel's threads are talks of their own (2026-12-26): what the user wrote in one is no answer in another
test('without AI, a channel: what waits for the user is looked for in every thread; a question others answered does not wait', () => {
  const m = (id: string, author: string, body: string) => ({ id, author, mine: !author, text: body }), I = 'Ірина Зразок', T = 'Марко Тест';
  const threads = [[m('1', I, 'Звіт готовий'), m('7', I, 'Олено, глянеш?')], [m('2', T, 'Хто на зміні?'), m('5', I, 'я')], [m('3', T, 'Де ключ?')], [m('4', T, 'Олено, все?'), m('6', '', 'ок')]];
  const part = { id: 'ch', title: 'Команда · Загальний', msgs: threads.flat().sort((a, b) => a.id.localeCompare(b.id)), threads };
  const lines = text([part], { me: 'Олена Приклад', when: id => id, several: false }).split('\n');
  expect(lines.slice(0, lines.indexOf(t('dg.who')))).toEqual([t('sum.onMe'), `• ${T} 3: Де ключ?`, `• ${I} 7: Олено, глянеш?`]);
  const chat = text([{ id: 'c', title: 'Команда', msgs: threads[1]! }], { me: 'Олена Приклад', when: id => id, several: false }).split('\n');
  expect(chat.slice(0, 2)).toEqual([t('sum.onMe'), `• ${T} 2: Хто на зміні?`]); // a group's chat as before
});
