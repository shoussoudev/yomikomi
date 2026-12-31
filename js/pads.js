// Small pixel drawings of a controller for each console, in Yomikomi's own colours. One letter = one pixel.
const ART = {
  nes: `
########################
#oooooooooooooooooooooo#
#ooooddoooooooooooooooo#
#ooooddoooooooooooooooo#
#ooddddddooooooorroorro#
#ooddddddoddoddorroorro#
#ooooddoooooooooooooooo#
#ooooddoooooooooooooooo#
#oooooooooooooooooooooo#
########################`,
  snes: `
...#######....#######...
..#ooooooo####ooooooo#..
.#ooooddoooooooooggooo#.
#oooooddoooooooooggoooo#
#oooddddddooooorroorroo#
#oooddddddoddodrroorroo#
#oooooddoooooooooggoooo#
.#ooooddoooooooooggooo#.
..#ooooooo####ooooooo#..
...#######....#######...`,
  gba: `
...##################...
.##oooo##########oooo##.
#ooooo#ssssssssss#ooooo#
#oodoo#ssssssssss#oorro#
#odddo#ssssssssss#oorro#
#oodoo#ssssssssss#rrooo#
#ooooo#ssssssssss#rrooo#
.#oooo############oooo#.
..#oooooooooooooooooo#..
...##################...`,
  gb: `
.....##############.....
.....#oooooooooooo#.....
.....#o##########o#.....
.....#o#ssssssss#o#.....
.....#o#ssssssss#o#.....
.....#o#ssssssss#o#.....
.....#o##########o#.....
.....#ooodoooooooo#.....
.....#oodddoorrorr#.....
.....#ooodooorrorr#.....
.....##############.....`,
  ps1: `
...######......######...
.##ooooooo####ooooooo##.
.#ooooddoooooooooggooo#.
#oooooddoooooooooggoooo#
#oooddddddooooorroorroo#
#oooddddddoddodrroorroo#
#oooooddoooooooooggoooo#
#oooooddo######ooggoooo#
#ooooooo#......#ooooooo#
#ooooo##........##ooooo#
#oooo#............#oooo#
.####..............####.`,
};
const INK = { '#': 'var(--ink)', o: 'var(--line)', d: 'var(--ink)', r: 'var(--red)', g: 'var(--gold)', s: '#5b7f6b' };
export const NAMES = { nes: 'NES', snes: 'SNES', gba: 'GBA', gb: 'Game Boy', ps1: 'PS1' };
export function pad(sys) {
  const rows = ART[sys]?.slice(1).split('\n'); if (!rows) return '';
  const paths = {}; rows.forEach((l, y) => { for (let x = 0; x < l.length;) { const c = l[x]; let n = 1; while (l[x + n] === c) n++; if (INK[c]) paths[c] = (paths[c] || '') + `M${x} ${y}h${n}v1h-${n}z`; x += n; } });
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', `0 0 24 ${rows.length}`); s.setAttribute('class', 'pad'); s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('aria-hidden', 'true');
  for (const [c, d] of Object.entries(paths)) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); p.style.fill = INK[c]; s.append(p); } return s;
}
