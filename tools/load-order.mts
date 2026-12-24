// Load-time reads of a module that is still loading (CommonJS cycles in src/): `undefined` as the app starts, which tsc does not
// see. Walks the imports from src/main.ts in their order and lists each imported name read outside any function before its
// module has finished. node tools/load-order.mts; exit 0 only when there is none. Not shipped (outside build.files).
// ponytail: a function called while its module loads is not followed into
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type * as TS from './vue-check/node_modules/typescript/lib/typescript.js';
const ts = createRequire(import.meta.url)(path.join(import.meta.dirname, 'vue-check/node_modules/typescript')) as typeof TS; // as emit-check.mts

const state = new Map<string, 'loading' | 'done'>(), bad: string[] = [];
function load(file: string) {
  if (state.has(file)) return;
  state.set(file, 'loading');
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const from = new Map<string, string>(), order: { target: string; names: string[] }[] = []; // from: an imported name → its file
  for (const s of sf.statements) {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier) || !s.moduleSpecifier.text.startsWith('.')) continue;
    const target = `${path.resolve(path.dirname(file), s.moduleSpecifier.text)}.ts`, c = ts.isImportDeclaration(s) ? s.importClause : undefined;
    if (!fs.existsSync(target) || c?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
    const b = c?.namedBindings, names = [c?.name, ...(!b ? [] : ts.isNamespaceImport(b) ? [b.name] : b.elements.filter(e => !e.isTypeOnly).map(e => e.name))].flatMap(n => (n ? [n.text] : []));
    if (c && !names.length) continue; // types only
    for (const n of names) from.set(n, target);
    order.push({ target, names });
  }
  const values = new Set<string>(), atLoad: TS.Identifier[] = []; // values: names used as such, a type's import is dropped by the compiler
  (function walk(n: TS.Node, inFn: boolean) {
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n) || ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return;
    const p = n.parent as TS.Node | undefined, key = !!p && (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p)) && p.name === n; // x.name, { name: … }
    if (ts.isIdentifier(n) && from.has(n.text) && !key) { values.add(n.text); if (!inFn) atLoad.push(n); }
    ts.forEachChild(n, c => walk(c, inFn || ts.isFunctionLike(n)));
  })(sf, false);
  for (const { target, names } of order) if (!names.length || names.some(n => values.has(n))) load(target);
  for (const n of atLoad) {
    const its = from.get(n.text)!;
    if (state.get(its) !== 'done') bad.push(`${path.basename(file)}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} ${n.text} of ${path.basename(its)}`);
  }
  state.set(file, 'done');
}
load(path.join(import.meta.dirname, '../src/main.ts'));
console.log(`load order: ${state.size} modules, ${bad.length} read while still loading`);
for (const b of bad) console.log(`  ! ${b}`);
process.exit(bad.length ? 1 : 0);
