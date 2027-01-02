// Clear text: the line the game shows, in a large sharp font while playing, for people who read well but struggle with the pixels.
// It lies over the game's letters, or beside them.
import { findText, compare } from './detect.js';

// The line as it is usually written. The game's own text stays as it is, spaces and marks included; only words that were found in it get their kanji.
export function withKanji(text, lines, doubtful = () => false) {
  let out = '', at = 0;
  for (const w of lines.flatMap((l) => l.words)) { if (!w.c || !w.k || !/[一-鿿々]/.test(w.k) || /[一-鿿々]/.test(w.t) && w.k === w.t || doubtful(w)) { const i = text.indexOf(w.t, at); if (w.t.trim() && i >= 0 && i - at < 4) { out += text.slice(at, i) + w.t; at = i + w.t.length; } continue; }
    const i = text.indexOf(w.t, at); if (i < 0 || i - at > 12) continue; out += text.slice(at, i) + w.k; at = i + w.t.length; }
  return out + text.slice(at);
}
// where the letters of a picture are: { x0, x1, y0, y1 } in the game's own pixels
export function extent(sig, w) {
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (let i = 0; i < sig.length; i++) if (sig[i]) for (let k = 0; k < 8; k++) if (sig[i] >> k & 1) { const p = i * 8 + k, x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  // the sides of a frame are lit from top to bottom; letters are not
  const on = (x, y) => sig[(y * w + x) >> 3] >> ((y * w + x) & 7) & 1, solid = (x) => { let n = 0; for (let y = y0; y <= y1; y++) n += on(x, y); return n >= (y1 - y0 + 1) * 0.9; }, empty = (x) => { for (let y = y0; y <= y1; y++) if (on(x, y)) return false; return true; };
  if (y1 - y0 > 9) for (const [k, d] of [['a', 1], ['b', -1]]) { let x = k === 'a' ? x0 : x1; if (!solid(x)) continue; while (x > x0 - 1 && x < x1 + 1 && solid(x)) x += d; while (x > x0 && x < x1 && empty(x)) x += d; if (k === 'a') x0 = x; else x1 = x; }
  return x0 < x1 ? { x0, x1, y0, y1 } : null;
}
// the letters inside a known area, as a picture of their own
export function letters(rgba, w, h, a) {
  const sig = new Uint8Array((w * h + 7) >> 3); let n = 0;
  for (let y = a.y0; y < Math.min(h, a.y1); y++) for (let x = a.x0; x < Math.min(w, a.x1); x++) { const p = y * w + x, q = p * 4; if (rgba[q] * 77 + rgba[q + 1] * 150 + rgba[q + 2] * 29 > 165 * 256) { sig[p >> 3] |= 1 << (p & 7); n++; } }
  return n > 12 ? sig : null;
}
// are the letters of an earlier picture still there?
export function lit(sig, rgba) {
  let all = 0, on = 0; for (let i = 0; i < sig.length; i++) if (sig[i]) for (let k = 0; k < 8; k++) if (sig[i] >> k & 1) { all++; const q = (i * 8 + k) * 4; if (rgba[q] * 77 + rgba[q + 1] * 150 + rgba[q + 2] * 29 > 165 * 256) on++; }
  return all > 0 && on > all * 0.9;
}
// the colour behind the letters: the most common dark one in that area
export function ground(rgba, w, a) {
  const n = new Map(); let best = 0, c = '#000';
  for (let y = a.y0; y <= a.y1; y += 2) for (let x = a.x0; x <= a.x1; x += 2) { const q = (y * w + x) * 4, r = rgba[q], g = rgba[q + 1], b = rgba[q + 2]; if (r * 77 + g * 150 + b * 29 > 120 * 256) continue; const k = r << 16 | g << 8 | b, m = (n.get(k) || 0) + 1; n.set(k, m); if (m > best) { best = m; c = `rgb(${r},${g},${b})`; } }
  return c;
}
// the same area with the empty space around it, up to a frame or a picture
export function roomy(rgba, w, h, a) {
  const c = ground(rgba, w, a).match(/\d+/g); if (!c) return a; const [r, g, b] = c.map(Number), same = (x, y) => { const q = (y * w + x) * 4; return rgba[q] === r && rgba[q + 1] === g && rgba[q + 2] === b; }, o = { ...a, x1: Math.min(w - 1, a.x1), y1: Math.min(h - 1, a.y1) };
  const row = (y) => { for (let x = o.x0; x <= o.x1; x++) if (!same(x, y)) return false; return true; }, col = (x) => { for (let y = o.y0; y <= o.y1; y++) if (!same(x, y)) return false; return true; };
  const grow = (k, d, test, most, end) => { let n = 0; while (n < most && o[k] + d !== end && test(o[k] + d)) { o[k] += d; n++; } if (n < most) o[k] -= d * Math.min(n, 2); }; // keep a little distance from what stopped it
  // letters can hang a little below or above what was found
  for (const [k, d] of [['y1', 1], ['y0', -1]]) for (let n = 0; n < 8 && o[k] + d > 0 && o[k] + d < h && !row(o[k] + d); n++) { let all = true; for (let x = o.x0; all && x <= o.x1; x += 3) all = !same(x, o[k] + d); if (all) break; o[k] += d; }
  grow('x1', 1, col, w, w); grow('x0', -1, col, 10, -1); grow('y1', 1, row, 34, h); grow('y0', -1, row, 10, -1); return o;
}
// Learns where a game writes: the area whose letters grow while a line is being written. Lines that start at the same height share one area.
export class Place {
  constructor(usual) { this.area = this.usual = usual || null; this.prev = null; }
  add(a, h) { if (!a) return; const u = this.usual; if (u && Math.abs((a.y0 + a.y1) / 2 - (u.y0 + u.y1) / 2) < (u.y1 - u.y0) * 0.6) { this.area = u; return; } const o = this.area; this.area = o && Math.abs(o.y0 - a.y0) < h * 0.06 ? { x0: Math.min(o.x0, a.x0), x1: Math.max(o.x1, a.x1), y0: Math.min(o.y0, a.y0), y1: Math.max(o.y1, a.y1) } : a; }
  writing(rgba, w, h) { const t = findText(rgba, w, h), p = this.prev; this.prev = t; if (t && p && compare(p, t) === 'more') this.add(extent(t.sig, w), h); }
  get(w, h) { return this.area || { x0: Math.round(w * 0.07), x1: Math.round(w * 0.93), y0: Math.round(h * 0.62), y1: Math.round(h * 0.92) }; }
}

export function clearText(node, box) {
  let was = '';
  const hide = () => { if (!node.hidden) { node.hidden = true; was = ''; } };
  // mode: 'over' or 'beside'. a: the area of the letters, in pixels of a w x h picture
  function show({ text, who, mode, a, w, h, rgba, device, big }) {
    if (mode === 'over') a = roomy(rgba, w, h, a);
    const k = { x: box.offsetWidth / w, y: box.offsetHeight / h }, L = box.offsetLeft, T = box.offsetTop, key = [text, who, mode, Object.values(a), L, T, k.x, device, big].join(); if (key === was) return; was = key;
    node.hidden = false; node.className = mode; node.style.cssText = ''; node.replaceChildren(); const s = node.style;
    if (who) node.append(Object.assign(document.createElement('b'), { textContent: who })); node.append(Object.assign(document.createElement('span'), { textContent: text }));
    let max = big ? 25 : 20, room; s.wordBreak = 'keep-all'; s.overflowWrap = 'anywhere';
    if (mode === 'over') {
      const { x0, x1, y0, y1 } = a;
      s.left = L + x0 * k.x + 'px'; s.top = T + y0 * k.y + 'px'; s.width = (x1 - x0) * k.x + 'px'; room = Math.max((y1 - y0) * k.y, 34); s.minHeight = room + 'px'; s.background = ground(rgba, w, a); max = big ? 28 : 24;
    } else if (device === 'thor') { s.left = '136px'; s.top = '448px'; s.width = '496px'; room = 384; s.height = room + 'px'; max = 34; }
    else { // on the free side of the letters, close to them
      s.left = L + 8 + 'px'; s.width = box.offsetWidth - 16 + 'px'; const above = (a.y0 + a.y1) / 2 > h * 0.45, H = node.parentNode.offsetHeight;
      if (above) { s.bottom = H - (T + (a.y0 - 9) * k.y) + 'px'; room = Math.min(120, T + (a.y0 - 9) * k.y - 4); } else { s.top = T + (a.y1 + 9) * k.y + 'px'; room = Math.min(120, H - T - (a.y1 + 9) * k.y - 4); }
    }
    // the largest size that fits
    let z = max; for (; z > 12; z -= 0.5) { s.fontSize = z + 'px'; s.minHeight = '0'; if (node.scrollHeight <= room + 1) break; } if (mode === 'over') s.minHeight = room + 'px';
  }
  return { show, hide, again: () => { was = ''; } };
}
