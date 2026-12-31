import * as THREE from 'three/webgpu';
import { emissive, float, mix, mrt, normalView, output, pass, renderOutput, smoothstep, vec3, velocity, vec2, vec4, screenUV, saturation, rtt, uniform } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { makeCity } from './city.js';
import { buildViaduct } from './viaduct.js';
import { asset } from './tex.js';
import { groundFrom, loadHeights } from './land.js';
import { isStill, trackCamera, updatePools } from './kit.js';
import { loadFigures } from './figures.js';
import { buildPeople } from './people.js';
import { buildTraffic } from './traffic.js';
import { buildBerlin } from './berlin.js';
import { buildBirds } from './birds.js';
import { makeSound } from './sound.js';
import { makeRide } from './ride.js';
import { loadRider } from './rider.js';
import { buildTownLight, night, nightDome, sunWay } from './night.js';

const bar = v => { const e = document.getElementById('bar'); if (e) e.style.transform = `scaleX(${v})`; window.__intro?.at(v); }; bar(.05);
const card = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null), room = card?.limits.maxSampledTexturesPerShaderStage ?? 16; // the street needs a few more pictures at once than the bare minimum
const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance', requiredLimits: card ? { maxSampledTexturesPerShaderStage: Math.min(room, 24) } : {} });
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = .62;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
await renderer.init();
{ // three.js uploads values again for every shadow and picture pass; skip whatever has not changed since the last upload
  const gpu = renderer.backend, send = gpu.updateBinding.bind(gpu), sent = new WeakMap();
  gpu.updateBinding = b => { const now = b.buffer, to = gpu.get(b).buffer; if (!(now instanceof Float32Array) || now.length > 512) return send(b);
    const was = sent.get(b); if (was && was.to === to && was.v.length === now.length) { let i = 0; while (i < now.length && now[i] === was.v[i]) i++; if (i === now.length) return; was.v.set(now); } else sent.set(b, { to, v: now.slice() }); send(b); };
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, .1, 4000);
let setScale, small; // the scene is rendered at about 1400 x 790 and scaled up over several frames, like the original
const size = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.35)); renderer.setSize(innerWidth, innerHeight); setScale?.(); };
addEventListener('resize', size); size();

// Low autumn afternoon sun from the south-west.
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(63), THREE.MathUtils.degToRad(-38));
const sky = new SkyMesh();
sky.scale.setScalar(3000);
sky.turbidity.value = 3; sky.rayleigh.value = 1.1; sky.mieCoefficient.value = .004; sky.mieDirectionalG.value = .8;
sky.sunPosition.value.copy(sunDir);
const skyScene = new THREE.Scene(); skyScene.add(sky); const dome = nightDome(); let mirror;
{ // what glass and car paint mirror: a street with houses all round, bright where the sun falls
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256; const g = c.getContext('2d'), W = 2048; for (let x = 0, i = 0; x < W; i++) { const w = 90 + (i * 53 % 80), a = (x + w / 2) / W * Math.PI * 2, sunny = Math.max(0, Math.cos(a - Math.atan2(-sunDir.x, -sunDir.z))), v = .34 + .66 * sunny, top = 10 + i * 37 % 46, t = [[232, 214, 176], [214, 208, 196], [222, 178, 146], [200, 206, 204]][i % 4].map(q => q * v | 0); g.fillStyle = `rgb(${t})`; g.fillRect(x, top, w, 256); g.fillStyle = 'rgba(28,32,38,.85)'; for (let y = top + 14; y < 200; y += 30) for (let q = x + 8; q < x + w - 12; q += 20) g.fillRect(q, y, 9, 17); g.fillStyle = 'rgba(30,28,26,.8)'; g.fillRect(x + 4, 214, w - 8, 34); x += w; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; const houses = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 13, 48, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, transparent: true, color: new THREE.Color(3.1, 3, 2.85) })); houses.position.y = 4.5; const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .93, .84) })); floor.position.y = -1.9; skyScene.add(houses, floor); mirror = [houses.material.color, floor.material.color];
}

