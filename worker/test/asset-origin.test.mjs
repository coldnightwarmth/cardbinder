import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import host from '../../asset-host/site/_worker.js';
import { assetInventory } from '../../asset-host/inventory.mjs';
import { mediaURL } from '../../asset-host/media.mjs';
import { ASSET_BASE } from '../../asset-origin.mjs';
import { CARD_PREVIEW_MANIFESTS } from '../../card-preview-index.mjs';

test('collection routes preconnect to the media origin and keep Art MTG isolated', () => {
  const inventory = assetInventory();
  for (const path of Object.values(CARD_PREVIEW_MANIFESTS)) {
    assert.ok(inventory.get(path)?.size > 0, path);
    assert.ok(path.startsWith('assets/card-previews/manifests/'));
  }
  for (const path of ['index.html', 'cardnft1/index.html', 'show/index.html', 'drifmaker/index.html', 'artmtg/index.html']) {
    const html = readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
    assert.ok(html.includes('rel="preconnect" href="' + ASSET_BASE + '" crossorigin'), path);
    assert.ok(html.includes(ASSET_BASE + 'cardnft.png'), path);
    if (!path.startsWith('artmtg/')) assert.ok(!html.includes('artmtg/assets/'));
    for (const [, key] of html.matchAll(/(?:src|href)="https:\/\/cards-art-assets\.pages\.dev\/([^"?]+)\??[^"]*"/g)) {
      assert.ok(inventory.has(decodeURIComponent(key)), key);
    }
  }
});

test('the media endpoint rejects writes and does not expose other paths', async () => {
  for (const [path, method, status] of [
    ['assets/test.webp', 'PUT', 405], ['assets/test.webp', 'DELETE', 405],
    ['assets/test.webp', 'OPTIONS', 204], ['private', 'GET', 404],
    ['assets/%2e%2e%2fprivate', 'GET', 404], ['assets/%xy', 'GET', 400],
  ]) {
    const request = new Request(new URL(path, ASSET_BASE), { method });
    const response = await host.fetch(request, {}, {});
    assert.equal(response.status, status);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
  }
});

test('R2 preserves exact keys, full reads, partial reads, ETags and CORS', async t => {
  const old = globalThis.caches;
  t.after(() => { if (old) globalThis.caches = old; else delete globalThis.caches; });
  const cache = new Map();
  globalThis.caches = {default: {
    match: async url => cache.get(url)?.clone(),
    put: async (url, res) => cache.set(url, res),
  }};
  const key = 'artmtg/assets/art/Théâtre, #2.png';
  const url = mediaURL(key);
  const env = { MEDIA: { async get(path, options) {
    assert.equal(path, key);
    const range = options?.range?.get('Range');
    return {size:4, httpEtag:'"test"', body:range ? 'ab' : 'abcd',
      range:{offset:0, length:range ? 2 : 4},
      writeHttpMetadata: headers => headers.set('Content-Type','image/png')};
  }}};
  const send = (headers = {}, method = 'GET') => host.fetch(new Request(url, {headers, method}), env, {waitUntil(){}});
  const full = await send();
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('access-control-allow-origin'), '*');
  assert.equal(await full.text(), 'abcd');
  const part = await send({Range:'bytes=0-1'});
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 0-1/4');
  assert.equal(await part.text(), 'ab');
  assert.equal(await (await send()).text(), 'abcd');
  assert.equal((await send({}, 'HEAD')).body, null);
  assert.equal((await send({'If-None-Match':'"test"'})).status, 304);
});

test('avatar bundles are sent with exactly one gzip layer', async () => {
  const key = 'assets/models/avatars-optimized/drifella-customizable.glb';
  const response = await host.fetch(new Request(mediaURL(key)), {ASSETS:{fetch: async url => {
    assert.equal(url.pathname, '/' + key + '.gz');
    return new Response(gzipSync('glTF'));
  }}});
  assert.equal(response.headers.get('content-encoding'), 'gzip');
  assert.equal(gunzipSync(await response.arrayBuffer()).toString(), 'glTF');
});
