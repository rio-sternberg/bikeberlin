import * as THREE from 'three/webgpu';
import { V } from './kit.js';
import { KERB } from './street.js';
import { makeRider } from './rider.js';
import { WHEEL } from './bike.js';
import { makeMap } from './map.js';
import { makeMenu } from './menu.js';

const { clamp, damp, lerp } = THREE.MathUtils;

export function makeRide({ city, ground, scene, camera, F, moving, sunAt, people, go: jump, figure, times, audio, wake }) {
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
    #hud .say{position:absolute;left:50%;top:84px;transform:translateX(-50%);background:#10151bb8;padding:9px 16px;border-radius:10px;font-size:15px;font-weight:600;opacity:0;transition:opacity .35s}#hud .place{pointer-events:auto;cursor:pointer}#hud .place canvas{transition:transform .15s}#hud .place:hover canvas{transform:scale(1.06)}#hud .stop{position:absolute;right:26px;top:24px;width:46px;height:46px;border-radius:12px;border:0;background:#10151bb8;color:#fff;cursor:pointer;pointer-events:auto;display:grid;place-items:center}#hud .stop:hover{background:#2a3541}#hud .src{position:absolute;right:30px;bottom:14px;font-size:11px;opacity:.75}#hud .src a{color:inherit;pointer-events:auto}
    @media(max-width:760px){#hud .keys{white-space:normal;width:80%;line-height:2}#hud .place canvas{width:76px;height:76px}#hud .src{left:28px;right:auto;bottom:6px}}</style>
    <div class="keys"><kbd>W</kbd>ride<kbd>A</kbd><kbd>D</kbd>steer<kbd>S</kbd>brake, hold to reverse<kbd>Shift</kbd>faster<kbd>E</kbd>bell<kbd>C</kbd>camera<kbd>M</kbd>map<kbd>Esc</kbd>menu</div><button class="stop" aria-label="Pause"><svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><rect x="3" y="2" width="4" height="14" rx="1.2"/><rect x="11" y="2" width="4" height="14" rx="1.2"/></svg></button>
    <div class="place"><canvas width="224" height="224"></canvas><div><b></b><small></small></div></div><div class="kmh"><span>0</span><small>km/h</small></div>
    <div class="src">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · Geoportal Berlin</div>`; ui.id = 'hud'; document.body.append(ui);
  const $ = q => ui.querySelector(q), keys = $('.keys'), kmh = $('.kmh span'), name = $('b'), sub = $('.place small'), map = $('canvas').getContext('2d');
  // the round map: streets of the loaded squares, painted again whenever new ones arrive
  const LAND = city.index.land, plan = document.createElement('canvas'), Z = 2, SZ = city.SPAN, box = { x: 0, y: 0, v: -1, at: 0 }; plan.width = plan.height = SZ * Z;
  const paint = () => { const [X, Y] = city.origin, g = plan.getContext('2d'), pic = city.landTex.image; box.x = X; box.y = Y; box.v = city.version; g.globalAlpha = 1; g.fillStyle = '#28323c'; g.fillRect(0, 0, SZ * Z, SZ * Z); g.imageSmoothingEnabled = true; g.globalAlpha = .75; g.filter = 'brightness(.62)'; g.drawImage(pic, (X - LAND.x) / LAND.px, LAND.h - (Y + SZ - LAND.y) / LAND.px, SZ / LAND.px, SZ / LAND.px, 0, 0, SZ * Z, SZ * Z); g.filter = 'none'; g.globalAlpha = 1; g.lineCap = g.lineJoin = 'round';
    const did = new Set(); for (const t of city.nearTiles()) for (const w of t.near.ways) { if (did.has(w.id) || !/^(primary|secondary|tertiary|residential)$/.test(w.t.highway)) continue; did.add(w.id); g.strokeStyle = '#e8edf2'; g.lineWidth = (w.t.highway === 'residential' ? 7 : 11) * Z / 1.6; g.beginPath(); w.p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((x - X) * Z, (Y + SZ - y) * Z)); g.stroke(); } };
  // map and pause menu: the city stands still while one of them is open
  const PLACES = { 'Eberswalder Straße': [-94.6, -183], 'Alexanderplatz': [144, -2095], 'Brandenburg Gate': [-2212, -2732], 'Oberbaumbrücke': [2128, -4508], 'Kottbusser Tor': [304, -4702], 'Tempelhofer Feld': [351, -7196], 'Ku’damm': [-5502, -4082], 'Victory Column': [-4151, -2889] };
  const rested = () => { key.clear(); drag = null; const p = big.on || menu.on; s.paused = p; audio.pause(p); ui.style.opacity = p ? 0 : 1; wake(); };
  const big = makeMap({ city, state: s, places: PLACES, travel: (x, y) => jump(x, y, true), changed: v => { if (v && menu.on) menu.open(false); rested(); } });
  const menu = makeMenu({ changed: () => rested(), rows: [['Resume', () => menu.open(false)], ['Map', () => big.open(true)], ['Camera', () => view(s.cam + 1), () => CAMS[s.cam].name], ['Time of day', () => times.next().then(() => menu.fresh()), () => times.name], ['Sound', () => audio.toggle(), () => audio.on ? 'On' : 'Off']],
    keys: [['W A S D', 'ride, steer, brake (or arrow keys)'], ['S', 'hold when standing to roll back'], ['Shift', 'pedal harder'], ['T', 'e-boost, up to 60 km/h'], ['Space', 'brake'], ['E', 'bell'], ['C', 'change camera, mouse wheel for distance'], ['Mouse', 'drag to look around'], ['M', 'map: click to ride from there'], ['N', 'afternoon, evening, night'], ['V', 'sound on or off'], ['H', 'hide this help while riding'], ['Esc', 'pause']] });
  $('.place').onclick = () => big.open(true); $('.stop').onclick = () => menu.open(true);
  // puts the bike on the nearest street, facing along it
  const settle = (x, y) => { let best = null; for (const t of city.nearTiles(x, y, 260)) for (const w of t.near.ways) if (/^(secondary|tertiary|residential|primary)$/.test(w.t.highway)) for (let i = 1; i < w.p.length; i++) { const a = w.p[i - 1], b = w.p[i], dx = b[0] - a[0], dy = b[1] - a[1], k = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), X = a[0] + dx * k, Y = a[1] + dy * k, d = Math.hypot(X - x, Y - y) + (Math.hypot(dx, dy) < 12 ? 15 : 0); if ((!best || d < best[0]) && F.has(X, Y) && F.wallAt(X, Y) > 1.5 && city.ring(X, Y)) best = [d, X, Y, Math.atan2(dy, dx)]; } if (best) { const [, X, Y, a] = best; s.dry = null; const q = [1.3, .6, 0, -.7, -1.4, 2].find(q => !hit(X + Math.sin(a) * q, Y - Math.cos(a) * q) && !hit(X + Math.sin(a) * q + Math.cos(a), Y - Math.cos(a) * q + Math.sin(a))) ?? 0; Object.assign(s, { x: X + Math.sin(a) * q, y: Y - Math.cos(a) * q, a }); } else Object.assign(s, { x, y }); Object.assign(s, { v: 0, steer: 0, lean: 0, pitch: 0, yaw: 0, tilt: 0, bump: 0, dry: null, h: road(s.x, s.y) }); snap = true; box.v = -1; };
  const toast = document.createElement('div'); toast.className = 'say'; ui.append(toast); let hush; const say = t => { toast.textContent = t; toast.style.opacity = 1; clearTimeout(hush); hush = setTimeout(() => { toast.style.opacity = 0; }, 1600); };
  let tick = 0, moved = 0;
  const hud = dt => {
    kmh.textContent = Math.round(Math.abs(s.v) * 3.6); if ((tick -= dt) < 0) { tick = .25; const [a, b] = nearest(); name.textContent = a?.[0] ?? ''; sub.textContent = s.hint || (b && b[1] < 28 ? `near ${b[0]}` : city.district(s.x, s.y)); }
    if (box.v !== city.version && (box.at -= dt) < 0) { box.at = 1.2; paint(); }
    map.save(); map.clearRect(0, 0, 224, 224); map.translate(112, 112); map.rotate(s.a - Math.PI / 2); map.scale(.85, .85); map.drawImage(plan, -(s.x - box.x) * Z, -(box.y + SZ - s.y) * Z); map.restore(); map.fillStyle = '#ff5a36'; map.strokeStyle = '#fff'; map.lineWidth = 3; map.beginPath(); map.moveTo(112, 96); map.lineTo(123, 125); map.lineTo(112, 118); map.lineTo(101, 125); map.closePath(); map.fill(); map.stroke();
  };

  // T: the motor helps up to 60 km/h. Cars, people and houses stay solid.
  const turbo = on => { s.turbo = on; say(on ? 'E-boost on' : 'E-boost off'); };
  const CAMS = [{ name: 'Handlebar' }, { name: 'Behind', at: [0, 3.2, 1.9, 1.15, 2.5] }, { name: 'Overview', at: [0, 13, 11, .5, 9] }, { name: 'Side', at: [-Math.PI * .5, 3.4, 1.15, .95, .3] }, { name: 'Front', at: [Math.PI * .86, 3.6, 1.35, 1.1, 0] }];
  const view = i => { s.cam = (i + CAMS.length) % CAMS.length; s.first = s.cam === 0; s.yaw = s.tilt = 0; s.zoom = 1; snap = true; say(CAMS[s.cam].name + ' view'); };
  addEventListener('wheel', e => { if (!s.first && !s.paused) s.zoom = clamp(s.zoom * Math.exp(e.deltaY * .0015), .45, 2.6); }, { passive: true });
  const CODE = { KeyW: 'go', ArrowUp: 'go', KeyS: 'stop', ArrowDown: 'stop', Space: 'hold', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'fast', ShiftRight: 'fast' };
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; const k = CODE[e.code]; if (big.flying) return;
    if (!e.repeat) { if (e.code === 'Escape' || e.code === 'KeyP') { if (big.on) big.open(false); else menu.open(!menu.on); e.preventDefault(); return; } if (e.code === 'KeyM' || e.code === 'KeyK') return big.open(!big.on); if (e.code === 'KeyV') { audio.toggle(); menu.fresh(); return say(audio.on ? 'Sound on' : 'Sound off'); } if (e.code === 'KeyC' && !big.on) { view(s.cam + 1); return menu.fresh(); } if (e.code === 'KeyN' && !big.on) return times.next().then(menu.fresh); }
    if (s.paused) return; if (k) { key.add(k); e.preventDefault(); } else if (e.repeat) return; else if (e.code === 'KeyT') turbo(!s.turbo); else if (e.code === 'KeyE') audio.bell(); else if (e.code === 'KeyH') keys.style.opacity = keys.style.opacity === '0' ? 1 : 0; });
  addEventListener('keyup', e => key.delete(CODE[e.code])); addEventListener('blur', () => key.clear()); document.addEventListener('visibilitychange', () => { if (document.hidden && !big.on) menu.open(true); });
  let drag = null, snap = true; addEventListener('pointerdown', e => { if (!s.paused && !e.target.closest?.('button,a,.place')) drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { drag = null; }); addEventListener('pointermove', e => { if (!drag) return; s.yaw = clamp(s.yaw - (e.clientX - drag[0]) * .005, -2.6, 2.6); s.tilt = clamp(s.tilt - (e.clientY - drag[1]) * .004, -.5, .9); drag = [e.clientX, e.clientY]; });

  const hit = (x, y) => { // what the bike would run into, with the direction out of it
    const { cars, round } = city.around(x, y); for (const [cx, cy, a, l, w] of cars) { const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy > 12) continue; const c = Math.cos(a), n = Math.sin(a), u = dx * c + dy * n, v = -dx * n + dy * c, pu = l + .3 - Math.abs(u), pv = w + .3 - Math.abs(v); if (pu > 0 && pv > 0) return pu < pv ? [c * Math.sign(u), n * Math.sign(u), pu] : [-n * Math.sign(v), c * Math.sign(v), pv]; }
    for (const [cx, cy, a, l, w] of moving) { const dx = x - cx, dy = y - cy, c = Math.cos(a), n = Math.sin(a), u = dx * c + dy * n, v = -dx * n + dy * c, pu = l + .3 - Math.abs(u), pv = w + .3 - Math.abs(v); if (pu > 0 && pv > 0) return pu < pv ? [c * Math.sign(u), n * Math.sign(u), pu] : [-n * Math.sign(v), c * Math.sign(v), pv]; }
    for (const [cx, cy, r] of round) { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d < r + .3) return [dx / (d || 1), dy / (d || 1), r + .3 - d]; }
    for (const [cx, cy, r, p] of people.near) { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d < r + .3) { p.stop = 1.5; return [dx / (d || 1), dy / (d || 1), r + .3 - d]; } }
    const w = F.wallAt(x, y); if (w < .55) { const e = .5, gx = F.wallAt(x + e, y) - F.wallAt(x - e, y), gy = F.wallAt(x, y + e) - F.wallAt(x, y - e), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l, .55 - w]; }
    if (s.dry && (F.wet(x, y) && F.roadAt(x, y) > 2.4 || !city.ring(x, y) || !F.has(x, y))) { const dx = s.dry[0] - x, dy = s.dry[1] - y, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l, l]; } return null;
  };
  const eye = V(), aim = V(), p = V(), seat = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  let rest = 0; const step = dt => {
    const go = key.has('go'), back = key.has('stop'), stop = back || key.has('hold'), fast = key.has('fast') || s.turbo, top = s.turbo ? 16.7 : fast ? 8.6 : 6.1;
    // S brakes; held on at a standstill it walks the bike backwards. Space only ever brakes.
    rest = s.v === 0 && back ? rest + dt : back ? rest : 0;
    if (s.v < 0) s.v = back && !go ? Math.max(-1.4, s.v - 1.3 * dt) : Math.min(0, s.v + (stop || go ? 5.2 : 1.6) * dt); else if (back && rest > .25 && !go) s.v = -.02; else if (stop) s.v = Math.max(0, s.v - (s.v > 9 ? 8.5 : 5.2) * dt); else if (go && s.v < top) s.v += (s.turbo ? 4.2 : fast ? 2.1 : 1.6) * (1 - (s.v / top) ** 3) * dt + .02 * dt; else s.v = Math.max(0, s.v - (.16 + .012 * s.v * s.v) * dt);
    if (s.v > .3) s.v = Math.max(0, s.v - Math.sin(s.pitch) * 9.81 * .5 * dt);
    const want = ((key.has('left') ? 1 : 0) - (key.has('right') ? 1 : 0)) * lerp(.62, .085, clamp(s.v / 7, 0, 1) ** .6) * Math.min(1, 11 / Math.max(1, s.v)); s.steer = damp(s.steer, want, 5, dt); const turn = s.v * Math.tan(s.steer) / 1.06; s.a += turn * dt; s.lean = damp(s.lean, clamp(Math.atan(s.v * turn / 9.81), -.55, .55), 7, dt);
    s.hint = city.ring(s.x + Math.cos(s.a) * 7, s.y + Math.sin(s.a) * 7) ? '' : 'The map ends here';
    // in steps of at most a hand's breadth, so nothing is ever jumped over
    for (let n = Math.max(1, Math.ceil(Math.abs(s.v) * dt / .16)), q = dt / n, m = 0; m < n; m++) { s.x += Math.cos(s.a) * s.v * q; s.y += Math.sin(s.a) * s.v * q;
      for (let i = 0; i < 3; i++) { const h = hit(s.x, s.y); if (!h) break; s.x += h[0] * h[2]; s.y += h[1] * h[2]; const into = -(Math.cos(s.a) * h[0] + Math.sin(s.a) * h[1]) * (s.v < 0 ? -1 : 1); if (into > 0 && s.v < 0) s.v *= 1 - Math.min(1, into * into * q * 16); else if (into > 0) { if (s.v > 3 && into > .35) { audio.thud(Math.min(1, s.v * into / 12)); s.v *= 1 - into * .85; } const side = Math.sign(Math.cos(s.a) * h[1] - Math.sin(s.a) * h[0]); s.a += side * Math.min(.05, into * s.v * q * .9); s.v *= 1 - Math.min(1, into * into * q * 16); } } }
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
  return { state: s, key, step, view, CAMS, say, hit, settle, turbo, map: big, menu, PLACES, get paused() { return s.paused; }, root: rider.root };
}
