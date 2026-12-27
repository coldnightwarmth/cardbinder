import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, link, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_BASE } from '../asset-origin.mjs';
import { assetInventory } from './inventory.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export function mediaURL(key) {
  return new URL(key.split('/').map(encodeURIComponent).join('/'), ASSET_BASE);
}

export async function checkedBytes(key, source = root) {
  const entry = assetInventory().get(key);
  if (!entry || /(^|\/)\.\.?(\/|$)|^\/|\\/.test(key)) throw Error('Unknown asset ' + key);
  let bytes;
  if (source) {
    try { bytes = await readFile(join(source, key)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  if (!bytes) {
    const response = await fetch(mediaURL(key), { signal: AbortSignal.timeout(120000) });
    if (response.status !== 200) throw Error(key + ' HTTP ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (entry.size !== bytes.length || entry.sha256 !== createHash('sha256').update(bytes).digest('hex')) {
    throw Error('Asset checksum failed for ' + key);
  }
  return bytes;
}

export async function forEachAsset(keys, action, concurrency = 6) {
  const work = keys[Symbol.iterator]();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    for (const key of work) await action(key);
  }));
}

export async function restore(key) {
  const filename = join(root, key);
  const bytes = await checkedBytes(key);
  await mkdir(dirname(filename), {recursive: true});
  // Publish complete files atomically, without overwriting any local artwork.
  const tmp = filename + '.part-' + process.pid;
  await writeFile(tmp, bytes, {flag:'wx'});
  try { await link(tmp, filename); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  finally { await unlink(tmp); }
}
