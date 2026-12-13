// An agent's question to a colleague: the notes' hourly limit, the answers found in the chat, the question's state.
import { expect, test } from 'vitest';
import { answersIn, askToast, hideAnswers, mergeAnswers, noteAllowed, noteGate, questionView, readNow, replyCard } from '../src/askAnswers';
import { agentRefused } from '../src/agentAccess';
import type { Draft } from '../src/shared/drafts';

const HOUR = 3_600_000;

test('noteAllowed: 20 in a rolling hour; the oldest past the hour makes room', () => {
  const now = 10 * HOUR;
  const twenty = Array.from({ length: 20 }, (_, i) => now - 59 * 60_000 + i * 1000);
  expect(noteAllowed(twenty, now)).toBeNull();
  const older = [now - 61 * 60_000, ...twenty.slice(1)];
  expect(noteAllowed(older, now)).toEqual([...twenty.slice(1), now]);
  expect(noteAllowed([], now)).toEqual([now]);
});

const m = (id: number, author: string, text: string, mine = false) => ({ id: String(id), author, text, mine });

test('answersIn: the colleague\'s messages after the question, the user\'s own «дякую» after them no matter', () => {
  const sent = 1_000_000;
  const msgs = [m(sent - 60_000, 'Олена Приклад', 'старе'), m(sent + 50, 'Вы', 'Коли реліз?', true), m(sent + 9000, 'Олена Приклад', 'у четвер'), m(sent + 20_000, 'Вы', 'дякую', true)];
  expect(answersIn(msgs, sent, () => false)).toEqual([{ id: String(sent + 9000), who: 'Олена Приклад', text: 'у четвер' }]);
});

test('answersIn: 5 s of clock drift before the click count; a person on «Не в ШІ» comes without the text; the last 20', () => {
  const sent = 1_000_000;
  expect(answersIn([m(sent - 4000, 'Олена Приклад', 'вже')], sent, () => false)).toHaveLength(1);
  expect(answersIn([m(sent - 6000, 'Олена Приклад', 'раніше')], sent, () => false)).toHaveLength(0);
  expect(answersIn([m(sent + 1, 'Петро', 'секрет')], sent, who => who === 'Петро')).toEqual([{ id: String(sent + 1), who: 'Петро', text: '', hidden: true }]);
  const many = Array.from({ length: 25 }, (_, i) => m(sent + i + 1, 'Олена Приклад', `#${i}`));
  const last = answersIn(many, sent, () => false);
  expect(last).toHaveLength(20);
  expect(last[0].text).toBe('#5');
});

test('mergeAnswers: by id, the kept first; one scrolled out of the read stays', () => {
  const a = { id: '1', who: 'О', text: 'a' }, b = { id: '2', who: 'О', text: 'b' };
  expect(mergeAnswers([a], [a, b])).toEqual([a, b]);
  expect(mergeAnswers([a], [b])).toEqual([a, b]);
  expect(mergeAnswers([], [])).toEqual([]);
});

test('readNow: nothing before the send; local data every look; the screen only when the chat\'s entry changed', () => {
  const ask = { project: 'p', question: 'q', at: 1 };
  expect(readNow(ask, 'k', true)).toBe(false);
  expect(readNow({ ...ask, sent: 2 }, 'k', true)).toBe(true);
  expect(readNow({ ...ask, sent: 2, seen: 'k' }, 'k', false)).toBe(false);
  expect(readNow({ ...ask, sent: 2, seen: 'k' }, 'k2', false)).toBe(true);
  expect(readNow({ ...ask, sent: 2 }, 'k', false)).toBe(true);
});

const card = (over: Partial<Draft>, ask: Partial<NonNullable<Draft['ask']>> = {}): Draft => ({ chatId: 'c', title: 'Олена Приклад', note: '', last: '', text: 'Коли реліз?\n\n— питає агент з p',
  kind: 'request', status: 'pending', at: 0, from: 'ai', ask: { project: 'p', question: 'Коли реліз?', at: 1000, ...ask }, ...over });

