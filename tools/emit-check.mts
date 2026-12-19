// A move between files changes no code: compares two `npx tsc -p . --outDir <dir>` emits of src/ up to the import/export
// plumbing, and reports in-page code (serialized into Teams' page) that reads anything of its module.
// node tools/emit-check.mts <beforeDir> <afterDir>; exit 0 only when nothing differs and the in-page report is empty.
// Not shipped (outside build.files). docs/superpowers/plans/2026-12-03-split-main-teams.md, Task 0.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type * as TS from './vue-check/node_modules/typescript/lib/typescript.js';
const ts = createRequire(import.meta.url)(path.join(import.meta.dirname, 'vue-check/node_modules/typescript')) as typeof TS; // 6.x: the repo's TypeScript 7 has no JS API

const dirs = process.argv.slice(2, 4).map(d => path.resolve(d));
if (dirs.length < 2) { console.error('usage: node tools/emit-check.mts <beforeDir> <afterDir>'); process.exit(2); }

type Fn = TS.ArrowFunction | TS.FunctionExpression | TS.FunctionDeclaration;
type Require = TS.CallExpression & { arguments: [TS.StringLiteral] }; // require('…')
type File = { rel: string; sf: TS.SourceFile; imports: Map<string, string> };
type Line = { file: string; name: string | null | undefined; text: string }; // a statement or a channel, as compared

const printer = ts.createPrinter({ removeComments: true });
const isFn = (n: TS.Node | undefined): n is Fn => !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n));
const isRequire = (e: TS.Node | undefined): e is Require => !!e && ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'require' && ts.isStringLiteral(e.arguments[0]);
// `const x_1 = require('./x')`, `const teams = __importStar(require('./teams'))`, `const node_fs_1 = __importDefault(require('node:fs'))`
const requireOf = (e: TS.Node | undefined) => isRequire(e) ? e
  : e && ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text.startsWith('__import') && isRequire(e.arguments[0]) ? e.arguments[0] : undefined;
const exportsName = (n: TS.Node | undefined) => n && ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'exports' ? n.name.text : undefined;
const assign = (e: TS.Node | undefined): e is TS.BinaryExpression => !!e && ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken;
const commas = (e: TS.Expression): TS.Expression[] => ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.CommaToken ? [...commas(e.left), ...commas(e.right)] : [e];

function load(root: string) {
  const files = new Map<string, File>();
  for (const rel of fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.js'))) {
    const sf = ts.createSourceFile(rel, fs.readFileSync(path.join(root, rel), 'utf8'), ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    const imports = new Map<string, string>(); // binding → the file it requires ('' outside the emit)
    for (const st of sf.statements) if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
      const r = requireOf(d.initializer);
      if (r && ts.isIdentifier(d.name)) imports.set(d.name.text, r.arguments[0].text.startsWith('.') ? path.posix.join(path.posix.dirname(rel), `${r.arguments[0].text}.js`) : '');
    }
    files.set(rel, { rel, sf, imports });
  }
  return files;
}

// x_1.name / teams.name / exports.name → name, (0, x_1.name) → name, node_fs_1.default → node_fs; comments and whitespace out.
// ponytail: an import's name meets a local one of the same name (teams.openActivity, main's openActivity); tsc checks which is meant
function norm(f: File, node: TS.Node) {
  const ref = (n: TS.Node) => ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === 'exports' || f.imports.has(n.expression.text))
    ? ts.factory.createIdentifier(n.name.text === 'default' ? n.expression.text.replace(/_\d+$/, '') : n.name.text) : undefined;
  const out = ts.transform(node, [ctx => root => ts.visitNode(root, function visit(n): TS.Node {
    const e = ts.isParenthesizedExpression(n) && ts.isBinaryExpression(n.expression) && n.expression.operatorToken.kind === ts.SyntaxKind.CommaToken
      && ts.isNumericLiteral(n.expression.left) && n.expression.left.text === '0' && ref(n.expression.right);
    return e || ref(n) || ts.visitEachChild(n, visit, ctx);
  })]);
  const text = printer.printNode(ts.EmitHint.Unspecified, out.transformed[0], f.sf).replace(/\s+/g, ' ').trim();
  out.dispose();
  return text;
}

