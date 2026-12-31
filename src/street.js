import * as THREE from 'three/webgpu';
import { Discard, Fn, abs, attribute, float, floor, fract, max, min, mix, mx_noise_float, normalMap, positionWorld, sin, smoothstep, step, texture, cameraPosition, uv, vec2, vec3, vec4 } from 'three/tsl';
import { tex } from './tex.js';
import { LEAF_TILE, WEAR_TILE, ironSheet, leafSheets, wearSheets } from './wear.js';
import { rng } from './random.js';

export const KERB = .13;
const S = 700, CELL = .5, N = S / CELL;
const CARS = ['primary', 'secondary', 'tertiary', 'residential'];
export const roadWidth = t => {
  const lanes = +t.lanes || (t.oneway === 'yes' ? 1 : 2), w = +t.width || 0;
  if (t.highway === 'residential') return Math.max(w, 9.5);
  return Math.max(w, lanes * 3.2 + (t.oneway === 'yes' ? 2.6 : lanes > 3 ? 1 : 4.4));
};

export function makeField(world) {
  const road = new Float32Array(N * N).fill(30), tram = new Float32Array(N * N).fill(30), wall = new Float32Array(N * N).fill(30), bike = new Float32Array(N * N).fill(30);
  const dirD = new Float32Array(N * N).fill(1e9), dir = new Float32Array(N * N * 4);
  const seg = (arr, a, b, half, reach, hook) => {
    const x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach + S / 2) / CELL)), x1 = Math.min(N - 1, Math.ceil((Math.max(a[0], b[0]) + reach + S / 2) / CELL));
    const y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach + S / 2) / CELL)), y1 = Math.min(N - 1, Math.ceil((Math.max(a[1], b[1]) + reach + S / 2) / CELL));
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-9;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const x = (i + .5) * CELL - S / 2 - a[0], y = (j + .5) * CELL - S / 2 - a[1], k = Math.max(0, Math.min(1, (x * dx + y * dy) / L));
      const d = Math.hypot(x - k * dx, y - k * dy) - half, q = j * N + i; if (d < arr[q]) arr[q] = d; hook?.(q, d);
    }
  };
  for (const w of world.ways) {
    const car = CARS.includes(w.t.highway), rail = w.t.railway === 'tram';
    if (!car && !rail) continue;
    const half = car ? roadWidth(w.t) / 2 : 1.65, sett = w.t.surface === 'sett' ? 1 : 0;
    for (let i = 1; i < w.p.length; i++) {
      const a = w.p[i - 1], b = w.p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
      seg(road, a, b, half, half + 14, car ? (q, d) => { if (d < dirD[q]) { dirD[q] = d; dir[q * 4] = ux; dir[q * 4 + 1] = uy; dir[q * 4 + 2] = sett; } } : undefined);
      if (rail) seg(tram, a, b, 0, 6);
    }
  }
  for (const b of world.bikes) if (/Radweg/i.test(b.t)) for (let i = 1; i < b.p.length; i++) seg(bike, b.p[i - 1], b.p[i], 0, 4);
  for (const b of world.buildings) for (const [r] of b.walls) {
    const lo = [...r].sort((p, q) => p[2] - q[2]); for (let i = 1; i < 3 && i < lo.length; i++) if (Math.hypot(lo[0][0] - lo[i][0], lo[0][1] - lo[i][1]) > .1) { seg(wall, lo[0], lo[i], 0, 6); break; }
  }
  const at = (arr, x, y) => { const u = Math.max(0, Math.min(N - 1.001, (x + S / 2) / CELL - .5)), v = Math.max(0, Math.min(N - 1.001, (y + S / 2) / CELL - .5)), i = u | 0, j = v | 0, f = u - i, g = v - j; return (arr[j * N + i] * (1 - f) + arr[j * N + i + 1] * f) * (1 - g) + (arr[(j + 1) * N + i] * (1 - f) + arr[(j + 1) * N + i + 1] * f) * g; };
  return { road, tram, wall, bike, dir, N, S, CELL, roadAt: (x, y) => at(road, x, y), tramAt: (x, y) => at(tram, x, y), wallAt: (x, y) => at(wall, x, y), dirAt: (x, y) => { const q = Math.max(0, Math.min(N - 1, (y + S / 2) / CELL | 0)) * N + Math.max(0, Math.min(N - 1, (x + S / 2) / CELL | 0)); return [dir[q * 4], dir[q * 4 + 1], dir[q * 4 + 2]]; } };
}

