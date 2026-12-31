import * as THREE from 'three/webgpu';
import { Discard, Fn, attribute, cameraPosition, cross, dFdx, dFdy, vec4, float, floor, fract, fwidth, max, min, mix, mx_noise_float, positionGeometry, positionWorld, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './facade.js';
import { Kit, V, isStill, kitMaterial, pool } from './kit.js';
import { night } from './night.js';

const lerp = THREE.MathUtils.lerp;
const curve = pts => x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]), s = t * t * (3 - 2 * t); return lerp(pts[i - 1][1], pts[i][1], (s + t) / 2); } return pts.at(-1)[1]; };

// Our own shapes, no real models. z runs from tail (-) to nose (+); cab = foot and top of rear screen, top and foot of windscreen.
export const TYPES = {
  kompakt: { L: 4.1, W: 1.78, H: 1.46, belt: .95, nose: .8, cab: [-1.99, -1.5, .22, 1.08], wb: 1.29, r: .315, doors: [-1.12, -.22, .74], spokes: 5 },
  kombi: { L: 4.68, W: 1.83, H: 1.46, belt: .95, nose: .78, cab: [-2.27, -1.8, .2, 1.1], wb: 1.4, r: .33, doors: [-1.72, -.86, .04, .84], spokes: 10 },
  limo: { L: 4.7, W: 1.83, H: 1.43, belt: .95, nose: .78, cab: [-1.86, -.95, .2, 1.12], wb: 1.42, r: .335, doors: [-.94, -.04, .84], spokes: 7 },
  suv: { L: 4.5, W: 1.87, H: 1.65, belt: 1.1, nose: .98, cab: [-2.16, -1.72, .24, 1.04], wb: 1.34, r: .365, doors: [-1.62, -.84, .02, .8], spokes: 5 },
  bus: { L: 4.95, W: 1.93, H: 1.96, belt: 1.16, nose: 1.02, cab: [-2.45, -2.32, 1.0, 1.86], wb: 1.52, r: .34, doors: [-2.1, -.72, .5, 1.36], spokes: 6 },
};

