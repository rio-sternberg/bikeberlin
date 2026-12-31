import * as THREE from 'three/webgpu';
import { attribute, mrt, positionWorld, smoothstep, uniform, varying, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// Motion vectors for things that never move: camera motion only. Pools reshuffle their instances, which would confuse the default.
const nowVP = uniform(new THREE.Matrix4()), lastVP = uniform(new THREE.Matrix4());
const ndc = m => { const p = m.mul(vec4(positionWorld, 1)); return p.xy.div(p.w); };
const still = mrt({ velocity: ndc(nowVP).sub(ndc(lastVP)) });
// Same for things that walk or drive on their own: step is how far they came since the last frame.
export function moving(m, by) { const now = nowVP.mul(vec4(positionWorld, 1)), was = lastVP.mul(vec4(positionWorld.sub(varying(by)), 1)); m.mrtNode = mrt({ velocity: now.xy.div(now.w).sub(was.xy.div(was.w)) }); return m; }
export const isStill = m => { m.mrtNode = still; return m; };
export function trackCamera(cam) { cam.updateMatrixWorld(); lastVP.value.copy(nowVP.value); nowVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); }

// Many copies of a few shapes, one draw call per shape, holding only what is near and in view.
const pools = [], look = new THREE.Vector3(); let last = null;
export function pool(scene, parts, items, far, keep = 28) { // parts: [[geometry, material, castShadow]], items: [{ m, c }]
  if (!items.length) return; const n = items.length, mesh = parts.map(([g, m, cast, dye = 'all']) => { const o = new THREE.InstancedMesh(g, m, n); if (items[0].c && dye !== 'none') { o.dye = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); if (dye === 'tint') g.setAttribute('tint', o.dye); else o.instanceColor = o.dye; } // tint: the material decides where the colour goes
  o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); return o; });
  pools.push({ mesh, items, far, keep });
}
export function updatePools(cam) {
  cam.getWorldDirection(look); const e = cam.position, l = Math.hypot(look.x, look.z) || 1, lx = look.x / l, lz = look.z / l, cone = Math.cos(Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + .35)), steep = Math.abs(look.y) > .6;
  if (last && last[0].distanceTo(e) < 4 && last[1].dot(look) > .985) return; last = [e.clone(), look.clone()];
  for (const { mesh, items, far, keep } of pools) { let n = 0; for (const { m, c } of items) { const t = m.elements, dx = t[12] - e.x, dz = t[14] - e.z, d = Math.hypot(dx, dz); if (d > far || (d > keep && !steep && dx * lx + dz * lz < d * cone)) continue; for (const o of mesh) { m.toArray(o.instanceMatrix.array, n * 16); if (o.dye) c.toArray(o.dye.array, n * 3); } n++; }
    for (const o of mesh) { o.count = n; o.visible = n > 0; for (const [b, k] of [[o.instanceMatrix, 16], [o.dye, 3]]) if (b) { b.clearUpdateRanges(); b.addUpdateRange(0, n * k); b.needsUpdate = true; } } }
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
