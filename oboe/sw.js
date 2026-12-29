// 全部のファイルを端末に置いて、ネットがなくても動くようにする
const V = 'oboe-990824ccd0', FILES = ["app.js", "fonts/klee.woff2", "fonts/zen500.woff2", "fonts/zen700.woff2", "fonts/zen900.woff2", "icon-180.png", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "match.js", "pages.json", "strokes.json"];
// 自分で開き直すしくみがなかった版。ここから上がるときだけ、こちらから開き直す
const OLD = ['oboe-584faae9a6', 'oboe-877ba8321c'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(['./', ...FILES].map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => { const old = ks.some(k => OLD.includes(k)); return Promise.all(ks.filter(k => k.startsWith('oboe-') && k !== V).map(k => caches.delete(k))).then(() => self.clients.claim()).then(() => old && self.clients.matchAll({type: 'window'}).then(cs => { for (const c of cs) if (c.url.startsWith(self.registration.scope)) c.navigate(c.url).catch(() => {}); })); })));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, {ignoreSearch: true})).then(r => r || fetch(e.request))); });
