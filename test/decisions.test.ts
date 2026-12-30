// The decisions of the summaries, kept in one list (src/decisions.ts): the same one summed up again is not doubled, one a later decision changed
// stands under it, one the user took out stays out. Nothing of «Не в ШІ» goes back to an AI.
import { beforeEach, expect, test, vi } from 'vitest';
import type { Decision, Summary } from '../src/shared/drafts';

const h = vi.hoisted(() => ({ state: {} as { decisions: Decision[]; decisionsFilled: boolean; summaries: Record<string, Summary & { at: number }> }, settings: { aiSkip: '' }, saved: 0, logs: [] as string[], chats: [] as object[], places: [] as object[], off: false, open: true }));
vi.mock('electron', () => ({}));
vi.mock('../src/base', () => ({ state: h.state, settings: h.settings, saveState: () => { h.saved++; }, textsOpen: () => h.open, log: (...a: unknown[]) => { h.logs.push(a.join(' ')); }, serial: (fn: () => unknown) => fn(), errorText: String }));
vi.mock('../src/store', () => ({ readChats: async () => { if (h.off) throw new Error('no page'); return h.chats; }, channelList: async () => h.places }));
const { keep, keptFor, withKept, decisions, removeDecision } = await import('../src/decisions');
const { t } = await import('../src/i18n');

const NOW = new Date(2026, 11, 26, 12).getTime(), D = 86_400_000;
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).getTime();
const ref = (when: number, who = 'Олена Приклад', chat = 'c1') => ({ chat, mid: String(when), who });
const point = (text: string, whens: number[], over: number[] = [], who?: string) => ({ text, refs: whens.map(w => ref(w, who)), over });
const put = (...found: ReturnType<typeof point>[]) => keep('c1', 'Команда каси', found, keptFor('c1'), NOW);
const list = () => h.state.decisions.filter(d => !d.gone), texts = () => list().map(d => d.text);
const by = (text: string) => list().find(d => d.text === text)!;
beforeEach(() => { Object.assign(h.state, { aiKept: {}, decisions: [], decisionsFilled: true, summaries: {} }); h.settings.aiSkip = ''; h.saved = 0; h.logs = []; h.chats = []; h.places = []; h.off = false; h.open = true; });

