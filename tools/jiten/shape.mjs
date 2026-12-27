// Turns Jiten's answers into the small files Yomikomi uses.
export const summary = (d) => ({ id: d.deckId, title: d.originalTitle, romaji: d.romajiTitle || '', english: d.englishTitle || '', year: +String(d.releaseDate).slice(0, 4), level: Math.round(d.difficultyRaw * 100) / 100, chars: d.characterCount, words: d.uniqueWordCount, kanji: d.uniqueKanjiCount });
const SKIP = /^(particle|auxiliary|copula|interjection|prefix|suffix|counter|name|surname|given|place|person|organi|company|product|character|work|unclassified|symbol)/i;
// [word with its kanji, reading, meaning, times in the game]; words never written with kanji are left out, WaniKani says little about them
export function compact(words) {
  const seen = new Map(), out = [], kana = /^[ぁ-ゖァ-ヶー]+$/;
  for (const w of words) {
    if (!w.definitions?.length || SKIP.test(w.definitions[0].partsOfSpeech?.[0] || w.partsOfSpeech?.[0] || '')) continue;
    if (kana.test(w.mainReading.text) && w.definitions[0].misc?.includes('uk')) continue; // normally written without kanji
    const all = [w.mainReading, ...(w.alternativeReadings || [])].map((r, i) => ({ ...r, main: !i, text: r.text.replace(/\[[^\]]*\]/g, '') })), // furigana comes inside the word: 勇[ゆう]者[しゃ]
       kanji = all.filter((r) => /[一-龯々]/.test(r.text) && (r.main || r.frequencyPercentage >= 5)).sort((a, b) => b.main - a.main || b.frequencyPercentage - a.frequencyPercentage)[0];
    if (!kanji) continue;
    const reading = all.filter((r) => kana.test(r.text)).sort((a, b) => b.frequencyPercentage - a.frequencyPercentage)[0]?.text || '';
    const id = kanji.text + reading, old = seen.get(id); if (old) { old[3] += w.occurrences; continue; } // the same word written with and without kanji
    const word = [kanji.text, reading, w.definitions[0].meanings.slice(0, 2).join(', '), w.occurrences]; seen.set(id, word); out.push(word);
  }
  return out.sort((a, b) => b[3] - a[3]);
}
