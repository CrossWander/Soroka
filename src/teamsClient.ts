// Teams' own commands called in its page: its Apollo client, its translator and its settings, taken from the page's React context, and the documents
// built by hand, as the page's own parser is out of reach. Teams does the work: no request and no token of Soroka's.
// ponytail: an inner API of Teams, as teams.openAt's: a caller must do without it.

export type Services = { client?: any; core?: { get(section: string): any }; i18n?: { stringTranslate(ns: string, key: string): string } };
// Runs in Teams' page. The ones nearest to the page's root: the app's own, a part of the page may have others.
const services = (): Services => {
  const el = document.querySelector('[data-tid="app-bar-wrapper"]') as any, key = el && Object.keys(el).find(k => k.startsWith('__reactFiber$'));
  const found: Services = {};
  for (let f = key ? el[key] : null; f; f = f.return) {
    const v = f.memoizedProps?.value, i18n = typeof v?.stringTranslate === 'function' ? v : v?.i18n;
    if (typeof v?.client?.mutate === 'function' && typeof v.client.query === 'function') found.client = v.client;
    if (typeof i18n?.stringTranslate === 'function') found.i18n = i18n;
    if (typeof v?.coreSettings?.get === 'function') found.core = v.coreSettings;
  }
  return found;
};
// fn for teams.run, given them after its argument; serialized as all of run's: nothing from its module inside
export const withServices = (fn: (arg: any, s: Services) => unknown) => `arg => (${fn})(arg, (${services})())`;

const name = (value: string) => ({ kind: 'Name', value }), variable = (v: string) => ({ kind: 'Variable', name: name(v) });
type Field = string | [name: string, fields: Field[]]; // '... on X' for the fields of one type
const select = (fields: Field[]): object => ({ kind: 'SelectionSet', selections: fields.map(f => {
  const [n, own] = typeof f === 'string' ? [f] : f, inner = own && { selectionSet: select(own) };
  return n.startsWith('... on ') ? { kind: 'InlineFragment', typeCondition: { kind: 'NamedType', name: name(n.slice(7)) }, directives: [], ...inner }
    : { kind: 'Field', name: name(n), arguments: [], directives: [], ...inner };
}) });
// One field (none under it: a plain value) with its arguments, each a variable of the same name: `mutation <title>($a: A!) { <field>(a: $a) { … } }`
export const operation = (kind: 'mutation' | 'query', title: string, field: string, args: Record<string, string>, fields: Field[]) => ({ kind: 'Document', definitions: [{
  kind: 'OperationDefinition', operation: kind, name: name(title), directives: [],
  variableDefinitions: Object.entries(args).map(([v, t]) => {
    const type = { kind: 'NamedType', name: name(t.replace('!', '')) };
    return { kind: 'VariableDefinition', variable: variable(v), directives: [], type: t.endsWith('!') ? { kind: 'NonNullType', type } : type };
  }),
  selectionSet: { kind: 'SelectionSet', selections: [{ kind: 'Field', name: name(field), directives: [],
    arguments: Object.keys(args).map(v => ({ kind: 'Argument', name: name(v), value: variable(v) })), ...(fields.length && { selectionSet: select(fields) }) }] } }] });

// Teams' error for the log, without what is the user's: GraphQL quotes a value it refuses (its own reason stands after the last "; "),
// a file's error may have the file's name (with a number of Teams' before the extension), its address or its path
export const wordless = (e: string, names: string[] = []) => names.flatMap(n => [n, encodeURIComponent(n), encodeURI(n), n.replace(/\.[^.]*$/, '')]).filter(n => n.length > 2).sort((a, b) => b.length - a.length).reduce((s, n) => s.replaceAll(n, '…'), e)
  .replace(/(got invalid value )[\s\S]*(?=; )/, '$1…').replace(/\S*[/\\]\S*/g, '…').slice(0, 200);