scene.fog = new THREE.FogExp2(0xaec2d6, .0003);

const sun = new THREE.DirectionalLight(0xffd9a6, 8.5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 1, far: 700 });
sun.shadow.bias = -.0004; sun.shadow.normalBias = .06;
scene.add(sun, sun.target);

const query = new URLSearchParams(location.search), still = query.has('view') || query.has('bench'), at = (query.get('at') ?? '').split(',').map(Number), start = at.length === 2 && at.every(Number.isFinite) ? at : [-94.6, -183];
const metro = await fetch(asset('city/u2.json')).then(r => r.json()), { ground: spec } = await fetch(asset('city/index.json')).then(r => r.json());
const viaduct = buildViaduct(metro, groundFrom(spec, await loadHeights(asset('city/ground.bin'))), scene); bar(.08);
const city = await makeCity({ renderer, scene, solids: viaduct.solid, start, reach: query.has('film') ? 70 : 4.6 }), { ground, F: field } = city; bar(.14);

// Fixed views, so every step is compared from the same spot: [eye x, y, height, look x, y, height]
const VIEWS = {
  musterhaus: [-47.4, -125.9, 1.8, -69.5, -113.9, 8.3],
  kreuzung: [-14, -62, 1.7, 2, 60, 6],
  kastanien: [-28, -78, 1.7, -110, -196, 5],
  viadukt: [-12, -150, 1.7, -4, -20, 5],
  gehweg: [-38, -78, 1.7, -70, -128, 1],
  strasse: [-16, -100, 1.6, -12, -60, 0],
  bahn: [-21, -58, 1.6, 2, 10, 5.5],
  unten: [-6, -92, 1.6, -4, 0, 3.4],
  oben: [-150, -210, 130, 0, 0, 0],
};
const view = name => {
  const [x, y, h, a, b, c] = VIEWS[name] ?? VIEWS.kreuzung;
  camera.position.set(x, ground(x, y) + h, -y); camera.lookAt(a, ground(a, b) + c, -b);
  sunAt(x + (a - x) * .4, y + (b - y) * .4);
};
// The shadow follows in whole shadow-map pixels, otherwise edges crawl while riding.
const sx = new THREE.Vector3(), sy = new THREE.Vector3(), texel = 260 / 4096;
function sunAt(x, y) { sx.set(0, 1, 0).cross(sunDir).normalize(); sy.copy(sunDir).cross(sx);
  const t = new THREE.Vector3(x, 0, -y), u = Math.round(t.dot(sx) / texel) * texel, v = Math.round(t.dot(sy) / texel) * texel;
  sun.target.position.copy(sx).multiplyScalar(u).addScaledVector(sy, v).addScaledVector(sunDir, t.dot(sunDir)); sun.position.copy(sun.target.position).addScaledVector(sunDir, 350);
}
const town = buildTownLight({ scene, ground, near: city.maps.near, spill: city.maps.spill, SPAN: city.SPAN, under: viaduct.under });
// Three times of day. The surroundings that things mirror are drawn once for each.
const TIMES = [{ name: 'Afternoon', at: [63, -38], sun: 0xffd9a6, power: 8.5, env: .74, fog: 0xaec2d6, thick: .0003, night: 0, expo: .62, walls: [3.1, 3, 2.85], floor: [1, .93, .84] },
  { name: 'Evening', at: [83.5, -62], sun: 0xff9a52, power: 5.2, env: .5, fog: 0xc9a892, thick: .0006, night: .42, expo: .78, walls: [2.1, 1.5, 1.15], floor: [.5, .43, .4] },
  { name: 'Night', at: [52, 24], sun: 0x9fb6ff, power: .16, env: 1, fog: 0x15151b, thick: .0014, night: 1, expo: 1.12, walls: [.16, .12, .085], floor: [.14, .1, .07] }];
