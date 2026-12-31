import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, color, fwidth, float, fract, floor, mix, mx_fractal_noise_float, normalMap, normalGeometry, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3, bumpMap, dFdx, dFdy, sign as sgn, normalize, cameraPosition, normalWorld, min, max } from 'three/tsl';
import { newell, v3 } from './geo.js';
import { tex } from './tex.js';
import { isStill, Kit } from './kit.js';
import { night } from './night.js';

import { hash, rng } from './random.js';
import { DECAL, KIND, SHEET, decalAtlas, displayAtlas, drawNames, grid, interiorTable, signLook, signText } from './shops.js';
import { PHOTO, photoFront } from './photohouse.js';
export { hash, rng };
const C = c => new THREE.Color(c), pick2 = (r, l) => l[r() * l.length | 0];

// ---- quads and small parts -------------------------------------------------
export class Quads {
  p = []; n = []; u = []; c = []; i = [];
  quad(a, b, c, d, col, uvs) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(), k = this.p.length / 3;
    const w = a.distanceTo(b), h = a.distanceTo(d), t = uvs ?? [[0, 0], [w, 0], [w, h], [0, h]];
    [a, b, c, d].forEach((q, j) => { this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.u.push(...t[j]); this.c.push(col.r, col.g, col.b); });
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i);
    return g;
  }
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const wedge = (w, h, d, y) => { const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(p => new THREE.Vector2(...p))); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, y, 0); };
const join = l => mergeGeometries(l.map(g => { const q = g.index ? g.toNonIndexed() : g; for (const k in q.attributes) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; }));

// only what looks out into the street, for windows far away
const facing = g => { const o = new THREE.BufferGeometry(), n = g.attributes.normal, keep = []; for (let i = 0; i < n.count; i++) if (n.getZ(i - i % 3) > .5) keep.push(i); for (const k in g.attributes) { const a = g.attributes[k], z = a.itemSize, d = new Float32Array(keep.length * z); keep.forEach((v, i) => { for (let c = 0; c < z; c++) d[i * z + c] = a.array[v * z + c]; }); o.setAttribute(k, new THREE.BufferAttribute(d, z)); } return o; };

export const WIN = { w: 1.14, h: 2.06, d: .24 };
function parts() {
  const { w, h, d } = WIN, z = -d + .05, f = .07;
  const frame = [box(f, h, .07, -w / 2 + f / 2, h / 2, z), box(f, h, .07, w / 2 - f / 2, h / 2, z), box(w, f, .07, 0, f / 2, z), box(w, f, .07, 0, h - f / 2, z),
    box(.09, h, .08, 0, h / 2, z + .01), box(w, .08, .09, 0, h * .7, z + .01)];
  const sill = [box(w + .26, .07, .3, 0, -.05, .02), box(w + .18, .05, .2, 0, -.11, .02)];
  const surround = [box(.15, h + .1, .09, -w / 2 - .075, h / 2, .03), box(.15, h + .1, .09, w / 2 + .075, h / 2, .03), box(w + .36, .16, .11, 0, h + .1, .04)];
  const rail = [box(1.98, .05, .05, 0, 1.02, .98), box(1.98, .04, .04, 0, .12, .98)];
  for (const s of [-1, 1]) rail.push(box(.05, .05, .96, s * .97, 1.02, .5), box(.04, .04, .96, s * .97, .12, .5));
  for (let i = 0; i <= 17; i++) rail.push(box(.018, .92, .018, -.97 + i * 1.94 / 17, .56, .98));
  for (const s of [-1, 1]) for (let i = 1; i < 9; i++) rail.push(box(.018, .92, .018, s * .97, .56, i * .108));
  return {
    frame: join(frame), frameFar: facing(join(frame)), sill: join(sill), surround: join(surround),
    flat: join([box(w + .62, .09, .26, 0, h + .3, .1), box(w + .5, .1, .16, 0, h + .22, .06), box(.13, .3, .18, -w / 2 - .12, h + .08, .06), box(.13, .3, .18, w / 2 + .12, h + .08, .06)]),
    gable: join([box(w + .62, .08, .26, 0, h + .28, .1), wedge(w + .66, .4, .2, h + .32), wedge(w + .3, .24, .25, h + .35)]),
    slab: join([box(2.06, .17, 1.05, 0, -.08, .5), box(.16, .42, .6, -.72, -.36, .28), box(.16, .42, .6, .72, -.36, .28)]),
    rail: join(rail),
  };
}

// ---- which walls face a street ----------------------------------------------
const inside = (x, y, r) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) k = !k; return k; };
export function makeQueries(world, ox = -1000, oy = -1000) {
  const cell = 12, grid = new Map(), key = (x, y) => (x / cell | 0) * 4096 + (y / cell | 0);
  for (const b of world.buildings) for (const r of b.roofs) {
    const xs = r[0].map(p => p[0]), ys = r[0].map(p => p[1]);
    for (let x = Math.floor((Math.min(...xs) - ox) / cell); x <= (Math.max(...xs) - ox) / cell; x++) for (let y = Math.floor((Math.min(...ys) - oy) / cell); y <= (Math.max(...ys) - oy) / cell; y++) {
      const k = x * 4096 + y; grid.has(k) || grid.set(k, []); grid.get(k).push([r[0], b]);
    }
  }
  const built = (x, y) => { for (const [r, b] of grid.get(key(x - ox, y - oy)) ?? []) if (inside(x, y, r)) return b; return null; };
  const seg = [];
  for (const w of world.ways) if (['primary', 'secondary', 'tertiary', 'residential'].includes(w.t.highway) || w.t.railway === 'tram')
    for (let i = 1; i < w.p.length; i++) seg.push([w.p[i - 1], w.p[i], w.t]);
  const street = (x, y) => { let best = [1e9]; for (const [a, b, t] of seg) { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), px = a[0] + k * dx, py = a[1] + k * dy, d = Math.hypot(px - x, py - y); if (d < best[0]) best = [d, px, py, t]; } return best; };
  const facing = (x, y) => { const [d, px, py, t] = street(x, y); if (d > 26) return null; for (let s = .1; s < .95; s += .12) if (built(x + (px - x) * s, y + (py - y) * s)) return null; return t; };
  return { built, street, facing };
}

