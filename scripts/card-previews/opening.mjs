// Keep only this route's first nine content hashes in each HTML document.
// The viewer still resolves the catalog normally, so hints can never change a card.
import { readFile, writeFile } from 'node:fs/promises';
import { CARD_PREVIEW_MANIFESTS } from '../../card-preview-index.mjs';
import { CARD_NFT_ANIMATED_SPRITES } from '../../cardnft-animated-sprites.js';
import clearPreview from '../../assets/view-previews/clear.mjs';
import { checkedBytes } from '../../asset-host/media.mjs';
import { COLLECTION_CARD_COUNTS } from '../../collection-card-counts.mjs';
import { assetInventory } from '../../asset-host/inventory.mjs';

const root = new URL('../../', import.meta.url);
const manifests = new Map();
for (const id of Object.keys(COLLECTION_CARD_COUNTS)) {
  const page = new URL(id === 'cardnft2' ? 'index.html' : id + '/index.html', root);
  const catalog = await import(new URL((id === 'cardnft1' ? 'cardnft' : id) + '-data.js', root));
  const cards = Object.values(catalog).find(entries => Array.isArray(entries) && entries[0]?.file);
  const hashes = [];
  for (const card of cards.slice(0, 9)) {
    const source = card.animation?.sprite?.file || CARD_NFT_ANIMATED_SPRITES[card.file]?.file || card.file;
    const manifest = CARD_PREVIEW_MANIFESTS[source.slice(0, source.lastIndexOf('/') + 1)];
    if (manifest && !manifests.has(manifest)) {
      const bytes = assetInventory().has(manifest) ? await checkedBytes(manifest) : await readFile(new URL(manifest,root));
      manifests.set(manifest, JSON.parse(bytes));
    }
    const file = id === 'clear' ? clearPreview(source) : manifests.get(manifest)?.[source];
    const hash = file?.match(/\/([0-9a-f]{20})\.webp$/)?.[1];
    if (hash) hashes.push(hash);
  }
  const html = await readFile(page, 'utf8');
  const next = html.replace(/data-opening="[^"]*"/, 'data-opening="' + hashes.join(' ') + '"');
  if (!next.includes('data-opening="') || !hashes.length) throw Error('Missing first spread for ' + id);
  if (next !== html) {
    if (process.argv.includes('--check')) throw Error('Stale first spread for ' + id);
    await writeFile(page, next);
  }
}
