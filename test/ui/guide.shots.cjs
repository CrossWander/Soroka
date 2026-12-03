// The guide's screenshots (shots.cjs): its four steps, step 2 with the AI found and without, a save that failed, the band at
// the window's top; over a Teams window as wide as a usual one and as a narrow one.
const { T } = require('./stub-main.cjs');

const GUIDE = { ai: { ready: true, name: 'Claude Code' }, aiOff: false, jiraUrl: 'https://jira.example.com', quietFrom: '', quietTo: '', remindAfter: '240', digestAt: '' };
const over = (g = {}, more = {}) => ({ answers: { 'guide:get': { ...GUIDE, ...g } }, ...more });
module.exports = { widths: [1000, 600], height: 800, ready: `document.documentElement.classList.contains('ready') && !!document.getElementById('title')?.textContent`,
  states: {
    s1: { over: over() },
    s2: { query: { at: '2' }, over: over() },
    s2none: { query: { at: '2' }, over: over({ ai: { ready: false, name: '' }, jiraUrl: '', quietFrom: '22:00', quietTo: '07:00', digestAt: '18:00' }) },
    s2error: { query: { at: '2' }, over: over({}, { fail: ['settings:set'] }), act: `document.querySelector('input[aria-label="${T('set.quiet')}"]').click()` },
    s3: { query: { at: '3' }, over: over() },
    s4: { query: { at: '4' }, over: over() },
    framed: { query: { at: '2' }, over: over(), act: `__stub.emit('frame', { top: 48, right: 138 })` },
  } };
