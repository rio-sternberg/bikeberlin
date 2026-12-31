import * as THREE from 'three/webgpu';
import { Discard, Fn, attribute, float, floor, fract, max, min, mix, mx_noise_float, normalMap, normalize, positionWorld, sin, smoothstep, step, texture, time, transformNormalToView, cameraPosition, uv, vec2, vec3, vec4 } from 'three/tsl';
import { tex } from './tex.js';
import { LEAF_TILE, WEAR_TILE, ironSheet, leafSheets, wearSheets } from './wear.js';
import { rng } from './random.js';
import { isStill } from './kit.js';

export const KERB = .13;
const CELL = .5;
const CARS = ['primary', 'secondary', 'tertiary', 'residential'];
export const roadWidth = t => {
  const lanes = +t.lanes || (t.oneway === 'yes' ? 1 : 2), w = +t.width || 0;
  if (t.highway === 'residential') return Math.min(14, Math.max(w, t.oneway === 'yes' ? 7.6 : 9.5));
  return Math.max(w, lanes * 3.2 + (t.oneway === 'yes' ? 2.6 : lanes > 3 ? 1 : 4.4));
};

// How far every half metre of a square is from road, tracks, house walls and bike path, and what grows or flows there.
export function makeField(world, X0 = -350, Y0 = -350, S = 700) {
  const N = S / CELL, road = new Float32Array(N * N).fill(30), tram = new Float32Array(N * N).fill(30), wall = new Float32Array(N * N).fill(30), bike = new Float32Array(N * N).fill(30), land = new Uint8Array(N * N * 4);
  const dirD = new Float32Array(N * N).fill(1e9), dir = new Float32Array(N * N * 4);
  const seg = (arr, a, b, half, reach, hook) => {
    const x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - X0) / CELL)), x1 = Math.min(N - 1, Math.ceil((Math.max(a[0], b[0]) + reach - X0) / CELL));
    const y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - Y0) / CELL)), y1 = Math.min(N - 1, Math.ceil((Math.max(a[1], b[1]) + reach - Y0) / CELL));
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-9, reach2 = (half + reach) ** 2;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const x = (i + .5) * CELL + X0 - a[0], y = (j + .5) * CELL + Y0 - a[1], k = Math.max(0, Math.min(1, (x * dx + y * dy) / L)), ex = x - k * dx, ey = y - k * dy, d2 = ex * ex + ey * ey; if (d2 > reach2) continue;
      const d = Math.sqrt(d2) - half, q = j * N + i; if (d < arr[q]) arr[q] = d; hook?.(q, d);
    }
  };
  const fill = (rings, ch) => { let lo = 1e9, hi = -1e9; for (const [, y] of rings[0]) { lo = Math.min(lo, y); hi = Math.max(hi, y); } for (let j = Math.max(0, Math.floor((lo - Y0) / CELL)); j <= Math.min(N - 1, Math.ceil((hi - Y0) / CELL)); j++) { const y = (j + .5) * CELL + Y0, c = []; for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if ((a[1] > y) !== (b[1] > y)) c.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])); } c.sort((a, b) => a - b); for (let i = 0; i + 1 < c.length; i += 2) for (let x = Math.max(0, Math.round((c[i] - X0) / CELL)); x < Math.min(N, Math.round((c[i + 1] - X0) / CELL)); x++) { const q = (j * N + x) * 4; land[q] = land[q + 1] = land[q + 2] = 0; if (ch < 3) land[q + ch] = 255; } } };
  const LAND = { g: 0, s: 1, r: 1, p: 0, w: 2, f: 3 }; for (const k of ['g', 'r', 'p', 's', 'f', 'w']) for (const a of world.areas ?? []) if (a[0] === k) fill(a.slice(1), LAND[k]);
  { const PATH = { footway: 1.5, path: 1.2, cycleway: 1.4, pedestrian: 4, service: 2.3 }; for (const w of world.ways) { const h = PATH[w.t.highway]; if (!h || w.t.crossing || w.t.footway === 'sidewalk') continue; for (let i = 1; i < w.p.length; i++) { const a = w.p[i - 1], b = w.p[i], x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - h - X0) / CELL)), x1 = Math.min(N - 1, Math.ceil((Math.max(a[0], b[0]) + h - X0) / CELL)), y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - h - Y0) / CELL)), y1 = Math.min(N - 1, Math.ceil((Math.max(a[1], b[1]) + h - Y0) / CELL)), dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-9; for (let j = y0; j <= y1; j++) for (let n = x0; n <= x1; n++) { const x = (n + .5) * CELL + X0 - a[0], y = (j + .5) * CELL + Y0 - a[1], k = Math.max(0, Math.min(1, (x * dx + y * dy) / L)), d = Math.hypot(x - k * dx, y - k * dy); if (d < h + .3) { const q = (j * N + n) * 4 + 3; land[q] = Math.max(land[q], Math.min(255, (h + .3 - d) / .6 * 255)); } } } } }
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
  const at = (arr, x, y) => { const u = Math.max(0, Math.min(N - 1.001, (x - X0) / CELL - .5)), v = Math.max(0, Math.min(N - 1.001, (y - Y0) / CELL - .5)), i = u | 0, j = v | 0, f = u - i, g = v - j; return (arr[j * N + i] * (1 - f) + arr[j * N + i + 1] * f) * (1 - g) + (arr[(j + 1) * N + i] * (1 - f) + arr[(j + 1) * N + i + 1] * f) * g; };
  const cell = (x, y) => Math.max(0, Math.min(N - 1, (y - Y0) / CELL | 0)) * N + Math.max(0, Math.min(N - 1, (x - X0) / CELL | 0));
  return { road, tram, wall, bike, dir, land, N, S, CELL, X0, Y0, roadAt: (x, y) => at(road, x, y), tramAt: (x, y) => at(tram, x, y), wallAt: (x, y) => at(wall, x, y), landAt: (x, y) => { const q = cell(x, y) * 4; return [land[q], land[q + 1], land[q + 2], land[q + 3]]; }, wet: (x, y) => land[cell(x, y) * 4 + 2] > 127, dirAt: (x, y) => { const q = cell(x, y) * 4; return [dir[q], dir[q + 1], dir[q + 2]]; } };
}

