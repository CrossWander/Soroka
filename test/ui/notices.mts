// electron test/ui/notices.mts [page.html]: the bell's list in the panel against a stand-in of the app (lib.mts), the built page
// by default. Its lines come from the overrides (notices), their times by the clock of the run.
import { run } from './lib.mts';

run('dist/ui/notices/index.html', `!!document.querySelector('.ptabs') && document.documentElement.lang !== ''`, ({ T, js, load, called, emit, size, key, check, sleep, click }) => {
const day = (ago: number, h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(h, m, 0, 0); return d.getTime(); };
let n = 0;
const line = (over: object = {}) => ({ id: `i${++n}`, kind: 'message', title: 'Олена Приклад', text: 'Глянеш задачу до обіду?', at: day(0, 0, 1), fresh: false, opens: true, ...over });
const LONG = `<b>Дуже</b> 🎉 ${'довга тема листа '.repeat(20)}`;
const LINES = [line({ id: 'L', kind: 'letter', title: LONG, text: LONG, at: day(0, 0, 5), fresh: true }), line({ id: 'M', kind: 'meeting', title: 'Звіт за тиждень', text: '16:00–16:30 · Кімната 5', at: day(0, 0, 4), opens: false }),
  line({ id: 'C', kind: 'call', title: 'Пропущений дзвінок: Іван Петренко', text: '', at: day(1, 14, 25) }), line({ id: 'O', at: day(5, 9, 7) })];
const lines = () => js(`[...document.querySelectorAll('.line')].map(e => ({ tag: e.tagName, title: e.querySelector('.who').textContent, text: e.querySelector('.what')?.textContent ?? null, time: e.querySelector('time').textContent,
  icon: !!e.querySelector('svg path, svg rect'), tall: Math.round(e.getBoundingClientRect().height), markup: !!e.querySelector('b'), focus: e.tabIndex }))`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const stub = (k: string, v: unknown) => js(`__stub.set(${JSON.stringify(k)}, ${JSON.stringify(v)})`);

return {
  async days() { // three days' headings, each line under its own, the page's own words
    await size(360, 600);
    await load(undefined, { notices: LINES });
    const got = await js(`[...document.querySelectorAll('.day, .line')].map(e => e.matches('.day') ? '# ' + e.textContent : e.querySelector('time').textContent)`);
    const date = new Date(day(5, 9)).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
    check('days: «Сьогодні», «Вчора», a date, the lines under theirs with their time',
      same(got, [`# ${T('quick.today')}`, '00:05', '00:04', `# ${T('quick.yesterday')}`, '14:25', `# ${date}`, '09:07']), JSON.stringify(got));
    const words = await js(`[document.querySelector('.ptabs h1').textContent, document.querySelector('.hint').textContent, document.querySelector('.foot').textContent, document.title]`);
    check('words: the head, the hint, the foot', same(words, [T('notices.head'), T('notices.hint'), T('notices.days') + T('notices.clear'), T('notices.head')]), JSON.stringify(words));
  },
  async line() { // one line for who, one for what, never markup, never wider than the panel; nothing to open: no button
    await load(undefined, { notices: LINES });
    const got = await lines(), wide = await js(`document.documentElement.scrollWidth`);
    const cut = await js(`(e => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth)(document.querySelector('.who'))`);
    check('line: text as it is, one line each with «…», an icon; one that opens nothing is no button',
      same(got.map((l: { tag: string }) => l.tag), ['BUTTON', 'DIV', 'BUTTON', 'BUTTON']) && got[0].title === LONG && got[0].text === LONG && !got[0].markup && got[1].focus === -1 && got[2].text === null
      && got.every((l: { icon: boolean; tall: number }) => l.icon && l.tall >= 28 && l.tall <= 60) && wide === 360 && cut, JSON.stringify({ got, wide, cut }));
  },
  async open() { // by the keyboard in their order, by the mouse; each its own id
    await load(undefined, { notices: LINES });
    for (let i = 0; i < 2; i++) await key('Tab'); // ✕, then the first line
    await key('Space'); // a made-up Enter makes no click here: it wants the character too
    await key('Tab'); // past the meeting: nothing to open
    await key('Space');
    await js(`document.querySelectorAll('.line')[3].click(); 0`);
    const got = await called('notices:open');
    check('open: Tab goes line by line, the keyboard and a click open that line', same(got, [['L'], ['C'], ['O']]), JSON.stringify(got));
  },
  async fresh() { // new ones stand out for the eye and for a screen reader
    await load(undefined, { notices: LINES });
    const look = (i: number) => js(`(e => [getComputedStyle(e.querySelector('.who')).fontWeight, getComputedStyle(e.querySelector('.who')).color, getComputedStyle(e.querySelector('svg')).stroke, e.getAttribute('aria-label')])(document.querySelectorAll('.line')[${i}])`);
    const [a, b] = [await look(0), await look(3)];
    check('fresh: a new line is bold, brighter, its icon in colour, and called new', a[0] === '600' && b[0] === '400' && a[1] !== b[1] && a[2] !== b[2] && a[3]?.startsWith(`${T('notices.new')}: `) && b[3] === null, JSON.stringify([a, b]));
  },
  async mail() { // the whole mailbox by a link in the foot, with nothing in the list too; no mail connected: none
    const foot = () => js(`document.querySelector('.foot')?.textContent ?? ''`), MAIL = { url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\\\user', host: 'mail.example.test', bad: false };
    await load(undefined, { notices: LINES, mail: MAIL });
    const full = await foot();
    await click(T('mail.openBox'));
    const got = await called('mail:open');
    await load(undefined, { notices: [], mail: MAIL });
    const empty = await foot();
    await load(undefined, { notices: LINES, mail: null });
    check('mail: «Відкрити пошту» in the foot opens it; no mail: no link', same([full, got, empty, await foot()],
      [T('notices.days') + T('mail.openBox') + T('notices.clear'), [[]], T('notices.days') + T('mail.openBox'), T('notices.days') + T('notices.clear')]), JSON.stringify([full, got, empty, await foot()]));
  },
  async clear() {
    await load(undefined, { notices: LINES });
    await click(T('notices.clear'));
    await sleep(100);
    const got = [await called('notices:clear'), (await lines()).length, await js(`document.querySelector('.empty').textContent`), await js(`!!document.querySelector('.foot')?.checkVisibility()`)];
    check('clear: the lines go, the empty text comes, nothing more to clear', same(got, [[[]], 0, T('notices.empty'), false]), JSON.stringify(got));
    await js(`document.querySelector('.px').click(); 0`);
    check('close: ✕ closes the panel', (await called('panel:close')).length === 1);
  },
  async comes() { // a line that comes while the list is read: on top, what is read stays where it is
    const many = Array.from({ length: 40 }, (_, i) => line({ id: `k${i}`, at: day(1, 20, 59 - i) }));
    await load(undefined, { notices: many });
    await js(`document.querySelector('.scroll').scrollTop = 600; 0`);
    await sleep(100);
    const top = () => js(`Math.round([...document.querySelectorAll('.line')].find(e => e.querySelector('time').textContent === '20:35').getBoundingClientRect().top)`);
    const before = await top();
    await stub('notices', [line({ id: 'new', title: 'Нове', fresh: true }), ...many]);
    await emit('notices');
    await sleep(200);
    const after = await top(), first = (await lines())[0].title;
    check('comes: a new line on top, the one being read does not move', first === 'Нове' && Math.abs(after - before) <= 1, JSON.stringify({ before, after, first }));
  },
  async framed() { // at the window's top: the title and ✕ clear of Windows' buttons, in each language
    for (const [lang, words] of [['uk', T('notices.head')], ['en', 'Notifications'], ['ru', 'Уведомления']]) {
      await load(undefined, { notices: LINES });
      await emit('frame', { top: 48, right: 138 });
      await js(`document.querySelector('.ptabs h1').textContent = ${JSON.stringify(words)}; 0`);
      await sleep(100);
      const got = await js(`(h => [Math.round(h.querySelector('.px').getBoundingClientRect().right), Math.round(h.querySelector('h1').getBoundingClientRect().right - h.querySelector('.px').getBoundingClientRect().left),
        getComputedStyle(h).appRegion, getComputedStyle(h.querySelector('.px')).appRegion])(document.querySelector('.ptabs'))`);
      check(`framed ${lang}: the head left of — ☐ ✕, moves the window, ✕ clicks`, got[0] <= 222 && got[1] <= 0 && got[2] === 'drag' && got[3] === 'no-drag', JSON.stringify(got));
    }
  },
};
});
