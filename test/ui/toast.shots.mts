// The message card's states for shots.mts, 392 px wide (src/toast.ts CARD). The card is what main sends (src/toast.ts toast()),
// sent by the stand-in once the page has loaded, with the app's own icon; the card sits at the bottom of its window, a menu
// above it. A state's act clicks as the user would; a field's caret is hidden, so a blink never tells two runs apart.
import type { Spec } from './shots.mts';
import { createRequire } from 'module';
import path from 'path';
import { T } from './stub-main.mts';
import { lit } from './lib.mts';

const icon = `data:image/png;base64,${(createRequire(import.meta.url)(path.join(import.meta.dirname, '..', '..', 'dist', 'icon.js')) as { png(size: number): Buffer }).png(72).toString('base64')}`;
// a message on the card as main sends it (src/shared/drafts.ts Msg)
type Msg = { who?: string; text: string; time: string; me?: boolean };
const msg = (text: string, who?: string, time = '10:05'): Msg => ({ text, time, ...(who ? { who } : {}) });
const card = (msgs: Msg[], reply = {}, over = {}) => ({ title: 'Олена Приклад', message: msgs.at(-1)?.text ?? '', tone: 'accent', actions: ['📝 Підсумок'], icon, life: 0,
  closeLabel: T('toast.close'), reply: { n: '7', variants: [], ai: true, quick: [], msgs, brief: false, agent: false, marks: [], ...reply }, ...over });
const TWO = [msg('Привіт!', undefined, '10:01'), msg('Глянеш задачу до обіду? Там лише питання по датах релізу.', undefined, '10:02')];
const GROUP = [msg('Хто бере реліз?', 'Андрій Коваль', '09:58'), msg('Я можу', 'Олена Приклад', '10:00'), msg('Але після обіду, зранку в мене дзвінки', 'Олена Приклад', '10:01'),
  msg('Добре, тоді о 14:00 @Сорока, підключишся?', 'Іван Петренко', '10:03'), msg('Домовились', 'Андрій Коваль', '10:04')];
GROUP[3].me = true;
const agentCard = (title: string, message: string) => ({ title, message, tone: 'accent', full: true, sends: true, actions: [T('act.send'), T('drafts.reject')], icon, life: 0, closeLabel: T('toast.close') });
const THREAD = 'Команда · Загальний · відповідь у гілку', ASKED = '↩ Олена Приклад: Чому в чеку повернення ціна 0 грн?';
const ITSELF = `${T('take.head', { branch: T('take.branch', { branch: 'master' }) })}\nУ чеку стара ціна: він створений ще до зміни цін, а повернення бере суму саме з чека. Новий чек порахує правильно.`;
const at = (toast: object, over = {}) => ({ atLoad: [['toast', toast]], ...over });
const caret = `document.head.append(Object.assign(document.createElement('style'), { textContent: 'input { caret-color: transparent !important; }' }))`;
const click = (sel: string) => `document.querySelector(${lit(sel)}).click()`;
const type = (sel: string, text: string) => `(f => { f.value = ${lit(text)}; f.dispatchEvent(new Event('input')); })(document.querySelector(${lit(sel)}))`;
const later = (ms: number, code: string) => `setTimeout(() => { ${code}; }, ${ms})`; // after what an earlier click waits for

