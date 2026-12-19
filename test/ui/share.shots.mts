// The screen picker's states for shots.mts (a card 880x520 over a wide call window, 640 over a narrow one): one screen with
// windows, two screens, a window picked by a click, nothing read yet («Gathering…»), and the fresh list after the call's earlier
// one: a closed window greyed in place, a new one last. Tiny data: pictures, one of them 4:3 to show the letterboxing of a
// window that is not 16:9; icons for two windows of three, as programs without one show none.
import type { Spec } from './shots.mts';
const svg = (fill: string, w = 16) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="9"><rect width="${w}" height="9" fill="${fill}"/><rect x="1" y="1" width="4" height="2" fill="white"/></svg>`).toString('base64')}`;
const icon = (fill: string) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect x="1" y="1" width="14" height="14" rx="3" fill="${fill}"/></svg>`).toString('base64')}`;
const source = (id: string, name: string, screen: boolean, fill: string, w?: number, ico = '') => ({ id, name, screen, thumb: svg(fill, w), icon: ico });
const over = (list: object[], fresh = true) => ({ answers: { 'share:sources': { sources: list, fresh } } });
const windows = [source('window:1:0', 'Блокнот', false, '#468', 12, icon('#4a7')), source('window:2:0', 'Таблиця.xlsx', false, '#684', 16, icon('#2a6')),
  source('window:3:0', 'Дуже довга назва вікна, що не вміщується у рядок списку вікон', false, '#846')];

export default {
  widths: [880, 640], height: 520, ready: `!!document.querySelector('footer button')?.textContent`,
  states: {
    oneAndWindows: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), ...windows]) },
    two: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), source('screen:1:0', 'Screen 2', true, '#648'), ...windows]) },
    picked: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), ...windows]), act: `document.querySelectorAll('.row')[1].click()` },
    loading: { over: over([], false) },
    gone: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), ...windows], false),
      act: `__stub.emit('share', ${JSON.stringify([source('screen:0:0', 'Screen 1', true, '#486'), windows[1], windows[2], source('window:4:0', 'Нове вікно', false, '#555', 16, icon('#a64'))])})` },
  },
} satisfies Spec;
