// 离线缓存：只存页面本身（约 200 KB）。音乐不经手，断网时只剩环境声。
// 要缓存哪些文件直接从 index.html 里读，版本号由 worker/ 在部署后自动填，这里不用改。
const SHELL = 'shell', HOME = new URL('./', self.location).href;

// 先把新页面用到的文件都存好，最后才换上页面：中途断网，旧的一套仍然完整
async function store(res) {
  const html = await res.clone().text(), cache = await caches.open(SHELL);
  const urls = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], HOME).href)
    .filter((u) => u.startsWith(HOME) && u.includes('?v='));
  // 每次都向服务器核对（没变就是 304）：刚部署完可能拿到旧文件，下次打开会自己纠正
  await Promise.all(urls.map((u) => cache.add(new Request(u, { cache: 'no-cache' }))));
  await cache.put(HOME, res);
  for (const k of await cache.keys()) if (k.url !== HOME && !urls.includes(k.url)) await cache.delete(k);
}

self.addEventListener('install', (e) => e.waitUntil(fetch(HOME, { cache: 'no-cache' }).then((r) => {
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return store(r);
}).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (url.origin + url.pathname !== HOME) return;
    // 有网就用最新的；断网或 3 秒还没回应，用存下来的
    const net = fetch(req), saved = () => caches.match(HOME);
    e.waitUntil(net.then((r) => r.ok && store(r.clone())).catch(() => {}));
    const slow = new Promise((ok) => setTimeout(ok, 3000)).then(saved).then((r) => r || net);
    e.respondWith(Promise.race([net, slow]).catch(async () => await saved() || Response.error()));
  } else if (url.search.startsWith('?v=')) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req)));
  }
});
