// An agent's question to a colleague: the notes' hourly limit, the answers found in the chat, the question's state.
import { expect, test } from 'vitest';
import { AGENT_WATCH_MS, agentReplyTo, agreed, answersIn, askToast, hideAnswers, mergeAnswers, newReactions, noteAllowed, noteGate, questionView, reactionTitle, readNow, replyCard, watched } from '../src/askAnswers';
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
  expect(replyCard({ kind: 'request', files: [{ path: 'C:\\a.txt', size: 1, at: 1 }] }), 'a toast would send the file unseen').toBe(false);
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
  const f = askToast({ ...card({}), ask: undefined, text: 'Ось лог', files: [{ path: 'C:\\Звіти\\каса.log', size: 1, at: 1 }] });
  expect([f.message, 'reply' in f], 'a reply with files the same').toEqual(['Ось лог\n📎 каса.log', false]);
});

// A reaction to the question (Teams' local data; store.history names who put it): an answer too, in time order with the
// messages. Only on the question itself, put after it (5 s of drift as for messages).
test('answersIn: a colleague\'s reaction to the question is an answer, its emoji named; one before it or on another\'s message is not', () => {
  const sent = 1_000_000;
  const q = { ...m(sent + 50, 'Вы', 'Коли реліз?', true), reactions: [
    { key: 'like', who: 'Олена Приклад', at: sent + 3000 }, { key: '1f44d_thumbsup', who: '', at: sent + 4000 }, { key: 'heart', who: 'Петро', at: sent - 6000 }] };
  const theirs = { ...m(sent + 9000, 'Олена Приклад', 'у четвер'), reactions: [{ key: 'laugh', who: 'Петро', at: sent + 9500 }] };
  expect(answersIn([q, theirs], sent, () => false, 'Олена Приклад')).toEqual([
    { id: `${sent + 50}:like:${sent + 3000}`, who: 'Олена Приклад', text: '👍 (reaction: a yes)', reaction: '👍' },
    { id: `${sent + 50}:1f44d_thumbsup:${sent + 4000}`, who: 'Олена Приклад', text: '👍 (reaction: a yes)', reaction: '👍' },
    { id: String(sent + 9000), who: 'Олена Приклад', text: 'у четвер' }]);
});

// 2026-12-24 («что за куча уведомлений, если вопрос был давно?»): one 😆 on a message of today was carded for three questions
// of three days ago in that chat, and a 👍 on such a message reached the agent as a yes to its question
test('answersIn: a reaction on the user\'s other message is no answer, neither to an older question nor to one beside it', () => {
  const first = 1_000_000, second = first + 40_000, like = (at: number) => [{ key: 'like', who: 'Петро', at }];
  const msgs = [{ ...m(first - 900, 'Вы', 'Коли реліз?', true), reactions: like(first + 50_000) }, { ...m(first + 7000, 'Вы', 'і хто бере?', true), reactions: like(first + 51_000) },
    { ...m(second - 900, 'Вы', 'А тести?', true), reactions: like(first + 52_000) }, { ...m(first + 3_600_000, 'Вы', 'смішно', true), reactions: like(first + 3_700_000) }];
  const on = (sent: number, read = msgs) => answersIn(read, sent, () => false).map(a => a.id.split(':')[0]);
  expect(on(first)).toEqual([String(first - 900)]);
  expect(on(second)).toEqual([String(second - 900)]);
  expect(on(first, msgs.slice(3))).toEqual([]); // the question no longer among the messages read
});

test('answersIn: a reaction by someone unnamed in a group; a person on «Не в ШІ» without it; an unknown kind by its name', () => {
  const sent = 1_000_000;
  const q = { ...m(sent + 50, 'Вы', 'Хто бере?', true), reactions: [{ key: 'heart', who: '', at: sent + 100 }, { key: 'surprised', who: 'Петро', at: sent + 200 },
    { key: 'yes', who: 'Іван', at: sent + 300 }] };
  expect(answersIn([q], sent, who => who === 'Петро')).toEqual([
    { id: `${sent + 50}:heart:${sent + 100}`, who: '(someone)', text: '❤️ (reaction: a yes)', reaction: '❤️' },
    { id: `${sent + 50}:surprised:${sent + 200}`, who: 'Петро', text: '', hidden: true },
    { id: `${sent + 50}:yes:${sent + 300}`, who: 'Іван', text: 'yes (reaction: not a plain yes)', reaction: 'yes' }]);
});

// A reaction brings the user a card of its own (watched a day after the question went): each reaction once, the card
// naming who and with what
test('reaction cards: the reactions not carded yet; a day of watching; who with what in the title', () => {
  const r = (id: string, who: string, reaction?: string) => ({ id, who, text: reaction ? `${reaction} (reaction)` : 'ok', ...(reaction ? { reaction } : {}) });
  // 👍 and ❤️ are a yes, no card (the user, 2026-12-16), whatever the skin tone or the heart's form; any other: a card to look
  expect(newReactions([r('1', 'Олена', '😮'), r('2', 'Петро'), r('3', 'Іван', '😢'), r('4', 'Іра', '👍'), r('5', 'Ліна', '❤'), r('6', 'Оля', '👍🏽')], ['1']).map(a => a.id)).toEqual(['3']);
  expect([agreed('👍'), agreed('👍🏻'), agreed('❤️'), agreed('❤'), agreed('😆'), agreed('yes')]).toEqual([true, true, true, true, false, false]);
  expect(reactionTitle([r('1', 'Олена Приклад', '😮'), r('3', 'Петро', '😢')])).toBe('Олена Приклад 😮 · Петро 😢');
  // watched 3 days after the question went (2026-12-21: the answer often comes the next day, the agent long gone)
  const day = 86_400_000;
  expect([watched({ project: 'p', question: 'q', at: 0 }, 10), watched({ project: 'p', question: 'q', at: 0, sent: 5 }, 2.5 * day),
    watched({ project: 'p', question: 'q', at: 0, sent: 5 }, 3 * day + 6)]).toEqual([false, true, false]);
});

// A new message in a chat where an agent's message went (2026-12-21): its card says it answers the agent, and «↗ Агент»
// starts from that message. The latest agent card sent into the chat at or before the message, 3 days at most.
test('agentReplyTo: the agent\'s message a new one answers', () => {
  const day = 86_400_000, now = 10 * day;
  const asked = { chatId: 'c', status: 'sent' as const, from: 'ai' as const, project: 'p', ask: { project: 'p', question: 'q?', at: now - day - 9, sent: now - day } };
  const replied = { chatId: 'c', status: 'sent' as const, from: 'ai' as const, project: 'r', sentAt: now - 2 * day };
  expect(agentReplyTo({ 1: asked }, 'c', now)).toEqual({ project: 'p', at: now - day, question: true });
  expect(agentReplyTo({ 1: replied }, 'c', now)).toEqual({ project: 'r', at: now - 2 * day, question: false });
  expect(agentReplyTo({ 1: asked, 2: replied }, 'c', now)?.project).toBe('p'); // the latest
  expect(agentReplyTo({ 1: replied }, 'c', now - 2 * day + AGENT_WATCH_MS + 1), 'past 3 days').toBeUndefined();
  expect(agentReplyTo({ 1: asked }, 'c', now - day - 1), 'before the send').toBeUndefined();
  expect(agentReplyTo({ 1: asked }, 'other', now), 'another chat').toBeUndefined();
  for (const d of [{ ...asked, status: 'pending' as const }, { ...asked, status: 'rejected' as const }, { ...replied, from: undefined }])
    expect(agentReplyTo({ 1: d }, 'c', now), JSON.stringify(d)).toBeUndefined();
});
