import { asset } from './tex.js';
import * as THREE from 'three/webgpu';
import { attribute, cos, cross, dFdx, dFdy, float, floor, max, mix, mod, normalize, positionView, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3, vec4 } from 'three/tsl';
import { moving } from './kit.js';

// Real people: Microsoft Rocketbox avatars (MIT), prepared by scripts/build_people.mjs.
// All movements are ready-made joint tables in one texture; every person only knows which row to read.
export async function loadFigures(url = asset('people/')) {
  const get = f => fetch(url + f), pic = async (f, srgb) => { const t = await new THREE.TextureLoader().loadAsync(url + f); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  const [meta, body, moves, skinT, headT, hairT, normT] = await Promise.all([get('people.json').then(r => r.json()), get('body.bin').then(r => r.arrayBuffer()), get('moves.bin').then(r => r.arrayBuffer()), pic('body.jpg', true), pic('head.jpg', true), pic('hair.webp', true), pic('normal.jpg')]);
  const W = meta.bones * 3, H = meta.frames * meta.people.length, joints = new THREE.DataTexture(new Uint16Array(moves), W, H, THREE.RGBAFormat, THREE.HalfFloatType); joints.minFilter = joints.magFilter = THREE.LinearFilter; joints.needsUpdate = true;
  const shapes = meta.people.map(p => p.lods.map(l => { const b = new THREE.InterleavedBuffer(new Float32Array(body, l.v, l.n * 8), 8), g = new THREE.BufferGeometry(), raw = new DataView(body, l.v, l.n * 32), nrm = new Int8Array(l.n * 4), bone = new Float32Array(l.n * 4), wt = new Uint8Array(l.n * 4); for (let i = 0; i < l.n; i++) for (let c = 0; c < 4; c++) { nrm[i * 4 + c] = raw.getInt8(i * 32 + 12 + c); bone[i * 4 + c] = raw.getUint8(i * 32 + 24 + c); wt[i * 4 + c] = raw.getUint8(i * 32 + 28 + c); }
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(b, 2, 4)); g.setAttribute('nrm', new THREE.BufferAttribute(nrm, 4, true)); g.setAttribute('bone', new THREE.BufferAttribute(bone, 4)); g.setAttribute('weight', new THREE.BufferAttribute(wt, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(body, l.i, l.c), 1)); return g; }));

  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: .42 }), A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4'), F = attribute('iF', 'float'), bone = attribute('bone', 'vec4'), wt = attribute('weight', 'vec4'), nr = attribute('nrm', 'vec4'), pos = attribute('position', 'vec3');
  // joint matrix rows, blended between two movements
  const row = (b, r, y) => texture(joints, vec2(b.mul(3).add(r + .5).div(W), y.add(.5).div(H))).level(0), rows = [0, 1, 2].map(r => { let s = null; for (const c of ['x', 'y', 'z', 'w']) { const v = mix(row(bone[c], r, B.x), row(bone[c], r, B.y), B.z).mul(wt[c]); s = s ? s.add(v) : v; } return s.toVar(); });
  const P = vec4(pos, 1), n0 = nr.xyz, p0 = vec3(rows[0].dot(P), rows[1].dot(P), rows[2].dot(P)), n1 = vec3(rows[0].xyz.dot(n0), rows[1].xyz.dot(n0), rows[2].xyz.dot(n0));
  const s = sin(A.w), c = cos(A.w), size = float(1).add(C.w), out = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); m.positionNode = out(p0.mul(size)).add(A.xyz);
  const N = varying(transformNormalToView(out(n1))).normalize(), kind = varying(nr.w), headed = step(.3, kind).mul(step(kind, .6)), hairy = step(.6, kind), id = varying(B.w), uvN = attribute('uv', 'vec2').clamp(.001, .999);
  const tile = (i, cols, lines) => vec2(mod(i, cols).add(uvN.x).div(cols), float(1).sub(floor(i.div(cols)).add(float(1).sub(uvN.y)).div(lines))), who = floor(id.add(.5));
  const cb = texture(skinT, tile(who, 4, 3)).rgb, ch = texture(headT, tile(who, 4, 3)).rgb, co = texture(hairT, tile(who, 4, 3)), nt = texture(normT, tile(who.add(headed.mul(meta.people.length)), 4, 6)).xyz.mul(2).sub(1);
  // clothes in other colours, hands stay hands
  const lum = cb.dot(vec3(.3, .6, .1)), flesh = smoothstep(.93, .975, cb.add(1e-4).normalize().dot(vec3(.8, .47, .33).normalize())).mul(smoothstep(.02, .06, lum)), tint = varying(C.xyz), cloth = mix(cb.mul(mix(vec3(1), tint, .55)).mul(1.1), cb, flesh);
  m.colorNode = mix(mix(cloth, ch, headed), co.rgb, hairy); m.opacityNode = mix(float(1), co.a, hairy);
  const dp1 = dFdx(positionView), dp2 = dFdy(positionView), du1 = dFdx(uvN), du2 = dFdy(uvN), q1 = cross(dp2, N), q2 = cross(N, dp1), T = q1.mul(du1.x).add(q2.mul(du2.x)), Bt = q1.mul(du1.y).add(q2.mul(du2.y)), k = max(T.dot(T), Bt.dot(Bt)).max(1e-12).inverseSqrt();
  m.normalNode = normalize(T.mul(k).mul(nt.x).add(Bt.mul(k).mul(nt.y)).mul(hairy.oneMinus()).add(N.mul(mix(nt.z, float(1), hairy)))); m.roughnessNode = mix(mix(float(.86), float(.52), max(headed, flesh)), float(.6), hairy);
  moving(m, vec3(s, 0, c).mul(F)); return { meta, shapes, material: m };
}