test('questionView: unsent, sent, answered, rejected; fresh for 10 minutes from asking; the call passed through', () => {
  const answers = [{ id: '1', who: 'Олена Приклад', text: 'у четвер' }];
  expect(questionView('7', card({}), 2000)).toEqual({ n: '7', chat: 'Олена Приклад', question: 'Коли реліз?', state: 'unsent', fresh: true, answers: [] });
  expect(questionView('7', card({ status: 'sent' }, { sent: 1500 }), 2000).state).toBe('sent');
  expect(questionView('7', card({ status: 'sent' }, { sent: 1500, answers }), 2000)).toMatchObject({ state: 'answered', answers });
  expect(questionView('7', card({ status: 'rejected' }), 2000).state).toBe('rejected');
  expect(questionView('7', card({}), 1000 + 600_001).fresh).toBe(false);
  expect(questionView('7', card({}), 2000, true).inCall).toBe(true);
});

test('replyCard: a card that answers the chat — not «Improve my text», not an agent\'s question', () => {
  expect(replyCard({ kind: 'incoming' })).toBe(true);
  expect(replyCard({ kind: 'improve' })).toBe(false);
  expect(replyCard({ kind: 'request', ask: { project: 'p', question: 'q', at: 1 } })).toBe(false);
});

test('agentRefused: the new routes asked through `--mcp` are refused while «Доступ агентів» is off', () => {
  for (const r of ['/note?via=mcp', '/ask?via=mcp', '/answers?via=mcp']) {
    expect(agentRefused(r, false)).toBe(true);
    expect(agentRefused(r, true)).toBe(false);
  }
});

test('noteGate: the slot is taken before the send — notes at the same time count each; a failed send gives it back', () => {
  const gate = noteGate(), now = 5 * HOUR;
  const taken = Array.from({ length: 21 }, () => gate.take(now)); // 21 calls in flight at once, none sent yet
  expect(taken.filter(Boolean)).toHaveLength(20);
  expect(taken[20]).toBe(false);
  gate.giveBack(now); // one of them failed to send
  expect(gate.take(now)).toBe(true);
  expect(gate.take(now + HOUR)).toBe(true); // an hour on, room again
});

test('mergeAnswers: the last 20 kept, as the spec says — a busy group fills no state.json and no agent', () => {
  const a = (i: number) => ({ id: String(i), who: 'О', text: `#${i}` });
  const kept = Array.from({ length: 20 }, (_, i) => a(i));
  const merged = mergeAnswers(kept, [a(20), a(21)]);
  expect(merged).toHaveLength(20);
  expect(merged.at(-1)!.text).toBe('#21');
  expect(merged[0].text).toBe('#2');
});

test('hideAnswers / questionView: «Не в ШІ» decided when handed out — a person or a chat put on the list after the answer came', () => {
  const answers = [{ id: '1', who: 'Олена Приклад', text: 'у четвер' }, { id: '2', who: 'Петро', text: 'пароль від стенду' }];
  expect(hideAnswers(answers, who => who === 'Петро')).toEqual([answers[0], { id: '2', who: 'Петро', text: '', hidden: true }]);
  const d = card({ status: 'sent' }, { sent: 1500, answers });
  expect(questionView('7', d, 2000, false, who => who === 'Петро').answers[1]).toEqual({ id: '2', who: 'Петро', text: '', hidden: true });
  expect(questionView('7', d, 2000, false, () => true).answers.every(a => a.hidden && !a.text)).toBe(true); // the whole chat on the list
  expect(questionView('7', d, 2000).answers).toEqual(answers);
});

test('askToast: a snoozed question comes back as a plain toast that opens «Відповіді» — no Reply, quick replies, ✨ or reactions', () => {
  const t = askToast(card({}, { question: 'Коли реліз?' }));
  expect(t).toEqual({ title: card({}).note, message: 'Коли реліз?', tone: 'accent', long: true });
  expect('reply' in t).toBe(false);
});
