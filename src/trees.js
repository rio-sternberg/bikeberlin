import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, step, float, mix, mx_noise_float, normalMap, positionLocal, positionWorld, sin, texture, time, uv, vec2, vec3 } from 'three/tsl';
import { tex } from './tex.js';
import { rng } from './facade.js';
import { isStill, Slots, setCount, instanced } from './kit.js';
import { night, sunWay } from './night.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

// One tree, 10 m tall with a crown 7 m wide. Real sizes come from the tree register.
function grow(seed, { spread = 1, sparse = 1, up = .25 }) {
  const r = rng(seed), segs = [], twigs = [], rnd = () => r() * 2 - 1;
  const branch = (p, d, len, rad, depth) => {
    const n = depth === 0 ? 5 : 3; let a = p, dir = d.clone();
    for (let i = 0; i < n; i++) {
      dir.add(V(rnd() * .13, depth ? up * .13 : 0, rnd() * .13)).normalize();
      const b = a.clone().addScaledVector(dir, len / n), r0 = rad * (1 - i / n * .45), r1 = rad * (1 - (i + 1) / n * .45);
      segs.push([a, b, r0, r1, depth]); if (depth >= 3 || (depth === 2 && i)) twigs.push([b, dir.clone(), depth]); a = b;
      if (depth && depth < 4 && i < n - 1 && r() < .75) side(b, dir, len, r1, depth);
    }
    if (depth < 4) for (let k = 0, c = depth === 0 ? 5 : 2; k < c; k++) side(a, dir, len, rad * .58, depth, k / c);
  };
  const side = (p, dir, len, rad, depth, turn = r()) => {
    const ax = Math.abs(dir.y) > .9 ? V(1, 0, 0) : UP, u = new THREE.Vector3().crossVectors(dir, ax).normalize(), w = new THREE.Vector3().crossVectors(dir, u), t = (turn + r() * .15) * Math.PI * 2, tilt = (depth === 0 ? .5 + r() * .45 : .5 + r() * .4) * spread;
    const d = dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(u, Math.sin(tilt) * Math.cos(t)).addScaledVector(w, Math.sin(tilt) * Math.sin(t)).normalize();
    branch(p, d, (depth === 0 ? 3.3 : len * .62) * (.8 + r() * .4), rad * .66, depth + 1);
  };
  branch(V(0, -.2, 0), V(rnd() * .03, 1, rnd() * .03).normalize(), 3.3, .19, 0);
  return { segs, twigs: twigs.filter(() => r() < sparse), r };
}

function wood(segs, maxDepth, thin = 1) {
  const p = [], n = [], u = [], ix = [];
  for (const [a, b, r0, r1, depth] of segs) {
    if (depth > maxDepth) continue; const k = depth === 0 ? 9 : depth < 3 ? 5 : 3, d = b.clone().sub(a), l = d.length(); d.normalize();
    const x = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > .9 ? V(1, 0, 0) : UP).normalize(), z = new THREE.Vector3().crossVectors(d, x), o = p.length / 3;
    for (let i = 0; i <= k; i++) { const t = i / k * Math.PI * 2, q = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t)); for (const [c, r, v] of [[a, r0, 0], [b, r1, l]]) { const flare = depth === 0 && c.y < .4 ? 1.35 : 1; p.push(c.x + q.x * r * flare * thin, c.y + q.y * r, c.z + q.z * r * flare * thin); n.push(q.x, q.y, q.z); u.push(i / k * Math.max(1, Math.round(r0 * 9)), (a.y + v) / 1.2); } if (i) ix.push(o + i * 2 - 2, o + i * 2, o + i * 2 - 1, o + i * 2 - 1, o + i * 2, o + i * 2 + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}