let time = 0; const pmrem = new THREE.PMREMGenerator(renderer), envs = [];
function setTime(i) {
  const t = TIMES[time = i]; sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(t.at[0]), THREE.MathUtils.degToRad(t.at[1])); if (i < 2) sky.sunPosition.value.copy(sunDir); sky.visible = i < 2; dome.visible = i === 2; mirror[0].setRGB(...t.walls); mirror[1].setRGB(...t.floor);
  if (!envs[i]) { skyScene.add(sky, dome); envs[i] = pmrem.fromScene(skyScene).texture; } scene.add(sky, dome); scene.environment = envs[i]; scene.environmentIntensity = t.env; scene.fog.color.set(t.fog); scene.fog.density = t.thick; sun.color.set(t.sun); sun.intensity = t.power; night.value = t.night; sunWay.value.copy(sunDir); renderer.toneMappingExposure = t.expo; sunAt(ride?.state.x ?? camera.position.x, ride?.state.y ?? -camera.position.z);
}
const people = buildPeople({ figures: await loadFigures(), ground, scene, F: field }); bar(.2);
const traffic = buildTraffic({ ground, scene, F: field, people, city }); people.fleet = traffic.all;
city.on((k, t) => people.addTile(k, t), k => people.dropTile(k));
const birds = buildBirds({ ground, F: field, scene, solids: (x, y) => city.nearTiles(x, y, 12).flatMap(t => t.near.round.filter(q => Math.hypot(q[0] - x, q[1] - y) < 12)), spots: () => city.nearTiles(undefined, undefined, 160).flatMap(t => [...t.near.tables.filter((q, i) => i % 7 === 3).map(([x, , z]) => [x + 1.6, 1.2 - z]), ...t.near.walk.walks.map(w => [w.A[0] - w.uy * 2.4, w.A[1] + w.ux * 2.4])]) });
const curtain = document.getElementById('msg'), note = document.getElementById('note'), intro = window.__intro; // the flight over the city, see index.html
// waits until the squares around a spot are built
const settled = async (x, y, d, from = 0, to = 1) => { const t0 = performance.now(); for (;;) { city.update(x, y, 14); bar(from + (to - from) * city.progress(d)); if (city.ready(d) || performance.now() - t0 > 40000) return; await new Promise(r => setTimeout(r, 4)); } };
const jump = async (x, y, quiet = false) => { if (!quiet) { curtain.style.display = 'grid'; note.textContent = 'Building ' + city.district(x, y); bar(0); await new Promise(r => setTimeout(r, 30)); } hold = true; await settled(x, y, 130); ride.settle(x, y); traffic.reset(); hold = false; idle = 0; for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r)); curtain.style.display = 'none'; };
let idle = 0; let hold = false;
if (still) { const v = VIEWS[query.get('view')] ?? VIEWS.kreuzung; start[0] = v[0]; start[1] = v[1]; }
await settled(start[0], start[1], 130, .2, .5);
const berlin = buildBerlin({ ground, scene, F: field, viaduct, solids: [...city.nearTiles().flatMap(t => t.near.round)] }); city.extra.push(...berlin.solid);
const sound = makeSound({ F: field, viaduct, traffic, people, birds, dark: () => time === 2, trees: { get solid() { return city.around(ride?.state.x ?? 0, ride?.state.y ?? 0).round; } } });
const times = { get name() { return TIMES[time].name; }, next: async () => { const c = renderer.domElement; c.style.transition = 'opacity .35s'; c.style.opacity = 0; await new Promise(r => setTimeout(r, 360)); setTime((time + 1) % 3); idle = 0; await new Promise(r => setTimeout(r, 120)); c.style.opacity = 1; } };
const ride = still ? null : makeRide({ figure: await loadRider(), city, ground, scene, camera, F: field, sunAt, people, moving: traffic.boxes, go: jump, times, audio: sound, wake: () => { idle = 0; } }); if (ride && query.has('at')) ride.settle(...start);
setTime(Math.max(0, ['tag', 'abend', 'nacht'].indexOf(query.get('zeit')))); if (still) view(query.get('view'));
window.__bb = { city, jump, settled, berlin, birds, setTime, night, viaduct, ride, people, traffic, sound, view, renderer, scene, camera, sun, VIEWS };
// Contact shadows, temporal smoothing, a little glow and film contrast
const pipeline = new THREE.RenderPipeline(renderer), main = pass(scene, camera);
let pixels = 1100000; setScale = () => { const v = renderer.getDrawingBufferSize(new THREE.Vector2()); const k = Math.min(1, Math.max(.5, Math.sqrt(pixels / (v.x * v.y)))); main.setResolutionScale(k); small?.setResolutionScale(k); }; setScale();
main.setMRT(mrt({ output, normal: normalView, motion: velocity }) /* under its usual name three.js would copy every instance list each time it changes */);
const col = main.getTextureNode('output'), depth = main.getTextureNode('depth');
const occ = ao(depth, main.getTextureNode('normal'), camera); occ.resolutionScale = .5; occ.radius.value = 1.1; occ.thickness.value = 1.2; occ.scale.value = 1.25;
const shade = occ.getTextureNode().r, lit = vec4(col.rgb.mul(mix(vec3(.3, .34, .42).mul(shade.oneMinus()).add(shade), vec3(1), smoothstep(1.4, 3.2, col.rgb.dot(vec3(.33))).mul(.5))), 1);
small = rtt(lit); setScale();
const resolve = taau(small, depth, main.getTextureNode('motion'), camera);
{ // While riding, the last picture is read again between its pixels in every frame. Plain reading blurs a little each time, which adds up to mush; this curve (Catmull-Rom) keeps edges.
  const old = resolve._historyTextureNode, read = old.sample.bind(old), size = vec2(old.size());
  old.sample = at => { const p = at.mul(size).toVar(), c = p.sub(.5).floor().add(.5).toVar(), f = p.sub(c).toVar(), w0 = f.mul(f.mul(float(1).sub(f.mul(.5))).sub(.5)).toVar(), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1).toVar(), w2 = f.mul(f.mul(float(2).sub(f.mul(1.5))).add(.5)).toVar(), w3 = f.mul(f).mul(f.mul(.5).sub(.5)).toVar(), w = w1.add(w2).toVar(), a = c.sub(1).div(size).toVar(), m = c.add(w2.div(w)).div(size).toVar(), z = c.add(2).div(size).toVar();
    const k = [w.x.mul(w0.y), w0.x.mul(w.y), w.x.mul(w.y), w3.x.mul(w.y), w.x.mul(w3.y)].map(v => v.toVar()), t = [vec2(m.x, a.y), vec2(a.x, m.y), m, vec2(z.x, m.y), vec2(m.x, z.y)].map(read);
    return t.reduce((s, v, i) => s.add(v.mul(k[i])), vec4(0)).div(k.reduce((s, v) => s.add(v))).max(0); };
}
const seen = resolve.getTextureNode(), crisp = uniform(.55), px = vec2(1).div(vec2(seen.size())), near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => seen.sample(screenUV.add(px.mul(vec2(x, y)))).rgb), mid = seen.sample(screenUV).rgb;
const lo = near.reduce((a, b) => a.min(b), mid), hi = near.reduce((a, b) => a.max(b), mid), smooth = vec4(mid.add(mid.sub(near.reduce((a, b) => a.add(b)).mul(.25)).mul(crisp)).clamp(lo, hi), 1);
const glow = bloom(vec4(mid.min(vec3(3.5)), 1), .07, .35, 1.4);
const vig = float(1).sub(screenUV.sub(.5).length().pow(2.4).mul(.55));
const film = renderOutput(vec4(smooth.rgb.min(vec3(9)).add(glow.rgb).mul(vig), 1)), curve = c => c.mul(c).mul(float(3).sub(c.mul(2)));
pipeline.outputColorTransform = false;
pipeline.outputNode = vec4(saturation(mix(film.rgb, curve(film.rgb.clamp(0, 1)), .55), 1.14), 1);
// Whatever stands still and never moves shares one camera motion instead of its own matrices.
{ const own = new Set(); for (const g of [ride?.root, ...traffic.trams.flatMap(t => t.secs), viaduct.train].flat()) g?.traverse?.(o => own.add(o)); scene.traverse(o => { if (o.isMesh && !own.has(o) && !o.material.mrtNode && o.material.isNodeMaterial) isStill(o.material); if (o.isMesh && !own.has(o)) { o.matrixAutoUpdate = false; o.updateMatrix(); } }); }
// Draw everything once behind the curtain, so no shader has to be built in the middle of the ride.
{ const was = []; scene.traverse(o => { if (!o.isMesh && !o.isInstancedMesh) return; was.push([o, o.visible, o.frustumCulled, o.count, o.geometry.instanceCount]); o.visible = true; o.frustumCulled = false; if (o.isInstancedMesh && o.count < 2) o.count = Math.min(2, o.instanceMatrix.count); if (o.geometry.isInstancedBufferGeometry && !o.geometry.instanceCount) o.geometry.instanceCount = 1; });
  trackCamera(camera); const t0 = performance.now(), make = renderer.compileAsync.bind(renderer); renderer.compileAsync = (a, b, c) => make(a, b, c, e => { bar(.5 + .5 * e.loaded / e.total); }); await main.compileAsync(renderer); renderer.compileAsync = make; const t1 = performance.now(); pipeline.render(); window.__bb.start = [t0 | 0, t1 - t0 | 0, performance.now() - t1 | 0]; await renderer.backend.device?.queue.onSubmittedWorkDone?.(); for (const [o, v, f, c, n] of was) { o.visible = v; o.frustumCulled = f; if (o.isInstancedMesh) o.count = c; if (o.geometry.isInstancedBufferGeometry) o.geometry.instanceCount = n; } }
