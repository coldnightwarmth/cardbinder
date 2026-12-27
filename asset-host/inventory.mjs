import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

// This is build/test data only. The browser never needs the entire catalog.
let inventory;
export function assetInventory() {
  if (!inventory) {
    const bytes = readFileSync(new URL('./files.json.gz', import.meta.url));
    inventory = new Map(JSON.parse(gunzipSync(bytes)).map(([key, size, sha256, blob]) => [key, { size, sha256, blob }]));
  }
  return inventory;
}
