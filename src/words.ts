// The words of a search over the messages: all of them, each a part of a word, in one of its variants: «повернен|возврат чек».
export type Words = string[][]; // [['повернен', 'возврат'], ['чек']]
// Capitals, «ё» and the kinds of apostrophe make no difference. Teams' page has the same once more (storePage.ts search)
export const fold = (s: string) => s.toLocaleLowerCase().replace(/ё/g, 'е').replace(/[’ʼ‘`´]/g, "'");
export const wordsOf = (query: string): Words => fold(query).split(/\s+/).map(w => w.split('|').filter(v => v.length > 1)).filter(w => w.length); // one letter is everywhere
export const hasWords = (said: string, words: Words) => words.length > 0 && words.every(w => w.some(v => said.includes(v))); // said: folded
