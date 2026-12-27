// Split each customizable avatar without touching the compressed primitives,
// texture bytes, rig, animation keys or material values.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseGlb, writeGlb } from './optimize-avatar.mjs';
import { characterDefaults } from '../../drifmaker-config.mjs';

export const groupFor = (name, defaults) => {
  const match = /^Drif_([a-z]+)_([a-z0-9]+)(?:_|$)/i.exec(name);
  if (!match) return 'core';
  const category = match[1].toLowerCase(), id = match[2].toLowerCase();
  if (category === 'ghost' || category === 'tail' || id === 'original' || defaults[category] === id) return 'core';
  if (category === 'hair') return 'head';
  if (['mouth', 'nose', 'brows', 'tattoo'].includes(category)) return 'face';
  return category;
};

export function splitAvatar(bytes, character) {
  const {json:source, bin} = parseGlb(bytes);
  const defaults = characterDefaults({character});
  const groups = new Map();
  const lookup = {};
  source.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return;
    if (node.children?.length) throw Error('Expected a leaf mesh in ' + node.name);
    const group = groupFor(node.name, defaults);
    if (!groups.has(group)) groups.set(group, new Set());
    groups.get(group).add(i);
    if (group !== 'core') {
      const [, category, id] = /^Drif_([a-z]+)_([a-z0-9]+)/i.exec(node.name);
      const key = (category.toLowerCase() === 'hair' ? 'head' : category.toLowerCase()) + ':' + id.toLowerCase();
      if (lookup[key] && lookup[key] !== group) throw Error('Ambiguous part ' + key);
      lookup[key] = group;
    }
  });
  const parts = new Map();
  for (const [group, nodes] of groups) {
    const json = structuredClone(source);
    const keep = i => source.nodes[i].mesh === undefined || nodes.has(i);
    // Keep the original node indices so animation targets and skin joints
    // cannot shift. Unused leaf slots aren't connected to this scene.
    for (const scene of json.scenes) scene.nodes = scene.nodes.filter(keep);
    json.nodes.forEach((node, i) => {
      if (!keep(i)) json.nodes[i] = {};
      else if (node.children) node.children = node.children.filter(keep);
    });
    if (group !== 'core') delete json.animations;
    const references = new Map();
    function remap(list, object, field) {
      const id = object[field];
      if (id === undefined) return;
      if (!references.has(list)) {
        references.set(list, new Map());
        json[list] = [];
      }
      const ids = references.get(list);
      if (!ids.has(id)) {
        ids.set(id, ids.size);
        json[list].push(structuredClone(source[list][id]));
      }
      object[field] = ids.get(id);
    }
    for (const node of json.nodes) remap('meshes', node, 'mesh');
    for (const mesh of json.meshes) for (const p of mesh.primitives) {
      remap('materials', p, 'material');
      remap('accessors', p, 'indices');
      for (const attr of Object.keys(p.attributes)) remap('accessors', p.attributes, attr);
      remap('bufferViews', p.extensions.KHR_draco_mesh_compression, 'bufferView');
    }
    for (const skin of json.skins) remap('accessors', skin, 'inverseBindMatrices');
    for (const clip of json.animations || []) for (const track of clip.samplers) {
      remap('accessors', track, 'input');
      remap('accessors', track, 'output');
    }
    for (const accessor of json.accessors) remap('bufferViews', accessor, 'bufferView');
    function visitMaterial(object) {
      for (const [name,value] of Object.entries(object)) {
        if (!value || typeof value !== 'object') continue;
        if (name.endsWith('Texture')) remap('textures', value, 'index');
        else visitMaterial(value);
      }
    }
    for (const mat of json.materials) visitMaterial(mat);
    if (!references.has('textures')) {
      delete json.textures;
      delete json.images;
      delete json.samplers;
    }
    for (const tex of json.textures || []) {
      remap('images', tex, 'source');
      if (tex.extensions?.EXT_texture_webp) remap('images', tex.extensions.EXT_texture_webp, 'source');
    }
    for (const img of json.images || []) remap('bufferViews', img, 'bufferView');
    const chunks = [];
    let offset = 0;
    for (const view of json.bufferViews) {
      const start = view.byteOffset || 0;
      const size = Math.ceil(view.byteLength / 4) * 4;
      chunks.push(bin.subarray(start, start + view.byteLength), Buffer.alloc(size - view.byteLength));
      view.byteOffset = offset;
      offset += size;
    }
    json.buffers[0].byteLength = offset;
    parts.set(group, writeGlb(json, Buffer.concat(chunks)));
  }
  return {parts, lookup};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = 'assets/models/avatars-optimized';
  await mkdir(dir, {recursive:true});
  const index = {};
  for (const [character, file] of [['drifella','drifella-customizable'], ['drilady','drilady-base']]) {
    const {parts,lookup} = splitAvatar(await readFile(join(dir, file + '.glb')),character);
    index[character] = lookup;
    for (const [group, bytes] of parts) {
      const key = join(dir, character + '-' + group + '-v1.glb');
      await writeFile(key, bytes);
      console.log(key, bytes.length);
    }
  }
  await writeFile('avatar-groups.mjs', '// Generated by scripts/card-previews/avatar-groups.mjs\nexport const AVATAR_GROUPS = ' + JSON.stringify(index,null,2) + ';\n');
}
