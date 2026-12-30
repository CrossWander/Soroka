// electron test/ui/mini.mts [page.html]: the call's compact window against a stand-in of the app (lib.mts), the built page by
// default. What main sends each second is the `mini` event; the page's clock stands still (Date.now fixed in the page), so the
// time on the card is known. Buttons are found by their title or their text, the card's lines by their classes.
import { run, lit } from './lib.mts';

run('dist/ui/mini/index.html', `!!document.querySelector('button')`, ({ T, sleep, js, load, called, emit, check }) => {
const SINCE = 1_800_000_000_000;
const view = (over = {}) => ({ mic: true, video: true, hand: false, count: 3, speaker: '', people: [], title: 'Планування спринту', since: SINCE, folded: false, tucked: '', others: false, share: null, ...over });
// `s` seconds into the call, then the call as main sends it (the first one sets the clock's start and whether it is folded)
const send = async (over?: object, s = 754) => { await js(`Date.now = () => ${SINCE + s * 1000}; 0`); await emit('mini', view(over)); await sleep(100); };
// a button on screen, by its title or its text
const btn = (label: string) => `[...document.querySelectorAll('button')].find(b => b.checkVisibility() && (b.title === ${JSON.stringify(label)} || b.textContent.trim() === ${JSON.stringify(label)}))`;
const press = (label: string) => js(`${btn(label)}.click()`);
const read = () => js(`(() => { const q = s => document.querySelector(s), who = q('.name > span:last-child');
  return { kind: q('.kind').textContent, kindTitle: q('.kind').title, who: who.textContent, whoTitle: who.title, dots: q('.dots').checkVisibility(), avatar: q('.avatar').textContent,
    speaking: q('.card').classList.contains('speaking') }; })()`);
const box = () => js(`(r => [Math.ceil(r.width), Math.ceil(r.height)])(document.getElementById('box').getBoundingClientRect())`);
const shown = () => js(`({ card: document.querySelector('.card').checkVisibility(), bar: document.querySelector('.bar').checkVisibility() })`);
// the visible tab against the shown card or bar: [its left - theirs, their right - its right, its height - theirs], or null
const tabAt = (form: string) => js(`(() => { const t = [...document.querySelectorAll('button.tab')].find(b => b.checkVisibility()), f = document.querySelector(${lit(form)}).getBoundingClientRect();
  if (!t) return null; const r = t.getBoundingClientRect(); return [Math.round(r.left - f.left), Math.round(f.right - r.right), Math.round(r.height - f.height)]; })()`);
const sizes = async () => (await called('mini:size')).map(a => a.join('x'));

return {
  async speaking() {
    await load();
    await send({ speaker: 'Олена Приклад' });
    const r = await read();
    check('speaking: the first line «meeting · people · clock», the second who speaks, with the dots',
      r.kind === 'Планування спринту · 3 учасники · 12:34' && r.kindTitle === r.kind && r.who === 'Олена Приклад' && r.whoTitle === r.who && r.dots && r.speaking, JSON.stringify(r));
  },
  async quiet() {
    await load();
    await send({});
    const r = await read();
    check('quiet: nobody speaking: the meeting on the second line, without it on the first, no dots', r.kind === '3 учасники · 12:34' && r.who === 'Планування спринту'
      && r.whoTitle === r.who && !r.dots && !r.speaking, JSON.stringify(r));
  },
  async people() {
    await load();
    const got = [];
    for (const count of [1, 2, 5, 21, 0]) { await send({ count }); got.push((await read()).kind); }
    check('people: the number in the language\'s plural form, left out at 0', JSON.stringify(got) === JSON.stringify(['1 учасник · 12:34', '2 учасники · 12:34', '5 учасників · 12:34', '21 учасник · 12:34', '12:34']), JSON.stringify(got));
  },
  async clock() {
    await load();
    const got = [];
    for (const s of [5, 754, 3725]) { await send({ count: 0 }, s); got.push((await read()).kind); }
    check('clock: minutes and seconds, hours when there are some', JSON.stringify(got) === JSON.stringify(['0:05', '12:34', '1:02:05']), JSON.stringify(got));
  },
  async clockRuns() { // the page's own time: a second later, without a new event, the card shows it
    await load();
    await send({ count: 0 });
    await js(`Date.now = () => ${SINCE + 800 * 1000}; 0`);
    await sleep(1300);
    check('clockRuns: the clock goes on between events', (await read()).kind === '13:20', (await read()).kind);
  },
  async avatar() {
    await load();
    const got = [];
    await send({ speaker: 'Олена Приклад' }); got.push((await read()).avatar);
    await send({ title: 'Планування спринту' }); got.push((await read()).avatar);
    await send({ title: '12:30 — 13:00' }); got.push((await read()).avatar);
    await send({ title: '' }); got.push((await read()).avatar);
    check('avatar: the initials of the first two words, a telephone when the name has none', JSON.stringify(got) === JSON.stringify(['ОП', 'ПС', '📞', '📞']), JSON.stringify(got));
  },
  async toggles() {
    await load();
    const read2 = () => js(`(() => { const f = label => [...document.querySelectorAll('.btns button')].find(b => b.title === label);
      const o = b => [b.classList.contains('off'), b.classList.contains('on'), b.querySelector('.slash') ? getComputedStyle(b.querySelector('.slash')).display !== 'none' : null];
      return [o(f(${JSON.stringify(T('mini.mic'))})), o(f(${JSON.stringify(T('mini.video'))})), o(f(${JSON.stringify(T('mini.hand'))})), f(${JSON.stringify(T('mini.people'))}).textContent.trim()]; })()`);
    await send({ mic: false, video: false, hand: true });
    const off = await read2();
    await send({ mic: true, video: null, hand: false, count: 0 });
    const on = await read2();
    check('toggles: mic and camera off with a slash, hand on, null as on, the count on «People»',
      JSON.stringify(off) === '[[true,false,true],[true,false,true],[false,true,null],"3"]' && JSON.stringify(on) === '[[false,false,false],[false,false,false],[false,false,null],""]', JSON.stringify({ off, on }));
  },
  async others() { // others' video: on, its button offers to turn it off; off, red with a slash, it offers it back
    await load();
    const look = () => js(`(() => { const b = [...document.querySelectorAll('.btns button')].find(b => b.dataset.act === 'others');
      return [b.title, b.getAttribute('aria-label') === b.title, b.classList.contains('off'), getComputedStyle(b.querySelector('.slash')).display !== 'none']; })()`);
    await send({ others: false });
    const on = await look();
    await send({ others: true });
    const off = await look();
    check('others: the button\'s title by the state, off red with a slash',
      JSON.stringify(on) === JSON.stringify([T('others.off'), true, false, false]) && JSON.stringify(off) === JSON.stringify([T('others.back'), true, true, true]), JSON.stringify({ on, off }));
  },
  async barToggles() { // the folded bar shows the same
    await load();
    await send({ mic: false, hand: true, folded: true, others: true });
    const got = await js(`(() => { const f = label => [...document.querySelectorAll('.bar button')].find(b => b.title === label);
      return [f(${JSON.stringify(T('mini.mic'))}).classList.contains('off'), f(${JSON.stringify(T('mini.video'))}).classList.contains('off'), f(${JSON.stringify(T('mini.hand'))}).classList.contains('on'),
        f(${JSON.stringify(T('others.back'))}).classList.contains('off')]; })()`);
    check('barToggles: the bar\'s mic off, camera not, hand on, others\' video off', JSON.stringify(got) === '[true,false,true,true]', JSON.stringify(got));
  },
  async acts() {
    await load();
    await send({});
    for (const label of [T('mini.mic'), T('mini.video'), T('mini.hand'), T('mini.people'), T('others.off'), T('mini.leave'), T('mini.expand'), T('mini.fold')]) await press(label);
    await sleep(100);
    for (const label of [T('mini.mic'), T('mini.video'), T('mini.hand'), T('others.off'), T('mini.leave'), T('mini.unfold')]) await press(label);
    await sleep(100);
    const got = (await called('mini:act')).map(a => a[0]).join();
    check('acts: every button of the card and of the bar asks main for its action', got === 'mic,video,hand,roster,others,leave,expand,fold,mic,video,hand,others,leave,unfold', got);
  },
  async share() { // the user's own share: a line of its own with the time, the pause and the stop; its window minimized: the way back
    await load();
    const own = (over = {}) => ({ look: 'tab', since: SINCE + 562_000, paused: false, canPause: true, gone: false, mic: true, name: 'Екран 1', pic: '', ...over });
    const line = () => js(`(s => s && [s.querySelector('.what').textContent, ...[...s.querySelectorAll('button')].map(b => b.dataset.act + ':' + b.getAttribute('aria-label'))].join('|'))(document.querySelector('.share'))`);
    await send({}); const none = await line(), low = (await box())[1];
    await send({ share: own() }); const on = await line(), high = (await box())[1];
    await js(`document.querySelectorAll('.share button').forEach(b => b.click())`);
    await send({ share: own({ paused: true }) }); const paused = await line();
    await send({ share: own({ gone: true }) }); const gone = await line(); await js(`document.querySelector('.share [data-act="shareShow"]').click()`);
    await send({ share: own({ canPause: false }) }); const cannot = await line();
    const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    await send({ share: own({ pic: PIXEL }) }); await sleep(100);
    const seen = await js(`[document.querySelector('.share img').naturalWidth, document.querySelectorAll('[title]').length]`);
    await send({}); const tips = await js(`document.querySelectorAll('[title]').length`);
    check('share: the picture is drawn (the page lets it in); no tips while the user shares, they are windows the viewers would see', JSON.stringify(seen) === '[1,0]' && tips > 5, JSON.stringify({ seen, tips }));
    const got = (await called('mini:act')).map(a => a[0]).join(), stop = `shareStop:${T('sharing.stop')}`;
    check('share: the line with the share\'s own time, pause and stop; none without a share', none === null && on === [`${T('sharing.short')} · 3:12`, `sharePause:${T('sharing.pause')}`, stop].join('|')
      && paused === [`${T('sharing.isPaused')} · 3:12`, `sharePause:${T('sharing.resume')}`, stop].join('|') && gone === [`${T('sharing.gone')} · 3:12`, `shareShow:${T('sharing.show')}`, stop].join('|')
      && cannot === [`${T('sharing.short')} · 3:12`, stop].join('|') && got === 'sharePause,shareStop,shareShow' && high > low && (await sizes()).at(-1) === (await box()).join('x'), JSON.stringify({ none, on, paused, gone, cannot, got, low, high }));
  },
  async fold() {
    await load();
    await send({});
    const card = [await shown(), await box()];
    await press(T('mini.fold'));
    await sleep(100);
    const bar = [await shown(), await box()];
    await send({ folded: false }); // a later event does not unfold it: the first one's `folded` is all that counts
    const stays = await shown();
    await press(T('mini.unfold'));
    await sleep(100);
    const back = [await shown(), await box()];
    const got = await sizes();
    check('fold: «buttons only» folds to the bar and resizes the window, later events leave it, the arrow brings the card back',
      card[0].card && !card[0].bar && !bar[0].card && bar[0].bar && !stays.card && stays.bar && back[0].card && !back[0].bar
      && card[1].join('x') !== bar[1].join('x') && back[1].join('x') === card[1].join('x')
      && got.at(-3) === card[1].join('x') && got.at(-2) === bar[1].join('x') && got.at(-1) === card[1].join('x'), JSON.stringify({ card, bar, stays, back, got }));
  },
  async startsFolded() {
    await load();
    await send({ folded: true });
    const r = await shown();
    check('startsFolded: the first event says folded: the bar, sized to the bar', !r.card && r.bar && (await sizes()).at(-1) === (await box()).join('x'), JSON.stringify(r));
  },
  async size() {
    await load();
    for (let i = 0; i < 3; i++) await send({ speaker: 'Олена Приклад', count: 3 + i });
    const got = await sizes();
    check('size: the window is told the box once at the start and again only when it changes, 360 wide', got.length >= 1 && got.length <= 2 && got.at(-1) === (await box()).join('x')
      && got.every((s, i) => i === 0 || s !== got[i - 1]) && got[0].startsWith('360x'), JSON.stringify(got));
  },
  async atLoad() { // what main sends as the page loads is shown
    await load(undefined, { atLoad: [['mini', view({ speaker: 'Олена Приклад' })]] });
    const r = await read();
    check('atLoad: the call sent as the page loads is on the card', r.who === 'Олена Приклад', JSON.stringify(r));
  },
  async actFails() { // main refusing an action is not the page's trouble: no error, the fold is still the page's own
    await load(undefined, { fail: ['mini:act'] });
    await send({});
    await js(`window.__rejected = 0; addEventListener('unhandledrejection', () => __rejected++); 0`);
    await press(T('mini.mic'));
    await press(T('mini.fold'));
    await sleep(400);
    check('actFails: a refused action raises nothing and the fold stays', (await js('__rejected')) === 0 && !(await shown()).card, String(await js('__rejected')));
  },
  async tab() { // tucked at an edge: a tab over the 32 px left on screen; its click brings the view back
    await load();
    await send({ tucked: 'right' });
    const right = await tabAt('.card'), title = await js(`[...document.querySelectorAll('button.tab')].find(b => b.checkVisibility())?.title ?? ''`);
    await press(T('mini.tab'));
    const acts = (await called('mini:act')).map(a => a[0]);
    await send({ tucked: 'left' });
    const left = await tabAt('.card');
    await send({ tucked: '' });
    const none = await tabAt('.card');
    check('tab: tucked right, a tab over the card\'s left edge, its height, «Bring back»; its click sends back; tucked left, over the right edge; not tucked, none',
      !!right && Math.abs(right[0]) <= 2 && Math.abs(right[2]) <= 2 && title === T('mini.tab') && acts.at(-1) === 'back' && !!left && Math.abs(left[1]) <= 2 && none === null,
      JSON.stringify({ right, title, acts, left, none }));
  },
  async tabBar() { // the folded bar tucks the same way
    await load();
    await send({ tucked: 'right', folded: true });
    const got = await tabAt('.bar');
    check('tabBar: tucked right and folded, the tab over the bar\'s left edge, its height', !!got && Math.abs(got[0]) <= 2 && Math.abs(got[2]) <= 2, JSON.stringify(got));
  },
  async text() { // names come from Teams: text only, never markup
    await load();
    const speaker = '<img src=x onerror="window.__pwn = 1">', title = '<b>Планування</b> спринту';
    await send({ speaker, title });
    const r = await read();
    await send({ title, speaker: '' });
    const quiet = await read();
    const pwn = await js(`[window.__pwn === undefined, document.querySelectorAll('img, b').length]`);
    check('text: a name with markup shows as written and runs nothing', r.who === speaker && r.kind.startsWith(title) && quiet.who === title && JSON.stringify(pwn) === '[true,0]',
      JSON.stringify({ r, quiet, pwn }));
  },
};
});
