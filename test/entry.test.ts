// Which part of Soroka a command line starts (src/entry.ts): its file run as it is, with a stand-in of what it loads
import fs from 'node:fs';
import { expect, test } from 'vitest';

const run = (args: string[], dev = false) => {
  const did: string[] = [], as = (name: string) => (...a: unknown[]) => { did.push([name, ...a].join(' ')); };
  new Function('process', 'require', fs.readFileSync('src/entry.ts', 'utf8'))({ argv: ['Soroka.exe', ...(dev ? ['.'] : []), ...args], defaultApp: dev || undefined },
    (file: string) => { if (file === './main') did.push('app'); return { removeAll: as('remove'), serve: as('serve'), watchPost: as('watch') }; });
  return did.join();
};

test('a switch counts only as the first word, where Soroka\'s own callers put it; a Teams link stands there, and nothing after it is one', () => {
  for (const dev of [false, true])
    expect([['--mcp-remove'], ['--mcp'], ['--mcp', '--watch-post', 'post:1'], [], ['--hidden']].map(a => run(a, dev))).toEqual(['remove', 'serve', 'watch post:1', 'app', 'app']);
  expect([['msteams:x', '--', '--mcp-remove'], ['msteams:x', '--mcp'], ['--watch-post', 'post:1']].map(a => run(a))).toEqual(['app', 'app', 'app']);
});
