const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const scope = 'https://example.test/fieldnotes/';
const handlers = {},
  saved = new Map();
const cache = {
  async addAll(items) {
    for (const url of items) {
      assert.ok(url.startsWith(scope));
      const file = url.slice(scope.length) || 'index.html';
      assert.ok(fs.statSync(path.join(root, file)).size > 0);
      saved.set(url, 'old');
    }
  },
  async match(req) {
    return saved.get(req.url);
  },
  async put(req, value) {
    saved.set(req.url, value);
  },
};
let online = true;
const context = {
  URL,
  self: {
    registration: { scope },
    clients: { claim() {} },
    addEventListener(key, fn) {
      handlers[key] = fn;
    },
  },
  caches: {
    async open() {
      return cache;
    },
    async keys() {
      return [];
    },
  },
  async fetch(req, opts) {
    assert.equal(opts.cache, 'no-cache');
    if (!online) throw Error('Offline');
    return {
      ok: true,
      type: 'basic',
      body: 'new',
      clone() {
        return this.body;
      },
    };
  },
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), context);
function emit(name, props = {}) {
  let value;
  handlers[name]({
    ...props,
    waitUntil: (x) => (value = x),
    respondWith: (x) => (value = x),
  });
  return value;
}
(async () => {
  await emit('install');
  await emit('activate');
  const get = (file, method = 'GET') => emit('fetch', { request: { url: scope + file, method } });
  assert.equal((await get('fieldnotes.js')).body, 'new');
  assert.ok(!saved.has(scope + 'vendor/wllama.wasm'));
  await get('vendor/wllama.wasm');
  online = false;
  assert.equal(await get('vendor/wllama.wasm'), 'new');
  assert.equal(await get('fieldnotes.js'), 'new');
  assert.equal(await get(''), 'old');
  assert.equal(get('responses.csv'), undefined);
  assert.equal(get('data.json'), undefined);
  assert.equal(get('index.html', 'POST'), undefined);
  assert.equal(get('model.gguf'), undefined);
  console.log('PASS: subpath hosting, fresh releases, offline fallback, private files excluded');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
