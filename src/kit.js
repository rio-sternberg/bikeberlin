import * as THREE from 'three/webgpu';
import { attribute, mrt, positionWorld, renderGroup, smoothstep, uniform, varying, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// Motion vectors for things that never move: camera motion only. Pools reshuffle their instances, which would confuse the default.
const nowVP = uniform(new THREE.Matrix4()).setGroup(renderGroup), lastVP = uniform(new THREE.Matrix4()).setGroup(renderGroup); // shared by everything, sent once
const ndc = m => { const p = m.mul(vec4(positionWorld, 1)); return p.xy.div(p.w); };
const still = mrt({ motion: ndc(nowVP).sub(ndc(lastVP)) });
// Same for things that walk or drive on their own: step is how far they came since the last frame.
export function moving(m, by) { const now = nowVP.mul(vec4(positionWorld, 1)), was = lastVP.mul(vec4(positionWorld.sub(varying(by)), 1)); m.mrtNode = mrt({ motion: now.xy.div(now.w).sub(was.xy.div(was.w)) }); return m; }
// Keeps the matrices in a storage buffer. Small ones would otherwise be sent to the graphics card again for every pass of every frame.
export function instanced(g, m, n) { if (!m.mrtNode) isStill(m); const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix = new THREE.StorageInstancedBufferAttribute(o.instanceMatrix.array, 16); return o; }
// three.js rebuilds a shader whenever a count crosses from one to several, so it never drops below two; the spare copies have no size.
export function setCount(o, n) { for (let i = n; i < 2; i++) o.instanceMatrix.array.fill(0, i * 16, i * 16 + 16); o.count = Math.max(2, n); o.visible = n > 0; }
export const isStill = m => { m.mrtNode = still; return m; };
export function trackCamera(cam) { cam.updateMatrixWorld(); lastVP.value.copy(nowVP.value); nowVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); }

// A packed list of copies on the graphics card. When the view changes, only slots whose content changed are sent again.
export class Slots {
  ids = []; constructor(meshes, buffers, size = 1) { this.meshes = meshes; this.buffers = buffers; this.size = size; } // buffers: [attribute, numbers per copy, everything there is]
  dirty = []; write(i, id) { for (const [t, k, all] of this.buffers) { const n = k * this.size; t.array.set(all.subarray(id * n, id * n + n), i * n); } this.dirty.push(i); }
  send() { // neighbouring slots travel together: thousands of tiny uploads would stall the picture
    const d = this.dirty; if (!d.length) return; d.sort((a, b) => a - b); const runs = []; let a = d[0], b = a; for (const i of d) { if (i > b + 24) { runs.push([a, b]); a = i; } b = i; } runs.push([a, b]); d.length = 0;
    for (const [t, k] of this.buffers) { const n = k * this.size; for (const [a, b] of runs) t.addUpdateRange(a * n, (b - a + 1) * n); t.needsUpdate = true; } }
  show(list) {
    const want = new Set(list), { ids } = this, holes = []; for (let i = ids.length - 1; i >= 0; i--) want.delete(ids[i]) || holes.push(i); // holes run from high to low
    for (const id of want) { const i = holes.length ? holes.pop() : ids.length; ids[i] = id; this.write(i, id); }
    for (const h of holes) { const last = ids.pop(); if (h < ids.length) { ids[h] = last; this.write(h, last); } }
    this.send(); const n = ids.length * this.size; for (const o of this.meshes) setCount(o, n); if (n < 2) { const [t, k] = this.buffers[0]; t.addUpdateRange(0, 2 * k); t.needsUpdate = true; }
  }
}
// Many copies of a few shapes, one draw call per shape, holding only what is near and in view.
const pools = [], look = new THREE.Vector3(); let last = null, turn = 0;
export function pool(scene, parts, items, far, keep = 28, from = 0) { // parts: [[geometry, material, castShadow, dye]], items: [{ m, c }]
  if (!items.length) return; const n = items.length, room = Math.max(2, n), mats = new Float32Array(room * 16), cols = new Float32Array(room * 3), M = new THREE.StorageInstancedBufferAttribute(new Float32Array(room * 16), 16), D = items[0].c && new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3); items.forEach(({ m, c }, i) => { m.toArray(mats, i * 16); c?.toArray(cols, i * 3); });
  const mesh = parts.map(([g, m, cast, dye = 'all']) => { const o = instanced(g, m, 2); o.instanceMatrix = M; if (D && dye === 'tint') g.setAttribute('tint', D); else if (D && dye !== 'none') o.instanceColor = D; // tint: the material decides where the colour goes
    o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; setCount(o, 0); scene.add(o); return o; });
  pools.push({ slots: new Slots(mesh, D ? [[M, 16, mats], [D, 3, cols]] : [[M, 16, mats]]), mats, n, far, keep, from, list: [] });
}
export function updatePools(cam) { // a third of the pools per frame
  cam.getWorldDirection(look); const e = cam.position, l = Math.hypot(look.x, look.z) || 1, lx = look.x / l, lz = look.z / l, cone = Math.cos(Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + .35)), steep = Math.abs(look.y) > .6;
  if (!last || last[0].distanceTo(e) > 4 || last[1].dot(look) < .985) { const far = !last || last[0].distanceTo(e) > 25 || last[1].dot(look) < .8; last = [e.clone(), look.clone()]; turn = 3; if (far) while (turn) fill(--turn); } if (turn) fill(--turn);
  function fill(k) { for (let i = k; i < pools.length; i += 3) { const { slots, mats, n, far, keep, from, list } = pools[i]; list.length = 0; for (let j = 0; j < n; j++) { const dx = mats[j * 16 + 12] - e.x, dz = mats[j * 16 + 14] - e.z, d = Math.hypot(dx, dz); if (d > far || d < from || (d > keep && !steep && dx * lx + dz * lz < d * cone)) continue; list.push(j); } slots.show(list); } }
}

