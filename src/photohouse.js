import * as THREE from 'three/webgpu';
import { float, mx_fractal_noise_float, normalGeometry, normalMap, positionWorld, texture, uv, vec2, vec3 } from 'three/tsl';
import { Kit, isStill, kitMaterial } from './kit.js';
import { tex } from './tex.js';
import { KIND } from './shops.js';

// Real houses: the front is put together from many street photos (scripts/build_facade.mjs), the relief is built from this plan.
// All numbers are pixels in the picture of the front: x from the left, y from the top.
const AX = [128, 281, 435, 589, 743, 898], T5 = [203, 319], T4 = [433, 559], T3 = [674, 803], T2 = [924, 1061];
export const PHOTO = {
  DEBE03YY6000015K: {
    name: 'stuckhaus', width: 14.25, size: [1024, 1504],
    windows: [...[T5, T4, T3, T2].flatMap((t, f) => AX.map(c => [c - 32 + (f > 1 ? 1 : 0), c + 32 + (f > 1 ? 2 : 0), ...t, f])), ...[[276, 342], [416, 487], [564, 636], [713, 786], [866, 940]].map(([a, b]) => [a, b, 1170, 1318, 4])],
    boxes: [[0, 1024, 0, 46, .52], [0, 1024, 86, 98, .3], [0, 1024, 98, 113, .17], [0, 1024, 562, 581, .24], [0, 1024, 581, 599, .12], [0, 1024, 1092, 1106, .3], [0, 1024, 1106, 1119, .16], [218, 1024, 1360, 1378, .12],
      ...AX.flatMap(c => [[c - 62, c + 51, 330, 345, .22], [c - 52, c - 35, 345, 367, .15], [c + 24, c + 42, 345, 367, .15], [c - 62, c + 52, 380, 391, .24], [c - 59, c + 49, 391, 404, .13], [c - 70, c + 62, 615, 625, .26], [c - 63, c + 56, 625, 642, .15], [c - 62, c + 57, 802, 811, .2], [c - 55, c + 50, 811, 820, .1], [c - 58, c + 58, 1063, 1071, .2], [c - 52, c + 50, 1071, 1080, .1], [c - 9, c + 10, 642, 672, .1], [c - 9, c + 10, 888, 922, .1]]),
      ...[-26, ...AX].flatMap(c => [[c + 52, c + 104, 178, 330, .06], [c + 47, c + 107, 140, 178, .15], [c + 56, c + 94, 405, 552, .05]]),
      ...[[345, 414], [488, 562], [638, 711], [788, 864], [942, 1024]].flatMap(([a, b]) => [[1187, 1220], [1242, 1276], [1297, 1318]].map(([y, z]) => [a + 2, b - 2, y, z, .07]))],
    gables: AX.map(c => [c - 76, c + 70, 843, 871, 885, .24]),
    gate: { x: [76, 220], spring: 1247, depth: .55 },
    shop: { kind: 'restaurant', y: [1378, 1490], bays: [[264, 398], [434, 618], [654, 768, 'door'], [804, 983]] },
  },
};