export function build(t, fine = 1) {
  const { L, W, H, belt, nose, cab: [c0, c1, c2, c3], wb, r: R } = t, h = L / 2, sheet = () => ({ p: [], i: [] }), paint = sheet(), glass = sheet(), trim = sheet();
  const round = (z, len) => { const q = Math.max(0, (Math.abs(z) - (h - len)) / len); return 1 - Math.sqrt(Math.max(0, 1 - q * q)); };
  const line = curve([[-h, belt - .07], [-h + .2, belt - .01], [c0 + .15, belt], [c3 - .05, belt - .005], [c3 + .25, belt - .04], [h - .3, nose + .035], [h, nose]]);
  const top = z => line(z) - (z > 0 ? .17 * round(z, .3) : .1 * round(z, .16)), sill = z => .2 + .15 * round(z, .34);
  const wide = z => W / 2 - .012 - (z > 0 ? .3 * round(z, .62) : .17 * round(z, .4)) - (z > 0 ? .05 : .035) * (z / h) ** 4;
  const flare = z => .016 * (Math.exp(-(((z - wb) / .4) ** 2)) + Math.exp(-(((z + wb) / .4) ** 2)));
  const loft = (xs, ring, pick) => {
    const at = xs.map(ring);
    for (const sd of [1, -1]) { const use = new Map(), idx = (o, a, b) => { let m = use.get(o); if (!m) use.set(o, m = new Map()); const k = a * 100 + b; if (!m.has(k)) { const p = at[a][b]; m.set(k, o.p.length / 3); o.p.push(p[0] * sd, p[1], xs[a]); } return m.get(k); };
      for (let a = 0; a < xs.length - 1; a++) for (let b = 0; b < at[0].length - 1; b++) { const o = pick(a, b, (xs[a] + xs[a + 1]) / 2), q = [idx(o, a, b), idx(o, a + 1, b), idx(o, a + 1, b + 1), idx(o, a, b + 1)]; o.i.push(...(sd > 0 ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]])); } }
  };
  // more sections at both ends, where the body is round, and a flat cap that closes it
  const zs = [-h, ...[...Array(61)].map((_, i) => { const u = i / 30 - 1; return h * (u * .6 + Math.sin(u * Math.PI / 2) * .4); }), h];
  const ring = z => { const w = wide(z), y = top(z), s = sill(z), f = flare(z); return [[w * .55, s - .01], [w * .9, s], [w * .965 + f, s + .05], [w * .982 + f, lerp(s, y, .28)], [w * .988 + f, lerp(s, y, .46)], [w * .99 + f * .7, lerp(s, y, .62)], [w + f * .4, lerp(s, y, .755)], [w * .986, lerp(s, y, .84)], [w * .974, y - .055], [w * .945, y - .02], [w * .88, y - .002], [w * .66, y + .016], [w * .33, y + .028], [0, y + .032]]; };
  { const at = zs.map(ring); at[0] = at[0].map(p => [0, p[1]]); at[at.length - 1] = at.at(-1).map(p => [0, p[1]]); let k = 0; loft(zs, () => at[k++], () => paint); }

  // cabin: painted roof, black pillars, tinted glass
  const roof = curve([[c0, belt], [c1, H - .055], [lerp(c1, c2, .45), H], [c2, H - .04], [c3, belt - .01]]), gx = [];
  for (let i = 0; i <= 8; i++) gx.push(lerp(c0, c1, i / 8)); for (const d of t.doors) if (d > c1 - .1 && d < c2 + .4) gx.push(d - .04, d + .04); for (let i = 1; i <= 12; i++) gx.push(lerp(c1, c2, i / 12)); for (let i = 1; i <= 10; i++) gx.push(lerp(c2, c3, i / 10)); gx.sort((a, b) => a - b);
  loft(gx.filter((x, i) => !i || x - gx[i - 1] > .012), z => { const w = Math.min(wide(z), W / 2 - .02) * .95, y = Math.max(roof(z), belt), k = (y - belt) / (H - belt), wr = lerp(w, w * .79, k ** 1.15), e = Math.min(.085, (y - belt) * .3); return [[w, belt - .03], [w * .995, belt + .014 * k], [lerp(w, wr, .5) + .012 * k, lerp(belt, y, .5)], [wr + .014, y - e], [wr - .012 * k, y - e * .45], [wr - .07 * k, y - e * .08], [wr * .6, y + .014 * k], [wr * .3, y + .02 * k], [0, y + .022 * k]]; },
    (a, b, z) => { const front = z > c2 + .07 && z < c3 - .02, back = z < c1 - .05 && z > c0 + .04, post = t.doors.some(d => Math.abs(d - z) < .042); if (b === 0) return trim; if (b >= 4) return front || back ? (b === 4 ? trim : glass) : paint; if (b === 3) return front || back ? trim : paint; return post || z < c0 + .22 || z > c3 - .22 || roof(z) < belt + .2 ? (z < c0 + .22 || z > c3 - .22 || roof(z) < belt + .2 ? paint : trim) : glass; });

  const k = new Kit(), turn = (pts, s, x, z, c, n = 40 * fine | 0) => k.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n).rotateZ(-s * Math.PI / 2).translate(x, R, z), c);
  for (const z of [-wb, wb]) for (const s of [-1, 1]) {
    const x = s * (W / 2 - .125), rr = R * .69;
    k.add(new THREE.CylinderGeometry(R + .06, R + .06, .34, 30 * fine | 0, 1, true).rotateZ(Math.PI / 2).translate(s * (W / 2 - .19), R, z), '#08090a').add(new THREE.CircleGeometry(R + .06, 30 * fine | 0).rotateY(Math.PI / 2).translate(s * (W / 2 - .35), R, z), '#08090a');
    k.add(new THREE.TorusGeometry(R + .062, .011, fine < 1 ? 3 : 6, 34 * fine | 0, Math.PI * 1.08).rotateZ(-Math.PI * .04).rotateY(Math.PI / 2).translate(s * (W / 2 - .004), R, z), '#0c0d0e');
    turn([[rr, -.1], [R * .92, -.1], [R * .99, -.08], [R, -.04], [R, .05], [R * .985, .085], [R * .93, .104], [R * .8, .11], [rr, .1]], s, x, z, '#101112');
    turn([[rr + .004, .101], [rr - .012, .098], [rr - .03, .07], [rr - .035, -.02], [.06, -.03], [0, -.03]], s, x, z, '#5b5f62'); turn([[0, -.01], [R * .5, -.01], [R * .5, -.02]], s, x, z, '#77787a', 24);
    const n = t.spokes, wd = Math.min(.06, .24 / n + .01); for (let i = 0; i < n; i++) for (const o of n > 7 ? [0] : [-.5, .5]) { const g = new THREE.BoxGeometry(.03, rr - .05, wd * (n > 7 ? 1 : .62), 1, fine < 1 ? 1 : 4, 1), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const v = p.getY(j) / (rr - .05) + .5; p.setZ(j, p.getZ(j) * (1.25 - .45 * v) + o * wd * (.3 + v * 1.5)); p.setX(j, p.getX(j) + s * (.07 + .022 * v * v)); } g.computeVertexNormals(); k.add(g.translate(0, rr / 2 + .02, 0).rotateX(i / n * Math.PI * 2).translate(x, R, z), '#7d8286'); }
    turn([[0, .088], [.032, .086], [.055, .07], [.06, .02]], s, x, z, '#94989a', 18);
  }
  const extra = new Kit(1.1); for (const s of [-1, 1]) { extra.add(new THREE.SphereGeometry(1, 18, 12).scale(.098, .064, .07).translate(s * (W / 2 + .085), belt + .085, c3 - .36), '#fff'); k.add(new THREE.SphereGeometry(1, 16, 10).scale(.088, .054, .004).translate(s * (W / 2 + .085), belt + .085, c3 - .418), '#3b4349').add(new THREE.SphereGeometry(1, 16, 10).scale(.094, .06, .03).translate(s * (W / 2 + .085), belt + .085, c3 - .386), '#0c0d0e').box(.1, .022, .05, s * (W / 2 + .0), belt + .035, c3 - .34, '#111'); }
  for (const s of [-1, 1]) for (const d of t.doors.slice(-3, -1).concat(t.doors.at(-2)).filter((v, i, a) => a.indexOf(v) === i)) extra.add(new THREE.CapsuleGeometry(.0115, .15, 4, 8).rotateX(Math.PI / 2).translate(s * (W / 2 - .004), belt - .13, d + .14), '#fff');
  k.box(W * .84, .12, L - .55, 0, .235, 0, '#0a0b0c'); for (const s of [-1, 1]) k.box(.012, .02, .42, s * .3, belt + .03, c3 - .02, '#0b0c0d', .1, s * 1.15); k.tube(V(-.55, .2, -h + .12), V(-.55, .2, -h - .01), .03, '#6d7072');
  const mk = s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); g.setIndex(s.i); g.computeVertexNormals(); return g.toNonIndexed(); };
  const plain = extra.done(); plain.deleteAttribute('color'); k.add(mk(trim), '#0a0b0c');
  return { paint: mergeGeometries([mk(paint), plain]), glass: mk(glass), detail: k.done() };
}

