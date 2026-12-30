// electron test/ui/share.mts [page.html]: the screen picker against a stand-in of the app (lib.mts), the built page by default.
// As Teams desktop's share tray: the screens as pictures, the windows as a list with their programs' icons, the one chosen
// large on the right with its name. An item is a .pick button; everything else is found by its visible text. The pictures
// are tiny data: URLs.
import { run } from './lib.mts';

const svg = (fill: string) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="${fill}"/></svg>`).toString('base64')}`;
const source = (id: string, name: string, screen: boolean, fill: string, icon = '') => ({ id, name, screen, thumb: svg(fill), icon });
// a window comes first in the list on purpose: the screens are still shown (and chosen) first
const WINDOWS = [source('window:1:0', 'Блокнот', false, '#468', svg('#123')), source('window:2:0', 'Таблиця.xlsx', false, '#684')];
const ONE = [WINDOWS[0], source('screen:0:0', 'Screen 1', true, '#864'), WINDOWS[1]];
const TWO = [source('screen:0:0', 'Screen 1', true, '#864'), source('screen:1:0', 'Screen 2', true, '#648')];
// fresh: the list read just now; else the one read earlier in the call (or none yet), the fresh one comes as the 'share' event
const sources = (list: object[], fresh = true) => ({ answers: { 'share:sources': { sources: list, fresh } } });