// Collects simple solids with a colour each and melts them into one geometry, so one object is one draw call.
export class Kit {
  l = []; constructor(q = 1) { this.q = q; } // q below 1 makes everything coarser
  add(g, color) { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.l.push(g); return this; }
  box(w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c); }
  tube(a, b, r0, c, r1 = r0, n = 10) { n = Math.max(4, n * this.q | 0); const d = b.clone().sub(a), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()); return this.add(new THREE.CylinderGeometry(r1, r0, l, n).applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), c); }
  path(pts, r, c, n = 24, k = 8) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(4, n * this.q | 0), r, Math.max(4, k * this.q | 0)), c); }
  ball(x, y, z, r, c, sx = 1, sy = 1, sz = 1) { return this.add(new THREE.SphereGeometry(r, Math.max(6, 20 * this.q | 0), Math.max(5, 14 * this.q | 0)).scale(sx, sy, sz).translate(x, y, z), c); }
  lathe(pts, c, x = 0, y = 0, z = 0, n = 20) { return this.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n).translate(x, y, z), c); }
  ring(r, t, c, x, y, z, n = 40) { return this.add(new THREE.TorusGeometry(r, t, Math.max(4, 8 * this.q | 0), Math.max(18, n * this.q | 0)).rotateY(Math.PI / 2).translate(x, y, z), c); }
  done() { const g = mergeGeometries(this.l); g.computeBoundingSphere(); return g; }
}
// Dark parts are matt like rubber, light parts shine like painted metal.
export function kitMaterial(opt = {}) { const m = new THREE.MeshStandardNodeMaterial({ metalness: .25, side: THREE.DoubleSide, ...opt }), c = attribute('color', 'vec3'); m.colorNode = c; m.roughnessNode = smoothstep(.0, .25, c.y).mul(-.5).add(.88); return m; }

export function scatter(scene, geo, mat, list, far = 200) { // list: [x, y(height), z, angle, scale]
  const q = new THREE.Quaternion(); pool(scene, [[geo, mat, true]], list.map(([x, h, z, a = 0, s = 1]) => ({ m: new THREE.Matrix4().compose(V(x, h, z), q.setFromAxisAngle(UP, a), V(s, s, s)) })), far);
}
