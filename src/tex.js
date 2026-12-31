import * as THREE from 'three/webgpu';
// Works at any address, also in a sub folder as on GitHub Pages.
export const asset = p => new URL(import.meta.env.BASE_URL + p, globalThis.location?.origin ?? 'http://localhost').href;
const loader = new THREE.TextureLoader(), cache = new Map();
export function tex(name, srgb = name.endsWith('_c')) {
  if (!cache.has(name)) {
    const t = loader.load(asset(`tex/${name}.jpg`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; cache.set(name, t);
  }
  return cache.get(name);
}