// Lamps, grille, bumpers, shut lines and dirt are drawn into the bodywork, so they follow its curves.
export function paintMaterial({ L, W, belt, nose, cab: [, , , c3], wb, r: R, doors }, driving = false) {
  const m = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1, clearcoatRoughness: .05, side: THREE.DoubleSide }), h = L / 2, p = positionGeometry, s = p.x.abs(), y = p.y, z = p.z;
  const above = (v, a, e = .004) => smoothstep(float(a).sub(e), float(a).add(e), v), band = (v, a, b, e) => above(v, a, e).mul(above(v, b, e).oneMinus()), gap = (d, w = .0035) => smoothstep(float(w), float(w).add(max(fwidth(d), .002)), d.abs()).oneMinus();
  const f = float(h).sub(z), b = z.add(h), head = band(y, f.mul(.1).add(nose - .245), f.mul(.17).add(nose - .125)).mul(above(z, h - .5)).mul(above(s, W / 2 - .56)).mul(above(y, nose - .02).oneMinus());
  const drl = band(y, f.mul(.17).add(nose - .15), f.mul(.17).add(nose - .13), .003), eye = max(smoothstep(.034, .042, vec2(s.sub(W / 2 - .44), y.sub(nose - .19)).length()).oneMinus(), smoothstep(.03, .038, vec2(s.sub(W / 2 - .33), y.sub(nose - .185)).length()).oneMinus());
  const tail = band(y, belt - .36, belt - .2).mul(above(z, -h + .34).oneMinus()).mul(above(s, W / 2 - .47)), glowRow = band(y, belt - .3, belt - .275, .003), grille = band(y, nose - .255, nose - .14).mul(above(z, h - .2)).mul(above(s, W / 2 - .6).oneMinus()), intake = band(y, .3, .43).mul(above(z, h - .3)).mul(above(s, W / 2 - .36).oneMinus());
  const plastic = max(above(y, .275).oneMinus(), max(above(z, h - .5), above(z, -h + .42).oneMinus()).mul(above(y, .33).oneMinus())), side = above(s, W / 2 - .2).mul(above(y, .29)).mul(above(y, belt - .015).oneMinus());
  let cut = float(0); for (const d of doors) cut = max(cut, gap(z.sub(d).add(y.sub(.6).mul(d === doors.at(-1) ? .06 : -.05))).mul(side)); cut = max(cut, gap(z.sub(c3 + .05)).mul(above(y, belt - .12)).mul(above(s, W / 2 - .14).oneMinus()));
  cut = max(cut, gap(s.sub(W / 2 - .15)).mul(above(z, c3 + .05)).mul(above(z, h - .16).oneMinus()).mul(above(y, nose - .1))); cut = max(cut, gap(y.sub(.56)).mul(max(above(z, h - .42), above(z, -h + .34).oneMinus())).mul(max(head, tail).oneMinus())); cut = max(cut, gap(s.sub(W / 2 - .26)).mul(above(z, -h + .12).oneMinus()).mul(above(y, .56)).mul(tail.oneMinus())); cut = max(cut, gap(y.sub(.3)).mul(side).mul(above(z, doors[0])).mul(above(z, doors.at(-1)).oneMinus()));
  const slat = step(.45, fract(y.mul(38))), dust = mx_noise_float(positionWorld.mul(3)).mul(.5).add(.6).mul(smoothstep(.75, .2, y)).mul(.3).clamp(0, .4), black = max(max(plastic, grille), intake);
  const lens = mix(vec3(.03, .035, .04), vec3(.75, .8, .85), max(eye.mul(.6), drl)), red = mix(vec3(.2, .006, .005), vec3(.55, .02, .012), step(.5, fract(s.mul(26))).mul(.35).add(glowRow));
  const body = mix(attribute('tint', 'vec3'), vec3(.2, .18, .15), dust);
  m.colorNode = Fn(() => { const a = min(vec2(z.sub(wb), y.sub(R)).length(), vec2(z.add(wb), y.sub(R)).length()); Discard(a.lessThan(R + .056).and(s.greaterThan(W / 2 - .34)).and(y.lessThan(belt - .06))); let c = mix(body, vec3(.004), cut); c = mix(c, mix(vec3(.018), vec3(.006), slat.mul(max(grille, intake))), black); c = mix(c, red, tail); return mix(c, lens, head); })();
  const smoothPart = max(head, tail); m.roughnessNode = mix(mix(mix(float(.34), float(.6), dust), float(.7), black), float(.08), smoothPart); m.metalnessNode = float(.2).mul(black.oneMinus()).mul(smoothPart.oneMinus()); m.clearcoatNode = mix(float(1).sub(dust.mul(1.6)), float(0), black.mul(smoothPart.oneMinus()));
  m.emissiveNode = vec3(.5, .55, .6).mul(drl).mul(head).add(vec3(.25, .008, .004).mul(glowRow).mul(tail)).mul(night.mul(driving ? 7 : -1).add(1)).add(driving ? vec3(1, .95, .85).mul(eye).mul(head).mul(night).mul(14).add(vec3(1, .03, .015).mul(tail).mul(night).mul(.7)) : vec3(0)); return m;
}

