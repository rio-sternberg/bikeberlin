// The bike and the person on it. The figure is a Rocketbox avatar (MIT, see scripts/build_rider.mjs) whose arms, legs and fingers are posed here in every frame.
import * as THREE from 'three/webgpu';
import { Kit, V, kitMaterial } from './kit.js';
import { FRONT, REAR, WHEEL, forkKit, frameKit, wheelKit } from './bike.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { asset } from './tex.js';

const { lerp } = THREE.MathUtils, CREAM = '#cfc5a8', Q = THREE.Quaternion;

export async function loadRider() {
  const pic = async (f, srgb) => { const t = await new THREE.TextureLoader().loadAsync(asset('people/' + f)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const [meta, bin, body, normal, head] = await Promise.all([fetch(asset('people/rider.json')).then(r => r.json()), fetch(asset('people/rider.bin')).then(r => r.arrayBuffer()), pic('rider-body.jpg', true), pic('rider-normal.jpg'), pic('rider-head.jpg', true)]);
  const g = new THREE.BufferGeometry(), a = (k, T, n, norm) => new THREE.BufferAttribute(new T(bin, ...meta[k]), n, norm); g.setAttribute('position', a('position', Float32Array, 3)); g.setAttribute('normal', a('normal', Int8Array, 4, true)); g.setAttribute('uv', a('uv', Float32Array, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from(new Uint8Array(bin, ...meta.bone)), 4)); g.setAttribute('skinWeight', a('weight', Float32Array, 4)); g.setIndex(a('index', Uint16Array, 1));
  { const n = g.attributes.normal, f = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) for (let c = 0; c < 3; c++) f[i * 3 + c] = n.getComponent(i, c); g.setAttribute('normal', new THREE.BufferAttribute(f, 3)); }
  const cloth = new THREE.MeshStandardNodeMaterial({ map: body, normalMap: normal, roughness: .78 }), skin = new THREE.MeshStandardNodeMaterial({ map: head, roughness: .55 }), none = new THREE.MeshBasicNodeMaterial({ visible: false });
  const bones = meta.bones.map(b => { const o = new THREE.Bone(); o.name = b[0]; return o; }), world = meta.bones.map(b => new THREE.Matrix4().compose(V(b[2], b[3], b[4]), new Q(b[5], b[6], b[7], b[8]), V(1, 1, 1)));
  meta.bones.forEach((b, i) => { const m = b[1] < 0 ? world[i].clone() : world[b[1]].clone().invert().multiply(world[i]); m.decompose(bones[i].position, bones[i].quaternion, bones[i].scale); bones[i].scale.set(1, 1, 1); if (b[1] >= 0) bones[b[1]].add(bones[i]); });
  const skeleton = new THREE.Skeleton(bones, world.map(m => m.clone().invert())), top = bones[meta.bones.findIndex(b => b[1] < 0)];
  const make = list => { const h = g.clone(); h.clearGroups(); list.forEach(([k, m]) => h.addGroup(...meta.groups[k], m)); return h; }, seen = new THREE.SkinnedMesh(make([[0, 0], [1, 1]]), [cloth, skin]), own = new THREE.SkinnedMesh(make([[3, 0]]), [cloth, none]);
  const root = new THREE.Group(); root.add(top); for (const m of [seen, own]) { m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; root.add(m); }
  return { root, top, seen, own, bone: Object.fromEntries(bones.map(b => [b.name, b])), rest: new Map(bones.map(b => [b, [b.position.clone(), b.quaternion.clone()]])) };
}

export function makeRider(fig) {
  const metal = kitMaterial(), root = new THREE.Group(); root.rotation.order = 'YXZ';
  const mesh = (kit, mat, to = root) => { const m = new THREE.Mesh(kit.done(), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; to.add(m); return m; };
  mesh(frameKit(CREAM), metal);
  const piv = V(0, 1, .3), axis = V(0, .28, -.1).normalize(), fork = new THREE.Group(); fork.position.copy(piv); root.add(fork);
  const fk = forkKit(CREAM); fk.l.forEach(g => g.translate(-piv.x, -piv.y, -piv.z)); mesh(fk, metal, fork);
  const wheels = [[root, V(0, WHEEL, REAR)], [fork, V(0, WHEEL, FRONT).sub(piv)]].map(([g, at]) => { const w = mesh(wheelKit(), metal, g); w.position.copy(at); return w; });
  const crank = new THREE.Group(); crank.position.set(0, .29, -.06); root.add(crank); { const k = new Kit(); k.add(new THREE.CylinderGeometry(.092, .092, .006, 36).rotateZ(Math.PI / 2).translate(.045, 0, 0), '#33363a'); for (const s of [-1, 1]) k.tube(V(s * .07, 0, 0), V(s * .085, s * .17, 0), .012, '#b4b7ba', .009); mesh(k, metal, crank); }
  const pedals = [-1, 1].map(s => mesh(new Kit().box(.1, .02, .085, s * .135, 0, 0, '#17181a'), metal));

  root.add(fig.root); const B = fig.bone, up = V(0, 1, 0);
  // bike computer on the stem: speed, clock-like and lit at night
  const pad = document.createElement('canvas'); pad.width = 256; pad.height = 176; const pg = pad.getContext('2d'), pt = new THREE.CanvasTexture(pad); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8;
  { const k = new Kit(1.5), up = V(0, .55, .835), n = V(0, .835, -.55), c = V(0, 1.092, .362).sub(piv), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-1, 0, 0), up, n)), body = new RoundedBoxGeometry(.128, .094, .026, 4, .01).applyQuaternion(q).translate(...c), foot = new RoundedBoxGeometry(.05, .05, .05, 3, .01).applyQuaternion(q).translate(...c.clone().addScaledVector(n, -.03)); k.add(body, '#1b1c1e').add(foot, '#121314'); for (const s of [-1, 1]) k.path([c.clone().add(V(s * .05, -.012, .03)), c.clone().add(V(s * .085, -.02, .06)), c.clone().add(V(s * .07, -.09, .1)), c.clone().add(V(s * .015, -.2, .07))], .004, '#0f1011', 24, 8); mesh(k, metal, fork);
    const sm = new THREE.MeshStandardNodeMaterial({ roughness: .12, map: pt, emissiveMap: pt, emissive: '#ffffff', emissiveIntensity: .55 }), scr = new THREE.Mesh(new THREE.PlaneGeometry(.108, .074).applyQuaternion(q).translate(...c.clone().addScaledVector(n, .0133)), sm); scr.frustumCulled = false; fork.add(scr); }
  let shown = -1; const speedo = v => { if (v === shown) return; shown = v; pg.fillStyle = '#0b0d0f'; pg.fillRect(0, 0, 256, 176); pg.fillStyle = '#eef3f5'; pg.textBaseline = 'alphabetic'; pg.textAlign = 'right'; pg.font = '700 118px "Helvetica Neue",Arial'; pg.fillText(v, 164, 122); pg.textAlign = 'left'; pg.font = '600 27px "Helvetica Neue",Arial'; pg.fillStyle = '#aeb8bf'; pg.fillText('km/h', 176, 122); pg.strokeStyle = '#aeb8bf'; pg.lineWidth = 3; pg.strokeRect(182, 34, 42, 20); pg.fillRect(224, 40, 4, 8); pg.fillStyle = '#7ddc8a'; pg.fillRect(186, 38, 28, 12); pg.fillStyle = '#2b3238'; pg.fillRect(24, 146, 208, 5); pg.fillStyle = '#f0b400'; pg.fillRect(24, 146, 208 * Math.min(1, v / 32), 5); pt.needsUpdate = true; };
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.06, .035, .012), new THREE.MeshStandardNodeMaterial({ color: '#300', emissive: '#ff2010', emissiveIntensity: 4 })); lamp.position.set(0, .68, -.878); root.add(lamp);

  { // helmet, fixed to the head
    const h = new Kit(1.2), hp = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * 1.5; hp.push([Math.sin(a) * .122, Math.cos(a) * .122]); } hp.push([.112, -.004]); h.add(new THREE.LatheGeometry(hp.map(q => new THREE.Vector2(...q)), 40).scale(.9, 1, 1.16).rotateX(-.1).translate(0, 0, 0), '#e4e2da'); for (const x of [-.055, -.018, .018, .055]) h.path([V(x, .085 - Math.abs(x) * .25, .1), V(x * 1.1, .126 - Math.abs(x) * .45, 0), V(x, .08 - Math.abs(x) * .3, -.11)], .0075, '#1f2124', 16, 6);
    const m = mesh(h, metal, B.Head); m.userData.helmet = true; root.updateMatrixWorld(true); const e = new THREE.Matrix4().copy(B.Head.matrixWorld).invert().multiply(new THREE.Matrix4().makeTranslation(0, 1.735, .028)); e.decompose(m.position, m.quaternion, m.scale); fig.helmet = m; }

  // ---- joints. All positions are in the bike's own space.
  const inv = new THREE.Matrix4(), t0 = new THREE.Matrix4(), P = b => V().setFromMatrixPosition(b.matrixWorld), wq = (b, o = new Q()) => o.setFromRotationMatrix(t0.extractRotation(b.matrixWorld));
  const turn = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q).multiply(wq(b))); b.updateMatrixWorld(true); }, setW = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); };
  const aim = (b, child, dir) => turn(b, new Q().setFromUnitVectors(P(child).sub(P(b)).normalize(), dir.clone().normalize()));
  const reach = (a, b, c, T, pole) => { const A = P(a), l1 = P(b).distanceTo(A), l2 = P(c).distanceTo(P(b)), d = T.clone().sub(A), L = Math.min(d.length(), (l1 + l2) * .998), u = d.normalize(), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = pole.clone().addScaledVector(u, -pole.dot(u)).normalize(); aim(a, b, u.clone().multiplyScalar(x).addScaledVector(n, h)); aim(b, c, T.clone().sub(P(b))); };
  // the fist round the grip, worked out once
  const free = fig.root.parent; fig.root.removeFromParent(); fig.root.updateMatrixWorld(true);
  const hands = [-1, 1].map(s => { const k = s < 0 ? 'R_' : 'L_', H = B[k + 'Hand'], F = n => B[k + 'Finger' + n], h = P(H), across = P(F(1)).sub(P(F(4))).normalize(), along = P(F(2)).add(P(F(3))).multiplyScalar(.5).sub(h); along.addScaledVector(across, -along.dot(across)).normalize();
    const palm = V().crossVectors(across, along).multiplyScalar(-s), frame = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, V().crossVectors(across, along))), rot = (b, ax, a) => turn(b, new Q().setFromAxisAngle(ax, a));
    const bend = [[1, .95, 1.25, .8], [2, 1, 1.3, .85], [3, 1.04, 1.3, .85], [4, 1.08, 1.25, .8]]; for (const [n, a, b, c] of bend) { const ax = across.clone().multiplyScalar(-s); rot(F(n), ax, a); rot(F(n + '1'), ax, b); rot(F(n + '2'), ax, c); }
    // thumb: under the bar, closing towards the fingers
    rot(F('0'), along.clone().multiplyScalar(s), .5); rot(F('0'), across.clone().multiplyScalar(-s), .55); rot(F('01'), across.clone().multiplyScalar(-s), .5); rot(F('01'), palm, s * -.35); rot(F('02'), palm, s * -.5);
    const list = []; H.traverse(b => { if (b !== H && b.isBone) list.push([b, b.quaternion.clone()]); }); const knuckle = P(F(2)).add(P(F(3))).multiplyScalar(.5).sub(h).length();
    const t = V(s * .7, -.04, -.7).normalize(), f = V(s * .7, 0, .7).normalize(), slope = .06, d = f.clone().multiplyScalar(Math.cos(slope)).addScaledVector(up, -Math.sin(slope)), a2 = t.clone().negate(), al = d.clone().addScaledVector(a2, -d.dot(a2)).normalize(), goal = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a2, al, V().crossVectors(a2, al)));
    const down = V().crossVectors(a2, al).multiplyScalar(-s), grip = V(s * .272, 1.053, .237).sub(piv);
    return { s, k, list, turn: goal.multiply(frame.invert()).multiply(wq(H)), wrist: grip.addScaledVector(al, -knuckle + .004).addScaledVector(down, -.021) }; });
  free.add(fig.root);
  const REST = [...fig.rest], fq = new Q(), lean1 = V(1, 0, 0), pel = B.Pelvis.parent;
  const update = (s, first) => {
    speedo(Math.round(Math.abs(s.v) * 3.6));
    wheels[0].rotation.x = wheels[1].rotation.x = s.roll; crank.rotation.x = s.crank; fork.quaternion.setFromAxisAngle(axis, s.steer); fork.updateMatrix();
    fig.seen.visible = !first; fig.own.visible = first; fig.helmet.visible = !first;
    // worked out with the bike at the origin, then hung back onto it
    fig.root.removeFromParent(); for (const [b, [p, q]] of REST) { b.position.copy(p); b.quaternion.copy(q); }
    const sway = Math.sin(s.crank) * .02 * Math.min(1, Math.abs(s.v)); pel.position.y += first ? -.1 : .06; pel.position.z -= first ? .2 : .27; pel.position.x += sway * .4; fig.root.updateMatrixWorld(true);
    const L = first ? .2 : .4; turn(B.Spine1, new Q().setFromAxisAngle(lean1, L * .55)); turn(B.Spine2, new Q().setFromAxisAngle(lean1, L * .45)); turn(B.Neck, new Q().setFromAxisAngle(lean1, -L * .45)); turn(B.Head, new Q().setFromEuler(new THREE.Euler(-L * .4, s.yaw * .35 + s.steer * .8, 0)));
    for (const [i, sd] of [-1, 1].entries()) {
      const k = sd < 0 ? 'R_' : 'L_', a = s.crank + (sd > 0 ? 0 : Math.PI), ped = V(sd * .135, .29 + Math.cos(a) * .17, -.06 + Math.sin(a) * .17); pedals[i].position.set(0, ped.y, ped.z); const tilt = .1 + Math.sin(a) * .24;
      reach(B[k + 'Thigh'], B[k + 'Calf'], B[k + 'Foot'], V(sd * .118, ped.y + .1 + Math.sin(tilt) * .1, ped.z - .12), V(sd * .12, .3, 1)); aim(B[k + 'Foot'], B[k + 'Toe0'], V(sd * .05, -.55 - tilt, 1));
      const h = hands[i], w = h.wrist.clone().applyMatrix4(fork.matrix); reach(B[k + 'UpperArm'], B[k + 'Forearm'], B[k + 'Hand'], w, first ? V(sd * .55, -1, -.25) : V(sd * .8, -.7, -.3)); setW(B[k + 'Hand'], fq.copy(fork.quaternion).multiply(h.turn)); for (const [b, q] of h.list) b.quaternion.copy(q);
    }
    root.add(fig.root);
  };
  return { root, update, fig };
}
