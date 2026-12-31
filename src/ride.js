import * as THREE from 'three/webgpu';
import { attribute, float, mx_noise_float, positionLocal, vec3 } from 'three/tsl';
import { Kit, V, kitMaterial } from './kit.js';
import { FRONT, REAR, WHEEL, forkKit, frameKit, wheelKit } from './bike.js';
import { KERB } from './street.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cap, ell, melt, sculpt, slab } from './sculpt.js';

const { clamp, damp, lerp } = THREE.MathUtils, UP = V(0, 1, 0), CREAM = '#cfc5a8';

function makeRider() {
  const metal = kitMaterial(), cloth = new THREE.MeshStandardNodeMaterial({ roughness: .92, side: THREE.DoubleSide }), p = positionLocal;
  const weave = mx_noise_float(p.mul(420)).mul(.1), fold = mx_noise_float(p.mul(vec3(14, 7, 14))).mul(.24); cloth.colorNode = attribute('color', 'vec3').mul(float(1).add(weave).add(fold));
  const root = new THREE.Group(); root.rotation.order = 'YXZ';
  const glove = {}, leather = new THREE.MeshStandardNodeMaterial({ roughness: .62 }); leather.colorNode = attribute('color', 'vec3').mul(mx_noise_float(p.mul(900)).mul(.22).add(mx_noise_float(p.mul(120)).mul(.16)).add(1));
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
    const g = V(s * .272, 1.053, .237).sub(piv), t = V(s * .7, -.04, -.7).normalize(), f = V(s * .7, 0, .7), u = V(0, 1, 0), at = (a, b, c) => g.clone().addScaledVector(t, a).addScaledVector(f, b).addScaledVector(u, c); wrist.push(at(-.004, -.125, .012));
    if (!glove.geo) { // one soft leather glove, modelled once and mirrored: x along the grip, y up, z towards the fingers
      const fingers = [0, 1, 2, 3].map(i => { const o = -.034 + i * .0232, r = [.0113, .0119, .0116, .0102][i], w = i === 3 ? .92 : 1; return melt([cap([o, .024, -.03], [o, .037 * w, .006], r * 1.08, r), cap([o, .037 * w, .006], [o, .02, .0355 * w], r, r * .97), cap([o, .02, .0355 * w], [o, -.012, .034 * w], r * .97, r * .92), cap([o, -.012, .034 * w], [o, -.026, .012], r * .92, r * .84), ell([o, .031, -.026], [.0118, .0098, .013])], .007); });
      const palm = melt([slab([0, .0225, -.056], [.0445, .0135, .034], .0125, -.12), cap([-.002, .014, -.085], [-.002, .01, -.13], .0275, .029, 1.12, .82), ell([-.036, .008, -.058], [.017, .017, .03])], .024), thumb = melt([cap([-.04, .01, -.055], [-.057, .008, -.02], .0145, .0135), cap([-.057, .008, -.02], [-.053, -.014, .011], .0135, .0112)], .01), cuff = cap([-.002, .011, -.118], [-.002, .009, -.142], .0345, .037, 1.08, .9);
      const geo = sculpt(melt([melt([palm, ...fingers, thumb], .0075), cuff], .006), [-.085, -.05, -.185], [.068, .066, .06], .0026), q = geo.attributes.position, col = new Float32Array(q.count * 3), L = new THREE.Color('#2b2824'), D = new THREE.Color('#171615'), P = new THREE.Color('#4a4238'), S = new THREE.Color('#8b7c62'), c = new THREE.Color();
      for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), n = Math.round((x + .034) / .0232), o = -.034 + Math.max(0, Math.min(3, n)) * .0232, gap = Math.abs(Math.abs(x - o) - .0116), seam = (v, w = .0011) => Math.abs(v) < w; c.copy(L); if (z > -.042 && z < -.012 && Math.abs(x - o) < .0088 && y > .026) c.copy(P); if (z < -.113) c.copy(D); if (gap < .0016 && z > -.03 && z < .05) c.multiplyScalar(.45); if (y > .02 && z < -.045 && z > -.108) for (const v of [-.022, 0, .022]) if (seam(x - v * (1 + (z + .045) * 4)) && Math.sin(z * 1800) > -.2) c.copy(S); if (seam(z + .112, .0013) || (seam(z + .127, .001) && y > 0)) c.copy(S); if (z < -.119 && z > -.137 && x > .004 && y > .012) c.copy(P).multiplyScalar(.7); c.toArray(col, i * 3); }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); glove.geo = geo;
    }
    const geo = glove.geo.clone(), m = new THREE.Matrix4().makeBasis(t, u, f).setPosition(g); geo.applyMatrix4(m); if (m.determinant() < 0) { const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; } geo.computeVertexNormals();
    const h = new THREE.Mesh(geo, leather); h.castShadow = h.receiveShadow = true; h.frustumCulled = false; hands.add(h);
  }
  // bike computer on the stem: speed, clock-like and lit at night
  const pad = document.createElement('canvas'); pad.width = 256; pad.height = 176; const pg = pad.getContext('2d'), pt = new THREE.CanvasTexture(pad); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8;
  { const k = new Kit(1.5), up = V(0, .55, .835), n = V(0, .835, -.55), c = V(0, 1.092, .362).sub(piv), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), up, n)), body = new RoundedBoxGeometry(.128, .094, .026, 4, .01).applyQuaternion(q).translate(...c), foot = new RoundedBoxGeometry(.05, .05, .05, 3, .01).applyQuaternion(q).translate(...c.clone().addScaledVector(n, -.03)); k.add(body, '#1b1c1e').add(foot, '#121314'); for (const s of [-1, 1]) k.path([c.clone().add(V(s * .05, -.012, .03)), c.clone().add(V(s * .085, -.02, .06)), c.clone().add(V(s * .07, -.09, .1)), c.clone().add(V(s * .015, -.2, .07))], .004, '#0f1011', 24, 8); mesh(k, metal, fork);
    const sm = new THREE.MeshStandardNodeMaterial({ roughness: .12, map: pt, emissiveMap: pt, emissive: '#ffffff', emissiveIntensity: .55 }), scr = new THREE.Mesh(new THREE.PlaneGeometry(.108, .074).applyQuaternion(q).translate(...c.clone().addScaledVector(n, .0133)), sm); scr.frustumCulled = false; fork.add(scr); }
  let shown = -1; const speedo = v => { if (v === shown) return; shown = v; pg.fillStyle = '#0b0d0f'; pg.fillRect(0, 0, 256, 176); pg.fillStyle = '#eef3f5'; pg.textBaseline = 'alphabetic'; pg.textAlign = 'right'; pg.font = '700 118px "Helvetica Neue",Arial'; pg.fillText(v, 164, 122); pg.textAlign = 'left'; pg.font = '600 27px "Helvetica Neue",Arial'; pg.fillStyle = '#aeb8bf'; pg.fillText('km/h', 176, 122); pg.strokeStyle = '#aeb8bf'; pg.lineWidth = 3; pg.strokeRect(182, 34, 42, 20); pg.fillRect(224, 40, 4, 8); pg.fillStyle = '#7ddc8a'; pg.fillRect(186, 38, 28, 12); pg.fillStyle = '#2b3238'; pg.fillRect(24, 146, 208, 5); pg.fillStyle = '#f0b400'; pg.fillRect(24, 146, 208 * Math.min(1, v / 32), 5); pt.needsUpdate = true; };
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
    speedo(Math.round(Math.abs(s.v) * 3.6));
    wheels[0].rotation.x = wheels[1].rotation.x = s.roll; crank.rotation.x = s.crank; fork.quaternion.setFromAxisAngle(axis, s.steer); fork.updateMatrix(); body.visible = !first;
    [-1, 1].forEach((sd, i) => {
      const a = s.crank + (sd > 0 ? 0 : Math.PI), ped = V(sd * .135, .29 + Math.cos(a) * .17, -.06 + Math.sin(a) * .17); pedals[i].position.set(0, ped.y, ped.z); const tilt = .12 + Math.sin(a) * .22, ank = ped.clone().add(V(-sd * .02, .1, -.075)), hip = V(sd * .085, .955, -.27), knee = joint(hip, ank, .44, .43, V(sd * .06, .25, 1));
      pose(legs[i][0], hip, knee); pose(legs[i][1], knee, ank); shoes[i].position.set(sd * .118, ped.y + .025, ped.z - .05); shoes[i].rotation.x = tilt;
      const w = wrist[i].clone().applyMatrix4(fork.matrix), sh = first ? V(sd * .2, 1.33, -.33) : V(sd * .185, 1.41, -.08), el = joint(sh, w, .3, .27, V(sd * .75, -.6, -.35)); pose(arms[i][0], sh, el); pose(arms[i][1], el, w); arms[i][0].visible = !first;
    });
  };
  return { root, update };
}