// Kerb line: the zero contour of the road field, chained into smooth paths.
function contour(F, from = 0, to = F.N - 1) { // from, to: first and last half metre of the part that counts
  const { road, N, CELL, X0, Y0 } = F, next = new Map(), pt = new Map(), key = (i, j, e) => (j * N + i) * 2 + e;
  const P = (i, j) => [(i + .5) * CELL + X0, (j + .5) * CELL + Y0];
  const edge = (i, j, e) => { const k = key(i, j, e); if (!pt.has(k)) { const a = road[j * N + i], b = e ? road[(j + 1) * N + i] : road[j * N + i + 1], t = a / (a - b), p = P(i, j); p[e] += t * CELL; pt.set(k, p); } return k; };
  const T = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 2], [1, 0]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 3], [2, 1]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
  for (let j = from; j < to; j++) for (let i = from; i < to; i++) {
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
      for (const [o, h] of [[o0, y], [o1, y1]]) { const X = q[0] + nx * o, Y = q[1] + ny * o; this.p.push(X, h(q[0], q[1]), -Y); this.u.push(s, o); this.c.push(col[0], col[1], col[2], col[3] ?? 0); }
      if (k) { const v = base + k * 2; this.i.push(v - 2, v, v - 1, v - 1, v, v + 1); }
    });
  }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4)); g.setIndex(this.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
}
export const resample = (line, step) => { const out = [line[0]]; let r = step; for (let i = 1; i < line.length; i++) { let a = line[i - 1]; const b = line[i]; let l = Math.hypot(b[0] - a[0], b[1] - a[1]); while (l >= r) { const t = r / l; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); l -= r; r = step; } r -= l; } out.push(line.at(-1)); return out; };

