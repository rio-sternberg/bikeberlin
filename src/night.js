import * as THREE from 'three/webgpu';
import { isStill, scatter } from './kit.js';
import { cameraPosition, mat3, roughness, Fn, If, Loop, float, floor, ivec2, max, mix, mx_noise_float, normalWorld, positionWorld, renderGroup, smoothstep, texture, textureLoad, uniform, uniformArray, vec2, vec3, positionLocal, fract, sin, step } from 'three/tsl';

// One number for the whole town: 0 = afternoon, 1 = night. Windows, signs, lamps and cars all listen to it.
export const night = uniform(0).setGroup(renderGroup);
export const sunWay = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup); // towards the sun
export const LAMP = new THREE.Color(1, .66, .34);

// Hundreds of street lamps and shop windows in one light. Each spot on the map knows its four nearest lamps;
// light from the shops is a soft picture laid over the pavement; headlights come in a short list.
const BEAMS = 10, beamPos = Array.from({ length: BEAMS }, () => new THREE.Vector4()), beamDir = Array.from({ length: BEAMS }, () => new THREE.Vector4());
class TownLight extends THREE.Light { constructor(maps) { super(0xffffff, 1); this.isTownLight = true; Object.assign(this, maps); } }
class TownLightNode extends THREE.AnalyticLightNode {
  static get type() { return 'TownLightNode'; }
  setup(builder) {
    const { near, spill, S, C } = this.light, bp = uniformArray(beamPos).setGroup(renderGroup), bd = uniformArray(beamDir).setGroup(renderGroup);
    const both = Fn(() => {
      const sum = vec3(0).toVar(), shine = vec3(0).toVar(), eye = positionWorld.sub(cameraPosition).normalize(), mirror = eye.sub(normalWorld.mul(eye.dot(normalWorld).mul(2))), tight = mix(float(420), float(5), roughness.sqrt());
      If(night.greaterThan(.01), () => {
        const p = positionWorld, n = normalWorld, g = vec2(p.x, p.z).add(S / 2), c = ivec2(floor(g.div(C)).clamp(0, near.image.width - 1));
        for (let k = 0; k < 4; k++) { const q = textureLoad(near, c.add(ivec2(0, k * near.image.width))), v = q.xyz.sub(p), d2 = v.dot(v), d = d2.sqrt(), cut = smoothstep(26, 9, d), warm = vec3(LAMP.r, LAMP.g, LAMP.b).mul(cut).mul(q.w).mul(smoothstep(-.9, .7, v.y).mul(.9).add(.1)).div(d2.add(2)).toVar(); sum.addAssign(warm.mul(max(n.dot(v).div(d).mul(.88).add(.12), 0)).mul(210)); shine.addAssign(warm.mul(mirror.dot(v.div(d)).max(0).pow(tight)).mul(tight.add(2)).mul(5)); }
        const s = texture(spill, g.div(S)).level(0), h = p.y.sub(s.w); sum.addAssign(s.xyz.mul(smoothstep(4.2, .4, h)).mul(n.y.max(0).mul(.55).add(.45)));
        Loop(BEAMS, ({ i }) => { const a = bp.element(i), e = bd.element(i), v = a.xyz.sub(p), d = v.length().max(.3), away = v.div(d).negate(), aim = away.dot(e.xyz); sum.addAssign(vec3(1, .93, .82).mul(smoothstep(.9, .985, aim)).mul(max(n.dot(away).negate().mul(.9).add(.1), 0)).mul(a.w).mul(smoothstep(e.w, 2, d)).div(d.mul(d).mul(.05).add(1))); });
      });
      return mat3(sum.mul(night), shine.mul(night), vec3(0));
    })().toVar();
    builder.context.irradiance.addAssign(both.element(0)); builder.context.radiance.addAssign(both.element(1));
  }
}
TownLight.registerNode(TownLightNode);

