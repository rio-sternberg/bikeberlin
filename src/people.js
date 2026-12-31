import * as THREE from 'three/webgpu';
import { attribute, cos, float, fract, max, min, mix, mx_noise_float, normalGeometry, positionGeometry, sin, smoothstep, step, transformNormalToView, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cap, cut, ell, melt, sculpt, slab } from './sculpt.js';
import { rng } from './facade.js';
import { moving } from './kit.js';

// Rest pose: 1.75 m tall, looking along +z. Slots decide who gets which colour.
const SKIN = 0, HAIR = 1, TOP = 2, LEGS = 3, SHOE = 4, BAG = 5, LIGHT = 6;
const HIP = .92, KNEE = .5, SHO = 1.43, ELB = 1.15;
const VARIANTS = [
  { w: 1.05, hip: .96, hair: 'short', top: 'jacket' }, { w: .88, hip: 1.04, hair: 'long', top: 'coat', bag: 'side' }, { w: 1.02, hip: .95, hair: 'short', top: 'hoodie', bag: 'pack' },
  { w: .86, hip: 1.05, hair: 'bun', top: 'jacket', scarf: 1 }, { w: 1.04, hip: .98, hair: 'beanie', top: 'coat', scarf: 1 }, { w: .9, hip: 1.02, hair: 'long', top: 'hoodie', bag: 'tote' },
];