// Top-level statements and IPC/app channels, with what tsc adds for imports and exports left out.
function collect(files: Map<string, File>) {
  const stmts: Line[] = [], channels: Line[] = [];
  for (const f of files.values()) {
    const add = (name: string | undefined, text: string) => stmts.push({ file: f.rel, name, text });
    const chain: string[] = [], given = new Set<string | undefined>();
    for (const st of f.sf.statements) {
      if (ts.isExpressionStatement(st) && ts.isStringLiteral(st.expression) && st.expression.text === 'use strict') continue;
      if (ts.isVariableStatement(st)) {
        const ds = st.declarationList.declarations;
        if (ds.every(d => requireOf(d.initializer) || (ts.isIdentifier(d.name) && /^__\w+$/.test(d.name.text)))) continue; // imports, tsc's helpers
        for (const d of ds) {
          const name = ts.isIdentifier(d.name) ? d.name.text : undefined;
          if (name) given.add(name);
          add(name, d.initializer ? `${norm(f, d.name)} = ${norm(f, d.initializer)}` : norm(f, d.name));
        }
        continue;
      }
      if (ts.isExpressionStatement(st)) {
        const e = st.expression;
        if (ts.isCallExpression(e) && e.getText(f.sf).startsWith('Object.defineProperty(exports,')) { // __esModule, re-exports
          if (ts.isStringLiteral(e.arguments[1])) given.add(e.arguments[1].text);
          continue;
        }
        const parts = commas(e);
        if (parts.every((p): p is TS.BinaryExpression => assign(p) && !!exportsName(p.left))) {
          let last = e; const names: string[] = [];
          while (assign(last) && exportsName(last.left)) { names.push(exportsName(last.left)!); last = last.right; }
          if (ts.isVoidExpression(last)) { chain.push(...names); continue; } // exports.a = exports.b = void 0
          for (const p of parts) {
            const name = exportsName(p.left);
            if (ts.isIdentifier(p.right) && p.right.text === name) continue; // exports.a = a
            given.add(name);
            add(name, `${name} = ${norm(f, p.right)}`); // export const a = 1 → exports.a = 1, as `const a = 1` would be
          }
          continue;
        }
      }
      if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) given.add(st.name?.text);
      add((st as Partial<TS.DeclarationStatement>).name?.text, norm(f, st));
    }
    for (const name of chain) if (!given.has(name)) add(name, name); // export let a; (only in the void 0 chain) as `let a;`
    (function walk(n: TS.Node) {
      if (ts.isCallExpression(n) && /(handle|\.on)\)?$/.test(n.expression.getText(f.sf))) {
        const callee = norm(f, n.expression);
        if (['handle', 'ipcMain.on', 'ipcMain.handle', 'app.on'].includes(callee) && n.arguments[0])
          channels.push({ file: f.rel, name: null, text: `${callee}(${norm(f, n.arguments[0])})` });
      }
      ts.forEachChild(n, walk);
    })(f.sf);
  }
  return { stmts, channels };
}

// ---------- in-page code ----------
// A serializer puts a parameter into a template given to executeJavaScript (run, runOn), or hands it on to one (waitFor).
// What a call passes there runs in the page: an inline function, or one found by its name (HIDE, header, gifTab, storePage).
const fnName = (n: TS.Node) => ts.isFunctionDeclaration(n) ? n.name?.text : isFn(n) && ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text : undefined;
const paramOf = (id: TS.Identifier) => { // the named function whose parameter id is, and its index
  for (let n = id.parent; n; n = n.parent) if (isFn(n)) {
    const i = n.parameters.findIndex(p => ts.isIdentifier(p.name) && p.name.text === id.text);
    if (i >= 0) return { fn: fnName(n), i };
  }
};
const where = (f: File, n: TS.Node) => `${f.rel}:${f.sf.getLineAndCharacterOfPosition(n.getStart(f.sf)).line + 1}`;

