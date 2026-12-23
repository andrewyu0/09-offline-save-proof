const scope = self.registration.scope;
const prefix = `offline-save-proof:${scope}:`;
const cacheName = prefix + 'v1';
const page = new URL('./index.html', scope).href;
const assets = new Map([
  [page, ['text/html']],
  [new URL('./style.css', scope).href, ['text/css']],
  [new URL('./reader.js', scope).href, ['text/javascript', 'application/javascript']],
  [new URL('./alder-lake.jpg', scope).href, ['image/jpeg']],
]);

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Other Pages projects can share this origin.
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function readAsset(cache, url) {
  const response = await cache.match(url);
  if (response?.status !== 200 || response.redirected) return;
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (assets.get(url).includes(type)) return response;
}

async function checkAssets(save) {
  const cache = await caches.open(cacheName);
  const urls = [...assets.keys()];
  if (save) {
    // One batch rejects on any failed request. Bypass the browser's HTTP cache.
    await cache.addAll(urls.map(url => new Request(url, { cache: 'no-store' })));
  }
  const checks = await Promise.all(urls.map(async url => {
    const entry = await readAsset(cache, url);
    return entry && (await entry.blob()).size > 0;
  }));
  const complete = checks.every(Boolean);
  // A 200 response can still hold an empty script or an HTML error page.
  if (save && !complete) await caches.delete(cacheName);
  return complete;
}

self.addEventListener('message', event => {
  const [port] = event.ports;
  if (!port || !['save', 'status'].includes(event.data)) return;
  event.waitUntil(checkAssets(event.data === 'save').then(
    saved => port.postMessage({ saved }),
    () => port.postMessage({ saved: false }),
  ));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Directory and explicit index navigations share a single saved document.
  if (event.request.mode === 'navigate') url.search = '';
  const key = url.href === scope ? page : url.href;
  if (!assets.has(key)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await readAsset(cache, key)) || fetch(event.request);
  })());
});
