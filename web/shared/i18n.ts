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
export const plural = (n: number) => `${n} ${strings[`msg.${rules.select(n)}`] ?? strings['msg.other']}`;
export const locale = () => localeTag;
