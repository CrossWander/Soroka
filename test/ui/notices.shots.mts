// The bell's list as pictures (test/ui/shots.mts): a few days, the same at the window's top, empty
import type { Spec } from './shots.mts';

const at = (ago: number, h: number, m: number) => { const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(h, m, 0, 0); return d.getTime(); };
const line = (kind: string, title: string, text: string, when: number, fresh = false, opens = true) => ({ id: `${when}:${title}`, kind, title, text, at: when, fresh, opens });
const notices = [line('letter', 'Олена Приклад', 'Договір на підпис', at(0, 16, 23), true), line('meeting', 'Звіт за тиждень', '16:00–16:30 · Кімната 5', at(0, 15, 45), true),
  line('message', 'Андрій Коваль', 'Глянеш задачу до обіду? Там лише питання по датах', at(0, 15, 40), true), line('call', 'Пропущений дзвінок: Іван Петренко', '14:19, 14:25', at(0, 14, 26)),
  line('letter', 'Іван Петренко', 'Доступ до тестового стенда', at(0, 11, 5)), line('letter', 'Марія Зразок', 'Запрошення: планування кварталу', at(1, 17, 52)),
  line('message', 'Команда · Загальний', 'Олена Приклад: реліз 2.4 готовий, гляньте список', at(1, 16, 10)), line('meeting', 'Співбесіда', '10:00–11:00', at(4, 9, 45), false, false)];
const mail = { url: 'https://mail.example.test/owa/', user: 'EXAMPLE\\user', host: 'mail.example.test', bad: false }; // connected: the foot opens it
const framed = `__stub.emit('frame', { top: 48, right: 138 })`;
export default { widths: [360], height: 560, ready: `!!document.querySelector('.line, .empty')`,
  states: { list: { over: { notices } }, framed: { over: { notices }, act: framed }, mail: { over: { notices, mail }, act: framed }, empty: { over: { notices: [], mail }, act: framed } } } satisfies Spec;