run('dist/ui/share/index.html', `!!document.querySelector('footer button')?.textContent`, ({ T, js, load, shown, click, called, key, emit, sleep, check }) => {
const PICKS = `[...document.querySelectorAll('.pick')]`;
const picks = (): Promise<[text: string, title: string, pressed: string | null][]> => js(`${PICKS}.map(b => [b.textContent.trim(), b.title, b.getAttribute('aria-pressed')])`);
const headings = () => js(`[...document.querySelectorAll('h2')].map(h => h.textContent)`);
const goOn = () => js(`![...document.querySelectorAll('footer button')].find(b => b.textContent === ${JSON.stringify(T('share.go'))}).disabled`);
const preview = () => js(`[document.querySelector('aside img')?.getAttribute('src') ?? '', document.querySelector('aside .what')?.textContent ?? '']`);
// the page asks the window to close; here that must not close the harness's window
const trapClose = () => js(`window.__closed = 0; window.close = () => { window.__closed++; }; 0`);
const closed = () => js(`window.__closed`);

return {
  async names() {
    await load(undefined, sources(ONE));
    const one = [await headings(), (await picks()).map(([text, title]) => [text, title])];
    await load(undefined, sources(TWO));
    const two = [await headings(), (await picks()).map(([text]) => text)];
    const screen = T('share.screen');
    check('names: «Entire screen» for one screen, «Screen N» for several, windows by name, screens first; no native tips with the names, which viewers of a running share would see',
      JSON.stringify(one) === JSON.stringify([[T('share.screens'), T('share.windows')], [[screen, ''], ['Блокнот', ''], ['Таблиця.xlsx', '']]])
      && JSON.stringify(two) === JSON.stringify([[T('share.screens')], [T('share.screenN', { n: 1 }), T('share.screenN', { n: 2 })]]), JSON.stringify({ one, two }));
  },
  async layout() { // as Teams desktop's tray: screens as pictures, windows as a list with their program's icon (none: a blank)
    await load(undefined, sources(ONE));
    const got = await js(`[document.querySelectorAll('.tile img').length, [...document.querySelectorAll('.row')].map(r => r.querySelector('img.icon')?.getAttribute('src') ? 'icon' : 'blank')]`);
    check('layout: the screen is a picture, the windows a list, the program\'s icon where there is one', JSON.stringify(got) === '[1,["icon","blank"]]', JSON.stringify(got));
  },
  async chosen() {
    await load(undefined, sources(ONE));
    const first = [(await picks()).map(t => t[2]), await js(`document.activeElement === ${PICKS}[0]`), await goOn(), await preview()];
    await load(undefined, sources(WINDOWS));
    const windows = [(await picks()).map(t => t[2]), await js(`document.activeElement === ${PICKS}[0]`), await goOn()];
    await load(undefined, sources([]));
    const none = [(await picks()).length, await headings(), await goOn(), await preview()];
    const screen = T('share.screen');
    check('chosen: the first screen (else window) is chosen, focused and shown large with its name, «Share» on; nothing to show, nothing chosen, «Share» off',
      JSON.stringify(first) === JSON.stringify([['true', 'false', 'false'], true, true, [svg('#864'), screen]])
      && JSON.stringify(windows) === '[["true","false"],true,true]' && JSON.stringify(none) === '[0,[],false,["",""]]',
      JSON.stringify({ first, windows, none }));
  },
  async pick() {
    await load(undefined, sources(ONE));
    await click('Таблиця.xlsx');
    const pressed = (await picks()).map(t => t[2]), large = await preview();
    const before = (await called('share:pick')).length;
    await click(T('share.go'));
    const got = JSON.stringify(await called('share:pick'));
    check('pick: a click chooses (one at a time) and shows it large, «Share» sends it',
      JSON.stringify(pressed) === '["false","false","true"]' && JSON.stringify(large) === JSON.stringify([svg('#684'), 'Таблиця.xlsx']) && before === 0 && got === '[["window:2:0"]]',
      JSON.stringify({ pressed, large, before, got }));
  },
  async doubleClick() {
    await load(undefined, sources(ONE));
    await js(`(b => { b.click(); b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })(${PICKS}[1])`);
    const got = JSON.stringify(await called('share:pick'));
    check('doubleClick: a double click on an item sends it', got === '[["window:1:0"]]', got);
  },
  async enter() {
    await load(undefined, sources(ONE));
    await js(`${PICKS}[2].focus()`);
    await key('Enter');
    const got = JSON.stringify(await called('share:pick'));
    check('enter: Enter on an item sends it', got === '[["window:2:0"]]', got);
  },
  async close() {
    await load(undefined, sources(ONE));
    await trapClose();
    await click(T('share.cancel'));
    const cancel = await closed();
    await key('Escape');
    const esc = await closed();
    await js(`document.querySelector('header button').click()`);
    check('close: «Cancel», Esc and ✕ close the window, and send nothing', cancel === 1 && esc === 2 && (await closed()) === 3 && (await called('share:pick')).length === 0, `${cancel} ${esc} ${await closed()}`);
  },
  async loading() { // nothing read earlier in this call: the card at once, «Gathering…» until the list comes
    await load(undefined, sources([], false));
    const before = [await shown(T('share.loading')), (await picks()).length, await goOn()];
    await emit('share', ONE);
    await sleep(100);
    const after = [await shown(T('share.loading')), (await picks()).map(t => t[2]), await js(`document.activeElement === ${PICKS}[0]`), await goOn()];
    check('loading: «Gathering…», nothing to pick, «Share» off; the list comes: the first screen chosen and focused, «Share» on',
      JSON.stringify(before) === '[true,0,false]' && JSON.stringify(after) === '[false,["true","false","false"],true,true]', JSON.stringify({ before, after }));
  },
  async refresh() { // the list read earlier, then the fresh one: the pictures change in place, a closed window greys, a new one goes last
    await load(undefined, sources(ONE, false));
    const before = await shown(T('share.loading'));
    await emit('share', [source('window:3:0', 'Нове', false, '#333'), source('screen:0:0', 'Screen 1', true, '#111'), WINDOWS[1]]);
    await sleep(100);
    const rows = await js(`${PICKS}.map(b => [b.textContent.trim(), b.disabled])`);
    const got = [before, rows, await preview()];
    check('refresh: no «Gathering…» with a list to show; the fresh list keeps the rows in place, greys the closed one, adds the new one last, the picture renewed',
      JSON.stringify(got) === JSON.stringify([false, [[T('share.screen'), false], ['Блокнот', true], ['Таблиця.xlsx', false], ['Нове', false]], [svg('#111'), T('share.screen')]]), JSON.stringify(got));
  },
  async gone() { // the chosen window closed meanwhile: «Share» off, the greyed row not chosen by a click
    await load(undefined, sources(ONE, false));
    await click('Блокнот');
    await emit('share', [ONE[1], WINDOWS[1]]);
    await sleep(100);
    const off = await goOn();
    await js(`${PICKS}[1].click()`);
    const pressed = (await picks()).map(t => t[2]);
    await click('Таблиця.xlsx');
    check('gone: the chosen one closed, «Share» off; a click on it does nothing; another one chosen, «Share» on',
      !off && JSON.stringify(pressed) === '["false","true","false"]' && (await goOn()), JSON.stringify({ off, pressed }));
  },
  async text() { // a window's title is Teams' or any program's text: shown as it is, never as markup
    const name = '<img src=x onerror="window.__hit = 1">';
    await load(undefined, sources([source('screen:0:0', 'Screen 1', true, '#864'), source('window:9:0', name, false, '#468')]));
    await click(name);
    check('text: a window\'s name with markup is shown literally, in the list and large', (await shown(name)) && (await js(`document.querySelector('aside .what').textContent`)) === name && !(await js(`window.__hit`)));
  },
};
});
