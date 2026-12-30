// One request per text box: Claude reads the screenshot and returns readings, words and translation together.
import { hira } from './dict.js';
const LANG = { en: 'English', fr: 'French' };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const S = { type: 'string' };

export function buildRequest({ model, langs, image, game, notes, before, retry, script }) {
  const tr = Object.fromEntries(langs.map((l) => [l, S]));
  const lineList = { lines: { type: 'array', items: obj({ speaker: S, text: S, words: { type: 'array', items: S }, ...tr, note: S }) } };
  const schema = script?.batch ? obj({ speeches: { type: 'array', items: obj({ n: { type: 'integer' }, ...lineList }) } }) : obj(lineList);
  const names = langs.map((l) => LANG[l]).join(' and '), ex = { en: 'cave', fr: 'grotte' };
  const system = `You help someone learn Japanese by playing old Japanese games. ${script ? `You get the exact text from the game's own script. Explain it; never change, add or leave out Japanese text.${script.batch ? ' You get several numbered speeches in story order: return one item in "speeches" for each number.' : ''}\nRules:` : `You get a screenshot of a pixelated game screen. Read the main Japanese text exactly as shown, then explain it.\nRules:\n- Read the dialogue or message box. If there is none, read the menu or the text that matters most. Ignore decoration. If there is no Japanese text, return an empty "lines" list. Never invent text you cannot see.\n- Old fonts are tiny. Check small marks (dakuten, handakuten, small っゃゅょ) against what makes sense.`}
- "lines": one item per sentence or speech. "speaker": the name shown, or "". "text": exactly as ${script ? 'given' : 'on screen'}, without line breaks.
- These games write mostly in kana, with spaces between phrases. A phrase is usually a word plus particles or a sentence ending, so split those off: はかばね。 is はかば (墓場) + ね, and かみがみや is かみがみ (神々) + や. Use kanji only for words that really exist in a dictionary and fit the kana exactly. Never build a new kanji compound. If you are unsure, leave the word in kana.
- Keep each space between phrases as its own item "　".
- "words": the whole sentence cut into words, in order, nothing left out, so that joining the first part of every item gives "text". Keep a verb or adjective together with its endings. Each item is one string:
  a word worth learning: "as on screen|same form in normal modern spelling, with kanji where usual|its reading in hiragana|dictionary form in normal spelling|${langs.map((l) => 'short meaning here in ' + LANG[l]).join('|')}", for example "どうくつ|洞窟|どうくつ|洞窟|${langs.map((l) => ex[l]).join('|')}";
  a proper name: "as on screen|normal spelling|reading in hiragana";
  a particle or punctuation: just the text, for example "に" or "。".
- ${names} at line level: a natural, faithful translation.
- "note": one short sentence in ${LANG[langs[0]]}, only if something would mislead a learner, such as dialect, character speech, broken or very old-fashioned Japanese. Otherwise "".`;
  const content = [];
  if (before.length) {
    content.push({ type: 'text', text: 'Earlier text in this scene, oldest first, for context only:' });
    for (const b of before) content.push(b.text ? { type: 'text', text: b.text } : img(b.image));
  }
  const about = `Game: ${game}.${notes ? `\nPlayer's notes about the game: ${notes}` : ''}\n`, say = (x) => (x.speaker ? `[${x.speaker}] ` : '') + x.text;
  if (script) content.push({ type: 'text', text: about + (script.batch ? 'Speeches:\n' + script.batch.map((x, i) => `${i + 1}. ${say(x)}`).join('\n') : `${script.near.length ? 'Around it in the script, for context only:\n' + script.near.map(say).join('\n') + '\n' : ''}Explain this speech:\n${say(script)}`) });
  else content.push({ type: 'text', text: `Game: ${game}.${notes ? `\nPlayer's notes about the game: ${notes}` : ''}\nExplain the text in this screenshot:` }, img(image));
  return {
    model, max_tokens: 8000, system, messages: [{ role: 'user', content }, ...(retry ? [{ role: 'assistant', content: retry.raw }, { role: 'user', content: retry.why }] : [])],
    ...(model.includes('haiku-5-5') ? { thinking: { type: 'disabled' } } : {}),
    output_config: { ...(model.includes('haiku') ? {} : { effort: 'low' }), format: { type: 'json_schema', schema } },
  };
}
const img = (dataUrl) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: dataUrl.split(',')[1] } });

// Turns Claude's compact answer into the shape the panel uses.
export function unpack(raw, langs) {
  const word = (s) => {
    if (/^[\s　]+$/.test(s)) return { t: '　', k: '　', r: '　', c: false, d: '　', ...Object.fromEntries(langs.map((g) => [g, ''])) };
    const p = String(s).split('|').map((x) => x.trim()), [t, k = t, r = k] = p, learn = p.length >= 5;
    const w = { t, k: k || t, r: r || t, c: learn, d: learn ? p[3] || k : k };
    langs.forEach((g, i) => { w[g] = learn ? p[4 + i] || '' : ''; }); return w;
  };
  return (raw?.lines || []).map((l) => ({ speaker: '', text: '', note: '', ...l, words: (l.words || []).map(word) }));
}

// The finished part of a JSON text that is still arriving, or null.
export function partial(s) {
  const stack = []; let safe = 0, tail = '', value = false;
  const mark = (i) => { safe = i + 1; tail = [...stack].reverse().join(''); };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      let j = i + 1; while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
      if (j >= s.length) break; i = j; if (stack.at(-1) === ']' || value) { mark(i); value = false; }
    } else if (c === '{' || c === '[') { stack.push(c === '{' ? '}' : ']'); value = false; mark(i); } else if (c === '}' || c === ']') { stack.pop(); mark(i); } else if (c === ':') value = true;
  }
  if (!safe) return null; try { return JSON.parse(s.slice(0, safe) + tail); } catch { return null; }
}

const fail = (m, status) => Object.assign(new Error(m), { status });
// onPart(lines) is called while the answer is still arriving.
export async function translate(opts, apiKey, onPart, signal) {
  const stop = AbortSignal.any([AbortSignal.timeout(opts.script?.batch ? 120000 : 45000), ...(signal ? [signal] : [])]);
  let text = '', usage = { in: 0, out: 0 }, reason = '';
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: stop,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ ...buildRequest(opts), stream: true }),
    });
    if (!r.ok) {
      const data = await r.json().catch(() => null);
      if (r.status === 401) throw fail('Claude did not accept this API key. Check it in Settings.', 401);
      if (r.status === 429) throw Object.assign(fail('Too many requests for now. Wait a moment, then try again.', 429), { after: +r.headers.get('retry-after') || 0 });
      throw fail(data?.error?.message || `Claude answered with an error (${r.status}).`, r.status);
    }
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
    for (;;) {
      const { value, done } = await reader.read(); buf += done ? '\n' : value;
      const rows = buf.split('\n'); buf = rows.pop(); let grew = false;
      for (const row of rows) if (row.startsWith('data:')) {
        const e = JSON.parse(row.slice(5));
        if (e.type === 'message_start') usage.in = e.message.usage?.input_tokens || 0;
        else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') { text += e.delta.text; grew = true; }
        else if (e.type === 'message_delta') { reason = e.delta.stop_reason; usage.out = e.usage?.output_tokens || 0; }
        else if (e.type === 'error') throw fail(e.error?.message || 'Claude stopped answering. Try again.', 500);
      }
      if (grew && onPart) { const p = partial(text); if (p?.lines?.length) onPart(unpack(p, opts.langs)); }
      if (done) break;
    }
  } catch (e) {
    if (e.status || signal?.aborted) throw e;
    throw new Error(e.name === 'TimeoutError' ? 'Claude took too long to answer. Try again.' : 'No connection to Claude. Check your internet, then try again.');
  }
  if (reason === 'max_tokens') throw Object.assign(fail('This screen has too much text to explain at once.', 400), { long: true });
  let out; try { out = JSON.parse(text); } catch { throw Object.assign(new Error('Claude did not send a usable answer. Try again.'), { unusable: true }); }
  if (opts.script?.batch) return { speeches: (out.speeches || []).map((x) => ({ n: x.n, lines: unpack(x, opts.langs) })), langs: opts.langs, usage };
  return { lines: unpack(out, opts.langs), langs: opts.langs, usage, raw: text };
}

const KANJI = /[々㐀-鿿]/;
// [text, reading] pieces, with furigana only above the kanji
export function furigana(k, r) {
  if (!KANJI.test(k) || !r) return [[k, '']];
  const h = hira(k), y = hira(r); let a = 0, b = 0;
  while (a < h.length && a < y.length && h[a] === y[a] && !KANJI.test(k[a])) a++;
  while (b < h.length - a && b < y.length - a && h[h.length - 1 - b] === y[y.length - 1 - b] && !KANJI.test(k[k.length - 1 - b])) b++;
  return [[k.slice(0, a), ''], [k.slice(a, k.length - b), r.slice(a, r.length - b)], [k.slice(k.length - b), '']].filter((p) => p[0]);
}
