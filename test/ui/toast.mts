// electron test/ui/toast.mts [page.html]: the message card against a stand-in of the app (lib.mts), the built page by
// default. The card is what main sends (src/toast.ts toast()), as an event; its parts by the ids the old page gave them
// (the sample card's keys, guide.sample.<id>, are those ids). Time runs on a fake clock the check puts in the page before
// the card comes (the page arms its timers only for a card): __tick(ms) runs what falls due. Hover is a real mouse move:
// the page asks :hover. The answers to what the card asks come from the overrides (answers, slow, fail).
import { BrowserWindow } from 'electron';
import { run } from './lib.mts';

run('dist/ui/toast/index.html', `document.documentElement.lang === 'uk' && !!document.getElementById('card')`, ({ T, sleep, js, load, typeIn, key, called, emit, check }) => {
const RULES = new Intl.PluralRules('uk');
const plural = (n: number) => `${n} ${T(`msg.${RULES.select(n)}`)}`;
const CUT = 'Подивись, будь ласка, задачу з датами релізу і скажи, чи встигаємо ми до п’ятниці…'; // Teams cut it: 50+ and «…»
// a message on the card as main sends it (src/shared/drafts.ts Msg)
type Msg = { who?: string; text: string; time: string; me?: boolean };
const msg = (text: string, who?: string, time = '10:05'): Msg => ({ text, time, ...(who ? { who } : {}) });
const plain = (over = {}) => ({ title: 'Сорока', message: 'Готово: три нові чати', actions: [], icon: '', life: 4000, closeLabel: T('toast.close'), ...over });
const card = (msgs: Msg[], reply = {}, over = {}) => ({ title: 'Олена Приклад', message: msgs.at(-1)?.text ?? '', tone: 'accent', actions: ['📝 Підсумок'], icon: '', life: 10_000,
  closeLabel: T('toast.close'), reply: { n: '7', variants: [], ai: true, quick: [], msgs, brief: false, agent: false, marks: [], ...reply }, ...over });
const ONE = [msg('Привіт! Глянеш задачу до обіду?')];
const TWO = [msg('Привіт!', undefined, '10:01'), msg('Глянеш задачу до обіду?', undefined, '10:02')];
const GROUP = [msg('Хто бере реліз?', 'Андрій Коваль', '09:58'), msg('Я можу', 'Олена Приклад', '10:00'), msg('Але після обіду', 'Олена Приклад', '10:01'),
  msg('Добре, тоді о 14:00', 'Іван Петренко', '10:03'), msg('Домовились', 'Андрій Коваль', '10:04')];
const FOUR = GROUP.slice(0, 4);
const BRIEF = { text: 'Олена бере реліз після обіду, Іван пропонує 14:00.', msgs: FOUR };
const ANSWER = { text: 'Від вас чекають підтвердження часу.', msgs: TWO };
const SAMPLE = { title: T('guide.sample.title'), message: T('guide.sample.text'), hint: T('guide.sample.hint'), sample: true, actions: [], icon: '', life: 10_000, closeLabel: T('toast.close'),
  reply: { n: 'sample', variants: [], ai: true, quick: [], msgs: [msg(T('guide.sample.text'))], brief: true, agent: false, marks: [] } };

// the fake clock: setTimeout/clearTimeout, and Date.now moved on with it — never frozen (a frozen Date.now would make Vue drop
// the second handler of one event); the card reads it for a mark's «never past its own end»
const CLOCK = `(() => { let now = 0, id = 0; const timers = new Map(); const real = Date.now; Date.now = () => real() + now;
  window.setTimeout = (fn, ms = 0, ...a) => { timers.set(++id, { at: now + Number(ms || 0), fn: () => fn(...a) }); return id; };
  window.clearTimeout = i => { timers.delete(i); };
  window.__tick = ms => { const end = now + ms; for (;;) { let due; for (const e of timers) if (e[1].at <= end && (!due || e[1].at < due[1].at)) due = e;
    if (!due) break; timers.delete(due[0]); now = due[1].at; due[1].fn(); } now = end; }; })(); 0`;
const tick = (ms: number) => js(`__tick(${ms}); 0`);
// a page, the clock, then the card; a moment for it to measure itself, slide up and arm
const show = async (payload: object, over?: Record<string, unknown>) => { await load(undefined, over); await js(CLOCK); await emit('toast', payload); await sleep(300); };
const hidden = async () => (await called('toast:hidden')).length;
const q = (sel: string) => `document.querySelector(${JSON.stringify(sel)})`;
const press = async (sel: string) => { await js(`${q(sel)}.click(); 0`); await sleep(150); };
const seen = (sel: string) => js(`!!${q(sel)}?.checkVisibility()`);
const text = (sel: string) => js(`${q(sel)}?.textContent`);
const value = (sel: string) => js(`${q(sel)}.value`);
const hint = () => js(`[${q('#hint')}.textContent, ${q('#hint')}.classList.contains('error')]`);
const focused = () => js(`document.activeElement?.id ?? ''`);
// a message going out (web/shared/Sending.vue): its words, and whether the card's texts and its rows are locked
const locked = () => js(`[${q('.sending')}?.innerText ?? '', !!${q('#title')}.closest('[inert]'), !!${q('#actions')}.closest('[inert]')]`);
const LOCKED = [T('card.sending'), true, true], FREE = ['', false, false];
const CENTRE = (sel: string) => `...(r => [r.x + r.width / 2, r.y + r.height / 2])(${q(sel)}.getBoundingClientRect())`;
const disabled = (sel: string) => js(`${q(sel)}.disabled`);
// the messages on screen: per run its author (and colour class), its bubbles' texts, its time
const runs = (): Promise<{ who: string; cls: string; texts: string[]; time: string }[]> => js(`[...document.querySelectorAll('#talk .run')].map(r => ({ who: r.querySelector('.who')?.textContent ?? '', cls: r.querySelector('.who')?.className ?? '',
  texts: [...r.querySelectorAll('.bubble')].map(b => b.textContent), time: r.querySelector('time').textContent }))`);
const older = () => js(`(l => l && l.checkVisibility() ? l.textContent : '')(${q('#talk')}.querySelector(':scope > .link'))`);
const bubble = (i: number) => `document.querySelectorAll('#talk .bubble')[${i}]`;
const mouse = async (x: number, y: number) => { BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'mouseMove', x, y }); await sleep(150); };
const hover = async () => { const [x, y] = await js(`(r => [Math.round(r.x + r.width / 2), Math.round(r.y + 12)])(${q('#card')}.getBoundingClientRect())`); await mouse(x, y); };
const unhover = () => mouse(4, 4); // above the card: the page there is the window's transparent part
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

