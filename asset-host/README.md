# Site media

The original images, animations, metadata, models and preview files live in
the dedicated Cloudflare R2 bucket `cards-art-assets`. The public origin is
`https://cards-art-assets.pages.dev/`. Catalog paths stay relative to preserve
card identities. Only the Art MTG app resolves paths under `artmtg/assets/`.

Normal local development uses the public media origin. Use Node 22 or later
from the repository root. The compressed inventory records paths, sizes and
SHA-256 hashes. Source images also retain the Git blob IDs used for preview
names. The browser never downloads this inventory.

## Verify and restore

```sh
node asset-host/sync.mjs verify assets/ui/
node asset-host/sync.mjs restore assets/models/table-white-mesh.glb
node asset-host/sync.mjs restore assets/card-previews/
```

Use a trailing slash for directories. `--all` downloads the full archive.
Restores check the downloaded bytes and leave existing local files intact.
The worker test suite fetches missing model and portrait fixtures on its
first run. Use `node asset-host/sync.mjs test-assets` to prepare them in advance.

## Add a file

Choose a new, versioned path for changed artwork so old clients and caches
can keep their existing URLs. Install the worker dependencies with
`npm ci --prefix worker` and use Wrangler with the project's Cloudflare account.

```sh
key=assets/ui/example-v2.webp
worker/node_modules/.bin/wrangler r2 object put "cards-art-assets/$key" --remote --file "$key" --content-type image/webp
node asset-host/sync.mjs record "$key"
```

Use the appropriate content type for each upload. The record command checks
the remote object against the local file before updating `files.json.gz`.
For new cards, record originals first, run the [preview build](../scripts/card-previews/README.md)
and upload and record any new previews and manifests too. Run
`node scripts/card-previews/opening.mjs` to refresh the first-page hints in
the binder HTML. Run the same command with `--check` to detect stale hints.

## Avatar bundles

Restore `assets/models/avatars-optimized/drifella-customizable.glb` and
`assets/models/avatars-optimized/drilady-base.glb` before running
`node scripts/card-previews/avatar-groups.mjs`. It produces a starter model
and wardrobe groups for each character, plus the lookup in `avatar-groups.mjs`.
When changing the source models, version the output filenames in the generator,
the avatar loader and the Drifmaker preload together. Upload and record the
new GLBs before deploying the cache or publishing the new lookup.

## Publish the edge cache

```sh
node asset-host/build.mjs
(cd asset-host && ../worker/node_modules/.bin/wrangler pages deploy --project-name cards-art-assets --branch main)
node asset-host/sync.mjs verify "$key"
```

Build before deploying. The build recreates `asset-host/dist/` from verified
local files and fetches missing files. It bundles frequently used media on
Pages, including the files for the first spreads. The compressed avatar
bundles decode to the same bytes as their R2 originals. Other requests use
the read-only Pages Function and R2 binding. The wallet and showroom services
are independent of this deployment.

Verify the public URLs before publishing references to new files. Commit the
inventory, generated source indexes and code changes. Keep media out of Git.
To roll back, redeploy the previous Pages version and revert the corresponding
site changes. Keep previous R2 keys available for cached clients.
