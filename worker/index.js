// 经手两处：首页，把 ?v=dev 换成这次部署的版本号，发版时不必手改；/music/*，先找 R2 里的配乐，没有再用 music/ 文件夹里的；静态托管不支持分段读取，而 Safari 放音频必须要它，所以在这里补上

// 页面内容随部署而变，文件本身却可能没变，所以不能沿用静态文件的 ETag，否则浏览器会一直拿着旧版本号
async function page(req, env) {
  const ask = new Headers(req.headers); for (const k of ['If-None-Match', 'If-Modified-Since', 'Range']) ask.delete(k);
  const res = await env.ASSETS.fetch(new Request(req, { headers: ask }));
  if (!res.ok || req.method !== 'GET') return res;
  const headers = new Headers(res.headers); for (const k of ['ETag', 'Last-Modified', 'Content-Length']) headers.delete(k);
  return new Response((await res.text()).replaceAll('?v=dev', '?v=' + env.VERSION.id.slice(0, 8)), { status: res.status, headers });
}

// 配乐不进代码仓库，存在 R2 的 vibe/music/ 下，路径和网址一致。桶里没有这个文件就返回 null
async function stored(req, env, path) {
  if (!env.BUCKET || (req.method !== 'GET' && req.method !== 'HEAD')) return null;
  const key = 'vibe' + decodeURIComponent(path), ranged = /^bytes=(\d+-\d*|-\d+)$/.test(req.headers.get('Range') || '');
  const info = await env.BUCKET.head(key);
  if (!info) return null;
  const headers = new Headers({ 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: info.httpEtag });
  info.writeHttpMetadata(headers);
  if (!ranged && (req.headers.get('If-None-Match') || '').includes(info.httpEtag)) return new Response(null, { status: 304, headers });
  let from = 0, to = info.size - 1;
  if (ranged) {
    const [a, b] = req.headers.get('Range').slice(6).split('-');
    if (a) { from = +a; if (b) to = Math.min(+b, to); } else from = Math.max(0, info.size - +b);
    if (from > to) { headers.set('Content-Range', `bytes */${info.size}`); return new Response(null, { status: 416, headers }); }
    headers.set('Content-Range', `bytes ${from}-${to}/${info.size}`);
  }
  headers.set('Content-Length', to - from + 1);
  const status = ranged ? 206 : 200;
  if (req.method === 'HEAD') return new Response(null, { status, headers });
  const file = await env.BUCKET.get(key, { range: { offset: from, length: to - from + 1 } });
  return file && new Response(file.body, { status, headers });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    if (path === '/' || path === '/index.html') return page(req, env);
    if (path === '/music/list.local.js') return new Response(null, { status: 404 });
    const song = await stored(req, env, path); if (song) return song;
    if (path === '/music/list.js') {
      const local = await env.ASSETS.fetch(new Request(new URL('/music/list.local.js' + url.search, url), req));
      return local.ok || local.status === 304 ? local : env.ASSETS.fetch(req);
    }
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
    const plain = new Headers(req.headers); plain.delete('Range');
    if (range) { plain.delete('If-None-Match'); plain.delete('If-Modified-Since'); }
    const res = await env.ASSETS.fetch(new Request(req, { headers: plain }));
    const headers = new Headers(res.headers); if (res.ok) headers.set('Accept-Ranges', 'bytes');
    if (!range || res.status !== 200 || req.method !== 'GET' || (!range[1] && !range[2])) return new Response(res.body, { status: res.status, headers });
    // 单首配乐仅数 MB，直接整段读入内存再切片即可
    const all = await res.arrayBuffer(), size = all.byteLength;
    const from = range[1] ? +range[1] : Math.max(0, size - +range[2]), to = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
    headers.delete('Content-Length');
    if (from > to) { headers.set('Content-Range', `bytes */${size}`); return new Response(null, { status: 416, headers }); }
    headers.set('Content-Range', `bytes ${from}-${to}/${size}`);
    return new Response(all.slice(from, to + 1), { status: 206, headers });
  },
};
