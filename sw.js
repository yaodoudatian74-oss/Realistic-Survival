// オフライン対応：全ファイルをキャッシュ
const CACHE = 'wsg-v0.67.0';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg', './vendor/three.module.js',
  './src/main.js', './src/core/rng.js', './src/core/config.js', './src/save/save.js',
  './src/sim/world.js', './src/sim/time.js', './src/sim/soil.js', './src/sim/water.js', './src/sim/weather.js', './src/sim/plants.js', './src/sim/body.js', './src/sim/lod.js', './src/sim/materials.js', './src/sim/simulation.js',
  './src/render/renderer.js', './src/render/textures.js', './src/render/buildings.js',
  './src/sim/items.js', './src/sim/crafting.js', './src/sim/entities.js', './src/sim/structure.js', './src/sim/indoor.js', './src/sim/furniture.js',
  './src/sim/farming.js', './src/sim/animals.js', './src/sim/fishing.js', './src/render/life.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))));
