// The states of the tray icon's panel for shots.mts. The window is clear in the app; here the page has the harness window's own background.
import path from 'path';
import { createRequire } from 'module';
import type { Spec } from './shots.mts';
import { lit } from './lib.mts';
const icon = `data:image/png;base64,${(createRequire(import.meta.url)(path.join(import.meta.dirname, '..', '..', 'dist', 'icon.js')) as { png(size: number): Buffer }).png(72).toString('base64')}`; // as main gives it
const PEOPLE = ['Олена Приклад', 'Команда каси · Загальний', 'Марко Тест', 'Ірина Зразок', 'Петро Тест', 'Нарада про довгий-довгий звіт за тиждень'];
export const view = (over: object = {}) => ({ head: 'Teams підключено', mode: 'ШІ лише за кнопкою', alerts: [], count: 0, quiet: '', ready: true, status: { availability: 'Available', activity: 'Available' },
  recent: PEOPLE.map((title, i) => ({ at: 100 + i, time: `1${i}:42`, title, open: i !== 2 })), ...over });
const at = (over: object = {}, then = '') => ({ query: { icon }, act: `(async () => { __stub.emit('tray', ${lit(view(over))}); await new Promise(r => setTimeout(r, 80)); ${then}; await new Promise(r => setTimeout(r, 80)); })()` });

export default {
  widths: [352],
  height: 800,
  ready: `true`,
  states: {
    usual: at(), replies: at({ count: 2, status: { availability: 'Busy', activity: 'InACall' }, alerts: [{ act: 'others', label: 'Без відео інших' }] }),
    status: at({}, `document.querySelector('.status .line').click()`), recent: at({}, `document.querySelector('.recent').scrollTo(0, 999)`),
    quiet: at({ quiet: '12:48', status: { availability: 'DoNotDisturb', activity: 'DoNotDisturb' }, recent: [] }),
    night: at({ mode: 'ШІ лише за кнопкою · не турбувати до 08:00' }),
    login: at({ head: 'Teams просить увійти знову', ready: false, status: null, alerts: [{ act: 'signIn', label: 'Увійти в Teams знову' }] }),
    unknown: at({ status: null }),
  },
} satisfies Spec;
