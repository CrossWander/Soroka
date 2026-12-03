// The screen picker's states for shots.cjs (the window is 760x560): one screen with windows, two screens, and a window
// picked by a click. Tiny data: pictures, one of them 4:3 to show the letterboxing of a window that is not 16:9.
const svg = (fill, w = 16) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="9"><rect width="${w}" height="9" fill="${fill}"/><rect x="1" y="1" width="4" height="2" fill="white"/></svg>`).toString('base64')}`;
const source = (id, name, screen, fill, w) => ({ id, name, screen, thumb: svg(fill, w) });
const over = list => ({ answers: { 'share:sources': list } });
const windows = [source('window:1:0', 'Блокнот', false, '#468', 12), source('window:2:0', 'Таблиця.xlsx', false, '#684'), source('window:3:0', 'Дуже довга назва вікна, що не вміщується у плитку', false, '#846')];

module.exports = {
  widths: [760], height: 560, ready: `!!document.querySelector('footer button')?.textContent`,
  states: {
    oneAndWindows: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), ...windows]) },
    two: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), source('screen:1:0', 'Screen 2', true, '#648')]) },
    picked: { over: over([source('screen:0:0', 'Screen 1', true, '#864'), ...windows]), act: `document.querySelectorAll('.tile')[2].click()` },
  },
};
