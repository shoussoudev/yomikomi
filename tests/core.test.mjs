import fs from 'node:fs'; import assert from 'node:assert';
import { createCore, systemFor, BTN } from '../js/core.js';
const dump = (c, f) => { if (!process.env.SHOTS) return; const o = Buffer.alloc(c.width * c.height * 3); for (let i = 0; i < c.width * c.height; i++) { o[i * 3] = c.rgba[i * 4]; o[i * 3 + 1] = c.rgba[i * 4 + 1]; o[i * 3 + 2] = c.rgba[i * 4 + 2]; } fs.writeFileSync(process.env.SHOTS + '/' + f + '.ppm', Buffer.concat([Buffer.from(`P6 ${c.width} ${c.height} 255\n`), o])); };
for (const f of ['demo/yomi.sfc', 'tests/test.nes']) {
  const rom = new Uint8Array(fs.readFileSync(f)); const c = await createCore(systemFor(f, rom), rom);
  let audio = 0; c.onAudio = (a) => { audio += a.length / 2; };
  const t = performance.now(); for (let i = 0; i < 240; i++) c.run(); const ms = (performance.now() - t) / 240;
  dump(c, c.system);
  const lit = c.rgba.reduce((n, v, i) => n + (i % 4 === 0 && v > 200), 0);
  assert(lit > 200, 'picture has text'); assert(audio > 1000, 'audio runs');
  const st = c.saveState(); assert(st?.length > 1000);
  if (c.system === 'snes') {
    assert.equal(c.ram()[0x10], 0);
    for (let p = 1; p <= 6; p++) { c.buttons[BTN.a] = 1; for (let i = 0; i < 4; i++) c.run(); c.buttons[BTN.a] = 0; for (let i = 0; i < 140; i++) c.run(); assert.equal(c.ram()[0x10], p % 6, 'page ' + p); if (p === 3) dump(c, 'snes3'); }
    c.buttons[BTN.a] = 1; for (let i = 0; i < 4; i++) c.run(); c.buttons[BTN.a] = 0;
    assert(c.loadState(st)); c.run(); assert.equal(c.ram()[0x10], 0, 'state restored');
  }
  console.log(c.system, c.width + 'x' + c.height, c.fps.toFixed(2) + 'fps', c.sampleRate, ms.toFixed(2) + 'ms/frame', 'ok');
}
