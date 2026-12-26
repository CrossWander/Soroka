// The words of a search over the messages: all of them, each a part of a word, in one of its variants: «повернен|возврат чек».
export type Words = string[][]; // [['повернен', 'возврат'], ['чек']]
// Capitals, «ё» and the kinds of apostrophe make no difference. Teams' page has the same once more (storePage.ts search)
export const fold = (s: string) => s.toLocaleLowerCase().replace(/ё/g, 'е').replace(/[’ʼ‘`´]/g, "'");
// As people and AIs write them: «повернен | возврат», quotes, commas and asterisks are no part of a word (C++ and 1000,50 stay); one letter is everywhere
const bare = (v: string) => v.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, '');
export const wordsOf = (query: string): Words => fold(query).replace(/\s*\|\s*/g, '|').split(/[\s;]+|,(?!\d)/).map(w => w.split('|').map(bare).filter(v => v.length > 1)).filter(w => w.length);
// said, title: folded. A word may stand in the chat's title instead («Олені про звіт» in the chat with her), but one at least is said in the talk
export const hasWords = (said: string, words: Words, title = '') => words.some(w => w.some(v => said.includes(v))) && words.every(w => w.some(v => said.includes(v) || title.includes(v)));