function body(v, lod) {
  const fine = lod === 0, out = [], q = [1.12, 2.2, 4.1][lod], ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const add = (f, lo, hi, size, slot, bones) => { // bones(x, y, z) -> [side, upper weight, lower weight, arm?]
    const g = sculpt(f, lo, hi, size * q), p = g.attributes.position, b = new Float32Array(p.count * 4), s = new Float32Array(p.count).fill(slot); for (let i = 0; i < p.count; i++) b.set(bones ? bones(p.getX(i), p.getY(i), p.getZ(i)) : [0, 0, 0, 0], i * 4);
    g.setAttribute('bone', new THREE.BufferAttribute(b, 4)); g.setAttribute('slot', new THREE.BufferAttribute(s, 1)); g.setAttribute('beard', new THREE.BufferAttribute(new Float32Array(p.count).fill(v.w >= .95 ? 1 : 0), 1)); out.push(g); };
  const leg = (x, y) => [Math.sign(x) || 1, ss(HIP + .07, HIP - .1, y) * Math.min(1, Math.abs(x) / .035), ss(KNEE + .07, KNEE - .07, y), 0], arm = (x, y) => [Math.sign(x) || 1, 1, ss(ELB + .06, ELB - .06, y), 1], S = [-1, 1], w = v.w, hx = .09 * v.hip;
  const fold = (f, a, k) => (x, y, z) => f(x, y, z) + (fine ? a * .72 * (Math.sin(y * k + x * 37 + Math.sin(z * 21 + y * 13) * 2.3) * .5 + Math.sin(y * k * .43 - x * 19 + z * 33) * .35) * (.35 + .65 * Math.max(0, Math.sin(y * 7.3 + x * 11 + z * 9))) : 0);

  // trousers with a break over the shoe
  add(fold(melt([ell([0, .93, -.005], [.143 * v.hip, .12, .1]), ell([0, .9, -.045], [.13 * v.hip, .1, .078]), ...S.flatMap(s => [cap([s * hx, .9, 0], [s * hx * 1.02, .52, .012], .082 * v.hip, .058), cap([s * hx * 1.02, .52, .012], [s * hx * 1.05, .1, -.012], .058, .05), ell([s * hx * 1.02, .36, -.028], [.05, .12, .05]), cap([s * hx * 1.05, .1, -.008], [s * hx * 1.05, .07, 0], .054, .056)])], .035), .003, 52), [-.24, .02, -.2], [.24, 1.12, .2], .021, LEGS, leg);
  // shoes
  for (const s of S) add(cut(melt([ell([s * hx * 1.08, .045, .085], [.044, .042, .09]), ell([s * hx * 1.05, .055, -.02], [.041, .055, .062]), slab([s * hx * 1.07, .014, .045], [.043, .014, .125], .012)], .02), (x, y) => y - .001), [s * hx * 1.07 - .07, -.02, -.12], [s * hx * 1.07 + .07, .13, .21], .013, SHOE, () => [s, 1, 1, 0]);

  // upper body and sleeves in one piece
  const coat = v.top === 'coat', low = coat ? .62 : .87, thick = v.top === 'hoodie' ? .008 : 0;
  const torso = [ell([0, 1.3, -.005], [.172 * w + thick, .185, .118 + thick]), ell([0, 1.1, 0], [.145 * w + thick, .2, .108 + thick]), cap([-.13 * w, 1.425, -.015], [.13 * w, 1.425, -.015], .062), ell([0, 1.47, -.01], [.085, .05, .07]), ell([0, .98, -.005], [.158 * v.hip + thick, .115, .12 + thick]), ell([0, .92, -.014], [.154 * v.hip + thick, .09, .128 + thick])]; // a little wider than the trousers, or the two surfaces fight at the hem
  if (coat) torso.push(cap([0, 1.0, -.005], [0, .66, 0], .13, .172, 1.12, .92)); if (v.top === 'hoodie') torso.push(ell([0, 1.475, -.085], [.105, .065, .06]), ell([0, .915, 0], [.155 * v.hip, .04, .118]));
  if (w < .95) torso.push(ell([-.062, 1.29, .075], [.062, .062, .055]), ell([.062, 1.29, .075], [.062, .062, .055]));
  const TX = .175 * w, sleeves = S.flatMap(s => [cap([s * TX, SHO, -.012], [s * (TX + .042), ELB, -.02], .06, .047), cap([s * (TX + .042), ELB, -.02], [s * (TX + .062), .9, .02], .047, .036)]);
  const tf = melt(torso, .06), sf = melt(sleeves, .03);
  let jacket = melt([tf, sf], .028); if (fine) { jacket = cut(jacket, slab([0, 1.1, .16], [.0035, .42, .06], .001), .008); jacket = cut(jacket, melt([ell([0, 1.53, .03], [.056, .05, .062])], .01), .008); }
  add(cut(fold(jacket, .0034, 44), (x, y) => y - low, .012), [-.34, low - .05, -.22], [.34, 1.58, .22], .021, TOP, (x, y, z) => { const a = Math.max(0, Math.min(1, .5 + (tf(x, y, z) - sf(x, y, z)) / .07)); if (a > .02) { const b = arm(x, y); b[1] = a; b[2] *= a; return b; } if (coat && y < HIP) { const b = leg(x, y); b[1] *= .55; b[2] = 0; return b; } return [0, 0, 0, 0]; });
  // hands
  for (const s of S) { const X = s * (TX + .064); add(melt([ell([X, .855, .028], [.021, .043, .034]), ...[0, 1, 2, 3].map(i => cap([X, .825, .008 + i * .0145], [X - s * .012, .772 + Math.abs(i - 1.4) * .007, .014 + i * .0135], .0085, .007)), cap([X, .872, .052], [X - s * .006, .822, .068], .0095, .008)], .008), [X - .05, .75, -.03], [X + .05, .92, .09], .0085, SKIN, () => [s, 1, 1, 1]); }

  // head: skull, jaw, brow, nose, lips, ears, eye sockets
  const n = (y, z) => [0, y, z], head = cut(cut(melt([ell(n(1.665, .002), [.076, .092, .094]), ell(n(1.607, .03), [.055, .052, .056]), ell(n(1.572, .054), [.026, .018, .022]), cap(n(1.685, .083), n(1.637, .107), .011, .0135), ell(n(1.6335, .1), [.019, .009, .012]), ell(n(1.604, .083), [.024, .0075, .012]), ell(n(1.594, .081), [.02, .007, .012]), ell(n(1.694, .078), [.05, .011, .016]), cap(n(1.43, -.02), n(1.59, -.012), .053, .049), ...S.flatMap(s => [ell([s * .077, 1.65, -.004], [.011, .031, .019]), ell([s * .038, 1.638, .06], [.026, .02, .024])])], .018), ell([.032, 1.672, .106], [.0185, .0095, .014]), .012), ell([-.032, 1.672, .106], [.0185, .0095, .014]), .012);
  add(head, [-.11, 1.42, -.12], [.11, 1.78, .14], .0105, SKIN);
  const face = ell([0, 1.632, .098], [.062, .072, .062]), lock = (f, a = .004) => (x, y, z) => f(x, y, z) + (fine ? a * Math.sin(x * 190 + Math.sin(y * 40) * 2) * Math.sin(z * 90 + y * 30) : 0);
  const hair = { short: [ell([0, 1.69, -.012], [.086, .087, .101])], bun: [ell([0, 1.686, -.012], [.085, .089, .102]), ell([0, 1.735, -.105], [.04, .038, .038])], long: [ell([0, 1.684, -.01], [.088, .092, .104]), cap([0, 1.66, -.055], [0, 1.44, -.075], .072, .06, 1.15, .62), ...S.map(s => cap([s * .068, 1.66, .005], [s * .075, 1.45, .01], .03, .02))], beanie: [ell([0, 1.655, -.03], [.081, .075, .085])] }[v.hair];
  add(cut(lock(melt(hair, .03)), v.hair === 'beanie' ? (x, y) => 1.7 - y : face, .012), [-.13, 1.36, -.17], [.13, 1.81, .13], .0125, HAIR);
  if (v.hair === 'beanie') add(cut(lock(melt([ell([0, 1.72, -.008], [.092, .088, .107]), cap([0, 1.697, -.008], [0, 1.712, -.008], .093, .093, 1, 1.14)], .02), .0025), (x, y) => y - 1.682, .008), [-.13, 1.65, -.14], [.13, 1.84, .13], .0125, BAG);
  if (v.scarf) { const R = (x, y, z) => { const a = Math.hypot(x, (z + .005) * .92) - .068; return Math.hypot(a, (y - 1.5 - z * -.25) * .7) - .033 + (fine ? .005 * Math.sin(Math.atan2(x, z) * 7 + y * 60) : 0); }; add(melt([R, cap([.03, 1.47, .095], [.045, 1.24, .125], .03, .036, 1, .5)], .025), [-.15, 1.18, -.13], [.15, 1.6, .18], .015, BAG); }
  if (v.bag === 'pack') { add(melt([slab([0, 1.24, -.19], [.14, .2, .068], .05), slab([0, 1.14, -.255], [.105, .085, .025], .022)], .015), [-.18, .98, -.31], [.18, 1.48, -.08], .021, BAG); for (const s of S) add(melt([cap([s * .1, 1.44, -.13], [s * .105, 1.488, -.03], .014), cap([s * .105, 1.488, -.03], [s * .112, 1.4, .095], .014), cap([s * .112, 1.4, .095], [s * .14, 1.15, .06], .013)], .012), [s * .12 - .06, 1.1, -.17], [s * .12 + .06, 1.52, .14], .0135, BAG); }
  if (v.bag === 'side') { add(slab([.235, .9, .0], [.045, .1, .125], .022), [.16, .76, -.16], [.32, 1.04, .16], .018, BAG); add(melt([cap([.215, .98, .02], [-.02, 1.3, .135], .009), cap([-.02, 1.3, .135], [-.11, 1.488, .0], .009), cap([-.11, 1.488, 0], [.05, 1.25, -.13], .009), cap([.05, 1.25, -.13], [.215, .98, -.03], .009)], .008), [-.15, .94, -.17], [.27, 1.52, .17], .0125, BAG); }
  if (v.bag === 'tote') { add(melt([slab([-.255, .9, -.02], [.026, .165, .145], .024), ell([-.262, .8, -.02], [.045, .07, .12])], .04), [-.34, .68, -.2], [-.18, 1.1, .16], .017, BAG); for (const z of [-.06, .03]) add(melt([cap([-.25, 1.05, z], [-.2, 1.44, z * .4 - .01], .008), cap([-.2, 1.44, z * .4 - .01], [-.12, 1.49, z * .4 - .01], .008)], .01), [-.29, 1.02, -.1], [-.09, 1.53, .07], .0115, BAG); }
  return mergeGeometries(out);
}