function leaves({ twigs, r }, per, size) {
  const p = [], n = [], u = [], c = [], ix = [], mid = V(0, 6, 0);
  for (const [b, d] of twigs) for (let k = 0, all = Math.floor(per) + (r() < per % 1 ? 1 : 0); k < all; k++) {
    const s = size * (.7 + r() * .6), o = b.clone().add(V(r() - .5, r() - .6, r() - .5).multiplyScalar(.75)), x = V(r() - .5, (r() - .5) * .7, r() - .5).normalize(), y = d.clone().multiplyScalar(.5).add(V(r() - .5, r() - .8, r() - .5)).cross(x).cross(x).normalize().multiplyScalar(-1), i = p.length / 3;
    const nn = o.clone().sub(mid).normalize().multiplyScalar(.75).add(V(0, .45, 0)).add(new THREE.Vector3().crossVectors(x, y).multiplyScalar(.25)).normalize(), cell = r() * 4 | 0, cu = cell % 2 * .5, cv = (cell >> 1) * .5, warm = r(), thin = r(), lum = .72 + r() * .5;
    for (const [q, w] of [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]]) { p.push(o.x + (x.x * q + y.x * w) * s, o.y + (x.y * q + y.y * w) * s, o.z + (x.z * q + y.z * w) * s); n.push(nn.x, nn.y, nn.z); u.push(cu + (q + .5) * .5, cv + w * .5); c.push(warm, lum, thin); }
    ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('tone', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g;
}

// Four sprays of real leaves, cut from the photo scan and laid along a twig.
async function sprays() {
  const load = s => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = `/tex/${s}.jpg`; }), [col, al] = await Promise.all([load('leaf_c'), load('leaf_a')]), S = col.width;
  const cut = document.createElement('canvas'); cut.width = cut.height = S; const x = cut.getContext('2d', { willReadFrequently: true });
  x.drawImage(al, 0, 0); const m = x.getImageData(0, 0, S, S).data; x.drawImage(col, 0, 0); const q = x.getImageData(0, 0, S, S);
  for (let i = 0; i < q.data.length; i += 4) { const l = (q.data[i] + q.data[i + 1]) / 2; q.data[i] = q.data[i + 1] = q.data[i + 2] = Math.min(255, l * 1.15); q.data[i + 3] = m[i]; } x.putImageData(q, 0, 0);
  const box = []; for (let k = 0; k < 6; k++) { const X = (k % 3) * S / 3 | 0, Y = (k / 3 | 0) * S / 2 | 0; let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0; for (let j = Y; j < Y + S / 2; j += 3) for (let i = X; i < X + S / 3 - 1; i += 3) if (m[(j * S + i) * 4] > 128) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); } if (x1 > x0) box.push([x0, y0, x1 - x0, y1 - y0]); }
  const out = document.createElement('canvas'); out.width = out.height = 1024; const g = out.getContext('2d'), r = rng('spray');
  for (let c = 0; c < 4; c++) { g.save(); g.beginPath(); g.rect(c % 2 * 512, (c >> 1) * 512, 512, 512); g.clip(); g.translate(c % 2 * 512 + 256, (c >> 1) * 512 + 512); g.strokeStyle = '#6b5a48'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(30 * (c - 1.5), -230, 0, -430); g.stroke();
    for (let i = 0; i < 19; i++) { const t = .08 + i / 19 * .88, [a, b, w, h] = box[r() * box.length | 0], s = (66 + r() * 34) / h, sd = i % 2 ? 1 : -1; g.save(); g.translate(sd * 8, -t * 440); g.translate(sd * r() * 95, r() * 30); g.rotate(sd * (.3 + r() * 1.5)); g.filter = `brightness(${.75 + r() * .4})`; g.drawImage(cut, a, b, w, h, -w * s / 2, -h * s, w * s, h * s); g.restore(); } g.restore(); }
  const t = new THREE.CanvasTexture(out); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const KIND = { Tilia: 0, Acer: 1, Aesculus: 2, Platanus: 3, Robinia: 4, Populus: 4, Fraxinus: 4 };
const TONE = [['#dba820', '#8f9430'], ['#dc9a24', '#c4581c'], ['#b8762a', '#8a7a30'], ['#cfa03a', '#808a3c'], ['#dcc040', '#93a340'], ['#c79c30', '#86883a']].map(p => p.map(c => new THREE.Color(c)));

