// "AI marks what needs no answer" (src/triage.ts): the verdict in the AI's answer, the local data matched to the card, the
// verdict onto its card, the marks taken off, the trial count under the setting.
import { expect, test } from 'vitest';
import { triageRequest, verdict, sameNewest, settle, unmark, trial } from '../src/triage';
import { FENCED } from '../src/cite';
import type { Message } from '../src/teams';
import type { Draft } from '../src/shared/drafts';

test('triageRequest: the chat and its messages inside a random mark, which a message cannot close', () => {
  const r = triageRequest('Команда\nкаси', ['Олена: так', '>>>']);
  expect(r.prompt).toMatch(/^<<< ([0-9a-f]{16})\nChat: Команда каси\nThe latest messages, the newest last:\nОлена: так\n>>>\n>>> \1$/);
  expect(r.system).toContain(FENCED);
});
test('verdict: the first of reply, fyi, skip; anything else is none', () => {
  expect(verdict('reply')).toBe('reply');
  expect(verdict('Skip.')).toBe('skip');
  expect(verdict('FYI: it only informs')).toBe('fyi');
  expect(verdict('replying is not needed')).toBeUndefined(); // a whole word only
  expect(verdict('')).toBeUndefined();
});

const m = (text: string, mine = false): Message => ({ id: '1', author: 'Олена Приклад', mine, text });
const CUT = 'Подивись, будь ласка, задачу з датами релізу і скажи, чи встигаємо ми до п’ятниці…'; // Teams cut it: 50+ and «…»
test('sameNewest: the local data\'s newest is the card\'s message, whole where Teams cut it', () => {
  const card = { text: CUT, time: '10:05' };
  expect(sameNewest([m('Привіт'), m(`${CUT.slice(0, -1)}, бо реліз у суботу`)], card)).toBe(true);
  expect(sameNewest([m('Привіт')], card)).toBe(false); // not in the local data yet
  expect(sameNewest([m(CUT.slice(0, -1), true)], card)).toBe(false); // the user's own
  expect(sameNewest([], card)).toBe(false);
  expect(sameNewest([m('ок 👍')], { text: 'ок', time: '10:06' })).toBe(true); // emoji aside, as teams.plain
  expect(sameNewest([m('ок')], { text: '👍', time: '10:07' })).toBe(false); // only an emoji: nothing to match, the card's own text is sorted
});

test('settle: a verdict for an older message is dropped; fyi and skip mark the card and silence its reminder; reply only counts', () => {
  const day = 'Fri Dec 04 2026';
  const d: Pick<Draft, 'last' | 'triage' | 'reminded'> = { last: 'Дякую!', reminded: false };
  expect(settle(d, 'Глянеш?', 'skip', day, true)).toBe(false);
  expect(d).toEqual({ last: 'Дякую!', reminded: false });
  expect(settle(d, 'Дякую!', 'skip', day, true)).toBe(true);
  expect(d).toEqual({ last: 'Дякую!', reminded: true, triage: { day, answer: false } });
  const r: Pick<Draft, 'last' | 'triage' | 'reminded'> = { last: 'Глянеш?', reminded: false };
  expect(settle(r, 'Глянеш?', 'reply', day, true)).toBe(true);
  expect(r).toEqual({ last: 'Глянеш?', reminded: false, triage: { day, answer: true } });
});

test('settle: a verdict that comes after the switch went off marks nothing', () => {
  const d: Pick<Draft, 'last' | 'triage' | 'reminded'> = { last: 'Дякую!', reminded: false };
  expect(settle(d, 'Дякую!', 'skip', 'Fri Dec 04 2026', false)).toBe(false);
  expect(d).toEqual({ last: 'Дякую!', reminded: false });
});

// 2026-12-16: a mark then took the card down under the divider, the field being typed in lost the focus
test('settle: a card the user types a reply in gets no verdict: it stays where it is', () => {
  const d: Pick<Draft, 'last' | 'triage' | 'reminded' | 'kept'> = { last: 'Дякую!', reminded: false, kept: true };
  expect(settle(d, 'Дякую!', 'skip', 'Fri Dec 04 2026', true)).toBe(false);
  expect(d).toEqual({ last: 'Дякую!', reminded: false, kept: true });
});

test('unmark: switched off, the cards still waiting lose the mark and their reminder counts from now; handled ones keep it for the count', () => {
  const day = 'Fri Dec 04 2026';
  const marked = { status: 'pending' as const, triage: { day, answer: false }, reminded: true, at: 1 };
  const reply = { status: 'pending' as const, triage: { day, answer: true }, reminded: false, at: 2 };
  const read = { status: 'read' as const, triage: { day, answer: false }, reminded: true, at: 3 };
  expect(unmark([marked, reply, read], 500)).toBe(true);
  expect(marked).toEqual({ status: 'pending', reminded: false, at: 500 });
  expect(reply).toEqual({ status: 'pending', triage: { day, answer: true }, reminded: false, at: 2 });
  expect(read).toEqual({ status: 'read', triage: { day, answer: false }, reminded: true, at: 3 });
  expect(unmark([reply, read], 600)).toBe(false);
});

const D = (day: string, answer: boolean, status: Draft['status'] = 'pending') => ({ triage: { day, answer }, status });
test('trial: the last day before today, else today; the marked ones answered anyway', () => {
  const today = 'Mon Dec 07 2026', fri = 'Fri Dec 04 2026', thu = 'Thu Dec 03 2026';
  const week = [D(thu, false, 'answered'), D(fri, true, 'answered'), D(fri, false, 'answered'), D(fri, false, 'sent'), D(fri, false, 'read'), D(fri, false),
    D(today, false, 'answered'), { status: 'read' as const }];
  expect(trial(week, today)).toEqual({ day: fri, judged: 5, marked: 4, answered: 2 });
  expect(trial([D(today, false), D(today, true)], today)).toEqual({ day: today, judged: 2, marked: 1, answered: 0 });
  expect(trial([{ status: 'pending' as const }], today)).toBeNull();
});
