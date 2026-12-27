// Turns Jiten's answers into the small files Yomikomi uses.
export const summary = (d) => ({ id: d.deckId, title: d.originalTitle, romaji: d.romajiTitle || '', english: d.englishTitle || '', year: +String(d.releaseDate).slice(0, 4), level: Math.round(d.difficultyRaw * 100) / 100, chars: d.characterCount, words: d.uniqueWordCount, kanji: d.uniqueKanjiCount });
const SKIP = /^(particle|auxiliary|copula|interjection|prefix|suffix|counter|name|surname|given|place|person|organi|company|product|character|work|unclassified|symbol)/i;
// [word with its kanji, reading, meaning, times in the game]; words never written with kanji are left out, WaniKani says little about them
export function compact(words) {
  const seen = new Set(), out = [];
  for (const w of words) {
    if (!w.definitions?.length || SKIP.test(w.definitions[0].partsOfSpeech?.[0] || w.partsOfSpeech?.[0] || '')) continue;
    const all = [w.mainReading, ...(w.alternativeReadings || [])], kanji = all.filter((r) => /[一-龯々]/.test(r.text) && (r === w.mainReading || r.frequencyPercentage >= 5)).sort((a, b) => (b === w.mainReading) - (a === w.mainReading) || b.frequencyPercentage - a.frequencyPercentage)[0];
    if (!kanji || seen.has(kanji.text)) continue; seen.add(kanji.text);
    const kana = all.filter((r) => /^[ぁ-ゖァ-ヶー]+$/.test(r.text)).sort((a, b) => b.frequencyPercentage - a.frequencyPercentage)[0]?.text || '';
    out.push([kanji.text, kana, w.definitions[0].meanings.slice(0, 2).join(', '), w.occurrences]);
  }
  return out;
}