// Kerb line: the zero contour of the road field, chained into smooth paths.
function contour(F) {
  const { road, N, CELL, S } = F, next = new Map(), pt = new Map(), key = (i, j, e) => (j * N + i) * 2 + e;
  const P = (i, j) => [(i + .5) * CELL - S / 2, (j + .5) * CELL - S / 2];
  const edge = (i, j, e) => { const k = key(i, j, e); if (!pt.has(k)) { const a = road[j * N + i], b = e ? road[(j + 1) * N + i] : road[j * N + i + 1], t = a / (a - b), p = P(i, j); p[e] += t * CELL; pt.set(k, p); } return k; };
  const T = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 2], [1, 0]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 3], [2, 1]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const q = j * N + i, c = (road[q] < 0) | (road[q + 1] < 0) << 1 | (road[q + N + 1] < 0) << 2 | (road[q + N] < 0) << 3;
    for (const [a, b] of T[c] ?? []) { const E = s => s === 0 ? edge(i, j, 0) : s === 1 ? edge(i + 1, j, 1) : s === 2 ? edge(i, j + 1, 0) : edge(i, j, 1); next.set(E(a), E(b)); }
  }
  const heads = new Set(next.keys()); for (const v of next.values()) heads.delete(v);
  const seen = new Set(), out = [];
  for (const s of [...heads, ...next.keys()]) { if (seen.has(s)) continue; const l = []; let k = s; while (k !== undefined && !seen.has(k)) { seen.add(k); l.push(pt.get(k)); k = next.get(k); } if (k === s) l.push(pt.get(s)); if (l.length > 6) out.push(l); }
  return out.map(l => { l.reverse(); /* road on the left */ for (let n = 0; n < 4; n++) l = l.map((p, i) => i && i < l.length - 1 ? [(l[i - 1][0] + 2 * p[0] + l[i + 1][0]) / 4, (l[i - 1][1] + 2 * p[1] + l[i + 1][1]) / 4] : p); return l; });
}

export class Ribbon {
  p = []; u = []; i = []; c = [];
  strip(line, o0, o1, y, col = [1, 1, 1], closed = false, y1 = y) { // offsets to the left of travel, y(x, y) gives height
    let s = 0; const base = this.p.length / 3;
    line.forEach((q, k) => {
      const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      if (k) s += Math.hypot(q[0] - line[k - 1][0], q[1] - line[k - 1][1]);
      for (const [o, h] of [[o0, y], [o1, y1]]) { const X = q[0] + nx * o, Y = q[1] + ny * o; this.p.push(X, h(q[0], q[1]), -Y); this.u.push(s, o); this.c.push(...col); }
      if (k) { const v = base + k * 2; this.i.push(v - 2, v, v - 1, v - 1, v, v + 1); }
    });
  }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
}
export const resample = (line, step) => { const out = [line[0]]; let r = step; for (let i = 1; i < line.length; i++) { let a = line[i - 1]; const b = line[i]; let l = Math.hypot(b[0] - a[0], b[1] - a[1]); while (l >= r) { const t = r / l; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); l -= r; r = step; } r -= l; } out.push(line.at(-1)); return out; };

