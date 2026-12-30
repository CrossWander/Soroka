// electron test/ui/sharing.mts: the controls of the user's own share (web/sharing) against a stand-in of the app (lib.mts). What main sends
// each second is the `sharing` event. A button is found by its action, its name is what it says to a screen reader.
import { createRequire } from 'node:module';
import { BrowserWindow } from 'electron';
import { run, lit } from './lib.mts';

const { drawRow } = createRequire(import.meta.url)('../../dist/shareRow.js');
// Teams' page as far as the row needs it: the rail, the pane of the chats (its list by the role, deep in it), the theme on an element of its own
const TEAMS = `<body style="margin:0"><div class="provider" style="display:flex;height:100vh;--colorNeutralBackground1:#292929;--colorNeutralBackground4:#0a0a0a;--colorNeutralForeground1:#ffffff">
  <div data-tid="app-layout-area--nav" style="width:68px"></div>
  <div id="pane" style="box-sizing:border-box;width:340px;height:100%;display:flex;flex-direction:column;padding:10px"><h2>Чат</h2><div id="scroll" style="flex:1;min-height:0;overflow:auto"><div role="tree" style="height:3000px"></div></div></div>
  <main style="flex:1"></main></div>`;

type Hit = { x: number; y: number; width: number; height: number };
type Box = { look: string; width: number; height: number; hit: Hit; open: boolean };
const PIC = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

