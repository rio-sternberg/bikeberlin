import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, positionLocal, vec3 } from 'three/tsl';
import { Kit, V, kitMaterial } from './kit.js';
import { FRONT, REAR, WHEEL, forkKit, frameKit, wheelKit } from './bike.js';
import { KERB } from './street.js';

const { clamp, damp, lerp } = THREE.MathUtils, UP = V(0, 1, 0), CREAM = '#cfc5a8';

function makeRider() {
  const metal = kitMaterial(), cloth = new THREE.MeshStandardNodeMaterial({ roughness: .92, side: THREE.DoubleSide }), p = positionLocal;
  const weave = mx_noise_float(p.mul(420)).mul(.1), fold = mx_noise_float(p.mul(vec3(14, 7, 14))).mul(.24); cloth.colorNode = attribute('color', 'vec3').mul(float(1).add(weave).add(fold));
  const root = new THREE.Group(); root.rotation.order = 'YXZ';
  const mesh = (kit, mat, to = root) => { const m = new THREE.Mesh(kit.done(), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; to.add(m); return m; };
  mesh(frameKit(CREAM), metal);
  const piv = V(0, 1, .3), axis = V(0, .28, -.1).normalize(), fork = new THREE.Group(); fork.position.copy(piv); root.add(fork);
  const fk = forkKit(CREAM); fk.l.forEach(g => g.translate(-piv.x, -piv.y, -piv.z)); mesh(fk, metal, fork);
  const wheels = [[root, V(0, WHEEL, REAR)], [fork, V(0, WHEEL, FRONT).sub(piv)]].map(([g, at]) => { const w = mesh(wheelKit(), metal, g); w.position.copy(at); return w; });
  const crank = new THREE.Group(); crank.position.set(0, .29, -.06); root.add(crank); { const k = new Kit(); k.add(new THREE.CylinderGeometry(.092, .092, .006, 36).rotateZ(Math.PI / 2).translate(.045, 0, 0), '#33363a'); for (const s of [-1, 1]) k.tube(V(s * .07, 0, 0), V(s * .085, s * .17, 0), .012, '#b4b7ba', .009); mesh(k, metal, crank); }
  const pedals = [-1, 1].map(s => mesh(new Kit().box(.1, .02, .085, s * .135, 0, 0, '#17181a'), metal));

  // gloves wrapped around the grips
  const hands = new THREE.Group(); fork.add(hands); const wrist = [];
  for (const s of [-1, 1]) {
    const k = new Kit(1.2), g = V(s * .272, 1.053, .237).sub(piv), t = V(s * .7, -.04, -.7).normalize(), f = V(s * .7, 0, .7), u = V(0, 1, 0), at = (a, b, c) => g.clone().addScaledVector(t, a).addScaledVector(f, b).addScaledVector(u, c), L = '#2b211b', S = '#3a2d24';
    for (let i = 0; i < 4; i++) { const o = -.036 + i * .0235, r = [.0108, .0114, .0112, .0098][i]; k.path([at(o, -.028, .03), at(o, .0, .038), at(o, .026, .03), at(o, .04, .006), at(o, .031, -.02), at(o, .008, -.028)], r, L, 22, 10); k.add(new THREE.SphereGeometry(r * 1.12, 12, 8).scale(1, .75, 1).translate(...at(o, .002, .0395)), S); }
    k.path([at(-.05, -.05, .012), at(-.062, -.02, .02), at(-.058, .012, .012), at(-.052, .03, -.004)], .0128, L, 18, 10);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(t, u, t.clone().cross(u))); k.add(new THREE.SphereGeometry(1, 22, 16).scale(.052, .0205, .05).applyQuaternion(q).translate(...at(-.002, -.045, .022)), L); k.add(new THREE.SphereGeometry(1, 16, 12).scale(.03, .006, .026).applyQuaternion(q).translate(...at(0, -.045, .0405)), S);
    k.tube(at(-.002, -.075, .018), at(-.004, -.125, .012), .034, L, .037, 20).tube(at(-.004, -.12, .012), at(-.004, -.132, .011), .039, S, .039, 20); mesh(k, cloth, hands); wrist.push(at(-.004, -.12, .012));
  }
  const limb = (len, r0, r1, c, n = 10) => { const pts = [[0, -r0 * .7], [r0 * .75, -r0 * .55], [r0, 0]]; for (let i = 1; i < n; i++) { const a = i / n; pts.push([lerp(r0, r1, a) * (1 + Math.sin(a * 21) * .025 + Math.sin(a * 3.1) * .07), a * len]); } pts.push([r1, len], [r1 * .75, len + r1 * .55], [0, len + r1 * .7]); const m = mesh(new Kit().lathe(pts, c, 0, 0, 0, 18), cloth); m.userData.len = len; return m; };
  const JK = '#2c3a4d', JE = '#1d2230', arms = [-1, 1].map(() => [limb(.3, .066, .052, JK), limb(.27, .052, .04, JK)]), legs = [-1, 1].map(() => [limb(.44, .088, .06, JE), limb(.43, .061, .043, JE)]);
  const shoes = [-1, 1].map(() => mesh(new Kit().ball(0, .035, .05, .05, '#e6e2d8', .85, .72, 2.5).box(.085, .022, .25, 0, .0, .05, '#cfcabf').ball(0, .06, -.03, .045, '#e6e2d8', .9, 1.1, 1.1), cloth));
  const body = new THREE.Group(); root.add(body); {
    const k = new Kit(1.4), c = [V(0, .93, -.3), V(0, 1.1, -.27), V(0, 1.3, -.17), V(0, 1.45, -.08), V(0, 1.52, -.03)], w = [.165, .16, .19, .19, .075], d = [.13, .115, .125, .1, .07], pos = [], ix = [], N = 28, R = 24, cv = new THREE.CatmullRomCurve3(c), fw = V(0, -.4, 1).normalize();
    for (let i = 0; i <= R; i++) { const t = i / R, o = cv.getPoint(t), j = Math.min(3, t * 4 | 0), e = t * 4 - j, s = e * e * (3 - 2 * e), W = lerp(w[j], w[j + 1], s), D = lerp(d[j], d[j + 1], s); for (let n = 0; n <= N; n++) { const a = n / N * 6.2832, m = 1 + Math.sin(t * 40 + Math.sin(a) * 2) * .012; pos.push(o.x + Math.cos(a) * W * m, o.y + Math.sin(a) * D * fw.y * m, o.z + Math.sin(a) * D * fw.z * m); if (i && n) { const v = i * (N + 1) + n; ix.push(v, v - 1, v - N - 1, v - 1, v - N - 2, v - N - 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); k.add(g, JK);
    for (const s of [-1, 1]) k.ball(s * .175, 1.425, -.09, .075, JK, 1, .95, 1); k.ball(0, .95, -.29, .165, JE, 1.02, .72, 1);
    const B = '#b0672c', E = '#7c4519'; k.box(.3, .42, .13, 0, 1.24, -.375, B, .33).box(.24, .2, .05, 0, 1.13, -.485, E, .33).box(.31, .1, .15, 0, 1.43, -.31, E, .33).box(.07, .025, .015, 0, 1.2, -.5, '#d9d2c0', .33); for (const s of [-1, 1]) k.path([V(s * .1, 1.44, -.24), V(s * .115, 1.5, -.1), V(s * .125, 1.42, .03), V(s * .13, 1.2, -.05), V(s * .13, 1.08, -.22)], .015, E, 24, 6);
    mesh(k, cloth, body);
    const h = new Kit(1.4), SK = '#b98563', HR = '#2a1d15'; h.tube(V(0, 1.49, -.05), V(0, 1.6, -.02), .052, SK, .05, 18).ball(0, 1.68, .01, .1, SK, .82, 1.12, .98).ball(0, 1.67, -.015, .102, HR, .86, 1.02, .92).ball(0, 1.645, .108, .016, SK, .8, 1.2, 1); for (const s of [-1, 1]) h.ball(s * .083, 1.665, 0, .022, SK, .4, 1.2, .8);
    const hp = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * 1.55; hp.push([Math.sin(a) * .118, Math.cos(a) * .118]); } hp.push([.104, -.006]); const g2 = new THREE.LatheGeometry(hp.map(q => new THREE.Vector2(...q)), 32).scale(.93, 1.02, 1.2).rotateX(-.08).translate(0, 1.715, 0); h.add(g2, '#e9e7e0'); for (const x of [-.05, 0, .05]) h.path([V(x, 1.795 - Math.abs(x) * .3, .085), V(x * 1.1, 1.838 - Math.abs(x) * .35, 0), V(x, 1.79 - Math.abs(x) * .3, -.09)], .0075, '#26282b', 14, 6); mesh(h, cloth, body);
  }
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.06, .035, .012), new THREE.MeshStandardNodeMaterial({ color: '#300', emissive: '#ff2010', emissiveIntensity: 4 })); lamp.position.set(0, .68, -.878); root.add(lamp);

  const q = new THREE.Quaternion(), d = V(), pose = (m, a, b) => { d.subVectors(b, a); const l = d.length(); m.position.copy(a); m.quaternion.copy(q.setFromUnitVectors(UP, d.divideScalar(l))); m.scale.set(1, l / m.userData.len, 1); };
  const joint = (a, b, l0, l1, hint) => { const v = b.clone().sub(a), l = Math.min(v.length(), l0 + l1 - .002); v.normalize(); const x = (l0 * l0 - l1 * l1 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l0 * l0 - x * x)), n = hint.clone().addScaledVector(v, -hint.dot(v)).normalize(); return a.clone().addScaledVector(v, x).addScaledVector(n, h); };
  const update = (s, first) => {
    wheels[0].rotation.x = wheels[1].rotation.x = s.roll; crank.rotation.x = s.crank; fork.quaternion.setFromAxisAngle(axis, s.steer); fork.updateMatrix(); body.visible = !first;
    [-1, 1].forEach((sd, i) => {
      const a = s.crank + (sd > 0 ? 0 : Math.PI), ped = V(sd * .135, .29 + Math.cos(a) * .17, -.06 + Math.sin(a) * .17); pedals[i].position.set(0, ped.y, ped.z); const tilt = .12 + Math.sin(a) * .22, ank = ped.clone().add(V(-sd * .02, .1, -.075)), hip = V(sd * .085, .955, -.27), knee = joint(hip, ank, .44, .43, V(sd * .06, .25, 1));
      pose(legs[i][0], hip, knee); pose(legs[i][1], knee, ank); shoes[i].position.set(sd * .118, ped.y + .025, ped.z - .05); shoes[i].rotation.x = tilt;
      const w = wrist[i].clone().applyMatrix4(fork.matrix), sh = first ? V(sd * .2, 1.33, -.33) : V(sd * .185, 1.41, -.08), el = joint(sh, w, .3, .27, V(sd * .75, -.6, -.35)); pose(arms[i][0], sh, el); pose(arms[i][1], el, w); arms[i][0].visible = !first;
    });
  };
  return { root, update };
}