export default {
  widths: [392],
  height: 560,
  ready: `!!document.querySelector('.card.shown')`,
  states: {
    plain: { over: at({ title: 'Сорока', message: 'Готово: три нові чати й одна згадка в каналі «Загальний».', actions: [], icon, life: 0, closeLabel: T('toast.close') }) },
    missed: { over: at({ title: `${T('toast.missed')}: Олена Приклад`, message: '14:19, 14:25', tone: 'accent', actions: [T('act.openChat')], icon, life: 0, closeLabel: T('toast.close') }) },
    askReacted: { over: at({ title: 'Олена Приклад 😮', message: T('ask.reacted', { question: 'Коли реліз 2.4 — у четвер чи в п’ятницю?' }), tone: 'accent', actions: [T('act.openTeams')], icon, life: 0, closeLabel: T('toast.close') }) },
    hushed: { over: at({ title: T('toast.hushed', { n: 3 }), message: 'Олена Приклад, Реліз 2.4, Іван Петренко', tone: 'accent', actions: [`📝 ${T('act.summary')}`], icon, life: 0, closeLabel: T('toast.close') }) },
    confirm: { over: at({ title: T('toast.claudeSends', { title: 'Олена Приклад' }), message: 'Привіт!\nГляну задачу після обіду\nі напишу.', tone: 'accent', full: true,
      actions: [T('act.send'), T('act.dontSend')], icon, life: 0, closeLabel: T('toast.close') }) },
    // an agent's reply waiting for the user, sent right there (src/drafts.ts agentCard): with files, long, and a question to a colleague
    agentFiles: { over: at(agentCard(T('toast.agentSuggests', { project: 'Soroka' }), 'Олена Приклад\n🤖 Привіт! Ось звіт за тиждень і таблиця до нього.\n\n📎 звіт-тижня.pdf · 1,2 МБ\nC:\\Робота\\Звіти\\звіт-тижня.pdf\n📎 таблиця.xlsx · 48 КБ\nC:\\Робота\\Звіти\\таблиця.xlsx')) },
    agentLong: { over: at(agentCard(T('toast.claudeSuggests'), `Команда · Загальний, гілка\n↩ Чому ціна 0 грн?\n🤖 ${'Чек створений ще до зміни цін, тому в ньому стара сума. Нові чеки рахуються вже з новою ціною. '.repeat(12)}`)) },
    // what Soroka looked into by itself (src/drafts.ts takeLines): an answer, more to a colleague's, a personal message's, one that did not go by itself, none
    taken: { over: at(agentCard(T('toast.claudeSuggests'), `${THREAD}\n${ASKED}\nДивився: kasa/returns/price.ts:42 (master)\n\n🤖 У чеку стара ціна: він створений ще до зміни цін, а повернення бере суму саме з чека. Новий чек порахує правильно.`)) },
    takenAdds: { over: at(agentCard(T('take.adds'), `${THREAD}\n${ASKED}\nУже відповіли: Марко Тест (10:12)\n👀 «Взяв у роботу» написано о 10:07\nДивився: kasa/returns/price.ts:42, kasa/checks/create.ts:118 (master)\nНе бачив картинок: 1\n\n🤖 Додам: те саме буде й у чеках, створених 28.12 до обіду, їх теж треба створити заново.`)) },
    takenChat: { over: at(agentCard(T('toast.claudeSuggests'), 'Особистий чат: Олена Приклад\n↩ Підкажи, де в нас рахується сума повернення?\nДивився: kasa/returns/sum.ts:15 (master)\n\n🤖 У модулі повернень: сума береться з чека, а не з поточної ціни.')) },
    takenHeld: { over: at(agentCard(T('toast.claudeSuggests'), `${THREAD}\n${ASKED}\n👀 «Взяв у роботу» написано о 10:07\nДивився: kasa/returns/price.ts:42 (master)\n${T('take.promise')}\n\n🤖 Так, завтра до обіду виправимо.`)) },
    takenNone: { over: at({ ...agentCard(T('take.none'), `${THREAD}\n↩ Петро Тест: Каса 3 не бачить термінал після оновлення\n👀 «Взяв у роботу» написано о 14:21, відповідь за вами`), sends: false, actions: [T('card.agent'), T('drafts.reject')] }) },
    takenHidden: { over: at({ ...agentCard(T('take.password'), `${THREAD}\n${ASKED}\nДивився: kasa/db/connect.ts:9 (master)`), sends: false, actions: [T('card.agent'), T('drafts.reject')] }) },
    // where Soroka answers by itself (src/drafts.ts minuteCard, sendTaken): the minute before, in a thread and in a group chat, and after it
    takenMinute: { over: at({ ...agentCard(T('take.inThread', { left: '{left}' }), `${THREAD}\n${ASKED}\n👀 «Взяв у роботу» написано о 10:07\n\n${ITSELF}`), until: null, actions: [T('act.sendNow'), T('act.dontSend')] }) },
    takenMinuteChat: { over: at({ ...agentCard(T('take.inChat', { left: '{left}' }), `Груповий чат: Команда проєкту\n${ASKED}\n👀 «Взяв у роботу» написано о 10:07\n\n${ITSELF}`), until: null, actions: [T('act.sendNow'), T('act.dontSend')] }) },
    takenSent: { over: at({ title: T('toast.sent'), message: `${THREAD}\n${ITSELF}`, tone: 'accent', full: true, actions: [], icon, life: 0, closeLabel: T('toast.close') }) },
    agentAsks: { over: at(agentCard(T('toast.agentAsks', { project: 'Soroka' }), 'Олена Приклад\n🤖 Коли реліз 2.4 — у четвер чи в пʼятницю?')) },
    // an agent's reply the user told it to send: it went (2026-12-26)
    agentSent: { over: at({ title: T('toast.agentSentTo', { title: 'Команда · Загальний' }), message: '🤖 Привіт! Ціна 0 грн там через старий чек: він створений ще до зміни цін, тому сума не підтягнулась. З новими чеками все гаразд.',
      full: true, actions: [], icon, life: 10_000, closeLabel: T('toast.close') }) },
    morning: { over: at({ title: T('toast.morning', { n: 3 }), message: ['Олена Приклад · 2 повідомл.', 'Команда продажу · 9 повідомл.', 'Іван Петренко · 1 повідомл.'].join('\n'),
      tone: 'accent', full: true, actions: [], icon, life: 0, closeLabel: T('toast.close') }) },
    letter: { over: at({ title: '✉ Олена Приклад', message: 'Договір на підпис\nДоброго дня! Надсилаю договір, гляньте, будь ласка, до пʼятниці.', tone: 'accent', full: true,
      actions: [T('mail.box')], icon, life: 0, closeLabel: T('toast.close') }) },
    one: { over: at(card([msg('Привіт! Глянеш задачу до обіду?')], { brief: true }, { hint: T('toast.replyReady') })) },
    run: { over: at(card(TWO, { brief: true, agent: true })) },
    // a message after an agent's question in its chat (watcher.ts announce, 2026-12-21): the hint says so
    agentAnswer: { over: at(card([msg('Так, деплой у пʼятницю, після 18:00.')], { agent: true }, { hint: T('card.agentQuestion', { project: 'Soroka' }) })) },
    group: { over: at(card(GROUP.slice(2), { agent: true, marks: ['ray'] })) },
    earlier: { over: at(card(GROUP, { brief: true })) },
    all: { over: at(card(GROUP, { brief: true })), act: click('#talk > .link') },
    marked: { over: at(card([msg('Дякую, отримала!')], { noAnswer: true })) },
    cut: { over: at(card([msg('Подивись, будь ласка, задачу з датами релізу і скажи, чи встигаємо ми до п’ятниці…'), msg('ок')])) },
    brief: { over: at(card(GROUP.slice(0, 4), { brief: true }), { answers: { 'draft:brief': { text: 'Олена бере реліз після обіду, Іван пропонує 14:00 і кличе вас.', msgs: GROUP.slice(0, 4) } } }),
      act: click('#brief') },
    answer: { over: at(card(TWO, { brief: true }), { answers: { 'draft:ask': { text: 'Від вас чекають, що ви глянете задачу до обіду.', msgs: TWO } } }),
      act: `${caret}; ${click('#ask-open')}; ${later(150, `${type('#ask-field', 'Що від мене хочуть?')}; ${click('#ask-send')}`)}` },
    reply: { over: at(card(TWO, { variants: ['Так, гляну до обіду', 'Гляну після обіду'], quick: ['Дякую!', 'Гляну пізніше', 'Ок'] })), act: `${caret}; ${click('#open')}` },
    reacted: { over: at(card(TWO, { quick: ['Дякую!'] })), act: `${caret}; ${click('[data-react="yes"]')}` },
    more: { over: at(card([msg('Привіт! Глянеш задачу до обіду?')], { brief: true })), act: click('#more') },
    agent: { over: at(card(TWO, { agent: true, marks: ['stack'] })), act: click('#agent-more') },
    sample: { over: at({ title: T('guide.sample.title'), message: T('guide.sample.text'), hint: T('guide.sample.hint'), sample: true, actions: [], icon, life: 0,
      closeLabel: T('toast.close'), reply: { n: 'sample', variants: [], ai: true, quick: [], msgs: [msg(T('guide.sample.text'))], brief: true, agent: false, marks: [] } }), act: click('#ai') },
    // a message going out: from the reply's field, from the card that asks about an agent's
    sending: { over: at(card(TWO), { slow: { 'draft:send': 5000 } }), act: `${caret}; ${click('#open')}; ${later(150, `${type('#field', 'Гляну о 14:00')}; ${click('#send')}`)}` },
    confirmSending: { over: at({ title: T('toast.claudeSends', { title: 'Олена Приклад' }), message: '🤖 Каси оновлено, перевірте, будь ласка, повернення.', tone: 'accent', full: true, sends: true,
      actions: [T('act.send'), T('act.dontSend')], icon, life: 0, closeLabel: T('toast.close') }), act: click('#actions button') },
    error: { over: at(card(TWO), { fail: ['draft:send'] }), act: `${caret}; ${click('#open')}; ${later(150, `${type('#field', 'Гляну о 14:00')}; ${click('#send')}`)}` },
    channel: { over: at({ title: 'Загальний · 2 згадки', message: '', actions: ['📝 Підсумок'], icon, life: 0, closeLabel: T('toast.close'),
      stack: { key: 'chan:Загальний', msgs: [msg('@Сорока глянь реліз', 'Андрій Коваль', '09:40'), msg('@Сорока і тест теж', 'Іван Петренко', '09:52')] } }) },
  },
} satisfies Spec;
