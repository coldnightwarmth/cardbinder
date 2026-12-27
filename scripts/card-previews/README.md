# Card preview build

This pipeline produces one 260px-wide WebP tier for binder thumbnails and other
small card surfaces. Expanded cards and downloads continue to use the originals.
Preview calls above 260px deliberately return the original URL.

```sh
cd scripts/card-previews
npm ci
npm run build
npm run check
npm test
```

The build uses the verified R2 inventory. Register new originals with
`asset-host/sync.mjs record` after uploading them. Unchanged previews are reused.
The check decodes every preview and can fetch missing files from R2. To run it
offline, first restore `assets/card-previews/` with `asset-host/sync.mjs restore`.
Set `CARD_PREVIEW_REF` to read originals from an older Git revision.
`CARD_PREVIEW_WORKERS` controls simultaneous conversions (default 4, maximum 8).
`CARD_PREVIEW_LIMIT` is available for temporary sample builds; it intentionally
writes a partial index and must not be used for the final production build.

Each output name includes the source Git blob hash, conversion settings/version,
and sprite layout through a SHA-256 digest. Output names therefore change when the
source or conversion rules change. Increment the version in `build.mjs` if the
encoder or conversion behavior changes. Original query strings are matched
exactly so unbuilt future artwork revisions safely keep using their originals.

The tiny `card-preview-index.mjs` maps source directories to content-hashed
manifests. Each manifest is fetched only when its folder is first needed (usually
at most 1,000 cards). No card catalog is fetched to resolve a preview. A failed or
timed-out manifest, unavailable image, unlisted source, external URL, or larger
requested resolution falls back to the original image.

Color/alpha aspect ratios are preserved, with quality 85 and full alpha quality.
Animated sprite sheets retain exactly the same frame count and grid. Each frame
is resized separately before recomposition to prevent filtering across adjacent
frames. Original frame timings remain owned by the card catalog. Actual animated
WebP files are never silently converted to static images. Sources that cannot be
decoded are reported in `assets/card-previews/metrics.json` and excluded from the
index, retaining the original behavior.

`npm run check` fully decodes every generated image and checks its dimensions, all source manifests,
the index, and collection counts against the selected Git revision. It also
verifies that previously skipped originals are still the same Git blobs.

## Avatar atlas

`npm run avatar` converts only the embedded avatar PNG to lossless WebP. It checks
decoded RGBA equality and every geometry/animation buffer before writing. The
GLB retains its materials, UVs, normals, skeletons, skin weights, and all animation
clips. The build is idempotent; it skips an already optimized GLB. The Three.js
loader supports `EXT_texture_webp`; other image assets already require WebP.

## Mi Note Cards

The binder at `/minote/` displays all 1,430 numbered fronts from [Mons Shop](https://mons.shop/mi_note_cards).
The [Tensor collection](https://www.tensor.trade/trade/22af56d5-8cba-498c-8624-f42dd7677126)
also includes pack records. Only card and card receipt mints from this Solana
collection can match a front. The shared parser is in `minote-collection.mjs`.

To rebuild the static fallback, set `HELIUS_RPC_URL` and run
`node scripts/card-previews/sync-minote.mjs` from the repository root.
Set `MINOTE_CACHE` to a directory outside the checkout to reuse downloaded
fronts and JSON on retries. Rebuild the packed traits with
`node scripts/build-browser-traits.mjs` and regenerate both Worker catalogs.
Use the preview pipeline above after committing any new fronts. Normal pulls and
redemptions are picked up by the wallet API without rebuilding these files.

## Display previews and avatar packs

Run these builders from the repository root after installing this directory's
dependencies. Commit generated maps and images together. Full-size artwork and
avatar geometry stay in their original locations.

- `node scripts/card-previews/views.mjs` builds the Clear and portrait thumbnails.
  Set `CLEAR_SOURCE_DIR` to a local copy of the CDN's `clean_dark` folder to
  reuse the originals offline.
- `node scripts/card-previews/avatar-parts.mjs` indexes the optimized GLB files
  after changing either character's wardrobe packs.
- `node scripts/card-previews/wardrobe.mjs http://localhost:8000/drifmaker/`
  uses a locally served copy of the site and the editor's thumbnail renderer.
  For this optional step, install Playwright in this directory with
  `npm install --no-save --package-lock=false playwright` and run
  `npx playwright install chromium`. Bump the wardrobe JSON version in
  `drifmaker.js` when replacing the files.
