// Everything, on a phone: also the emulators and the word check (about 10 MB with the fonts). What it does is in js/worker.js.
self.OPEN = 'train/'; self.ICON = 'train/icon-192.png';
self.FIRST = ['./', 'manifest.webmanifest', 'train/icon-192.png', 'icon.svg', 'studio.svg', 'css/zen.css', 'css/app.css',
  ...['app', 'phone', 'audio-worklet', 'clear', 'core', 'covers', 'detect', 'dict', 'finder', 'games', 'jiten', 'jlpt', 'pads', 'prepare', 'srs', 'store', 'translate', 'ui', 'wanikani', 'words'].map((f) => `js/${f}.js`),
  ...['snes9x', 'fceumm'].flatMap((c) => [`cores/${c}_libretro.js`, `cores/${c}_libretro.wasm`]), 'dict/jmdict-words.gz', 'demo/yomi.sfc', 'demo/help.json',
  'fonts/dotgothic.woff2', 'fonts/dotgothic-latin.woff2', 'fonts/dotgothic-latin-ext.woff2', 'data/games.json', 'data/own.json', 'data/jlpt.json', 'data/covers.json'];
importScripts('js/worker.js');