export function buildStreets(world, ground, scene, F) {
  const f16 = a => { const o = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = THREE.DataUtils.toHalfFloat(a[i]); return o; };
  const pack = new Float32Array(N * N * 4); for (let q = 0; q < N * N; q++) { pack[q * 4] = F.road[q]; pack[q * 4 + 1] = F.tram[q]; pack[q * 4 + 2] = F.wall[q]; pack[q * 4 + 3] = F.bike[q]; }
  const field = new THREE.DataTexture(f16(pack), N, N, THREE.RGBAFormat, THREE.HalfFloatType); field.minFilter = field.magFilter = THREE.LinearFilter; field.needsUpdate = true;
  const dirs = new THREE.DataTexture(f16(F.dir), N, N, THREE.RGBAFormat, THREE.HalfFloatType); dirs.minFilter = dirs.magFilter = THREE.NearestFilter; dirs.needsUpdate = true;

  const xy = vec2(positionWorld.x, positionWorld.z.negate()), fuv = xy.div(S).add(.5), f = texture(field, fuv), d = texture(dirs, fuv);
  const along = xy.dot(d.xy), across = xy.dot(vec2(d.y.negate(), d.x)), st = vec2(along, across);
  const n1 = mx_noise_float(xy.mul(.23)), n2 = mx_noise_float(xy.mul(.9).add(31)), n3 = mx_noise_float(xy.mul(.07).add(9));
  const T = (n, p) => texture(tex(n), p), hash2 = p => fract(sin(p.x.mul(127.1).add(p.y.mul(311.7))).mul(43758.5453));

  const grid = (lift) => { const g = new THREE.PlaneGeometry(S - 2, S - 2, 232, 232).rotateX(-Math.PI / 2), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = -p.getZ(i); p.setY(i, ground(x, y) + lift); u.setXY(i, x, y); } g.computeVertexNormals(); return g; };
  // keep only the squares a surface can show in, so the card never shades road under pavement
  const only = (g, want) => { const u = g.attributes.uv, ix = g.index.array, keep = [], near = new Float32Array(u.count); for (let i = 0; i < u.count; i++) near[i] = F.roadAt(u.getX(i), u.getY(i)); for (let i = 0; i < ix.length; i += 6) { const q = [0, 1, 2, 3, 4, 5].map(k => near[ix[i + k]]); if (want(Math.min(...q), Math.max(...q))) keep.push(...ix.slice(i, i + 6)); } g.setIndex(keep); return g; };

  // carriageway: worn asphalt with cracks, patches, oil and leaves; sett where the map says so
  const road = new THREE.MeshStandardNodeMaterial();
  const patchCell = floor(st.div(vec2(7.5, 3.1))), patchIn = fract(st.div(vec2(7.5, 3.1))), ph = hash2(patchCell);
  const patch = step(.86, ph).mul(step(.1, patchIn.x)).mul(step(patchIn.x, ph.mul(.9))).mul(step(.18, patchIn.y)).mul(step(patchIn.y, .82));
  // two layers of the same sheet, one turned, so the repeat never shows; how worn a stretch is changes slowly along the street
  const wear = wearSheets(), leaves = leafSheets(), turned = vec2(xy.x.mul(.79).sub(xy.y.mul(.61)), xy.x.mul(.61).add(xy.y.mul(.79))), uA = xy.div(WEAR_TILE), uB = turned.div(WEAR_TILE * 1.31).add(.37);
  const old = smoothstep(-.35, .3, n3.add(n1.mul(.4))), wA = texture(wear.mask, uA), wB = texture(wear.mask, uB), asphalt = d.z.mul(step(1.3, f.y)).oneMinus(), fresh = patch.oneMinus();
  const crack = max(wA.r, wB.r.mul(old)).mul(asphalt).mul(fresh), craze = max(wA.g.mul(old), wB.g.mul(smoothstep(.1, .5, n1))).mul(asphalt).mul(fresh), tar = max(wA.b.mul(smoothstep(-.2, .1, n1)), wB.b.mul(old)).mul(asphalt);
  // saw-cut seam around every mended patch and a split along the outer rail
  const pe = min(min(patchIn.x.sub(.1), ph.mul(.9).sub(patchIn.x)).mul(7.5), min(patchIn.y.sub(.18), float(.82).sub(patchIn.y)).mul(3.1)).abs(), seam = smoothstep(.034, .014, pe.add(n2.mul(.01))).mul(step(.86, ph)).mul(step(.06, patchIn.x)).mul(step(patchIn.x, ph.mul(.9).add(.04))).mul(step(.12, patchIn.y)).mul(step(patchIn.y, .88)).mul(asphalt);
  const railGap = smoothstep(.035, .012, f.y.sub(1.36).add(n2.mul(.05)).abs()).mul(smoothstep(-.1, .25, n2.add(n1))).mul(asphalt);
  const aC = mix(T('asphalt_c', xy.div(2.6)), T('asphalt_c', xy.div(7.3).add(.37)), .4).rgb;
  const tone = aC.dot(vec3(.33)), grey = mix(vec3(tone), aC, .15).mul(vec3(.44, .465, .505));
  let rc = grey.mul(float(1).add(craze.mul(-.3)).add(smoothstep(.2, .6, n1).mul(old).mul(.1)));
  rc = rc.mul(mix(float(1), mix(float(.5), float(1.3), step(.945, ph)), patch)).mul(float(1).add(n3.mul(.22)).add(n1.mul(.1)));
  rc = rc.mul(float(1).sub(smoothstep(.35, .62, n2.add(n1.mul(.5))).mul(.32)).sub(smoothstep(-2.6, -.6, f.x).mul(.12)));
  const inTrack = smoothstep(1.32, 1.24, f.y); rc = mix(rc, rc.mul(.9).add(.012), inTrack);
  const settC = T('sett_c', st.div(2.3)).rgb.mul(.62).mul(float(1).add(n3.mul(.2)));
  rc = mix(rc, vec3(.012, .012, .013), max(max(crack, craze.mul(.85)), railGap).clamp(0, 1).mul(.9)); rc = mix(rc, vec3(.021, .021, .023), max(tar, seam).mul(.88));
  const isSett = d.z.mul(step(1.3, f.y));
  rc = mix(rc, settC, isSett);
  const away = smoothstep(9, 32, cameraPosition.sub(positionWorld).length()), lie = (amt, off) => { const k = texture(leaves.rank, xy.div(LEAF_TILE).add(off)).r, th = amt.oneMinus(); return mix(smoothstep(th, th.add(.06), k), amt.mul(amt).mul(.75), away).mul(step(.02, amt)); };
  const drift = n2.mul(.5).add(n1.mul(.45)), gut = lie(smoothstep(-1.5, -.02, f.x).pow(2.2).mul(drift.add(.72)).mul(.85).add(drift.mul(.06).add(.045)).clamp(0, .9), 0), leafC = texture(leaves.color, xy.div(LEAF_TILE)).rgb.mul(.72);
  road.colorNode = mix(rc, leafC, gut);
  road.roughnessNode = mix(float(.88), float(.42), max(tar, seam)).sub(smoothstep(.4, .7, n2.add(n1.mul(.5))).mul(.22));
  road.normalNode = normalMap(mix(mix(T('asphalt_n', xy.div(2.6)), texture(wear.normal, uA), max(max(wA.r, wA.g.mul(old)), wA.b.mul(.6)).mul(fresh)), T('sett_n', st.div(2.3)), isSett), vec2(1.1));
  const rm = new THREE.Mesh(only(grid(0), lo => lo < 2.2), road); rm.receiveShadow = true; scene.add(rm);

  // Berlin pavement: granite slabs in the middle, small mosaic either side, red strip for the bike path
  const pave = new THREE.MeshStandardNodeMaterial();
  const slabS = vec2(along.div(1.05).add(floor(f.x.div(.95)).mul(.37)), f.x.div(.95)), sc = floor(slabS), sf = fract(slabS), sh = hash2(sc);
  const joint = max(smoothstep(.965, .99, sf.x), smoothstep(.96, .985, sf.y)).add(max(smoothstep(.035, .01, sf.x), smoothstep(.04, .015, sf.y))).clamp(0, 1);
  const slab = T('granite_c', xy.div(1.4).add(sh.mul(7))).rgb.mul(.52).mul(mix(float(.72), float(1.08), sh)).mul(vec3(1, .985, .95)).mul(joint.mul(.72).oneMinus());
  const mos = mix(vec3(T('mosaic_c', xy.div(1.5)).rgb.dot(vec3(.33))), T('mosaic_c', xy.div(1.5)).rgb, .35).mul(.6);
  const midBand = smoothstep(1.28, 1.32, f.x).mul(smoothstep(1.02, 1.06, f.z)).mul(smoothstep(4.95, 4.9, f.x));
  const bs = st.div(vec2(.4, .2)), bk = step(f.w, .85).mul(step(.6, f.x)), bikeC = vec3(.32, .13, .1).mul(mix(float(.8), float(1.15), hash2(floor(vec2(bs.x.add(floor(bs.y).mul(.5)), bs.y))))).mul(T('concrete_c', xy.div(1.2)).r.add(.25));
  let pc = mix(mos, slab, midBand); pc = mix(pc, bikeC, bk);
  pc = pc.mul(float(1).add(n3.mul(.18)).add(n1.mul(.12))).mul(float(1).sub(smoothstep(.45, .7, n2).mul(.28))).mul(smoothstep(-.1, .5, f.z).mul(.4).add(.6));
  const yard = smoothstep(16, 18, f.x); pc = mix(pc, T('soil_c', xy.div(2)).rgb.mul(.6), yard.mul(.6));
  const pl = lie(smoothstep(1.2, .1, f.x).mul(.3).add(smoothstep(.9, .1, f.z).mul(.32)).mul(drift.add(.8)).add(drift.mul(.16).add(.03)).clamp(0, .85), .4);
  const gum = smoothstep(.5, .35, fract(xy.mul(1.7).add(n2)).sub(.5).length().mul(34)).mul(step(.72, hash2(floor(xy.mul(1.7).add(n2)))));
  const paved = mix(pc.mul(gum.mul(.45).oneMinus()), texture(leaves.color, xy.div(LEAF_TILE).add(.4)).rgb.mul(.72), pl); pave.colorNode = Fn(() => { Discard(f.x.lessThan(.02)); return paved; })();
  pave.roughnessNode = float(.84);
  pave.normalNode = normalMap(mix(T('mosaic_n', xy.div(1.5)), T('granite_n', xy.div(1.4)), max(midBand, bk)), vec2(1));
  const pm = new THREE.Mesh(only(grid(KERB), (lo, hi) => lo <= 2.2 && hi > -2.2), pave), inner = pave.clone(); inner.colorNode = paved; inner.roughnessNode = pave.roughnessNode; inner.normalNode = pave.normalNode; const im = new THREE.Mesh(only(grid(KERB), lo => lo > 2.2), inner); for (const o of [pm, im]) { o.receiveShadow = true; scene.add(o); }

  // kerb stones
  const kerb = new Ribbon(), top = (x, y) => ground(x, y) + KERB + .012, low = (x, y) => ground(x, y) - .05, lines = contour(F).map(l => resample(l, .5));
  for (const l of lines) { kerb.strip(l, .02, -.02, low, [1, 1, 1], false, (x, y) => top(x, y) - .015); kerb.strip(l, -.02, -.05, (x, y) => top(x, y) - .015, [1, 1, 1], false, top); kerb.strip(l, -.05, -.3, top); }
  const km = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .8 }), ku = attribute('uv', 'vec2'), ks = fract(ku.x.div(1.1)), kh = fract(sin(floor(ku.x.div(1.1)).mul(91.7)).mul(4375.5));
  km.colorNode = T('granite_c', xy.div(.9).add(kh.mul(5))).rgb.mul(.56).mul(mix(float(.78), float(1.1), kh)).mul(smoothstep(.0, .014, ks).mul(smoothstep(1, .986, ks)).mul(.7).add(.3)).mul(float(1).add(n1.mul(.15)));
  scene.add(kerb.mesh(km));

  // rails, set flush into the road
  const steel = new Ribbon(), groove = new Ribbon(), lift = h => (x, y) => ground(x, y) + h;
  for (const w of world.ways) if (w.t.railway === 'tram') { const l = resample(w.p, 1.5); for (const s of [-1, 1]) { const c = s * .7175; steel.strip(l, c + .034, c - .034, lift(.016)); groove.strip(l, c - s * .034 + .024, c - s * .034 - .024, lift(.013)); groove.strip(l, c + .062, c - .062, lift(.009), [.6, .6, .62]); } }
  const off = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide };
  scene.add(groove.mesh(Object.assign(new THREE.MeshStandardNodeMaterial({ ...off, roughness: .9 }), { colorNode: attribute('color', 'vec3').mul(.045) })), steel.mesh(new THREE.MeshStandardNodeMaterial({ ...off, polygonOffsetFactor: -4, color: '#8d8f92', metalness: .85, roughness: .32 })));

  // iron covers, grates and caps, each in its collar of tar
  const iron = ironSheet(), lid = { p: [], n: [], u: [], i: [] }, rr = rng('deckel');
  const put = (x, y, a, w, h, k) => { const o = lid.p.length / 3, c = Math.cos(a), s = Math.sin(a), up = F.roadAt(x, y) > 0 ? KERB + .006 : .009; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = x + (u * w * c - v * h * s) / 2, Y = y + (u * w * s + v * h * c) / 2; lid.p.push(X, ground(X, Y) + up, -Y); lid.n.push(0, 1, 0); lid.u.push((k + (u + 1) / 2 * .98 + .01) / 4, (v + 1) / 2 * .98 + .01); } lid.i.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const l of lines) for (let i = 12 + (rr() * 30 | 0); i < l.length - 2; i += 46 + (rr() * 26 | 0)) { const dx = l[i + 1][0] - l[i - 1][0], dy = l[i + 1][1] - l[i - 1][1], q = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), at = o => [l[i][0] - dy / q * o, l[i][1] + dx / q * o]; put(...at(.27), a, .5, .5, 1); const m = rr(); if (m < .5) put(...at(1.2 + rr()), a + rr(), .34, .34, 2); if (m > .3) put(...at(-1.6 - rr() * 2), a, .52, .52, 3); if (m > .8) put(...at(-2.6), a, .74, .74, 0); }
  for (const w of world.ways) if (CARS.includes(w.t.highway)) { const l = resample(w.p, 1); for (let i = 9 + (rr() * 12 | 0); i < l.length - 1; i += 24 + (rr() * 22 | 0)) { const dx = l[i + 1][0] - l[i][0], dy = l[i + 1][1] - l[i][1], o = (rr() - .5) * 4, x = l[i][0] - dy * o, y = l[i][1] + dx * o; if (F.tramAt(x, y) > 2 && F.roadAt(x, y) < -1) put(x, y, rr() * 6, .78, .78, 0); } }
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lid.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(lid.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(lid.u, 2)); g.setIndex(lid.i); const m = new THREE.MeshStandardNodeMaterial({ ...off, polygonOffsetFactor: -3, map: iron.color, alphaTest: .5, roughness: .5, metalness: .45 }); m.normalNode = normalMap(texture(iron.normal, uv()), vec2(1)); const o = new THREE.Mesh(g, m); o.receiveShadow = true; scene.add(o); }

  // markings
  const paint = new Ribbon(), white = [1, 1, 1], h = lift(.012);
  const dash = (l, on, gap, w, o = 0) => { const r = resample(l, .5), k = Math.round((on + gap) / .5), m = Math.round(on / .5); for (let i = 0; i + m < r.length; i += k) { const s = r.slice(i, i + m + 1); if (s.every(p => F.roadAt(...p) < -.6)) paint.strip(s, o + w / 2, o - w / 2, h, white); } };
  for (const w of world.ways) {
    if (!['primary', 'secondary', 'tertiary'].includes(w.t.highway)) continue;
    const lanes = +w.t.lanes || 2, len = w.p.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - w.p[i][0], p[1] - w.p[i][1]), 0); if (len < 14) continue;
    if (w.t.oneway === 'yes') for (let i = 1; i < lanes; i++) dash(w.p, 3, 6, .12, (i - lanes / 2) * 3.2); else if (F.tramAt(...w.p[w.p.length >> 1]) > 2.5) dash(w.p, 3, 6, .12);
  }
  for (const w of world.ways) if (w.t.footway === 'crossing' || (w.t.highway === 'cycleway' && w.t.crossing)) for (const o of [-1.6, 1.6]) dash(w.p, .5, .5, .12, o);
  const pmat = new THREE.MeshStandardNodeMaterial({ ...off, roughness: .7, transparent: true }); pmat.colorNode = vec4(vec3(.62), smoothstep(-.42, -.05, n2.add(T('asphalt_c', xy.div(1.7)).r.sub(.45))).mul(.9));
  scene.add(paint.mesh(pmat));
  return { lines };
}