// Everything lying on or beside the street in one square, as plain numbers. core: [x0, y0, size]
export function streetData(world, ground, F, core) {
  const [cx, cy, cs] = core, inCore = (x, y) => x >= cx && x < cx + cs && y >= cy && y < cy + cs;
  const cut = l => { const out = []; let run = []; for (let i = 0; i < l.length; i++) { const a = l[i], ok = inCore(...a); if (ok) { if (!run.length && i) run.push(l[i - 1]); run.push(a); } else if (run.length) { run.push(a); out.push(run); run = []; } } if (run.length) out.push(run); return out.filter(q => q.length > 1); };
  // the ground itself, split by what can show in each 4 m square
  const G = 64, st = cs / G, hs = new Float32Array((G + 1) ** 2), nr = new Float32Array((G + 1) ** 2); for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { hs[j * (G + 1) + i] = ground(cx + i * st, cy + j * st); nr[j * (G + 1) + i] = F.roadAt(cx + i * st, cy + j * st); }
  const sheet = (lift, want) => { const o = { p: [], n: [], u: [], c: [], i: [] }, id = new Map(), v = (i, j) => { const k = j * (G + 1) + i; if (!id.has(k)) { id.set(k, o.p.length / 3); const x = cx + i * st, y = cy + j * st, a = ground(x + 2, y) - ground(x - 2, y), b = ground(x, y + 2) - ground(x, y - 2), q = Math.hypot(a / 4, 1, b / 4); o.p.push(x, hs[k] + lift, -y); o.n.push(-a / 4 / q, 1 / q, b / 4 / q); o.u.push(x, y); o.c.push(1, 1, 1); } return id.get(k); }; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const k = j * (G + 1) + i, q = [nr[k], nr[k + 1], nr[k + G + 1], nr[k + G + 2]]; if (!want(Math.min(...q), Math.max(...q), i, j)) continue; const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1); o.i.push(a, b, c, a, c, d); } return o; };
  const wet = (i, j) => { for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) if (F.wet(cx + (i + a / 4) * st, cy + (j + b / 4) * st)) return true; return false; }, wetCell = new Uint8Array(G * G); if (world.areas.some(a => a[0] === 'w')) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) wetCell[j * G + i] = wet(i, j) ? 1 : 0;
  const W = (i, j) => wetCell[j * G + i], WATER = -1.7;
  const out = { road: sheet(0, lo => lo < 3.2), pave: sheet(KERB, (lo, hi, i, j) => lo <= 3.2 && hi > -3.2 || W(i, j)), inner: sheet(KERB, (lo, hi, i, j) => lo > 3.2 && !W(i, j)), water: sheet(WATER, (lo, hi, i, j) => W(i, j)) };
  // kerb stones
  const kerb = new Ribbon(), top = (x, y) => ground(x, y) + KERB + .012, low = (x, y) => ground(x, y) - .05, lines = contour(F, F.lo, F.hi).map(l => resample(l, .5));
  for (const l of lines) { kerb.strip(l, .02, -.02, low, [1, 1, 1], false, (x, y) => top(x, y) - .015); kerb.strip(l, -.02, -.05, (x, y) => top(x, y) - .015, [1, 1, 1], false, top); kerb.strip(l, -.05, -.3, top); }
  // rails, set flush into the road
  const steel = new Ribbon(), groove = new Ribbon(), lift = h => (x, y) => ground(x, y) + h;
  for (const w of world.ways) if (w.t.railway === 'tram') for (const l of cut(resample(w.p, 1.5))) { for (const s of [-1, 1]) { const c = s * .7175; steel.strip(l, c + .034, c - .034, lift(.016)); groove.strip(l, c - s * .034 + .024, c - s * .034 - .024, lift(.013)); groove.strip(l, c + .062, c - .062, lift(.009), [.6, .6, .62]); } }
  const lid = { p: [], n: [], u: [], i: [] }, rr = rng('deckel' + (world.key ?? ''));
  const put = (x, y, a, w, h, k) => { const o = lid.p.length / 3, c = Math.cos(a), s = Math.sin(a), up = F.roadAt(x, y) > 0 ? KERB + .006 : .009; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = x + (u * w * c - v * h * s) / 2, Y = y + (u * w * s + v * h * c) / 2; lid.p.push(X, ground(X, Y) + up, -Y); lid.n.push(0, 1, 0); lid.u.push((k + (u + 1) / 2 * .98 + .01) / 4, (v + 1) / 2 * .98 + .01); } lid.i.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const l of lines) for (let i = 12 + (rr() * 30 | 0); i < l.length - 2; i += 46 + (rr() * 26 | 0)) { const dx = l[i + 1][0] - l[i - 1][0], dy = l[i + 1][1] - l[i - 1][1], q = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), at = o => [l[i][0] - dy / q * o, l[i][1] + dx / q * o]; put(...at(.27), a, .5, .5, 1); const m = rr(); if (m < .5) put(...at(1.2 + rr()), a + rr(), .34, .34, 2); if (m > .3) put(...at(-1.6 - rr() * 2), a, .52, .52, 3); if (m > .8) put(...at(-2.6), a, .74, .74, 0); }
  for (const w of world.ways) if (CARS.includes(w.t.highway)) for (const l of cut(resample(w.p, 1))) { for (let i = 9 + (rr() * 12 | 0); i < l.length - 1; i += 24 + (rr() * 22 | 0)) { const dx = l[i + 1][0] - l[i][0], dy = l[i + 1][1] - l[i][1], o = (rr() - .5) * 4, x = l[i][0] - dy * o, y = l[i][1] + dx * o; if (F.tramAt(x, y) > 2 && F.roadAt(x, y) < -1) put(x, y, rr() * 6, .78, .78, 0); } }
  // markings
  const paint = new Ribbon(), white = [1, 1, 1], h = lift(.012);
  const dash = (l0, on, gap, w, o = 0) => { for (const r of cut(resample(l0, .5))) dash1(r, on, gap, w, o); }, dash1 = (r, on, gap, w, o) => { const k = Math.round((on + gap) / .5), m = Math.round(on / .5); for (let i = 0; i + m < r.length; i += k) { const s = r.slice(i, i + m + 1); if (s.every(p => F.roadAt(...p) < -.6)) paint.strip(s, o + w / 2, o - w / 2, h, white); } };
  for (const w of world.ways) {
    if (!['primary', 'secondary', 'tertiary'].includes(w.t.highway)) continue;
    const lanes = +w.t.lanes || 2, len = w.p.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - w.p[i][0], p[1] - w.p[i][1]), 0); if (len < 14) continue;
    if (w.t.oneway === 'yes') for (let i = 1; i < lanes; i++) dash(w.p, 3, 6, .12, (i - lanes / 2) * 3.2); else if (F.tramAt(...w.p[w.p.length >> 1]) > 2.5) dash(w.p, 3, 6, .12);
  }
  for (const w of world.ways) if (w.t.footway === 'crossing' || (w.t.highway === 'cycleway' && w.t.crossing)) for (const o of [-1.6, 1.6]) dash(w.p, .5, .5, .12, o);

  // quay walls along the water, parapets where a street crosses it
  const stone = new Ribbon(), GRAN = [.42, .4, .37], IRON = [.075, .1, .085], BRICK = [1, 1, 1, 1], lift2 = h => (x, y) => ground(x, y) + h;
  for (const a of world.areas) if (a[0] === 'w') for (const ring of a.slice(1)) for (const l of cut([...ring, ring[0]].length > 2 ? resample([...ring, ring[0]], 3) : [])) { let run = []; const flush = () => { if (run.length > 1) { stone.strip(run, 0, 0, lift2(WATER - .3), GRAN, false, lift2(KERB + .1)); stone.strip(run, -.3, .3, lift2(KERB + .1), GRAN); stone.strip(run, .3, .3, lift2(KERB - .3), GRAN, false, lift2(KERB + .1)); stone.strip(run, -.3, -.3, lift2(KERB - .3), GRAN, false, lift2(KERB + .1)); } run = []; }; for (const p of l) if (F.roadAt(...p) > 2.7 && F.roadAt(...p) < 29.9 || F.roadAt(...p) >= 29.9) run.push(p); else flush(); flush(); }
  for (const l of lines) { let run = []; const flush = () => { if (run.length > 8) { stone.strip(run, -2.62, -2.62, lift2(-1.15), GRAN, false, lift2(KERB + .16)); stone.strip(run, -2.5, -2.75, lift2(KERB + .16), GRAN); for (const h of [.5, .82, 1.1]) { stone.strip(run, -2.6, -2.6, lift2(KERB + h - .03), IRON, false, lift2(KERB + h + .03)); } stone.strip(run, -2.55, -2.67, lift2(KERB + 1.13), IRON); for (let i = 0; i < run.length - 1; i += 3) stone.strip(run.slice(i, i + 2).map((p, k) => k ? [p[0] + (run[i][0] - p[0]) * .88, p[1] + (run[i][1] - p[1]) * .88] : p), -2.61, -2.61, lift2(KERB), IRON, false, lift2(KERB + 1.12)); } run = []; }; for (let i = 1; i < l.length; i++) { const p = l[i], q = l[i - 1], k = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, nx = (p[1] - q[1]) / k, ny = -(p[0] - q[0]) / k; if (F.wet(p[0] + nx * 3, p[1] + ny * 3)) run.push(p); else flush(); } flush(); }

  // railways: ballast on the ground, earth ramps between walls, brick viaducts and steel bridges where they run high
  const ballast = new Ribbon(), piers = [];
  for (const w of world.ways) if (/^(rail|light_rail|subway)$/.test(w.t.railway) && w.h && !(w.t.railway === 'subway' && w.p.some(p => Math.abs(p[0]) < 70 && p[1] > -300 && p[1] < 334))) {
    const pts = [w.p[0]], hh = [w.h[0]]; for (let i = 1; i < w.p.length; i++) { const L = Math.hypot(w.p[i][0] - w.p[i - 1][0], w.p[i][1] - w.p[i - 1][1]), n = Math.max(1, Math.ceil(L / 6)); for (let k = 1; k <= n; k++) { pts.push([0, 1].map(c => w.p[i - 1][c] + (w.p[i][c] - w.p[i - 1][c]) * k / n)); hh.push(w.h[i - 1] + (w.h[i] - w.h[i - 1]) * k / n); } }
    const H = new Map(pts.map((p, i) => [p, hh[i]])), under = w.t.railway === 'subway'; for (const l of cut(pts)) { const top = l.map(p => H.get(p)), at = (d, drop = 0) => { let i = 0; return p0 => { void p0; const h = drop === null ? 0 : top[i]; i++; return h + d; }; };
      const strip = (R, o0, o1, a, b, col) => { let i = 0, j = 0; R.strip(l, o0, o1, (x, y) => ground(x, y) + a(top[i++]), col, false, (x, y) => ground(x, y) + b(top[j++])); }; void at;
      if (Math.max(...top) < .5) { let run = [[]]; for (const p of l) if (F.roadAt(...p) > .3) run.at(-1).push(p); else run.push([]); for (const q of run) if (q.length > 1) { ballast.strip(q, 1.9, -1.9, lift2(KERB + .1)); for (const s of [-.7175, .7175]) steel.strip(q, s + .036, s - .036, lift2(KERB + .24)); } continue; }
      const deck = h => h + .1; strip(ballast, 1.9, -1.9, h => h + .12, h => h + .12); for (const s of [-.7175, .7175]) strip(steel, s + .036, s - .036, h => h + .27, h => h + .27); const hi = Math.min(...top) > 3.6, open = w.t.bridge && hi;
      for (const s of [-1, 1]) { const e = s * 2.35; strip(stone, e, e, h => open ? h - 1 : -.3, h => h + .35, open ? IRON : BRICK); strip(stone, e - s * .25, e + s * .1, h => h + .35, h => h + .35, open ? IRON : GRAN); strip(stone, e, e, h => h + 1.12, h => h + 1.17, IRON); } if (open) strip(stone, 2.35, -2.35, h => h - 1, h => h - 1, under ? IRON : GRAN); void deck;
      if (open) for (let i = 1; i < l.length; i += under ? 2 : 3) { const p = l[i], q = l[i - 1], k = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; if (F.roadAt(...p) < .9 || F.wet(...p)) continue; piers.push([p[0], p[1], (p[0] - q[0]) / k, (p[1] - q[1]) / k, top[i] - .95, under]); } } }
  for (const [x, y, ux, uy, h, iron] of piers) { const a = iron ? .28 : 1.15, b = iron ? .28 : 2.3, c = iron ? IRON : BRICK, f = (p, q) => stone.strip([p, q], 0, 0, lift2(-.3), c, false, lift2(h)), P = (s, t) => [x + ux * a * s - uy * b * t, y + uy * a * s + ux * b * t]; if (iron) for (const e of [-1.7, 1.7]) { const Q = (s, t) => [x + ux * a * s - uy * (b * t + e), y + uy * a * s + ux * (b * t + e)]; f(Q(-1, -1), Q(1, -1)); f(Q(1, -1), Q(1, 1)); f(Q(1, 1), Q(-1, 1)); f(Q(-1, 1), Q(-1, -1)); } else { f(P(-1, -1), P(1, -1)); f(P(1, -1), P(1, 1)); f(P(1, 1), P(-1, 1)); f(P(-1, 1), P(-1, -1)); } }
  Object.assign(out, { kerb, steel, groove, lids: lid, paint, stone, ballast }); return { soups: out, lines, inCore, cut, piers };
}

