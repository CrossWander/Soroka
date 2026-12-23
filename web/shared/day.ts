// A time, and its day in words, as the quick view and the mail's list write them
import { locale, t } from './i18n';

const two = (n: number) => String(n).padStart(2, '0');
export const hm = (at: number) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
export const dayOf = (at: number) => new Date(at).toDateString();
export const dayLabel = (at: number) => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return dayOf(at) === dayOf(Date.now()) ? t('quick.today') : dayOf(at) === yesterday.toDateString() ? t('quick.yesterday')
    : new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
};
