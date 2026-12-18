// The quick view's states for shots.cjs, at the main window's size under its strip (1100×680 less 34): the chats and the open
// chat as the fixture has them, another chat picked, and one with no messages saved.
const row = title => `[...document.querySelectorAll('.row')].find(r => r.querySelector('.n span').textContent === ${JSON.stringify(title)}).click()`;

module.exports = {
  widths: [1100],
  height: 646,
  ready: `!!document.querySelector('.msgs .m')`,
  states: {
    open: {},
    other: { act: row('Олена Приклад') },
    empty: { act: row('Марія Коваль') },
  },
};
