// Minimal libretro frontend. Knows nothing about the page, so it also runs in Node for tests.
export const BTN = { b: 0, y: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7, a: 8, x: 9, l: 10, r: 11 };
const SYSTEMS = {
  snes: { file: 'snes9x_libretro.js', ram: 0x20000 },
  nes: { file: 'fceumm_libretro.js', ram: 0x800 },
};
export function systemFor(name, bytes) {
  if (bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) return 'nes';
  return /\.(nes|fds|unf|unif)$/i.test(name) ? 'nes' : 'snes';
}
export async function createCore(system, rom, moduleArg = {}) {
  const make = (await import('../cores/' + SYSTEMS[system].file)).default;
  const M = await make({ print() {}, printErr() {}, ...moduleArg });
  const core = {
    system, width: 256, height: 224, fps: 60, sampleRate: 32000, rgba: null, frame: 0,
    buttons: new Uint8Array(16), onAudio: null,
  };
  let fmt = 0;
  const str = (s) => { const b = new TextEncoder().encode(s + '\0'); const p = M._malloc(b.length); M.HEAPU8.set(b, p); return p; };
  const dir = str('/');
  const env = (cmd, p) => {
    switch (cmd & 0xffff) {
      case 3: M.HEAPU8[p] = 1; return 1;                      // can dupe frames
      case 9: case 31: M.HEAPU32[p >> 2] = dir; return 1;     // system / save folder
      case 10: fmt = M.HEAP32[p >> 2]; return 1;              // pixel format
      case 15: M.HEAPU32[(p >> 2) + 1] = 0; return 0;         // core options: defaults
      case 17: M.HEAPU8[p] = 0; return 1;
      default: return 0;
    }
  };
  const video = (ptr, w, h, pitch) => {
    if (!ptr) return;
    if (!core.rgba || core.width !== w || core.height !== h) {
      core.width = w; core.height = h; core.rgba = new Uint8ClampedArray(w * h * 4);
    }
    const out = new Uint32Array(core.rgba.buffer);
    if (fmt === 1) {
      const src = M.HEAPU32;
      for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = (ptr + y * pitch) >> 2; x < w; x++, i++) {
        const v = src[i]; out[o++] = 0xff000000 | (v & 255) << 16 | (v & 0xff00) | (v >> 16 & 255);
      }
    } else {
      const src = M.HEAPU16, six = fmt === 2;
      for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = (ptr + y * pitch) >> 1; x < w; x++, i++) {
        const v = src[i];
        const r = six ? v >> 11 : v >> 10 & 31, g = six ? v >> 5 & 63 : (v >> 5 & 31) << 1, b = v & 31;
        out[o++] = 0xff000000 | (b << 3 | b >> 2) << 16 | (g << 2 | g >> 4) << 8 | (r << 3 | r >> 2);
      }
    }
  };
  const fn = (f, sig) => M.addFunction(f, sig);
  M._retro_set_environment(fn(env, 'iii'));
  M._retro_set_video_refresh(fn(video, 'viiii'));
  M._retro_set_audio_sample(fn(() => {}, 'vii'));
  M._retro_set_audio_sample_batch(fn((p, n) => { core.onAudio?.(M.HEAP16.subarray(p >> 1, (p >> 1) + n * 2)); return n; }, 'iii'));
  M._retro_set_input_poll(fn(() => {}, 'v'));
  M._retro_set_input_state(fn((port, dev, i, id) => (port === 0 && (dev & 255) === 1 && id < 16 ? core.buttons[id] : 0), 'iiiii'));
  M._retro_init();
  const data = M._malloc(rom.length); M.HEAPU8.set(rom, data);
  const path = str(system === 'nes' ? '/game.nes' : '/game.sfc');
  M.FS.writeFile(system === 'nes' ? '/game.nes' : '/game.sfc', rom);
  const info = M._malloc(16);
  M.HEAPU32.set([path, data, rom.length, 0], info >> 2);
  if (!M._retro_load_game(info)) throw new Error('This file could not be started as a game.');
  const av = M._malloc(48);
  M._retro_get_system_av_info(av);
  const dv = new DataView(M.HEAPU8.buffer, av, 48);
  core.fps = dv.getFloat64(24, true) || 60; core.sampleRate = dv.getFloat64(32, true) || 32000;

  const mem = (id) => { const p = M._retro_get_memory_data(id), n = M._retro_get_memory_size(id); return p && n ? M.HEAPU8.subarray(p, p + n) : null; };
  core.run = () => { core.frame++; M._retro_run(); };
  core.reset = () => M._retro_reset();
  core.ram = () => mem(2);
  core.getSave = () => { const m = mem(0); return m ? m.slice() : null; };
  core.setSave = (b) => { const m = mem(0); if (m && b) m.set(b.subarray(0, m.length)); };
  core.saveState = () => { const n = M._retro_serialize_size(), p = M._malloc(n); const ok = M._retro_serialize(p, n); const out = ok ? M.HEAPU8.slice(p, p + n) : null; M._free(p); return out; };
  core.loadState = (b) => { const p = M._malloc(b.length); M.HEAPU8.set(b, p); const ok = M._retro_unserialize(p, b.length); M._free(p); return !!ok; };
  return core;
}
