// The message card's states for shots.cjs, 392 px wide (src/toast.ts CARD). The card is what main sends (src/toast.ts toast()),
// sent by the stand-in once the page has loaded, with the app's own icon; the card sits at the bottom of its window, a menu
// above it. A state's act clicks as the user would; a field's caret is hidden, so a blink never tells two runs apart.
const path = require('path');
const { T } = require('./stub-main.cjs');

const icon = `data:image/png;base64,${require(path.join(__dirname, '..', '..', 'dist', 'icon.js')).png(72).toString('base64')}`;
const msg = (text, who, time = '10:05') => ({ text, time, ...(who ? { who } : {}) });
const card = (msgs, reply = {}, over = {}) => ({ title: 'Олена Приклад', message: msgs.at(-1)?.text ?? '', tone: 'accent', actions: ['📝 Підсумок'], icon, life: 0,
  closeLabel: T('toast.close'), reply: { n: '7', variants: [], ai: true, quick: [], msgs, brief: false, agent: false, marks: [], ...reply }, ...over });
const TWO = [msg('Привіт!', undefined, '10:01'), msg('Глянеш задачу до обіду? Там лише питання по датах релізу.', undefined, '10:02')];
const GROUP = [msg('Хто бере реліз?', 'Андрій Коваль', '09:58'), msg('Я можу', 'Олена Приклад', '10:00'), msg('Але після обіду, зранку в мене дзвінки', 'Олена Приклад', '10:01'),
  msg('Добре, тоді о 14:00 @Сорока, підключишся?', 'Іван Петренко', '10:03'), msg('Домовились', 'Андрій Коваль', '10:04')];
GROUP[3].me = true;
const at = (toast, over = {}) => ({ atLoad: [['toast', toast]], ...over });
const caret = `document.head.append(Object.assign(document.createElement('style'), { textContent: 'input { caret-color: transparent !important; }' }))`;
const click = sel => `document.querySelector(${JSON.stringify(sel)}).click()`;
const type = (sel, text) => `(f => { f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input')); })(document.querySelector(${JSON.stringify(sel)}))`;
const later = (ms, code) => `setTimeout(() => { ${code}; }, ${ms})`; // after what an earlier click waits for

module.exports = {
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
    morning: { over: at({ title: T('toast.morning', { n: 3 }), message: ['Олена Приклад · 2 повідомл.', 'Команда продажу · 9 повідомл.', 'Іван Петренко · 1 повідомл.'].join('\n'),
      tone: 'accent', full: true, actions: [], icon, life: 0, closeLabel: T('toast.close') }) },
    one: { over: at(card([msg('Привіт! Глянеш задачу до обіду?')], { brief: true }, { hint: T('toast.replyReady') })) },
    run: { over: at(card(TWO, { brief: true, agent: true })) },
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
    error: { over: at(card(TWO), { fail: ['draft:send'] }), act: `${caret}; ${click('#open')}; ${later(150, `${type('#field', 'Гляну о 14:00')}; ${click('#send')}`)}` },
    channel: { over: at({ title: 'Загальний · 2 згадки', message: '', actions: ['📝 Підсумок'], icon, life: 0, closeLabel: T('toast.close'),
      stack: { key: 'chan:Загальний', msgs: [msg('@Сорока глянь реліз', 'Андрій Коваль', '09:40'), msg('@Сорока і тест теж', 'Іван Петренко', '09:52')] } }) },
  },
};
