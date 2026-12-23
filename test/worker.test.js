const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const directory = join(__dirname, '../public');
const source = readFileSync(join(directory, 'sw.js'), 'utf8');
const scope = 'https://example.test/reader/';
const files = {
  'index.html': 'text/html',
  'style.css': 'text/css',
  'reader.js': 'text/javascript',
  'alder-lake.jpg': 'image/jpeg',
};

test('the Pages directory contains each required asset', () => {
  for (const file of Object.keys(files)) {
    const info = statSync(join(directory, file));
    assert.ok(info.isFile() && info.size > 0, file);
  }
});

function worker({ missing, unreadable, htmlFallback, empty } = {}) {
  const handlers = {};
  const entries = new Map();
  const names = new Set();
  const cache = {
    async addAll(requests) {
      // Like Cache.addAll, commit only after every download succeeds.
      const batch = requests.map(({ url, cache }) => {
        assert.equal(cache, 'no-store');
        const file = url.slice(scope.length);
        if (!files[file] || file === missing) throw new TypeError('Failed to fetch');
        const type = file === htmlFallback ? 'text/html' : files[file];
        const body = file === empty ? '' : file;
        return [url, new Response(body, { headers: { 'Content-Type': type } })];
      });
      for (const [url, response] of batch) entries.set(url, response);
    },
    async match(request) {
      const url = request.url ?? String(request);
      if (unreadable && url === scope + unreadable) return undefined;
      return entries.get(url)?.clone();
    },
  };
  runInNewContext(source, {
    self: {
      registration: { scope },
      addEventListener(type, handler) { handlers[type] = handler; },
      clients: { claim: async () => {} },
    },
    URL, Request,
    caches: {
      async open(name) { names.add(name); return cache; },
      async keys() { return [...names]; },
      async delete(name) { entries.clear(); return names.delete(name); },
    },
    fetch: async () => { throw new TypeError('Offline'); },
  });

  return {
    names,
    async activate() {
      let work;
      handlers.activate({ waitUntil(promise) { work = promise; } });
      await work;
    },
    async replies(data) {
      let work;
      const saved = [];
      handlers.message({
        data,
        ports: [{ postMessage: reply => saved.push(reply.saved) }],
        waitUntil(promise) { work = promise; },
      });
      await work;
      return saved;
    },
    request(path, mode = 'same-origin') {
      let response;
      handlers.fetch({
        request: { url: new URL(path, scope).href, method: 'GET', mode },
        respondWith(promise) { response = promise; },
      });
      return response;
    },
  };
}

test('activation only removes old cache versions for this reader scope', async () => {
  const reader = worker();
  await reader.replies('status');
  const [current] = reader.names;
  assert.match(current, /:v\d+$/);
  const neighbor = current.replace('/reader/', '/other/');
  reader.names.add(neighbor);
  reader.names.add(current.replace(/:v\d+$/, ':v0'));
  await reader.activate();
  assert.deepEqual([...reader.names], [current, neighbor]);
});

test('save verifies all assets and serves both page URLs and their resources offline', async () => {
  const reader = worker();
  assert.deepEqual(await reader.replies('status'), [false]);
  assert.deepEqual(await reader.replies('save'), [true]);
  assert.deepEqual(await reader.replies('status'), [true]);
  for (const path of ['./', 'index.html', './?from=bookmark']) {
    const response = await reader.request(path, 'navigate');
    assert.equal(await response.text(), 'index.html');
  }
  for (const path of ['style.css', 'reader.js', 'alder-lake.jpg']) {
    const response = await reader.request(path);
    assert.equal(await response.text(), path);
  }
});

for (const [reason, fault] of [
  ['a rejected download', { missing: 'alder-lake.jpg' }],
  ['a resolved write with a missing cache entry', { unreadable: 'style.css' }],
  ['a 200 HTML fallback for the image', { htmlFallback: 'alder-lake.jpg' }],
  ['a zero-byte file', { empty: 'reader.js' }],
]) {
  test(reason + ' never reports Saved', async () => {
    const reader = worker(fault);
    assert.deepEqual(await reader.replies('save'), [false]);
    assert.deepEqual(await reader.replies('status'), [false]);
    await assert.rejects(reader.request('reader.js'), /Offline/);
  });
}

test('unrelated URLs pass through untouched', () => {
  const reader = worker();
  assert.equal(reader.request('other.html'), undefined);
  assert.equal(reader.request('/index.html'), undefined);
  assert.equal(reader.request('https://elsewhere.test/reader/style.css'), undefined);
});