export function makeRide({ city, ground, scene, camera, F, moving, sunAt, people, go: jump }) {
  const rider = makeRider(); scene.add(rider.root);
  const s = { x: -94.6, y: -183.0, a: Math.atan2(118, 82), dry: null, v: 0, steer: 0, lean: 0, crank: .6, roll: 0, h: 0, pitch: 0, first: true, yaw: 0, tilt: 0, bump: 0, hint: '' }, key = new Set();
  const road = (x, y) => ground(x, y) + (F.roadAt(x, y) > 0 ? KERB : 0); s.h = road(s.x, s.y);

  // street names
  let named = [], namedAt = null; const names = () => { if (namedAt && namedAt[2] === city.version && Math.hypot(namedAt[0] - s.x, namedAt[1] - s.y) < 60) return; namedAt = [s.x, s.y, city.version]; named = []; const did = new Set(); for (const t of city.nearTiles(s.x, s.y, 120)) for (const w of t.near.ways) if (w.t.name && !did.has(w.id)) { did.add(w.id); for (let i = 1; i < w.p.length; i++) named.push([w.p[i - 1], w.p[i], w.t.name]); } };
  const nearest = () => { names(); const best = new Map(); for (const [a, b, n] of named) { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((s.x - a[0]) * dx + (s.y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(s.x - a[0] - t * dx, s.y - a[1] - t * dy); if (d < (best.get(n) ?? 1e9)) best.set(n, d); } return [...best].sort((p, q) => p[1] - q[1]); };

  // small display on top of the picture
  const ui = document.createElement('div'); ui.innerHTML = `<style>
    #hud{position:fixed;inset:0;pointer-events:none;color:#fff;font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;text-shadow:0 1px 4px #0009}
    #hud .place{position:absolute;left:28px;bottom:26px;display:flex;gap:16px;align-items:center}#hud canvas{width:112px;height:112px;border-radius:50%;box-shadow:0 0 0 2px #fff6}
    #hud b{display:block;font-size:21px;font-weight:700}#hud small{font-size:14px;opacity:.85}#hud .kmh{position:absolute;right:30px;bottom:40px;font-size:46px;font-weight:700;font-variant-numeric:tabular-nums}#hud .kmh small{font-size:16px;font-weight:500;margin-left:6px}
    #hud .keys{position:absolute;left:50%;top:28px;transform:translateX(-50%);background:#10151bb8;padding:12px 20px;border-radius:12px;font-size:15px;transition:opacity .8s;white-space:nowrap;text-shadow:none}#hud kbd{font:700 13px ui-monospace,monospace;background:#fff;color:#111;border-radius:5px;padding:2px 7px;margin:0 4px 0 12px}#hud kbd:first-child{margin-left:0}
    #hud .src{position:absolute;right:30px;bottom:14px;font-size:11px;opacity:.75}#hud .src a{color:inherit;pointer-events:auto}
    @media(max-width:760px){#hud .keys{white-space:normal;width:80%;line-height:2}#hud .place canvas{width:76px;height:76px}#hud .src{left:28px;right:auto;bottom:6px}}</style>
    <div class="keys"><kbd>W</kbd>treten<kbd>A</kbd><kbd>D</kbd>lenken<kbd>S</kbd>bremsen, halten: rückwärts<kbd>Shift</kbd>schneller<kbd>T</kbd>Turbo<kbd>E</kbd>klingeln<kbd>C</kbd>Ansicht<kbd>N</kbd>Tag/Nacht<kbd>K</kbd>Karte<kbd>M</kbd>Ton<kbd>H</kbd>Hilfe</div>
    <div class="place"><canvas width="224" height="224"></canvas><div><b></b><small></small></div></div><div class="kmh"><span>0</span><small>km/h</small></div>
    <div class="src">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a> · Geoportal Berlin</div>`; ui.id = 'hud'; document.body.append(ui);
  const $ = q => ui.querySelector(q), keys = $('.keys'), kmh = $('.kmh span'), name = $('b'), sub = $('.place small'), map = $('canvas').getContext('2d');
  // the round map: streets of the loaded squares, painted again whenever new ones arrive
  const LAND = city.index.land, plan = document.createElement('canvas'), Z = 2, SZ = city.SPAN, box = { x: 0, y: 0, v: -1, at: 0 }; plan.width = plan.height = SZ * Z;
  const paint = () => { const [X, Y] = city.origin, g = plan.getContext('2d'), pic = city.landTex.image; box.x = X; box.y = Y; box.v = city.version; g.globalAlpha = 1; g.fillStyle = '#28323c'; g.fillRect(0, 0, SZ * Z, SZ * Z); g.imageSmoothingEnabled = true; g.globalAlpha = .75; g.filter = 'brightness(.62)'; g.drawImage(pic, (X - LAND.x) / LAND.px, LAND.h - (Y + SZ - LAND.y) / LAND.px, SZ / LAND.px, SZ / LAND.px, 0, 0, SZ * Z, SZ * Z); g.filter = 'none'; g.globalAlpha = 1; g.lineCap = g.lineJoin = 'round';
    const did = new Set(); for (const t of city.nearTiles()) for (const w of t.near.ways) { if (did.has(w.id) || !/^(primary|secondary|tertiary|residential)$/.test(w.t.highway)) continue; did.add(w.id); g.strokeStyle = '#e8edf2'; g.lineWidth = (w.t.highway === 'residential' ? 7 : 11) * Z / 1.6; g.beginPath(); w.p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x - X) * Z, (Y + SZ - y) * Z)); g.stroke(); } };
  // the big map: the whole ring, a click takes you there
  const big = document.createElement('div'); big.id = 'karte'; big.innerHTML = `<style>#karte{position:fixed;inset:0;display:none;place-items:center;background:#0c1116e6;font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;color:#fff;z-index:5}#karte.on{display:grid}#karte div{position:relative}#karte canvas{display:block;max-width:94vw;max-height:78vh;border-radius:14px;cursor:pointer}#karte p{margin:0 0 12px;font-size:17px;text-align:center}#karte nav{position:static;display:flex;gap:8px;justify-content:center;margin-top:12px;flex-wrap:wrap}#karte button{font:600 14px inherit;font-family:inherit;color:#111;background:#f0b400;border:0;border-radius:8px;padding:8px 13px;cursor:pointer}</style><div><p>Klick auf die Karte, um dort weiterzufahren</p><canvas width="1500" height="900"></canvas><nav></nav></div>`; document.body.append(big);
  const VIEW = (() => { const xs = city.index.ring.map(p => p[0]), ys = city.index.ring.map(p => p[1]), x0 = Math.min(...xs) - 250, x1 = Math.max(...xs) + 250, y0 = Math.min(...ys) - 250, y1 = Math.max(...ys) + 250, k = 1500 / (x1 - x0); return { x0, y1, k, h: Math.round((y1 - y0) * k), w: x1 - x0, H: y1 - y0 }; })(), bc = big.querySelector('canvas'); bc.height = VIEW.h;
  const PLACES = { 'Eberswalder Straße': [-94.6, -183], 'Alexanderplatz': [144, -2095], 'Brandenburger Tor': [-2212, -2732], 'Oberbaumbrücke': [2128, -4508], 'Kottbusser Tor': [304, -4702], 'Tempelhofer Feld': [351, -7196], 'Ku’damm': [-5502, -4082], 'Siegessäule': [-4151, -2889] };
  const chart = () => { const g = bc.getContext('2d'), P = (x, y) => [(x - VIEW.x0) * VIEW.k, (VIEW.y1 - y) * VIEW.k]; g.drawImage(city.landTex.image, (VIEW.x0 - LAND.x) / LAND.px, LAND.h - (VIEW.y1 - LAND.y) / LAND.px, VIEW.w / LAND.px, VIEW.H / LAND.px, 0, 0, 1500, VIEW.h); g.fillStyle = '#0c1116b0'; g.beginPath(); g.rect(0, 0, 1500, VIEW.h); city.index.ring.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(...p))); g.closePath(); g.fill('evenodd'); g.strokeStyle = '#f0b400'; g.lineWidth = 4; g.beginPath(); city.index.ring.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(...p))); g.closePath(); g.stroke();
    g.font = '600 19px "Avenir Next",system-ui'; g.textAlign = 'center'; for (const [n, p] of city.index.districts) { let a = 0, x = 0, y = 0; p.forEach((q, i) => { const w = p[(i + 1) % p.length], c = q[0] * w[1] - w[0] * q[1]; a += c; x += (q[0] + w[0]) * c; y += (q[1] + w[1]) * c; }); const [u, v] = P(x / a / 3, y / a / 3); if (!city.ring(x / a / 3, y / a / 3)) continue; g.strokeStyle = '#0c1116'; g.lineWidth = 4; g.strokeText(n, u, v); g.fillStyle = '#fff'; g.fillText(n, u, v); } const [u, v] = P(s.x, s.y); g.fillStyle = '#ff5a36'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(u, v, 11, 0, 7); g.fill(); g.stroke(); };
  const flip = on => { big.classList.toggle('on', on); if (on) { key.clear(); chart(); } }, travel = async (x, y) => { flip(false); await jump(x, y); }; for (const n in PLACES) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => travel(...PLACES[n]); big.querySelector('nav').append(b); }
  bc.onclick = e => { const q = bc.getBoundingClientRect(), x = VIEW.x0 + (e.clientX - q.left) / q.width * VIEW.w, y = VIEW.y1 - (e.clientY - q.top) / q.height * VIEW.H; if (city.ring(x, y)) travel(x, y); }; big.onclick = e => { if (e.target === big) flip(false); };
  // puts the bike on the nearest street, facing along it
  const settle = (x, y) => { let best = null; for (const t of city.nearTiles(x, y, 260)) for (const w of t.near.ways) if (/^(secondary|tertiary|residential|primary)$/.test(w.t.highway)) for (let i = 1; i < w.p.length; i++) { const a = w.p[i - 1], b = w.p[i], dx = b[0] - a[0], dy = b[1] - a[1], k = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), X = a[0] + dx * k, Y = a[1] + dy * k, d = Math.hypot(X - x, Y - y) + (Math.hypot(dx, dy) < 12 ? 15 : 0); if ((!best || d < best[0]) && F.has(X, Y) && F.wallAt(X, Y) > 1.5 && city.ring(X, Y)) best = [d, X, Y, Math.atan2(dy, dx)]; } if (best) { const [, X, Y, a] = best; s.dry = null; const q = [1.3, .6, 0, -.7, -1.4, 2].find(q => !hit(X + Math.sin(a) * q, Y - Math.cos(a) * q) && !hit(X + Math.sin(a) * q + Math.cos(a), Y - Math.cos(a) * q + Math.sin(a))) ?? 0; Object.assign(s, { x: X + Math.sin(a) * q, y: Y - Math.cos(a) * q, a }); } else Object.assign(s, { x, y }); Object.assign(s, { v: 0, steer: 0, lean: 0, pitch: 0, yaw: 0, tilt: 0, bump: 0, dry: null, h: road(s.x, s.y) }); snap = true; box.v = -1; };
  let tick = 0, moved = 0;
  const hud = dt => {
    kmh.textContent = Math.round(Math.abs(s.v) * 3.6); if ((tick -= dt) < 0) { tick = .25; const [a, b] = nearest(); name.textContent = a?.[0] ?? ''; sub.textContent = s.hint || (b && b[1] < 28 ? `Ecke ${b[0]}` : city.district(s.x, s.y)); }
    if (box.v !== city.version && (box.at -= dt) < 0) { box.at = 1.2; paint(); }
    map.save(); map.clearRect(0, 0, 224, 224); map.translate(112, 112); map.rotate(s.a - Math.PI / 2); map.scale(.85, .85); map.drawImage(plan, -(s.x - box.x) * Z, -(box.y + SZ - s.y) * Z); map.restore(); map.fillStyle = '#ff5a36'; map.strokeStyle = '#fff'; map.lineWidth = 3; map.beginPath(); map.moveTo(112, 96); map.lineTo(123, 125); map.lineTo(112, 118); map.lineTo(101, 125); map.closePath(); map.fill(); map.stroke();
  };

  // cheat: T rides at 160 km/h straight through houses, cars and water; switching it off puts the bike back on a street
  const turbo = on => { s.turbo = on; if (!on) { s.v = Math.min(s.v, 6); if (F.wallAt(s.x, s.y) < 1 || F.roadAt(s.x, s.y) > 3 || hit(s.x, s.y)) settle(s.x, s.y); } };
  const CODE = { KeyW: 'go', ArrowUp: 'go', KeyS: 'stop', ArrowDown: 'stop', Space: 'hold', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'fast', ShiftRight: 'fast' };
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; const k = CODE[e.code]; if (k && big.classList.contains('on')) return; if (k) { key.add(k); e.preventDefault(); } else if (e.code === 'KeyT' && !e.repeat) turbo(!s.turbo); else if (e.code === 'KeyC' && !e.repeat) { s.first = !s.first; snap = true; } else if (e.code === 'KeyK' && !e.repeat) flip(!big.classList.contains('on')); else if (e.code === 'Escape') flip(false); else if (e.code === 'KeyH' && !e.repeat) keys.style.opacity = keys.style.opacity === '0' ? 1 : 0; });
  addEventListener('keyup', e => key.delete(CODE[e.code])); addEventListener('blur', () => key.clear());
  let drag = null, snap = true; addEventListener('pointerdown', e => { if (!big.contains(e.target)) drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { drag = null; }); addEventListener('pointermove', e => { if (!drag) return; s.yaw = clamp(s.yaw - (e.clientX - drag[0]) * .005, -2.6, 2.6); s.tilt = clamp(s.tilt - (e.clientY - drag[1]) * .004, -.5, .9); drag = [e.clientX, e.clientY]; });

  const hit = (x, y) => { if (s.turbo && city.ring(x, y) && F.has(x, y)) return null; // what the bike would run into, with the direction out of it
    const { cars, round } = city.around(x, y); for (const [cx, cy, a, l, w] of cars) { const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy > 12) continue; const c = Math.cos(a), n = Math.sin(a), u = dx * c + dy * n, v = -dx * n + dy * c, pu = l + .3 - Math.abs(u), pv = w + .3 - Math.abs(v); if (pu > 0 && pv > 0) return pu < pv ? [c * Math.sign(u), n * Math.sign(u), pu] : [-n * Math.sign(v), c * Math.sign(v), pv]; }
    for (const [cx, cy, a, l, w] of moving) { const dx = x - cx, dy = y - cy, c = Math.cos(a), n = Math.sin(a), u = dx * c + dy * n, v = -dx * n + dy * c, pu = l + .3 - Math.abs(u), pv = w + .3 - Math.abs(v); if (pu > 0 && pv > 0) return pu < pv ? [c * Math.sign(u), n * Math.sign(u), pu] : [-n * Math.sign(v), c * Math.sign(v), pv]; }
    for (const [cx, cy, r] of round) { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d < r + .3) return [dx / (d || 1), dy / (d || 1), r + .3 - d]; }
    for (const [cx, cy, r, p] of people.near) { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d < r + .3) { p.stop = 1.5; return [dx / (d || 1), dy / (d || 1), r + .3 - d]; } }
    const w = F.wallAt(x, y); if (w < .55) { const e = .5, gx = F.wallAt(x + e, y) - F.wallAt(x - e, y), gy = F.wallAt(x, y + e) - F.wallAt(x, y - e), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l, .55 - w]; }
    if (s.dry && (F.wet(x, y) && F.roadAt(x, y) > 2.4 || !city.ring(x, y) || !F.has(x, y))) { const dx = s.dry[0] - x, dy = s.dry[1] - y, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l, l]; } return null;
  };
  const eye = V(), aim = V(), p = V(), back = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  let rest = 0; const step = dt => {
    const go = key.has('go'), back = key.has('stop'), stop = back || key.has('hold'), fast = key.has('fast') || s.turbo, top = s.turbo ? 44 : fast ? 8.6 : 6.1;
    // S brakes; held on at a standstill it walks the bike backwards. Space only ever brakes.
    rest = s.v === 0 && back ? rest + dt : back ? rest : 0;
    if (s.v < 0) s.v = back && !go ? Math.max(-1.4, s.v - 1.3 * dt) : Math.min(0, s.v + (stop || go ? 5.2 : 1.6) * dt); else if (back && rest > .25 && !go) s.v = -.02; else if (stop) s.v = Math.max(0, s.v - (s.turbo ? 40 : 5.2) * dt); else if (go && s.v < top) s.v += (s.turbo ? 18 : fast ? 2.1 : 1.6) * (1 - (s.v / top) ** 3) * dt + .02 * dt; else s.v = Math.max(0, s.v - (.16 + .012 * s.v * s.v) * dt);
    if (s.v > .3) s.v = Math.max(0, s.v - Math.sin(s.pitch) * 9.81 * .5 * dt);
    const want = ((key.has('left') ? 1 : 0) - (key.has('right') ? 1 : 0)) * lerp(.62, .085, clamp(s.v / 7, 0, 1) ** .6) * Math.min(1, 11 / Math.max(1, s.v)); s.steer = damp(s.steer, want, 5, dt); const turn = s.v * Math.tan(s.steer) / 1.06; s.a += turn * dt; s.lean = damp(s.lean, clamp(Math.atan(s.v * turn / 9.81), -.55, .55), 7, dt);
    s.x += Math.cos(s.a) * s.v * dt; s.y += Math.sin(s.a) * s.v * dt; s.hint = city.ring(s.x + Math.cos(s.a) * 7, s.y + Math.sin(s.a) * 7) ? '' : 'Hier endet die Karte';
    for (let i = 0; i < 3; i++) { const h = hit(s.x, s.y); if (!h) break; s.x += h[0] * h[2]; s.y += h[1] * h[2]; const into = -(Math.cos(s.a) * h[0] + Math.sin(s.a) * h[1]) * (s.v < 0 ? -1 : 1); if (into > 0 && s.v < 0) s.v *= 1 - Math.min(1, into * into * dt * 16); else if (into > 0) { const side = Math.sign(Math.cos(s.a) * h[1] - Math.sin(s.a) * h[0]); s.a += side * Math.min(.05, into * s.v * dt * .9); s.v *= 1 - Math.min(1, into * into * dt * 16); } }
    if (!s.dry || Math.hypot(s.dry[0] - s.x, s.dry[1] - s.y) > .4) { if (!(F.wet(s.x, s.y) && F.roadAt(s.x, s.y) > 2.4) && city.ring(s.x, s.y) && F.has(s.x, s.y)) s.dry = [s.x, s.y]; }
    const cx = Math.cos(s.a), cy = Math.sin(s.a), hf = road(s.x + cx * .55, s.y + cy * .55), hr = road(s.x - cx * .5, s.y - cy * .5), was = s.h; s.h = damp(s.h, (hf + hr) / 2, 16, dt); s.pitch = damp(s.pitch, Math.atan2(hf - hr, 1.05), 12, dt); s.bump = damp(s.bump, (s.h - was) * -.6, 9, dt);
    const on = F.dirAt(s.x, s.y)[2] || F.roadAt(s.x, s.y) > 0 ? 1 : .25, shake = on * Math.min(1, Math.abs(s.v) / 5) * .0035 * (Math.sin(s.roll * 23) + Math.sin(s.roll * 37 + 1));
    s.roll += s.v * dt / WHEEL; if (go && !stop && s.v >= 0) s.crank += Math.max(1.6, s.v / WHEEL * .52) * dt;
    if (s.v > 1.5 && (moved += dt) > 6 && moved < 6 + dt * 2) keys.style.opacity = 0;
    if (!drag) { s.yaw = damp(s.yaw, 0, s.v > .5 ? 1.6 : 0, dt); s.tilt = damp(s.tilt, 0, s.v > .5 ? 1.6 : 0, dt); }

    const g = rider.root; g.position.set(s.x, s.h + shake, -s.y); g.rotation.set(-s.pitch, s.a + Math.PI / 2, -s.lean); rider.update(s, s.first); g.updateMatrixWorld();
    const bob = go ? Math.sin(s.crank * 2) * .006 : 0;
    if (s.first) { eye.set(Math.sin(s.crank) * (go ? .006 : 0), 1.6 + bob + s.bump, -.5); g.localToWorld(eye); camera.position.copy(eye); eul.set(-s.pitch * .7 + .17 - s.tilt, s.a + Math.PI / 2 + s.yaw + s.steer * .35, -s.lean * .55); aim.set(0, 0, 1).applyEuler(eul).add(eye); camera.up.set(0, 1, 0).applyAxisAngle(p.set(cx, 0, -cy), s.lean * -.55); camera.up.x *= 1; camera.lookAt(aim); }
    else { const a = s.a + s.yaw * 1.2, r = 3.1 + s.v * .09; back.set(s.x - Math.cos(a) * r, s.h + 1.85 + s.tilt * 2, -s.y + Math.sin(a) * r); for (let i = 0; i < 6 && F.wallAt(back.x, -back.z) < .5; i++) back.lerp(p.set(s.x, s.h + 1.6, -s.y), .25); snap ? eye.copy(back) : eye.set(damp(eye.x, back.x, 7, dt), damp(eye.y, back.y, 7, dt), damp(eye.z, back.z, 7, dt)); camera.up.set(0, 1, 0); camera.position.copy(eye); camera.lookAt(aim.set(s.x + cx * 1.6, s.h + 1.2, -s.y - cy * 1.6)); }
    snap = false; sunAt(s.x + cx * 42, s.y + cy * 42); hud(dt);
  };
  return { state: s, key, step, hit, settle, map: flip, PLACES, root: rider.root };
}
