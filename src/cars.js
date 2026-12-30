import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './facade.js';
import { Kit, isStill, kitMaterial, pool } from './kit.js';

const lerp = THREE.MathUtils.lerp, V = (x, y, z) => new THREE.Vector3(x, y, z);
const curve = pts => x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]), s = t * t * (3 - 2 * t); return lerp(pts[i - 1][1], pts[i][1], (s + t) / 2); } return pts.at(-1)[1]; };

// Shapes are our own, no real models. x runs from tail (-) to nose (+).
const TYPES = {
  kompakt: { L: 4.1, W: 1.76, H: 1.47, belt: .93, nose: .74, cab: [-1.98, -1.55, .35, 1.12], wb: 1.28, r: .31, doors: [-1.3, -.42, .72] },
  kombi: { L: 4.65, W: 1.82, H: 1.48, belt: .92, nose: .72, cab: [-2.24, -1.9, .32, 1.15], wb: 1.38, r: .33, doors: [-1.9, -1.0, -.14, .82] },
  limo: { L: 4.6, W: 1.8, H: 1.43, belt: .92, nose: .72, cab: [-1.72, -.85, .3, 1.15], wb: 1.38, r: .33, doors: [-1.12, -.16, .82] },
  suv: { L: 4.45, W: 1.86, H: 1.66, belt: 1.06, nose: .92, cab: [-2.12, -1.75, .28, 1.08], wb: 1.32, r: .36, doors: [-1.72, -.95, -.12, .78] },
  bus: { L: 4.95, W: 1.92, H: 1.97, belt: 1.14, nose: .95, cab: [-2.44, -2.3, 1.05, 1.9], wb: 1.52, r: .34, doors: [-2.2, -.85, .42, 1.42] },
};

