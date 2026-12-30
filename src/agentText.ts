// An agent's text, taken in once (api.ts) before it is shown or kept: what the user reads on the card must be all that goes. Out goes what is
// not drawn (zero-width characters, direction marks, the tag characters that can spell a hidden message), every kind of space becomes the
// ordinary one, and no run of spaces or blank lines pushes the rest out of sight. An emoji's own joiners stay. No Electron here: the tests load it.
const UNSEEN = new RegExp('(\\p{RGI_Emoji})|[\\p{Default_Ignorable_Code_Point}\\u2800[\\p{Cc}--[\\n\\t]]]', 'gv');
export const asShown = (text: string) => text.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n').replace(UNSEEN, (_, emoji = '') => emoji)
  .replace(/[^\S\n\t]/g, ' ').replace(/[ \t]{41,}/g, ' '.repeat(40)).replace(/[ \t]+$/gm, '').replace(/\n{4,}/g, '\n\n\n').trim();
// a note, a GIF's search: one line of it, beside the text that goes and never in its place
export const oneLine = (text: unknown, most = 100) => { const all = Array.from(typeof text === 'string' ? asShown(text).replace(/\s+/g, ' ') : ''); return all.length > most ? `${all.slice(0, most).join('').trimEnd()}…` : all.join(''); };
