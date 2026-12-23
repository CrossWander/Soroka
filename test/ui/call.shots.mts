// The call card's states for shots.mts: the width of a card window, a height that holds the tallest. The ring is what main
// sends (src/calls.ts ringView), as the stand-in sends it when the page has loaded.
import type { Spec } from './shots.mts';
const call = { kind: 'call', title: 'Олена Приклад', message: '', live: true, buttons: [
  { label: 'Прийняти', reject: false }, { label: 'Відхилити', reject: true }, { label: 'Прийняти з відео', reject: false }, { label: 'Повідомлення', reject: false }] };
const meeting = { kind: 'meeting', title: 'Планування спринту', message: 'Іван Петренко', live: true, buttons: [{ label: 'Приєднатися', reject: false }, { label: 'Закрити', reject: true }] };
const at = (ring: object) => ({ atLoad: [['ring', ring]] });

export default {
  widths: [392],
  height: 300,
  ready: `document.querySelectorAll('.buttons button').length > 0`,
  states: {
    call: { over: at(call) },
    meeting: { over: at(meeting) },
    meetingGone: { over: at({ ...meeting, live: false }) },
    started: { over: at({ kind: 'meeting', title: 'Щоденна нарада', message: '', live: false, at: '09:30', buttons: [{ label: 'Приєднатися', reject: false }] }) },
    mailNow: { over: at({ kind: 'meeting', title: 'Звіт за тиждень', message: '10:00–10:30 · Кімната 5', live: false, now: true, buttons: [{ label: 'Підключитися', reject: false }] }) },
    error: { over: { ...at(call), fail: ['ring:click'] }, act: `document.querySelector('.buttons .yes').click()` },
    long: { over: at({ ...call, title: 'Олександр Олександрович Дуже-Довгоприкладний із відділу зовнішніх зв’язків', message: 'розпочав груповий дзвінок «Щотижнева синхронізація команд» '.repeat(2),
      buttons: [...call.buttons, { label: 'Відповісти повідомленням і додати нагадування', reject: false }] }) },
  },
} satisfies Spec;
