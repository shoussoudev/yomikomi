// One request per text box: Claude reads the screenshot and returns readings, words and translation together.
const LANG = { en: 'English', fr: 'French' };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const S = { type: 'string' };

export function buildRequest({ model, langs, image, game, notes, before }) {
  const tr = Object.fromEntries(langs.map((l) => [l, S]));
  const schema = obj({
    lines: { type: 'array', items: obj({
      speaker: S, text: S,
      words: { type: 'array', items: obj({ t: S, k: S, r: S, c: { type: 'boolean' }, d: S, ...tr }) },
      ...tr, note: tr[langs[0]] }) },
  });
  const names = langs.map((l) => LANG[l]).join(' and ');
  const system = `You help someone learn Japanese by playing old Japanese games. You get a screenshot of a pixelated game screen. Read the main Japanese text exactly as shown, then explain it.
Rules:
- Read the dialogue or message box. If there is none, read the menu or the text that matters most. Ignore decoration. If there is no Japanese text, return an empty "lines" list. Never invent text you cannot see.
- Old fonts are tiny. Check small marks (dakuten, handakuten, small っゃゅょ) against what makes sense.
- "lines": one item per sentence or speech. "speaker": the name shown, or "". "text": exactly as on screen, without line breaks.
- "words": the whole sentence cut into words, in order, particles and punctuation included, so that joining every "t" gives "text". Keep a verb or adjective together with its endings.
  "t" as on screen; "k" the same form in normal modern spelling, with kanji where usual; "r" the reading of "k" in hiragana; "c" true for words worth learning, false for particles, punctuation and proper names; "d" dictionary form in normal spelling.
  ${names}: short meaning as used here ("" when "c" is false).
- ${names} at line level: a natural, faithful translation.
- "note": one short sentence in ${LANG[langs[0]]}, only if something would mislead a learner, such as dialect, character speech, broken or very old-fashioned Japanese. Otherwise "".`;
  const content = [];
  if (before.length) {
    content.push({ type: 'text', text: 'Earlier text in this scene, oldest first, for context only:' });
    for (const b of before) content.push(b.text ? { type: 'text', text: b.text } : img(b.image));
  }
  content.push({ type: 'text', text: `Game: ${game}.${notes ? `\nPlayer's notes about the game: ${notes}` : ''}\nExplain the text in this screenshot:` }, img(image));
  return {
    model, max_tokens: 8000, system, messages: [{ role: 'user', content }],
    ...(model.includes('haiku-5-5') ? { thinking: { type: 'disabled' } } : {}),
    output_config: { ...(model.includes('haiku') ? {} : { effort: 'low' }), format: { type: 'json_schema', schema } },
  };
}
const img = (dataUrl) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: dataUrl.split(',')[1] } });

export async function translate(opts, apiKey) {
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify(buildRequest(opts)),
    });
  } catch (e) { throw new Error(e.name === 'TimeoutError' ? 'Claude took too long to answer. Try again.' : 'No connection to Claude. Check your internet, then try again.'); }
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401) throw new Error('Claude did not accept this API key. Check it in Settings.');
    if (r.status === 429) throw new Error('Too many requests for now. Wait a moment, then try again.');
    throw new Error(data?.error?.message || `Claude answered with an error (${r.status}).`);
  }
  if (data.stop_reason === 'max_tokens') throw new Error('This screen has too much text to explain at once.');
  const text = data.content?.find((c) => c.type === 'text')?.text;
  let out; try { out = JSON.parse(text); } catch { throw new Error('Claude did not send a usable answer. Try again.'); }
  return { lines: out.lines, langs: opts.langs, usage: { in: data.usage?.input_tokens || 0, out: data.usage?.output_tokens || 0 } };
}

const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const KANJI = /[々㐀-鿿]/;
// [text, reading] pieces, with furigana only above the kanji
export function furigana(k, r) {
  if (!KANJI.test(k) || !r) return [[k, '']];
  const h = hira(k), y = hira(r); let a = 0, b = 0;
  while (a < h.length && a < y.length && h[a] === y[a] && !KANJI.test(k[a])) a++;
  while (b < h.length - a && b < y.length - a && h[h.length - 1 - b] === y[y.length - 1 - b] && !KANJI.test(k[k.length - 1 - b])) b++;
  return [[k.slice(0, a), ''], [k.slice(a, k.length - b), r.slice(a, r.length - b)], [k.slice(k.length - b), '']].filter((p) => p[0]);
}
