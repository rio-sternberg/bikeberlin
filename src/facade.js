import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, color, float, fract, floor, mix, mx_fractal_noise_float, normalMap, normalGeometry, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3, bumpMap, dFdx, dFdy, sign as sgn, normalize, cameraPosition, normalWorld, min, max } from 'three/tsl';
import { newell, v3 } from './geo.js';
import { tex } from './tex.js';
import { isStill } from './kit.js';

export const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; return (Math.imul(h, 2246822519) >>> 0) / 4294967296; };
export function rng(seed) { let a = hash(seed) * 4294967296 | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const C = c => new THREE.Color(c);

// ---- quads and small parts -------------------------------------------------
class Quads {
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
    frame: join(frame), sill: join(sill), surround: join(surround),
    flat: join([box(w + .62, .09, .26, 0, h + .3, .1), box(w + .5, .1, .16, 0, h + .22, .06), box(.13, .3, .18, -w / 2 - .12, h + .08, .06), box(.13, .3, .18, w / 2 + .12, h + .08, .06)]),
    gable: join([box(w + .62, .08, .26, 0, h + .28, .1), wedge(w + .66, .4, .2, h + .32), wedge(w + .3, .24, .25, h + .35)]),
    slab: join([box(2.06, .17, 1.05, 0, -.08, .5), box(.16, .42, .6, -.72, -.36, .28), box(.16, .42, .6, .72, -.36, .28)]),
    rail: join(rail),
  };
}

// ---- shop signs, all names invented -----------------------------------------
const NAMES = ['Späti Morgenrot', 'Café Lindenhof', 'Bäckerei Wuttke', 'Salon Zickzack', 'Falafel Zahra', 'Blumen Marlene', 'Buchladen Eule', 'Radwerk 27', 'Bar Nachtfalter', 'Trattoria Olmo',
  'Optik Klarblick', 'Plattenkiste', 'Eis & Ernst', 'Kiezapotheke', 'Spielwaren Purzel', 'Phở Hoa Mai', 'Zweite Liebe', 'Weinhandel Rebe', 'Kaffee Kranich', 'Döner Doppelstern', 'Nähstube Faden', 'Bio Bohne', 'Tabak Tietze', 'Galerie Leerstand'];
