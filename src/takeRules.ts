// "Takes questions itself" (docs/superpowers/specs/2026-12-31-takes-questions-design.md), its rules alone: is a message a question about
// the code, whose turn it is in its thread, how many looks a day, how the look's answer is read, what looks like a password. Pure.
import { plain } from './teams';
import { TOOK } from './channelPost';
import { fenced, FENCED, chatLine } from './cite';
import type { Request } from './aiuse';

export type Place = 'direct' | 'common' | 'own';
export type Step = 'wait' | 'look' | 'minute' | 'done';
// One question. key: the chat's or post's (channelPost.ts); mid: the post, or the newest message it covers; at: when it was written;
// from: its author's id; marked, looked, answered: when each began, saved BEFORE it is done, so a stop in between never does it twice.
// due, the trial's: when a post would have been marked as taken; 0: it would not, or whether that was right is counted already
export type Item = { key: string; place: Place; conv: string; mid: string; at: number; from: string; step: Step;
  marked?: number; looked?: number; answered?: number; due?: number };
export type Line = { id: string; author: string; from?: string; mine: boolean; text: string };
export const WAIT = 5 * 60_000, GIVE_UP = 30 * 60_000, LATE = 60 * 60_000, MINUTE = 60; // MINUTE in seconds: the card counts it down

// Asked of an AI without tools. Whether the «taken» mark appears is seen by all, so nothing of the code, the folders or the user goes in here
export const sortRequest = (title: string, lines: string[], post: boolean): Request => ({
  system: `Sort ${post ? 'a post of a work channel' : 'the newest message of a work chat; "Me" is its reader'}. Answer with one word: "code" if it asks how the team's own software works, `
    + 'or reports that it does not work as it should, so that somebody who reads its source code could answer (also when it is worded as a request to look into it); "no" for anything else: '
    + `a task, a change to make, a review, an access, a date, a decision, a person, news, thanks, small talk. When unsure, "no". ${FENCED}`,
  prompt: fenced([chatLine(title, post), ...(post ? [] : ['The latest messages, the newest last:']), ...lines].join('\n')),
});
export const aboutCode = (out: string) => /^[\s"'`*«»]*code[\s"'`*«».!]*$/i.test(out);

// What people other than the user and the post's author wrote in a thread
export const others = <M extends Line>([asked, ...rest]: M[]) => rest.filter(m => !m.mine && (m.from && asked.from ? m.from !== asked.from : m.author !== asked.author));
// Somebody's answer, not a bare «taken», a question back or a picture alone
export const isAnswer = (text: string) => { const s = plain(text); return s.length > 80 || (s.length >= 20 && !TOOK.test(s) && !/\?[\s?!.)]*$/.test(s)); };
// What to do with a question now. thread: the post first, or the question, then what came after; null: not to be read now. Once Soroka marked it
// (i.marked), without that mark (later.ts isMark), which is the user's own message
export function next(i: Item, thread: Line[] | null, now: number): 'wait' | 'look' | 'compare' | 'mark' | 'stop' {
  const late = now - i.at >= GIVE_UP;
  if (!thread) return late ? 'stop' : 'wait';
  const [asked, ...rest] = thread;
  if (asked?.id !== i.mid || rest.some(m => m.mine)) return 'stop'; // deleted, or the user is at it
  if (i.place === 'direct') return 'look';
  const theirs = others(thread);
  if (theirs.some(m => isAnswer(m.text))) return 'compare';
  if (i.marked) return 'look'; // promised: a «taken» after it changes nothing
  if (theirs.length) return late ? 'stop' : 'wait';
  return i.place === 'own' ? 'mark' : now - i.at < WAIT ? 'wait' : 'look';
}

const began = (x: Item) => x.marked ?? x.looked ?? 0; // a mark counts at once: its look is promised
export const begunToday = (items: Item[], now: number) => items.filter(x => new Date(began(x)).toDateString() === new Date(now).toDateString());
// Which limit holds this question back; '': none
export function overLimit(items: Item[], i: Item, perDay: number, now: number): '' | 'day' | 'chat' | 'person' {
  const today = begunToday(items, now);
  if (today.length >= perDay) return 'day';
  if (i.place !== 'own' && items.filter(x => x.conv === i.conv && now - began(x) < 60 * 60_000).length >= 2) return 'chat';
  return today.filter(x => x.from === i.from).length >= 3 ? 'person' : '';
}

// The look's answer: one JSON object, whatever stands around it; what is not one is no answer, never a text to send
export function parseLook(out: string): { answer: string; files: string[]; adds: boolean } | null {
  try {
    const r = JSON.parse(/^[^{]*(\{[\s\S]*\})[^\]}]*$/.exec(out)?.[1] ?? '');
    if (typeof r.answer !== 'string') return null;
    return { answer: r.answer, files: Array.isArray(r.files) ? r.files.filter((f: unknown) => typeof f === 'string') : [], adds: r.adds !== false };
  } catch { return null; }
}

// What must not go out in an answer. Not complete, as no such list is: the files left out of the look come first (claude.ts), the user reads the card.
// A word with its value needs a digit in it: `password: string` is code, and an answer about code is full of it
const SECRETS = [
  /(?:passw(?:or)?d|passphrase|pwd|парол[ьяі]|secret|token|токен[ау]?|(?:api|access|account|private|shared|encryption)[-_ ]?key|ключ (?:доступу|доступа|api))["'`*\\]{0,3}\s*[:=]\s*["'`*\\\s]{0,5}(?=[^\s"'`;,<>{}()]{0,80}\d)[^\s"'`;,<>{}()]{4,}/i,
  /(?:password|pwd)=[^\s"'`;<>{}()*$]{3,}/i, // a connection string, with no digit too
  /\b[a-z][a-z\d+.-]{1,20}:\/\/[^\s/:@]+:(?![{<*$])[^\s/@]+@/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[\w-]{5,}\.eyJ[\w-]{5,}/,
  /\b(?:gh[pousr]_[A-Za-z\d]{30,}|github_pat_\w{20,}|glpat-[\w-]{20,}|sk-[\w-]{20,}|xox[abeprs]-[\w-]{10,}|AKIA[A-Z\d]{16})/,
  /\b(?:bearer|basic)\s+(?=\S{0,80}\d)[\w.~+/-]{16,}/i,
];
export const passwordLike = (text: string) => SECRETS.some(r => r.test(text));
