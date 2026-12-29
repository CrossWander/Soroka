// The mail's list as pictures (test/ui/shots.mts): a few days, the same at the window's top, empty
import type { Spec } from './shots.mts';

const at = (ago: number, h: number, m: number) => { const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(h, m, 0, 0); return d.getTime(); };
const WORDS: Record<string, string> = { 'Олена Приклад': 'Доброго дня! Надсилаю фінальну версію, гляньте, будь ласка, пункт 4', 'Андрій Коваль': 'Привіт, у вкладенні рахунок. Акт потрібен до п’ятниці',
  'Іван Петренко': 'Готово, логін той самий. Якщо не пустить — напишіть', 'Марія Зразок': 'Пропоную четвер о 14:00, кімната 5 або онлайн', 'Новини компанії': '31 грудня працюємо до 16:00' };
const line = (kind: string, title: string, text: string, when: number, unread = false, opens = true) => ({ id: `${when}:${title}`, kind, title, text, words: kind === 'letter' ? WORDS[title] : undefined, at: when, unread, opens });
const notices = [line('letter', 'Олена Приклад', 'Договір на підпис', at(0, 16, 23), true), line('meeting', 'Звіт за тиждень', '16:00–16:30 · Кімната 5', at(0, 15, 45)),
  line('letter', 'Андрій Коваль', 'Рахунок за грудень і акт звірки, гляньте до обіду', at(0, 15, 40), true),
  line('letter', 'Іван Петренко', 'Доступ до тестового стенда', at(0, 11, 5)), line('meeting', 'Планування спринту', '10:00–10:30', at(0, 9, 45)), line('letter', 'Марія Зразок', 'Запрошення: планування кварталу', at(1, 17, 52), true),
  line('letter', 'Новини компанії', 'Графік роботи на свята', at(1, 16, 10)), line('meeting', 'Співбесіда', '10:00–11:00', at(4, 9, 45), false, false)];
const box = (id: number, name: string, calendar = false) => ({ id, kind: 'exchange', name, user: name, url: '', host: '', server: '', page: true, letters: true, calendar, bad: false });
const mail = [box(1, 'Робоча', true)], several = [...mail, box(2, 'Gmail')], many = [...several, box(3, 'mail.example.test'), box(4, 'EXAMPLE\\дуже.довгий.логін.користувача')];
const whose = (boxes: { name: string }[]) => notices.map((n, i) => ({ ...n, box: boxes[n.kind === 'meeting' ? 0 : i % boxes.length]!.name }));
const framed = `__stub.emit('frame', { top: 48, right: 138 })`;
export default { widths: [360], height: 640, ready: `!!document.querySelector('.line, .empty')`,
  states: { list: { over: { notices, mail } }, framed: { over: { notices, mail }, act: framed }, empty: { over: { notices: [], mail }, act: framed },
    two: { over: { notices: whose(several), mail: several } }, four: { over: { notices: whose(many), mail: many } } } } satisfies Spec;