return {
  // ---- the timers ----
  async life() {
    await show(plain());
    await tick(3990);
    const before = await hidden();
    await tick(10);
    const going = await js(`${q('#card')}.className`);
    await tick(230);
    const after = await hidden();
    await show(plain({ life: 10_000 }));
    await tick(9990);
    const before10 = await hidden();
    await tick(240);
    check('life: a card leaves after its life, 4 s or 10 s, sliding away, then reports hidden', before === 0 && /leaving/.test(going) && !/shown/.test(going) && after === 1
      && before10 === 0 && (await hidden()) === 1, JSON.stringify({ before, going, after, before10 }));
  },
  // ---- "AI marks…": the grey mark ----
  async mark() {
    await show(card(TWO));
    const before = await seen('#mark');
    await emit('toast:mark', { n: '8' });
    await sleep(100);
    const other = await seen('#mark');
    await emit('toast:mark', { n: '7' });
    await sleep(100);
    const on = [await seen('#mark'), await text('#mark')];
    await tick(1490);
    const still = await hidden();
    await tick(240);
    const gone = await hidden();
    await show(card(TWO, { noAnswer: true }, { life: 4000 }));
    check('mark: «No answer needed» comes with its own card\'s verdict, and the card leaves 1.5 s after it; a card sorted before it came shows it at once',
      !before && !other && same(on, [true, T('card.noAnswer')]) && still === 0 && gone === 1 && await seen('#mark'), JSON.stringify({ before, other, on, still, gone }));
  },
  async markHeld() {
    const marked = async () => { await emit('toast:mark', { n: '7' }); await sleep(100); };
    const after = async () => { await tick(3990); const soon = await hidden(); await tick(240); return [soon, await hidden()]; };
    await show(card(TWO));
    await hover();
    await marked();
    await tick(60_000);
    const mouse = [await hidden()];
    await unhover();
    mouse.push(...await after());
    await show(card(TWO));
    await press('#more');
    await marked();
    await tick(60_000);
    const menu = [await hidden()];
    await press('#more');
    await hover(); await unhover();
    menu.push(...await after());
    await show(card(TWO));
    await press('#open');
    await typeIn('#field', 'Так');
    await marked();
    await tick(60_000);
    const field = [await hidden()];
    await key('Escape');
    field.push(...await after());
    await show(card(TWO, { quick: ['Дякую!'] }, { life: 4000 }));
    await press('[data-react="heart"]');
    await marked();
    await tick(9990);
    const reacted = [await hidden()];
    await tick(240);
    reacted.push(await hidden());
    await show(card(TWO));
    await tick(8000);
    await marked();
    await tick(2240);
    const late = await hidden();
    check('markHeld: the mark on a card under the mouse, its menu or its field sets no timer, 4 s once let go; one reacted to keeps its 10 s; a mark at 8 s of 10 leaves at 10',
      same(mouse, [0, 0, 1]) && same(menu, [0, 0, 1]) && same(field, [0, 0, 1]) && same(reacted, [0, 1]) && late === 1, JSON.stringify({ mouse, menu, field, reacted, late }));
  },
  async markReset() {
    await show(card(TWO));
    await emit('toast:mark', { n: '7' });
    await sleep(100);
    const was = await seen('#mark');
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('І ще: коли реліз?')], marks: [] });
    await sleep(100);
    const mark = await seen('#mark');
    await tick(9990);
    const before = await hidden();
    await tick(240);
    check('markReset: a newer message joining a marked card takes the mark off and gives the card its 10 s again', was && !mark && before === 0 && (await hidden()) === 1,
      JSON.stringify({ was, mark, before }));
  },
  async markArrived() { // a card that came marked (life 4 s): a newer message gives it a message card's 10 s
    await show(card(TWO, { noAnswer: true }, { life: 4000 }));
    const was = await seen('#mark');
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('І ще: коли реліз?')], marks: [] });
    await sleep(100);
    const mark = await seen('#mark');
    await tick(9990);
    const before = await hidden();
    await tick(240);
    check('markArrived: a card that came marked gets 10 s once a newer message joins it', was && !mark && before === 0 && (await hidden()) === 1,
      JSON.stringify({ was, mark, before }));
  },
  async markEarly() { // the verdict lands before the card's first timer (its window still measuring): it is seen, then 4 s
    await load(undefined, { slow: { 'toast:size': 600 } });
    await js(CLOCK);
    await emit('toast', card(TWO));
    await emit('toast:mark', { n: '7' });
    await sleep(150);
    await tick(300);
    const early = await hidden();
    await sleep(800); // measured, slid up, armed
    await tick(3990);
    const before = await hidden();
    await tick(240);
    check('markEarly: a mark before the card is armed does not send it away unseen; it leaves 4 s after', early === 0 && before === 0 && (await hidden()) === 1,
      JSON.stringify({ early, before }));
  },
  async stay() {
    await show(plain({ life: 0 }));
    await tick(3_600_000);
    await hover(); await unhover();
    await tick(3_600_000);
    check('stay: life 0 (a question to the user) never leaves by itself', (await hidden()) === 0 && (await js(`${q('#card')}.classList.contains('shown')`)));
  },
  async hover() {
    await show(plain());
    await hover();
    const held = (await called('toast:hold')).length;
    await tick(60_000);
    const under = await hidden();
    await unhover();
    await tick(3990);
    const soon = await hidden();
    await tick(240);
    check('hover: the mouse on the card holds it (toast:hold) and it stays; off it, its life starts over', held === 1 && under === 0 && soon === 0 && (await hidden()) === 1,
      JSON.stringify({ held, under, soon }));
  },
  // An answer Soroka is about to send by itself (src/takes.ts): the minute runs in the title from when main says, stands under the mouse, and at its end the card is locked
  async minute() {
    const title = () => text('#title'), to = (s: number) => js(`Date.now() + ${s * 1000}`);
    await show(plain({ title: T('take.inThread', { left: '{left}' }), life: 0, until: null, sends: true, full: true, actions: [T('act.sendNow'), T('act.dontSend')] }));
    const before = await title();
    await emit('toast:until', await to(60)); await sleep(60); await tick(12_100);
    const runs = await title();
    await hover();
    await emit('toast:until', null); await sleep(60); await tick(90_000);
    const under = [await title(), await locked()];
    await unhover();
    const held = await called('toast:hold');
    await emit('toast:until', await to(60)); await sleep(60); await tick(58_500);
    const last = [await title(), await locked()];
    await tick(2000);
    const over = [await title(), await locked(), await seen('#close'), await hidden()];
    const at = (left: string) => T('take.inThread', { left });
    check('minute: the title counts down once main starts it, stands at 1:00 under the mouse and says when that is gone; at 0:00 the card is locked as it sends, but for its ✕',
      same([before, runs], [at('1:00'), at('0:48')]) && same(under, [at('1:00'), FREE]) && same(held, [[], [false]]) && same(last, [at('0:02'), FREE]) && same(over, [at('0:00'), LOCKED, true, 0]), JSON.stringify({ before, runs, under, held, last, over }));
    await show(plain({ title: T('take.inThread', { left: '{left}' }), life: 0, until: null, sends: true, full: true, actions: [T('act.sendNow'), T('act.dontSend')] }));
    await emit('toast:until', await to(60)); await sleep(60);
    await press('#actions button'); await tick(5000);
    const now = [await called('toast:click'), await locked()];
    await show(plain({ title: 'Далі', life: 0 }));
    await tick(90_000);
    check('minuteNow: «Send now» locks the card till it has gone; the next card is not locked by the old one\'s end', same(now, [[[0, null]], LOCKED]) && same([await title(), await locked()], ['Далі', FREE]), JSON.stringify(now));
  },
  async menuHolds() {
    await show(card(TWO, { agent: true }));
    await press('#more');
    await tick(60_000);
    await hover(); await unhover();
    await tick(60_000);
    const more = await hidden();
    await press('#more'); // closed again: still held until the mouse leaves it
    await tick(60_000);
    const closed = await hidden();
    await press('#agent-more');
    await hover(); await unhover();
    await tick(60_000);
    const agent = await hidden();
    await press('#agent-more');
    await hover(); await unhover();
    await tick(10_240);
    const gone = await hidden();
    await show(card(TWO));
    await press('#more');
    await unhover();
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ти тут?')], marks: [] }); // the chat's next message does not start its life
    await sleep(100);
    await tick(60_000);
    const msgs = [await hidden(), (await runs()).flatMap(r => r.texts).at(-1)];
    check('menuHolds: an open menu («⋯» or ▾) holds the card, the mouse leaving and the chat\'s next message too; once closed, the mouse leaving lets it go',
      more === 0 && closed === 0 && agent === 0 && gone === 1 && same(msgs, [0, 'Ти тут?']), JSON.stringify({ more, closed, agent, gone, msgs }));
  },
  async replyHolds() {
    await show(card(TWO, { brief: true }));
    await press('#open');
    await tick(110_000);
    await hover(); await unhover();
    await typeIn('#field', 'Так');
    await tick(110_000);
    const reply = await hidden();
    await show(card(TWO, { brief: true }));
    await press('#ask-open');
    await tick(110_000);
    await hover(); await unhover();
    await typeIn('#ask-field', 'Що від мене хочуть?'); // a key: two minutes from here, not from the opening
    await tick(110_000);
    check('replyHolds: the open reply field, and the question field, hold the card while the user types', reply === 0 && (await hidden()) === 0, String(reply));
  },
  async idle() {
    await show(card(TWO));
    await press('#open');
    await typeIn('#field', 'Гляну після обіду');
    await tick(60_000);
    await typeIn('#field', 'Гляну о 14:00'); // a key: two minutes from here
    await tick(119_000);
    const before = [await hidden(), (await called('draft:keep')).length];
    await tick(1240);
    const kept = await called('draft:keep');
    await show(card(TWO));
    await press('#open');
    await tick(120_240);
    const empty = [await hidden(), (await called('draft:keep')).length];
    await show(SAMPLE);
    await typeIn('#field', 'Привіт');
    await tick(120_240);
    const sample = [await hidden(), (await called('draft:keep')).length];
    check('idle: 2 minutes without a key in the open field: what is typed waits in «Replies» (draft:keep), then the card goes; an empty field and the sample keep nothing',
      same(before, [0, 0]) && same(kept, [['7', 'Гляну о 14:00']]) && (await hidden()) === 1 && same(empty, [1, 0]) && same(sample, [1, 0]), JSON.stringify({ before, kept, empty, sample }));
  },
  async requestHolds() {
    await show(card(FOUR, { brief: true }), { answers: { 'draft:brief': BRIEF }, slow: { 'draft:brief': 1500 } });
    await press('#brief');
    await tick(30_000);
    await hover(); await unhover();
    await tick(30_000);
    const waiting = await hidden();
    await sleep(1600);
    await tick(10_240);
    const after = await hidden();
    await show(card(FOUR, { brief: true }), { answers: { 'draft:brief': BRIEF }, slow: { 'draft:brief': 1500 } });
    await press('#open');
    await typeIn('#field', 'Добре');
    await press('#brief');
    await tick(121_000);
    const idle = [await hidden(), (await called('draft:keep')).length];
    await sleep(1600);
    await tick(120_240);
    check('requestHolds: the card stays while what the user asked waits, the mouse leaving or 2 idle minutes too; after the answer it goes at last',
      waiting === 0 && after === 1 && same(idle, [0, 0]) && same(await called('draft:keep'), [['7', 'Добре']]) && (await hidden()) === 1, JSON.stringify({ waiting, after, idle }));
  },
  async msgsHold() {
    await show(card(TWO));
    await hover();
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ти тут?')], marks: [] });
    await sleep(100);
    const holds = (await called('toast:hold')).length;
    await tick(60_000);
    const under = await hidden();
    await unhover();
    await tick(10_240);
    const off = await hidden();
    await show(card(TWO));
    await tick(8000);
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ти тут?')], marks: [] }); // its life starts over
    await tick(8000);
    const again = await hidden();
    await tick(2240);
    const later = await hidden();
    await show(card(TWO));
    await tick(10_010); // leaving
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ти тут?')], marks: [] });
    await sleep(100);
    await tick(5000);
    const back = [await hidden(), await js(`${q('#card')}.className`)];
    await emit('toast:msgs', { n: '8', msgs: [msg('інший чат')], marks: [] });
    await sleep(100);
    const other = await runs();
    check('msgsHold: the chat\'s next message keeps a hovered card (toast:hold again), starts its life over, brings back one that was going; another chat\'s is not taken',
      holds === 2 && under === 0 && off === 1 && again === 0 && later === 1 && back[0] === 0 && /shown/.test(back[1]) && !/leaving/.test(back[1]) && other.flatMap(r => r.texts).at(-1) === 'Ти тут?',
      JSON.stringify({ holds, under, off, again, later, back }));
  },

  // ---- the messages ----
  async plainText() {
    await show(card(ONE));
    const got = [await seen('#message'), await text('#message'), await seen('#talk'), await seen('#subline'), await text('#title'), await js(`${q('#title')}.className`)];
    check('plainText: one short message of a direct chat is the plain text, no count', same(got, [true, ONE[0].text, false, false, 'Олена Приклад', 'title accent']), JSON.stringify(got));
  },
  async group() {
    await show(card(GROUP));
    const got = await runs();
    const want = [{ who: 'Олена Приклад', cls: 'who p1', texts: ['Але після обіду'], time: '10:01' }, { who: 'Іван Петренко', cls: 'who p2', texts: ['Добре, тоді о 14:00'], time: '10:03' },
      { who: 'Андрій Коваль', cls: 'who', texts: ['Домовились'], time: '10:04' }];
    const head = [await older(), await text('#sub'), await seen('#message')];
    await js(`${q('#talk')}.querySelector(':scope > .link').click()`);
    await sleep(150);
    const all = await runs();
    const top = await js(`${q('#talk')}.scrollTop`);
    check('group: the last 3 in runs by author, colours by who wrote first, «↑ N earlier» opens the rest',
      same(got, want) && same(head, [T('card.older', { count: plural(2) }), plural(5), false]) && same(all.map(r => r.texts), [['Хто бере реліз?'], ['Я можу', 'Але після обіду'], ['Добре, тоді о 14:00'], ['Домовились']])
      && same(all.map(r => r.time), ['09:58', '10:01', '10:03', '10:04']) && (await older()) === '' && top === 0, JSON.stringify({ got, head, all, top }));
  },
  async runsDirect() {
    await show(card(TWO));
    const got = await runs();
    check('runsDirect: a direct chat\'s messages are one run without an author, the last one\'s time', same(got, [{ who: '', cls: '', texts: ['Привіт!', 'Глянеш задачу до обіду?'], time: '10:02' }])
      && (await text('#sub')) === plural(2), JSON.stringify(got));
  },
  async long() {
    const one = [msg('Дуже довге повідомлення. '.repeat(6).trim())];
    await show(card(one));
    check('long: one message over 100 characters is a bubble, not cut off as the plain text', (await seen('#talk')) && !(await seen('#message')) && (await runs())[0].texts[0] === one[0].text);
  },
  async whole() {
    await show(card([msg('Привіт!', undefined, '10:01'), msg(CUT)]), { answers: { 'draft:whole': [msg('Привіт!', undefined, '10:01'), msg('Повний текст повідомлення')] }, slow: { 'draft:whole': 600 } });
    const marked = await js(`[${bubble(0)}.classList.contains('cut'), ${bubble(1)}.classList.contains('cut'), ${bubble(1)}.title]`);
    await js(`${bubble(1)}.click(); 0`);
    await sleep(100);
    const reading = [await hint(), await disabled('#open')];
    await sleep(800);
    const after = [(await runs())[0].texts, await hint(), await disabled('#open')];
    await js(`${bubble(0)}.click(); 0`);
    await sleep(100);
    check('whole: a cut message is marked, a click reads it whole (draft:whole) and shows it; another message opens the chat at it',
      same(marked, [false, true, T('card.whole')]) && same(await called('draft:whole'), [['7']]) && same(reading, [[T('card.reading'), false], true])
      && same(after, [['Привіт!', 'Повний текст повідомлення'], ['', false], false]) && same(await called('toast:click'), [[-1, 0]]), JSON.stringify({ marked, reading, after }));
  },
  async clickCard() {
    await show(card(GROUP));
    await press('#title');
    const first = await called('toast:click');
    await show(card(ONE));
    await press('#message');
    const one = await called('toast:click');
    await show(plain({ stack: { key: 'chan:Загальний', msgs: [msg('Реліз о 14:00', 'Андрій Коваль'), msg(CUT, 'Олена Приклад')] } }));
    const cut = await js(`[${bubble(1)}.classList.contains('cut'), ${bubble(1)}.title, ${q('#row')}.checkVisibility()]`);
    await js(`${bubble(1)}.click(); 0`);
    await sleep(100);
    check('clickCard: the card opens the chat at the first message shown; a channel\'s card has no reading whole, its bubble opens the chat at it',
      same(first, [[-1, 2]]) && same(one, [[-1, 0]]) && same(cut, [false, '', false]) && same(await called('toast:click'), [[-1, 1]]) && (await called('draft:whole')).length === 0,
      JSON.stringify({ first, one, cut }));
  },
  async fresh() {
    const marked = () => js(`[...document.querySelectorAll('#talk .bubble')].map(b => b.classList.contains('fresh') && !b.__was)`); // marked now, not before
    await show(card(TWO));
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ти тут?', undefined, '10:07')], marks: [] });
    await sleep(150);
    const got = [await marked(), (await runs())[0].time, await text('#sub')];
    // main keeps a chat's last 30: with as many on the card, each next message is marked anew all the same
    const LOTS = Array.from({ length: 33 }, (_, i) => msg(`№${i + 1}`));
    await show(card(LOTS.slice(0, 30)));
    const capped = [];
    for (const end of [31, 32, 33]) {
      await js(`document.querySelectorAll('#talk .bubble.fresh').forEach(b => { b.__was = true; }); 0`);
      await emit('toast:msgs', { n: '7', msgs: LOTS.slice(end - 30, end), marks: [] });
      await sleep(150);
      capped.push([await marked(), (await runs()).flatMap(r => r.texts)]);
    }
    check('fresh: the chat\'s next message comes into the card, marked as new; with 30 on the card (main\'s cap) each next one anew',
      same(got, [[false, false, true], '10:07', plural(3)]) && same(capped, [31, 32, 33].map(e => [[false, false, true], [`№${e - 2}`, `№${e - 1}`, `№${e}`]])), JSON.stringify({ got, capped }));
  },

  // ---- in brief, a question, the agent ----
  async brief() {
    await show(card(FOUR, { brief: true }), { answers: { 'draft:brief': BRIEF }, slow: { 'draft:brief': 600 } });
    const offer = [await seen('#brief'), await text('#brief'), await js(`${q('#brief')}.title`)];
    await press('#brief');
    const writing = [await hint(), await disabled('#brief')];
    await sleep(800);
    const sum = [await seen('#sum'), await text('#sum-head'), await text('#sum-text'), await seen('#talk'), await seen('#brief'), await seen('#continue'), await hint()];
    await press('#show-all');
    const all = [await seen('#sum'), await seen('#talk'), (await runs()).flatMap(r => r.texts).length, await older()];
    const asked = await called('draft:brief');
    await show(card(TWO, { brief: true }));
    const few = await seen('#brief');
    await show(card(FOUR, { brief: false }));
    const off = await seen('#brief');
    await show(card([...TWO, msg(CUT), msg('ок')], { brief: true }));
    const cutTitle = await js(`${q('#brief')}.title`);
    check('brief: from 4 messages «In brief» gives the AI\'s lines in place of them, «Show them all» brings them back',
      same(offer, [true, T('card.brief'), '']) && same(asked, [['7']]) && same(writing, [[T('card.briefing'), false], true])
      && same(sum, [true, T('card.briefHead', { count: plural(4) }), BRIEF.text, false, false, false, ['', false]]) && same(all, [false, true, 4, ''])
      && !few && !off && cutTitle === T('card.briefRead'), JSON.stringify({ offer, writing, sum, all, asked, few, off, cutTitle }));
  },
  async ask() {
    await show(card(TWO, { brief: true }), { answers: { 'draft:ask': ANSWER }, slow: { 'draft:ask': 300 } });
    const offer = [await seen('#ask-open'), await text('#ask-open'), await seen('#askbox')];
    await press('#ask-open');
    const open = [await seen('#askbox'), await focused(), (await called('toast:focus')).length];
    await typeIn('#ask-field', 'Що від мене хочуть?');
    await key('Enter');
    await sleep(500);
    const answer = [await seen('#sum'), await text('#sum-head'), await text('#sum-text'), await seen('#continue'), await value('#ask-field'), await seen('#talk')];
    await press('#continue');
    await tick(240);
    check('ask: «Ask» opens the question field (the keyboard, once), the answer shows in the card, «Carry on in Summary» takes both there and the card goes',
      same(offer, [true, T('card.ask'), false]) && same(open, [true, 'ask-field', 1]) && same(await called('draft:ask'), [['7', 'Що від мене хочуть?']])
      && same(answer, [true, T('card.answerHead'), ANSWER.text, true, '', false]) && same(await called('draft:continue'), [['7', { q: 'Що від мене хочуть?', a: ANSWER.text }]])
      && (await hidden()) === 1, JSON.stringify({ offer, open, answer }));
  },
  async askOne() {
    await show(card(ONE, { brief: true }));
    const subline = [await seen('#subline'), await seen('#ask-open')];
    await press('#more');
    const inMenu = await seen('#m-ask');
    await press('#m-ask');
    const got = [await seen('#menu'), await seen('#askbox'), await focused()];
    await show(plain({ stack: { key: 'chan:Загальний', msgs: TWO } }));
    const channel = await seen('#ask-open');
    check('askOne: one message: «Ask» is in «⋯», and opens the field there; a channel\'s card has none',
      same(subline, [false, false]) && inMenu && same(got, [false, true, 'ask-field']) && !channel, JSON.stringify({ subline, inMenu, got, channel }));
  },
  async agent() {
    await show(card(TWO, { agent: true, marks: ['ray', 'jira'] }), { answers: { 'draft:agent': 'Claude Code' } });
    const tip = [await js(`${q('#agent')}.classList.contains('hot')`), await js(`${q('#agent')}.title`), await js(`${q('#agent')}.getAttribute('aria-label')`)];
    await press('#agent');
    await sleep(100);
    const done = await hint();
    await press('#agent-more');
    const periods = await js(`[...document.querySelectorAll('#agent-menu button')].filter(b => b.checkVisibility()).map(b => [b.dataset.period, b.textContent])`);
    await press('#agent-menu [data-period="d7"]');
    await sleep(100);
    const after = [await seen('#agent-menu'), await hint()];
    const asked = await called('draft:agent');
    await show(card(TWO, { agent: true }));
    const cold = [await js(`${q('#agent')}.classList.contains('hot')`), await js(`${q('#agent')}.title`)];
    await show(card(TWO, { agent: false }));
    const none = await seen('#agent-pick');
    check('agent: ↗ hands the chat to the agent by question, ▾ for a period; the done line names it; it stands out by what the messages carry',
      same(tip, [true, `${T('card.agentTip')}\n${T('card.agentFound', { what: `${T('mark.ray')}, ${T('mark.jira')}` })}`, T('card.agent')])
      && same(asked, [['7', 'q'], ['7', 'd7']]) && same(done, [T('card.agentDone', { name: 'Claude Code' }), false])
      && same(periods, ['q', 'd0', 'd7', 'n50'].map(p => [p, T(`summary.${p}`)])) && same(after, [false, [T('card.agentDone', { name: 'Claude Code' }), false]])
      && same(cold, [false, T('card.agentTip')]) && !none, JSON.stringify({ tip, done, periods, after, asked, cold, none }));
  },
  async requestFails() {
    await show(card(FOUR, { brief: true }), { fail: ['draft:brief'] });
    await press('#brief');
    await sleep(300);
    check('requestFails: what the card asked failing says so in red, the buttons back', same(await hint(), ['stub: failed', true]) && !(await disabled('#brief')) && !(await seen('#sum')));
  },

  // ---- the reply ----
  async reply() {
    await show(card(TWO, { variants: ['Так, гляну', 'Після обіду'], quick: ['Дякую!'] }), { answers: { 'draft:suggest': { variants: ['Завтра гляну', 'Гляну завтра зранку'] } } });
    const row = [await seen('#row'), await text('#open'), await seen('#reply')];
    await press('#open');
    const open = [await seen('#reply'), await seen('#open'), await seen('#quick'), await seen('#ai'), await value('#field'), await focused(), (await called('toast:focus')).length];
    await press('#ai');
    const second = await value('#field');
    await press('#ai');
    const third = await value('#field');
    await typeIn('#field', 'скажи, що завтра');
    await press('#ai');
    await sleep(100);
    const made = [await value('#field'), await called('draft:suggest')];
    await press('#ai');
    check('reply: «Reply» opens the field with the first variant ready (the keyboard, once); ✨ the next one; own text: ✨ asks the AI after it',
      same(row, [true, T('act.reply'), false]) && same(open, [true, false, true, true, 'Так, гляну', 'field', 1]) && second === 'Після обіду' && third === 'Так, гляну'
      && same(made, ['Завтра гляну', [['7', 'скажи, що завтра']]]) && (await value('#field')) === 'Гляну завтра зранку' && (await called('toast:focus')).length === 1,
      JSON.stringify({ row, open, second, third, made }));
  },
  async suggest() {
    await show(card(TWO), { answers: { 'draft:suggest': { variants: ['Добре'] } }, slow: { 'draft:suggest': 500 } });
    await press('#open');
    const empty = await value('#field');
    await press('#ai');
    const thinking = [await hint(), await disabled('#send'), await js(`${q('#ai')}.classList.contains('spin')`)];
    await sleep(600);
    const got = [await value('#field'), await hint(), await disabled('#send'), await js(`${q('#ai')}.classList.contains('spin')`), await called('draft:suggest')];
    await show(card(TWO), { answers: { 'draft:suggest': { variants: [], error: 'ШІ не відповів' } } });
    await press('#open');
    await press('#ai');
    const error = [await hint(), await value('#field')];
    await show(card(TWO, { ai: false }));
    await press('#open');
    check('suggest: ✨ without variants asks for them (the ring, the buttons wait), the first goes into the field; an error says so; without AI no ✨',
      empty === '' && same(thinking, [[T('card.thinking'), false], true, true]) && same(got, ['Добре', ['', false], false, false, [['7', '']]])
      && same(error, [['ШІ не відповів', true], '']) && !(await seen('#ai')), JSON.stringify({ empty, thinking, got, error }));
  },
  async send() {
    await show(card(TWO), { slow: { 'draft:send': 400 } });
    await press('#open');
    await key('Enter'); // nothing to send
    await typeIn('#field', 'Гляну о 14:00');
    await key('Enter');
    await key('Enter');
    const sending = [await locked(), await js(`document.elementFromPoint(${CENTRE('#close')})?.id`)];
    await press('.sending'); // a click on it opens no chat
    await sleep(500);
    await tick(240);
    check('send: Enter sends the text once (draft:send), the card locked meanwhile but for its ✕, then it goes; an empty field sends nothing',
      same(await called('draft:send'), [['7', 'Гляну о 14:00', false]]) && same(sending, [LOCKED, 'close']) && !(await called('toast:click')).length && (await hidden()) === 1, JSON.stringify(sending));
  },
  async sendFails() {
    await show(card(TWO), { fail: ['draft:send'] });
    await press('#open');
    await typeIn('#field', 'Гляну о 14:00');
    await press('#send');
    await sleep(300);
    const failed = [await hint(), await locked(), await value('#field'), await focused()];
    await js(`__stub.set('fail', []); 0`);
    await press('#send');
    await sleep(200);
    await tick(240);
    check('sendFails: a failed send shows its error, the text stays with the keyboard in it, and it can go again', same(failed, [['stub: failed', true], ['', false, false], 'Гляну о 14:00', 'field'])
      && (await called('draft:send')).length === 2 && (await hidden()) === 1, JSON.stringify(failed));
  },
  async sendLocks() { // what still ran under the lock (review of 2026-12-27): the open menu hid ✕, ✨ wrote over the text, the card left by its own timer
    await show(card(TWO, { variants: ['Так, гляну'] }), { slow: { 'draft:send': 900 } });
    await hover();
    await press('[data-react="yes"]'); // the field with the variant, no keyboard in it
    await press('#more');
    await press('#send');
    const menu = [await seen('.menu:not([hidden])'), await locked(), await js(`getComputedStyle(${q('#close')}).visibility`)];
    await unhover();
    await tick(15_000);
    const stays = await hidden();
    await show(card(TWO), { slow: { 'draft:suggest': 500 } });
    await press('#open');
    await typeIn('#field', 'так');
    await press('#ai');
    await key('Enter');
    await sleep(200);
    const thinking = await called('draft:send');
    check('sendLocks: a send closes the open menu and holds the card; Enter waits for ✨, as ➤ does', same(menu, [false, LOCKED, 'visible']) && stays === 0 && !thinking.length, JSON.stringify({ menu, stays, thinking }));
  },
  async confirm() { // an agent's message asked about on a card (toast.ts confirmSend): «Send» keeps it, locked as any card that sends, till main closes it; «Don't send» does not
    const ask = plain({ sends: true, full: true, life: 0, actions: [T('act.send'), T('act.dontSend')] }), up = () => js(`${q('#card')}.classList.contains('shown')`);
    await show(ask);
    const before = await locked();
    await press('#actions button');
    await tick(60_000);
    const sent = [await locked(), await up(), await called('toast:click')];
    await show({ ...ask, life: 10_000 }); // an agent's reply (src/drafts.ts agentCard) goes by itself, but not while it is being sent
    await press('#actions button');
    await js(`${q('#card')}.dispatchEvent(new MouseEvent('mouseleave'))`);
    await tick(60_000);
    const left = await up();
    await show(ask);
    await press('#actions button + button');
    const not = [await locked(), await up(), await called('toast:click')];
    check('confirm: «Send» locks the card and keeps it up; «Don\'t send» slides it away', same(before, FREE) && same(sent, [LOCKED, true, [[0, null]]]) && left && same(not, [FREE, false, [[1, null]]]), JSON.stringify({ before, sent, left, not }));
  },
  // The scan of 2026-12-30: a long note or quote pushed the words, or a file, out of the box, next to a live «Send»
  async readOn() {
    const long = Array.from({ length: 40 }, (_, i) => `рядок ${i}`).join('\n'), ask = plain({ message: long, sends: true, full: true, life: 0, actions: [T('act.send'), T('act.dontSend')] });
    const at = () => js(`(m => [Math.round(m.scrollTop), m.scrollTop + m.clientHeight >= m.scrollHeight - 4])(${q('#message')})`), clicks = async () => (await called('toast:click')).length;
    await show(ask);
    const steps: unknown[] = [];
    for (let i = 0; i < 12 && !(await clicks()); i++) { await press('#actions button'); steps.push([...await at(), await clicks()]); }
    const hint = await text('#hint'), pages = steps.map(s => (s as number[])[0]!);
    await show(ask);
    await js(`(m => { m.scrollTop = m.scrollHeight; m.dispatchEvent(new Event('scroll')); m.scrollTop = 0; })(${q('#message')})`); await sleep(50);
    await press('#actions button');
    const read = await clicks();
    await show({ ...ask, message: 'коротко' });
    await press('#actions button');
    check('readOn: «Send» on a text longer than the card shows its next part, and sends only once its end was in sight; read by the wheel, or short, it sends at once',
      steps.length > 2 && steps.slice(0, -1).every(s => (s as unknown[])[2] === 0) && same((steps.at(-1) as unknown[]).slice(1), [true, 1]) && pages.slice(1, -1).every((p, i) => p > pages[i]!) && hint === T('card.readOn') && read === 1 && await clicks() === 1,
      JSON.stringify({ steps, hint, read }));
  },
  async escape() {
    await show(card(TWO, { quick: ['Дякую!'] }));
    await press('#open');
    await typeIn('#field', 'чернетка');
    await key('Escape');
    const got = [await seen('#reply'), await seen('#quick'), await seen('#open'), await value('#field')];
    await tick(10_240);
    check('escape: Escape closes the field, the text gone, «Reply» back, and the card\'s life runs again', same(got, [false, false, true, '']) && (await hidden()) === 1, JSON.stringify(got));
  },
  async quick() {
    await show(card(TWO, { quick: ['Дякую!', 'Гляну пізніше'] }));
    const closed = await seen('#quick'); // under the field only
    await press('#open');
    const shown = await js(`[...${q('#quick')}.querySelectorAll('button')].map(b => b.textContent)`);
    await js(`${q('#quick')}.querySelectorAll('button')[1].click(); 0`);
    await sleep(100);
    const got = [await value('#field'), await focused(), (await called('toast:focus')).length];
    await show(card(TWO));
    await press('#open');
    check('quick: the quick replies under the open field put theirs into it, the field keeps the keyboard; none, no row', !closed && same(shown, ['Дякую!', 'Гляну пізніше'])
      && same(got, ['Гляну пізніше', 'field', 1]) && !(await seen('#quick')), JSON.stringify({ closed, shown, got }));
  },
  async variants() {
    await show(card(TWO));
    await emit('toast:variants', { n: '7', variants: ['Так', 'Ні'] });
    await sleep(100);
    const closed = [await hint(), await value('#field')];
    await press('#open');
    const opened = await value('#field');
    await show(card(TWO));
    await press('#open');
    await emit('toast:variants', { n: '8', variants: ['чужий'] });
    await emit('toast:variants', { n: '7', variants: ['Так', 'Ні'] });
    await sleep(100);
    const into = [await value('#field'), await hint()];
    await typeIn('#field', 'моє');
    await emit('toast:variants', { n: '7', variants: ['Інше'], error: 'Не вийшло' });
    await sleep(100);
    check('variants: the variants made after the card came are ready (hint), and fill an empty open field; never over the user\'s text',
      same(closed, [[T('toast.replyReady'), false], '']) && opened === 'Так' && same(into, ['Так', [T('toast.replyReady'), false]]) && (await value('#field')) === 'моє'
      && same(await hint(), ['Не вийшло', true]), JSON.stringify({ closed, opened, into }));
  },
  async fieldPointer() { // after a quick reaction the field is only shown: a click into it takes the keyboard
    await show(card(TWO));
    await press('[data-react="yes"]');
    await sleep(100);
    const before = (await called('toast:focus')).length;
    await js(`${q('#field')}.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); 0`);
    await sleep(100);
    check('fieldPointer: a click into the field shown after a reaction takes the keyboard', before === 0 && (await called('toast:focus')).length === 1 && (await focused()) === 'field');
  },

  // ---- reactions and «⋯» ----
  async reactions() {
    await show(card(TWO, { quick: ['Дякую!'] }, { life: 4000 }));
    const glyphs = await js(`[...document.querySelectorAll('[data-react]')].map(b => [b.dataset.react, b.textContent, !!b.querySelector('img')])`);
    await press('[data-react="heart"]');
    await sleep(100);
    const got = [await js(`[...document.querySelectorAll('[data-react]')].map(b => b.checkVisibility())`), await seen('#reply'), await seen('#quick'), (await called('toast:focus')).length, await hint()];
    await tick(9990);
    const before = await hidden();
    await tick(240);
    const after = [await hidden(), await called('react:pick')];
    await show(card(TWO), { fail: ['react:pick'] });
    await press('[data-react="yes"]');
    await sleep(300);
    const failed = [await hint(), await seen('[data-react="yes"]'), await disabled('[data-react="yes"]'), await seen('#reply')];
    check('reactions: a quick one goes to Teams quietly, the three go, the field opens without the keyboard, the card stays 10 s at least; offline the glyph; a failure says so',
      same(glyphs, [['yes', '👍', false], ['heart', '❤️', false], ['laugh', '😆', false]]) && same(after, [1, [['7', 'heart', 1, true]]])
      && same(got, [[false, false, false], true, true, 0, [T('card.reacted', { emoji: '❤️' }), false]]) && before === 0
      && same(failed, [['stub: failed', true], true, false, false]), JSON.stringify({ glyphs, got, before, after, failed }));
  },
  async more() {
    await show(card(TWO, { brief: true }));
    const actions = await seen('#actions');
    await press('#more');
    const menu = await js(`[...${q('#menu')}.querySelectorAll('button')].filter(b => b.checkVisibility()).map(b => b.textContent)`);
    await js(`${q('#m-actions')}.querySelector('button').click(); 0`);
    await sleep(100);
    const clicked = await called('toast:click');
    await show(card(TWO));
    await press('#more');
    await press('#m-react');
    await tick(240);
    const react = [await called('react:open'), await hidden()];
    await show(card(TWO));
    await press('#more');
    await press('#m-later');
    await tick(240);
    const later = [await called('draft:snooze'), await hidden()];
    await show(plain({ actions: [T('act.send'), T('act.dontSend')], life: 0 }));
    const buttons = [await seen('#row'), await js(`[...${q('#actions')}.querySelectorAll('button')].map(b => b.textContent)`)];
    await js(`${q('#actions')}.querySelectorAll('button')[1].click(); 0`);
    await sleep(100);
    check('more: «⋯» holds the card\'s actions, other reactions and «later»; a card without a reply shows its actions as buttons',
      !actions && same(menu, [T('card.reactions'), '📝 Підсумок', T('card.later')]) && same(clicked, [[0, null]]) && same(react, [[['7']], 1]) && same(later, [[['7', 60]], 1])
      && same(buttons, [false, [T('act.send'), T('act.dontSend')]]) && same(await called('toast:click'), [[1, null]]), JSON.stringify({ actions, menu, clicked, react, later, buttons }));
  },
  async words() { // 2026-12-23: a letter's subject and text took no click, they are most of its card; a text to confirm is only read
    const got = [];
    for (const life of [4000, 0]) {
      await show(plain({ title: '✉ Олена Приклад', message: 'Договір на підпис\nДоброго дня!', full: true, life }));
      const cursor = await js(`getComputedStyle(${q('#message')}).cursor`);
      await press('#message');
      await sleep(100);
      got.push([cursor, (await called('toast:click')).map(c => c[0])]);
    }
    check('words: a click on a whole text opens what the card is about; on one that waits for an answer it does nothing',
      same(got, [['pointer', [-1]], ['default', []]]), JSON.stringify(got));
  },
  async close() {
    await show(card(TWO));
    const title = await js(`${q('#close')}.title`);
    await press('#close');
    await tick(240);
    check('close: ✕ (named) slides the card away, then it reports hidden; no click on the card', title === T('toast.close') && (await hidden()) === 1 && (await called('toast:click')).length === 0, title);
  },

  // ---- the window, the page ----
  async size() {
    await show(card(TWO, { agent: true }));
    const height = () => js(`${q('#card')}.offsetHeight + 32`);
    const last = async () => (await called('toast:size')).at(-1)![0];
    const first = [await last(), await height()];
    await press('#more');
    const menu = [await last(), await height(), await js(`${q('#menu')}.offsetHeight + 6`)];
    await press('#more');
    await press('#agent-more');
    const agent = [await last(), await height(), await js(`${q('#agent-menu')}.offsetHeight + 6`)];
    await press('#agent-more');
    await press('#open');
    const reply = [await last(), await height()];
    check('size: the window is asked for the card\'s height + 32, + an open menu\'s height + 6, again as the card changes',
      first[0] === first[1] && menu[0] === menu[1] + menu[2] && agent[0] === agent[1] + agent[2] && reply[0] === reply[1] && reply[1] > first[1], JSON.stringify({ first, menu, agent, reply }));
  },
  async atLoad() { // main sends the card as the page loads
    await load(undefined, { atLoad: [['toast', card(TWO)]] });
    const first = [await text('#title'), await js(`${q('#card')}.classList.contains('shown')`)];
    await load(undefined, { atLoad: [['toast', card(GROUP)]], slow: { 'i18n:get': 800 } });
    await sleep(800);
    check('atLoad: the card sent as the page loads is shown, the texts late too', same(first, ['Олена Приклад', true]) && (await text('#open')) === T('act.reply')
      && (await runs()).length === 3, JSON.stringify(first));
  },
  async next() { // a card after another in the same window: as new
    await show(card(FOUR, { brief: true, variants: ['Так'] }), { answers: { 'draft:brief': BRIEF } });
    await press('#brief');
    await press('#open');
    await emit('toast', plain({ title: 'Нове', hint: 'підказка' }));
    await sleep(300);
    const got = [await text('#title'), await seen('#sum'), await seen('#row'), await seen('#reply'), await value('#field'), await hint(), await seen('#message'), await text('#message')];
    check('next: the next card in the same window starts as new', same(got, ['Нове', false, false, false, '', ['підказка', false], true, 'Готово: три нові чати']), JSON.stringify(got));
  },
  async staleAnswer() {
    const slow = { answers: { 'draft:brief': BRIEF, 'draft:agent': 'Claude Code', 'draft:ask': ANSWER, 'draft:whole': [msg('ціле')] } };
    await show(card(FOUR, { brief: true, agent: true }), { ...slow, slow: { 'draft:brief': 600 } });
    await press('#brief');
    await emit('toast', card(TWO, {}, { title: 'Іван Петренко', hint: 'нове', reply: { ...card(TWO).reply, n: '8' } }));
    await sleep(800);
    const brief = [await seen('#sum'), await hint(), (await runs()).flatMap(r => r.texts).length];
    await show(card(TWO, { agent: true }), { ...slow, slow: { 'draft:agent': 600 } });
    await press('#agent');
    await emit('toast', card(TWO, {}, { title: 'Іван Петренко', hint: 'нове', reply: { ...card(TWO).reply, n: '8' } }));
    await sleep(800);
    const agent = await hint();
    await show(card(TWO, { brief: true }), { ...slow, slow: { 'draft:ask': 600 } });
    await press('#ask-open');
    await typeIn('#ask-field', 'Що?');
    await press('#ask-send');
    await emit('toast', card(TWO, {}, { title: 'Іван Петренко', hint: 'нове', reply: { ...card(TWO).reply, n: '8' } }));
    await sleep(800);
    const ask = [await seen('#sum'), await hint()];
    check('staleAnswer: an answer to the card before (in brief, the agent, a question) does not land on the next card',
      same(brief, [false, ['нове', false], 2]) && same(agent, ['нове', false]) && same(ask, [false, ['нове', false]]), JSON.stringify({ brief, agent, ask }));
  },
  async sample() {
    await show(SAMPLE);
    const look = [await seen('#reply'), await seen('#open'), await seen('#ai'), await hint()];
    const said = [];
    for (const sel of ['#ai', '#send', '[data-react="yes"]', '[data-react="heart"]', '[data-react="laugh"]', '#more']) { await press(sel); said.push((await hint())[0]); }
    await press('#message');
    said.push((await hint())[0]);
    await typeIn('#field', 'Привіт'); // something to send: an Enter that went through would send it
    await key('Enter');
    said.push((await hint())[0]);
    const menu = await seen('#menu');
    const invoked = [...new Set((await js('__stub.calls()')).map((c: unknown[]) => c[0]))];
    await press('#close');
    await tick(240);
    const S = (k: string) => T(`guide.sample.${k}`);
    check('sample: every button but ✕, and Enter in the field, says what it does instead of doing it; only the window\'s size is asked; ✕ closes it',
      same(look, [true, false, true, [S('hint'), false]]) && same(said, [S('ai'), S('send'), S('react'), S('react'), S('react'), S('more'), S('other'), S('send')]) && !menu
      && same(invoked, ['i18n:get', 'toast:size']) && (await hidden()) === 1, JSON.stringify({ look, said, menu, invoked }));
  },
  async text() { // Teams' texts: shown as they are, never as markup
    const evil = '<img src=x onerror="window.__pwn = 1">';
    await show(card([msg(`${evil} раз`, `<b>Олена</b>`), msg('<i>два</i>', 'Іван')], { quick: [`<b>Дякую</b>`] }, { title: `<u>Олена</u> ${evil}`, actions: [`<b>Дія</b>`] }));
    await press('#open');
    await press('#more');
    const got = [await text('#title'), (await runs()).map(r => [r.who, r.texts]), await js(`${q('#quick')}.querySelector('button').textContent`), await js(`${q('#m-actions')}.querySelector('button').textContent`)];
    await show(plain({ title: '<b>Сорока</b>', message: `${evil} <s>текст</s>`, hint: '<i>підказка</i>', actions: [evil] }));
    const plainCard = [await text('#title'), await text('#message'), (await hint())[0], await js(`${q('#actions')}.querySelector('button').textContent`)];
    const markup = await js(`document.querySelectorAll('#card b, #card i, #card u, #card s, #card img[src="x"]').length`);
    check('text: titles, messages, authors, quick replies, actions and hints from Teams are text, not markup',
      same(got, [`<u>Олена</u> ${evil}`, [['<b>Олена</b>', [`${evil} раз`]], ['Іван', ['<i>два</i>']]], '<b>Дякую</b>', '<b>Дія</b>'])
      && same(plainCard, ['<b>Сорока</b>', `${evil} <s>текст</s>`, '<i>підказка</i>', evil]) && markup === 0 && (await js('window.__pwn === undefined')),
      JSON.stringify({ got, plainCard, markup }));
  },
  async msgsKeep() {
    const three = [...FOUR, msg('І ще одне', 'Іван Петренко', '10:06')];
    await show(card(FOUR, { brief: true }), { answers: { 'draft:brief': BRIEF } });
    await press('#brief');
    await emit('toast:msgs', { n: '7', msgs: three, marks: [] });
    await sleep(150);
    const brief = [await seen('#sum'), await seen('#talk'), await text('#sum-text')];
    await press('#show-all');
    const all = (await runs()).flatMap(r => r.texts).length;
    await show(card(TWO, { brief: true }), { answers: { 'draft:ask': ANSWER } });
    await press('#ask-open');
    await typeIn('#ask-field', 'Що?');
    await key('Enter');
    await sleep(200);
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ну?')], marks: [] });
    await sleep(150);
    const answer = [await seen('#sum'), await text('#sum-text'), await seen('#continue')];
    await show(card(TWO, { variants: ['Так', 'Ні'] }), { answers: { 'draft:suggest': { variants: ['Нове'] } } });
    await press('#open'); // the first variant in the field
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ну?')], marks: ['stack'] });
    await sleep(150);
    const variant = [await value('#field'), await js(`${q('#agent')}.classList.contains('hot')`)];
    await press('#ai'); // the variants were for fewer messages: new ones, after what is in the field
    await sleep(100);
    const made = [await called('draft:suggest'), await value('#field')];
    await typeIn('#field', 'мій текст');
    await emit('toast:msgs', { n: '7', msgs: [...TWO, msg('Ну?'), msg('Алло')], marks: [] });
    await sleep(150);
    check('msgsKeep: a new message keeps the brief or the answer on screen («Show them all» has it) and the field\'s text; ✨ makes new variants after it',
      same(brief, [true, false, BRIEF.text]) && all === 5 && same(answer, [true, ANSWER.text, true]) && same(variant, ['Так', true])
      && same(made, [[['7', 'Так']], 'Нове']) && (await value('#field')) === 'мій текст', JSON.stringify({ brief, all, answer, variant, made }));
  },
};
});
