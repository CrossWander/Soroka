// electron test/ui/signin.mts [page.html]: the sign-in card against a stand-in of the app (lib.mts), the built page by default.
// Main sends the card its state as it loads and on every change (the signin event): the checks send it as atLoad or by emit.
// The card is the page's .card; its title is .title, its text the div after it; buttons by their visible text.
import { run } from './lib.mts';

// ready: the texts are in. The card itself comes with the first state, so it cannot be waited for here.
run('dist/ui/signin/index.html', `document.documentElement.lang === 'uk'`, ({ T, sleep, js, load, click, called, emit, check }) => {
const STATES = {
  ask: { title: 'signin.title', text: 'signin.why', buttons: ['act.signIn', 'signin.later'], tip: true },
  wait: { title: 'signin.wait', text: 'signin.waitText', buttons: ['signin.show'], tip: true },
  done: { title: 'signin.done', text: 'signin.doneText', buttons: [], tip: false },
};
const at = (state: string) => ({ atLoad: [['signin', state]] });
const visible = (selector: string) => js(`(e => !!e && e.checkVisibility())(document.querySelector(${JSON.stringify(selector)}))`);
const text = (selector: string) => js(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
const height = () => js(`document.querySelector('.card').offsetHeight`);
const classes = () => js(`[...document.querySelector('.card').classList].join(' ')`);

return {
  async states() {
    for (const [state, want] of Object.entries(STATES)) {
      await load(undefined, at(state));
      // up on the frame after its size was sent: read sooner, one run in three saw it still down
      await js(`new Promise(up => { setTimeout(up, 2000); const look = () => (document.querySelector('.card.shown') ? up() : requestAnimationFrame(look)); look(); })`);
      const got = {
        title: await text('.title'), text: await text('.title + div'),
        buttons: await js(`[...document.querySelectorAll('.actions button')].filter(b => b.checkVisibility()).map(b => b.textContent)`),
        tip: await visible('.tip') && await text('.tip'), close: await visible('.close'),
        icon: await js(`document.querySelector('.badge use').getAttribute('href')`), card: await classes(),
      };
      const expected = { title: T(want.title), text: T(want.text), buttons: want.buttons.map(k => T(k)), tip: want.tip && T('signin.tip'), close: want.tip,
        icon: `#i-${state}`, card: `card ${state} shown` };
      check(`states: ${state} shows its title, text, buttons, tip and ✕`, JSON.stringify(got) === JSON.stringify(expected), JSON.stringify(got));
    }
  },
  async buttons() {
    const clicked = [];
    for (const [state, label] of [['ask', T('act.signIn')], ['ask', T('signin.later')], ['wait', T('signin.show')]]) {
      await load(undefined, at(state));
      await click(label);
      clicked.push((await called('signin:act')).map(a => a[0]));
    }
    await load(undefined, at('ask'));
    await js(`document.querySelector('.close').click()`);
    clicked.push((await called('signin:act')).map(a => a[0]));
    check('buttons: Sign in → go, Later → later, Show → show, ✕ → later', JSON.stringify(clicked) === '[["go"],["later"],["show"],["later"]]', JSON.stringify(clicked));
  },
  async actFails() { // main did not answer: the click is not an unhandled error
    await load(undefined, { ...at('ask'), fail: ['signin:act'] });
    await js(`addEventListener('unhandledrejection', () => { window.__rejected = true; })`);
    await click(T('act.signIn'));
    await sleep(300);
    check('actFails: a failed signin:act is not an unhandled error', (await called('signin:act')).length === 1 && !(await js(`!!window.__rejected`)));
  },
  async size() {
    await load(undefined, at('ask'));
    const heights = [await height()];
    for (const state of ['wait', 'done', 'done']) { // the same state again measures again
      await emit('signin', state);
      await sleep(200);
      heights.push(await height());
    }
    const sent = (await called('signin:size')).map(a => a[0]);
    check('size: every state, the same one again too, sends the card\'s height + 32', JSON.stringify(sent) === JSON.stringify(heights.map(h => h + 32)) && new Set(heights).size > 1, JSON.stringify({ sent, heights }));
  },
  async slides() { // the window is sized and shown by main's answer to signin:size: the card slides up after it, once
    await load(undefined, { ...at('ask'), slow: { 'signin:size': 1500 } });
    const before = await classes();
    await sleep(1600);
    await js(`(() => { const c = document.querySelector('.card'); window.__seen = []; new MutationObserver(() => __seen.push(c.className)).observe(c, { attributes: true, attributeFilter: ['class'] }); })()`);
    await emit('signin', 'wait');
    await emit('signin', 'done');
    await sleep(2200);
    const seen = await js(`__seen`);
    check('slides: the card is not up before main sized the window; the next states keep it up', before === 'card ask' && (await classes()) === 'card done shown'
      && seen.length > 0 && seen.every((c: string) => c.split(' ').includes('shown')), JSON.stringify({ before, seen }));
  },
  async atLoad() { // the app shows the last state it got as the page loaded
    await load(undefined, { atLoad: [['signin', 'ask'], ['signin', 'wait']] });
    check('atLoad: the state main sent as the page loaded shows, the last of them', await text('.title') === T('signin.wait'));
  },
  async atLoadEarly() { // before the texts are in: the old page listened only after them
    if (process.argv[2]) return console.log('SKIP atLoadEarly: the old page misses an event that comes before its texts');
    await load(undefined, { ...at('wait'), slow: { 'i18n:get': 800 } });
    await sleep(1200);
    check('atLoadEarly: a state that comes before the texts shows once they are in', await text('.title') === T('signin.wait') && (await called('signin:size')).length === 1);
  },
  async ignores() { // no card, or a state it does not know: nothing changes
    await load(undefined, at('ask'));
    await emit('signin', '');
    await emit('signin', 'nope');
    await sleep(200);
    check('ignores: an empty or unknown state changes nothing', await text('.title') === T('signin.title') && (await called('signin:size')).length === 1);
  },
};
});
