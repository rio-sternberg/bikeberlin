import * as THREE from 'three/webgpu';
import { float, mix, mx_noise_float, positionWorld, normalWorld, smoothstep, texture, vec2, vec3, instanceColor } from 'three/tsl';
import { tex } from './tex.js';
import { resample } from './street.js';

const C = c => new THREE.Color(c), UP = new THREE.Vector3(0, 1, 0);

// Joins the subway pieces of the map into two continuous tracks, south to north.
function tracks(world) {
  const left = world.ways.filter(w => w.t.railway === 'subway' && w.t.bridge).map(w => (w.p[0][1] > w.p.at(-1)[1] ? [...w.p].reverse() : w.p)), out = [];
  while (left.length) {
    left.sort((a, b) => a[0][1] - b[0][1]); let l = left.shift();
    for (;;) { const i = left.findIndex(p => Math.hypot(p[0][0] - l.at(-1)[0], p[0][1] - l.at(-1)[1]) < 1.5); if (i < 0) break; l = [...l, ...left.splice(i, 1)[0].slice(1)]; }
    out.push(l);
  }
  return out.sort((a, b) => a[0][0] - b[0][0]).slice(0, 2).map(l => resample(l, 1).filter(p => p[1] < 335));
}

export function buildViaduct(world, ground, scene) {
  const [W, E] = tracks(world);
  const near = (l, p) => l.reduce((m, q) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; return d < m[0] ? [d, q] : m; }, [1e9])[1];
  const mid = W.map(p => { const e = near(E, p); return { x: (p[0] + e[0]) / 2, y: (p[1] + e[1]) / 2, gap: Math.hypot(e[0] - p[0], e[1] - p[1]) }; });
  const rise = y => { const t = Math.max(0, Math.min(1, (y + 268) / 120)); return .9 + 4.9 * t * t * (3 - 2 * t); };
  // rail height follows a smoothed version of the street
  const hs = mid.map(m => ground(m.x, m.y)); const smooth = hs.map((_, i) => { let s = 0, n = 0; for (let k = -30; k <= 30; k++) if (hs[i + k] !== undefined) { s += hs[i + k]; n++; } return s / n; });
  const at = s => { const i = Math.max(0, Math.min(mid.length - 2, s | 0)), f = s - i, a = mid[i], b = mid[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, gap: a.gap + (b.gap - a.gap) * f, h: smooth[i] + (smooth[i + 1] - smooth[i]) * f + rise(a.y), tx: (b.x - a.x) / l, ty: (b.y - a.y) / l }; };
  const P = (s, o, h) => { const m = at(s); return new THREE.Vector3(m.x + m.ty * o, m.h + h, -(m.y - m.tx * o)); }; // o: to the east

  const bins = { steel: [], stone: [], light: [], glass: [], brick: [], roof: [] }, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const beam = (bin, a, b, w, h, col, up = UP) => { Z.subVectors(b, a); const l = Z.length(); if (l < 1e-3) return; Z.divideScalar(l); X.crossVectors(up, Z); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(Z, X); const m = new THREE.Matrix4().makeBasis(X.clone().multiplyScalar(w), Y.clone().multiplyScalar(h), Z.clone().multiplyScalar(l)); m.setPosition(a.clone().add(b).multiplyScalar(.5)); bins[bin].push([m, col]); };
  const G = C('#66756a'), GD = C('#55635a'), RUST = C('#5d4a3e'), STONE = C('#9a948a');
  const half = m => m.gap / 2 + 2.15, len = mid.length - 1, station = [], bay = 12;
  mid.forEach((m, i) => { if (m.y > -17 && m.y < 138) station.push(i); }); const s0 = station[0], s1 = station.at(-1);

  for (let s = 0; s < len - bay; s += bay) {
    const m = at(s), g = ground(m.x, m.y), hw = half(m), clear = m.h - 1.25 - g;
    if (clear > 2.4) for (const sd of [-1, 1]) {
      const o = sd * (hw - .55), foot = P(s, o, 0).setY(g), head = P(s, o, -1.2), dir = new THREE.Vector3(m.tx, 0, -m.ty);
      beam('stone', foot.clone().setY(g - .3), foot.clone().setY(g + .5), .95, .95, STONE, dir); beam('stone', foot.clone().setY(g + .5), foot.clone().setY(g + .62), .75, .75, STONE, dir);
      beam('steel', foot.clone().setY(g + .6), head, .44, .09, G, dir); for (const k of [-.2, .2]) { const d = new THREE.Vector3(m.ty, 0, m.tx).multiplyScalar(k); beam('steel', foot.clone().setY(g + .6).add(d), head.clone().add(d), .05, .4, GD, dir); }
      for (const [dir2, r] of [[1, 1], [-1, 1]]) { let p = P(s, o, -1.25 - 1.5); for (let k = 1; k <= 7; k++) { const t = k / 7 * Math.PI / 2, q = P(s + dir2 * (1 - Math.cos(t)) * 2.1, o, -1.25 - 1.5 * (1 - Math.sin(t))); beam('steel', p, q, .3, .07, G); if (k % 2) beam('steel', q, P(s + dir2 * (1 - Math.cos(t)) * 2.1, o, -1.2), .06, .06, GD, dir); p = q; } }
      let p = P(s, o, -1.25 - 1.7); for (let k = 1; k <= 7; k++) { const t = k / 7 * Math.PI / 2, q = P(s, o - sd * (1 - Math.cos(t)) * Math.min(2.4, hw - .6), -1.25 - 1.7 * (1 - Math.sin(t))); beam('steel', p, q, .28, .07, G); p = q; }
    } else for (const sd of [-1, 1]) { const o = sd * (hw - .3), a = P(s, o, -1.1), b = P(s + bay, o, -1.1), q = at(s + bay); beam('stone', a.setY((a.y + g) / 2 - .2), b.setY((b.y + ground(q.x, q.y)) / 2 - .2), .6, Math.max(.4, clear + .7), STONE); }
  }
  for (let s = 0; s < len - 2; s += 2) {
    const m = at(s), hw = half(m), st = s >= s0 && s <= s1;
    for (const sd of [-1, 1]) {
      const o = sd * (hw - .55); beam('steel', P(s, o, -.72), P(s + 2, o, -.72), .05, 1, G); for (const h of [-.22, -1.22]) beam('steel', P(s, o, h), P(s + 2, o, h), .34, .06, GD);
      beam('steel', P(s, o + sd * .08, -1.2), P(s, o + sd * .08, -.24), .07, .12, GD, new THREE.Vector3(m.tx, 0, -m.ty)); beam('steel', P(s, o, -.4), P(s, sd * hw, -.24), .06, .12, GD);
      if (!st) { const e = sd * hw; beam('steel', P(s, e, -.2), P(s, e, .95), .06, .06, G); for (const h of [.95, .5, .06]) beam('steel', P(s, e, h), P(s + 2, e, h), .045, .05, G); beam('steel', P(s, e, .06), P(s + 1, e, .95), .025, .035, G); beam('steel', P(s + 1, e, .95), P(s + 2, e, .06), .025, .035, G); }
      for (const r of [-.7175, .7175]) beam('steel', P(s, sd * m.gap / 2 + r, -.02), P(s + 2, sd * at(s + 2).gap / 2 + r, -.02), .07, .14, RUST);
    }
    beam('steel', P(s, -hw + .5, -.62), P(s, hw - .5, -.62), .2, .42, GD); beam('stone', P(s, 0, -.19), P(s + 2, 0, -.19), hw * 2, .1, C('#6c665e'));
    if (s % 4 === 0) for (const sd of [-1, 1]) beam('stone', P(s, sd * m.gap / 2 - 1.15, -.11), P(s, sd * m.gap / 2 + 1.15, -.11), .24, .1, C('#51473d'));
  }

  // station: island platform under a long iron and glass hall
  const cream = C('#d8d2bf');
  for (let s = s0; s < s1; s += 3) {
    const e = Math.min(s + 3, s1), m = at(s), pw = m.gap / 2 - 1.42, hw = half(m) + .1, wall = 3.5, up = new THREE.Vector3(m.tx, 0, -m.ty);
    beam('light', P(s, 0, .42), P(e, 0, .42), pw * 2, .86, C('#8d8a84')); for (const sd of [-1, 1]) beam('light', P(s, sd * (pw - .55), .858), P(e, sd * (pw - .55), .858), .12, .012, C('#e9e6dc'));
    let prev = null; const arc = k => { const t = k / 10 * 2 - 1; return [t * (hw + .35), wall + 1.75 * (1 - t * t)]; };
    for (let k = 0; k <= 10; k++) { const [o, h] = arc(k), a = P(s, o, h), q = P(s, o, h - .2); if (prev) { beam('steel', prev.q, q, .12, .16, G, up); const [po, ph] = arc(k - 1), c0 = P(s, (o + po) / 2, (h + ph) / 2), c1 = P(e, (o + po) / 2, (h + ph) / 2), slope = Math.atan2(h - ph, o - po), nrm = new THREE.Vector3(-Math.sin(slope) * m.ty, Math.cos(slope), -Math.sin(slope) * m.tx); beam(k === 5 || k === 6 ? 'glass' : 'roof', c0, c1, Math.hypot(o - po, h - ph) + .02, .05, k === 5 || k === 6 ? C('#a9bcc0') : C('#5a5f60'), nrm); } prev = { q }; }
    for (const sd of [-1, 1]) {
      const o = sd * hw; beam('steel', P(s, o, -.2), P(s, o, wall), .14, .16, G, up); for (const h of [.95, 1.0 + (wall - 1) / 2, wall - .1]) beam('steel', P(s, o, h), P(e, o, h), .09, .1, G);
      beam('steel', P(s, o, .38), P(e, o, .38), .05, 1.1, C('#7c8a7e')); beam('glass', P(s, o, (wall + .95) / 2), P(e, o, (wall + .95) / 2), .02, wall - 1, C('#9fb3b8')); for (const f of [1, 2]) beam('steel', P(s + f, o, .95), P(s + f, o, wall), .05, .05, G, up);
    }
    if ((s - s0) % 9 === 0) { beam('steel', P(s, 0, .85), P(s, 0, wall + 1.5), .2, .2, cream, up); beam('light', P(s + 1.5, 0, 1.3), P(s + 3.4, 0, 1.3), .5, .07, C('#7a5a3c')); beam('steel', P(s + 1.5, 0, .85), P(s + 1.5, 0, 1.3), .4, .06, GD, up); }
  }
  // stair houses under both ends, in glazed brick
  const doors = [];
  for (const [s, dir] of [[s0 - 9, 1], [s1 + 1, 1]]) {
    const m = at(s + 4), g = ground(m.x, m.y), up = new THREE.Vector3(m.tx, 0, -m.ty), top = m.h - 1.25;
    for (const o of [-1.9, 1.9]) beam('brick', P(s, o, 0).setY((g + top) / 2), P(s + 9, o, 0).setY((g + top) / 2), .3, top - g, C('#8a4a38'));
    beam('brick', P(s + 9, -1.9, 0).setY((g + top) / 2), P(s + 9, 1.9, 0).setY((g + top) / 2), .3, top - g, C('#8a4a38')); beam('stone', P(s - .2, 0, 0).setY(top - .3), P(s + 9, 0, 0).setY(top - .3), 4.3, .25, STONE);
    for (let k = 0; k < 24; k++) beam('stone', P(s + 1 + k * .32, 0, 0).setY(g + .1 + k * .17), P(s + 1.32 + k * .32, 0, 0).setY(g + .1 + k * .17), 3.4, .17, C('#8c8983')); doors.push([s - .25, g, m, top]);
  }

  const wp = positionWorld, n = mx_noise_float(wp.mul(1.3)), n2 = mx_noise_float(wp.mul(vec3(5, .6, 5))), box = new THREE.BoxGeometry(1, 1, 1);
  const mats = {
    steel: new THREE.MeshStandardNodeMaterial({ roughness: .58, metalness: .15 }), stone: new THREE.MeshStandardNodeMaterial({ roughness: .9 }), light: new THREE.MeshStandardNodeMaterial({ roughness: .75 }),
    brick: new THREE.MeshStandardNodeMaterial({ roughness: .7 }), roof: new THREE.MeshStandardNodeMaterial({ roughness: .6, metalness: .3, side: THREE.DoubleSide }), glass: new THREE.MeshStandardNodeMaterial({ roughness: .12, transparent: true, opacity: .38, side: THREE.DoubleSide }),
  };
  const rust = smoothstep(.42, .75, n.add(n2.mul(.5)));
  mats.steel.colorNode = mix(vec3(1).mul(float(.92).add(n.mul(.14)).add(n2.mul(.1))), vec3(.62, .36, .22), rust.mul(.55));
  mats.stone.colorNode = texture(tex('granite_c'), vec2(wp.x.add(wp.z), wp.y).div(1.2)).rgb.mul(.85).add(n.mul(.08));
  const bu = vec2(wp.x.mul(normalWorld.z).sub(wp.z.mul(normalWorld.x)), wp.y); mats.brick.colorNode = texture(tex('brick_c'), bu.div(1.5)).rgb.mul(1.7);
  for (const k in bins) { const im = new THREE.InstancedMesh(box, mats[k], bins[k].length); bins[k].forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); im.castShadow = k !== 'glass'; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); }

  // station signs
  const sign = (text, w, h) => { const c = document.createElement('canvas'); c.width = 1024; c.height = 1024 * h / w; const x = c.getContext('2d'); x.fillStyle = '#1b3f94'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.font = `700 ${c.height * .62}px "Helvetica Neue",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 512, c.height * .54, 960); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardNodeMaterial({ map: t, roughness: .4, side: THREE.DoubleSide })); };
  for (const [s, , m, top] of doors) { const q = sign('U  Eberswalder Straße', 3.9, .5); q.position.copy(P(s, 0, 0)).setY(top - .62); q.lookAt(q.position.clone().add(new THREE.Vector3(-m.tx, 0, m.ty))); scene.add(q); }
  for (const sd of [-1, 1]) for (const f of [.2, .5, .8]) { const s = s0 + (s1 - s0) * f, m = at(s), q = sign('Eberswalder Straße', 5, .55); q.position.copy(P(s, sd * (half(m) + .22), .42)); q.lookAt(q.position.clone().add(new THREE.Vector3(m.ty * sd, 0, m.tx * sd))); scene.add(q); }

  // the yellow train
  const train = new THREE.Group(), yel = new THREE.MeshPhysicalNodeMaterial({ color: '#f0b400', roughness: .35, clearcoat: .6 }), dark = new THREE.MeshStandardNodeMaterial({ color: '#10161a', roughness: .08 }), grey = new THREE.MeshStandardNodeMaterial({ color: '#55585a', roughness: .7 });
  const CAR = 12.6, cars = 6;
  for (let i = 0; i < cars; i++) {
    const g = new THREE.Group(), b = (w, h, l, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); };
    b(2.3, 2.15, CAR - .3, 0, 1.75, 0, yel); b(2.05, .22, CAR - .4, 0, 2.92, 0, grey); b(1.7, .12, CAR - .8, 0, 3.08, 0, grey); b(1.9, .6, CAR - 2, 0, .45, 0, grey);
    for (const z of [-4.6, -2.75, -.95, .95, 2.75, 4.6]) { const door = Math.abs(z) === 2.75; for (const x of [-1.152, 1.152]) b(.02, door ? 1.75 : .92, door ? 1.25 : 1.45, x, door ? 1.72 : 2.12, z, dark); if (door) for (const x of [-1.16, 1.16]) { b(.02, 1.85, .06, x, 1.72, z, yel); b(.02, .8, 1.2, x, 1.15, z, yel); } }
    if (i === 0 || i === cars - 1) { const e = (i ? 1 : -1) * (CAR / 2 - .14); b(2, .95, .04, 0, 2.15, e, dark); for (const x of [-.8, .8]) b(.24, .16, .06, x, 1.05, e, new THREE.MeshStandardNodeMaterial({ color: '#fff', emissive: i ? '#ff2a18' : '#fff3d0', emissiveIntensity: 3 })); }
    train.add(g);
  }
  scene.add(train);
  const stop = (s0 + s1) / 2 + cars * CAR / 2, end = len - 4;
  const update = t => { // rides north, waits at the platform, leaves again
    const c = t % 70, head = c < 18 ? THREE.MathUtils.lerp(80, stop, 1 - (1 - c / 18) ** 2) : c < 36 ? stop : stop + (c - 36) ** 2 * .55;
    train.children.forEach((g, i) => { const s = head - i * CAR - CAR / 2; g.visible = s > 6 && s < end; if (!g.visible) return; const m = at(s), a = P(s - 4, m.gap / 2, .02), b = P(Math.min(len - 1, s + 4), m.gap / 2, .02); g.position.addVectors(a, b).multiplyScalar(.5); g.lookAt(a); });
  };
  update(25);
  return { update, count: Object.fromEntries(Object.entries(bins).map(([k, v]) => [k, v.length])), clear: b => b.h < 9 && b.walls[0][0].some(p => mid.some(m => (m.x - p[0]) ** 2 + (m.y - p[1]) ** 2 < 81)) };
}