export function photoFront(plan, { W, H, pt, soup, glass, wood, r, prop, glow, scene, basis, solid }) {
  const [pw, ph] = plan.size, X = x => x / pw * W, Y = y => (1 - y / ph) * H, white = new THREE.Color(1, 1, 1), col = c => new THREE.Color(c);
  const q = (P, uvs = P) => soup.quad(...P.map(p => pt(...p)), white, uvs.map(([u, y]) => [Math.min(.999, Math.max(.001, u / W)), Math.min(.999, Math.max(.001, y / H))]));
  const front = (a, b, y1, y2, z = 0) => b - a > .004 && y2 - y1 > .004 && q([[a, y1, z], [b, y1, z], [b, y2, z], [a, y2, z]]);
  const block = (a, b, y1, y2, z, z0 = 0) => { const i = .025; front(a, b, y1, y2, z); q([[a, y2, z], [b, y2, z], [b, y2, z0], [a, y2, z0]], [[a, y2 - i], [b, y2 - i], [b, y2 - i * .5], [a, y2 - i * .5]]); q([[a, y1, z0], [b, y1, z0], [b, y1, z], [a, y1, z]], [[a, y1 + i * .5], [b, y1 + i * .5], [b, y1 + i], [a, y1 + i]]); q([[a, y1, z0], [a, y1, z], [a, y2, z], [a, y2, z0]], [[a + i, y1], [a + i * 2, y1], [a + i * 2, y2], [a + i, y2]]); q([[b, y1, z], [b, y1, z0], [b, y2, z0], [b, y2, z]], [[b - i * 2, y1], [b - i, y1], [b - i, y2], [b - i * 2, y2]]); };
  const slat = (a, b, y1, y2, zf, zb, c, s = wood) => { const f = (P) => s.quad(...P.map(p => pt(...p)), c); f([[a, y1, zf], [b, y1, zf], [b, y2, zf], [a, y2, zf]]); f([[a, y2, zf], [b, y2, zf], [b, y2, zb], [a, y2, zb]]); f([[a, y1, zb], [b, y1, zb], [b, y1, zf], [a, y1, zf]]); f([[a, y1, zb], [a, y1, zf], [a, y2, zf], [a, y2, zb]]); f([[b, y1, zf], [b, y1, zb], [b, y2, zb], [b, y2, zf]]); };
  const pane = (a, b, y1, y2, z, id) => glass.quad(pt(a, y1, z), pt(b, y1, z), pt(b, y2, z), pt(a, y2, z), white, [[id, 0], [id + .999, 0], [id + .999, 1], [id, 1]]);
  const reveal = (a, b, y1, y2, d) => { const s = .1; q([[a, y1, 0], [a, y1, -d], [a, y2, -d], [a, y2, 0]], [[a - s, y1], [a - s * .3, y1], [a - s * .3, y2], [a - s, y2]]); q([[b, y1, -d], [b, y1, 0], [b, y2, 0], [b, y2, -d]], [[b + s * .3, y1], [b + s, y1], [b + s, y2], [b + s * .3, y2]]); q([[a, y1, 0], [b, y1, 0], [b, y1, -d], [a, y1, -d]], [[a, y1 - s], [b, y1 - s], [b, y1 - s * .4], [a, y1 - s * .4]]); q([[a, y2, -d], [b, y2, -d], [b, y2, 0], [a, y2, 0]], [[a, y2 + s * .4], [b, y2 + s * .4], [b, y2 + s], [a, y2 + s]]); };

  // the wall with all its openings
  const { gate: G, shop: S } = plan, apex = G.spring - (G.x[1] - G.x[0]) / 2, holes = [...plan.windows.map(([a, b, y, z]) => [X(a), X(b), Y(z), Y(y)]), [X(G.x[0]), X(G.x[1]), 0, Y(apex)], ...S.bays.map(([a, b, d]) => [X(a), X(b), d ? .04 : Y(S.y[1]), Y(S.y[0])])];
  const us = [...new Set([0, W, ...holes.flatMap(h => [h[0], h[1]])])].sort((a, b) => a - b), ys = [...new Set([0, H, ...holes.flatMap(h => [h[2], h[3]])])].sort((a, b) => a - b);
  for (let j = 1; j < ys.length; j++) { let run = null; for (let i = 1; i <= us.length; i++) { const free = i < us.length && !holes.some(h => (us[i - 1] + us[i]) / 2 > h[0] && (us[i - 1] + us[i]) / 2 < h[1] && (ys[j - 1] + ys[j]) / 2 > h[2] && (ys[j - 1] + ys[j]) / 2 < h[3]); if (free) run ??= us[i - 1]; else if (run !== null) { front(run, us[i - 1], ys[j - 1], ys[j]); run = null; } } }
  for (const [a, b, y, z, d] of plan.boxes) block(X(a), X(Math.min(pw, b)), Y(z), Y(y), d);
  for (const [a, b, top, eaves, foot, d] of plan.gables) { const A = X(a), B = X(b), m = (A + B) / 2, t = Y(top), e = Y(eaves), f = Y(foot), th = .11; block(A, B, f, e, d); for (const [p, s] of [[A, m], [m, B]]) { const yp = p === m ? t : e, ys2 = s === m ? t : e; q([[p, yp - (p === m ? th : 0), d], [s, ys2 - (s === m ? th : 0), d], [s, ys2 + .02, d], [p, yp + .02, d]]); q([[p, yp + .02, d], [s, ys2 + .02, d], [s, ys2 + .02, 0], [p, yp + .02, 0]], [[p, yp], [s, ys2], [s, ys2 - .02], [p, yp - .02]]); q([[p, yp - (p === m ? th : 0), 0], [s, ys2 - (s === m ? th : 0), 0], [s, ys2 - (s === m ? th : 0), d], [p, yp - (p === m ? th : 0), d]]); } }

  const dark = col('#2a1f19'), D = .21;
  for (const [a, b, y, z, f] of plan.windows) { const x0 = X(a), x1 = X(b), y0 = Y(z), y1 = Y(y), m = (x0 + x1) / 2, h = y1 - y0, zg = -D + .02, zf = -D + .085; reveal(x0, x1, y0, y1, D); pane(x0, x1, y0, y1, zg, Math.floor(r() * 997));
    for (const [p, s] of [[x0, x0 + .065], [x1 - .065, x1]]) slat(p, s, y0, y1, zf, zg, dark); slat(x0, x1, y0, y0 + .08, zf, zg, dark); slat(x0, x1, y1 - .065, y1, zf, zg, dark); slat(m - .05, m + .05, y0, y1, zf + .015, zg, dark); if (f) slat(x0, x1, y0 + h * .62, y0 + h * .62 + .075, zf + .02, zg, dark); else for (const k of [.2, .29]) slat(x0, x1, y0 + k, y0 + k + .018, .0, -.02, col('#2b2d2e')); }

  { // the big gate
    const a = X(G.x[0]), b = X(G.x[1]), m = (a + b) / 2, R = (b - a) / 2, s = Y(G.spring), top = Y(apex), n = 20, d = G.depth, P = i => { const t = Math.PI * (1 - i / n); return [m + Math.cos(t) * R, s + Math.sin(t) * (top - s)]; };
    for (let i = 0; i < n; i++) { const [x0, y0] = P(i), [x1, y1] = P(i + 1), o = ([x, y]) => [m + (x - m) * 1.07, s + (y - s) * 1.07]; q([[x0, y0, 0], [x1, y1, 0], [x1, top, 0], [x0, top, 0]]); q([[x0, y0, -d], [x1, y1, -d], [x1, y1, 0], [x0, y0, 0]], [o([x0, y0]), o([x1, y1]), o([x1, y1]), o([x0, y0])]); }
    q([[a, 0, 0], [a, 0, -d], [a, s, -d], [a, s, 0]], [[a - .35, 0], [a - .05, 0], [a - .05, s], [a - .35, s]]); q([[b, 0, -d], [b, 0, 0], [b, s, 0], [b, s, -d]], [[b + .03, 0], [b + .3, 0], [b + .3, s], [b + .03, s]]);
    const w = col('#33241b'), l = col('#463125'), t = 2.55; slat(a, b, .02, t, -d + .02, -d - .02, w); pane(a, b, t, top, -d + .01, 611); slat(a, b, t, t + .16, -d + .12, -d, l); slat(m - .045, m + .045, .03, t, -d + .1, -d, l); slat(m - .035, m + .035, t, top, -d + .07, -d, w);
    for (const e of [-1, 1]) { const c = m + e * R / 2, h = R / 2 - .13; for (const [y0, y1] of [[.22, .82], [.98, 1.5], [1.64, 2.36]]) { slat(c - h, c + h, y0, y1, -d + .055, -d, l); slat(c - h + .07, c + h - .07, y0 + .07, y1 - .07, -d + .08, -d, w); } slat(m + e * R * .5 - .025, m + e * R * .5 + .025, t, top, -d + .05, -d, w); } slat(m + .07, m + .1, 1, 1.22, -d + .15, -d + .08, col('#9a8350')); slat(a - .1, b + .1, -.05, .03, .12, -d, col('#6d6a64'));
  }
  { // restaurant in the raised basement
    const k = KIND.findIndex(e => e.id === S.kind), y1 = Y(S.y[0]), frame = col('#d8d0bd'); for (const [xa, xb, door] of S.bays) { const a = X(xa), b = X(xb), y0 = door ? .04 : Y(S.y[1]), d = .3; reveal(a, b, y0, y1, d); pane(a, b, y0, y1, -d + .02, 2000 + k * 1000 + (r() * 990 | 0)); const n = Math.max(2, Math.round((b - a) / .85)); for (let i = 0; i <= n; i++) { const x = a + (b - a - .06) * i / n; slat(x, x + .06, y0, y1, -d + .09, -d + .02, frame); } slat(a, b, y0, y0 + .07, -d + .09, -d + .02, frame); slat(a, b, y1 - .07, y1, -d + .09, -d + .02, frame); slat(a, b, y1 - .5, y1 - .45, -d + .09, -d + .02, frame); const o = pt((a + b) / 2, 0, 0), e = pt((a + b) / 2, 0, 1); glow.push([o.x, -o.z, e.x - o.x, o.z - e.z, b - a, 1, .62, .34]); }
  }
  { // terrace, gutter, downpipes
    const K = new Kit(.8), green2 = new Kit(1), v = (x, y, z) => new THREE.Vector3(x, y, z), u0 = X(262), u1 = X(990), green = '#1e4632', wood2 = '#7b5a3a';
    for (const [i, u] of [u0 + 1.55, (u0 + u1) / 2, u1 - 1.55].entries()) { const z = 1.6, h = 2.36 + i % 2 * .05, e = 1.32; K.tube(v(u, 0, z), v(u, h + .62, z), .028, '#6b5238'); K.box(.5, .09, .5, u, .05, z, '#5b5a57');
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [u + a * e, z + b * e]); for (let j = 0; j < 4; j++) { const a = c[j], b = c[(j + 1) % 4], N = 6, P = []; const f = (s, t) => { const x = a[0] + (b[0] - a[0]) * s, y = a[1] + (b[1] - a[1]) * s, sag = Math.sin(Math.PI * s) * .05 * (1 - t) + Math.sin(Math.PI * t) * .05; return [x + (u - x) * t, h + .55 * t - sag, y + (z - y) * t]; }; for (let s = 0; s < N; s++) for (let t = 0; t < 4; t++) { const A = f(s / N, t / 4), B = f((s + 1) / N, t / 4), C = f((s + 1) / N, (t + 1) / 4), E = f(s / N, (t + 1) / 4); P.push(...A, ...C, ...B, ...A, ...E, ...C); } for (let s = 0; s < N; s++) { const A = f(s / N, 0), B = f((s + 1) / N, 0), l = .2 - .04 * (s % 2); P.push(...A, ...B, B[0], B[1] - l, B[2], ...A, B[0], B[1] - l, B[2], A[0], A[1] - l, A[2]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); K.add(g, green); K.tube(v(u, h + .56, z), v(a[0], h + .0, a[1]), .012, wood2); } }
    for (const [a, b] of [[u0 + .1, u0 + 3.1], [u0 + 3.3, u0 + 5.4], [u1 - 3.3, u1 - .2]]) { const z = 2.95, m = (a + b) / 2; for (let i = 0; i < 3; i++) K.box(b - a, .125, .035, m, .2 + i * .14, z + .19, i % 2 ? '#80603f' : wood2).box(b - a, .125, .035, m, .2 + i * .14, z - .19, wood2); K.box(b - a - .02, .04, .34, m, .5, z, '#2b2119'); for (const e of [a, b]) K.box(.04, .43, .4, e, .33, z, '#6d5034'); const P = [], N = Math.round((b - a) * 620), leaf = new THREE.BufferGeometry(); for (let i = 0; i < N; i++) { const h = r() ** .7 * .42, x = a + .06 + r() * (b - a - .12), t = r() * 6.28, w = .012 + r() * .012, l = .035 + r() * .05, o = (r() - .5) * .3 * (1 + h), c = Math.cos(t), s = Math.sin(t), up = (r() - .25) * l, y = .5 + h, Z = z + o; P.push(x - s * w, y, Z + c * w, x + s * w, y, Z - c * w, x + c * l, y + up, Z + s * l); } leaf.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); leaf.computeVertexNormals(); { const n = leaf.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * .4, .8, .45); } for (const [f, c] of ['#2f4a1f', '#46642a', '#22381a'].entries()) { const g = leaf.clone(), T = N / 3 | 0; for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.Float32BufferAttribute(leaf.attributes[k].array.slice(f * T * 9, (f + 1) * T * 9), 3)); green2.add(g, c); } K.box(b - a - .1, .2, .28, m, .6, z, '#1d2a17'); for (let q = a + .3; q < b; q += .6) solid.push([q, z]); }
    for (const x of [.09, W - .09]) { K.tube(v(x, .1, .1), v(x, H - .45, .1), .055, '#8a8f90'); for (let y = 1.6; y < H - 1; y += 2.6) K.box(.15, .04, .15, x, y, .08, '#74797a'); K.tube(v(x, H - .47, .1), v(x, H - .18, .5), .055, '#8a8f90'); } K.box(W, .13, .15, W / 2, H - .1, .58, '#8a8f90');
    const m = new THREE.Mesh(K.done().applyMatrix4(basis), isStill(kitMaterial())); m.castShadow = m.receiveShadow = true; scene.add(m);
    const gm = new THREE.MeshStandardNodeMaterial({ roughness: .95, metalness: 0, envMapIntensity: .5, side: THREE.DoubleSide, vertexColors: true }), gr = new THREE.Mesh(green2.done().applyMatrix4(basis), isStill(gm)); gr.receiveShadow = true; scene.add(gr);
    const L = new Kit(.6); for (let i = 0; i < 24; i++) { const x = u0 + .3 + (u1 - u0 - .6) * i / 23; L.ball(x, 2.2 - Math.sin((i % 6) / 6 * Math.PI) * .13, i % 2 ? .5 : 2.6, .035, '#ffd9a0'); } const lm = isStill(new THREE.MeshStandardNodeMaterial()); lm.colorNode = vec3(1, .85, .6); lm.emissiveNode = vec3(3.2, 1.9, .8); scene.add(new THREE.Mesh(L.done().applyMatrix4(basis), lm));
    for (const u of [u0 + 1.1, u0 + 3.2, u0 + 5.6, u1 - 1.4]) prop('tisch', u, 1.55);
  }
}

export function photoMaterial(name) {
  const load = (f, srgb) => { const t = new THREE.TextureLoader().load(`/houses/${name}_${f}.jpg`); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 16; return t; };
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), p = positionWorld, w = vec2(p.x.mul(normalGeometry.z).sub(p.z.mul(normalGeometry.x)), p.y), grain = texture(tex('render_c'), w.div(1.6)).r.mul(.5).add(texture(tex('plaster_c'), w.div(.9)).r.mul(.5));
  m.colorNode = texture(load('c', true), uv()).rgb.mul(grain.mul(.5).add(.66)).mul(mx_fractal_noise_float(p.mul(9), 3).mul(.07).add(1)); m.roughnessNode = float(.9);
  m.normalNode = normalMap(texture(load('n'), uv()).mul(.62).add(texture(tex('render_n'), w.div(1.6)).mul(.38)), vec2(1.5)); return m;
}