const COL = l => l.map(c => new THREE.Color(c)), TOPS = COL(['#16181b', '#1d2534', '#2f382d', '#4a2322', '#5f543f', '#383b40', '#6f7477', '#223536', '#7a5a2a', '#101214', '#3c3344', '#94896f', '#1a1c20', '#26282c']), PANTS = COL(['#1d2738', '#2b3a55', '#16181b', '#3c3f42', '#5a5040', '#24262a', '#6d7a8c']);

// Walks, stands and sits happen on the graphics card: every vertex knows its joint, every person their pose.
function material() {
  const m = new THREE.MeshStandardNodeMaterial(), A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4'), D = attribute('iD', 'vec4'), E = attribute('iE', 'vec4'), bone = attribute('bone', 'vec4'), slot = attribute('slot', 'float');
  const side = bone.x, isArm = bone.w, ph = B.x.add(step(side, 0).mul(Math.PI)).add(isArm.mul(Math.PI)), amp = B.y, sw = sin(ph);
  const upper = mix(B.z.add(sw.mul(amp).mul(.44)).add(amp.mul(.05)), C.x.add(sw.mul(amp).mul(.42).mul(step(C.x, .5))), isArm).negate(), flex = B.w.add(amp.mul(max(cos(ph.add(.35)), 0).pow(1.4).mul(.95).add(.1))), lower = mix(flex, mix(C.y, float(.2), step(1.6, C.y).mul(step(side, 0))).add(amp.mul(sw.mul(.5).add(.5)).mul(.4).mul(step(C.x, .5))).negate(), isArm);
  const rot = (p, y0, a) => { const y = p.y.sub(y0), c = cos(a), s = sin(a); return vec3(p.x, y.mul(c).sub(p.z.mul(s)).add(y0), y.mul(s).add(p.z.mul(c))); }, spin = (n, a) => { const c = cos(a), s = sin(a); return vec3(n.x, n.y.mul(c).sub(n.z.mul(s)), n.y.mul(s).add(n.z.mul(c))); };
  const a2 = lower.mul(bone.z), a1 = upper.mul(bone.y); let p = rot(positionGeometry, mix(float(KNEE), float(ELB), isArm), a2); p = rot(p, mix(float(HIP), float(SHO), isArm), a1); let n = spin(normalGeometry, a2.add(a1));
  const sway = sin(B.x).mul(amp); p = vec3(p.x.add(sway.mul(.018).mul(smoothstep(0, 1, p.y))), p.y.add(cos(B.x.mul(2)).mul(amp).mul(.018)).sub(amp.mul(.022)), p.z.add(amp.mul(.05).mul(smoothstep(.9, 1.7, p.y))));
  const tw = sway.mul(.09).mul(smoothstep(1.0, 1.4, positionGeometry.y)).add(C.w.mul(smoothstep(1.48, 1.56, positionGeometry.y))), turn = v => { const c = cos(tw), s = sin(tw); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); }; p = turn(p).mul(C.z); n = turn(n);
  const c = cos(A.w), s = sin(A.w), out = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); m.positionNode = out(p).add(A.xyz); m.normalNode = transformNormalToView(varying(out(n))).normalize();
  const id = varying(slot), is = k => step(id.sub(k).abs(), .5), g = positionGeometry, weave = mx_noise_float(g.mul(330)).mul(.09), wear = mx_noise_float(g.mul(vec3(11, 5, 11))).mul(.16), sk = D.w, hr = E.w;
  const skin = mix(mix(vec3(.62, .4, .29), vec3(.4, .235, .15), smoothstep(.45, .7, sk)), vec3(.16, .085, .055), smoothstep(.78, .92, sk)).mul(mx_noise_float(g.mul(60)).mul(.05).add(1)), lips = smoothstep(.016, .006, vec2(g.x.mul(.55), g.y.sub(1.6)).length()).mul(step(.07, g.z)).mul(is(SKIN));
  const hair = mix(mix(vec3(.025, .017, .012), vec3(.1, .055, .028), smoothstep(.3, .5, hr)), mix(vec3(.38, .25, .11), vec3(.42, .41, .4), step(.85, hr)), smoothstep(.62, .68, hr)).mul(mx_noise_float(g.mul(vec3(260, 30, 260))).mul(.35).add(1));
  // zips, seams, cuffs, collars, pockets, a shirt or stripes: cut from the same body, different on everyone
  const kind = fract(sk.mul(53.7).add(hr.mul(17.3))), fr = step(0, g.z), ln = (d, w) => smoothstep(w, w * .35, d.abs()), zipOn = step(.38, kind), openJ = step(.74, kind).mul(fr), hemY = g.y.sub(.89).abs(), neck = smoothstep(1.462, 1.474, g.y).mul(smoothstep(.115, .1, vec2(g.x, g.z).length())), gapW = g.y.sub(.85).mul(.03).add(.028), shirt = openJ.mul(smoothstep(gapW.add(.002), gapW, g.x.abs())), knit = step(kind, .16);
  const stripes = step(.5, fract(g.y.mul(15))).mul(knit), pocket = ln(g.y.sub(1.04).sub(g.x.abs().sub(.1).mul(.9)), .0035).mul(smoothstep(.055, .06, g.x.abs())).mul(smoothstep(.135, .13, g.x.abs())).mul(fr).mul(step(.3, kind)), zip = ln(g.x, .0045).mul(fr).mul(zipOn).mul(openJ.oneMinus()), seams = max(pocket, max(ln(hemY.sub(.028), .0025), ln(g.y.sub(1.4), .002).mul(step(.55, kind)))), quilt = step(.9, kind).mul(ln(fract(g.y.mul(13)).sub(.5), .09)).mul(.45);
  const under = mix(vec3(.55, .53, .5), mix(vec3(.12, .15, .2), vec3(.32, .07, .06), step(.5, fract(hr.mul(41)))), step(.45, fract(sk.mul(29)))), wearC = mix(mix(mix(D.xyz, mix(vec3(.5, .48, .44), D.xyz.mul(.35), step(.2, D.y)), stripes), under, max(shirt, neck.mul(openJ))), vec3(.3, .3, .31), zip.mul(step(.5, fract(g.y.mul(210))).mul(.5).add(.5))).mul(seams.mul(.55).oneMinus()).mul(quilt.oneMinus()).mul(neck.mul(.25).oneMinus());
  const cloth = weave.add(wear).add(1), shoe = mix(vec3(.02), vec3(.6, .58, .54), step(.6, fract(sk.mul(17)))), bag = mix(vec3(.05, .06, .07), mix(vec3(.3, .12, .05), vec3(.08, .16, .16), step(.5, fract(hr.mul(13)))), step(.35, fract(hr.mul(7))));
  // eyes, brows, cheeks and stubble are drawn onto the head, so they hold up at any distance
  const ex = g.x.abs().sub(.032), ey = g.y.sub(1.6715), fore = smoothstep(.055, .075, g.z), oval = vec2(ex.div(.0142), ey.add(ex.mul(ex).mul(9)).div(.0068)).length(), white = smoothstep(1.06, .9, oval).mul(fore), iris = smoothstep(.0066, .0056, vec2(ex, ey.sub(.0006)).length()).mul(white), pupil = smoothstep(.0031, .0023, vec2(ex, ey.sub(.0006)).length()).mul(white), glint = smoothstep(.0014, .0009, vec2(ex.sub(.002), ey.sub(.0026)).length()).mul(white);
  const lash = smoothstep(1.32, 1.1, oval).mul(smoothstep(.0002, .0022, ey)).mul(fore).mul(white.oneMinus()), brow = smoothstep(.0042, .0022, g.y.sub(1.691).add(ex.mul(ex).mul(8)).sub(ex.mul(.06)).abs()).mul(smoothstep(.0205, .015, ex.abs())).mul(fore), lipLine = smoothstep(.0016, .0006, g.y.sub(1.6005).abs()).mul(smoothstep(.021, .015, g.x.abs())).mul(smoothstep(.06, .07, g.z)), nostril = smoothstep(.0042, .0026, vec2(g.x.abs().sub(.0075), g.y.sub(1.6285)).length()).mul(fore), cheek = smoothstep(.026, .006, vec2(g.x.abs().sub(.043), g.y.sub(1.637)).length()).mul(fore), beard = smoothstep(1.628, 1.6, g.y).mul(smoothstep(1.545, 1.565, g.y)).mul(smoothstep(.0, .04, g.z)).mul(step(.62, fract(sk.mul(31)))).mul(attribute('beard', 'float')).mul(mx_noise_float(g.mul(420)).mul(.3).add(.55)), socket = smoothstep(2.3, 1.1, oval).mul(fore).mul(.28);
  const root = smoothstep(1.698, 1.722, g.y.add(mx_noise_float(g.mul(vec3(330, 60, 330))).mul(.006))).mul(smoothstep(.02, .06, g.z)).mul(.85), eyeC = mix(vec3(.05, .025, .012), mix(vec3(.08, .13, .17), vec3(.06, .09, .045), step(.5, fract(hr.mul(23)))), step(.45, fract(hr.mul(9.7)))), full = mix(mix(mix(mix(mix(skin, hair, root).mul(socket.oneMinus()), skin.mul(vec3(1.12, .82, .78)), cheek.mul(.55)), hair.mul(1.2), beard.mul(.62)), skin.mul(vec3(.78, .42, .4)), lips.mul(.75)), skin.mul(.2), max(lipLine.mul(.8), nostril.mul(.75))), looks = mix(mix(mix(mix(mix(full, hair.mul(.9), brow.mul(.82)), vec3(.025, .017, .013), lash), vec3(.62, .59, .55).mul(smoothstep(-.0068, .004, ey.negate()).mul(.45).add(.55)), white), eyeC, iris), vec3(.006), pupil).add(glint.mul(.7));
  m.colorNode = looks.mul(is(SKIN)).add(hair.mul(is(HAIR))).add(wearC.mul(cloth).mul(is(TOP))).add(E.xyz.mul(cloth).mul(is(LEGS))).add(shoe.mul(is(SHOE))).add(bag.mul(cloth).mul(is(BAG))).add(vec3(.66, .63, .57).mul(is(LIGHT)));
  m.roughnessNode = mix(float(.92), float(.55), max(is(SKIN), is(HAIR))); return moving(m, vec3(s, 0, c).mul(attribute('iF', 'float')));
}