if (query.has('at') || still || query.has('film')) intro?.drop(); else await intro?.land(); curtain.style.display = 'none'; curtain.classList.add('late'); window.__bb.go = true;
let then = performance.now(), run = 0, turn = 0;
// Sharpness follows the machine: fewer pixels when frames take too long, more when there is time to spare.
// Below 820000 pixels nothing gets faster any more, only blurrier.
const STEPS = [820000, 1100000, 1500000]; let grade = 1, best = 2, took = [], calm = 0;
const steady = ms => { if (still || document.hidden || ms > 250) return; took.push(ms); if (took.length < 120) return; const mid = took.sort((a, b) => a - b)[60]; took = []; if (calm-- > 0) return; const to = mid > 19.5 ? grade - 1 : mid < 17.4 && grade < best ? grade + 1 : grade; if (to < 0 || to === grade) return; if (to < grade) best = Math.max(to, 0); grade = to; pixels = STEPS[grade]; setScale(); calm = 1; };
// ?film: the flight down onto the city that is shown while the game loads, one picture at a time (scripts/build_intro.mjs)
if (query.has('film')) { document.getElementById('hud').style.display = 'none'; const s = ride.state, R = city.index.ring, mid = [0, 1].map(c => (Math.min(...R.map(p => p[c])) + Math.max(...R.map(p => p[c]))) / 2), V3 = THREE.Vector3, Q = THREE.Quaternion, m = new THREE.Matrix4(); ride.step(0); const end = camera.position.clone(), endQ = camera.quaternion.clone(), fwd = new V3(Math.cos(s.a), 0, -Math.sin(s.a)), thick = scene.fog.density, down = new Q().setFromRotationMatrix(m.lookAt(new V3(0, 1, 0), new V3(), new V3(0, 0, -1)));
  camera.near = .1; hold = true; sun.shadow.autoUpdate = true; window.__bb.film = async (t, dt) => { const e = t < .06 ? 0 : (t - .06) / .94, g = e * e * (3 - 2 * e) * .55 + e * .45, h = e >= 1 ? 0 : 5700 * Math.exp(-g * 10.3) * (1 - e ** 14), q = h / 5700, behind = Math.min(1, 700 / (h + 1)) * h * 1.15; traffic.update(dt, t * 9, s, camera); people.update(dt, t * 9, camera); viaduct.update(t * 9 + 20); const first = h < .5; s.first = first; s.cam = first ? 0 : 1; ride.step(0);
    camera.position.copy(end).addScaledVector(fwd, -behind); camera.position.x += (mid[0] - end.x) * q; camera.position.z += (-mid[1] - end.z) * q; camera.position.y += h; const at = end.clone().addScaledVector(fwd, 5 + h * .1); at.y -= 1; const look = new Q().setFromRotationMatrix(m.lookAt(camera.position, at, new V3(0, 1, 0))), a = THREE.MathUtils.smoothstep(Math.log(h + 1), Math.log(120), Math.log(5000)), b = THREE.MathUtils.smoothstep(h, 0, 6); camera.quaternion.copy(endQ).slerp(look, b).slerp(down, a); camera.near = Math.max(.1, h * .05); camera.far = Math.max(6000, h * 4); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    scene.fog.density = Math.min(thick, .16 / (h + 1)); sky.position.copy(camera.position); sky.updateMatrix(); city.lod(camera); updatePools(camera); for (let i = 0; i < 5; i++) { trackCamera(camera); pipeline.render(); await new Promise(r => requestAnimationFrame(r)); } await renderer.backend.device?.queue.onSubmittedWorkDone?.(); return h; }; }
