import * as THREE from 'three/webgpu';
import { rng } from './random.js';

const FL = 13, TINT = ['#ffffff', '#ffffff', '#e8e2d6', '#9fb0c8', '#c9b18a', '#8f9a86', '#b98a80', '#77797f', '#a7a2b5', '#5f6670'].map(c => new THREE.Color(c)); // numbers per person on the card, washes for the clothes
export function buildPeople({ figures, ground, scene, F }) {
  const out = { fleet: [] }, mat = figures.material, WHO = figures.meta.people, CLIP = figures.meta.clips, FR = figures.meta.frames, r = rng('leute'), kerb = (x, y) => ground(x, y) + (F.roadAt(x, y) > 0 ? .13 : 0), folk = [], cross = [];
  const mesh = figures.shapes.map(l => l.map((g0, fine) => { const g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); const N = [10, 40, 110][fine], b = new THREE.InstancedInterleavedBuffer(new Float32Array(N * FL), FL); b.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); g.setAttribute('iF', new THREE.InterleavedBufferAttribute(b, 1, 12)); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; scene.add(m); return { m, g, b, N, n: 0 }; }));
  let last = -1, tile = null; const person = o => { let v = o.v ?? r() * WHO.length | 0; if (v === last) v = (v + 5) % WHO.length; last = v; const t = TINT[r() * TINT.length | 0], w = WHO[v], quick = o.sp > (w.male ? 1.35 : 9) || (!w.male && o.sp < 1.22 && r() < .7), scale = .965 + r() * .06; folk.push({ x: 0, y: 0, h: 0, a: 0, tile, phase: r() * 6.28, amp: 0, move: 0, scale, ...o, v, female: !w.male, gait: quick ? 'walk2' : 'walk', pace: 1.396 / w.stride[quick ? 1 : 0], still: o.sit ? 'sit' : o.phone ? 'text' : o.stand && r() < .35 ? 'talk' : 'idle', col: [t.r, t.g, t.b], seed: r() * 100 }); };
  const frame = (p, name, t) => { const [f0, n] = CLIP[name]; return p.v * FR + f0 + ((t % 1) + 1) % 1 * (n - 1); };

  // everyone who belongs to one square of the city
  const add = (key, { walk, tables, stops, round }) => { tile = key; const from = folk.length, far = (x, y, d) => round.every(([a, b, q]) => Math.hypot(a - x, b - y) > q + d);
    for (const L of walk.lanes) { const len = L.acc.at(-1), busy = L.busy; for (let s = r() * busy; s < len; s += busy * (.35 + r() * 1.5)) { const dir = r() < .5 ? 1 : -1, pair = r() < .28, sp = 1.05 + r() * .55; for (let k = 0; k <= (pair ? 1 : 0); k++) person({ L, s, dir, sp, side: pair ? (k ? .32 : -.32) : (r() - .5) * .5 }); } }
    // guests at the café tables
    for (const [x, h, z, a] of tables) for (const s of [-1, 1]) if (r() < .33) { const X = x + Math.cos(a) * s * .58, Z = z - Math.sin(a) * s * .58; person({ x: X, y: -Z, h: h - .385, a: Math.atan2(-s * Math.cos(a), s * Math.sin(a)), idle: 1, sit: 1 }); }
    // people waiting at stops and lights
    for (const [x, y, n, d] of stops) for (let i = 0; i < n; i++) for (let t = 0; t < 12; t++) { const a = r() * 6.28, q = .8 + r() * d, X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q; if (F.roadAt(X, Y) < .6 || F.wallAt(X, Y) < .6 || F.wet(X, Y) || !far(X, Y, .3) || folk.slice(from).some(p => Math.hypot(p.x - X, p.y - Y) < .55)) continue; const ph = r() < .4; person({ x: X, y: Y, h: kerb(X, Y), a: r() * 6.28, phone: ph, idle: 1, stand: 1 }); break; }
    // people who cross the road: they wait at the kerb for the lights or a gap, walk over, and later come back
    for (const w of walk.walks) for (let i = 0, k = w.g < 0 ? 1 + r() * 2 | 0 : 2 + r() * 3 | 0; i < k; i++) person({ W: w, side: r() < .5, d: 0, off: (r() - .5) * 3, back: r() * 1.3, sp: 1.15 + r() * .45, rest: r() * 12, on: false });
    for (let i = from; i < folk.length; i++) { const p = folk[i]; if (p.L) { at(p, 0); const { p: l } = p.L, j = Math.min(l.length - 1, p.i + 2); p.a = Math.atan2(l[j][1] - p.y, l[j][0] - p.x) + Math.PI / 2 + (p.dir < 0 ? Math.PI : 0); } } tile = null; };
  const drop = key => { let n = 0; for (const p of folk) if (p.tile !== key) folk[n++] = p; folk.length = n; };
  const over = (p, dt, now) => {
    const w = p.W, [A, B] = p.side ? [w.A, w.B] : [w.B, w.A], dx = (B[0] - A[0]) / w.len, dy = (B[1] - A[1]) / w.len; p.rest -= dt; p.move = 0;
    if (!p.on) { p.amp *= Math.max(0, 1 - dt * 6); if (p.rest < 0) { const q = w.g < 0 ? -1 : ((now + (w.g ? 23 : 0)) % 46 + 46) % 46, ok = w.g < 0 ? !out.fleet.some(o => !o.hide && o.v > .6 && Math.hypot(o.x - w.x, o.y - w.y) < 24) : q > 20.8 && q < 45 - w.len / p.sp; if (ok) { p.on = true; p.rest = 0; } else p.rest = .3 + r() * .5; } }
    else if (p.stop > 0) p.stop -= dt; else { p.d += p.sp * dt; p.move = p.sp * dt; p.phase += p.sp * dt * 4.5 / p.scale; p.amp += (.8 - p.amp) * Math.min(1, dt * 5); if (p.d > w.len + 1.6) { p.on = false; p.side = !p.side; p.d = 0; p.rest = 4 + r() * 16; } }
    const along = p.on ? p.d - p.back * (1 - Math.min(1, p.d / 2)) : -p.back, [A2] = p.side ? [w.A] : [w.B], ex = p.on ? A : A2, sx = p.on ? dx : (p.side ? w.B[0] - w.A[0] : w.A[0] - w.B[0]) / w.len, sy = p.on ? dy : (p.side ? w.B[1] - w.A[1] : w.A[1] - w.B[1]) / w.len; const X = ex[0] + sx * along + w.ux * p.off, Y = ex[1] + sy * along + w.uy * p.off; if (p.on || p.x === 0) { p.x = X; p.y = Y; } else { p.x += (X - p.x) * Math.min(1, dt * 2); p.y += (Y - p.y) * Math.min(1, dt * 2); } p.h = kerb(p.x, p.y); const want = Math.atan2(sy, sx) + Math.PI / 2, d = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a)); p.a += d * Math.min(1, dt * 4); if (p.on && F.roadAt(p.x, p.y) < .3) cross.push([p.x, p.y]);
  };

  const at = (p, dt) => { // move along the lane, turn round at its end
    const { L } = p, len = L.acc.at(-1); p.s += p.dir * p.sp * dt; if (p.s < .5 || p.s > len - .5) { p.dir *= -1; p.s = Math.max(.5, Math.min(len - .5, p.s)); }
    const l = L.p; let i = p.i ?? 1; while (i < l.length - 1 && L.acc[i] < p.s) i++; while (i > 1 && L.acc[i - 1] > p.s) i--; p.i = i; const t = (p.s - L.acc[i - 1]) / (L.acc[i] - L.acc[i - 1] || 1), A = l[i - 1], B = l[i], j = Math.min(l.length - 1, i + 2), k = Math.max(0, i - 3), dx = l[j][0] - l[k][0], dy = l[j][1] - l[k][1], q = Math.hypot(dx, dy) || 1;
    p.x = A[0] + (B[0] - A[0]) * t - dy / q * p.side; p.y = A[1] + (B[1] - A[1]) * t + dx / q * p.side; const want = Math.atan2(dy * p.dir, dx * p.dir) + Math.PI / 2, d = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a)); p.a += d * Math.min(1, dt * 5); p.phase += p.sp * dt * 4.5 / p.scale; p.h = L.h[i - 1] + (L.h[i] - L.h[i - 1]) * t; p.amp = .75 + (p.sp - 1.05) * .45; p.move = p.sp * dt;
  };
  const look = new THREE.Vector3(), near = []; let turnNo = 0;
  const update = (dt, now, cam) => {
    cam.getWorldDirection(look); const l = Math.hypot(look.x, look.z) || 1, lx = look.x / l, lz = look.z / l, e = cam.position; near.length = cross.length = 0; for (const p of folk) if (p.W && Math.abs(p.W.x - e.x) + Math.abs(p.W.y + e.z) < 200) over(p, dt, now); for (const v of mesh) for (const q of v) q.n = 0;
    turnNo++; for (let pi = 0; pi < folk.length; pi++) { const p = folk[pi];
      const gone = p.L && Math.abs(p.x - e.x) + Math.abs(p.y + e.z) > 190; if (gone && (pi + turnNo) % 16) continue; const dtAll = dt; dt = gone ? dtAll * 16 : dtAll;
      if (p.L) { const wait = p.stop > 0; if (wait) { p.stop -= dt; p.amp *= .9; p.move = 0; } else at(p, dt); }
      dt = dtAll; if (gone) continue;
      const dx = p.x - e.x, dz = -p.y - e.z, d = Math.hypot(dx, dz); if (d < 6 && !p.ride) near.push([p.x, p.y, .24, p]); if (d > 130 || (d > 14 && dx * lx + dz * lz < d * .45)) continue;
      const lv = d < 11 && mesh[p.v][0].n < mesh[p.v][0].N ? 0 : d < 34 && mesh[p.v][1].n < mesh[p.v][1].N ? 1 : 2, q = mesh[p.v][lv]; if (q.n >= q.N) continue; const o = q.n++ * FL, b = q.b.array, go = p.ride ? 1 : Math.min(1, p.amp / .6);
      b[o] = p.x; b[o + 1] = p.h; b[o + 2] = -p.y; b[o + 3] = p.a; b[o + 4] = p.ride ? frame(p, 'cycle', p.phase / 6.2832) : frame(p, p.gait, p.phase * p.pace / 6.2832); b[o + 5] = p.ride ? b[o + 4] : frame(p, p.still, (now + p.seed) / 6.6); b[o + 6] = 1 - go; b[o + 7] = p.v; b.set(p.col, o + 8); b[o + 11] = p.ride ? 0 : p.scale - 1; b[o + 12] = p.move;
    }
    for (const v of mesh) for (const q of v) { q.g.instanceCount = q.n; q.m.visible = q.n > 0; if (q.n) { q.b.clearUpdateRanges(); q.b.addUpdateRange(0, q.n * FL); q.b.needsUpdate = true; } }
  };
  Object.defineProperties(out, Object.getOwnPropertyDescriptors({ update, near, cross, add: o => { person(o); return folk.at(-1); }, folk, addTile: add, dropTile: drop, get count() { return { gehend: folk.filter(p => p.L).length, sitzend: folk.filter(p => p.sit).length, wartend: folk.filter(p => p.stand).length }; }, tris: mesh.map(v => v.map(q => q.g.index.count / 3)) })); return out;
}
