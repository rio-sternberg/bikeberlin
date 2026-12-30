import * as THREE from 'three/webgpu';
const loader = new THREE.TextureLoader(), cache = new Map();
export function tex(name, srgb = name.endsWith('_c')) {
  if (!cache.has(name)) {
    const t = loader.load(`/tex/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; cache.set(name, t);
  }
  return cache.get(name);
}