window.__bb.pipeline = pipeline; window.__bb.crisp = crisp; window.__bb.timer = () => new THREE.GPUTimer(renderer);
window.__bb.quality = (g, fix = true) => { grade = g; if (fix) calm = 1e9; pixels = STEPS[g]; setScale(); };
const prof = window.__bb.prof = {}, clock = (n, f) => { const t = performance.now(); f(); const d = performance.now() - t, p = prof[n] ??= [0, 0, 0]; p[0] += d; p[1]++; p[2] = Math.max(p[2], d); };
renderer.setAnimationLoop(t => {
  const dt = Math.min(.05, Math.max(0, t - then) / 1000), now = t / 1000; if (!ride?.paused) steady(t - then); then = t;
  if (hold) return; clock('stadt', () => city.update(ride?.state.x ?? camera.position.x, ride?.state.y ?? -camera.position.z, 3, ride ? Math.cos(ride.state.a) * ride.state.v : 0, ride ? Math.sin(ride.state.a) * ride.state.v : 0));
  if (ride?.paused) { if (idle++ > 45) return; sun.shadow.needsUpdate = true; ride.step(0); trackCamera(camera); city.lod(camera); updatePools(camera); pipeline.render(); return; } idle = 0; run += dt; // everything stands still, the last picture stays
  clock('bahn', () => viaduct.update(run + 20)); clock('rad', () => ride?.step(dt)); clock('verkehr', () => traffic.update(dt, now, ride?.state, camera)); clock('leute', () => people.update(dt, now, camera)); clock('tauben', () => birds.update(dt, ride?.state, camera)); clock('ton', () => sound.update(dt, ride?.state, ride?.key, camera));
  sky.position.copy(camera.position); dome.position.copy(camera.position); sky.updateMatrix(); dome.updateMatrix();
  if (sun.shadow.autoUpdate) sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = turn++ % 2 === 0; // shadows every other picture, nobody sees the difference
  town.beams(ride?.state, traffic.all); trackCamera(camera); clock('haeuser', () => city.lod(camera)); clock('pools', () => updatePools(camera)); clock('bild', () => pipeline.render());
});

if (location.search.includes('bench')) setTimeout(async () => {
  for (const v of Object.keys(VIEWS)) { view(v); await new Promise(r => setTimeout(r, 1500)); const ts = []; await new Promise(r => { const g = t => { ts.push(t); ts.length < 120 && t - ts[0] < 6000 ? requestAnimationFrame(g) : r(); }; requestAnimationFrame(g); });
    const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b); console.log(`BENCH ${v} fps=${(1000 * d.length / (ts.at(-1) - ts[0])).toFixed(1)} p95=${d[d.length * .95 | 0].toFixed(1)}ms tris=${renderer.info.render.triangles} draws=${renderer.info.render.drawCalls}`); }
  console.log('BENCH ende');
}, 6000);
