// electron test/ui/guide.mts [page.html]: the first-run guide against a stand-in of the app (lib.mts), the built page by
// default. The switches and the Jira field by their aria-label, buttons by their visible text; guide:get from the overrides.
import { run } from './lib.mts';

const GUIDE = { ai: { ready: true, name: 'Claude Code' }, aiOff: false, jiraUrl: 'https://jira.example.com', quietFrom: '', quietTo: '', remindAfter: '240', digestAt: '' };
const NO_AI = { ai: { ready: false, name: '' } };
const guide = (g: object = {}) => ({ answers: { 'guide:get': { ...GUIDE, ...g } } });

run('dist/ui/guide/index.html', `document.documentElement.classList.contains('ready') && !!document.getElementById('title')?.textContent`, ({ T, sleep, js, load, shown, called, emit, typeIn, key, check }) => {
const field = (label: string) => `document.querySelector('input[aria-label="${label}"]')`;
const SW = { ai: field(T('guide.ai')), jira: field(T('guide.jira')), quiet: field(T('set.quiet')), remind: field(T('guide.remind')), digest: field(T('set.digest')) };
const PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')}`;
// the picture on screen and loaded: a picture the page's CSP blocks is there, with no size
const loaded = (sel: string) => `(i => !!i && i.checkVisibility() && i.complete && i.naturalWidth > 0)(document.querySelector(${JSON.stringify(sel)}))`;
const URL = field(T('guide.jiraUrl'));
// the visible button with that text («Далі» is two buttons, one of them hidden)
const press = async (text: string) => { await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)} && b.checkVisibility()).click()`); await sleep(100); };
// the step on screen: its title, «Сорока · n з N», the dots (1: this one), the focused button
const at = () => js(`[document.getElementById('title').textContent, document.querySelector('.head span').textContent,
  [...document.querySelectorAll('.dots span')].map(d => d.classList.contains('on') ? 1 : 0).join(''), document.activeElement?.textContent.trim()]`);
const step = (n: number, i: number, total: number, main: string) => [T(`guide.s${n}.title`), T('guide.of', { n: i, total }), [...Array(total)].map((_, k) => (k === i - 1 ? 1 : 0)).join(''), main];
const walk = async () => { const seen = [await at()]; while (seen.length < 4 && seen.at(-1)[0] !== T('guide.s4.title')) { await press(T('guide.next')); seen.push(await at()); } return seen; };
const answer = (g?: object) => js(`__stub.set('answers', ${JSON.stringify(guide(g).answers)})`); // what guide:get answers from now on
const status = () => js(`(s => [s.textContent, s.classList.contains('warn')])(document.getElementById('status'))`);
const closes = async () => (await called('guide:close')).map(a => a[0] ?? null);

return {
  async steps() {
    await load(undefined, guide());
    const ai = await walk();
    await load(undefined, guide(NO_AI));
    const none = await walk();
    await load(undefined, guide({ aiOff: true }));
    const off = await walk();
    const want = [step(1, 1, 4, T('guide.next')), step(2, 2, 4, T('guide.next')), step(3, 3, 4, T('guide.s3.show')), step(4, 4, 4, T('toast.close'))];
    const short = [step(1, 1, 3, T('guide.next')), step(2, 2, 3, T('guide.next')), step(4, 3, 3, T('toast.close'))];
    check('steps: 1→2→3→4 with an AI on and ready, 1→2→4 without one or with the AI off; the count, the dots, the main button focused',
      JSON.stringify([ai, none, off]) === JSON.stringify([want, short, short]), JSON.stringify([ai, none, off]));
  },
  async icon() {
    await load(undefined, guide(), { icon: PIC });
    check("icon: the app's icon in the head, loaded", await js(`${loaded('.head img')} && document.querySelector('.head img').getAttribute('src') === ${JSON.stringify(PIC)}`));
  },
  async at() {
    const got = [];
    for (const [n, g] of [['3', {}], ['3', NO_AI], ['2', {}], ['4', {}], ['7', {}]] as const) { await load(n, guide(g)); got.push((await at())[0]); }
    check('at: ?at= starts at that step; step 3 without an AI is the last one; an unknown step is the first',
      JSON.stringify(got) === JSON.stringify([3, 4, 2, 4, 1].map(n => T(`guide.s${n}.title`))), JSON.stringify(got));
  },
  async notes() {
    await load('2', guide());
    const found = [await shown(`● ${T('guide.aiFound', { name: 'Claude Code' })}`), await shown(T('guide.aiHow')), await shown(T('guide.quietNote', { from: '19:00', to: '09:00' })),
      await shown(T('guide.remindNote', { when: T('set.remind240') })), await shown(T('guide.digestNote', { at: '09:00' }))];
    await load('2', guide({ ...NO_AI, quietFrom: '22:00', quietTo: '07:00', digestAt: '20:00' }));
    const none = [await shown(T('guide.aiNone')), await shown(T('guide.aiHow')), await shown(T('guide.quietNote', { from: '22:00', to: '07:00' })), await shown(T('guide.digestNote', { at: '20:00' }))];
    await load('2', guide({ ...NO_AI, aiOff: true }));
    const off = [await js(`document.querySelector('.found').textContent`), await shown(T('guide.aiHow'))];
    const states = await js(`[${Object.values(SW).join(', ')}].map(e => e.checked)`);
    check('notes: the AI found or «how to connect», nothing with the AI off; the switches and notes as the settings are',
      JSON.stringify([found, none, off, states]) === JSON.stringify([[true, false, true, true, true], [true, true, true, true], ['', false], [false, true, false, true, false]]),
      JSON.stringify([found, none, off, states]));
  },
  async switches() {
    await load('2', guide({ aiOff: true, remindAfter: '' }));
    for (const k of ['ai', 'quiet', 'remind', 'digest'] as const) { await js(`${SW[k]}.click()`); await sleep(300); }
    const on = await called('settings:set');
    const saved = await status();
    await load('2', guide({ quietFrom: '19:00', quietTo: '09:00', digestAt: '09:00' }));
    for (const k of ['ai', 'quiet', 'remind', 'digest'] as const) { await js(`${SW[k]}.click()`); await sleep(300); }
    const off = await called('settings:set');
    const want = [[[{ aiOff: false }], [{ quietFrom: '19:00', quietTo: '09:00' }], [{ remindAfter: '240' }], [{ digestAt: '09:00' }]],
      [[{ aiOff: true }], [{ quietFrom: '', quietTo: '' }], [{ remindAfter: '' }], [{ digestAt: '' }]]];
    check('switches: each saves its patch (the AI, quiet hours 19:00–09:00, the reminder after 240, the morning card at 09:00); «Saved»',
      JSON.stringify([on, off]) === JSON.stringify(want) && JSON.stringify(saved) === JSON.stringify([T('set.saved'), false]), JSON.stringify([on, off, saved]));
  },
  async jiraNoAddress() {
    await load('2', guide({ jiraUrl: '' }));
    const login = await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(T('guide.jiraLogin'))}).disabled`);
    await js(`${SW.jira}.click()`);
    await sleep(200);
    const [on, focus] = await js(`[${SW.jira}.checked, document.activeElement === ${URL}]`);
    check('jiraNoAddress: the switch on without an address focuses the field and stays off; «Sign in» off',
      !on && focus && login && (await called('settings:set')).length === 0, JSON.stringify({ on, focus, login }));
  },
  async jiraAddress() {
    await load('2', guide({ jiraUrl: '' }));
    await typeIn('input[type="url"]', 'https://jira.acme.test');
    await answer({ jiraUrl: 'https://jira.acme.test' });
    await key('Enter'); // leaves the field: saved on change
    await sleep(300);
    const after = await js(`[${SW.jira}.checked, ${URL}.value, document.activeElement === ${URL}]`);
    const saved = await status();
    await press(T('guide.jiraLogin'));
    await answer({ jiraUrl: '' });
    await js(`${SW.jira}.click()`);
    await sleep(300);
    const off = await js(`[${SW.jira}.checked, ${URL}.value]`);
    const sets = await called('settings:set');
    check('jiraAddress: Enter saves the address, the switch on; «Sign in» asks; the switch off clears it',
      JSON.stringify([after, saved, off, sets]) === JSON.stringify([[true, 'https://jira.acme.test', false], [T('set.saved'), false], [false, ''], [[{ jiraUrl: 'https://jira.acme.test' }], [{ jiraUrl: '' }]]])
      && (await called('jira:login')).length === 1, JSON.stringify([after, saved, off, sets]));
  },
  async saveFails() {
    await load('2', { ...guide(), fail: ['settings:set'] });
    await js(`${SW.quiet}.click()`);
    await sleep(400);
    const sw = [await js(`${SW.quiet}.checked`), await status()];
    await typeIn('input[type="url"]', 'https://new.example');
    await js(`document.activeElement.blur()`);
    await sleep(400);
    const url = await js(`[${URL}.getAttribute('aria-invalid'), ${URL}.value, ${SW.jira}.checked]`);
    const error = [T('set.error', { text: 'stub: failed' }), true];
    check('saveFails: a switch goes back to the stored value, the field turns red keeping its text, the error in the status line',
      JSON.stringify([sw, url]) === JSON.stringify([[false, error], ['true', 'https://new.example', true]]), JSON.stringify([sw, url]));
  },
  async close() {
    await load(undefined, guide());
    await js(`document.querySelector('[title="${T('toast.close')}"]').click()`);
    await press(T('guide.skip'));
    await key('Escape');
    const first = await closes();
    await load('4', guide());
    await press(T('guide.settings'));
    await press(T('toast.close'));
    const last = await closes();
    await load('2', guide(NO_AI));
    await press(T('guide.aiHow'));
    const how = await closes();
    await load('3', guide());
    await press(T('guide.s3.show'));
    const where = (await called('guide:where')).length;
    check('close: ✕, «Skip» and Esc close; «Settings» and «how to connect» open the settings in its place; «Show me» shows where',
      JSON.stringify([first, last, how, where]) === JSON.stringify([[null, null, null], ['settings', null], ['ai'], 1]), JSON.stringify([first, last, how, where]));
  },
  async refresh() {
    await load('2', guide(NO_AI));
    await answer({ ai: { ready: true, name: 'Codex' } });
    await sleep(3300); // the 3 s refresh
    check('refresh: an AI found meanwhile shows', await shown(`● ${T('guide.aiFound', { name: 'Codex' })}`) && !(await shown(T('guide.aiHow'))));
  },
  async framed() {
    await load(undefined, guide());
    await emit('frame', { top: 48, right: 138 });
    await sleep(100);
    const got = await js(`[document.documentElement.classList.contains('framed'), getComputedStyle(document.querySelector('.dim')).top, getComputedStyle(document.body, '::before').appRegion]`);
    check('framed: a band at the window\'s top moves the window, the dimmed page under it', JSON.stringify(got) === '[true,"48px","drag"]', JSON.stringify(got));
  },
};
});
