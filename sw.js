// 全部のファイルを端末に置いて、ネットがなくても動くようにする
const V = 'kanji-895efa7ffa', FILES = ["app.js", "fonts/klee.woff2", "fonts/zen500.woff2", "fonts/zen700.woff2", "fonts/zen900.woff2", "icon-180.png", "icon-192.png", "icon-512.png", "index.html", "info.json", "kana.json", "manifest.webmanifest", "match.js", "questions.json", "strokes.json"];
// 自分で開き直すしくみがなかった版。ここから上がるときだけ、こちらから開き直す
const OLD = ['kanji-6835d92bd6', 'kanji-7e99a5535a', 'kanji-69c7b87b2b', 'kanji-d8f5343909'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(['./', ...FILES].map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => { const old = ks.some(k => OLD.includes(k)); return Promise.all(ks.filter(k => k.startsWith('kanji-') && k !== V).map(k => caches.delete(k))).then(() => self.clients.claim()).then(() => old && self.clients.matchAll({type: 'window'}).then(cs => { for (const c of cs) if (c.url.startsWith(self.registration.scope) && !c.url.includes('/oboe/')) c.navigate(c.url).catch(() => {}); })); })));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, {ignoreSearch: true})).then(r => r || fetch(e.request))); });