export function streetMats({ field, dirs, land, SPAN }) {
  const xy = vec2(positionWorld.x, positionWorld.z.negate()), fuv = xy.div(SPAN), f = texture(field, fuv), d = texture(dirs, fuv).mul(vec4(2, 2, 1, 1)).sub(vec4(1.00392, 1.00392, 0, 0)), l = texture(land, fuv);
  const along = xy.dot(d.xy), across = xy.dot(vec2(d.y.negate(), d.x)), st = vec2(along, across);
  const n1 = mx_noise_float(xy.mul(.23)), n2 = mx_noise_float(xy.mul(.9).add(31)), n3 = mx_noise_float(xy.mul(.07).add(9));
  const T = (n, p) => texture(tex(n), p), hash2 = p0 => { const p = p0.mod(509); return fract(sin(p.x.mul(127.1).add(p.y.mul(311.7))).mul(43758.5453)); };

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
  road.roughnessNode = mix(float(.9), float(.62), max(tar, seam)).sub(smoothstep(.4, .7, n2.add(n1.mul(.5))).mul(.1));
  road.normalNode = normalMap(mix(mix(T('asphalt_n', xy.div(2.6)), texture(wear.normal, uA), max(max(wA.r, wA.g.mul(old)), wA.b.mul(.6)).mul(fresh)), T('sett_n', st.div(2.3)), isSett), vec2(1.1));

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
  const yard = smoothstep(16, 18, f.x); pc = mix(pc, T('soil_c', xy.div(2)).rgb.mul(.6), yard.mul(.45));
  // parks: grass worn thin in places, gravel paths, bare earth; grey asphalt where a path crosses paved ground
  const earth = T('soil_c', xy.div(1.7)).rgb, blade = T('litter_n', xy.div(.62)).r.mul(.55).add(T('litter_n', turned.div(.41)).g.mul(.45)), lawn = mix(vec3(.05, .078, .018), vec3(.125, .15, .04), blade.mul(1.5).sub(.25).add(n2.mul(.22)).clamp(0, 1)).mul(n3.mul(.35).add(n1.mul(.2)).add(1)), thin = smoothstep(.3, .62, n2.mul(.6).add(n1.mul(.7)));
  const off = smoothstep(.6, 2.2, f.x), path = l.w.mul(smoothstep(.2, .8, f.x)), gravel = mix(vec3(.36, .31, .23), earth.mul(.9), .45).mul(T('asphalt_c', xy.div(1.1)).g.mul(1.5).add(.35)), pathC = mix(aC.mul(.5), gravel, l.x);
  pc = mix(pc, mix(lawn, earth.mul(.42), thin.mul(.6)), l.x.mul(off)); pc = mix(pc, earth.mul(.62), l.y.mul(off)); pc = mix(pc, pathC, path.mul(max(l.x, step(5.5, f.x))));
  const pl = lie(l.x.mul(off).mul(path.oneMinus()).mul(drift.mul(.35).add(.16)).add(smoothstep(1.2, .1, f.x).mul(.3).add(smoothstep(.9, .1, f.z).mul(.32)).mul(drift.add(.8))).add(drift.mul(.16).add(.03)).clamp(0, .85), .4);
  const gum = smoothstep(.5, .35, fract(xy.mul(1.7).add(n2)).sub(.5).length().mul(34)).mul(step(.72, hash2(floor(xy.mul(1.7).add(n2)))));
  const paved = mix(pc.mul(gum.mul(.45).oneMinus()), texture(leaves.color, xy.div(LEAF_TILE).add(.4)).rgb.mul(.72), pl); pave.colorNode = Fn(() => { Discard(f.x.lessThan(.02).or(l.z.greaterThan(.5).and(f.x.greaterThan(2.7)).and(l.w.lessThan(.4)))); return paved; })();
  pave.roughnessNode = mix(float(.84), float(.97), l.x);
  pave.normalNode = normalMap(mix(T('mosaic_n', xy.div(1.5)), T('granite_n', xy.div(1.4)), max(midBand, bk)), vec2(1));
  const inner = pave.clone(); inner.colorNode = paved; inner.roughnessNode = pave.roughnessNode; inner.normalNode = pave.normalNode;

  const km = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .8 }), ku = attribute('uv', 'vec2'), ks = fract(ku.x.div(1.1)), kh = fract(sin(floor(ku.x.div(1.1)).mul(91.7)).mul(4375.5));
  km.colorNode = T('granite_c', xy.div(.9).add(kh.mul(5))).rgb.mul(.56).mul(mix(float(.78), float(1.1), kh)).mul(smoothstep(.0, .014, ks).mul(smoothstep(1, .986, ks)).mul(.7).add(.3)).mul(float(1).add(n1.mul(.15)));
  const off2 = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }, vcol = attribute('color', 'vec3');
  const groove = new THREE.MeshStandardNodeMaterial({ ...off2, roughness: .9 }); groove.colorNode = vcol.mul(.045);
  const steel = new THREE.MeshStandardNodeMaterial({ ...off2, polygonOffsetFactor: -4, color: '#6f7174', metalness: .8, roughness: .46 });
  const iron = ironSheet(), lids = new THREE.MeshStandardNodeMaterial({ ...off2, polygonOffsetFactor: -3, map: iron.color, alphaTest: .5, roughness: .5, metalness: .45 }); lids.normalNode = normalMap(texture(iron.normal, uv()), vec2(1));
  const paint = new THREE.MeshStandardNodeMaterial({ ...off2, roughness: .7, transparent: true }); paint.colorNode = vec4(vec3(.62), smoothstep(-.42, -.05, n2.add(T('asphalt_c', xy.div(1.7)).r.sub(.45))).mul(.9));
  // river and canals: slow, dark green, broken into small waves
  const water = new THREE.MeshStandardNodeMaterial({ roughness: .09, metalness: 0, envMapIntensity: 1.6 }), wave = (s, v, k) => { const p = xy.mul(s).add(vec2(time.mul(v), time.mul(v * .7))), e = .09; return vec2(mx_noise_float(p.add(vec2(e, 0))).sub(mx_noise_float(p)), mx_noise_float(p.add(vec2(0, e))).sub(mx_noise_float(p))).mul(k / e); };
  const sw = wave(.55, .22, .075).add(wave(1.9, -.5, .035)).mul(smoothstep(160, 10, cameraPosition.sub(positionWorld).length()).mul(.85).add(.15)); water.colorNode = mix(vec3(.018, .03, .024), vec3(.03, .045, .03), n3.add(.5)); water.normalNode = transformNormalToView(normalize(vec3(sw.x.negate(), 1, sw.y)));
  // walls of embankments, bridges and viaducts: brick, stone and painted iron, chosen by the vertex colour
  const stone = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .9 }), su = uv(), bricks = T('brick_c', su.div(1.6)).rgb, vc4 = attribute('color', 'vec4'), isBrick = step(.9, vc4.w); stone.colorNode = mix(vc4.rgb.mul(T('granite_c', su.div(1.7)).rgb.mul(.9).add(.45)), bricks.mul(vc4.rgb).mul(1.7), isBrick).mul(n1.mul(.22).add(n2.mul(.1)).add(.95));
  const ballast = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: .95 }), sleeper = smoothstep(.3, .34, fract(su.x.div(.62)).sub(.5).abs()).oneMinus().mul(step(su.y.abs(), 1.25)); ballast.colorNode = mix(T('soil_c', su.div(.8)).rgb.mul(.55).mul(T('asphalt_c', su.div(.7)).g.mul(1.6).add(.4)), vec3(.2, .17, .14).mul(n2.mul(.2).add(.9)), sleeper);
  const all = { road, pave, inner, kerb: km, groove, steel, lids, paint, water, stone, ballast }; for (const k in all) isStill(all[k]); return all;
}
