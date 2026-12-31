// Game covers: shown from the libretro thumbnails server, never stored in this project. data/covers.json tells which cover belongs to which game file (checksum).
const DIR = { snes: 'Nintendo - Super Nintendo Entertainment System', nes: 'Nintendo - Nintendo Entertainment System' };
let names = null, loading = null, table = null;
export const parse = (o) => { names = {}; for (const [sys, t] of Object.entries(o)) { const m = names[sys] = new Map(); for (const l of t.split('\n')) { const [n, c] = l.split('\t'); for (const x of c.split(' ')) m.set(x, n); } } };
export const load = () => loading ||= fetch('data/covers.json').then((r) => r.json()).then(parse).catch(() => { loading = null; });
// CRC32 of the game itself, without the extra header some files carry
export function crc(bytes, system) {
  if (!table) { table = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1; table[i] = c; } }
  const from = system === 'nes' ? (bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 ? 16 : 0) : bytes.length % 1024 === 512 ? 512 : 0; let c = ~0;
  for (let i = from; i < bytes.length; i++) c = c >>> 8 ^ table[(c ^ bytes[i]) & 255]; return (~c >>> 0).toString(16).toUpperCase().padStart(8, '0');
}
// known file: the right cover whatever its name; otherwise the file name may be the usual one
export const url = (g) => `https://thumbnails.libretro.com/${encodeURIComponent(DIR[g.system])}/Named_Boxarts/${encodeURIComponent(names?.[g.system]?.get(g.crc) || g.name.replace(/[&*/:`<>?\\|"]/g, '_'))}.png`;
