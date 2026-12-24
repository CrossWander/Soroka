// The mail's calendar as pictures (test/ui/shots.mts, the page is web/notices): today with a meeting going on, a day of seven, a
// month not read, the window at its lowest. Made-up meetings about the day of the run.
import type { Spec } from './shots.mts';

const now = new Date(), MIN = 60_000, at = (d: number, h = 0, m = 0) => new Date(now.getFullYear(), now.getMonth(), d, h, m).getTime(), T = now.getDate();
let n = 0;
const meeting = (start: number, end: number, title: string, place = 'Teams', over: object = {}) => ({ id: `m${++n}`, title, place, start, end, allDay: false, join: false, ...over });
const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), BUSY = T > 6 ? T - 6 : T + 6;
const some = Array.from({ length: days }, (_, i) => i + 1).filter(d => d !== T && d !== BUSY && ![0, 6].includes(new Date(at(d)).getDay()))
  .flatMap(d => Array.from({ length: [1, 2, 1, 3, 1, 4][d % 6]! }, (_, i) => meeting(at(d, 10 + i), at(d, 10 + i, 30), 'Щоденна зустріч')));
const meetings = [...some, meeting(Date.now() - 200 * MIN, Date.now() - 185 * MIN, 'Щоденна зустріч'), meeting(Date.now() - 2 * MIN, Date.now() + 28 * MIN, 'Планування кварталу', 'Teams', { join: true }),
  meeting(Date.now() + 60 * MIN, Date.now() + 90 * MIN, 'Звіт за тиждень', 'Кімната 5'), meeting(at(BUSY), at(BUSY + 1), 'День народження відділу', '', { allDay: true }),
  ...['Щоденна зустріч', 'Огляд макетів', 'Дзвінок із постачальником', 'Планування релізу', 'Співбесіда', 'Підсумки дня'].map((name, i) => meeting(at(BUSY, 9 + i), at(BUSY, 9 + i, 30), name, i % 2 ? 'Кімната 5' : 'Teams'))];
const letters = Array.from({ length: 3 }, (_, i) => ({ id: `l${i}`, kind: 'letter', title: 'Олена Приклад', text: '', at: Date.now(), unread: true, opens: true }));
const over = (month: object, read = Date.now() - MIN) => ({ notices: letters, mail: [{ id: 1, kind: 'exchange', name: 'Робоча', user: '', url: '', host: '', server: '', page: true, letters: true, calendar: true, link: false, linkBad: false, linkAway: 0, bad: false }], answers: { 'calendar:get': { meetings: [], read: Array(42).fill(read), reading: false, failed: '', ...month } } });
const tab = `__stub.emit('frame', { top: 48, right: 138 }); document.querySelectorAll('.ptab')[1].click()`;
const busy = `${tab}; setTimeout(() => [...document.querySelectorAll('.cell:not(.out)')][${BUSY - 1}].click(), 200)`;
export default { widths: [360], height: 588, ready: `!!document.querySelector('.line')`,
  states: { today: { over: over({ meetings }), act: tab }, two: { over: over({ meetings: meetings.map((m, i) => ({ ...m, box: i % 2 ? 'Gmail' : 'Робоча' })) }), act: tab }, busy: { over: over({ meetings }), act: busy }, unread: { over: over({ failed: 'mail.notRead' }, 0), act: tab }, none: { over: over({}), act: tab } } } satisfies Spec;