function inPage(files: Map<string, File>) {
  // keyed by `file#name`, set only so; asked for with what target() did not find too (undefined): none
  const defs = new Map<string | undefined, TS.Node[]>(), calls: { f: File; n: TS.CallExpression }[] = [], serial = new Map<string | undefined, Set<number>>(),
    found = new Map<TS.Node, { f: File; why: string }>(), report = new Set<string>();
  for (const f of files.values()) (function walk(n: TS.Node) {
    const name = fnName(n);
    if (name) defs.set(`${f.rel}#${name}`, [...(defs.get(`${f.rel}#${name}`) ?? []), n]);
    if (ts.isCallExpression(n)) calls.push({ f, n });
    ts.forEachChild(n, walk);
  })(f.sf);
  const target = (f: File, e: TS.Expression) => { // a callee or an argument as `file#name`
    if (ts.isParenthesizedExpression(e) && ts.isBinaryExpression(e.expression)) e = e.expression.right; // (0, x_1.name)
    if (ts.isIdentifier(e)) return `${f.rel}#${e.text}`;
    if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression)) {
      const file = e.expression.text === 'exports' ? f.rel : f.imports.get(e.expression.text);
      if (file) return `${file}#${e.name.text}`;
    }
  };
  const mark = (f: File, id: TS.Identifier, { fn, i }: { fn: string | undefined; i: number }) => {
    if (!fn) return void report.add(`${where(f, id)}: ${id.text} goes into the page from an unnamed function's parameter`);
    serial.set(`${f.rel}#${fn}`, (serial.get(`${f.rel}#${fn}`) ?? new Set()).add(i));
  };
  const page = (f: File, e: TS.Expression, why: string) => { // e runs in the page
    if (isFn(e)) return void found.set(e, { f, why });
    const p = ts.isIdentifier(e) && paramOf(e);
    if (p) return mark(f, e as TS.Identifier, p);
    const key = target(f, e), nodes = defs.get(key) ?? [];
    if (!nodes.length) report.add(`${where(f, e)}: cannot see what runs in the page: ${e.getText(f.sf)} (${why})`);
    for (const n of nodes) found.set(n, { f: files.get(key!.split('#')[0])!, why });
  };
  for (const { f, n } of calls) {
    if (!(ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'executeJavaScript' && n.arguments[0])) continue;
    (function walk(t: TS.Node) {
      if (ts.isTemplateSpan(t) && (ts.isIdentifier(t.expression) || isFn(t.expression))) {
        const p = ts.isIdentifier(t.expression) && paramOf(t.expression);
        if (p) mark(f, t.expression as TS.Identifier, p);
        else if (isFn(t.expression) || defs.has(target(f, t.expression))) page(f, t.expression, `\${} at ${where(f, t)}`);
      }
      ts.forEachChild(t, walk);
    })(n.arguments[0]);
  }
  const shape = () => [...serial].map(([k, s]) => k! + [...s]).join();
  for (let seen; seen !== shape();) { // until no new serializer turns up
    seen = shape();
    for (const { f, n } of calls) for (const i of serial.get(target(f, n.expression)) ?? [])
      if (n.arguments[i]) page(f, n.arguments[i], `${norm(f, n.expression)}() at ${where(f, n)}`);
  }
  // Anything of its module inside it: an import (x_1., teams.) or an export (exports.) is not defined in the page.
  for (const [fn, { f, why }] of found) (function walk(n: TS.Node) {
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && (n.expression.text === 'exports' || f.imports.has(n.expression.text)))
      report.add(`${where(f, n)}: ${n.getText(f.sf)} in code run in the page (${why})`);
    ts.forEachChild(n, walk);
  })(fn);
  return { report: [...report], count: found.size };
}

// ---------- the report ----------
const counts = (list: Line[]) => list.reduce((m, x) => m.set(x.text, [...(m.get(x.text) ?? []), x]), new Map<string, Line[]>());
const cut = (s: string, at = 0) => (at > 60 ? '…' : '') + s.slice(Math.max(0, at - 60), at + 140) + (s.length > at + 140 ? '…' : '');
function diff(title: string, a: Line[], b: Line[]) {
  const ca = counts(a), cb = counts(b), onlyA: Line[] = [], onlyB: Line[] = [];
  for (const [k, xs] of ca) onlyA.push(...xs.slice(cb.get(k)?.length ?? 0));
  for (const [k, xs] of cb) onlyB.push(...xs.slice(ca.get(k)?.length ?? 0));
  const n = onlyA.length + onlyB.length;
  console.log(`${title}: ${onlyA.length} only before, ${onlyB.length} only after`);
  for (const x of onlyA) {
    const y = x.name && onlyB.find(y => y.name === x.name);
    if (!y) { console.log(`  - ${x.file}: ${cut(x.text)}`); continue; }
    onlyB.splice(onlyB.indexOf(y), 1);
    let at = 0;
    while (at < x.text.length && x.text[at] === y.text[at]) at++;
    console.log(`  ~ ${x.name} (${x.file} → ${y.file}), from char ${at}:\n      before: ${cut(x.text, at)}\n      after:  ${cut(y.text, at)}`);
  }
  for (const y of onlyB) console.log(`  + ${y.file}: ${cut(y.text)}`);
  return n;
}

const [a, b] = dirs.map(load), ca = collect(a), cb = collect(b);
let bad = diff('top-level statements', ca.stmts, cb.stmts);
bad += diff('handle/ipcMain.on/app.on channels', ca.channels, cb.channels);
const p = inPage(b);
console.log(`in-page (after): ${p.count} functions run in Teams' page, ${p.report.length} problems`);
for (const r of p.report) console.log(`  ! ${r}`);
process.exit(bad || p.report.length ? 1 : 0);
