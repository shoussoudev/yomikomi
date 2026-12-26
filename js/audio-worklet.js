registerProcessor('yomi', class extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.at = 0; this.n = 0; this.port.onmessage = (e) => { if (e.data === 'clear') { this.q = []; this.n = this.at = 0; return; } this.q.push(e.data); this.n += e.data.length; while (this.n - this.at > sampleRate * 0.36 && this.q.length > 1) { this.n -= this.q.shift().length; this.at = 0; } }; }
  process(_, [[l, r]]) {
    for (let i = 0; i < l.length; i++) {
      const b = this.q[0]; if (!b) break;
      l[i] = b[this.at]; if (r) r[i] = b[this.at + 1]; this.at += 2;
      if (this.at >= b.length) { this.n -= b.length; this.q.shift(); this.at = 0; }
    }
    return true;
  }
});
