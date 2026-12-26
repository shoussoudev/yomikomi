// Finds on-screen dialogue (bright strokes on a dark box) and notices when a new text box has finished.
const lum = (d, i) => (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;

export function findText(rgba, w, h) {
  const cw = w >= 512 ? 16 : 8, ch = h >= 400 ? 16 : 8, cols = (w / cw) | 0, rows = (h / ch) | 0;
  const texty = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let on = 0, dark = 0, flips = 0;
    for (let y = r * ch; y < r * ch + ch; y++) {
      let prev = 0;
      for (let x = c * cw; x < c * cw + cw; x++) {
        const l = lum(rgba, (y * w + x) * 4), b = l > 165 ? 1 : 0;
        on += b; if (l < 120) dark++; if (b !== prev) { flips++; prev = b; }
      }
    }
    const px = cw * ch;
    if (on >= px * 0.04 && on <= px * 0.6 && dark >= px * 0.35 && flips >= 3) texty[r * cols + c] = 1;
  }
  // rows of text: a run of cells with only small gaps
  const good = [];
  for (let r = 0; r < rows; r++) {
    let run = 0, gap = 9, best = 0;
    for (let c = 0; c < cols; c++) {
      if (texty[r * cols + c]) { run = gap <= 2 ? run + 1 : 1; gap = 0; best = Math.max(best, run); } else gap++;
    }
    good.push(best >= 4 ? best : 0);
  }
  const bands = [];
  for (let r = 0; r < rows; r++) if (good[r]) {
    const b = bands[bands.length - 1];
    if (b && r - b.r1 <= 2) { b.r1 = r; b.n += good[r]; } else bands.push({ r0: r, r1: r, n: good[r] });
  }
  const main = bands.filter((b) => b.n >= 8).sort((a, b) => b.n - a.n)[0];
  if (!main) return null;
  const top = Math.max(0, main.r0 * ch - ch), bottom = Math.min(h, (main.r1 + 2) * ch);
  const sig = new Uint8Array((w * h + 7) >> 3);
  for (let y = main.r0 * ch; y < (main.r1 + 1) * ch; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (lum(rgba, p * 4) > 165) sig[p >> 3] |= 1 << (p & 7);
  }
  return { top, bottom, w, h, cells: main.n, sig };
}

// 'same' (identical or only a blinking cursor differs), 'more' (text was added), or 'new'
export function compare(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return 'new';
  let add = 0, del = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (let i = 0; i < a.sig.length; i++) {
    const d = a.sig[i] ^ b.sig[i]; if (!d) continue;
    for (let k = 0; k < 8; k++) if (d >> k & 1) {
      const p = i * 8 + k, x = p % a.w, y = (p / a.w) | 0;
      if (b.sig[i] >> k & 1) add++; else del++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (!add && !del) return 'same';
  if ((!add || !del) && x1 - x0 < 10 && y1 - y0 < 10) return 'same';
  return del <= 40 && add > del * 4 ? 'more' : 'new';
}

export class Watcher {
  constructor(onText) { this.onText = onText; this.reset(); }
  reset() { this.prev = null; this.stable = 0; this.last = null; }
  // call a few times per second-fraction with the current picture
  look(rgba, w, h) {
    const t = findText(rgba, w, h);
    if (!t) { this.prev = null; this.stable = 0; return; }
    if (compare(this.prev, t) === 'same') this.stable++; else this.stable = 0;
    this.prev = t;
    if (this.stable === 8) {
      const c = compare(this.last, t);
      if (c !== 'same') { this.last = t; this.onText(t, c === 'more'); }
    }
  }
}
