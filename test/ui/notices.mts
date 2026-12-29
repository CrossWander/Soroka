// electron test/ui/notices.mts [page.html]: the mail's list in the panel against a stand-in of the app (lib.mts), the built page
// by default. Its lines come from the overrides (notices), their times by the clock of the run.
import { run } from './lib.mts';

run('dist/ui/notices/index.html', `!!document.querySelector('.ptabs') && document.documentElement.lang !== ''`, ({ T, js, load, called, emit, size, key, active, check, sleep, click }) => {
const day = (ago: number, h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(h, m, 0, 0); return d.getTime(); };
let n = 0;
const line = (over: object = {}) => ({ id: `i${++n}`, kind: 'letter', title: 'Олена Приклад', text: 'Договір на підпис', words: 'Доброго дня! Надсилаю версію', at: day(0, 0, 1), unread: false, opens: true, ...over });
const LONG = `<b>Дуже</b> 🎉 ${'довга тема листа '.repeat(20)}`;
const LINES = [line({ id: 'L', kind: 'letter', title: LONG, text: LONG, words: LONG, at: day(0, 0, 5), unread: true }), line({ id: 'M', kind: 'meeting', title: 'Звіт за тиждень', text: '16:00–16:30 · Кімната 5', words: undefined, at: day(0, 0, 4), opens: false }),
  line({ id: 'C', title: 'Іван Петренко', text: '', words: '', at: day(1, 14, 25) }), line({ id: 'O', at: day(5, 9, 7) })];
const box = (id: number, name: string, over: object = {}) => ({ id, kind: 'exchange', name, user: name, url: 'https://mail.example.test/', host: 'mail.example.test', server: '', page: true, letters: true, calendar: true, link: false, linkBad: false, linkAway: 0, bad: false, ...over }), WORK = box(7, 'Робоча'), GMAIL = box(8, 'Gmail', { kind: 'gmail', calendar: false });
const lines = () => js(`[...document.querySelectorAll('.line')].map(e => ({ tag: e.tagName, title: e.querySelector('.who').textContent, text: e.querySelector('.what')?.textContent ?? null, words: e.querySelector('.words')?.textContent ?? null, time: e.querySelector('time').textContent,
  icon: !!e.querySelector('.av'), tall: Math.round(e.getBoundingClientRect().height), markup: !!e.querySelector('b'), focus: e.tabIndex }))`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const stub = (k: string, v: unknown) => js(`__stub.set(${JSON.stringify(k)}, ${JSON.stringify(v)})`);

return {
  async days() { // three days' headings, each line under its own, the page's own words
    await size(360, 600);
    await load(undefined, { notices: LINES, mail: [WORK] });
    const got = await js(`[...document.querySelectorAll('.day, .line')].map(e => e.matches('.day') ? '# ' + e.textContent : e.querySelector('time').textContent)`);
    const date = new Date(day(5, 9)).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
    check('days: «Сьогодні», «Вчора», a date, the lines under theirs with their time',
      same(got, [`# ${T('quick.today')}`, '00:05', '00:04', `# ${T('quick.yesterday')}`, '14:25', `# ${date}`, '09:07']), JSON.stringify(got));
    const words = await js(`[[...document.querySelectorAll('.ptab')].map(e => e.firstChild.textContent), document.querySelector('.foot').textContent, document.title]`);
    check('words: the head, the foot', same(words, [[T('notices.head'), T('cal.tab')], T('notices.days') + T('mail.openBox'), T('notices.head')]), JSON.stringify(words));
  },
  async alone() { // no mailbox with letters: ✉ opens on the calendar, its list a click away
    const CAL = box(7, 'Gmail', { letters: false, link: true }), view = () => js(`[[...document.querySelectorAll('.ptab')].findIndex(b => b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-pressed') === 'true' || b.matches('.on')), !!document.querySelector('.cal .grid')]`);
    await load(undefined, { notices: [], mail: [CAL] });
    const got = [await view()];
    await js(`document.querySelectorAll('.ptab')[0].click()`); await sleep(100);
    got.push(await view());
    await emit('notices', 'open'); await sleep(200);
    got.push(await view());
    await load(undefined, { notices: LINES, mail: [CAL, WORK] });
    got.push(await view());
    check('alone: a calendar without letters opens first, each time', same(got.map(g => g[1]), [true, false, true, false]), JSON.stringify(got));
  },
  async line() { // one line for who, one for the subject, one for the first words, never markup, never wider than the panel; nothing to open: no button
    await load(undefined, { notices: LINES });
    const got = await lines(), wide = await js(`document.documentElement.scrollWidth`);
    const cut = await js(`(e => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth)(document.querySelector('.who'))`);
    check('line: text as it is, one line each with «…», an icon; one that opens nothing is no button',
      same(got.map((l: { tag: string }) => l.tag), ['BUTTON', 'DIV', 'BUTTON', 'BUTTON']) && got[0].title === LONG && got[0].text === LONG && got[0].words === LONG && got[1].words === null && !got[0].markup && got[1].focus === -1 && got[2].text === null
      && got.every((l: { icon: boolean; tall: number }) => l.icon && l.tall >= 50 && l.tall <= 76) && wide === 360 && cut, JSON.stringify({ got, wide, cut }));
  },
  async open() { // by the keyboard in their order, by the mouse; each its own id
    await load(undefined, { notices: LINES });
    for (let i = 0; i < 5; i++) await key('Tab'); // the two tabs, ✕, «Mark all as read», then the first line
    await key('Space'); // a made-up Enter makes no click here: it wants the character too
    await key('Tab'); // its tick
    await key('Tab'); // past the meeting: nothing to open
    await key('Space');
    await js(`document.querySelectorAll('.line')[3].click(); 0`);
    const got = await called('notices:open');
    check('open: Tab goes line by line, the keyboard and a click open that line', same(got, [['L'], ['C'], ['O']]), JSON.stringify(got));
  },
  async unread() { // as in the mailbox: bold for the eye, called unread for a screen reader, counted in red on its tab
    await load(undefined, { notices: LINES });
    const look = (i: number) => js(`(e => { const s = q => getComputedStyle(e.querySelector(q)); return [s('.who').fontWeight, s('.what').fontWeight, s('.words').fontWeight, s('.who').color, s('time').color, e.getAttribute('aria-label')]; })(document.querySelectorAll('.line')[${i}])`);
    const count = () => js(`(e => [e.querySelector('.pbadge')?.textContent ?? '', e.getAttribute('aria-label')])(document.querySelector('.ptab'))`);
    const [a, b] = [await look(0), await look(3)], one = await count(), counts: unknown[] = [];
    for (const k of [0, 3, 100]) {
      await stub('notices', Array.from({ length: 100 }, (_, i) => line({ id: `u${i}`, unread: i < k })));
      await emit('notices');
      await sleep(60);
      counts.push(await count());
    }
    check('unread: the name and the subject bold, the first words not, the time in colour, called unread; a read one plain',
      a[0] === '700' && a[1] === '600' && a[2] === '400' && b[0] === '400' && b[1] === '400' && a[3] !== b[3] && a[4] !== b[4] && a[5]?.startsWith(`${T('notices.unread')}: `) && b[5] === null, JSON.stringify([a, b]));
    const read = (n: number, form: string) => `${T('notices.head')}, ${n} ${T(form)}`;
    check('unread: the tab counts them, 99+ at most, in words for a screen reader; none: nothing', same([one, ...counts], [['1', read(1, 'unread.one')], ['', null], ['3', read(3, 'unread.few')], ['99+', read(100, 'unread.many')]]), JSON.stringify([one, ...counts]));
  },
  async read() { // the tick on an unread letter's line, for the mouse over it and the keyboard; «Mark all as read» over the first day while there are any
    const three = [line({ id: 'A', unread: true, at: day(0, 0, 5) }), line({ id: 'B', at: day(0, 0, 4) }), line({ id: 'C', unread: true, text: '', words: '', at: day(1, 9) })];
    const look = () => js(`[[...document.querySelectorAll('.item')].map(e => e.querySelectorAll('.tick').length), [...document.querySelectorAll('header .all')].map(e => e.textContent), document.querySelectorAll('.all').length]`);
    await load(undefined, { notices: three });
    await active();
    const at = () => js(`(e => { const t = e.querySelector('.tick'), r = t.getBoundingClientRect(), w = e.querySelector('.words').getBoundingClientRect(), i = e.getBoundingClientRect(); return [getComputedStyle(t).opacity, r.width >= 24 && r.right < i.right && r.bottom < i.bottom, w.right <= r.left, t.title, t.getAttribute('aria-label'), document.activeElement.className]; })(document.querySelector('.item'))`);
    const before = [await look(), await at()], high = () => js(`document.querySelector('.item').getBoundingClientRect().top`), top = await high();
    for (let i = 0; i < 6; i++) await key('Tab');
    const there = await at();
    check('read: a tick on each unread letter alone, unseen till the pointer or the keyboard is on the line, the words end before it', same(before, [[[1, 0, 1], [T('notices.readAll')], 1], ['0', true, false, T('notices.read'), `${T('notices.read')}: Олена Приклад`, '']])
      && same(there, ['1', true, true, T('notices.read'), `${T('notices.read')}: Олена Приклад`, 'tick']), JSON.stringify([before, there]));
    await key('Space');
    const on = await js(`document.activeElement.className`);
    await stub('notices', three.map(n => ({ ...n, unread: n.id === 'C' })));
    await emit('notices');
    await sleep(80);
    await js(`document.querySelector('.line').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })); 0`); // the second click of a double one, the line under the pointer by now
    check('read: the tick marks its letter, opens nothing even pressed twice, the keyboard goes on from the line', same([await called('notices:read'), await called('notices:open'), on], [[[['A']]], [], 'line unread']), JSON.stringify([await called('notices:read'), await called('notices:open'), on]));
    await stub('notices', three);
    await emit('notices');
    await sleep(80);
    await click(T('notices.readAll'));
    const all = (await called('notices:read')).at(-1);
    await stub('notices', three.map(n => ({ ...n, unread: false })));
    await emit('notices');
    await sleep(80);
    check('read: «Mark all» names the letters shown unread; with none it is gone, and nothing moves', same([all, await look(), await high()], [[['A', 'C']], [[0, 0, 0], [], 0], top]), JSON.stringify([all, await look(), await high(), top]));
  },
  async avatar() { // a letter's sender by the first letters, a meeting by the calendar; beside the text, never under it
    await load(undefined, { notices: [line({ title: 'Олена Приклад' }), line({ title: 'Новини' }), line({ title: '+380 44 123' }), LINES[1]] });
    const got = await js(`[...document.querySelectorAll('.line')].map(e => { const a = e.querySelector('.av'), r = a.getBoundingClientRect(); return [a.textContent.trim(), !!a.querySelector('svg'), Math.round(r.width), r.right < e.querySelector('.who').getBoundingClientRect().left, a.getAttribute('aria-hidden')]; })`);
    check('avatar: the sender\'s first letters, a meeting\'s calendar, left of the text', same(got, [['ОП', false, 34, true, 'true'], ['НО', false, 34, true, 'true'], ['', false, 34, true, 'true'], ['', true, 34, true, null]]), JSON.stringify(got));
  },
  async mail() { // the whole mailbox by a link in the foot, with nothing in the list too
    await load(undefined, { notices: LINES, mail: [WORK] });
    const foot = () => js(`document.querySelector('.foot').textContent`), full = await foot();
    await click(T('mail.openBox'));
    const got = await called('mail:open');
    await load(undefined, { notices: [], mail: [WORK] });
    check('mail: «Відкрити пошту» in the foot opens it, over an empty list too', same([full, got, await foot(), await js(`document.querySelector('.empty').textContent`)],
      [T('notices.days') + T('mail.openBox'), [[7]], T('notices.days') + T('mail.openBox'), T('notices.empty')]), JSON.stringify([full, got, await foot()]));
    await js(`document.querySelector('.px').click(); 0`);
    check('close: ✕ closes the panel', (await called('panel:close')).length === 1);
  },
  async several() { // whose each line is, before its time; the foot opens each by its name
    const whose = [line({ id: 'W', box: 'Робоча', at: day(0, 0, 5), unread: true }), line({ id: 'G', box: 'Gmail', at: day(0, 0, 4) }), line({ id: 'X', title: LONG, box: 'EXAMPLE\\дуже.довгий.логін.користувача', at: day(0, 0, 3) })];
    const look = () => js(`[[...document.querySelectorAll('.line .when')].map(e => e.textContent), document.querySelector('.foot span').textContent, [...document.querySelectorAll('.foot button')].map(b => b.textContent), [...document.querySelectorAll('.ptab')].map(e => e.firstChild.textContent)]`);
    await load(undefined, { notices: whose, mail: [WORK, GMAIL] });
    const two = await look(), label = await js(`document.querySelector('.line').getAttribute('aria-label')`);
    check('several: each line with its mailbox and time, the foot with a link to each', same(two, [['Робоча · 00:05', 'Gmail · 00:04', 'EXAMPLE\\дуже.довгий.логін.користувача · 00:03'], T('mail.openIn'), ['Робоча', 'Gmail'], [T('notices.head'), T('cal.tab')]])
      && label.includes('Робоча, 00:05'), JSON.stringify([two, label]));
    const wide = await js(`(() => { const e = document.querySelectorAll('.line')[2], r = s => e.querySelector(s).getBoundingClientRect(); return [document.documentElement.scrollWidth, r('.who').width > 90, r('time').right <= e.getBoundingClientRect().right, r('time').width > 25]; })()`);
    check('several: a long mailbox\'s name leaves room for who and never covers the time', same(wide, [360, true, true, true]), JSON.stringify(wide));
    await js(`document.querySelectorAll('.foot button')[1].click(); 0`);
    check('several: a link opens its own mailbox', same(await called('mail:open'), [[8]]), JSON.stringify(await called('mail:open')));
    // one of them has no page; the calendar's foot has the ones with a calendar
    await load(undefined, { notices: whose, mail: [WORK, { ...GMAIL, page: false }] });
    const one = await look();
    await click(T('cal.tab'));
    await sleep(80);
    const cal = await js(`[...document.querySelectorAll('.foot button')].map(b => b.textContent)`);
    await load(undefined, { notices: whose, mail: [{ ...GMAIL, page: false }] });
    const bare = await look();
    check('several: a mailbox without a page has no link; none with a calendar: no tab for it', same([one[1], one[2], cal, bare.slice(1)], [T('mail.openIn'), ['Робоча'], [T('mail.openBox')], [T('notices.days'), [], [T('notices.head')]]]), JSON.stringify([one, cal, bare]));
    await load(undefined, { notices: whose, mail: [GMAIL], slow: { 'mail:login': 700 } });
    const early = await js(`document.querySelectorAll('.ptab').length`);
    await sleep(900);
    check('several: no tab for the calendar while it is not known whether there is one', same([early, await js(`[document.querySelectorAll('.ptab').length, document.querySelectorAll('.line').length]`)], [1, [1, 3]]), String(early));
    // the one with the calendar removed while it is on screen
    await load(undefined, { notices: whose, mail: [WORK, GMAIL] });
    await click(T('cal.tab'));
    await sleep(80);
    await stub('mail', [GMAIL]);
    await emit('notices');
    await sleep(150);
    const gone = await js(`[document.querySelectorAll('.grid').length, document.querySelectorAll('.line').length, document.querySelectorAll('.ptab').length]`);
    check('several: the calendar\'s mailbox removed: back to the letters', same(gone, [0, 3, 1]), JSON.stringify(gone));
  },
  async tabs() { // the letters and the calendar, one at a time; ✕ closes from both
    await load(undefined, { notices: LINES });
    const view = () => js(`[document.querySelector('.ptab[aria-selected="true"]').firstChild.textContent, document.querySelectorAll('.line').length, document.querySelectorAll('.grid').length, document.querySelectorAll('.foot').length]`);
    const got = [await view()];
    for (const name of [T('cal.tab'), T('notices.head')]) { await click(name); await sleep(60); got.push(await view()); }
    for (const what of [undefined, 'open']) { // the list changed: the calendar stays; ✉ pressed: the letters
      await click(T('cal.tab'));
      await emit('notices', what);
      await sleep(60);
      got.push(await view());
    }
    await click(T('cal.tab'));
    await js(`document.querySelector('.px').click(); 0`);
    check('tabs: «Пошта» first, «Календар» beside it, back again; ✉ always opens «Пошта»', same(got, [[T('notices.head'), 4, 0, 1], [T('cal.tab'), 0, 1, 1], [T('notices.head'), 4, 0, 1], [T('cal.tab'), 0, 1, 1], [T('notices.head'), 4, 0, 1]]) && (await called('panel:close')).length === 1, JSON.stringify(got));
  },
  async comes() { // a line that comes while the list is read: on top, what is read stays where it is
    const many = Array.from({ length: 40 }, (_, i) => line({ id: `k${i}`, at: day(1, 20, 59 - i) }));
    await load(undefined, { notices: many });
    await js(`document.querySelector('.scroll').scrollTop = 600; 0`);
    await sleep(100);
    const top = () => js(`Math.round([...document.querySelectorAll('.line')].find(e => e.querySelector('time').textContent === '20:35').getBoundingClientRect().top)`);
    const before = await top();
    await stub('notices', [line({ id: 'new', title: 'Нове', unread: true }), ...many]);
    await emit('notices');
    await sleep(200);
    const after = await top(), first = (await lines())[0].title;
    check('comes: a new line on top, the one being read does not move', first === 'Нове' && Math.abs(after - before) <= 1, JSON.stringify({ before, after, first }));
  },
  async framed() { // at the window's top: the tabs, the count and ✕ clear of Windows' buttons, in each language
    for (const [lang, ...words] of [['uk', T('notices.head'), T('cal.tab')], ['en', 'Mail', 'Calendar'], ['ru', 'Почта', 'Календарь']]) {
      await load(undefined, { notices: Array.from({ length: 100 }, () => line({ unread: true })) });
      await emit('frame', { top: 48, right: 138 });
      await js(`[...document.querySelectorAll('.ptab')].forEach((e, i) => { e.firstChild.textContent = ${JSON.stringify(words)}[i]; }); 0`);
      await sleep(100);
      const got = await js(`(h => [Math.round(h.querySelector('.px').getBoundingClientRect().right), Math.round(h.querySelectorAll('.ptab')[1].getBoundingClientRect().right - h.querySelector('.px').getBoundingClientRect().left),
        getComputedStyle(h).appRegion, getComputedStyle(h.querySelector('.px')).appRegion, getComputedStyle(h.querySelectorAll('.ptab')[1]).appRegion, h.querySelector('.pbadge')?.textContent])(document.querySelector('.ptabs'))`);
      check(`framed ${lang}: the head left of — ☐ ✕, moves the window, the tabs and ✕ click`, got[0] <= 222 && got[1] <= 0 && got[2] === 'drag' && got[3] === 'no-drag' && got[4] === 'no-drag' && got[5] === '99+', JSON.stringify(got));
    }
  },
};
});