// ---- the city's houses -------------------------------------------------------
const PLASTER = ['#e9d9ae', '#e6cf9f', '#e4dcca', '#e2b795', '#d3cfc2', '#eee5cf', '#c9d0c3', '#dca88b', '#ebe3d4', '#d5c4a0', '#dcd3c9', '#c6cfd3', '#efe9dc', '#e3d3b6', '#cdbfa9', '#a39a8b', '#d9cfc0', '#e8c9a8'].map(C);
const TRIM = ['#efe6d2', '#e6dcc8', '#f1ece1', '#d9cfbd'].map(C), FRAME = ['#f2efe6', '#eee9dc', '#4a3426', '#39443d'].map(C);
const ROOF = ['#7d4636', '#6b4034', '#565250', '#84503c', '#4d4b4b'].map(C), AWN = ['#5a1f1d', '#24402f', '#b9ae95', '#2a2c2e', '#6f6a5d', '#233247', '#8b8577'].map(C);

export const HOUSE_PARTS = ['frame', 'sill', 'surround', 'flat', 'gable', 'slab', 'rail'];
export const houseParts = parts;
// Works out every wall, window, shop and balcony of the given houses. Runs in the background, so it only returns numbers.
export function houseData(world, q, scene) {
  const wall = new Quads(), trim = new Quads(), roof = new Quads(), glass = new Quads(), sign = new Quads(), wood = new Quads(), decal = new Quads(), yard = new Quads(), glowing = [], photos = {}, solid = [], props = {}, shops = (world.shops ?? []).map(([x, y, k, seat, name, own]) => ({ x, y, k, seat, name, own }));
  { const q0 = glass.quad; glass.quad = (a, b, c, d, _, ...rest) => q0.call(glass, a, b, c, d, new THREE.Color(a.distanceTo(b) / 10, a.distanceTo(d) / 10, 0), ...rest); } // panes carry their size instead of a colour
  const inst = Object.fromEntries(HOUSE_PARTS.map(k => [k, []]));
  const M = new THREE.Matrix4(), stats = { asked: 0, placed: 0, street: 0, yard: 0, plain: 0, windows: 0, shops: 0 };

  const flat = (soup, ring, col, n = newell(ring), holes = []) => { // any polygon, as degenerate quads
    const u = Math.abs(n.y) > .98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u);
    const on = p => new THREE.Vector2(p.dot(u), p.dot(v)), f = ring.map(on), hs = holes.map(h => h.map(on));
    if (f.length < 3) return; const outer = [...f], inner = hs.map(h => [...h]); if (holes.length) { ring = [...ring, ...holes.flat()]; f.push(...hs.flat()); }
    for (const t of THREE.ShapeUtils.triangulateShape(outer, inner)) {
      const [a, b, c] = t, s = (f[b].x - f[a].x) * (f[c].y - f[a].y) - (f[b].y - f[a].y) * (f[c].x - f[a].x) > 0 ? [a, b, c] : [a, c, b], k = soup.p.length / 3;
      for (const i of s) { soup.p.push(ring[i].x, ring[i].y, ring[i].z); soup.n.push(n.x, n.y, n.z); soup.u.push(f[i].x, f[i].y); soup.c.push(col.r, col.g, col.b); }
      soup.i.push(k, k + 1, k + 2);
    }
  };
  // Every shop on the map gets a place of its own in the nearest wall, streets first; walls make room for as many as they can hold.
  const seats = new Map(), names = []; let cells = grid(0);
  if (shops.length) { const walls = [], ours = new Set(world.buildings), PLACE = 3.1;
    for (const b of world.around ?? world.buildings) if (!PHOTO[b.id]) for (const [raw] of b.walls) { const [px, py] = raw[0]; if (!shops.some(s => Math.abs(s.x - px) < 75 && Math.abs(s.y - py) < 75)) continue; const ring = raw.map(v3), n = newell(ring); if (Math.abs(n.y) > .3) continue; const U = new THREE.Vector3(0, 1, 0).cross(n).normalize(), us = ring.map(p => p.dot(U)), u0 = Math.min(...us), W = Math.max(...us) - u0, ys = ring.map(p => p.y), y0 = Math.min(...ys); if (W < 3.1 || Math.max(...ys) - y0 < 4 || y0 - b.z0 > 2.5) continue; walls.push({ raw, b, n, U, W, mid: U.clone().multiplyScalar(u0 + W / 2).addScaledVector(n, ring[0].dot(n)), room: Math.max(1, Math.floor((W - (W > 8 ? 2.7 : 0)) / PLACE)), list: [] }); }
    const open = w => { if (w.open === undefined) { w.open = !q.built(w.mid.x + w.n.x * .8, -(w.mid.z + w.n.z * .8)); w.front = w.open && !!q.facing(w.mid.x + w.n.x * 3, -(w.mid.z + w.n.z * 3)); } return w.open; };
    const wish = shops.map(s => { const home = q.built(s.x, s.y), l = []; for (const w of walls) { const vx = s.x - w.mid.x, vz = -s.y - w.mid.z, u = vx * w.U.x + vz * w.U.z, out = Math.max(0, Math.abs(u) - w.W / 2 + .5), dep = -(vx * w.n.x + vz * w.n.z), c = out * 1.5 + (dep > 0 ? dep * .8 : -dep * 1.6) + (home && home !== w.b ? 8 : 0); if (c < 34 && open(w)) l.push([c + (w.front ? 0 : 10), w, u]); } l.sort((a, b) => a[0] - b[0]); return { s, l }; }).sort((a, b) => (a.l[0]?.[0] ?? 99) - (b.l[0]?.[0] ?? 99) || a.s.x - b.s.x);
    for (const { s, l } of wish) { const f = l.find(([, w]) => w.list.length < w.room); if (s.own) stats.asked++; if (!f) continue; f[1].list.push([f[2], s]); if (s.own) stats.placed++; } let n = 0; for (const w of walls) if (w.list.length) { seats.set(w.raw, w.list.sort((a, b) => a[0] - b[0])); if (ours.has(w.b)) n += w.list.length; } cells = grid(n); }
  const clipAbove = (ring, y) => { const o = []; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a.y >= y) o.push(a); if ((a.y > y) !== (b.y > y) && a.y !== y && b.y !== y) o.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y))); }); return o; };

  for (const b of world.buildings) {
    const r = rng(b.id), pick = l => l[r() * l.length | 0];
    const old = ['1010', '1120', '1110'].includes(b.fn), roll = r();
    const style = !old || b.h < 9 ? (roll < .5 ? 'neu' : 'glatt') : roll < .5 ? 'stuck' : roll < .72 ? 'saniert' : roll < .92 ? 'glatt' : 'ddr';
    const base = pick(PLASTER).clone().multiplyScalar(.82 + r() * .24), tr = pick(TRIM), fr = style === 'neu' ? C('#3b3f42') : pick(FRAME), socket = base.clone().multiplyScalar(.72), awn = pick(AWN);
    const gfH = style === 'neu' || style === 'ddr' ? 3.6 : 4.3, bayW = style === 'neu' ? 3 : style === 'ddr' ? 3.2 : 2.45 + r() * .3, pedi = pick(['gable', 'flat', 'mixed']);
    for (const [ring, ...holes] of b.roofs) flat(roof, ring.map(v3), pick([ROOF[hash(b.id) * ROOF.length | 0]]), undefined, holes.map(h => h.map(v3)));

    for (const [raw] of b.walls) {
      const ring = raw.map(v3); let n = newell(ring); if (Math.abs(n.y) > .3) { flat(wall, ring, base, n); continue; }
      const U = new THREE.Vector3(0, 1, 0).cross(n).normalize(), us = ring.map(p => p.dot(U)), u0 = Math.min(...us), W = Math.max(...us) - u0;
      const y0 = Math.min(...ring.map(p => p.y)), at = u => Math.max(...ring.filter((_, i) => Math.abs(us[i] - u) < .05).map(p => p.y));
      const top = Math.min(at(u0), at(u0 + W)), H = top - y0, mid = U.clone().multiplyScalar(u0 + W / 2).addScaledVector(n, ring[0].dot(n));
      const ox = mid.x + n.x * .8, oy = -(mid.z + n.z * .8), hit = q.built(ox, oy), free = !hit;
      const list = seats.get(raw) ?? []; if (W < 1.9 || H < (list.length ? 4 : 5) || !free) { flat(wall, ring, base, n); stats.plain++; continue; }
      const way = q.facing(mid.x + n.x * 3, -(mid.z + n.z * 3)) ?? (list.length ? {} : null), front = !!way; stats[front ? 'street' : 'yard']++;
      const upper = clipAbove(ring, top); if (upper.length > 2) flat(wall, upper, base, n);
      const O = U.clone().multiplyScalar(u0).addScaledVector(n, ring[0].dot(n)); O.y = y0;
      const pt = (u, y, z = 0) => O.clone().addScaledVector(U, u).addScaledVector(n, z).setY(y0 + y);
      const rect = (s, a, c, y1, y2, col, z = 0, uvs) => c - a > .01 && y2 - y1 > .01 && s.quad(pt(a, y1, z), pt(c, y1, z), pt(c, y2, z), pt(a, y2, z), col, uvs);
      const hole = (a, c, y1, y2, d, col, X0, X1, Y0, Y1) => { // wall cell with a recessed opening
        rect(wall, X0, a, Y0, Y1, col); rect(wall, c, X1, Y0, Y1, col); rect(wall, a, c, Y0, y1, col); rect(wall, a, c, y2, Y1, col);
        wall.quad(pt(a, y1), pt(a, y1, -d), pt(a, y2, -d), pt(a, y2), col); wall.quad(pt(c, y1, -d), pt(c, y1), pt(c, y2), pt(c, y2, -d), col);
        wall.quad(pt(a, y1), pt(c, y1), pt(c, y1, -d), pt(a, y1, -d), col); wall.quad(pt(a, y2, -d), pt(c, y2, -d), pt(c, y2), pt(a, y2), col);
      };
      const bar = (a, c, y1, y2, z, col, s = trim) => { rect(s, a, c, y1, y2, col, z); s.quad(pt(a, y2, z), pt(c, y2, z), pt(c, y2), pt(a, y2), col); s.quad(pt(a, y1), pt(c, y1), pt(c, y1, z), pt(a, y1, z), col); s.quad(pt(a, y1), pt(a, y1, z), pt(a, y2, z), pt(a, y2), col); s.quad(pt(c, y1, z), pt(c, y1), pt(c, y2), pt(c, y2, z), col); };
      const put = (k, u, y, col) => { const o = pt(u, y); M.makeBasis(U, new THREE.Vector3(0, 1, 0), n).setPosition(o); inst[k].push([M.clone(), col]); };
      const uvGlass = () => { const s = Math.floor(r() * 997); return [[s, 0], [s + .999, 0], [s + .999, 1], [s, 1]]; };

      rect(wall, 0, W, -.8, 0, socket);
      const plan = PHOTO[b.id]; if (plan && Math.abs(W - plan.width) < .3 && front) { // a real house from street photos
        const f = Math.atan2(n.x, n.z); photos[plan.name] ??= new Quads();
        photoFront(plan, { W, H, pt, soup: photos[plan.name], glass, wood, r, glow: glowing, scene, solid: { push: ([u, z]) => { const o = pt(u, 0, z); solid.push([o.x, -o.z, .4]); } }, basis: new THREE.Matrix4().makeBasis(U, new THREE.Vector3(0, 1, 0), n).setPosition(O), prop: (k, u, z, turn = 0) => { const o = pt(u, 0, z); (props[k] ??= []).push([o.x, -o.z, f + turn]); } }); stats.photo = (stats.photo ?? 0) + 1; continue; }
      const gf = list.length ? Math.max(3.25, Math.min(gfH, Math.max(H * .4, H - .7))) : Math.min(gfH, H * .4), nb = Math.max(1, Math.round(W / bayW)), bw = W / nb, topBand = style === 'stuck' ? 1 : .5;
      const nf = Math.max(1, Math.round((H - gf - topBand) / (style === 'neu' || style === 'ddr' ? 3 : 3.75))), fh = (H - gf - topBand) / nf;
      const wh = Math.min(WIN.h, fh - .75), narrow = bw < WIN.w + .5, busy = front && (['primary', 'secondary', 'tertiary'].includes(way.highway) || way.railway || r() < .35);

      // upper floors
      const balc = front && !narrow && style !== 'ddr' && r() < .62 ? new Set([r() * nb | 0, r() * nb | 0]) : new Set();
      for (let f = 0; f < nf; f++) for (let i = 0; i < nb; i++) {
        const X0 = i * bw, X1 = X0 + bw, Y0 = gf + f * fh, Y1 = Y0 + fh, c = (X0 + X1) / 2;
        if (narrow || wh < 1) { rect(wall, X0, X1, Y0, Y1, base); continue; }
        const y1 = Y0 + (fh - wh) * .42, door = balc.has(i) && f < nf - 1, yb = door ? Y0 + .12 : y1;
        hole(c - WIN.w / 2, c + WIN.w / 2, y1, y1 + WIN.h * wh / WIN.h, WIN.d, base, X0, X1, Y0, Y1);
        rect(glass, c - WIN.w / 2, c + WIN.w / 2, y1, y1 + wh, base, -WIN.d + .03, uvGlass()); stats.windows++;
        if (Math.abs(wh - WIN.h) < .12) put('frame', c, y1, fr); else { bar(c - .04, c + .04, y1, y1 + wh, -WIN.d + .09, fr, wood); }
        if (front && style !== 'neu') put('sill', c, y1, style === 'glatt' || style === 'ddr' ? C('#8f8c86') : tr);
        if (front && (style === 'stuck' || style === 'saniert')) { put('surround', c, y1, tr); if (style === 'stuck' && f < nf - 1 && fh > 3.2) put(pedi === 'mixed' ? (i % 2 ? 'flat' : 'gable') : pedi, c, y1, tr); }
        if (door) { put('slab', c, yb, tr); put('rail', c, yb, C('#1d2022')); }
      }
      rect(wall, 0, W, H - topBand, H, base);

      // ground floor
      const face = Math.atan2(n.x, n.z), prop = (k, u, z, turn = 0) => { const o = pt(u, 0, z); if (!q.built(o.x, -o.z)) (props[k] ??= []).push([o.x, -o.z, face + turn]); };
      const slat = (a, c, y1, y2, zf, zb, col, s = wood) => { rect(s, a, c, y1, y2, col, zf); s.quad(pt(a, y2, zf), pt(c, y2, zf), pt(c, y2, zb), pt(a, y2, zb), col); s.quad(pt(a, y1, zb), pt(c, y1, zb), pt(c, y1, zf), pt(a, y1, zf), col); s.quad(pt(a, y1, zb), pt(a, y1, zf), pt(a, y2, zf), pt(a, y2, zb), col); s.quad(pt(c, y1, zf), pt(c, y1, zb), pt(c, y2, zb), pt(c, y2, zf), col); };
      const stick = (list, u, y, w, z = .012, l = list[r() * list.length | 0]) => { if (l) rect(decal, u - w / 2, u + w / 2, y, y + w / l.ratio, C('#fff'), z, l.uv); };
      const scrawl = (X0, X1, much) => { for (let i = 0; i < much; i++) if (X1 - X0 > .5) { const w = Math.min(X1 - X0, .55 + r() * 1.1); stick(DECAL.tag, X0 + w / 2 + r() * (X1 - X0 - w), .5 + r() * 1.3, w); } };
      const home = (X0, X1) => { const c = (X0 + X1) / 2; if (X1 - X0 < WIN.w + .3 || gf < 2.9) { rect(wall, X0, X1, 0, gf, socket); return; }
        const h = Math.min(1.75, gf - 1.6); hole(c - WIN.w / 2, c + WIN.w / 2, 1.05, 1.05 + h, WIN.d, socket, X0, X1, 0, gf); rect(glass, c - WIN.w / 2, c + WIN.w / 2, 1.05, 1.05 + h, base, -WIN.d + .03, uvGlass());
        slat(c - .045, c + .045, 1.05, 1.05 + h, -WIN.d + .09, -WIN.d + .03, fr); slat(c - WIN.w / 2, c + WIN.w / 2, 1.05 + h * .68, 1.12 + h * .68, -WIN.d + .1, -WIN.d + .03, fr); for (const x of [c - WIN.w / 2, c + WIN.w / 2 - .07]) slat(x, x + .07, 1.05, 1.05 + h, -WIN.d + .08, -WIN.d + .03, fr); if (front) { put('sill', c, 1.05, tr); if (r() < .2) stick(DECAL.tag, c + (r() - .5) * .4, .35 + r() * .2, .8); } };
      const gateBay = (X0, X1) => { const c = (X0 + X1) / 2, w = Math.min(.95, (X1 - X0) / 2 - .3), dc = pick(['#3a251a', '#22362c', '#2c3338', '#451c1a', '#54402c'].map(C)), open = r() < .3 && X1 - X0 > 2.3, side = (a, b) => { rect(wall, a, b, 0, gf, socket); }; void side;
        if (open) { const d = 7; hole(c - w - .1, c + w + .1, 0, 3.1, d, socket.clone().multiplyScalar(.55), X0, X1, 0, gf); wall.quad(pt(c - w - .1, .01), pt(c + w + .1, .01), pt(c + w + .1, .01, -d), pt(c - w - .1, .01, -d), C('#4a4845')); rect(yard, c - w - .1, c + w + .1, 0, 3.1, C('#fff'), -d + .02, [[0, 0], [1, 0], [1, 1], [0, 1]]); for (const s of [-1, 1]) { const x = c + s * (w + .06); wood.quad(pt(x, .05, -.35), pt(x, .05, -1.35), pt(x, 2.6, -1.35), pt(x, 2.6, -.35), dc); } prop('muell', c + w * .5, -3.5); return; }
        hole(c - w, c + w, .05, 3.05, .45, socket, X0, X1, 0, gf); rect(wood, c - w, c + w, .05, 2.45, dc, -.42); rect(glass, c - w, c + w, 2.45, 3.05, base, -.42, uvGlass()); slat(c - w, c + w, 2.42, 2.52, -.36, -.42, dc);
        for (const s of [-1, 1]) { const m = c + s * w / 2, e = w / 2 - .1; for (const [y1, y2] of [[.2, .95], [1.12, 2.3]]) { slat(m - e, m + e, y1, y2, -.39, -.42, dc.clone().multiplyScalar(.85)); slat(m - e + .07, m + e - .07, y1 + .07, y2 - .07, -.375, -.39, dc); } } slat(c - .03, c + .03, .05, 2.45, -.36, -.42, dc); slat(c + .06, c + .09, 1.0, 1.2, -.32, -.4, C('#8d7a4c'));
        slat(c + w + .12, c + w + .36, 1.3, 1.75, .02, 0, C('#8f8f8b')); for (let i = 0; i < 6; i++) slat(c + w + .15, c + w + .33, 1.35 + i * .06, 1.385 + i * .06, .026, .02, C('#d8d6cc')); if (r() < .75) stick(DECAL.tag, c + (r() - .5) * .5, .7 + r() * .5, .9, -.37); if (r() < .5) stick(DECAL.stick, c - w - .2, 1.2, .3); };
      const shopBay = (X0, X1, k, seat, name) => { const K = KIND[k], fc = C(pick(K.frame)), low = fc.clone().multiplyScalar(.8), clad = r() < .3 ? C(pick(['#3b3d3c', '#5b5349', '#6a6f6c', '#7b2f28', '#2f3b38', '#8c8576'])) : socket, a = X0 + .34, c = X1 - .34, w = c - a, h = Math.min(gf - .95, 3.25), id = 2000 + k * 1000 + (r() * 990 | 0), zg = -.3, zf = -.21, empty = k === 16;
        stats.shops++; hole(a, c, .05, h, .34, clad, X0, X1, 0, gf); rect(wall, a - .03, c + .03, -.02, .05, C('#77736b'), .02); wall.quad(pt(a, .05, .02), pt(c, .05, .02), pt(c, .05, -.34), pt(a, .05, -.34), C('#77736b'));
        if (empty) { rect(wood, a, c, .05, h, C('#74797a'), -.2); for (let y = .1; y < h - .1; y += .115) slat(a, c, y, y + .045, -.185, -.2, C('#82888a')); const e = Math.min(w - .1, 3.9); stick(DECAL.piece, (a + c) / 2, .35, e, -.178); if (r() < .6) for (let i = 0; i < 3; i++) stick(DECAL.poster, a + .4 + i * .5, 1.55, .42, -.176); return; }
        const dw = 1.0, dl = r() < .4 ? a + .02 : r() < .7 ? c - dw - .02 : (a + c) / 2 - dw / 2, dr = dl + dw, sill = K.id === 'supermarkt' || K.id === 'mode' ? .18 : .32 + r() * .3, tran = h - .58, hasTran = r() < .7;
        rect(glass, a, c, .05, h, fc, zg, [[id, 0], [id + .999, 0], [id + .999, 1], [id, 1]]);
        for (const [x1, x2] of [[a, dl], [dr, c]]) { const L = x2 - x1; if (L < .25) { if (L > .01) slat(x1, x2, .05, h, zf, zg, fc); continue; } slat(x1, x2, .05, sill, zf, zg, low); slat(x1, x2, sill, sill + .06, zf + .05, zg, fc); const m = L > 2.4 ? 2 : 1; for (let i = 0; i <= m; i++) { const x = x1 + (L - .06) * i / m; slat(x, x + .06, sill, h, zf, zg, fc); } }
        slat(a, c, h - .07, h, zf, zg, fc); if (hasTran) slat(a, c, tran, tran + .06, zf, zg, fc);
        for (const x of [dl, dr - .09]) slat(x, x + .09, .05, hasTran ? tran : h, zf - .02, zg, fc); slat(dl, dr, .05, .28, zf - .02, zg, low); const hx = r() < .5 ? dl + .13 : dr - .16; slat(hx, hx + .03, .85, 1.45, zf + .05, zf + .02, C('#b9bcbc'));
        // name above, words and paper on the panes
        const text = signText(name || K.word), [cw, ch] = cells, no = names.length, cols = SHEET[0] / cw | 0; if (text && (no / cols | 0) * ch + ch <= SHEET[1]) { names.push(text); const L = signLook(K, text, clad.r + clad.g + clad.b < .6), sw = Math.min(w + .3, 5), sh = Math.min(sw / 8, gf - h - .26), m = (a + c) / 2, y = h + (gf - .22 - h - sh) / 2 + .02, u = (world.sheet[0] + no % cols * cw) / 8192, v = (world.sheet[1] + (no / cols | 0) * ch) / 4096; if (L.board) slat(m - sw / 2 - .05, m + sw / 2 + .05, y - .04, y + sh + .04, .13, 0, C(L.bg)); rect(sign, m - sw / 2, m + sw / 2, y, y + sh, C(L.fg), L.board ? .136 : .03, [[u, v + ch / 4096], [u + cw / 8192, v + ch / 4096], [u + cw / 8192, v], [u, v]]); if (r() < .3) for (const e of [-.3, .3]) slat(m + e * sw, m + e * sw + .05, y + sh + .05, y + sh + .1, .5, 0, C('#1d1e1f')); }
        const pane = dl - a > c - dr ? [a, dl] : [dr, c], pm = (pane[0] + pane[1]) / 2, pw = pane[1] - pane[0], words = DECAL.word.filter(q => q.k === k); if (pw > 1) { stick(words, pm, 1.55 + r() * .4, Math.min(pw - .25, 1.9), zg + .012); if (r() < .35) stick(DECAL.poster, pane[0] + .35, sill + .15, .4, zg + .012); } if (r() < .55) stick(DECAL.stick, (dl + dr) / 2, .95 + r() * .3, .32, zg + .012); if (r() < .3) scrawl(X0, X0 + 1.2, 1);
        if (r() < .42) { const l = DECAL.flag.find(q => q.k === k); if (l) { const x = X0 + .16, y = h - .12; for (const e of [0, .05]) { const A = pt(x + e, y, .2), B = pt(x + e, y, .78), D = pt(x + e, y + .58, .78), E = pt(x + e, y + .58, .2); decal.quad(...(e ? [B, A, E, D] : [A, B, D, E]), C('#fff'), l.uv); } slat(x + .012, x + .038, y + .6, y + .63, .8, 0, C('#1d1e1f')); } }
        if (r() < K.awn) { const aw = pick(AWN), y = h + .02, z = 1.15 + r() * .4, d = .5 + r() * .15, st = r() < .3 ? 9 : 1; for (let i = 0; i < st; i++) { const x1 = a + w * i / st, x2 = a + w * (i + 1) / st, cl = i % 2 ? C('#c9c2b0') : aw; trim.quad(pt(x1, y - d, z), pt(x2, y - d, z), pt(x2, y, .14), pt(x1, y, .14), cl); trim.quad(pt(x1, y, .13), pt(x2, y, .13), pt(x2, y - d - .01, z), pt(x1, y - d - .01, z), cl.clone().multiplyScalar(.45)); rect(trim, x1, x2, y - d - .2, y - d, cl, z); } }
        // things put out on the pavement
        const om = (dl + dr) / 2, sd = om > (a + c) / 2 ? -1 : 1; if (!empty) { const o = pt((a + c) / 2, 0, 0), e = pt((a + c) / 2, 0, 1), L = ({ bar: [1, .5, .26], cafe: [1, .66, .36], restaurant: [1, .62, .34], imbiss: [1, .82, .6] })[K.id] ?? [1, .84, .64]; glowing.push([o.x, -o.z, e.x - o.x, o.z - e.z, w, ...L]); } if (/spaeti|supermarkt/.test(K.id)) prop('kisten', pm, .45); if (K.id === 'blumen') { prop('eimerblumen', pm, .5); prop('eimerblumen', pm + .9, .55); } if (K.id === 'mode' && r() < .7) prop('stange', pm, .75); if (K.id === 'rad') for (let i = 0; i < 3; i++) prop('rad', pm - .7 + i * .7, 1); if (K.id === 'cafe' && pw > 1.6) prop('bank', pm, .42);
        if (/cafe|restaurant|imbiss|baecker|bar/.test(K.id)) { if (r() < .7) { const u = om + sd * .95, z = 1.9 + r() * .5, l = DECAL.board[r() * DECAL.board.length | 0]; if (l && !q.built(pt(u, 0, z).x, -pt(u, 0, z).z)) for (const e of [1, -1]) decal.quad(pt(u - .3 * e, .02, z + e * .22), pt(u + .3 * e, .02, z + e * .22), pt(u + .3 * e, .84, z + e * .02), pt(u - .3 * e, .84, z + e * .02), C('#fff'), l.uv); } if (seat || r() < .2) for (let x = a + .75; x < c - .5; x += 1.62) if (Math.abs(x - om) > .95) prop('tisch', x, 1.25); } };
      if (front && gf >= 3.2 && W > 3) {
        const gw = W > 8 ? 2.7 : 0, rest = W - gw, nu = Math.max(1, list.length, Math.round(rest / 4.9)), uw = rest / nu, gi = gw ? Math.round(nu / 2) : -1; let x = 0; const at = []; list.forEach(([u, s], k) => { at[Math.max(k ? at.length : 0, Math.min(nu - list.length + k, Math.floor((u / W + .5) * nu)))] = s; });
        for (let i = 0; i <= nu; i++) { if (i === gi) { gateBay(x, x + gw); x += gw; } if (i === nu) break; const s = at[i]; if (s) shopBay(x, x + uw, s.k, s.seat, s.name); else if (busy && r() < .05) shopBay(x, x + uw, 16); else { const m = Math.max(1, Math.round(uw / 2.5)); for (let j = 0; j < m; j++) home(x + uw * j / m, x + uw * (j + 1) / m); if (r() < .3) { const u = x + uw / 2, k = 1 + (r() * 3 | 0); for (let j = 0; j < k; j++) stick(DECAL.poster, u + (j - (k - 1) / 2) * .44, 1.1 + r() * .1, .42); } } x += uw; }
      } else { for (let i = 0; i < nb; i++) home(i * bw, i * bw + bw); if (!front && r() < .3) scrawl(0, W, 2); }

      // mouldings
      if (front && (style === 'stuck' || style === 'saniert')) {
        bar(0, W, gf - .2, gf - .06, .16, tr); bar(0, W, gf - .06, gf + .03, .26, tr);
        if (nf > 2) { const y = gf + (nf - 1) * fh; bar(0, W, y - .08, y + .04, .14, tr); }
        bar(0, W, H - .62, H - .44, .14, tr); bar(0, W, H - .3, H - .16, .42, tr); bar(0, W, H - .16, H, .56, tr);
        if (style === 'stuck') for (let x = .3; x < W - .1; x += .62) bar(x - .09, x + .09, H - .46, H - .3, .38, tr);
        if (false) for (let y = .55; y < gf - .4; y += .52) for (let i = 0; i <= nb; i++) { const a = i === 0 ? 0 : i * bw - (bw - WIN.w) / 2 + .2, c = i === nb ? W : i * bw + (bw - WIN.w) / 2 - .2; if (c - a > .1) bar(a, c, y, y + .44, .045, socket, wall); }
      } else if (front) { bar(0, W, H - .16, H, .3, C('#77736c')); bar(.12, .24, .2, H - .1, .13, C('#7b7f80')); }
    }
  }

  // roofs and balconies are lived on: chimneys, skylights, aerials, flower boxes, sunshades
  const r = rng('dach' + (world.key ?? '')), up = new THREE.Vector3(0, 1, 0), on = { schlot: [], luke: [], antenne: [], kasten: [], schirm: [] }, Q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (const b of world.buildings) if (b.h > 9) for (const [ring] of b.roofs) { if (ring.length < 3) continue; const v = ring.map(p => new THREE.Vector3(p[0], p[2], -p[1])), n = new THREE.Vector3(); for (let i = 0; i < v.length; i++) { const a = v[i], c = v[(i + 1) % v.length]; n.x += (a.y - c.y) * (a.z + c.z); n.y += (a.z - c.z) * (a.x + c.x); n.z += (a.x - c.x) * (a.y + c.y); } const area = n.length() / 2; if (area < 25) continue; n.normalize(); if (n.y < 0) n.negate(); if (n.y < .3) continue;
      const inside = () => { for (let k = 0; k < 12; k++) { const a = v[r() * v.length | 0], c = v[r() * v.length | 0], d = v[r() * v.length | 0], s = r(), t = r() * (1 - s), p = a.clone().multiplyScalar(1 - s - t).addScaledVector(c, s).addScaledVector(d, t); let ok = false; for (let i = 0, j = v.length - 1; i < v.length; j = i++) { if ((v[i].z > p.z) !== (v[j].z > p.z) && p.x < (v[j].x - v[i].x) * (p.z - v[i].z) / (v[j].z - v[i].z) + v[i].x) ok = !ok; } const rim = Math.min(...v.map((q, i) => { const w = v[(i + 1) % v.length], dx = w.x - q.x, dz = w.z - q.z, l = dx * dx + dz * dz || 1, f = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / l)); return Math.hypot(p.x - q.x - dx * f, p.z - q.z - dz * f); })); if (ok && rim > .8) return p; } return null; };
      const m = Math.min(4, Math.ceil(area / 110)); for (let i = 0; i < m; i++) { const p = inside(); if (p) on.schlot.push({ m: new THREE.Matrix4().compose(p, Q.setFromAxisAngle(up, Math.round(r() * 2) * .8), one) }); } if (r() < .5) { const p = inside(); if (p) on.antenne.push({ m: new THREE.Matrix4().compose(p, Q.setFromAxisAngle(up, .6 + r() * .4), one) }); }
      if (n.y < .97) for (let i = 0; i < Math.min(6, area / 45); i++) { const p = inside(); if (!p) continue; const x = new THREE.Vector3().crossVectors(up, n).normalize(), y = new THREE.Vector3().crossVectors(n, x); on.luke.push({ m: new THREE.Matrix4().makeBasis(x, y, n).setPosition(p) }); } }
    for (const [x] of inst.rail) { const q = r(); if (q < .42) on.kasten.push({ m: x.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1, 1.03)), c: new THREE.Color().setHSL([.98, .03, .12, .88, .3][r() * 5 | 0], .55, .32 + r() * .2) }); else if (q < .48) on.schirm.push({ m: x.clone().multiply(new THREE.Matrix4().makeTranslation((r() - .5) * .9, 0, .55)), c: C(pick2(r, ['#b9ab90', '#7a2f28', '#3f5f4c', '#c9a24a', '#d9d4c6'])) }); }
  return { names, sheet: names.length ? drawNames(names, cells) : null, soups: { wall, trim, roof, glass, wood, sign, decal, yard }, photos, inst: { ...inst, ...on }, stats, props, glow: glowing, solid };
}