const SIGN = [['#1c1c1e', '#f4e9cf'], ['#f1ece0', '#24382f'], ['#7c1f24', '#f7e7c6'], ['#1f4a43', '#f3e6c8'], ['#e2b530', '#20201e'], ['#24375c', '#ffffff'], ['#c9472f', '#fff4e2'], ['#dfe3e2', '#a02d2a']];
function signAtlas() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 1536; const g = c.getContext('2d');
  NAMES.forEach((n, i) => {
    const x = i % 2 * 1024, y = (i / 2 | 0) * 128, [bg, fg] = SIGN[i * 5 % SIGN.length];
    g.fillStyle = bg; g.fillRect(x, y, 1024, 128); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${['700', '600 italic', '800', '500'][i % 4].split(' ').reverse().join(' ')} 74px ${['Futura, sans-serif', 'Georgia, serif', '"Helvetica Neue", sans-serif', '"Gill Sans", sans-serif'][i % 4]}`;
    g.fillText(n, x + 512, y + 68, 940);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---- which walls face a street ----------------------------------------------
const inside = (x, y, r) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) k = !k; return k; };
export function makeQueries(world) {
  const cell = 12, grid = new Map(), key = (x, y) => (x / cell | 0) * 4096 + (y / cell | 0), off = 1000;
  for (const b of world.buildings) for (const r of b.roofs) {
    const xs = r[0].map(p => p[0]), ys = r[0].map(p => p[1]);
    for (let x = Math.floor((Math.min(...xs) + off) / cell); x <= (Math.max(...xs) + off) / cell; x++) for (let y = Math.floor((Math.min(...ys) + off) / cell); y <= (Math.max(...ys) + off) / cell; y++) {
      const k = x * 4096 + y; grid.has(k) || grid.set(k, []); grid.get(k).push([r[0], b]);
    }
  }
  const built = (x, y) => { for (const [r, b] of grid.get(key(x + off, y + off)) ?? []) if (inside(x, y, r)) return b; return null; };
  const seg = [];
  for (const w of world.ways) if (['primary', 'secondary', 'tertiary', 'residential'].includes(w.t.highway) || w.t.railway === 'tram')
    for (let i = 1; i < w.p.length; i++) seg.push([w.p[i - 1], w.p[i], w.t]);
  const street = (x, y) => { let best = [1e9]; for (const [a, b, t] of seg) { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), px = a[0] + k * dx, py = a[1] + k * dy, d = Math.hypot(px - x, py - y); if (d < best[0]) best = [d, px, py, t]; } return best; };
  const facing = (x, y) => { const [d, px, py, t] = street(x, y); if (d > 26) return null; for (let s = .1; s < .95; s += .12) if (built(x + (px - x) * s, y + (py - y) * s)) return null; return t; };
  return { built, street, facing };
}

// ---- the city's houses -------------------------------------------------------
const PLASTER = ['#d9c08e', '#d2b183', '#c9beaa', '#cf9f7c', '#b9b5a4', '#e0d2b4', '#a9b0a4', '#c98f74', '#d8cdbb', '#b7a27f', '#c4b9b0', '#aab3b8'].map(C);
const TRIM = ['#efe6d2', '#e6dcc8', '#f1ece1', '#d9cfbd'].map(C), FRAME = ['#f2efe6', '#eee9dc', '#4a3426', '#39443d'].map(C);
const ROOF = ['#7d4636', '#6b4034', '#565250', '#84503c', '#4d4b4b'].map(C), AWN = ['#8e2b26', '#2f5a48', '#d3a640', '#2c4468', '#d9d2c2', '#3a3a3a'].map(C);

export function buildHouses(world, ground, scene) {
  const q = makeQueries(world), P = parts(), wall = new Quads(), trim = new Quads(), roof = new Quads(), glass = new Quads(), sign = new Quads(), wood = new Quads();
  const inst = Object.fromEntries(Object.keys(P).map(k => [k, []]));
  const M = new THREE.Matrix4(), stats = { street: 0, yard: 0, plain: 0, windows: 0, shops: 0 };

  const flat = (soup, ring, col, n = newell(ring)) => { // any polygon, as degenerate quads
    const u = Math.abs(n.y) > .98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u);
    const f = ring.map(p => new THREE.Vector2(p.dot(u), p.dot(v)));
    if (f.length < 3) return;
    for (const t of THREE.ShapeUtils.triangulateShape(f, [])) {
      const [a, b, c] = t, s = (f[b].x - f[a].x) * (f[c].y - f[a].y) - (f[b].y - f[a].y) * (f[c].x - f[a].x) > 0 ? [a, b, c] : [a, c, b], k = soup.p.length / 3;
      for (const i of s) { soup.p.push(ring[i].x, ring[i].y, ring[i].z); soup.n.push(n.x, n.y, n.z); soup.u.push(f[i].x, f[i].y); soup.c.push(col.r, col.g, col.b); }
      soup.i.push(k, k + 1, k + 2);
    }
  };
  const clipAbove = (ring, y) => { const o = []; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if (a.y >= y) o.push(a); if ((a.y > y) !== (b.y > y) && a.y !== y && b.y !== y) o.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y))); }); return o; };

  for (const b of world.buildings) {
    const r = rng(b.id), pick = l => l[r() * l.length | 0];
    const old = ['1010', '1120', '1110'].includes(b.fn), roll = r();
    const style = !old || b.h < 9 ? (roll < .5 ? 'neu' : 'glatt') : roll < .5 ? 'stuck' : roll < .72 ? 'saniert' : roll < .92 ? 'glatt' : 'ddr';
    const base = pick(PLASTER).clone().multiplyScalar(.82 + r() * .24), tr = pick(TRIM), fr = style === 'neu' ? C('#3b3f42') : pick(FRAME), socket = base.clone().multiplyScalar(.72), awn = pick(AWN);
    const gfH = style === 'neu' || style === 'ddr' ? 3.6 : 4.3, bayW = style === 'neu' ? 3 : style === 'ddr' ? 3.2 : 2.45 + r() * .3, pedi = pick(['gable', 'flat', 'mixed']);
    for (const [ring] of b.roofs) flat(roof, ring.map(v3), pick([ROOF[hash(b.id) * ROOF.length | 0]]));

    for (const [raw] of b.walls) {
      const ring = raw.map(v3); let n = newell(ring); if (Math.abs(n.y) > .3) { flat(wall, ring, base, n); continue; }
      const U = new THREE.Vector3(0, 1, 0).cross(n).normalize(), us = ring.map(p => p.dot(U)), u0 = Math.min(...us), W = Math.max(...us) - u0;
      const y0 = Math.min(...ring.map(p => p.y)), at = u => Math.max(...ring.filter((_, i) => Math.abs(us[i] - u) < .05).map(p => p.y));
      const top = Math.min(at(u0), at(u0 + W)), H = top - y0, mid = U.clone().multiplyScalar(u0 + W / 2).addScaledVector(n, ring[0].dot(n));
      const ox = mid.x + n.x * .8, oy = -(mid.z + n.z * .8), hit = q.built(ox, oy), free = !hit;
      if (W < 1.9 || H < 5 || !free) { flat(wall, ring, base, n); stats.plain++; continue; }
      const way = q.facing(mid.x + n.x * 3, -(mid.z + n.z * 3)), front = !!way; stats[front ? 'street' : 'yard']++;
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
      const gf = Math.min(gfH, H * .4), nb = Math.max(1, Math.round(W / bayW)), bw = W / nb, topBand = style === 'stuck' ? 1 : .5;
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
      const units = busy && W > 3.2 ? Math.max(1, Math.round(W / 4.6)) : 0;
      if (units) for (let i = 0; i < units; i++) {
        const uw = W / units, a = i * uw + .42, c = (i + 1) * uw - .42, h = gf - 1.05, name = r() * NAMES.length | 0, sx = name % 2 * .5, sy = 1 - ((name / 2 | 0) + 1) / 12, face = pick(SIGN.map(s => C(s[0])));
        hole(a, c, .28, h, .32, socket, i * uw, (i + 1) * uw, 0, gf); rect(glass, a, c, .28, h, face, -.28, uvGlass().map(([x, y]) => [x + 2000, y]));
        const dx = c - 1.05; for (const x of [a, dx - .05, c - .08, a + (dx - a) / 2 - .03]) bar(x, x + .07, .28, h, -.2, face, wood); bar(a, c, h - .55, h - .48, -.2, face, wood); bar(a, dx, .28, .62, -.2, face, wood);
        bar(a - .12, c + .12, h + .06, h + .74, .1, face, wood); rect(sign, a - .1, c + .1, h + .08, h + .72, C('#fff'), .115, [[sx, sy], [sx + .5, sy], [sx + .5, sy + 1 / 12], [sx, sy + 1 / 12]]); stats.shops++;
        if (r() < .42) { const y = h + .02, z = 1.35, d = .62; trim.quad(pt(a, y - d, z), pt(c, y - d, z), pt(c, y, .12), pt(a, y, .12), awn); trim.quad(pt(a, y, .11), pt(c, y, .11), pt(c, y - d - .01, z), pt(a, y - d - .01, z), awn.clone().multiplyScalar(.5)); rect(trim, a, c, y - d - .22, y - d, awn, z); }
      } else {
        const gate = front && nb > 2 ? nb / 2 | 0 : -1;
        for (let i = 0; i < nb; i++) {
          const X0 = i * bw, X1 = X0 + bw, c = (X0 + X1) / 2;
          if (narrow || gf < 2.9) { rect(wall, X0, X1, 0, gf, socket); continue; }
          if (i === gate) { hole(c - .85, c + .85, .05, 3.05, .45, socket, X0, X1, 0, gf); const dc = pick(['#4a2f22', '#2c4a3c', '#38424c', '#5a2620'].map(C)); rect(wood, c - .85, c + .85, .05, 2.45, dc, -.42); rect(glass, c - .85, c + .85, 2.45, 3.05, base, -.42, uvGlass()); for (const s of [-1, 1]) for (const y of [.3, 1.35]) bar(c + s * .43 - .3, c + s * .43 + .3, y, y + .85, -.38, dc, wood); bar(c - .03, c + .03, .05, 2.45, -.36, dc, wood); if (style !== 'glatt') put('surround', c, .95, tr); continue; }
          const h = Math.min(1.75, gf - 1.6); hole(c - WIN.w / 2, c + WIN.w / 2, 1.05, 1.05 + h, WIN.d, socket, X0, X1, 0, gf); rect(glass, c - WIN.w / 2, c + WIN.w / 2, 1.05, 1.05 + h, base, -WIN.d + .03, uvGlass());
          bar(c - .04, c + .04, 1.05, 1.05 + h, -WIN.d + .09, fr, wood); bar(c - WIN.w / 2, c + WIN.w / 2, 1.05 + h * .68, 1.12 + h * .68, -WIN.d + .09, fr, wood); if (front) put('sill', c, 1.05, tr);
        }
      }

      // mouldings
      if (front && (style === 'stuck' || style === 'saniert')) {
        bar(0, W, gf - .2, gf - .06, .16, tr); bar(0, W, gf - .06, gf + .03, .26, tr);
        if (nf > 2) { const y = gf + (nf - 1) * fh; bar(0, W, y - .08, y + .04, .14, tr); }
        bar(0, W, H - .62, H - .44, .14, tr); bar(0, W, H - .3, H - .16, .42, tr); bar(0, W, H - .16, H, .56, tr);
        if (style === 'stuck') for (let x = .3; x < W - .1; x += .62) bar(x - .09, x + .09, H - .46, H - .3, .38, tr);
        if (!units) for (let y = .55; y < gf - .4; y += .52) for (let i = 0; i <= nb; i++) { const a = i === 0 ? 0 : i * bw - (bw - WIN.w) / 2 + .2, c = i === nb ? W : i * bw + (bw - WIN.w) / 2 - .2; if (c - a > .1) bar(a, c, y, y + .44, .045, socket, wall); }
      } else if (front) { bar(0, W, H - .16, H, .3, C('#77736c')); bar(.12, .24, .2, H - .1, .13, C('#7b7f80')); }
    }
  }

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
  roofMat.colorNode = vc.mul(float(.72).add(smoothstep(0, .25, tile.y).mul(.3))).mul(float(.94).add(noise(1.1).mul(.3)).add(fract(sin(floor(t.x.add(row.mul(.5))).mul(12.98).add(row.mul(78.2))).mul(43758.5)).mul(.12)));
  const glassMat = new THREE.MeshStandardNodeMaterial({ roughness: .06, metalness: 0, envMapIntensity: 2.4 });
  const id = floor(uv().x), gu = vec2(fract(uv().x), uv().y), h1 = fract(sin(id.mul(12.9898)).mul(43758.5)), h2 = fract(sin(id.mul(78.233)).mul(12543.1));
  const open = mix(float(.12), float(.42), h2), curtain = step(h1, .62).mul(smoothstep(open.add(.02), open, gu.x).add(smoothstep(open.oneMinus().sub(.02), open.oneMinus(), gu.x)).clamp(0, 1)).mul(float(.78).add(sin(gu.x.mul(95)).mul(.16)));
  const blind = step(.8, h1).mul(step(mix(float(.35), float(.9), h2), gu.y)).mul(float(.8).add(step(.5, fract(gu.y.mul(26))).mul(.12)));
  // A real little room behind every pane: follow the view ray to the wall, floor, ceiling or back of a box.
  const shop = step(1500, id), px = dFdx(wp), py = dFdy(wp), ux = dFdx(uv()), uy = dFdy(uv()), det = ux.x.mul(uy.y).sub(uy.x.mul(ux.y)), inv = det.abs().max(1e-9).reciprocal().mul(sgn(det));
  const du = px.mul(uy.y).sub(py.mul(ux.y)).mul(inv), dv = py.mul(ux.x).sub(px.mul(uy.x)).mul(inv), ray = normalize(wp.sub(cameraPosition)), into = ray.dot(normalWorld).abs().max(.03);
  const slope = vec2(ray.dot(du).div(du.dot(du).max(1e-4)), ray.dot(dv).div(dv.dot(dv).max(1e-4))).div(into); // movement in pane units per metre of depth
  const lo = mix(vec2(-.7, -.42), vec2(-.12, -.12), shop), hi = mix(vec2(1.7, 1.3), vec2(1.12, 1.12), shop), deep = mix(float(3.4), float(4.6), shop);
  const wallT = mix(lo, hi, step(0, slope)).sub(gu).div(slope.abs().max(1e-4).mul(sgn(slope).add(.0001))), z = min(min(wallT.x, wallT.y), deep).max(0), hit = gu.add(slope.mul(z)), isBack = step(deep.sub(.01), z), isSide = step(wallT.x, wallT.y).mul(isBack.oneMinus()), up01 = step(.5, hit.y), rel = hit.sub(lo).div(hi.sub(lo));
  const h3 = fract(sin(id.mul(39.42)).mul(9341.7)), h4 = fract(sin(id.mul(11.13)).mul(6151.3)), along = mix(rel.x, z.div(deep), isSide);
  const goods = vec2(along.mul(mix(float(9), float(60), h3)), rel.y.mul(6.5)), gc = floor(goods), gf2 = fract(goods), gh = fract(sin(gc.x.mul(12.7).add(gc.y.mul(71.3)).add(id)).mul(4375.85)), item = step(gf2.y, gh.mul(.5).add(.38)).mul(step(.08, gf2.x)).mul(step(gf2.x, .92)).mul(step(.12, gh)).mul(step(rel.y, .8));
  const goodsCol = mix(mix(vec3(.62, .5, .34), vec3(.5, .16, .1), step(.45, gh)), mix(vec3(.16, .3, .3), vec3(.75, .7, .6), step(.85, gh)), step(.68, gh)), shelfCol = mix(vec3(.2, .13, .08), goodsCol, item).mul(gf2.y.mul(-.35).add(1));
  const picture = step(.3, rel.x).mul(step(rel.x, .52)).mul(step(.5, rel.y)).mul(step(rel.y, .74)).mul(isBack), plaster = mix(mix(vec3(.62, .56, .46), vec3(.3, .42, .42), step(.6, h3)), vec3(.55, .3, .2), step(.86, h3));
  const floorC = vec3(.3, .2, .12).mul(step(.06, fract(hit.x.mul(6))).mul(.3).add(.7)), lampSpot = smoothstep(.34, .0, vec2(hit.x.sub(.5).mul(.8), z.div(deep).sub(.5)).length()), ceil = vec3(.7, .67, .6).add(lampSpot.mul(3));
  const vert = mix(mix(plaster, mix(vec3(.5, .2, .12), vec3(.15, .25, .35), h4), picture), shelfCol, max(shop.mul(max(step(h3, .34), isBack.mul(step(h3, .6)))).mul(step(rel.y, mix(float(.55), float(.86), h4))), shop.oneMinus().mul(step(.72, h4)).mul(isBack))), surf = mix(mix(floorC, ceil, up01), vert, max(isBack, isSide));
  const lampOn = max(shop, step(.72, h2)), light = mix(float(1).div(z.mul(.75).add(1)).mul(.3), float(.85).sub(z.mul(.06)), lampOn), cover = max(curtain, blind).mul(shop.oneMinus());
  const cloth = mix(vec3(.62, .58, .5), vec3(.5, .48, .42), blind);
  glassMat.colorNode = mix(vec3(.012), cloth.mul(mix(float(.95), curtain.mul(.4).add(.6), step(.01, curtain))), cover);
  glassMat.emissiveNode = mix(surf.mul(light).mul(mix(vec3(.8, .9, 1), vec3(1, .78, .5), lampOn)), vec3(0), cover).mul(mix(float(.32), float(.62), shop));
  const woodMat = new THREE.MeshStandardNodeMaterial({ roughness: .5, side: THREE.DoubleSide }); woodMat.colorNode = mix(vec3(vc.dot(vec3(.3, .55, .15))), vc, .72).mul(.8).mul(float(.93).add(noise(5).mul(.16)));
  const signMat = new THREE.MeshStandardNodeMaterial({ roughness: .45, map: signAtlas() });

  // Split everything into blocks, so what is behind you or far away costs nothing.
  const CH = 140, blocks = [], ck = (x, z) => Math.round(x / CH) + ',' + Math.round(z / CH);
  const add = (s, m, far = 1e9, cast = true) => {
    const by = new Map(), ix = s.i;
    for (let i = 0; i < ix.length; i += 3) { const k = ck(s.p[ix[i] * 3], s.p[ix[i] * 3 + 2]); by.has(k) || by.set(k, []); by.get(k).push(ix[i], ix[i + 1], ix[i + 2]); }
    for (const l of by.values()) {
      const map = new Map(), o = new Quads();
      for (const v of l) { if (!map.has(v)) { map.set(v, o.p.length / 3); o.p.push(s.p[v * 3], s.p[v * 3 + 1], s.p[v * 3 + 2]); o.n.push(s.n[v * 3], s.n[v * 3 + 1], s.n[v * 3 + 2]); o.u.push(s.u[v * 2], s.u[v * 2 + 1]); o.c.push(s.c[v * 3], s.c[v * 3 + 1], s.c[v * 3 + 2]); } o.i.push(map.get(v)); }
      const e = new THREE.Mesh(o.geometry(), m); e.castShadow = cast; e.receiveShadow = true; e.geometry.computeBoundingSphere(); scene.add(e); blocks.push([e, e.geometry.boundingSphere, far]);
    }
  };
  add(wall, wallMat); add(trim, trimMat, 260); add(roof, roofMat); add(glass, glassMat, 1e9, false); add(wood, woodMat, 220, false); add(sign, signMat, 260, false);
  const partMat = new THREE.MeshStandardNodeMaterial({ roughness: .72 }), iron = new THREE.MeshStandardNodeMaterial({ roughness: .45, metalness: .3 });
  const FAR = { frame: 190, sill: 90, surround: 170, flat: 150, gable: 170, slab: 260, rail: 130 };
  isStill(partMat); isStill(iron);
  const PC = 35, pools = [];
  for (const k in inst) {
    if (!inst[k].length) continue; const by = new Map(); for (const e of inst[k]) { const t = e[0].elements, c = Math.round(t[12] / PC) + ',' + Math.round(t[14] / PC); by.has(c) || by.set(c, []); by.get(c).push(e); }
    const m = new THREE.InstancedMesh(P[k], k === 'rail' ? iron : partMat, inst[k].length); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(inst[k].length * 3), 3); m.castShadow = !['frame', 'sill'].includes(k); m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
    const parts = [...by.values()].map(l => { const mm = new Float32Array(l.length * 16), cc = new Float32Array(l.length * 3), box = new THREE.Box3(), v = new THREE.Vector3(); l.forEach(([x, c], i) => { x.toArray(mm, i * 16); c.toArray(cc, i * 3); box.expandByPoint(v.setFromMatrixPosition(x)); }); const s = box.getBoundingSphere(new THREE.Sphere()); s.radius += 2; return { mm, cc, s, n: l.length }; });
    pools.push({ m, parts, far: FAR[k] });
  }
  const look = new THREE.Vector3(), wide = new THREE.PerspectiveCamera(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(); let last = null;
  const lod = cam => { // refill only after a few metres or a turn; the wide frustum covers the time in between
    const eye = cam.position; cam.getWorldDirection(look); if (last && last[0].distanceTo(eye) < 4 && last[1].dot(look) > .985) return; last = [eye.clone(), look.clone()];
    wide.fov = Math.min(150, cam.fov + 24); wide.aspect = cam.aspect * 1.1; wide.near = .1; wide.far = 1000; wide.updateProjectionMatrix(); wide.position.copy(eye); wide.quaternion.copy(cam.quaternion); wide.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse), wide.coordinateSystem);
    for (const [m, b, far] of blocks) if (far < 1e8) m.visible = eye.distanceTo(b.center) - b.radius < far;
    for (const { m, parts, far } of pools) { let n = 0; const M = m.instanceMatrix, C = m.instanceColor; for (const p of parts) { const d = eye.distanceTo(p.s.center) - p.s.radius; if (d > far || (d > 30 && !fr.intersectsSphere(p.s))) continue; M.array.set(p.mm, n * 16); C.array.set(p.cc, n * 3); n += p.n; } m.count = n; m.visible = n > 0; M.clearUpdateRanges(); M.addUpdateRange(0, n * 16); C.clearUpdateRanges(); C.addUpdateRange(0, n * 3); M.needsUpdate = C.needsUpdate = true; }
  };
  return { q, stats, lod };
}
