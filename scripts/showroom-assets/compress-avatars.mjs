#!/usr/bin/env node
// Builds the Draco-compressed avatar files that showroom-avatar.js loads.
//
// The Blender exports in assets/models/drifmaker and assets/models/drilady stay
// the source of truth. This step rewrites embedded textures as lossless WebP and
// Draco-compresses geometry, leaving nodes, names, materials, the rig and every
// animation clip untouched, so wardrobe toggling by node name keeps working.
//
// Run after any of the build_drifmaker / build_drilady scripts:
//   node scripts/showroom-assets/compress-avatars.mjs
// then bump the matching ?v= in showroom-avatar.js.
//
// Requires Node 18+ and network access for `npx @gltf-transform/cli`.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "assets/models/avatars-optimized");
const SOURCES = [
  "assets/models/drifmaker/drifella-customizable.glb",
  "assets/models/drifmaker/drifella-collection-wave.glb",
  "assets/models/drilady/drilady-base.glb",
  "assets/models/drilady/drilady-archive.glb",
  "assets/models/drilady/drilady-collection-wave.glb",
  "assets/models/drilady/drilady-bunny-study.glb",
];

const gltfTransform = (...args) => execFileSync(
  "npx",
  ["--yes", "@gltf-transform/cli@4", ...args],
  { stdio: ["ignore", "ignore", "inherit"] },
);
const megabytes = (file) => (statSync(file).size / 1048576).toFixed(1);

mkdirSync(OUT, { recursive: true });
const scratch = mkdtempSync(path.join(tmpdir(), "avatar-compress-"));
try {
  for (const relative of SOURCES) {
    const source = path.join(ROOT, relative);
    const target = path.join(OUT, path.basename(relative));
    const textured = path.join(scratch, path.basename(relative));
    // Textures first: gltf-transform decodes Draco on read, so Draco must be the last step.
    gltfTransform("webp", source, textured, "--lossless", "true");
    gltfTransform("draco", textured, target);
    console.log(`${path.basename(relative)}: ${megabytes(source)} MB -> ${megabytes(target)} MB`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