run('dist/ui/sharing/index.html', `true`, ({ T, sleep, js, load, called, emit, check, size }) => {
const view = (over = {}) => ({ look: 'tab', since: Date.now() - 192_050, paused: false, canPause: true, gone: false, mic: true, name: 'Екран 1', pic: PIC, ...over });
const send = async (over?: object) => { await emit('sharing', view(over)); await sleep(80); };
const boxes = async (): Promise<Box[]> => (await called('sharing:box')).map(a => a[0]);
const last = async () => (await boxes()).at(-1)!;
const acts = async () => (await called('sharing:act')).map(a => a[0]).join();
const press = (act: string) => js(`document.querySelector('[data-act="${act}"]').click()`);
const tab = () => js(`document.querySelector('button.tab').click()`);
const buttons = () => js(`[...document.querySelectorAll('[data-act]')].map(b => b.dataset.act + ':' + b.getAttribute('aria-label')).join('|')`);
const opened = () => js(`document.getElementById('box').classList.contains('open')`);
// a pointer event on an element, at a place of the screen
const point = (type: string, selector: string, x = 0, y = 0) => js(`document.querySelector(${lit(selector)}).dispatchEvent(new PointerEvent(${lit(type)}, { bubbles: ${!/enter|leave/.test(type)}, button: 0, pointerId: 1, screenX: ${x}, screenY: ${y}, clientX: ${x}, clientY: ${y} }))`);
const drags = async () => (await called('sharing:drag')).map(a => a[0]).join();
const tips = () => js(`[...document.querySelectorAll('.tip')].map(e => e.textContent).join()`);

return {
  async closed() { // the window has its open size from the start, and is cut to the tab at its right edge
    await load(); await send(); await sleep(450);
    const all = await boxes(), b = all[0]; await size(b.width, b.height);
    const r = await js(`(t => { const r = t.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, text: t.textContent }; })(document.querySelector('button.tab'))`);
    check('closed: one box, the open size, the hit just around the tab at the right edge, with the time on it', all.length === 1 && !b.open && b.look === 'tab' && b.hit.x + b.hit.width === b.width && r.right === b.width
      && b.hit.x <= r.x && b.hit.width < 110 && b.hit.y <= r.y && b.hit.y + b.hit.height >= r.bottom && b.width > 300 && r.text === '3:12', JSON.stringify({ all, r }));
  },
  async row() { // under the chats list (src/shareRow.ts): no page of ours but a part of Teams'
    const win = new BrowserWindow({ show: false, width: 1000, height: 700, webPreferences: { offscreen: true } }), p = win.webContents, at = (code: string) => p.executeJavaScript(code, true);
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(TEAMS)}`);
    const draw = (row: object | null) => at(`(${drawRow})([${lit(row)}, 'act'])`), look = () => at(`(e => { if (!e) return null; const r = e.getBoundingClientRect(), s = document.getElementById('scroll').getBoundingClientRect(), v = e.querySelector('video');
      return { in: r.left > 68 && r.right < 408 && r.width > 280 && r.height > 40 && r.bottom < innerHeight, above: s.bottom <= r.top, top: e.contains(document.elementFromPoint(r.left + 90, r.top + 20)), colours: [getComputedStyle(e).backgroundColor, getComputedStyle(e).color].join(' '), text: e.innerText.replace(/\\s+/g, ' '), playing: v.videoWidth > 0 && !v.paused }; })(document.getElementById('tb-own'))`);
    const row = { time: '3:12', note: '', paused: false, label: 'Показ', name: 'Екран 1', stop: 'Зупинити', other: { act: 'pause', label: 'Пауза' } };
    const bare = await at(`document.getElementById('scroll').getBoundingClientRect().bottom`);
    await at(`(c => { c.width = 320; c.height = 180; const g = c.getContext('2d'); window.t = setInterval(() => { g.fillStyle = '#' + (Date.now() % 900 + 100); g.fillRect(0, 0, 320, 180); }, 50); window.__tbShare = c.captureStream(); window.did = []; window.act = a => did.push(a); })(document.createElement('canvas'))`);
    await draw(row); await sleep(400); const on = await look();
    check('row: in the pane of the chats, the list ends above it, on top of all, in the colours of Teams\' theme, the picture playing', JSON.stringify(on) === JSON.stringify({ in: true, above: true, top: true, colours: 'rgb(41, 41, 41) rgb(255, 255, 255)', text: 'Показ 3:12', playing: true }), JSON.stringify(on));
    await at(`document.querySelectorAll('#tb-own button').forEach(b => b.click())`); await draw({ ...row, paused: true, note: 'Пауза' }); await sleep(100);
    const still = await look(), did = await at('did.join()');
    check('row: the buttons say what they do; on a pause the picture stands', did === 'pause,stop' && !still.playing && still.text.endsWith('Пауза'), JSON.stringify({ did, still }));
    await at(`document.getElementById('pane').style.display = 'none'`); await draw(row); const away = await at(`document.getElementById('tb-own').checkVisibility()`);
    await at(`document.getElementById('pane').style.display = 'flex'`); await draw(row); const back = await at(`document.getElementById('tb-own').checkVisibility()`);
    await draw(null); const left = await at(`[document.querySelectorAll('[id^="tb-own"], [data-tb-own-pane]').length, document.getElementById('scroll').getBoundingClientRect().bottom]`);
    check('row: not over a page with no chats list, there again with it; over, and nothing of it is left', !away && back && left[0] === 0 && left[1] === bare, JSON.stringify({ away, back, left, bare }));
    win.destroy();
  },
  async whole() { // back to the window the other checks have
    await size(1000, 1000);
  },
  async noTitles() { // Chromium draws a title in a window of its own, which the viewers would see
    for (const look of ['tab', 'card', 'panel']) { await load(); await send({ look }); check(`noTitles ${look}: no title anywhere`, await js(`!document.querySelector('[title], title:not(head title)')`)); }
  },
  async opens() {
    await load(); await send(); await tab(); await sleep(60);
    const open = await last(), names = await buttons();
    check('opens: a press opens it: all of it takes the mouse at once, but for the room of a tip; microphone, pause, stop', open.open && open.hit.x === 47 && open.hit.y === 20 && open.hit.x + open.hit.width === open.width && open.hit.y + open.hit.height === open.height
      && names === [`mic:${T('sharing.micOn')}`, `pause:${T('sharing.pause')}`, `stop:${T('sharing.stop')}`].join('|'), JSON.stringify({ open, names }));
    await press('mic'); await press('pause'); await press('stop');
    check('opens: each button asks main for its own', await acts() === 'mic,pause,stop', await acts());
    await tab(); await sleep(100);
    const sliding = await last();
    await sleep(500);
    const shut = await last();
    check('opens: a second press closes it; the window is cut only once it has slid back', sliding.open && !shut.open && shut.hit.width < 110, JSON.stringify({ sliding, shut }));
  },
  async folds() { // the narrow panel by itself, 3 s after the mouse has left; not while the mouse is on it
    await load(); await send(); await tab(); await point('pointerenter', '#box'); await point('pointerleave', '#box'); await sleep(1500);
    const still = await opened(); await point('pointerenter', '#box'); await sleep(2000);
    const back = await opened(); await point('pointerleave', '#box'); await sleep(3300);
    check('folds: 3 s after the mouse has left, and a return in between counts anew', still && back && !await opened(), JSON.stringify({ still, back }));
    await load(); await send({ look: 'card' }); await tab(); await point('pointerleave', '#box'); await sleep(3300);
    check('folds: the card stays till it is pressed', await opened());
  },
  async paused() {
    await load(); await send({ paused: true });
    check('paused: the way on in the pause\'s place, amber', (await buttons()).includes(`pause:${T('sharing.resume')}`) && await js(`document.getElementById('box').classList.contains('warn')`), await buttons());
    await send({ canPause: false });
    check('paused: Teams that cannot pause has no button for it', await buttons() === [`mic:${T('sharing.micOn')}`, `stop:${T('sharing.stop')}`].join('|'), await buttons());
    await send({ mic: false });
    check('paused: a microphone that is off says so', (await buttons()).startsWith(`mic:${T('sharing.micOff')}`), await buttons());
  },
  async gone() { // the shared window minimized: opened by itself, with the way back; back again, it closes
    for (const look of ['tab', 'card', 'panel']) {
      await load(); await send({ look, gone: true });
      const open = await opened(), names = await buttons(), says = await js(`document.body.textContent`);
      await press('show');
      check(`gone ${look}: opens by itself, says so and offers the window back`, open && names.includes(`show:${T('sharing.show')}`) && !names.includes('pause') && says.includes(T('sharing.gone')) && await acts() === 'show', JSON.stringify({ open, names, says }));
    }
    await load(); await send({ gone: true }); await send(); check('gone: the window back, it closes', !await opened());
  },
  async drag() { // by any place but a button, the tab too; a press that did not move is a press
    await load(); await send();
    await point('pointerdown', 'button.tab', 500, 300); await point('pointermove', 'button.tab', 501, 301);
    const none = await drags();
    await point('pointermove', 'button.tab', 500, 330).catch(() => {}); await point('pointermove', '#box', 500, 350); await point('pointerup', '#box', 500, 350); await tab();
    const did = await drags(), after = await opened();
    await tab();
    check('drag: not before 4 px, then start, each move, the end; the click it ends with opens nothing, the next one does', none === '' && did === 'start,move,move,end' && !after && await opened(), JSON.stringify({ none, did, after }));
    await load(); await send({ look: 'panel' });
    await point('pointerdown', '[data-act="stop"]', 10, 10); await point('pointermove', '#box', 90, 90); await point('pointerup', '#box', 90, 90);
    check('drag: not from a button', await drags() === '', await drags());
  },
  async tip() {
    await load(); await send(); await tab(); await sleep(400);
    await point('pointerenter', '[data-act="stop"]');
    await sleep(50);
    const room = (await last()).hit;
    const r = await js(`(t => { const r = t.getBoundingClientRect(), b = document.querySelector('[data-act="stop"]').getBoundingClientRect(); return [t.textContent, r.top >= 0, r.left >= 0, r.bottom <= b.top]; })(document.querySelector('.tip'))`);
    await point('pointerleave', '[data-act="stop"]'); await sleep(50);
    const shut = (await last()).hit;
    check('tip: over the button, inside the window; gone with the mouse', JSON.stringify(r) === JSON.stringify([T('sharing.stop'), true, true, true]) && await tips() === '', JSON.stringify(r));
    check('tip: the window has its room only while it is there', room.x === 0 && room.y === 0 && shut.x === 47 && shut.y === 20, JSON.stringify({ room, shut }));
    for (const look of ['tab', 'panel']) {
      await load(); await send({ look }); if (look === 'tab') { await tab(); await sleep(400); }
      await point('pointerenter', '[data-act="mic"]'); await sleep(50);
      const left = await js(`document.querySelector('.tip').getBoundingClientRect().left`);
      check(`tip ${look}: the first button's long one is not cut at the left`, left >= 0, String(left));
    }
  },
  async panel() { // always open; nearly out of sight 2.5 s after the mouse has left it, never while there is something to do
    await load(); await send({ look: 'panel' });
    const b = await last(), dim = () => js(`getComputedStyle(document.getElementById('box')).opacity`);
    await sleep(2500); const first = await dim(); await sleep(2100); const idle = await dim();
    await point('pointerenter', '#box'); await sleep(500); const over = await dim();
    check('panel: open, all of it takes the mouse; dims after 4 s, full under the mouse', b.open && b.hit.x + b.hit.width === b.width && b.hit.x < 10 && first === '1' && Number(idle) < 0.45 && over === '1', JSON.stringify({ b, first, idle, over }));
    await point('pointerleave', '#box'); await sleep(3100); await send({ look: 'panel', paused: true }); await sleep(500);
    check('panel: on a pause it does not dim', await dim() === '1', await dim());
  },
  async looks() { // the setting changed during a share
    await load(); await send(); await sleep(450); await send({ look: 'card' }); await sleep(450); await send({ look: 'panel' }); await sleep(100);
    const got = (await boxes()).map(b => `${b.look} ${b.open} ${b.hit.x < 10}`);
    check('looks: each is told with its own size, the tabs closed', JSON.stringify([...new Set(got)]) === JSON.stringify(['tab false false', 'card false false', 'panel true true']), JSON.stringify(got));
  },
  async widens() { // 9:59 → 10:00: the tab is wider, and the hit with it
    await load(); await emit('sharing', view({ since: Date.now() - 598_500 })); await sleep(300);
    const was = await last(); await sleep(2700);
    const now = await last();
    check('widens: ten minutes in, the box and the hit grow with the time', now.hit.width > was.hit.width && now.hit.x + now.hit.width === now.width, JSON.stringify({ was, now }));
  },
};
});