export function makeRide({ world, ground, scene, camera, F, solids, sunAt, people }) {
  const rider = makeRider(); scene.add(rider.root);
  const s = { x: -94.6, y: -183.0, a: Math.atan2(118, 82), v: 0, steer: 0, lean: 0, crank: .6, roll: 0, h: 0, pitch: 0, first: true, yaw: 0, tilt: 0, bump: 0, hint: '' }, key = new Set();
  const road = (x, y) => ground(x, y) + (F.roadAt(x, y) > 0 ? KERB : 0); s.h = road(s.x, s.y);
  const cars = solids.cars, round = solids.round, moving = solids.moving ?? [];

  // street names
  const named = []; for (const w of world.ways) if (w.t.name && /^(primary|secondary|tertiary|residential|living_street|pedestrian|service)$/.test(w.t.highway)) for (let i = 1; i < w.p.length; i++) named.push([w.p[i - 1], w.p[i], w.t.name]);
  const nearest = () => { const best = new Map(); for (const [a, b, n] of named) { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((s.x - a[0]) * dx + (s.y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(s.x - a[0] - t * dx, s.y - a[1] - t * dy); if (d < (best.get(n) ?? 1e9)) best.set(n, d); } return [...best].sort((p, q) => p[1] - q[1]); };

  // small display on top of the picture
  const ui = document.createElement('div'); ui.innerHTML = `<style>
    #hud{position:fixed;inset:0;pointer-events:none;color:#fff;font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;text-shadow:0 1px 4px #0009}
    #hud .place{position:absolute;left:28px;bottom:26px;display:flex;gap:16px;align-items:center}#hud canvas{width:112px;height:112px;border-radius:50%;box-shadow:0 0 0 2px #fff6}
    #hud b{display:block;font-size:21px;font-weight:700}#hud small{font-size:14px;opacity:.85}#hud .kmh{position:absolute;right:30px;bottom:40px;font-size:46px;font-weight:700;font-variant-numeric:tabular-nums}#hud .kmh small{font-size:16px;font-weight:500;margin-left:6px}
    #hud .keys{position:absolute;left:50%;top:28px;transform:translateX(-50%);background:#10151bb8;padding:12px 20px;border-radius:12px;font-size:15px;transition:opacity .8s;white-space:nowrap;text-shadow:none}#hud kbd{font:700 13px ui-monospace,monospace;background:#fff;color:#111;border-radius:5px;padding:2px 7px;margin:0 4px 0 12px}#hud kbd:first-child{margin-left:0}
    #hud .src{position:absolute;right:30px;bottom:14px;font-size:11px;opacity:.75}#hud .src a{color:inherit;pointer-events:auto}
    @media(max-width:760px){#hud .keys{white-space:normal;width:80%;line-height:2}#hud .place canvas{width:76px;height:76px}#hud .src{left:28px;right:auto;bottom:6px}}</style>
    <div class="keys"><kbd>W</kbd>treten<kbd>A</kbd><kbd>D</kbd>lenken<kbd>S</kbd>bremsen<kbd>Shift</kbd>schneller<kbd>E</kbd>klingeln<kbd>C</kbd>Ansicht<kbd>N</kbd>Tag/Nacht<kbd>M</kbd>Ton<kbd>H</kbd>Hilfe</div>
    <div class="place"><canvas width="224" height="224"></canvas><div><b></b><small></small></div></div><div class="kmh"><span>0</span><small>km/h</small></div>
    <div class="src">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a> · Geoportal Berlin</div>`; ui.id = 'hud'; document.body.append(ui);
  const $ = q => ui.querySelector(q), keys = $('.keys'), kmh = $('.kmh span'), name = $('b'), sub = $('.place small'), map = $('canvas').getContext('2d');
  const plan = document.createElement('canvas'), Z = 2.2, H = 340; plan.width = plan.height = H * 2 * Z; { const g = plan.getContext('2d'); g.fillStyle = '#28323c'; g.fillRect(0, 0, plan.width, plan.height); g.lineCap = g.lineJoin = 'round'; for (const w of world.ways) { const car = /^(primary|secondary|tertiary|residential)$/.test(w.t.highway), u = w.t.railway === 'subway' && w.t.bridge; if (!car && !u) continue; g.strokeStyle = u ? '#f0b400' : '#e8edf2'; g.lineWidth = (u ? 3 : w.t.highway === 'residential' ? 7 : 11) * Z / 1.6; g.beginPath(); w.p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x + H) * Z, (H - y) * Z)); g.stroke(); } }
  let tick = 0, moved = 0;
  const hud = dt => {
    kmh.textContent = Math.round(s.v * 3.6); if ((tick -= dt) < 0) { tick = .25; const [a, b] = nearest(); name.textContent = a?.[0] ?? ''; sub.textContent = s.hint || (b && b[1] < 28 ? `Ecke ${b[0]}` : 'Prenzlauer Berg'); }
    map.save(); map.clearRect(0, 0, 224, 224); map.translate(112, 112); map.rotate(s.a - Math.PI / 2); map.scale(.85, .85); map.drawImage(plan, -(s.x + H) * Z, -(H - s.y) * Z); map.restore(); map.fillStyle = '#ff5a36'; map.strokeStyle = '#fff'; map.lineWidth = 3; map.beginPath(); map.moveTo(112, 96); map.lineTo(123, 125); map.lineTo(112, 118); map.lineTo(101, 125); map.closePath(); map.fill(); map.stroke();
  };

  const CODE = { KeyW: 'go', ArrowUp: 'go', KeyS: 'stop', ArrowDown: 'stop', Space: 'stop', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'fast', ShiftRight: 'fast' };
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; const k = CODE[e.code]; if (k) { key.add(k); e.preventDefault(); } else if (e.code === 'KeyC' && !e.repeat) { s.first = !s.first; snap = true; } else if (e.code === 'KeyH' && !e.repeat) keys.style.opacity = keys.style.opacity === '0' ? 1 : 0; });
  addEventListener('keyup', e => key.delete(CODE[e.code])); addEventListener('blur', () => key.clear());
  let drag = null, snap = true; addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { drag = null; }); addEventListener('pointermove', e => { if (!drag) return; s.yaw = clamp(s.yaw - (e.clientX - drag[0]) * .005, -2.6, 2.6); s.tilt = clamp(s.tilt - (e.clientY - drag[1]) * .004, -.5, .9); drag = [e.clientX, e.clientY]; });

  const hit = (x, y) => { // what the bike would run into, with the direction out of it
    for (const [cx, cy, a, l, w] of cars) { const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy > 12) continue; const c = Math.cos(a), n = Math.sin(a), u = dx * c + dy * n, v = -dx * n + dy * c, pu = l + .3 - Math.abs(u), pv = w + .3 - Math.abs(v); if (pu > 0 && pv > 0) return pu < pv ? [c * Math.sign(u), n * Math.sign(u), pu] : [-n * Math.sign(v), c * Math.sign(v), pv]; }
    for (const [cx, cy, a, l, w] of moving) { const dx = x - cx, dy = y - cy, c = Math.cos(a), n = Math.sin(a), u = dx * c + dy * n, v = -dx * n + dy * c, pu = l + .3 - Math.abs(u), pv = w + .3 - Math.abs(v); if (pu > 0 && pv > 0) return pu < pv ? [c * Math.sign(u), n * Math.sign(u), pu] : [-n * Math.sign(v), c * Math.sign(v), pv]; }
    for (const [cx, cy, r] of round) { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d < r + .3) return [dx / (d || 1), dy / (d || 1), r + .3 - d]; }
    for (const [cx, cy, r, p] of people.near) { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d < r + .3) { p.stop = 1.5; return [dx / (d || 1), dy / (d || 1), r + .3 - d]; } }
    const w = F.wallAt(x, y); if (w < .55) { const e = .5, gx = F.wallAt(x + e, y) - F.wallAt(x - e, y), gy = F.wallAt(x, y + e) - F.wallAt(x, y - e), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l, .55 - w]; }
    const d = Math.hypot(x, y); if (d > 300) return [-x / d, -y / d, d - 300]; return null;
  };
  const eye = V(), aim = V(), p = V(), back = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const step = dt => {
    const go = key.has('go'), stop = key.has('stop'), fast = key.has('fast'), top = fast ? 8.6 : 6.1;
    if (stop) s.v = Math.max(0, s.v - 5.2 * dt); else if (go && s.v < top) s.v += (fast ? 2.1 : 1.6) * (1 - (s.v / top) ** 3) * dt + .02 * dt; else s.v = Math.max(0, s.v - (.16 + .012 * s.v * s.v) * dt);
    s.v = Math.max(0, s.v - Math.sin(s.pitch) * 9.81 * .5 * dt * (s.v > .3 ? 1 : 0));
    const want = ((key.has('left') ? 1 : 0) - (key.has('right') ? 1 : 0)) * lerp(.62, .085, clamp(s.v / 7, 0, 1) ** .6); s.steer = damp(s.steer, want, 5, dt); const turn = s.v * Math.tan(s.steer) / 1.06; s.a += turn * dt; s.lean = damp(s.lean, Math.atan(s.v * turn / 9.81), 7, dt);
    s.x += Math.cos(s.a) * s.v * dt; s.y += Math.sin(s.a) * s.v * dt; s.hint = Math.hypot(s.x, s.y) > 292 ? 'Hier endet die Karte' : '';
    for (let i = 0; i < 3; i++) { const h = hit(s.x, s.y); if (!h) break; s.x += h[0] * h[2]; s.y += h[1] * h[2]; const into = -(Math.cos(s.a) * h[0] + Math.sin(s.a) * h[1]); if (into > 0) { const side = Math.sign(Math.cos(s.a) * h[1] - Math.sin(s.a) * h[0]); s.a += side * Math.min(.05, into * s.v * dt * .9); s.v *= 1 - Math.min(1, into * into * dt * 16); } }
    const cx = Math.cos(s.a), cy = Math.sin(s.a), hf = road(s.x + cx * .55, s.y + cy * .55), hr = road(s.x - cx * .5, s.y - cy * .5), was = s.h; s.h = damp(s.h, (hf + hr) / 2, 16, dt); s.pitch = damp(s.pitch, Math.atan2(hf - hr, 1.05), 12, dt); s.bump = damp(s.bump, (s.h - was) * -.6, 9, dt);
    const on = F.dirAt(s.x, s.y)[2] || F.roadAt(s.x, s.y) > 0 ? 1 : .25, shake = on * Math.min(1, s.v / 5) * .0035 * (Math.sin(s.roll * 23) + Math.sin(s.roll * 37 + 1));
    s.roll += s.v * dt / WHEEL; if (go && !stop) s.crank += Math.max(1.6, s.v / WHEEL * .52) * dt;
    if (s.v > 1.5 && (moved += dt) > 6 && moved < 6 + dt * 2) keys.style.opacity = 0;
    if (!drag) { s.yaw = damp(s.yaw, 0, s.v > .5 ? 1.6 : 0, dt); s.tilt = damp(s.tilt, 0, s.v > .5 ? 1.6 : 0, dt); }

    const g = rider.root; g.position.set(s.x, s.h + shake, -s.y); g.rotation.set(-s.pitch, s.a + Math.PI / 2, -s.lean); rider.update(s, s.first); g.updateMatrixWorld();
    const bob = go ? Math.sin(s.crank * 2) * .006 : 0;
    if (s.first) { eye.set(Math.sin(s.crank) * (go ? .006 : 0), 1.6 + bob + s.bump, -.5); g.localToWorld(eye); camera.position.copy(eye); eul.set(-s.pitch * .7 + .17 - s.tilt, s.a + Math.PI / 2 + s.yaw + s.steer * .35, -s.lean * .55); aim.set(0, 0, 1).applyEuler(eul).add(eye); camera.up.set(0, 1, 0).applyAxisAngle(p.set(cx, 0, -cy), s.lean * -.55); camera.up.x *= 1; camera.lookAt(aim); }
    else { const a = s.a + s.yaw * 1.2, r = 3.1 + s.v * .09; back.set(s.x - Math.cos(a) * r, s.h + 1.85 + s.tilt * 2, -s.y + Math.sin(a) * r); for (let i = 0; i < 6 && F.wallAt(back.x, -back.z) < .5; i++) back.lerp(p.set(s.x, s.h + 1.6, -s.y), .25); snap ? eye.copy(back) : eye.set(damp(eye.x, back.x, 7, dt), damp(eye.y, back.y, 7, dt), damp(eye.z, back.z, 7, dt)); camera.up.set(0, 1, 0); camera.position.copy(eye); camera.lookAt(aim.set(s.x + cx * 1.6, s.h + 1.2, -s.y - cy * 1.6)); }
    snap = false; sunAt(s.x + cx * 42, s.y + cy * 42); hud(dt);
  };
  return { state: s, key, step, hit };
}
