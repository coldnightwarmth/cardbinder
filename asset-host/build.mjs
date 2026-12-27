// Pin frequently requested files to Pages' static edge tier. Everything else
// is served directly from R2 via the read-only binding in site/_worker.js.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { CARD_PREVIEW_MANIFESTS } from '../card-preview-index.mjs';
import { assetInventory } from './inventory.mjs';
import { checkedBytes, forEachAsset } from './media.mjs';

const output = fileURLToPath(new URL('./dist/', import.meta.url));
const source = process.env.LOCAL_ASSET_DIR;
const inventory = assetInventory();
const paths = new Set([
  'assets/ui/', 'assets/swag-pack/transparent/', 'assets/card-previews/manifests/',
  'assets/view-previews/clear/', 'assets/view-previews/portrait/',
  'assets/models/avatars-optimized/', 'assets/models/showroom-optimized/',
  'assets/models/showroom-pack/', 'assets/models/showroom-dratini/',
  'assets/models/table-white-mesh.glb', 'assets/models/table-display/angelgotchi.glb',
  'assets/models/table-display/squishy.glb', 'assets/showroom/',
  'assets/jpegs/animated-sprites/0000/card-25.webp', 'assets/limited/cards/0000/card-1.webp',
  'assets/drifmaker/wardrobe/', 'artmtg/assets/', 'cardnft.png', 'cardnft-back.webp',
]);
for (const key of inventory.keys()) {
  if (key.includes('/backs/')) paths.add(key.slice(0, key.lastIndexOf('/') + 1));
}
for (const [prefix, start] of [['assets/cardnft2/cards/0000/', 1], ['assets/cards/0000/', 0]]) {
  const previews = JSON.parse(await checkedBytes(CARD_PREVIEW_MANIFESTS[prefix], source));
  for (let i = start; i < start + 27; i++) {
    const preview = previews[prefix + 'card-' + i + '.webp'];
    if (preview) paths.add(preview);
  }
}

const exclude = Array.from([...paths].filter(p => p !== 'assets/models/avatars-optimized/'), p => '/' + p + (p.endsWith('/') ? '*' : ''));
if (exclude.length >= 100) throw Error('Too many Pages routing rules');
const files = new Set();
for (const path of paths) {
  if (!path.endsWith('/')) { files.add(path); continue; }
  const matches = Array.from(inventory.keys()).filter(key => key.startsWith(path));
  if (!matches.length) throw Error('Empty asset prefix ' + path);
  for (const key of matches) files.add(key);
}
await rm(output, {recursive:true, force:true});
await cp(new URL('./site/', import.meta.url), output, {recursive:true});
await forEachAsset(files, async key => {
  const bytes = await checkedBytes(key, source);
  const file = join(output, key);
  await mkdir(dirname(file), {recursive:true});
  // Pages doesn't automatically compress GLB. Serve the same decoded bytes
  // as the R2 originals. The read handler sets the transport encoding.
  const model = key.startsWith('assets/models/avatars-optimized/');
  await writeFile(model ? file + '.gz' : file, model ? gzipSync(bytes, {level:9}) : bytes);
});
await writeFile(join(output, '_routes.json'), JSON.stringify({version:1, include:['/*'], exclude}));
console.log('Verified and prepared', files.size, 'static files for Pages');
