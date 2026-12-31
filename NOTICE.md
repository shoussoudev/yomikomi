# Third-party parts
- `cores/snes9x_libretro.*`: Snes9x (https://github.com/libretro/snes9x), **non-commercial licence**: free for non-commercial use, no redistribution for profit. Includes ares chip code (ISC, Copyright (c) 2004-2025 ares team, Near et al). Built by the romdev project (https://github.com/monteslu/romdev, package romdev-platform-snes 0.12.5).
- `cores/fceumm_libretro.*`: FCEUmm (https://github.com/libretro/libretro-fceumm), GPL-2.0-or-later. Source and build steps: romdev project, package romdev-core-fceumm 0.13.4.
- `fonts/zen/` (`css/zen.css`): Zen Kaku Gothic New, SIL Open Font License 1.1 (`fonts/OFL-zen.txt`).
- `fonts/dotgothic.woff2` and the letters in the demo games: DotGothic16, SIL Open Font License 1.1 (`fonts/OFL.txt`).
- `dict/jmdict-words.gz`: spellings and readings from JMdict, property of the Electronic Dictionary Research and Development Group (https://www.edrdg.org/), used under its licence, CC BY-SA 4.0 (https://www.edrdg.org/edrdg/licence.html). Built from the jamdict-data 1.5 package; only spellings and readings are kept, sorted by how common they are.

Not affiliated with Nintendo or any game publisher.

## Jiten
`data/` holds levels, lengths and common words of some games, derived from [Jiten](https://jiten.moe) and shortened, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Word meanings there come from JMdict (EDRDG licence).

## JLPT word lists
`data/jlpt.json`: from Jonathan Waller's JLPT Resources (http://www.tanos.co.uk/jlpt/, CC BY), as corrected by [stephenmk/yomitan-jlpt-vocab](https://github.com/stephenmk/yomitan-jlpt-vocab) (CC BY-SA 4.0), shortened to word and level; under CC BY-SA 4.0. `data/own.json` and `data/words/ranma-akanekodan.json`: word counts by Yomikomi, meanings from JMdict (EDRDG licence).

## Game covers
Covers are not part of this project. They are shown from the [libretro thumbnails](https://github.com/libretro-thumbnails/libretro-thumbnails) server when the player chooses covers; they belong to the games' publishers. `data/covers.json` (names and checksums, shortened) comes from [libretro-database](https://github.com/libretro/libretro-database), CC BY-SA 4.0.

## Studio logo
`studio.svg` (and beyond (studio)) belongs to the project's owner and is not covered by the project's other licences.