const FL = 21; // numbers per person on the card
export function buildPeople({ world, ground, scene, F, lines, solids, tables, stops }) {
  const out = { fleet: [] }, mat = material(), r = rng('leute'), kerb = (x, y) => ground(x, y) + (F.roadAt(x, y) > 0 ? .13 : 0), folk = [], cross = [];
  const mesh = VARIANTS.map(v => [0, 1, 2].map(fine => { const g0 = body(v, fine), g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); const N = [16, 70, 170][fine], b = new THREE.InstancedInterleavedBuffer(new Float32Array(N * FL), FL); b.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC', 'iD', 'iE'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); g.setAttribute('iF', new THREE.InterleavedBufferAttribute(b, 1, 20)); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = fine > 0; m.receiveShadow = true; m.visible = false; scene.add(m); return { m, g, b, N, n: 0 }; }));
  const person = o => { const v = o.v ?? r() * VARIANTS.length | 0, t = TOPS[r() * TOPS.length | 0], p = PANTS[r() * PANTS.length | 0], sk = r(), hr = r() ** 1.3; folk.push({ x: 0, y: 0, h: 0, a: 0, phase: r() * 6.28, amp: 0, hip: 0, knee: 0, arm: .02, elbow: .18, look: 0, move: 0, scale: (VARIANTS[v].w < .95 ? .95 : 1.02) * (.96 + r() * .08), ...o, v, col: [t.r, t.g, t.b, sk], leg: [p.r, p.g, p.b, hr], seed: r() * 100 }); };

  // walkers: lanes along the pavement, bent around whatever stands there
  const far = (x, y, d) => solids.every(([a, b, q]) => Math.hypot(a - x, b - y) > q + d), lanes = [];
  for (const l of lines) for (const base of [2.3, 3.5]) {
    let run = []; const flush = () => { if (run.length > 45) { for (let k = 0; k < 3; k++) run = run.map((p, i) => i && i < run.length - 1 ? [0, 1].map(c => (run[i - 1][c] + p[c] * 2 + run[i + 1][c]) / 4) : p); lanes.push(run); } run = []; };
    for (let i = 1; i < l.length - 1; i++) { const dx = l[i + 1][0] - l[i - 1][0], dy = l[i + 1][1] - l[i - 1][1], k = Math.hypot(dx, dy) || 1, nx = dy / k, ny = -dx / k; let best = null; for (const o of [0, .45, -.45, .9, -.9, 1.35]) { const d = base + o, x = l[i][0] + nx * d, y = l[i][1] + ny * d, e = F.roadAt(x, y); if (Math.abs(e - d) < .4 && F.wallAt(x, y) > .75 && Math.hypot(x, y) < 300 && far(x, y, .32)) { best = [x, y]; break; } } if (!best || (run.length && Math.hypot(best[0] - run.at(-1)[0], best[1] - run.at(-1)[1]) > 1.5)) flush(); if (best) run.push(best); }
    flush();
  }
  for (const L of lanes) { L.h = L.map(p => kerb(p[0], p[1])); L.acc = [0]; for (let i = 1; i < L.length; i++) L.acc.push(L.acc[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1])); }
  for (const L of lanes) { const len = L.acc.at(-1), busy = Math.hypot(L[0][0], L[0][1]) < 190 ? 13 : 24; for (let s = r() * busy; s < len; s += busy * (.35 + r() * 1.5)) { const dir = r() < .5 ? 1 : -1, pair = r() < .28, sp = 1.05 + r() * .55; for (let k = 0; k <= (pair ? 1 : 0); k++) person({ L, s, dir, sp, side: pair ? (k ? .32 : -.32) : (r() - .5) * .5, elbow: r() < .14 ? 1.75 : .16 + r() * .2, phone: 0, look: pair ? (k ? .45 : -.45) * dir : 0 }); } }
  // guests at the café tables
  for (const [x, h, z, a] of tables) for (const s of [-1, 1]) if (r() < .33) { const X = x + Math.cos(a) * s * .58, Z = z - Math.sin(a) * s * .58; person({ v: [0, 2, 3, 5][r() * 4 | 0], x: X, y: -Z, h: h - .385, a: Math.atan2(-s * Math.cos(a), s * Math.sin(a)), hip: 1.47, knee: 1.42 + r() * .2, arm: .45 + r() * .35, elbow: .85 + r() * .7, idle: 1, sit: 1 }); }
  // people waiting at tram stops and lights
  for (const [x, y, n, d] of stops) for (let i = 0; i < n; i++) for (let t = 0; t < 12; t++) { const a = r() * 6.28, q = .8 + r() * d, X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q; if (F.roadAt(X, Y) < .6 || F.wallAt(X, Y) < .6 || !far(X, Y, .3) || folk.some(p => Math.hypot(p.x - X, p.y - Y) < .55)) continue; const ph = r() < .4; person({ x: X, y: Y, h: kerb(X, Y), a: r() * 6.28, arm: ph ? .4 : .03, elbow: ph ? 1.75 : .2, idle: 1, stand: 1 }); break; }

  // people who cross the road: they wait at the kerb for the lights or a gap, walk over, and later come back
  const signals = world.nodes.filter(n => n.t.highway === 'traffic_signals').map(n => n.p), walks = [], group = a => Math.abs(Math.cos(a)) > .86 ? 0 : 1;
  for (const n of world.nodes) if (n.t.highway === 'crossing' || n.t.highway === 'traffic_signals') { const [x, y] = n.p; if (Math.hypot(x, y) > 290 || walks.some(w => Math.hypot(w.x - x, w.y - y) < 7)) continue; const [ux, uy] = F.dirAt(x, y), end = s => { for (let d = 0; d < 17; d += .25) { const X = x - uy * s * d, Y = y + ux * s * d; if (F.roadAt(X, Y) > .75) return [X, Y, d]; } return null; }, A = end(1), B = end(-1); if (!A || !B || A[2] + B[2] < 4) continue; const lit = signals.some(p => Math.hypot(p[0] - x, p[1] - y) < 16); walks.push({ x, y, A, B, ux, uy, len: A[2] + B[2], g: lit ? group(Math.atan2(uy, ux)) : -1 }); }
  for (const w of walks) for (let i = 0, k = w.g < 0 ? 1 + r() * 2 | 0 : 3 + r() * 4 | 0; i < k; i++) person({ W: w, side: r() < .5, d: 0, off: (r() - .5) * 3, back: r() * 1.3, sp: 1.15 + r() * .45, rest: r() * 12, elbow: .16 + r() * .2, on: false });
  const over = (p, dt, now) => {
    const w = p.W, [A, B] = p.side ? [w.A, w.B] : [w.B, w.A], dx = (B[0] - A[0]) / w.len, dy = (B[1] - A[1]) / w.len; p.rest -= dt; p.move = 0;
    if (!p.on) { p.amp *= Math.max(0, 1 - dt * 6); if (p.rest < 0) { const q = w.g < 0 ? -1 : ((now + (w.g ? 23 : 0)) % 46 + 46) % 46, ok = w.g < 0 ? !out.fleet.some(o => !o.hide && o.v > .6 && Math.hypot(o.x - w.x, o.y - w.y) < 24) : q > 20.8 && q < 45 - w.len / p.sp; if (ok) { p.on = true; p.rest = 0; } else p.rest = .3 + r() * .5; } }
    else if (p.stop > 0) p.stop -= dt; else { p.d += p.sp * dt; p.move = p.sp * dt; p.phase += p.sp * dt * 4.5 / p.scale; p.amp += (.8 - p.amp) * Math.min(1, dt * 5); if (p.d > w.len + 1.6) { p.on = false; p.side = !p.side; p.d = 0; p.rest = 4 + r() * 16; } }
    const along = p.on ? p.d - p.back * (1 - Math.min(1, p.d / 2)) : -p.back, [A2] = p.side ? [w.A] : [w.B], ex = p.on ? A : A2, sx = p.on ? dx : (p.side ? w.B[0] - w.A[0] : w.A[0] - w.B[0]) / w.len, sy = p.on ? dy : (p.side ? w.B[1] - w.A[1] : w.A[1] - w.B[1]) / w.len; const X = ex[0] + sx * along + w.ux * p.off, Y = ex[1] + sy * along + w.uy * p.off; if (p.on || p.x === 0) { p.x = X; p.y = Y; } else { p.x += (X - p.x) * Math.min(1, dt * 2); p.y += (Y - p.y) * Math.min(1, dt * 2); } p.h = kerb(p.x, p.y); const want = Math.atan2(sy, sx) + Math.PI / 2, d = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a)); p.a += d * Math.min(1, dt * 4); if (p.on && F.roadAt(p.x, p.y) < .3) cross.push([p.x, p.y]);
  };

  const at = (p, dt) => { // move along the lane, turn round at its end
    const { L } = p, len = L.acc.at(-1); p.s += p.dir * p.sp * dt; if (p.s < .5 || p.s > len - .5) { p.dir *= -1; p.s = Math.max(.5, Math.min(len - .5, p.s)); }
    let i = p.i ?? 1; while (i < L.length - 1 && L.acc[i] < p.s) i++; while (i > 1 && L.acc[i - 1] > p.s) i--; p.i = i; const t = (p.s - L.acc[i - 1]) / (L.acc[i] - L.acc[i - 1] || 1), A = L[i - 1], B = L[i], j = Math.min(L.length - 1, i + 2), k = Math.max(0, i - 3), dx = L[j][0] - L[k][0], dy = L[j][1] - L[k][1], q = Math.hypot(dx, dy) || 1;
    p.x = A[0] + (B[0] - A[0]) * t - dy / q * p.side; p.y = A[1] + (B[1] - A[1]) * t + dx / q * p.side; const want = Math.atan2(dy * p.dir, dx * p.dir) + Math.PI / 2, d = Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a)); p.a += d * Math.min(1, dt * 5); p.phase += p.sp * dt * 4.5 / p.scale; p.h = L.h[i - 1] + (L.h[i] - L.h[i - 1]) * t; p.amp = .75 + (p.sp - 1.05) * .45; p.move = p.sp * dt;
  };
  for (const p of folk) if (p.L) { at(p, 0); p.a = Math.atan2(p.L[Math.min(p.L.length - 1, p.i + 2)][1] - p.y, p.L[Math.min(p.L.length - 1, p.i + 2)][0] - p.x) + Math.PI / 2 + (p.dir < 0 ? Math.PI : 0); }
  const look = new THREE.Vector3(), near = []; let turnNo = 0;
  const update = (dt, now, cam) => {
    cam.getWorldDirection(look); const l = Math.hypot(look.x, look.z) || 1, lx = look.x / l, lz = look.z / l, e = cam.position; near.length = cross.length = 0; for (const p of folk) if (p.W) over(p, dt, now); for (const v of mesh) for (const q of v) q.n = 0;
    turnNo++; for (let pi = 0; pi < folk.length; pi++) { const p = folk[pi];
      const gone = p.L && Math.abs(p.x - e.x) + Math.abs(p.y + e.z) > 190; if (gone && (pi + turnNo) % 16) continue; const dtAll = dt; dt = gone ? dtAll * 16 : dtAll;
      if (p.L) { const wait = p.stop > 0; if (wait) { p.stop -= dt; p.amp *= .9; p.move = 0; } else at(p, dt); }
      dt = dtAll; if (gone) continue;
      const dx = p.x - e.x, dz = -p.y - e.z, d = Math.hypot(dx, dz); if (d < 6 && !p.ride) near.push([p.x, p.y, .24, p]); if (d > 130 || (d > 14 && dx * lx + dz * lz < d * .45)) continue;
      const lv = d < 11 && mesh[p.v][0].n < mesh[p.v][0].N ? 0 : d < 34 && mesh[p.v][1].n < mesh[p.v][1].N ? 1 : 2, q = mesh[p.v][lv]; if (q.n >= q.N) continue; const o = q.n++ * FL, b = q.b.array, t = now + p.seed, sway = p.idle ? Math.sin(t * .7) * .02 : 0;
      b[o] = p.x; b[o + 1] = p.h; b[o + 2] = -p.y; b[o + 3] = p.a + sway; b[o + 4] = p.phase; b[o + 5] = p.amp; b[o + 6] = p.hip; b[o + 7] = p.knee; b[o + 8] = p.arm + (p.sit ? Math.max(0, Math.sin(t * .5)) ** 8 * .35 : sway); b[o + 9] = p.elbow + (p.sit ? Math.max(0, Math.sin(t * .5)) ** 8 * .7 : 0); b[o + 10] = p.scale; b[o + 11] = p.look + (p.idle ? Math.sin(t * .31) * .5 : Math.sin(t * .4) * .18); b.set(p.col, o + 12); b.set(p.leg, o + 16); b[o + 20] = p.move;
    }
    for (const v of mesh) for (const q of v) { q.g.instanceCount = q.n; q.m.visible = q.n > 0; if (q.n) { q.b.clearUpdateRanges(); q.b.addUpdateRange(0, q.n * FL); q.b.needsUpdate = true; } }
  };
  Object.assign(out, { update, near, cross, add: o => { person(o); return folk.at(-1); }, folk, lanes, walks, count: { gehend: folk.filter(p => p.L).length, sitzend: folk.filter(p => p.sit).length, wartend: folk.filter(p => p.stand).length }, tris: mesh.map(v => v.map(q => q.g.index.count / 3)) }); return out;
}
