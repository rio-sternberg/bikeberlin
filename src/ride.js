import * as THREE from 'three/webgpu';
import { V } from './kit.js';
import { KERB } from './street.js';
import { makeRider } from './rider.js';
import { WHEEL } from './bike.js';

const { clamp, damp, lerp } = THREE.MathUtils;

export function makeRide({ city, ground, scene, camera, F, moving, sunAt, people, go: jump, figure }) {
  const rider = makeRider(figure); scene.add(rider.root);
  const s = { x: -94.6, y: -183.0, a: Math.atan2(118, 82), dry: null, v: 0, steer: 0, lean: 0, crank: .6, roll: 0, h: 0, pitch: 0, first: true, yaw: 0, tilt: 0, bump: 0, hint: '', cam: 0, zoom: 1 }, key = new Set();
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
    #hud .say{position:absolute;left:50%;top:84px;transform:translateX(-50%);background:#10151bb8;padding:9px 16px;border-radius:10px;font-size:15px;font-weight:600;opacity:0;transition:opacity .35s}#hud .src{position:absolute;right:30px;bottom:14px;font-size:11px;opacity:.75}#hud .src a{color:inherit;pointer-events:auto}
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
  const toast = document.createElement('div'); toast.className = 'say'; ui.append(toast); let hush; const say = t => { toast.textContent = t; toast.style.opacity = 1; clearTimeout(hush); hush = setTimeout(() => { toast.style.opacity = 0; }, 1600); };
  let tick = 0, moved = 0;
  const hud = dt => {
    kmh.textContent = Math.round(Math.abs(s.v) * 3.6); if ((tick -= dt) < 0) { tick = .25; const [a, b] = nearest(); name.textContent = a?.[0] ?? ''; sub.textContent = s.hint || (b && b[1] < 28 ? `Ecke ${b[0]}` : city.district(s.x, s.y)); }
    if (box.v !== city.version && (box.at -= dt) < 0) { box.at = 1.2; paint(); }
    map.save(); map.clearRect(0, 0, 224, 224); map.translate(112, 112); map.rotate(s.a - Math.PI / 2); map.scale(.85, .85); map.drawImage(plan, -(s.x - box.x) * Z, -(box.y + SZ - s.y) * Z); map.restore(); map.fillStyle = '#ff5a36'; map.strokeStyle = '#fff'; map.lineWidth = 3; map.beginPath(); map.moveTo(112, 96); map.lineTo(123, 125); map.lineTo(112, 118); map.lineTo(101, 125); map.closePath(); map.fill(); map.stroke();
  };

  // cheat: T rides at 160 km/h straight through houses, cars and water; switching it off puts the bike back on a street
  const turbo = on => { s.turbo = on; if (!on) { s.v = Math.min(s.v, 6); if (F.wallAt(s.x, s.y) < 1 || F.roadAt(s.x, s.y) > 3 || hit(s.x, s.y)) settle(s.x, s.y); } };
  const CAMS = [{ name: 'Handlebar' }, { name: 'Behind', at: [0, 3.2, 1.9, 1.15, 2.5] }, { name: 'Overview', at: [0, 13, 11, .5, 9] }, { name: 'Side', at: [Math.PI * .5, 3.4, 1.15, .95, .3] }, { name: 'Front', at: [Math.PI * .86, 3.6, 1.35, 1.1, 0] }];
  const view = i => { s.cam = (i + CAMS.length) % CAMS.length; s.first = s.cam === 0; s.yaw = s.tilt = 0; s.zoom = 1; snap = true; say(CAMS[s.cam].name + ' view'); };
  addEventListener('wheel', e => { if (!s.first && e.target.tagName === 'CANVAS' && !big.contains(e.target)) s.zoom = clamp(s.zoom * Math.exp(e.deltaY * .0015), .45, 2.6); }, { passive: true });
  const CODE = { KeyW: 'go', ArrowUp: 'go', KeyS: 'stop', ArrowDown: 'stop', Space: 'hold', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'fast', ShiftRight: 'fast' };
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; const k = CODE[e.code]; if (k && big.classList.contains('on')) return; if (k) { key.add(k); e.preventDefault(); } else if (e.code === 'KeyT' && !e.repeat) turbo(!s.turbo); else if (e.code === 'KeyC' && !e.repeat) { view(s.cam + 1); } else if (e.code === 'KeyK' && !e.repeat) flip(!big.classList.contains('on')); else if (e.code === 'Escape') flip(false); else if (e.code === 'KeyH' && !e.repeat) keys.style.opacity = keys.style.opacity === '0' ? 1 : 0; });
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
  const eye = V(), aim = V(), p = V(), seat = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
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
    if (s.first) { eye.set(Math.sin(s.crank) * (go ? .006 : 0), 1.6 + bob + s.bump, -.5); g.localToWorld(eye); camera.position.copy(eye); eul.set(-s.pitch * .7 + .17 - s.tilt, s.a + Math.PI / 2 + s.yaw + s.steer * .35, -s.lean * .55); aim.set(0, 0, 1).applyEuler(eul).add(eye); camera.up.set(0, 1, 0).applyAxisAngle(p.set(cx, 0, -cy), s.lean * -.55); camera.lookAt(aim); }
    else { // the other views circle round the rider: [turned by, distance, height, how high to look, how far ahead]
      const [turned, far, high, look, ahead] = CAMS[s.cam].at, a = s.a + turned + s.yaw * 1.4, r = (far + Math.abs(s.v) * (turned ? .02 : .08)) * s.zoom, h = Math.max(.35, high * (s.cam === 2 ? s.zoom : 1) + s.tilt * r * .8);
      seat.set(s.x - Math.cos(a) * r, 0, -s.y + Math.sin(a) * r); seat.y = Math.max(s.h + h, ground(seat.x, -seat.z) + .35); p.set(s.x, s.h + Math.min(1.5, h), -s.y);
      if (h < 9) { let k = 1; for (let i = 1; i <= 8; i++) if (F.wallAt(lerp(p.x, seat.x, i / 8), -lerp(p.z, seat.z, i / 8)) < .4) { k = Math.max(.25, (i - 1) / 8); break; } seat.lerp(p, 1 - k); } // never look through a house
      const f = snap ? 1 : 1 - Math.exp(-(turned ? 14 : 8) * dt); eye.lerp(seat, f); // following in the rider's own frame, so speed does not leave the camera behind
      if (!snap) eye.add(p.set(cx * s.v * dt, 0, -cy * s.v * dt).multiplyScalar(1 - f)); camera.up.set(0, 1, 0); camera.position.copy(eye); camera.lookAt(s.x + cx * ahead, s.h + look, -s.y - cy * ahead); }
    snap = false; sunAt(s.x + cx * 42, s.y + cy * 42); hud(dt);
  };
  return { state: s, key, step, view, CAMS, say, hit, settle, map: flip, PLACES, root: rider.root };
}
