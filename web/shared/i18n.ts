// The app's texts in the chosen language (i18n:get): t(key, vars), plural(n), the locale for dates. `ready` resolves once
// they are in; a language change reloads the page (main.ts updateSettings).
import { invoke } from './bridge';

let strings: Record<string, string> = {};
let rules = new Intl.PluralRules('en');
let lang = 'en', localeTag = 'en-GB';
export const ready = invoke('i18n:get').then(r => {
  strings = r.strings; lang = r.lang; localeTag = r.locale;
  rules = new Intl.PluralRules(lang);
  document.documentElement.lang = lang;
});
export const t = (key: string, vars: Record<string, string | number> = {}) => (strings[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
// noun: the key prefix of its forms (`msg.one`, `msg.few`…), as the language's plural rules pick them; the number first, or where the form has {n}
export const plural = (n: number, noun = 'msg') => {
  const form = strings[`${noun}.${rules.select(n)}`] ?? strings[`${noun}.other`] ?? '';
  return form.includes('{n}') ? form.replace('{n}', String(n)) : `${n} ${form}`;
};
export const locale = () => localeTag;