export async function buildTrees(world, ground, scene, F) {
  const map = await sprays(), spec = [{ spread: .85, sparse: .95 }, { spread: 1, sparse: .85 }, { spread: 1.05, sparse: .9 }, { spread: 1.1, sparse: .75 }, { spread: .75, sparse: .8, up: .5 }, { spread: .8, sparse: .85 }];
  const bark = new THREE.MeshStandardNodeMaterial({ roughness: .95 }); bark.colorNode = texture(tex('bark_c'), uv().mul(vec2(1, 1))).rgb.mul(.55).mul(float(1).add(mx_noise_float(positionWorld.mul(1.5)).mul(.2))); bark.normalNode = normalMap(texture(tex('bark_n'), uv()), vec2(1.2));
  const kinds = spec.map((s, i) => {
    const t = grow('baum' + i, s), near = [wood(t.segs, 4), leaves(t, 7, .7)], far = [wood(t.segs, 3, 1.35), leaves(t, 1.4, 1.35)];
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1, alphaTest: .4, envMapIntensity: .5 }), tone = attribute('tone', 'vec3'), px = texture(map, uv()), [a, b] = TONE[i];
    const patch = mx_noise_float(positionWorld.mul(.35)).mul(.5).add(tone.x).clamp(0, 1), col = mix(vec3(a.r, a.g, a.b), vec3(b.r, b.g, b.b), patch.pow(1.6));
    m.colorNode = col.mul(px.r.mul(1.25)).mul(tone.y); const P = positionWorld, bare = sin(P.x.mul(.23).add(sin(P.z.mul(.17)).mul(2))).mul(sin(P.z.mul(.27).add(1.3))).mul(.2).add(sin(P.x.mul(2.3).add(P.y.mul(1.7))).mul(sin(P.z.mul(2.1).sub(P.y.mul(1.9)))).mul(.14)).add(.86) /* plain waves: this runs for every pixel of every leaf */, back = positionWorld.sub(cameraPosition).normalize().dot(sunWay).max(0).pow(4); m.opacityNode = px.a.mul(step(tone.z, bare)); m.emissiveNode = col.mul(px.r).mul(back.mul(1.1).add(.17)).mul(night.mul(-.97).add(1)); // light through the leaves
    const p = positionLocal; m.positionNode = p.add(vec3(sin(time.mul(1.7).add(p.x.mul(.8)).add(p.y)), sin(time.mul(2.3).add(p.z)).mul(.5), sin(time.mul(1.4).add(p.z.mul(.7)))).mul(.022));
    return { near, far, m, list: [] };
  });
  const pit = [];
  world.trees.forEach((t, i) => {
    const r = rng('t' + i), h = THREE.MathUtils.clamp(t.h || 9, 4, 24), c = THREE.MathUtils.clamp(t.c || h * .6, 2.5, 15), k = kinds[KIND[t.g] ?? 5], [x, y] = t.p, on = F.roadAt(x, y) > 0;
    const s = V(c / 7, h / 10, c / 7);
    k.list.push({ m: new THREE.Matrix4().compose(V(x, ground(x, y) + (on ? .1 : 0), -y), new THREE.Quaternion().setFromAxisAngle(UP, r() * 6.28), s), x, z: -y });
    if (on && F.roadAt(x, y) < 6) pit.push([x, y]);
  });
  const make = (g, m, n, cast) => { isStill(m); const o = instanced(g, m, Math.max(2, n)); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; setCount(o, 0); scene.add(o); return o; };
  for (const k of kinds) { const all = new Float32Array(Math.max(2, k.list.length) * 16); k.list.forEach((t, i) => t.m.toArray(all, i * 16)); [k.n, k.f] = [k.near, k.far].map(l => { const o = l.map((g, i) => make(g, i ? k.m : bark, k.list.length, true)); o[1].instanceMatrix = o[0].instanceMatrix; return new Slots(o, [[o[0].instanceMatrix, 16, all]]); }); }
  let last = null; const look = new THREE.Vector3();
  const lod = cam => { // nearby trees in full, distant ones light, none behind the camera
    cam.getWorldDirection(look); const e = cam.position; if (last && last[0].distanceTo(e) < 3 && last[1].dot(look) > .985) return; last = [e.clone(), look.clone()];
    for (const k of kinds) { const a = [], b = []; k.list.forEach((t, i) => { const dx = t.x - e.x, dz = t.z - e.z, d = Math.hypot(dx, dz); if (d > 420 || (d > 45 && dx * look.x + dz * look.z < -10)) return; (d < 48 ? a : b).push(i); }); k.n.show(a); k.f.show(b); }
  };

  // tree pits and single fallen leaves
  const pg = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), pm = new THREE.MeshStandardNodeMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); pm.colorNode = mix(texture(tex('soil_c'), uv()).rgb.mul(vec3(.42, .33, .24)), texture(tex('litter_c'), uv().mul(1.2)).rgb.mul(vec3(1, .85, .45)), texture(tex('litter_a'), uv().mul(1.2)).r.mul(.8));
  const pits = instanced(pg, pm, pit.length), M = new THREE.Matrix4(); pit.forEach(([x, y], i) => { const [a, b] = F.dirAt(x, y); pits.setMatrixAt(i, M.makeRotationY(Math.atan2(b, a)).setPosition(x, ground(x, y) + .145, -y)); }); pits.receiveShadow = true; pits.computeBoundingSphere(); scene.add(pits);
  const fg = new THREE.PlaneGeometry(.11, .13).rotateX(-Math.PI / 2), fm = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .8 }), N = 15000, fall = instanced(fg, fm, N), r = rng('laub'), E = new THREE.Euler(), Q = new THREE.Quaternion(), one = V(1, 1, 1), cc = new THREE.Color(); fm.opacityNode = null;
  let shape = new THREE.Shape(); shape.moveTo(0, -.065); shape.quadraticCurveTo(.075, -.02, 0, .075); shape.quadraticCurveTo(-.075, -.02, 0, -.065); fall.geometry = new THREE.ShapeGeometry(shape, 3).rotateX(-Math.PI / 2);
  let n = 0; const st = world.trees.filter(t => Math.abs(F.roadAt(...t.p)) < 9); for (let g = 0; n < N && g < N * 4; g++) { const t = st[r() * st.length | 0], a = r() * 6.28, d = Math.sqrt(r()) * 7.5; let x = t.p[0] + Math.cos(a) * d, y = t.p[1] + Math.sin(a) * d; const e = F.roadAt(x, y); if (e < -4 && r() < .7) continue; const s = .7 + r() * .8; E.set((r() - .5) * .7, r() * 6.28, (r() - .5) * .7); fall.setMatrixAt(n, M.compose(V(x, ground(x, y) + (e > 0 ? .15 : .025), -y), Q.setFromEuler(E), one.setScalar(s))); fall.setColorAt(n++, cc.set(['#d9a11c', '#c9871d', '#b5651d', '#e0b93a', '#8d6a2a'][r() * 5 | 0]).multiplyScalar(.6 + r() * .5)); }
  fall.count = n; fall.receiveShadow = true; fall.computeBoundingSphere(); scene.add(fall);
  return { lod, count: world.trees.length, solid: world.trees.map(t => [...t.p, Math.max(.16, Math.min(.5, (t.u || 70) / 628))]) };
}
