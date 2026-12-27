// A file on its way into a chat as the user reads it: in the question in the agent's session (src/api.ts), on the answer card and in toasts
import type { SendFile } from './drafts';

export const fileName = (p: string) => p.slice(p.lastIndexOf('\\') + 1);
export function fileSize(bytes: number, locale: string) {
  const step = bytes < 1024 ? 0 : bytes < 1024 ** 2 ? 1 : 2;
  return new Intl.NumberFormat(locale, { style: 'unit', unit: ['byte', 'kilobyte', 'megabyte'][step], maximumFractionDigits: 1 }).format(bytes / 1024 ** step);
}
export const fileLine = (f: SendFile, locale: string) => `📎 ${f.path} · ${fileSize(f.size, locale)}`;
export const withFiles = (text: string, files: SendFile[] = []) => [text, ...files.map(f => `📎 ${fileName(f.path)}`)].filter(Boolean).join('\n');