// Tinted glass with a cabin behind it: follow the view ray inside until it meets a seat, the wheel, the driver or the far window.
export function glassMaterial({ W, H, belt, cab: [c0, , c2, c3], doors }, driving = false) {
  const m = new THREE.MeshStandardNodeMaterial({ color: '#050607', roughness: .025, metalness: .06, side: THREE.DoubleSide, envMapIntensity: 1.5 });
  m.emissiveNode = Fn(() => {
    const p = positionGeometry, T1 = dFdx(positionWorld), T2 = dFdy(positionWorld), t1 = dFdx(p), t2 = dFdy(p), N = cross(T1, T2).normalize(), n = cross(t1, t2).normalize(), v = positionWorld.sub(cameraPosition).normalize();
    const a = T1.dot(T1), b = T1.dot(T2), c = T2.dot(T2), d = v.dot(T1), e = v.dot(T2), D = a.mul(c).sub(b.mul(b)).max(1e-14), ray = t1.mul(d.mul(c).sub(e.mul(b)).div(D)).add(t2.mul(e.mul(a).sub(d.mul(b)).div(D))).add(n.mul(v.dot(N))).toVar();
    const inv = vec3(1).div(ray.add(step(0, ray).mul(2).sub(1).mul(1e-4))), lo = vec3(-(W / 2 - .1), belt - .32, c0 + .1), hi = vec3(W / 2 - .1, H - .06, c3 - .06), q = max(lo.sub(p).mul(inv), hi.sub(p).mul(inv)), end = min(q.x, min(q.y, q.z)).max(0).toVar(), out = p.add(ray.mul(end));
    const side = step(q.x, end.add(1e-4)), win = smoothstep(belt + .02, belt + .05, out.y).mul(smoothstep(H - .1, H - .14, out.y)); let post = float(1); for (const z of doors) post = post.mul(smoothstep(.04, .06, out.z.sub(z).abs()));
    const col = mix(vec3(.022, .021, .02), vec3(.3, .33, .35), win.mul(mix(float(1), post, side)).mul(step(q.y, end.add(1e-4)).oneMinus())).toVar(), near = end.toVar();
    const plane = (z, draw) => { const t = float(z).sub(p.z).mul(inv.z), h = p.add(ray.mul(t)), s = draw(h); const ok = step(0, t).mul(step(t, near)).mul(s.w); col.assign(mix(col, s.xyz, ok)); near.assign(mix(near, t, ok)); };
    const box = (x, y, w, h, r) => { const u = vec2(x.abs().sub(w - r).max(0), y.abs().sub(h - r).max(0)); return smoothstep(r + .008, r - .008, u.length()); }, z1 = c2 - .22;
    const seats = h => { const x = h.x.abs().sub(W * .205), s = max(box(x, h.y.sub(belt - .1), .22, .24, .08), max(box(x, h.y.sub(belt + .215), .115, .07, .045), box(x.abs().sub(.05), h.y.sub(belt + .14), .008, .06, .004))); return vec4(vec3(.075, .073, .07).mul(smoothstep(belt - .4, belt + .3, h.y).add(.4)), s); };
    plane(z1 - .95, seats); plane(z1, seats);
    if (driving) plane(z1 + .16, h => { const x = h.x.sub(W * .205), y = h.y.sub(belt + .23), head = smoothstep(.105, .095, vec2(x, y.mul(.8)).length()), body = box(x, h.y.sub(belt - .14), .21, .22, .12); return vec4(mix(vec3(.05, .06, .085), mix(vec3(.4, .26, .19), vec3(.06, .04, .03), smoothstep(.02, .06, y)), head), max(head, body)); });
    plane(c3 - .62, h => { const r = vec2(h.x.sub(W * .205), h.y.sub(belt - .02)).length(); return vec4(vec3(.03), smoothstep(.02, .012, r.sub(.175).abs())); }); plane(c3 - .45, h => vec4(vec3(.05, .048, .046), smoothstep(belt + .03, belt + .01, h.y)));
    return col.mul(.62).mul(night.mul(-.95).add(1));
  })(); return m;
}

