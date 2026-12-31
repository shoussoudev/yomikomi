// The training page. What it does is in js/worker.js.
self.OPEN = './'; self.ICON = 'icon-192.png';
self.FIRST = ['./', 'manifest.webmanifest', 'icon-192.png', '../icon.svg', '../studio.svg', '../css/zen.css', '../css/app.css', '../css/train.css',
  ...['train', 'phone', 'words', 'ui', 'store', 'srs', 'jlpt', 'jiten', 'wanikani', 'dict', 'translate', 'pads'].map((f) => `../js/${f}.js`),
  '../fonts/dotgothic.woff2', '../fonts/dotgothic-latin.woff2', '../fonts/dotgothic-latin-ext.woff2', '../data/games.json', '../data/own.json', '../data/jlpt.json'];
importScripts('../js/worker.js');