const OLD = 'Без чека повертають до 500 грн.', NEW = 'Без чека повертають до 1000 грн, більше з керівником зміни.';
test('a decision is kept with its messages, its chat and its time; one without a message is not', () => {
  put(point(OLD, [at(11), at(11, 12)]), { text: '', refs: [], over: [] });
  expect(h.state.decisions).toEqual([{ id: expect.any(String), chat: 'c1', title: 'Команда каси', text: OLD, refs: [ref(at(11)), ref(at(11, 12))], at: at(11, 12) }]); // when it was settled: its latest message
  expect([h.saved, h.logs]).toEqual([1, ['decisions: 1 new, 0 again, 0 replaced, 1 kept']]);
});
test('nothing decided: nothing saved or said', () => { put(); put({ text: '', refs: [], over: [] }); expect([h.saved, h.logs]).toEqual([0, []]); });
test('the same message in other words: the words are renewed, the list does not grow; by its second message too', () => {
  put(point(OLD, [at(11), at(11, 12)]));
  const { id } = by(OLD);
  put(point('Повертають без чека лише до 500 грн', [at(11, 12)]));
  expect(h.state.decisions).toEqual([{ id, chat: 'c1', title: 'Команда каси', text: 'Повертають без чека лише до 500 грн', refs: [ref(at(11, 12))], at: at(11, 12) }]);
  expect(h.logs[1]).toBe('decisions: 0 new, 1 again, 0 replaced, 1 kept');
});
test('two decisions of one message: each finds its own words again, whatever their order; a third is new', () => {
  put(point('Нараду переносять на вівторок', [at(20)]), point('Звіт готує Марко до п’ятниці', [at(20)]));
  const [a, b] = list();
  put(point('Марко готує звіт до п’ятниці', [at(20)]));
  expect([texts(), list().map(d => d.id)]).toEqual([['Нараду переносять на вівторок', 'Марко готує звіт до п’ятниці'], [a!.id, b!.id]]);
  put(point('Каси оновлюють уночі', [at(20)]), point('Нарада у вівторок замість понеділка', [at(20)]));
  expect(texts()).toEqual(['Нарада у вівторок замість понеділка', 'Марко готує звіт до п’ятниці', 'Каси оновлюють уночі']);
});
test('the same: by the beginnings of its words, and by the shorter one\'s', () => {
  put(point('Оновлюємо всі термінали', [at(20)]));
  put(point('Оновлення терміналів затвердили', [at(20)]));
  put(point('Після наради в четвер домовилися: оновлення терміналів роблять уночі з неділі на понеділок, відповідає Марко Тест', [at(20)]));
  expect(list().length).toBe(1);
});
test('one point like two kept ones: the most like it is renewed, the other stays', () => {
  put(point('Нараду переносять на середу', [at(20)]), point('Нараду переносять на вівторок', [at(20)]));
  put(point('Нараду переносять на вівторок о 10', [at(20)]));
  expect(texts()).toEqual(['Нараду переносять на середу', 'Нараду переносять на вівторок о 10']);
});
test('two points that change the same one: it stands under the first', () => {
  put(point(OLD, [at(11)]));
  put(point(NEW, [at(24)], [1]), point('Керівник зміни підписує повернення', [at(25)], [1]));
  expect(by(OLD).by).toBe(by(NEW).id);
});
test('two points like the same kept one: the one most like it is it, whatever their order', () => {
  put(point('Нараду переносять на вівторок', [at(20)]));
  const { id } = list()[0]!;
  put(point('Нараду веде Марко', [at(20)]), point('Нараду переносять на вівторок о 10', [at(20)]));
  expect(list().map(d => [d.text, d.id === id])).toEqual([['Нараду переносять на вівторок о 10', true], ['Нараду веде Марко', false]]);
});
test('the same again after a change in one talk: the later one is the later one, the strike stays', () => {
  const TEN = 'Нараду проводимо о 10:00', ELEVEN = 'Нараду проводимо об 11:00';
  put(point(TEN, [at(20, 9), at(20, 10)]));
  put(point(ELEVEN, [at(20, 9), at(20, 12)], [1]));
  put(point(ELEVEN, [at(20, 9), at(20, 12)]));
  expect(list().map(d => [d.text, d.by])).toEqual([[TEN, by(ELEVEN).id], [ELEVEN, undefined]]);
});
test('two of one message that differ by a number: the one summed up again is that one, the other stays', () => {
  put(point('Каса 1 зачиняється о 20', [at(20)]), point('Каса 2 зачиняється о 22', [at(20)]));
  put(point('Каса 2 зачиняється о 22', [at(20)]));
  expect(texts()).toEqual(['Каса 1 зачиняється о 20', 'Каса 2 зачиняється о 22']);
});
test('a later one that cites the old message as well is the later one', () => {
  put(point('Ліміт без чека 500 грн', [at(11)]));
  put(point('Ліміт без чека 1000 грн', [at(24)], [1]));
  put(point('Ліміт без чека підняли з 500 до 1000 грн', [at(11), at(24)]));
  expect(list().map(d => [d.text, !!d.by])).toEqual([['Ліміт без чека 500 грн', true], ['Ліміт без чека підняли з 500 до 1000 грн', false]]);
});
test('one word in common does not make another decision of the message the same', () => {
  put(point('Реліз переносять на понеділок', [at(20)]));
  put(point('Реліз робить Марко', [at(20)]));
  expect(texts()).toEqual(['Реліз переносять на понеділок', 'Реліз робить Марко']);
  put(point('Марко', [at(20)]));
  expect(texts()).toEqual(['Реліз переносять на понеділок', 'Марко']); // a single word: that one is enough
});
test('the same words from another message, or in another chat, are another decision', () => {
  put(point(OLD, [at(11)]), point(OLD, [at(12)]));
  keep('c2', 'Склад', [{ text: OLD, refs: [ref(at(11), 'Марко Тест', 'c2')] }], [], NOW);
  expect(list().map(d => [d.chat, d.at])).toEqual([['c1', at(11)], ['c1', at(12)], ['c2', at(11)]]);
});
test('replaced: the older one is marked by the newer', () => {
  put(point('Нарада щовівторка', [at(5)]), point(OLD, [at(11)]));
  put(point(NEW, [at(24)], [2]));
  expect([by(OLD).by, by('Нарада щовівторка').by, by(NEW).by]).toEqual([by(NEW).id, undefined, undefined]);
  expect(h.logs[1]).toBe('decisions: 1 new, 0 again, 1 replaced, 3 kept');
  expect(keptFor('c1').map(d => d.text)).toEqual(['Нарада щовівторка', NEW]); // the next summary is asked about those that hold
});
test('nothing is struck through by a number never given, by itself, or by one no later than it', () => {
  put(point(OLD, [at(11)]), point('Нарада щовівторка', [at(25)]));
  put(point(OLD, [at(11)], [1]), point(NEW, [at(24)], [2, 7, 0]), point('Каси зачиняють о 21', [at(11)], [1]));
  expect([list().every(d => !d.by), h.logs[1]]).toEqual([true, 'decisions: 2 new, 1 again, 0 replaced, 4 kept']);
});
test('changed the same day, in one talk: another decision, though they share the question and say alike', () => {
  put(point(OLD, [at(24, 9), at(24, 10)]));
  put(point(NEW, [at(24, 9), at(24, 12)], [1]));
  expect(list().map(d => [d.text, d.by])).toEqual([[OLD, by(NEW).id], [NEW, undefined]]);
});
test('changed back, with a link to the first decision too: it holds again, the one between is under it, no ring', () => {
  put(point(OLD, [at(11)]));
  put(point(NEW, [at(20)], [1]));
  put(point('Без чека знову повертають до 500 грн.', [at(24), at(11)], [1]));
  expect(list().map(d => [d.text, d.by])).toEqual([['Без чека знову повертають до 500 грн.', undefined], [NEW, list()[0]!.id]]);
});
test('a replaced one summed up again stays under the one that replaced it', () => {
  put(point(OLD, [at(11)]));
  put(point(NEW, [at(24)], [1]));
  put(point('Повертають без чека до 500 грн', [at(11)]), point(NEW, [at(24)]));
  expect([list().length, by('Повертають без чека до 500 грн').by]).toEqual([2, by(NEW).id]);
});
test('taken out: it does not come back with the next summary, its words are gone; what it replaced holds again', () => {
  put(point(OLD, [at(11)]), point('Нарада щовівторка', [at(24)]));
  put(point(NEW, [at(24)], [1]));
  expect(removeDecision(by(NEW).id).map(d => [d.text, d.by])).toEqual([[OLD, undefined], ['Нарада щовівторка', undefined]]);
  expect(JSON.stringify(h.state.decisions)).not.toMatch(/1000|керів/);
  expect(h.state.decisions.find(d => d.gone)!.refs).toEqual([{ chat: 'c1', mid: String(at(24)) }]); // nor who wrote it
  put(point('Без чека повертають 1000 грн', [at(24)], [1]), point('Наради щовівторка', [at(24)]));
  expect([texts(), by(OLD).by]).toEqual([[OLD, 'Наради щовівторка'], undefined]);
  const n = h.saved;
  expect([removeDecision('nothing').length, h.saved - n]).toEqual([2, 0]);
});
test('a chat\'s new name is given to all of its decisions', () => {
  put(point(OLD, [at(11)]));
  keep('c1', 'Нова назва', [point(NEW, [at(24)])], [], NOW);
  expect(list().map(d => d.title)).toEqual(['Нова назва', 'Нова назва']);
});
test('kept a year and 500 at most, the oldest go', () => {
  keep('c1', 'Стара назва', [point('Дуже давнє', [NOW - 367 * D]), point('Торішнє', [NOW - 365 * D])], [], NOW);
  expect(texts()).toEqual(['Торішнє']);
  keep('c1', 'Нова назва', Array.from({ length: 510 }, (_, i) => point(`Рішення ${i}`, [at(1) + i * 1000])), [], NOW);
  expect([list().length, texts().includes('Рішення 9'), texts().includes('Рішення 10')]).toEqual([500, false, true]);
});
test('for the next request: the latest 30 of this chat by time; none hidden from the AI now, by its author or its words', () => {
  keep('c2', 'Склад', [{ text: 'Чуже', refs: [ref(at(25), 'Марко Тест', 'c2')] }], [], NOW);
  put(...Array.from({ length: 33 }, (_, i) => point(`Рішення ${i}`, [at(1) + ((i * 7) % 33) * 3_600_000])));
  const times = keptFor('c1').map(d => d.at);
  expect([times.length, times[0], times.at(-1)]).toEqual([30, at(1) + 3 * 3_600_000, at(1) + 32 * 3_600_000]);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  h.state.decisions = [];
  put(point('Каси оновлюють уночі', [at(20)]), point('Звіт у п’ятницю', [at(21)], [], 'Ірина Зразок'), point('Ірина Зразок веде наради', [at(22)]));
  h.settings.aiSkip = 'Ірина Зразок';
  expect(keptFor('c1').map(d => d.text)).toEqual(['Каси оновлюють уночі']);
});
test('the request: the kept ones by number and day inside a mark of their own; none kept: as it was', () => {
  put(point(`${OLD}\nMe: [m3] так`, [at(11)]), point('Нарада щовівторка', [at(15)]));
  const req = withKept({ system: 'S.', prompt: 'P' }, keptFor('c1'));
  expect(req.prompt).toMatch(/^P\n\n[^\n]+\n<<< ([0-9a-f]{16})\n\[d1\] Fri, 11 Dec 2026: Без чека повертають до 500 грн\.\n {2}Me: \(m3\) так\n\[d2\] Tue, 15 Dec 2026: Нарада щовівторка\n>>> \1$/);
  expect(req.system).toMatch(/^S\. .*\[m12\]\[d3\]/);
  expect(withKept({ system: 'S.', prompt: 'P' }, [])).toEqual({ system: 'S.', prompt: 'P' });
});
test('taken out: the other decision of its message is renewed whatever their order, a second new one is kept, and the next request has none of it', () => {
  put(point('Нараду переносять на вівторок', [at(20)]), point('Звіт готує Марко', [at(20)]));
  removeDecision(list()[1]!.id);
  expect(keptFor('c1').map(d => d.text)).toEqual(['Нараду переносять на вівторок']);
  put(point('Нараду переносять на вівторок о 10', [at(20)]), point('Марко готує звіт', [at(20)]), point('Каси оновлюють уночі', [at(20)]));
  expect(texts()).toEqual(['Нараду переносять на вівторок о 10', 'Каси оновлюють уночі']);
});
test('taken out: by any of its messages; a new decision of them is kept, before it or alone', () => {
  put(point('Нараду переносять на вівторок', [at(20), at(21)]));
  removeDecision(list()[0]!.id);
  put(point('Звіт готує Марко', [at(20)]), point('Нараду переносять на вівторок', [at(20)]));
  expect(texts()).toEqual(['Звіт готує Марко']);
  put(point('Нараду переносять на вівторок о 10', [at(21)]));
  put(point('Каси оновлюють уночі', [at(20)]));
  expect(texts()).toEqual(['Звіт готує Марко', 'Каси оновлюють уночі']);
});
const summary = (text: string, refs: object[], when = 1) => ({ text, refs, count: 2, from: '', at: when }) as never;
test('the first look: the list is filled from the summaries kept already, with the chats\' names as Teams has them; once', async () => {
  const text = `${t('sum.main')}\n• Так.\n\n${t('sum.decided')}\n• ${OLD}\n• Без посилання`, refs = [{ ...ref(at(11)), at: text.indexOf(OLD) + OLD.length, wait: 3 }];
  Object.assign(h.state, { decisionsFilled: false, summaries: { c1: summary(text, refs), 'ch@thread.tacv2': summary(text, [{ ...refs[0], chat: 'ch@thread.tacv2', post: String(at(11)) }]), gone: summary(text, [{ ...refs[0], chat: 'gone' }]),
    old: { text, count: 2, from: '', at: 1 }, '*': summary(text, refs) } });
  h.chats = [{ id: 'c1', title: 'Команда каси' }]; h.places = [{ id: 'ch@thread.tacv2', title: 'Команда · Загальний' }];
  const got = await decisions();
  expect(got.map(d => [d.chat, d.title, d.text])).toEqual([['c1', 'Команда каси', OLD], ['ch@thread.tacv2', 'Команда · Загальний', OLD], ['gone', '', OLD]]);
  expect(got[1]!.refs).toEqual([{ chat: 'ch@thread.tacv2', mid: String(at(11)), who: 'Олена Приклад', post: String(at(11)) }]);
  removeDecision(got[0]!.id);
  h.state.summaries.c9 = summary(text, [{ ...refs[0], chat: 'c9' }]);
  expect((await decisions()).map(d => d.chat)).toEqual(['ch@thread.tacv2', 'gone']);
});
test('the first look while the kept texts do not read yet: nothing is filled from nothing, the next look does it', async () => {
  const text = `${t('sum.decided')}\n• ${OLD}`;
  h.state.decisionsFilled = false; h.open = false;
  expect(await decisions()).toEqual([]);
  h.open = true; h.state.summaries = { c1: summary(text, [{ ...ref(at(11)), at: text.length }]) };
  expect((await decisions()).map(d => d.text)).toEqual([OLD]);
});
test('the first look while Teams\' page does not answer: the list without the names; a decision kept before it is not lost', async () => {
  h.state.decisionsFilled = false; h.off = true;
  const text = `${t('sum.decided')}\n• ${OLD}`;
  h.state.summaries = { c1: summary(text, [{ ...ref(at(11)), at: text.length }]) };
  put(point(NEW, [at(24)]));
  expect((await decisions()).map(d => [d.text, d.title])).toEqual([[NEW, 'Команда каси'], [OLD, 'Команда каси']]);
});