// Plates look right but cannot belong to anyone: real numbers never start with a zero.
function plates() {
  const c = document.createElement('canvas'), r = rng('schild'), A = 'ABCDEFGHJKLMNPRSTUVWXYZ'; c.width = 1040; c.height = 880; const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) { const x = i % 2 * 520, y = (i >> 1) * 110; g.fillStyle = '#eceae2'; g.fillRect(x, y, 520, 110); g.strokeStyle = '#15171a'; g.lineWidth = 5; g.strokeRect(x + 4, y + 4, 512, 102); g.fillStyle = '#1c3f95'; g.fillRect(x + 7, y + 7, 42, 96); g.fillStyle = '#fff'; g.font = '700 30px "Helvetica Neue"'; g.fillText('D', x + 17, y + 92); g.fillStyle = '#111'; g.font = '700 84px "DIN Alternate","Helvetica Neue"'; g.fillText('B', x + 64, y + 86); g.fillStyle = '#4c9a5b'; g.beginPath(); g.arc(x + 137, y + 36, 15, 0, 7); g.fill(); g.fillStyle = '#a8a8a4'; g.beginPath(); g.arc(x + 137, y + 76, 15, 0, 7); g.fill(); g.fillStyle = '#111'; g.fillText(A[r() * A.length | 0] + A[r() * A.length | 0] + ' 0' + (100 + r() * 899 | 0), x + 168, y + 86, 340); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardNodeMaterial({ roughness: .45 }), n = attribute('tint', 'vec3').x; m.colorNode = texture(t, uv().add(vec2(n.mod(2), float(7).sub(floor(n.div(2))))).div(vec2(2, 8))).rgb.mul(.8); return isStill(m);
}