function build(t) {
  const { L, W, H, belt, nose, cab: [c0, c1, c2, c3], wb, r: R } = t, h = L / 2, sheet = () => ({ p: [], i: [] }), paint = sheet(), glass = sheet(), dark = [], chrome = [], red = [], white = [];
  const top = curve([[-h, belt - .16], [-h + .12, belt - .03], [c0 + .1, belt], [c3, belt - .01], [c3 + .25, belt - .05], [h - .35, nose + .03], [h - .08, nose - .06], [h, nose - .2]]);
  const wide = curve([[-h, W / 2 - .16], [-h + .16, W / 2 - .05], [-h + .6, W / 2], [h - .75, W / 2], [h - .22, W / 2 - .09], [h, W / 2 - .28]]), sill = curve([[-h, .42], [-h + .2, .26], [-h + .5, .2], [h - .5, .2], [h - .15, .24], [h, .36]]);
  const loft = (s, xs, ring, pick) => { // each skin gets its own vertices, so edges stay crisp
    const at = xs.map(ring), use = new Map(), idx = (o, a, b, pt) => { const k = o === glass ? `g${a},${b}` : `p${a},${b}`; if (!use.has(k)) { use.set(k, o.p.length / 3); o.p.push(pt.x, pt.y, pt.z); } return use.get(k); };
    for (const sd of [1, -1]) { use.clear(); for (let a = 0; a < xs.length - 1; a++) for (let b = 0; b < at[0].length - 1; b++) { const o = pick(a, b, (xs[a] + xs[a + 1]) / 2), q = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]].map(([m, n]) => { const p = at[m][n]; return idx(o, m, n, V(p[0] * sd, p[1], xs[m])); }); o.i.push(...(sd > 0 ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]])); } }
  };
  const xs = [...Array(41)].map((_, i) => -h + L * i / 40);
  loft(paint, xs, x => { const w = wide(x), y = top(x), s = sill(x), m = lerp(s, y, .5); return [[w * .5, s - .02], [w * .93, s], [w * .985, lerp(s, y, .16)], [w, m], [w * .995, lerp(s, y, .74)], [w * .975, y - .07], [w * .93, y - .012], [w * .8, y + .012], [w * .4, y + .035], [0, y + .042]]; }, () => paint);
  const roof = curve([[c0, belt], [c1, H - .05], [lerp(c1, c2, .5), H], [c2, H - .035], [c3, belt - .01]]), pillars = [c1 - .02, ...t.doors, c2 + .1], gx = [];
  for (let i = 0; i <= 5; i++) gx.push(lerp(c0, c1, i / 5)); for (const d of t.doors) if (d > c1 && d < c2 + .35) gx.push(d - .045, d + .045); for (let i = 1; i <= 6; i++) gx.push(lerp(c1, c2, i / 6)); for (let i = 1; i <= 6; i++) gx.push(lerp(c2, c3, i / 6)); gx.sort((a, b) => a - b);
  loft(paint, gx.filter((x, i) => !i || x - gx[i - 1] > .012), x => { const w = wide(x) * .93, y = Math.max(roof(x), belt), k = (y - belt) / (H - belt), wr = lerp(w, w * .8, k), e = Math.min(.075, (y - belt) * .3); return [[w, belt - .015], [lerp(w, wr, .06), belt + .03 * k], [wr + .012, y - e], [wr - .05 * k, y - e * .25], [wr * .55, y + .012 * k], [0, y + .02 * k]]; },
    (a, b, x) => { const screen = (x > c2 + .06 && x < c3 - .03) || (x < c1 - .03 && x > c0 + .05), post = t.doors.some(d => Math.abs(d - x) < .046); if (b >= 3 && screen) return glass; return b === 1 && !post && x > c0 + .3 && x < c3 - .3 && roof(x) > belt + .16 ? glass : paint; });
  void pillars;
  const box = (l, w, y, d, x, yy, z, rx = 0) => l.push(new THREE.BoxGeometry(w, y, d).rotateX(rx).translate(x, yy, z)), cyl = (l, r0, w, x, y, z, n = 22) => l.push(new THREE.CylinderGeometry(r0, r0, w, n).rotateZ(Math.PI / 2).translate(x, y, z));
  for (const z of [-wb, wb]) for (const s of [-1, 1]) {
    const x = s * W / 2; dark.push(new THREE.CircleGeometry(R + .07, 26).rotateY(s * Math.PI / 2).translate(x + s * .003, R + .01, z)); cyl(dark, R, .2, x - s * .085, R, z, 28); dark.push(new THREE.TorusGeometry(R - .035, .038, 6, 28).rotateY(Math.PI / 2).translate(x + s * .008, R, z));
    cyl(chrome, R * .68, .012, x + s * .008, R, z, 24); cyl(dark, R * .6, .012, x + s * .011, R, z, 24); for (let k = 0; k < 5; k++) chrome.push(new THREE.BoxGeometry(.02, R * .64, .065).translate(0, R * .32, 0).rotateX(k * Math.PI * 2 / 5).translate(x + s * .016, R, z)); cyl(chrome, .055, .03, x + s * .012, R, z, 12);
  }
  for (const s of [-1, 1]) {
    box(paint2, .2, .13, .1, s * (W / 2 + .06), belt + .06, c3 - .28); box(chrome, .15, .095, .008, s * (W / 2 + .06), belt + .06, c3 - .335);
    box(white, .34, .13, .1, s * (W / 2 - .33), nose - .1, h - .1); box(dark, .4, .17, .07, s * (W / 2 - .33), nose - .1, h - .105); box(red, .2, .26, .08, s * (W / 2 - .22), belt - .22, -h + .06); for (const d of t.doors.slice(-3)) { box(dark, .006, belt - .38, .009, s * (W / 2 + .001), .29 + (belt - .38) / 2, d); box(chrome, .024, .028, .17, s * (W / 2 + .006), belt - .15, d - .14 + .02); }
    box(dark, .02, .07, 2 * wb - 2 * R - .2, s * (W / 2 - .004), .235, 0);
  }
  box(dark, W * .5, .13, .05, 0, nose - .14, h - .015); box(dark, W * .72, .13, .06, 0, .36, h - .03); box(dark, W * .8, .14, .06, 0, .36, -h + .02); box(white, .52, .11, .02, 0, .5, h + .012); box(white, .52, .11, .02, 0, belt - .3, -h - .005); box(dark, W * .86, .16, L - .7, 0, .22, 0);
  const mk = s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); g.setIndex(s.i); g.computeVertexNormals(); return g; }, strip = g => { const q = g.toNonIndexed(); q.deleteAttribute('uv'); return q; };
  const k = new Kit(); for (const [l, c] of [[dark, '#121314'], [chrome, '#a9adb0'], [red, '#8c100c'], [white, '#d5d8d6']]) for (const g of l) k.add(g, c);
  return { paint: mergeGeometries([strip2(mk(paint)), ...paint2.splice(0).map(strip)]), glass: mk(glass), detail: k.done() };
}
const paint2 = [], strip2 = g => g.toNonIndexed();