export function houseMats(sheet) {
  const decalTex = decalAtlas();
  // ---- materials ----
  const vc = attribute('color', 'vec3'), wp = positionWorld, noise = (s, o = 4) => mx_fractal_noise_float(wp.mul(s), o);
  const wallMat = new THREE.MeshStandardNodeMaterial({ roughness: .93, side: THREE.DoubleSide });
  const streak = mx_fractal_noise_float(vec3(wp.x.mul(1.7), wp.y.mul(.16), wp.z.mul(1.7)), 4);
  const wuv = vec2(wp.x.mul(normalGeometry.z).sub(wp.z.mul(normalGeometry.x)), wp.y);
  const grain = texture(tex('render_c'), wuv.div(2.7)).r.mul(.6).add(texture(tex('plaster_c'), wuv.div(1.3)).r.mul(.4));
  wallMat.colorNode = vc.mul(grain.mul(1.15)).mul(float(.94).add(noise(.35).mul(.2)).add(streak.mul(.22)).add(noise(2.2).mul(.08)));
  wallMat.normalNode = normalMap(texture(tex('render_n'), wuv.div(2.7)).mul(.6).add(texture(tex('plaster_n'), wuv.div(1.3)).mul(.4)), vec2(.9));
  const trimMat = new THREE.MeshStandardNodeMaterial({ roughness: .85, side: THREE.DoubleSide }); trimMat.colorNode = vc.mul(float(.95).add(noise(1.2).mul(.16)).add(noise(20, 2).mul(.05)));
  const roofMat = new THREE.MeshStandardNodeMaterial({ roughness: .8, side: THREE.DoubleSide });
  const t = uv().mul(vec2(4.2, 3)), row = floor(t.y), tile = fract(vec2(t.x.add(row.mul(.5)), t.y));
  roofMat.colorNode = vc.mul(float(.72).add(smoothstep(0, .25, tile.y).mul(.3))).mul(float(.94).add(noise(1.1).mul(.3)).add(fract(sin(floor(t.x.add(row.mul(.5))).mod(257).mul(12.98).add(row.mod(263).mul(78.2))).mul(43758.5)).mul(.12)));
  const glassMat = new THREE.MeshStandardNodeMaterial({ roughness: .06, metalness: 0, envMapIntensity: 2.4 });
  const id = floor(uv().x), gu = vec2(fract(uv().x), uv().y), h1 = fract(sin(id.mul(12.9898)).mul(43758.5)), h2 = fract(sin(id.mul(78.233)).mul(12543.1));
  const open = mix(float(.12), float(.42), h2), curtain = step(h1, .62).mul(smoothstep(open.add(.02), open, gu.x).add(smoothstep(open.oneMinus().sub(.02), open.oneMinus(), gu.x)).clamp(0, 1)).mul(float(.78).add(sin(gu.x.mul(95)).mul(.16)));
  const blind = step(.8, h1).mul(step(mix(float(.35), float(.9), h2), gu.y)).mul(float(.8).add(step(.5, fract(gu.y.mul(26))).mul(.12)));
  // A real little room behind every pane: follow the view ray to the wall, floor, ceiling or back of a box.
  const shop = step(1500, id), paneW = vc.x.mul(10).max(.1), paneH = vc.y.mul(10).max(.1), ray = normalize(wp.sub(cameraPosition)), into = ray.dot(normalWorld).abs().max(.03);
  const slope = vec2(ray.dot(vec3(normalWorld.z, 0, normalWorld.x.negate())).div(paneW), ray.y.div(paneH)).div(into); // movement in pane units per metre of depth
  const lo = mix(vec2(-.7, -.42), vec2(-.12, -.12), shop), hi = mix(vec2(1.7, 1.3), vec2(1.12, 1.12), shop), deep = mix(float(3.4), float(4.6), shop);
  const wallT = mix(lo, hi, step(0, slope)).sub(gu).div(slope.abs().max(1e-4).mul(sgn(slope).add(.0001))), z = min(min(wallT.x, wallT.y), deep).max(0), hit = gu.add(slope.mul(z)), isBack = step(deep.sub(.01), z), isSide = step(wallT.x, wallT.y).mul(isBack.oneMinus()), up01 = step(.5, hit.y), rel = hit.sub(lo).div(hi.sub(lo));
  const tab = interiorTable(), ku = floor(id.sub(2000).div(1000)).add(.5).div(18).clamp(0, 1), t0 = texture(tab, vec2(ku, .25)), t1 = texture(tab, vec2(ku, .75));
  const h3 = fract(sin(id.mul(39.42)).mul(9341.7)), h4 = fract(sin(id.mul(11.13)).mul(6151.3)), along = mix(rel.x, z.div(deep), isSide);
  const goods = vec2(along.mul(mix(float(9), float(60), h3)), rel.y.mul(6.5)), gc = floor(goods), gf2 = fract(goods), gh = fract(sin(gc.x.mul(12.7).add(gc.y.mul(71.3)).add(id)).mul(4375.85)), item = step(gf2.y, gh.mul(.5).add(.38)).mul(step(.08, gf2.x)).mul(step(gf2.x, .92)).mul(step(.12, gh)).mul(step(rel.y, .8));
  const goodsCol = mix(mix(vec3(.62, .5, .34), vec3(.5, .16, .1), step(.45, gh)), mix(vec3(.16, .3, .3), vec3(.75, .7, .6), step(.85, gh)), step(.68, gh)), shelfCol = mix(vec3(.2, .13, .08), mix(goodsCol, vec3(.72, .7, .66).mul(gh.mul(.6).add(.5)), t1.w.mul(.7).mul(shop)), item).mul(gf2.y.mul(-.35).add(1));
  const picture = step(.3, rel.x).mul(step(rel.x, .52)).mul(step(.5, rel.y)).mul(step(rel.y, .74)).mul(isBack), plaster = mix(mix(mix(vec3(.62, .56, .46), vec3(.3, .42, .42), step(.6, h3)), vec3(.55, .3, .2), step(.86, h3)), t1.xyz.mul(.5), shop);
  const floorC = vec3(.3, .2, .12).mul(step(.06, fract(hit.x.mul(6))).mul(.3).add(.7)), lampSpot = smoothstep(.34, .0, vec2(hit.x.sub(.5).mul(.8), z.div(deep).sub(.5)).length()), ceil = vec3(.7, .67, .6).add(lampSpot.mul(3));
  const vert = mix(mix(plaster, mix(vec3(.5, .2, .12), vec3(.15, .25, .35), h4), picture), shelfCol, max(shop.mul(max(step(h3, t0.x).mul(isBack), step(h4, t0.y).mul(isSide))).mul(step(rel.y, mix(float(.55), float(.86), h4))), shop.oneMinus().mul(step(.72, h4)).mul(isBack))), surf = mix(mix(floorC, ceil, up01), vert, max(isBack, isSide)), frost = shop.mul(step(gu.y, t0.w));
  // goods in the window: a cut-out sheet .55 m behind the pane, one drawing per kind of shop
  const kn = floor(id.sub(2000).div(1000)).clamp(0, 17), dh = gu.add(slope.mul(.55)), shopW = paneW, dx01 = dh.x.mul(shopW.div(5.2)).add(h4.mul(.6)), dy01 = dh.y.mul(paneH).sub(.32).div(1.9), dIn = step(.002, dy01).mul(step(dy01, .995)).mul(step(0, dh.x)).mul(step(dh.x, 1)).mul(shop);
  const show = texture(displayAtlas(), vec2(fract(dx01).mul(.992).add(.004).add(kn.mod(2)).mul(.5), float(1).sub(floor(kn.div(2)).add(1).div(9)).add(dy01.clamp(.004, .99).div(9)))).level(0), shown = show.a.mul(dIn);
  const lampOn = max(shop, step(mix(float(.72), float(.52), night), h2)), light = mix(float(1).div(z.mul(.75).add(1)).mul(.3).mul(night.oneMinus()), float(.85).sub(z.mul(.06)).mul(mix(float(1), t0.z, shop)), lampOn), cover = max(max(curtain, blind).mul(shop.oneMinus()), frost);
  const cloth = mix(vec3(.62, .58, .5), vec3(.5, .48, .42), blind);
  glassMat.colorNode = mix(vec3(.012), cloth.mul(mix(float(.95), curtain.mul(.4).add(.6), step(.01, curtain))), cover);
  glassMat.emissiveNode = mix(mix(surf.mul(light), show.rgb.mul(light.mul(.55).add(.3)), shown).mul(mix(vec3(.8, .9, 1), vec3(1, .78, .5), lampOn)), cloth.mul(vec3(1, .62, .3)).mul(night).mul(lampOn).mul(shop.oneMinus()).mul(.55), cover).mul(mix(float(.26), float(.3), shop)).mul(night.mul(mix(h3.mul(1.8).add(.4), float(2.9), shop)).add(1)).mul(mix(vec3(1), vec3(1.08, .92, .7), night));
  const woodMat = new THREE.MeshStandardNodeMaterial({ roughness: .5, side: THREE.DoubleSide }); woodMat.colorNode = mix(vec3(vc.dot(vec3(.3, .55, .15))), vc, .72).mul(.8).mul(float(.93).add(noise(5).mul(.16)));
  const signMat = new THREE.MeshStandardNodeMaterial({ roughness: .5, alphaTest: .42 }), su = uv(), step4 = fwidth(su).mul(.25), tap = (x, y) => texture(sheet, su.add(step4.mul(vec2(x, y)))).r; signMat.opacityNode = tap(-1, -1).add(tap(1, -1)).add(tap(-1, 1)).add(tap(1, 1)).mul(.25); signMat.colorNode = vc; signMat.emissiveNode = vc.add(.12).mul(night).mul(.9); const decalMat = new THREE.MeshStandardNodeMaterial({ roughness: .75, map: decalTex, alphaTest: .4 });
  const yardMat = new THREE.MeshBasicNodeMaterial(), yv = uv(), leafy = mx_fractal_noise_float(vec3(yv.x.mul(9), yv.y.mul(11), 3), 3); yardMat.colorNode = mix(mix(vec3(.62, .55, .42), vec3(.05, .07, .09), step(.55, yv.y).mul(step(yv.y, .85)).mul(step(.25, fract(yv.x.mul(3)))).mul(step(fract(yv.x.mul(3)), .7))), mix(vec3(.07, .12, .03), vec3(.3, .32, .08), leafy.add(.5).clamp(0, 1)), smoothstep(.42, .3, yv.y.add(leafy.mul(.25)))).mul(.8).mul(night.mul(-.96).add(1));

  const partMat = new THREE.MeshStandardNodeMaterial({ roughness: .72 }), iron = new THREE.MeshStandardNodeMaterial({ roughness: .45, metalness: .3 });
  const all = { wall: wallMat, trim: trimMat, roof: roofMat, glass: glassMat, wood: woodMat, sign: signMat, decal: decalMat, yard: yardMat, part: partMat, iron }; for (const k in all) isStill(all[k]); return all;
}
// chimneys, skylights, aerials, flower boxes and sunshades
export function roofKits() {
  const r = rng('dach');
    const K = { schlot: new Kit(.6).box(.62, 2.2, 1.5, 0, .2, 0, '#7a4636').box(.72, .1, 1.6, 0, 1.3, 0, '#5d5751').tube(new THREE.Vector3(0, 1.3, -.4), new THREE.Vector3(0, 1.75, -.4), .12, '#8d5a44').tube(new THREE.Vector3(0, 1.3, .1), new THREE.Vector3(0, 1.75, .1), .12, '#8d5a44').done(), luke: new Kit(.6).box(.95, 1.35, .14, 0, 0, .04, '#4b4e50').box(.76, 1.14, .16, 0, 0, .045, '#2f3e4a').done(), antenne: new Kit(.5).tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.6, 0), .025, '#8d9092').box(1.3, .02, .02, 0, 2.4, 0, '#8d9092').box(.02, .02, .6, -.4, 2.4, 0, '#8d9092').box(.02, .02, .5, 0, 2.4, 0, '#8d9092').box(.02, .02, .4, .4, 2.4, 0, '#8d9092').done() };
    const box = new Kit(.6).box(1.5, .17, .2, 0, 0, 0, '#5d4634'); for (let i = 0; i < 26; i++) box.ball(-.7 + i * .056, .13 + r() * .1, (r() - .5) * .16, .05 + r() * .03, '#3d5a2a', 1.2, 1, 1); const bloom = new Kit(.6); for (let i = 0; i < 22; i++) bloom.ball((r() - .5) * 1.4, .18 + r() * .12, (r() - .35) * .2, .032, '#fff'); const pole = new Kit(.6).tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.05, 0), .02, '#d8d8d4').done(), shade = new Kit(.6).lathe([[1.0, 1.72], [.55, 1.93], [.02, 2.06]], '#fff', 0, 0, 0, 8).done();
  return { ...K, kasten: [box.done(), bloom.done()], schirm: [pole, shade] };
}
// Wall and roof colour of a house, the same near and far.
export function houseLook(b) { const r = rng(b.id); r(); const c = PLASTER[r() * PLASTER.length | 0].clone().multiplyScalar(.82 + r() * .24), d = ROOF[hash(b.id) * ROOF.length | 0]; return { wall: [c.r, c.g, c.b], roof: [d.r, d.g, d.b] }; }
