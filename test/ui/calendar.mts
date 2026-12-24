// electron test/ui/calendar.mts [page.html]: the mail's calendar, the second tab of the page behind ✉ (web/notices/Calendar.vue),
// against a stand-in of the app (lib.mts). The month as the app gives it comes from the overrides (answers), by the clock of the run.
import { run } from './lib.mts';

run('dist/ui/notices/index.html', `!!document.querySelector('.ptabs') && document.documentElement.lang !== ''`, ({ T, js, load, called, emit, size, key, check, sleep, click }) => {
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const today = new Date(), Y = today.getFullYear(), Mo = today.getMonth(), MIN = 60_000;
const at = (month: number, d: number, h = 0, m = 0) => new Date(Y, Mo + month, d, h, m).getTime(); // month: from this one
const title = (month: number) => { const d = new Date(Y, Mo + month, 1); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
let n = 0;
const meeting = (start: number, end: number, over: object = {}) => ({ id: `m${++n}`, title: 'Звіт', place: 'Кімната 5', start, end, allDay: false, join: false, ...over });
// at: when its days were read, all of them alike unless `read` is given
type Over = { at?: number; read?: number[]; reading?: boolean; failed?: string };
const month = (meetings: object[], { at = Date.now(), ...over }: Over = {}) => ({ answers: { 'calendar:get': { meetings, read: Array(42).fill(at), reading: false, failed: '', ...over } } });
const open = async (meetings: object[], over: Over = {}) => { await load(undefined, month(meetings, over)); await click(T('cal.tab')); await sleep(80); };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const text = (sel: string) => js(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? null`);
const press = async (label: string) => { await js(`document.querySelector('[aria-label="${label}"]').click(); 0`); await sleep(80); };
// the cells of the month itself, by its days
const cell = (d: number) => `[...document.querySelectorAll('.cell:not(.out)')][${d - 1}]`;
const pick = async (d: number) => { await js(`${cell(d)}.click(); 0`); await sleep(80); };
const DAYS = (d: number, count: number) => Array.from({ length: count }, (_, i) => meeting(at(1, d, 9 + i), at(1, d, 9 + i, 30), { title: `Зустріч ${i + 1}` }));
const picked = () => js(`document.querySelector('.cell.pick b')?.textContent ?? null`);

return {
  async month() { // whole weeks from Monday, this month and today first; a turn asks for that month
    await size(360, 640);
    await open([]);
    const first = await js(`[document.querySelector('.nav h2').textContent, document.querySelectorAll('.cell').length % 7, document.querySelector('.wd').textContent, document.querySelector('.cell.today b').textContent, document.querySelector('.cell.today').getAttribute('aria-current')]`);
    check('month: its name with a capital and no «р.», whole weeks from Monday, today marked', same(first, [title(0), 0, 'пн', String(today.getDate()), 'date']), JSON.stringify(first));
    const seen = [await text('.nav h2')];
    for (let i = 0; i < 12; i++) { await press(T('cal.next')); seen.push(await text('.nav h2')); }
    await press(T('cal.prev'));
    seen.push(await text('.nav h2'), await picked());
    await click(T('quick.today'));
    await sleep(80);
    const back = [await text('.nav h2'), await js(`document.querySelector('.cell.today').matches('.pick')`)];
    check('month: ‹ › turn it, the year with it; «Сьогодні» comes back', same([seen, back], [[...Array.from({ length: 13 }, (_, i) => title(i)), title(11), '1'], [title(0), true]]), JSON.stringify([seen, back]));
    const asked = (await called('calendar:get')).slice(0, 3), next = new Date(Y, Mo + 1, 1), third = new Date(Y, Mo + 2, 1);
    check('month: each one asked for as it is shown', same(asked, [[Y, Mo], [next.getFullYear(), next.getMonth()], [third.getFullYear(), third.getMonth()]]), JSON.stringify(asked));
  },
  async out() { // a pale day of the neighbouring month turns to it
    await open([]);
    for (let i = 0; i < 12 && !(await js(`!!document.querySelector('.cell.out')`)); i++) await press(T('cal.next'));
    const [d, before, side] = await js(`(e => [e.textContent.trim(), document.querySelector('.nav h2').textContent, +e.textContent > 15 ? -1 : 1])(document.querySelector('.cell.out'))`);
    await js(`document.querySelector('.cell.out').click(); 0`);
    await sleep(80);
    const from = Array.from({ length: 13 }, (_, i) => title(i)).indexOf(before), got = [await text('.nav h2'), await picked()];
    check('out: a pale day pressed turns the month and is picked', same(got, [title(from + side), d]), JSON.stringify({ got, before, d }));
  },
  async dots() { // one each up to three, then how many more
    await open([...DAYS(6, 1), ...DAYS(7, 3), ...DAYS(8, 4), ...DAYS(9, 7)]);
    await press(T('cal.next'));
    const got = await js(`[5, 6, 7, 8, 9].map(d => { const e = [...document.querySelectorAll('.cell:not(.out)')][d - 1]; return [e.querySelectorAll('u').length, e.querySelector('s')?.textContent ?? '']; })`);
    check('dots: none, one, three, three and «+1», three and «+4»', same(got, [[0, ''], [1, ''], [3, ''], [3, '+1'], [3, '+4']]), JSON.stringify(got));
    const named = await js(`[5, 9].map(d => [...document.querySelectorAll('.cell:not(.out)')][d - 1].getAttribute('aria-label'))`), day = (d: number) => new Date(at(1, d)).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
    check('dots: a day is read with its count', same(named, [day(5), `${day(9)}, 7 ${T('meet.many')}`]), JSON.stringify(named));
  },
  async day() { // the picked day's meetings: all of them, by time, each on its lines; the month stays while they scroll
    const LONG = `<b>Дуже</b> 🎉 ${'довга назва зустрічі '.repeat(20)}`;
    await open([meeting(at(1, 17), at(1, 18), { title: 'День народження відділу', place: '', allDay: true }), ...DAYS(17, 5), meeting(at(1, 17, 23), at(1, 18, 1), { title: LONG, place: LONG })]);
    await press(T('cal.next'));
    await pick(17);
    const d = new Date(at(1, 17)), head = `${d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}, ${d.toLocaleDateString('uk-UA', { weekday: 'long' })} · 7 ${T('meet.many')}`;
    const got = await js(`[document.querySelector('.day').textContent, ...[...document.querySelectorAll('.meet')].map(e => [e.querySelector('.tm').innerText.replace(/\\s+/g, ' ').trim(), e.querySelector('.mt b').textContent].join(' '))]`);
    check('day: its date and count, the all-day one first, then by time', same(got, [head, `${T('cal.allDay')} День народження відділу`, ...Array.from({ length: 5 }, (_, i) => `${String(9 + i).padStart(2, '0')}:00 ${String(9 + i).padStart(2, '0')}:30 Зустріч ${i + 1}`), `23:00 01:00 ${LONG}`]), JSON.stringify(got));
    const look = await js(`(e => { const s = document.querySelector('.meets'), top = document.querySelector('.grid').getBoundingClientRect().top; e.scrollIntoView({ block: 'end' });
      const r = e.getBoundingClientRect(), f = document.querySelector('.foot').getBoundingClientRect(); return { wide: document.documentElement.scrollWidth, tall: Math.round(r.height), inside: r.bottom <= f.top + 1, scrolled: s.scrollTop > 0,
      still: document.querySelector('.grid').getBoundingClientRect().top === top, markup: !!e.querySelector('.mt b b') }; })([...document.querySelectorAll('.meet')].at(-1))`);
    check('day: more than fit scroll under the month; a long name is text on one line', same(look, { wide: 360, tall: look.tall, inside: true, scrolled: true, still: true, markup: false }) && look.tall <= 60, JSON.stringify(look));
    await pick(18);
    check('day: one past midnight is on the next day too', same(await js(`[...document.querySelectorAll('.meet .mt b')].map(e => e.textContent)`), [LONG]));
  },
  async long() { // one of several days: its own hours only on the days they are of
    await open([meeting(at(1, 10, 10), at(1, 12, 18)), meeting(at(1, 20, 9), at(1, 27, 9)), meeting(at(1, 15, 23), at(1, 16, 1))]);
    await press(T('cal.next'));
    const got: string[] = [];
    for (const d of [10, 11, 12, 20, 27, 15, 16]) { await pick(d); got.push(await js(`document.querySelector('.tm').innerText.replace(/\\s+/g, ' ').trim()`)); }
    check('long: from its hour, then all day, then till its hour; past midnight as it is', same(got, ['10:00 …', T('cal.allDay'), '… 18:00', '09:00 …', '… 09:00', '23:00 01:00', '… 01:00']), JSON.stringify(got));
  },
  async now() { // over, going on, about to begin, later
    const N = Date.now(), close = new Date(N - 60 * MIN).getDate() !== new Date(N + 25 * MIN).getDate();
    if (close) return check('now: skipped, too near midnight: its meetings fall on two days', true);
    await open([meeting(N - 60 * MIN, N - 30 * MIN, { join: true }), meeting(N - 10 * MIN, N + 20 * MIN, { id: 'NOW', join: true }), meeting(N - 10 * MIN, N + 20 * MIN), meeting(N + 14 * MIN, N + 24 * MIN, { join: true }), meeting(N + 20 * MIN, N + 24 * MIN, { join: true })]);
    const got = await js(`[...document.querySelectorAll('.meet')].map(e => [e.matches('.past'), e.querySelector('.mt i').textContent.includes(${JSON.stringify(T('cal.on'))}), !!e.querySelector('button')])`);
    check('now: the past pale, one going on called so, Join on it and from 15 minutes before, only with a link', same(got, [[true, false, false], [false, true, true], [false, true, false], [false, false, true], [false, false, false]]), JSON.stringify(got));
    await click(T('mail.join'));
    check('now: Join gives the app that meeting\'s id', same(await called('calendar:join'), [['NOW']]));
  },
  async before() { // a day gone by is looked through as any other: pale is for what is over today
    await open([meeting(at(-1, 5, 10), at(-1, 5, 11))]);
    await press(T('cal.prev'));
    await pick(5);
    check('before: a past day\'s meetings are not pale', same(await js(`[...document.querySelectorAll('.meet')].map(e => e.matches('.past'))`), [false]));
  },
  async several() { // two calendars in one month: whose a meeting is, after its place
    const D = today.getDate(), on = (h: number, over: object) => meeting(at(0, D, 0, h), at(0, D, 0, h + 1), over);
    await open([on(1, { box: 'Робоча' }), on(2, { place: '', box: 'Gmail' }), on(3, {})]);
    const got = await js(`[...document.querySelectorAll('.meet')].map(e => e.querySelector('.mt i')?.textContent.split(${JSON.stringify(` · ${T('cal.on')}`)})[0] ?? null)`);
    check('several: whose a meeting is, after its place', same(got, ['Кімната 5 · Робоча', 'Gmail', 'Кімната 5']), JSON.stringify(got));
  },
  async unread() { // «no meetings» is said only of a month that was read
    const words = () => js(`[document.querySelector('.none').textContent || null, document.querySelector('.foot span').textContent]`);
    const said = async (over: Over, meetings: object[] = []) => { await open(meetings, over); return words(); };
    const hm = (t: number) => new Date(t).toTimeString().slice(0, 5), read = Date.now();
    const got = [await said({ at: 0, reading: true }), await said({ at: 0, failed: 'mail.notRead' }), await said({ at: 0, failed: 'mail.notRead', reading: true }), await said({ at: 0, failed: 'mail.refused' }), await said({ at: read }), await said({ at: read, failed: 'mail.notRead' })];
    check('unread: reading, no answer, a refused password, none', same(got, [[T('cal.reading'), T('cal.reading')], [T('mail.notRead'), T('cal.old')], [T('mail.notRead'), T('cal.old')], [T('mail.refused'), T('cal.old')],
      [T('cal.none'), T('cal.at', { t: hm(read) })], [T('cal.none'), T('cal.at', { t: hm(read) })]]), JSON.stringify(got));
    // the kept week alone: today read, another day not, though a long one of the week is on it
    const D = today.getDate(), other = D > 14 ? D - 10 : D + 10, today_ = (new Date(Y, Mo, 1).getDay() + 6) % 7 + D - 1;
    const kept = [await said({ failed: 'mail.notRead', read: Array.from({ length: 42 }, (_, i) => (i === today_ ? read : 0)) }, [meeting(at(0, D, 0, 1), at(0, D, 23, 58)), meeting(at(0, other), at(0, other + 1), { allDay: true })])];
    const view = () => js(`[document.querySelectorAll('.meet').length, document.querySelector('.day').textContent.includes('·'), document.querySelector('.cell.pick').getAttribute('aria-label').split(', ')[1]]`);
    kept.push(await view());
    await pick(other);
    kept.push(await words(), await view());
    check('unread: a kept day is as read; another one says it is not, what is known of it shown without a count', same(kept, [[null, T('cal.at', { t: hm(read) })], [1, true, `1 ${T('meet.one')}`], [T('mail.notRead'), T('cal.old')], [1, false, T('cal.unread')]]), JSON.stringify(kept));
  },
  async comes() { // the app has read the month: the page asks again and shows it, the picked day stays
    await open([], { at: 0, reading: true });
    await press(T('cal.next'));
    await pick(9);
    await js(`__stub.set('answers', ${JSON.stringify(month(DAYS(9, 2)).answers)})`);
    await emit('calendar');
    await sleep(100);
    const got = [await picked(), await js(`document.querySelectorAll('.meet').length`)];
    check('comes: a month read meanwhile is drawn, the picked day stays', same(got, ['9', 2]), JSON.stringify(got));
  },
  async keys() { // one Tab stop for the month, the arrows in it, over its end too
    await open([]);
    await press(T('cal.next'));
    await js(`__find(${JSON.stringify(T('quick.today'))}).focus(); 0`);
    await key('Tab');
    const spot = () => js(`(e => [e.matches('.cell'), e.querySelector('b')?.textContent ?? '', document.querySelector('.nav h2').textContent])(document.activeElement)`);
    const got = [await spot()];
    await key('Right'); await key('Down');
    got.push(await spot());
    await key('Up'); await key('Left'); await key('Left');
    got.push(await spot());
    await key('Tab');
    got.push((await spot())[0]);
    const last = String(new Date(Y, Mo + 1, 0).getDate());
    check('keys: Tab goes into the month once, the arrows move by a day and a week, past its start the month turns', same(got, [[true, '1', title(1)], [true, '9', title(1)], [true, last, title(0)], false]), JSON.stringify(got));
  },
  async low() { // the window as low as it gets: all of it scrolls, the last meeting can be reached
    await size(360, 312);
    await open(DAYS(9, 7));
    await press(T('cal.next'));
    await pick(9);
    const got = await js(`(e => { e.scrollIntoView({ block: 'end' }); const r = e.getBoundingClientRect(); return [r.bottom <= document.querySelector('.foot').getBoundingClientRect().top + 1, e.contains(document.elementFromPoint(r.left + 60, r.top + r.height / 2))]; })([...document.querySelectorAll('.meet')].at(-1))`);
    await size(360, 640);
    check('low: the day\'s last meeting comes into sight', same(got, [true, true]), JSON.stringify(got));
  },
};
});