const PAINT = ['#0e0f11', '#17191c', '#c9ccce', '#8e9296', '#e8e8e4', '#23324a', '#6e1a1c', '#4b5054', '#2f4038', '#b9bcbd', '#35608a', '#c4b89c', '#d8902a'];
export function buildCars(world, ground, scene, F, lines) {
  const spots = [], stops = world.nodes.filter(n => n.t.highway === 'crossing' || n.t.highway === 'traffic_signals').map(n => n.p), plat = world.ways.filter(w => w.t.railway === 'platform' && !w.t.level).flatMap(w => w.p), r = rng('parken');
  for (const l of lines) {
    let s = 3; const acc = [0]; for (let i = 1; i < l.length; i++) acc.push(acc[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const at = d => { let i = acc.findIndex(v => v >= d); if (i < 1) i = 1; const t = (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1); return [lerp(l[i - 1][0], l[i][0], t), lerp(l[i - 1][1], l[i][1], t)]; };
    while (s < acc.at(-1) - 5) {
      const a = at(s - 2), b = at(s + 2), m = at(s), dx = (b[0] - a[0]) / 4, dy = (b[1] - a[1]) / 4, x = m[0] - dy * 1.08, y = m[1] + dx * 1.08, [ux, uy] = F.dirAt(x, y), k = Math.hypot(dx, dy);
      const ok = k > .985 && Math.abs(ux * dx + uy * dy) > .97 && F.roadAt(x - dy * 1.7, y + dx * 1.7) < -1.7 && F.tramAt(x, y) > 2.35 && stops.every(p => Math.hypot(p[0] - x, p[1] - y) > 9) && plat.every(p => Math.hypot(p[0] - x, p[1] - y) > 9) && Math.hypot(x, y) < 325;
      if (ok && r() > .14) { spots.push([x + (r() - .5) * .1, y + (r() - .5) * .1, Math.atan2(dy, dx) + (r() - .5) * .025, r() < .85 ? 1 : -1]); s += 5.5 + r() * .5; } else s += ok ? 5.4 : 1.5;
    }
  }
  const mats = { paint: new THREE.MeshPhysicalNodeMaterial({ roughness: .32, metalness: .25, clearcoat: 1, clearcoatRoughness: .06, side: THREE.DoubleSide }), glass: new THREE.MeshStandardNodeMaterial({ color: '#0b0e10', roughness: .05, metalness: .2, side: THREE.DoubleSide }), detail: kitMaterial() };
  const by = {}; for (const s of spots) { const q = r(), t = q < .32 ? 'kompakt' : q < .55 ? 'kombi' : q < .68 ? 'limo' : q < .88 ? 'suv' : 'bus'; (by[t] ??= []).push(s); }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), one = V(1, 1, 1), solid = [];
  for (const k in mats) isStill(mats[k]);
  for (const t in by) {
    const g = build(TYPES[t]), items = by[t].map(([x, y, a, f]) => {
      const c = Math.cos(a) * 1.4, s = Math.sin(a) * 1.4, hf = ground(x + c, y + s), hb = ground(x - c, y - s), dir = V(Math.cos(a) * f, (hf - hb) / 2.8 * f, -Math.sin(a) * f).normalize(), sx = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(sx);
      solid.push([x, y, a, TYPES[t].L / 2, TYPES[t].W / 2]);
      return { m: new THREE.Matrix4().compose(V(x, (hf + hb) / 2 + .01, -y), Q.setFromRotationMatrix(M.makeBasis(sx, up, dir)), one), c: new THREE.Color(PAINT[rng(x + ',' + y)() * PAINT.length | 0]) };
    });
    pool(scene, [[g.paint, mats.paint, true]], items, 300); const bare = items.map(({ m }) => ({ m })); pool(scene, [[g.glass, mats.glass, false], [g.detail, mats.detail, false]], bare, 220);
  }
  return { count: spots.length, solid };
}