export const PAINT = ['#0b0c0e', '#0b0c0e', '#17191c', '#b9bdbf', '#7e8386', '#e4e4df', '#e4e4df', '#1a2940', '#5a1417', '#3e4448', '#26352e', '#a4a8a9', '#2b5078', '#a89a7c', '#8b1b16'];
export function parkData(world, ground, F, lines) {
  const spots = [], stops = world.nodes.filter(n => n.t.highway === 'crossing' || n.t.highway === 'traffic_signals').map(n => n.p), plat = world.ways.filter(w => w.t.railway === 'platform' && !w.t.level).flatMap(w => w.p), r = rng('parken' + (world.key ?? ''));
  // junctions: points shared by streets that run in clearly different directions
  const meet = new Map(); for (const w of world.ways) if (/^(primary|secondary|tertiary|residential)$/.test(w.t.highway)) w.p.forEach((p, i) => { const q = w.p[i + 1] ?? w.p[i - 1], a = Math.atan2(q[1] - p[1], q[0] - p[0]), k = p.map(v => v.toFixed(1)).join(); meet.has(k) || meet.set(k, { p, a: [] }); meet.get(k).a.push(a); });
  const corners = [...meet.values()].filter(({ a }) => a.some(x => a.some(y => Math.abs(Math.sin(x - y)) > .45))).map(m => m.p), far = (list, x, y, d) => list.every(p => Math.hypot(p[0] - x, p[1] - y) > d);
  const houseSide = (x, y, nx, ny) => { for (let d = 1.5; d < 15; d += 1.5) { const X = x + nx * d, Y = y + ny * d; if (d > 2 && F.roadAt(X, Y) < 0) return false; if (F.wallAt(X, Y) < 4) return true; } return false; }; // no parking on central islands
  for (const l of lines) {
    let s = 3; const acc = [0]; for (let i = 1; i < l.length; i++) acc.push(acc[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
    const at = d => { let i = acc.findIndex(v => v >= d); if (i < 1) i = 1; const t = (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1); return [lerp(l[i - 1][0], l[i][0], t), lerp(l[i - 1][1], l[i][1], t)]; };
    while (s < acc.at(-1) - 5) {
      const a = at(s - 2), b = at(s + 2), m = at(s), dx = (b[0] - a[0]) / 4, dy = (b[1] - a[1]) / 4, x = m[0] - dy * 1.1, y = m[1] + dx * 1.1, [ux, uy] = F.dirAt(x, y), k = Math.hypot(dx, dy);
      const ok = k > .985 && Math.abs(ux * dx + uy * dy) > .97 && F.roadAt(x - dy * 1.7, y + dx * 1.7) < -1.7 && F.tramAt(x, y) > 2.35 && far(stops, x, y, 9) && far(plat, x, y, 9) && far(corners, x, y, 13) && houseSide(m[0], m[1], dy, -dx) && !F.wet(x, y) && !world.noParking?.(x, y);
      if (ok && r() > .14) { spots.push([x + (r() - .5) * .12, y + (r() - .5) * .12, Math.atan2(dy, dx) + (r() - .5) * .03, r() < .12 ? 1 : -1]); s += 5.45 + r() * .7; } else s += ok ? 5.4 : 1.5;
    }
  }
  const by = {}, signs = [], solid = [], out = {};
  for (const s of spots) { const q = r(), t = q < .32 ? 'kompakt' : q < .55 ? 'kombi' : q < .68 ? 'limo' : q < .89 ? 'suv' : 'bus'; (by[t] ??= []).push(s); }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), one = V(1, 1, 1);
  for (const t in by) {
    const T = TYPES[t], tail = [new THREE.Matrix4().makeTranslation(0, .5, T.L / 2 + .012), new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, T.belt - .28, -T.L / 2 - .012)];
    const items = by[t].map(([x, y, a, f]) => {
      const c = Math.cos(a) * 1.4, s = Math.sin(a) * 1.4, hf = ground(x + c, y + s), hb = ground(x - c, y - s), dir = V(Math.cos(a) * f, (hf - hb) / 2.8 * f, -Math.sin(a) * f).normalize(), sx = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(sx), q = rng(x + ',' + y);
      solid.push([x, y, a, T.L / 2, T.W / 2]); const m = new THREE.Matrix4().compose(V(x, (hf + hb) / 2 + .005, -y), Q.setFromRotationMatrix(M.makeBasis(sx, up, dir)), one), n = q() * 16 | 0; for (const e of tail) signs.push({ m: m.clone().multiply(e), c: new THREE.Color(n, 0, 0) });
      return { m, c: new THREE.Color(PAINT[q() * PAINT.length | 0]) };
    });
    out[t] = items;
  }
  return { items: out, signs, solid };
}

export function carKits() { const detail = isStill(kitMaterial()); return { detail, plates: [new THREE.PlaneGeometry(.52, .11), plates()], types: Object.fromEntries(Object.entries(TYPES).map(([t, T]) => { const g = build(T); return [t, { ...g, paintMat: isStill(paintMaterial(T)), glassMat: isStill(glassMaterial(T)), rough: build(T, .36).detail, plain: build(T, .36) }]; })) }; }
