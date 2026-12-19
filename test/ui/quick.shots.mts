// The quick view's states for shots.mts, at the main window's size under its strip (1100×680 less 34): the chats and the open
// chat as the fixture has them, another chat picked, and one with no messages saved.
import type { Spec } from './shots.mts';
const row = (title: string) => `[...document.querySelectorAll('.row')].find(r => r.querySelector('.n span').textContent === ${JSON.stringify(title)}).click()`;

export default {
  widths: [1100],
  height: 646,
  ready: `!!document.querySelector('.msgs .m')`,
  states: {
    open: {},
    other: { act: row('Олена Приклад') },
    empty: { act: row('Марія Коваль') },
  },
} satisfies Spec;
