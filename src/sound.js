import { rng } from './random.js';
import { asset } from './tex.js';

// The sound of the ride. Nearly everything is cut from field recordings (public/sounds, see scripts/build_sounds.mjs) and tied to something you can see:
// there is no bed of noise underneath, a quiet street is quiet. Only wind, knocks, horns and the train's door chime are made here. It starts with the first key or click.
export function makeSound({ F, viaduct, traffic, people, trees, birds, dark }) {
  let ac = null, out, wet, on = true, still = false, S = null; const n = {}, r = rng('ton'), st = { song: 2, step: 0, horn: 40, walk: 0, bell: 0, squeal: 0 }, LOUD = 1.5, fade = (d, max) => Math.max(0, 1 - d / max) ** 1.3; // whatever is far away falls silent instead of adding up to a hum
  const gain = (v, d) => { const g = ac.createGain(); g.gain.value = v; g.connect(d); return g; }, filt = (type, f, q, d) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(d); return b; };
  const space = (d, ref = 4, roll = 1.1) => { const p = new PannerNode(ac, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, rolloffFactor: roll, maxDistance: 400 }); p.connect(d); return p; }, to = (p, v, t = .08) => p.setTargetAtTime(v, ac.currentTime, t);
  const place = (p, x, y, h) => { to(p.positionX, x, .03); to(p.positionY, h, .03); to(p.positionZ, -y, .03); };
  // loops carry a little of themselves on both ends, so they run through without a click
  const loop = (name, dest, rate = 1) => { const s = ac.createBufferSource(), L = S.list[name]; s.buffer = S[name]; s.loop = true; s.loopStart = S.pad / 2; s.loopEnd = S.pad / 2 + L; s.playbackRate.value = rate; s.connect(dest); s.start(0, S.pad / 2 + r() * L); return s; };
  const play = (name, dest, vol = 1, rate = 1, when = 0) => { if (!S?.[name]) return; const s = ac.createBufferSource(); s.buffer = S[name]; s.playbackRate.value = rate; s.connect(gain(vol, dest)); s.start(ac.currentTime + when); return s; };
  const spot = (x, y, h, ref = 3, echo = .4) => { const p = space(out, ref, 1.2); p.positionX.value = x; p.positionY.value = h; p.positionZ.value = -y; p.connect(gain(echo, wet)); return p; };

  const load = async () => { const get = f => fetch(asset('sounds/' + f)), d = await get('sounds.json').then(q => q.json()), o = { pad: d.pad, list: d.list }; await Promise.all(Object.keys(d.list).map(async k => { o[k] = await get(k + '.m4a').then(q => q.arrayBuffer()).then(b => ac.decodeAudioData(b)); })); S = o; voices(); };
  const start = () => {
    ac = new AudioContext({ latencyHint: 'interactive' }); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = .004; lim.connect(ac.destination); out = gain(0, lim); out.gain.setTargetAtTime(on && !still ? LOUD : 0, ac.currentTime + .05, .5); n.out = out; n.tap = lim;
    // street canyon: short early echoes, soft tail
    const ir = ac.createBuffer(2, ac.sampleRate * 1.3, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / ac.sampleRate; lp += ((r() * 2 - 1) - lp) * Math.max(.08, .55 - t * .5); d[i] = lp * Math.exp(-t * 5.2) * (t < .018 ? .1 : 1); } for (const [t, a] of [[.021, .7], [.034, .55], [.052, .42], [.083, .3]]) d[(t + c * .004) * ac.sampleRate | 0] += a; } const cv = ac.createConvolver(); cv.buffer = ir; cv.connect(gain(.32, out)); wet = gain(1, cv);
    n.white = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); { const d = n.white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = r() - .5; }
    load().catch(e => console.warn('sounds', e));
  };
  const voices = () => {
    n.tyreG = gain(0, out); n.tyreF = filt('lowpass', 900, .3, n.tyreG); n.tyre = loop('tyre', n.tyreF); n.wheelG = gain(0, out); n.wheel = loop('wheel', n.wheelG);
    n.windG = gain(0, out); n.windF = filt('lowpass', 420, .4, n.windG); { const s = ac.createBufferSource(); s.buffer = n.white; s.loop = true; s.playbackRate.value = .5; s.connect(n.windF); s.start(); }
    n.streetG = gain(0, out); loop('street', n.streetG);
    n.cars = [0, 1, 2, 3, 4].map(i => { const p = space(out, 3, 1.5), g = gain(0, p), f = filt('lowpass', 1200, .3, g); g.connect(gain(.12, wet)); return { p, g, f, s: loop('car', f, .8 + i * .05) }; });
    n.trams = [0, 1].map(i => { const p = space(out, 4, 1.9), g = gain(0, p); g.connect(gain(.08, wet)); return { p, g, s: loop('tram' + i, g) }; });
    { const p = space(out, 8, 1.8), g = gain(0, p); g.connect(gain(.1, wet)); n.u2 = { p, g, s: loop('train', g) }; }
    { const p = space(out, 3, 1.6), g = gain(0, p); g.connect(gain(.1, wet)); loop('people', g); n.cafe = { p, g }; }
  };
  const burst = (dest, f, q, len, vol, type = 'bandpass') => { const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime, b = filt(type, f, q, g); s.buffer = n.white; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .0015); g.gain.exponentialRampToValueAtTime(1e-4, t + len); g.connect(dest); s.connect(b); s.start(t, r() * 2, len + .02); };
  const tone = (dest, f, len, vol, type = 'sine', when = 0) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + when; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.setValueAtTime(vol, t + len * .5); g.gain.exponentialRampToValueAtTime(1e-4, t + len); o.connect(g); g.connect(dest); o.start(t); o.stop(t + len + .02); };
  const bell = () => { if (!S) return; const v = .96 + r() * .06, k = 'bell' + (st.bell++ % 3 === 2 ? 1 : 0); play(k, out, .62, v); play(k, wet, .2, v); people.folk.forEach(p => { if (p.L && Math.hypot(p.x - st.x, p.y - st.y) < 9) p.look = Math.max(-1, Math.min(1, Math.atan2(Math.sin(st.a - p.a), Math.cos(st.a - p.a)))); }); };
  const go = () => { if (!ac) start(); else if (ac.state === 'suspended' && on && !still) ac.resume(); };
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; go(); }); addEventListener('pointerdown', go); document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : still || ac.resume(); });
  const pause = p => { still = p; if (!ac) return; to(out.gain, p || !on ? 0 : LOUD, .08); clearTimeout(st.off); if (p) st.off = setTimeout(() => ac.suspend(), 450); else ac.resume(); }, toggle = () => { on = !on; if (ac) to(out.gain, on && !still ? LOUD : 0, .1); }, thud = v => { if (!ac) return; burst(out, 95, 1, .16, .9 * v, 'lowpass'); play('step1', out, .5 * v, .6); };

  const update = (dt, s, key, cam) => {
    if (!S || !s) return; st.x = s.x; st.y = s.y; st.a = s.a; const v = Math.abs(s.v), k = Math.min(1.6, v / 7), D = cam.getWorldDirection(cam.userData.dir ??= cam.position.clone()), L = ac.listener, T = ac.currentTime, e = cam.position; if (L.positionX) { L.positionX.setTargetAtTime(e.x, T, .02); L.positionY.setTargetAtTime(e.y, T, .02); L.positionZ.setTargetAtTime(e.z, T, .02); L.forwardX.setTargetAtTime(D.x, T, .02); L.forwardY.setTargetAtTime(D.y, T, .02); L.forwardZ.setTargetAtTime(D.z, T, .02); }
    // the bike: tyres with the speed, the freewheel only while rolling, brakes that now and then squeal
    const pedal = key.has('go') && !key.has('stop'), sett = F.dirAt(s.x, s.y)[2] > .5 || F.roadAt(s.x, s.y) > .1;
    to(n.tyreG.gain, k ** 1.5 * .1 * (sett ? 1.5 : 1)); to(n.tyreF.frequency, 500 + 1500 * k); to(n.tyre.playbackRate, .72 + .36 * k); to(n.windG.gain, Math.max(0, k - .45) ** 2 * .16);
    to(n.wheelG.gain, !pedal && s.v > .5 ? .2 + .1 * Math.min(1, k) : 0, .025); to(n.wheel.playbackRate, Math.min(1.9, Math.max(.3, v * 5.5 / 28)), .04);
    if (key.has('stop') && s.v > 4.5 && T > st.squeal) { st.squeal = T + 7 + r() * 14; play('brake', out, .07 + r() * .04, .94 + r() * .12); }
    if (sett && v > 1) { st.step -= v * dt / .16; if (st.step < 0) { st.step = 1; burst(out, 150 + r() * 130, 1.2, .035, .12 * Math.min(1, k) + .02, 'lowpass'); } }
    // traffic: a few voices handed to whatever is nearest
    const list = traffic.fleet.filter(o => !o.hide).map(o => [Math.hypot(o.x - s.x, o.y - s.y), o]).sort((a, b) => a[0] - b[0]); let busy = 0; for (const [d, o] of list) if (d < 90) busy += Math.min(1, o.v / 8) * (1 - d / 90);
    n.cars.forEach((c, i) => { const [d, o] = list[i] ?? [999]; if (!o || d > 70) return to(c.g.gain, 0, .2); if (c.o !== o) { c.o = o; to(c.g.gain, 0, .03); c.hold = .12; } if ((c.hold = (c.hold ?? 0) - dt) > 0) return; const q = Math.min(1, o.v / 12); place(c.p, o.x, o.y, e.y - 1.1); to(c.g.gain, (.03 + .95 * q ** 1.4) * fade(d, 70), .15); to(c.f.frequency, 380 + 5200 * q); to(c.s.playbackRate, .62 + .5 * q, .12); });
    to(n.streetG.gain, Math.min(1, Math.max(0, busy - .5) / 3) * .06, 1.2);
    const tl = traffic.trams.filter(o => !o.hide).map(o => [Math.min(...o.spots.map(q => Math.hypot((q.x ?? 999) - s.x, (q.y ?? 999) - s.y))), o]).sort((a, b) => a[0] - b[0]);
    n.trams.forEach((c, i) => { const [d, o] = tl[i] ?? [999]; if (!o || d > 85) return to(c.g.gain, 0, .3); const q = o.spots.reduce((a, b) => Math.hypot(b.x - s.x, b.y - s.y) < Math.hypot(a.x - s.x, a.y - s.y) ? b : a), m = Math.min(1, o.v / 9); place(c.p, q.x, q.y, e.y - .8); to(c.g.gain, m ** 1.2 * 1.9 * fade(d, 85), .15); to(c.s.playbackRate, .72 + .34 * m, .15); });
    for (const o of traffic.trams) if (o.v > 1.2 && (o.rang ?? 0) < T && Math.hypot(o.x - s.x, o.y - s.y) < 45 && o.R.halts.some(h => Math.abs(h - o.s) < 6)) { o.rang = T + 25; play('bell0', spot(o.x, o.y, e.y, 8), .5, .43); }
    { const g = viaduct.train.children.filter(c => c.visible).reduce((a, b) => !a || b.position.distanceTo(e) < a.position.distanceTo(e) ? b : a, null), u = n.u2; if (!g) to(u.g.gain, 0, .4); else { const p = g.position, sp = u.was && u.who === g ? p.distanceTo(u.was) / Math.max(dt, .004) : u.sp ?? 0; u.sp = (u.sp ?? 0) + (Math.min(16, sp) - (u.sp ?? 0)) * Math.min(1, dt * 4); u.was = p.clone(); u.who = g; place(u.p, p.x, -p.z, p.y); const m = Math.min(1, u.sp / 10); to(u.g.gain, m ** 1.3 * 1.9 * fade(p.distanceTo(e), 130), .2); to(u.s.playbackRate, .66 + .38 * m, .2); if (u.sp < .3 && u.moved) { u.moved = false; const q = spot(p.x, -p.z, p.y, 9); tone(q, 1046, .32, .08, 'sine', .8); tone(q, 784, .4, .08, 'sine', 1.1); } if (u.sp > 3) u.moved = true; } }
    // people: footsteps, and voices where guests are sitting outside
    if ((st.walk -= dt) < 0) { st.walk = .2 + r() * .14; const w = people.near.filter(q => q[3].L && q[3].amp > .3 && Math.hypot(q[3].x - s.x, q[3].y - s.y) < 16); if (w.length) { const q = w[r() * w.length | 0][3]; play('step' + (r() * 8 | 0), spot(q.x, q.y, q.h, 1.5, .25), .42, .9 + r() * .25); } }
    if ((n.cafe.next = (n.cafe.next ?? 0) - dt) < 0) { n.cafe.next = .4; let x = 0, y = 0, h = 0, c = 0; const near = people.folk.filter(p => p.sit).map(p => [Math.hypot(p.x - s.x, p.y - s.y), p]).filter(q => q[0] < 30).sort((a, b) => a[0] - b[0]); if (near.length) { const m = near[0][1]; for (const [, p] of near) if (Math.hypot(p.x - m.x, p.y - m.y) < 9) { x += p.x; y += p.y; h += p.h; c++; } } if (c > 1) { place(n.cafe.p, x / c, y / c, h / c + 1.2); to(n.cafe.g.gain, Math.min(1, c / 4) * .8, .5); } else to(n.cafe.g.gain, 0, .5); }
    // birds sing from a tree close by, with long pauses, and not at night; pigeons clatter off
    if ((st.song -= dt) < 0) { st.song = 6 + r() * 11; const t = dark() ? [] : trees.solid.filter(q => { const d = Math.hypot(q[0] - s.x, q[1] - s.y); return d > 7 && d < 38; }); if (t.length) { const q = t[r() * t.length | 0]; play('bird' + (r() * 6 | 0), spot(q[0], q[1], e.y + 5, 5), .42, .97 + r() * .07); } }
    { const f = birds.started; if (f) for (const w of [0, .13, .31]) play('wings', spot(f.x, f.y, e.y, 4), .7, .9 + r() * .25, w); }
    if ((st.horn -= dt) < 0) { st.horn = 60 + r() * 90; const c = list.filter(q => q[0] > 25 && q[0] < 120); if (c.length) { const o = c[r() * c.length | 0][1], p = filt('lowpass', 1500, .7, spot(o.x, o.y, e.y, 9)); for (const f of [415, 523]) tone(p, f, .3, .06, 'sawtooth'); } }
  };
  return { update, bell, pause, toggle, thud, get on() { return on; }, get ready() { return !!S; }, start: go, get ctx() { return ac; }, nodes: n };
}
