// An avatar, as the quick view and the mail's list draw it: the first letters of the first two words (of one word, its first
// two); its colours picked by the name (a one-on-one chat and its person share them) from Teams' own: a light shade with its
// dark letters (the first three measured on the user's Teams)
const PALETTE = [['#e9ddd7', '#4d291c'], ['#fdefca', '#7c5e13'], ['#cfdae0', '#182e34'], ['#e5e0f4', '#3b2e7a'], ['#f6dbe7', '#6d1f45'],
  ['#d6efe6', '#0b5a3c'], ['#fbe0d2', '#7a3a1b'], ['#dce4f5', '#24396b']] as const;
export const initials = (s: string) => { const [a = '', b] = s.match(/\p{L}+/gu) ?? []; return (b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2)).toUpperCase(); };
export const colour = (s: string) => { const [background, color] = PALETTE[Math.abs([...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) | 0, 0)) % PALETTE.length]!; return { background, color }; };