export function buildTownLight({ scene, ground, F, lamps, glow, under = [] }) { // lamps: [x, height, z, angle], glow: [x, y, nx, ny, width, r, g, b]
  const { S } = F, C = 2, N = S / C, heads = lamps.map(([x, h, z, a]) => [x + Math.sin(a) * .87, h + 4.7, z + Math.cos(a) * .87]).concat(under.map(p => [p.x, p.y, p.z])), near = new Float32Array(N * N * 16);
  const grid = new Map(), key = (i, j) => i * 1000 + j; for (const l of heads) { const i = Math.floor((l[0] + S / 2) / 26), j = Math.floor((l[2] + S / 2) / 26); (grid.get(key(i, j)) ?? grid.set(key(i, j), []).get(key(i, j))).push(l); }
  const clear = (x, z, l) => { for (let k = .15; k < .8; k += .13) if (F.wallAt(x + (l[0] - x) * k, -(z + (l[2] - z) * k)) < -1.2) return false; return true; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * C - S / 2, z = (j + .5) * C - S / 2, gi = Math.floor((x + S / 2) / 26), gj = Math.floor((z + S / 2) / 26), l = [];
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of grid.get(key(gi + a, gj + b)) ?? []) { const d = Math.hypot(q[0] - x, q[2] - z); if (d < 27) l.push([d, q]); }
    l.sort((a, b) => a[0] - b[0]); let k = 0; for (const [, q] of l) { if (k > 3) break; if (!clear(x, z, q)) continue; near.set([...q, 1], (k++ * N * N + j * N + i) * 4); } }
  const nearT = new THREE.DataTexture(near, N, N * 4, THREE.RGBAFormat, THREE.FloatType); nearT.needsUpdate = true;
  const M = S, sp = new Float32Array(M * M * 4); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) sp[(j * M + i) * 4 + 3] = ground(i + .5 - S / 2, -(j + .5 - S / 2));
  for (const [x, y, nx, ny, w, r, g, b] of glow) for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const cx = Math.floor(x + S / 2) + i, cz = Math.floor(-y + S / 2) + j; if (cx < 0 || cz < 0 || cx >= M || cz >= M) continue; const dx = cx + .5 - S / 2 - x, dy = -(cz + .5 - S / 2) - y, u = dx * nx + dy * ny, v = Math.max(0, Math.abs(dx * ny - dy * nx) - w * .4), d2 = u * u + v * v; if (u < -1 || d2 > 81) continue; const e = w * 3.4 * Math.max(.25, u) / (Math.sqrt(d2) + .4) / (d2 * .55 + 2.2) * Math.max(0, 1 - d2 / 81), q = (cz * M + cx) * 4; sp[q] += r * e; sp[q + 1] += g * e; sp[q + 2] += b * e; }
  const half = new Uint16Array(sp.length); sp.forEach((v, i) => { half[i] = THREE.DataUtils.toHalfFloat(v); }); const spill = new THREE.DataTexture(half, M, M, THREE.RGBAFormat, THREE.HalfFloatType); spill.magFilter = spill.minFilter = THREE.LinearFilter; spill.needsUpdate = true;
  scene.add(new TownLight({ near: nearT, spill, S, C }));
  { const tube = new THREE.MeshBasicNodeMaterial(); tube.colorNode = vec3(1, .84, .6).mul(night.mul(6).add(.5)); scatter(scene, new THREE.BoxGeometry(.16, .1, 1.1), isStill(tube), under.map(p => [p.x, p.y + .12, p.z, 0]), 320); }
  const far = [], beams = (rider, fleet) => { // the rider's lamp and the closest cars, trams and bikes
    if (!night.value) return; const h = (x, y) => ground(x, y); let k = 0; const put = (o, front, up, power, reach) => { const c = Math.cos(o.a), s = Math.sin(o.a), x = o.x + c * front, y = o.y + s * front; beamPos[k].set(x, h(x, y) + up, -y, power); beamDir[k].set(c, -.09, -s, reach).normalize(); beamDir[k].w = reach; const l = Math.hypot(c, .09, s); beamDir[k].set(c / l, -.09 / l, -s / l, reach); k++; };
    if (rider) put(rider, .75, .95, 14, 26); far.length = 0; const e = rider ?? { x: 0, y: 0 }; for (const o of fleet) if (!o.hide) { const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < 110) far.push([d, o]); } far.sort((a, b) => a[0] - b[0]);
    for (const [, o] of far) { if (k >= BEAMS) break; put(o, o.hl ?? .8, .7, o.kind === 'bike' ? 6 : 26, o.kind === 'bike' ? 16 : 34); } for (; k < BEAMS; k++) beamPos[k].w = 0;
  };
  return { beams, heads };
}

// The night above a big city: never black, warm low down, a few stars.
export function nightDome() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }), d = positionLocal.normalize(), up = d.y.max(0), cloud = mx_noise_float(vec3(d.x, d.z, 0).div(up.add(.18)).mul(1.6)).mul(.5).add(mx_noise_float(vec3(d.x, d.z, 4).div(up.add(.18)).mul(4)).mul(.25)).add(.5).clamp(0, 1).mul(smoothstep(.03, .2, up)), cell = floor(d.mul(190)), pick = fract(sin(cell.dot(vec3(12.98, 78.23, 37.7))).mul(43758.5));
  m.colorNode = mix(vec3(.105, .078, .06), vec3(.012, .017, .034), smoothstep(-.02, .5, up)).add(vec3(.035, .028, .026).mul(smoothstep(.45, .85, cloud)).mul(smoothstep(.9, .1, up))).add(step(.9985, pick).mul(smoothstep(.15, .5, up)).mul(smoothstep(.6, .4, cloud)).mul(.35));
  const o = new THREE.Mesh(new THREE.SphereGeometry(2900, 32, 20), m); o.frustumCulled = false; o.visible = false; return o;
}
