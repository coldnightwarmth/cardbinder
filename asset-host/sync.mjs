import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { assetInventory } from './inventory.mjs';
import { checkedBytes, forEachAsset, mediaURL, restore } from './media.mjs';
import { CARD_PREVIEW_MANIFESTS } from '../card-preview-index.mjs';

const [command, ...args] = process.argv.slice(2);
const root = new URL('../', import.meta.url);
const inventory = assetInventory();
const keys = [...inventory.keys()];
if (command === 'test-assets') {
  // The geometry and alpha tests inspect the original bytes, even on shallow clones.
  const fixtures = new Set(keys.filter(key =>
    /^assets\/models\/(drifmaker|drilady|showroom-optimized|showroom-character)\/.*\.glb$/.test(key)
    || /^assets\/drifmaker\/portrait\/.*\.(png|svg)$/.test(key)));
  fixtures.add('assets/models/drifmaker/manifest.json');
  fixtures.add('assets/models/showroom-optimized/metrics.json');
  for (const [path, file] of Object.entries(CARD_PREVIEW_MANIFESTS)) {
    if (path.startsWith('assets/minote/')) fixtures.add(file);
  }
  const missing = [...fixtures].filter(key => !existsSync(new URL(key, root)));
  if (missing.length) {
    console.log('Downloading', missing.length, 'missing test fixtures from R2');
    await forEachAsset(missing, restore, 3);
  }
} else if (['restore', 'verify'].includes(command) && args.length) {
  const selected = keys.filter(k => args.some(p => p === '--all' || k === p || (p.endsWith('/') && k.startsWith(p))));
  if (!selected.length) throw Error('No inventory entries match. Use a trailing slash for a directory.');
  await forEachAsset(selected, command === 'restore' ? restore : key => checkedBytes(key, null));
  console.log(command, selected.length, 'verified files');
} else if (command === 'record' && args.length) {
  // Only index media after checking an exact byte match through the public host.
  for (const key of args) {
    if (!/^(artmtg\/)?assets\//.test(key) || /(^|\/)\.{1,2}(\/|$)|[?#\\]/.test(key)) throw Error('Invalid key ' + key);
    const bytes = await readFile(new URL(key, root));
    inventory.set(key, { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    await checkedBytes(key, null);
    console.log('Verified', mediaURL(key).href);
  }
  const rows = [...inventory.keys()].sort().map(k => [k, inventory.get(k).size, inventory.get(k).sha256]);
  await writeFile(new URL('./files.json.gz', import.meta.url), gzipSync(JSON.stringify(rows), {level:9}));
} else {
  throw Error('Use restore or verify with file paths, directory prefixes or --all, or record with uploaded keys.');
}
