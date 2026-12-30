// electron test/ui/tray.mts: the tray icon's panel (web/tray) against a stand-in of the app (lib.mts). What it shows comes as the `tray` event.
import { run, lit } from './lib.mts';
import { view } from './tray.shots.mts';

run('dist/ui/tray/index.html', `!!document.querySelector('.card')`, ({ T, sleep, js, load, called, emit, key, size, active, click, check }) => {
const up = async (over: object = {}, query: Record<string, string> = {}, more: Record<string, unknown> = {}) => { await load(undefined, { answers: { 'tray:get': view(over) }, ...more }, query); await size(352, 800); };
const acts = async () => (await called('tray:act')).map(a => a[0]).join();
const press = (sel: string) => js(`document.querySelector(${lit(sel)}).click()`);
const texts = (sel: string) => js(`[...document.querySelectorAll(${lit(sel)})].map(e => e.textContent.trim()).join('|')`);
const count = (sel: string) => js(`document.querySelectorAll(${lit(sel)}).length`);
const box = () => js(`(r => ({ top: r.top, bottom: innerHeight - r.bottom, left: r.left, right: innerWidth - r.right }))(document.querySelector('.card').getBoundingClientRect())`);
const focused = () => js(`document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label')`);

return {
  async stands() { // at the taskbar's end of its window, with room for the shadow
    await up(); const low = await box(), said = (await called('tray:ready')).length;
    await up({}, { top: '1' }); const high = await box();
    check('stands: at the bottom, from the top with the taskbar there; it says it has drawn', said === 1 && low.bottom === 14 && low.top > 200 && low.left === 16 && low.right === 16 && high.top === 6 && high.bottom > 200, JSON.stringify({ low, high, said }));
  },
  async tiles() {
    await up({ count: 3, quiet: '12:48' });
    const on = await texts('.tile.lit'), off = await texts('.tile:disabled');
    for (const a of ['drafts', 'quietOff', 'summary', 'nest', 'reload']) await press(`[data-act="${a}"]`);
    await click(T('tray.settings')); await click(T('tray.guide')); await click(T('tray.quit')); await press('.head');
    check('tiles: the replies waiting and the quiet hour are lit; each button has its action', on === `${T('tray.drafts')}${T('tray.draftsN', { n: 3 })}|${T('tray.quiet')}${T('tray.quietOn', { time: '12:48' })}` && off === ''
      && await acts() === 'drafts,quietOff,summary,nest,reload,settings,guide,quit,open', JSON.stringify({ on, off, acts: await acts() }));
  },
  async notReady() {
    await up({ ready: false, status: null, alerts: [{ act: 'signIn', label: 'Увійти' }, { act: 'others', label: 'Без відео' }] });
    await press('.alert');
    check('not in Teams: no status row, no summary, the sign-in on top', await count('.status') === 0 && await texts('.tile:disabled b') === `${T('tray.summary')}|${T('tray.nest')}` && await texts('.alert') === 'Увійти|Без відео' && await acts() === 'signIn');
  },
  async status() { // the list opens in place; a pick folds it, main sends the new one
    await up({}, {}, { slow: { 'tray:status': 300 } }); const before = await texts('.status .name');
    await press('.status .line'); const all = await texts('.status .name'), on = await texts('[aria-pressed="true"]');
    await press('[data-status="Busy"]'); await press('[data-status="Away"]'); await sleep(100); const wait = await count('[data-status="Busy"] .spin');
    await sleep(400); await emit('tray', view({ status: { availability: 'Busy', activity: 'InACall' } })); await sleep(50);
    check('status: Teams\' six and the reset, the present one marked; one pick at a time, then folded, with what the user is doing', before === T('set.status.Available') && all.split('|').length === 8 && all.endsWith(T('set.status.reset')) && on === T('set.status.Available')
      && wait === 1 && JSON.stringify(await called('tray:status')) === '[["Busy"]]' && await texts('.status .name') === T('set.status.InACall'), JSON.stringify({ before, all, on, wait }));
  },
  async refused() {
    await up({ status: null }, {}, { fail: ['tray:status'] }); const none = await texts('.status .name');
    await press('.status .line'); await press('[data-status="reset"]'); await sleep(250); const said = await texts('.failed');
    await press('.status .line'); await press('.status .line');
    check('status: not known, and a pick Teams refused is said there till the list is opened again', none === T('tray.statusNone') && said === T('tray.statusFailed') && await count('.failed') === 0, JSON.stringify({ none, said }));
  },
  async recent() { // three of them, the rest on a press; one list open at a time
    await up(); const few = await count('.recent .time'), more = await texts('.more');
    await press('.more'); await sleep(50); const all = await count('.recent .time'), off = await texts('.recent .line:disabled .name'), next = await focused(), cut = await js(`[...document.querySelectorAll('.recent .name')].filter(e => e.scrollHeight > e.clientHeight + 8 || e.scrollWidth > e.clientWidth).length`);
    await press('.recent .line'); const at = JSON.stringify(await called('tray:recent'));
    await press('.status .line'); await sleep(50); const left = await count('.recent .time');
    await up({ recent: [] }); const none = await texts('.recent p');
    check('recent: three, all on a press with the focus on the first new one, no name cut, folded by the other list; opened by its time; none said so', few === 3 && more === T('tray.more', { n: 3 }) && all === 6 && off === 'Марко Тест' && next.endsWith('Ірина Зразок') && cut === 0 && at === '[[100]]' && left === 3 && none === T('tray.none'), JSON.stringify({ few, more, all, off, next, cut, at, left, none }));
  },
  async small() { // a low screen: the notifications give way, the rest stays in sight
    const recent = Array.from({ length: 10 }, (_, i) => ({ at: i, time: '10:42', title: `Чат ${i}`, open: true }));
    await up({ recent, alerts: [{ act: 'reload', label: 'Перезавантажити' }, { act: 'others', label: 'Без відео' }] }); await size(352, 560); await press('.more'); await sleep(80);
    const b = await box(), r = await js(`(e => ({ scrolls: e.scrollHeight > e.clientHeight, seen: e.clientHeight }))(document.querySelector('.recent'))`), foot = await js(`innerHeight - document.querySelector('.foot').getBoundingClientRect().bottom`);
    await press('.status .line'); await sleep(80); const listed = await js(`[...document.querySelectorAll('.card > *')].every(e => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })`), left = await js(`document.querySelector('.recent').clientHeight`);
    check('small: the card fits, its notifications scroll; the statuses are in reach too', b.top >= 0 && b.bottom === 14 && r.scrolls && r.seen > 60 && foot > 14 && listed && left >= 50, JSON.stringify({ b, r, foot, listed, left }));
  },
  async keyboard() { // as in a menu: arrows go round, Esc folds the list, then closes; a press beside the card closes
    await up(); await active(); await key('Down'); const first = await focused(); await key('Up'); const last = await focused(); await key('Down'); await key('Down'); await press('.status .line'); await sleep(50);
    const on = await focused(), open = await count('[data-status]'); await key('Escape'); const folded = await count('[data-status]'), back = await focused(), before = await acts();
    await key('Escape'); const esc = await acts();
    await js(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('.tiles').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    check('keyboard: arrows go round, Esc folds, then closes, as a press beside the card does', first.startsWith('Teams') && last === T('tray.quit') && on === T('set.status.Available') && open === 7 && folded === 0 && back === T('set.status.Available') && before === '' && esc === 'close' && await acts() === 'close,close',
      JSON.stringify({ first, last, on, open, folded, back, before, esc }));
  },
};
});
