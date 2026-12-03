// electron test/ui/share.cjs [page.html]: the screen picker against a stand-in of the app (lib.cjs), the built page by default.
// A tile is a button with a picture in it; everything else is found by its visible text. The pictures are tiny data: URLs.
const { run } = require('./lib.cjs');

const svg = fill => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="${fill}"/></svg>`).toString('base64')}`;
const source = (id, name, screen, fill) => ({ id, name, screen, thumb: svg(fill) });
// a window comes first in the list on purpose: the screens are still shown (and chosen) first
const WINDOWS = [source('window:1:0', 'Блокнот', false, '#468'), source('window:2:0', 'Таблиця.xlsx', false, '#684')];
const ONE = [WINDOWS[0], source('screen:0:0', 'Screen 1', true, '#864'), WINDOWS[1]];
const TWO = [source('screen:0:0', 'Screen 1', true, '#864'), source('screen:1:0', 'Screen 2', true, '#648')];
const sources = list => ({ answers: { 'share:sources': list } });

run('dist/ui/share/index.html', `!!document.querySelector('footer button')?.textContent`, ({ T, js, load, shown, click, called, key, check }) => {
const TILES = `[...document.querySelectorAll('button img')].map(i => i.parentElement)`;
const tiles = () => js(`${TILES}.map(b => [b.textContent, b.title, b.getAttribute('aria-pressed')])`);
const headings = () => js(`[...document.querySelectorAll('h2')].map(h => h.textContent)`);
const goOn = () => js(`![...document.querySelectorAll('footer button')].find(b => b.textContent === ${JSON.stringify(T('share.go'))}).disabled`);
// the page asks the window to close; here that must not close the harness's window
const trapClose = () => js(`window.__closed = 0; window.close = () => { window.__closed++; }; 0`);
const closed = () => js(`window.__closed`);

return {
  async names() {
    await load(undefined, sources(ONE));
    const one = [await headings(), (await tiles()).map(([text, title]) => [text, title])];
    await load(undefined, sources(TWO));
    const two = [await headings(), (await tiles()).map(([text]) => text)];
    const screen = T('share.screen');
    check('names: «Entire screen» for one screen, «Screen N» for several, windows by name, screens first; the name is the tooltip',
      JSON.stringify(one) === JSON.stringify([[T('share.screens'), T('share.windows')], [[screen, screen], ['Блокнот', 'Блокнот'], ['Таблиця.xlsx', 'Таблиця.xlsx']]])
      && JSON.stringify(two) === JSON.stringify([[T('share.screens')], [T('share.screenN', { n: 1 }), T('share.screenN', { n: 2 })]]), JSON.stringify({ one, two }));
  },
  async chosen() {
    await load(undefined, sources(ONE));
    const first = [(await tiles()).map(t => t[2]), await js(`document.activeElement === ${TILES}[0]`), await goOn()];
    await load(undefined, sources(WINDOWS));
    const windows = [(await tiles()).map(t => t[2]), await js(`document.activeElement === ${TILES}[0]`), await goOn()];
    await load(undefined, sources([]));
    const none = [(await tiles()).length, await headings(), await goOn()];
    check('chosen: the first screen (else window) is chosen and focused, «Share» on; nothing to show, nothing chosen, «Share» off',
      JSON.stringify(first) === '[["true","false","false"],true,true]' && JSON.stringify(windows) === '[["true","false"],true,true]' && JSON.stringify(none) === '[0,[],false]',
      JSON.stringify({ first, windows, none }));
  },
  async pick() {
    await load(undefined, sources(ONE));
    await click('Таблиця.xlsx');
    const pressed = (await tiles()).map(t => t[2]);
    const before = (await called('share:pick')).length;
    await click(T('share.go'));
    const got = JSON.stringify(await called('share:pick'));
    check('pick: a click chooses (one at a time), «Share» sends it', JSON.stringify(pressed) === '["false","false","true"]' && before === 0 && got === '[["window:2:0"]]', JSON.stringify({ pressed, before, got }));
  },
  async doubleClick() {
    await load(undefined, sources(ONE));
    await js(`(b => { b.click(); b.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })(${TILES}[1])`);
    const got = JSON.stringify(await called('share:pick'));
    check('doubleClick: a double click on a tile sends it', got === '[["window:1:0"]]', got);
  },
  async close() {
    await load(undefined, sources(ONE));
    await trapClose();
    await click(T('share.cancel'));
    const cancel = await closed();
    await key('Escape');
    check('close: «Cancel» and Esc close the window, and send nothing', cancel === 1 && (await closed()) === 2 && (await called('share:pick')).length === 0, `${cancel} ${await closed()}`);
  },
  async text() { // a window's title is Teams' or any program's text: shown as it is, never as markup
    const name = '<img src=x onerror="window.__hit = 1">';
    await load(undefined, sources([source('screen:0:0', 'Screen 1', true, '#864'), source('window:9:0', name, false, '#468')]));
    check('text: a window\'s name with markup is shown literally', (await shown(name)) && (await js(`document.querySelectorAll('button img').length`)) === 2 && !(await js(`window.__hit`)));
  },
};
});
