import * as THREE from 'three/webgpu';
import { Kit, V, isStill, kitMaterial } from './kit.js';
import { parkedBike } from './bike.js';
import { rng } from './random.js';
import { vec3 } from 'three/tsl';
import { night } from './night.js';

const GREY = '#6d7274', DARK = '#26292b', GREEN = '#24382c';

// What stands on the pavement of one square.
export function furnitureData(world, ground, F, props = {}, inCore = () => true) {
  const r = rng('moebel' + (world.key ?? '')), solid = [], on = {}, get = (k, v) => world.nodes.filter(n => n.t[k] === v).map(n => n.p);
  const grad = (x, y) => { const e = .6, gx = F.roadAt(x + e, y) - F.roadAt(x - e, y), gy = F.roadAt(x, y + e) - F.roadAt(x, y - e), l = Math.hypot(gx, gy) || 1; return [gx / l, gy / l]; };
  const toKerb = ([x, y], want) => { for (let i = 0; i < 12; i++) { const d = F.roadAt(x, y); if (Math.abs(d - want) < .1) break; const [a, b] = grad(x, y); x += a * (want - d) * .8; y += b * (want - d) * .8; } return Math.abs(F.roadAt(x, y) - want) < .5 ? [x, y] : null; };
  const place = (k, x, y, a, s = 1, rad = 0) => { (on[k] ??= []).push([x, ground(x, y) + (F.roadAt(x, y) > 0 ? .13 : 0), -y, a, s]); if (rad) solid.push([x, y, rad]); };
  const face = (x, y) => { const [a, b] = grad(x, y); return Math.atan2(-a, b); }; // +z of the object looks at the road

  // street lamps of the map, plus even spacing where the map has gaps
  const lamps = get('highway', 'street_lamp').concat(world.lamps ?? []); for (const p of lamps) { const q = F.roadAt(...p) < .3 ? toKerb(p, .6) : p; if (q) place('lampe', ...q, face(...q), 1, .12); }
  for (const p of get('amenity', 'bench')) place('bank', ...p, face(...p));
  for (const p of get('amenity', 'waste_basket')) place('eimer', ...p, face(...p), 1, .22);
  for (const p of get('barrier', 'bollard')) place('poller', ...p, 0, 1, .1);
  for (const p of get('advertising', 'column')) place('saeule', ...p, r() * 6, 1, .72);
  for (const p of get('amenity', 'post_box')) place('post', ...p, face(...p), 1, .3);
  for (const p of get('amenity', 'vending_machine').slice(0, 12)) place('kasten', ...p, face(...p), 1, .4);
  for (const p of get('highway', 'traffic_signals')) for (const s of [-1, 1]) { const [ux, uy] = F.dirAt(...p); let [x, y] = p; for (let i = 0; i < 40 && F.roadAt(x, y) < .5; i++) { x += -uy * s * .4; y += ux * s * .4; } if (Math.abs(F.roadAt(x, y) - .5) < .6) place('ampel', x, y, Math.atan2(ux * -s, -uy * -s) , 1, .12); }
  for (const p of get('highway', 'bus_stop')) { const q = toKerb(p, .9); if (q) place('halte', ...q, face(...q), 1, .1); }
  for (const p of get('railway', 'subway_entrance')) { const q = F.roadAt(...p) < 1.6 ? toKerb(p, 1.8) : p; if (q && F.wallAt(...q) > 1.6) place('ubahn', ...q, face(...q) + Math.PI / 2, 1, 1.1); }
  for (const p of get('railway', 'tram_stop')) { const q = toKerb(p, .9); if (q) place('halte', ...q, face(...q), 1, .1); }

  // bike stands, mostly occupied, and bikes leaning along the pavement
  const bikes = [[], [], [], []], bike = (x, y, a) => { bikes[r() * 4 | 0].push([x, ground(x, y) + .13, -y, a]); };
  for (const n of world.nodes) if (n.t.amenity === 'bicycle_parking') { const q = F.roadAt(...n.p) < .5 ? toKerb(n.p, 1.1) : n.p; if (!q) continue; const [ux, uy] = F.dirAt(...q), a = face(...q), c = Math.min(6, Math.max(2, (+n.t.capacity || 6) / 2 | 0)); for (let i = 0; i < c; i++) { const o = (i - (c - 1) / 2) * .95, x = q[0] + ux * o, y = q[1] + uy * o; if (F.roadAt(x, y) < .3) continue; place('buegel', x, y, a); for (const s of [-.2, .2]) if (r() < .68) bike(x + ux * s, y + uy * s, a + (r() < .5 ? 0 : Math.PI) + (r() - .5) * .12); } }
  for (const [x, y] of lamps) if (r() < .55 && F.roadAt(x, y) > .4 && F.roadAt(x, y) < 3) { const [ux, uy] = F.dirAt(x, y); bike(x + ux * .3 - uy * .18, y + uy * .3 + ux * .18, Math.atan2(ux, -uy) + (r() < .5 ? 0 : Math.PI)); }

  // what the shops put outside
  for (const k in props) for (const [x, y, a] of props[k]) { if (k !== 'muell' && (F.roadAt(x, y) < 1.9 || !solid.every(([u, v, q]) => Math.hypot(u - x, v - y) > q + .45))) continue; if (k === 'rad') { bike(x, y, a + .35); continue; } place(k, x, y, a, 1, k === 'tisch' ? .5 : k === 'muell' ? 0 : .35); }

  if (world.key) for (const l of [on.lampe, on.ampel, on.halte]) if (l) for (let i = l.length; i--;) if (!inCore(l[i][0], -l[i][2])) l.splice(i, 1);
  return { on, bikes, solid };
}
export const FAR = { kisten: 80, eimerblumen: 80, stange: 80, muell: 60, tisch: 90, buegel: 90, poller: 90, bank: 120, lampe: 320, ampel: 260 };
export function furnitureKits() {
  const K = {}, r = rng('moebel');
  { const k = new Kit(); k.lathe([[.0, 0], [.13, 0], [.13, .05], [.085, .12], [.08, .9], [.055, .98], [.05, 4.2]], GREEN).path([V(0, 4.1, 0), V(0, 4.75, .05), V(0, 5.05, .4), V(0, 5.0, .85)], .032, GREEN).lathe([[0, .2], [.06, .19], [.12, .1], [.26, .02], [.27, 0]], GREEN, 0, 4.82, .87).ball(0, 4.82, .87, .17, '#e9e0c8', 1, .75, 1); K.lampe = k.done(); }
  { const k = new Kit(); for (const x of [-.7, .7]) k.box(.05, .42, .42, x, .21, 0, DARK).box(.05, .45, .05, x, .62, -.2, DARK, -.2); for (let i = 0; i < 4; i++) k.box(1.7, .035, .09, 0, .44, -.15 + i * .11, '#7a5534'); for (let i = 0; i < 3; i++) k.box(1.7, .09, .03, 0, .56 + i * .12, -.2 - i * .024, '#7a5534', -.2); K.bank = k.done(); }
  { const k = new Kit(); k.lathe([[0, .32], [.17, .32], [.2, .38], [.21, .86], [.17, .95], [0, .98]], '#d8761c').box(.05, .9, .05, 0, .45, -.22, DARK).box(.2, .07, .02, 0, .8, .2, '#1c1c1c'); K.eimer = k.done(); }
  K.poller = new Kit().lathe([[0, 0], [.06, 0], [.055, .82], [.075, .84], [.07, .92], [0, .97]], DARK).done();
  { const k = new Kit(), P = ['#c8432b', '#e6c23a', '#2d6a8c', '#efe8da', '#1f2326', '#4b8a57', '#b7507e']; k.lathe([[0, 0], [.68, 0], [.68, .35], [.63, .38], [.63, 2.75], [.74, 2.8], [.74, 2.95], [.5, 3.12], [.2, 3.3], [0, 3.34]], '#8f8d84', 0, 0, 0, 32); for (let i = 0; i < 22; i++) { const a = r() * 6.28, w = .5 + r() * .35, h = .6 + r() * .4, y = .85 + r() * 1.45; k.add(new THREE.CylinderGeometry(.634 + i * .0005, .634 + i * .0005, h, 10, 1, true, a, w).translate(0, y, 0), P[r() * 7 | 0]); k.add(new THREE.CylinderGeometry(.6365 + i * .0005, .6365 + i * .0005, h * .16, 8, 1, true, a + w * .12, w * .7).translate(0, y + h * .25, 0), i % 2 ? '#f4f0e6' : '#17181a'); } K.saeule = k.done(); }
  K.post = new Kit().box(.09, .75, .09, 0, .38, 0, DARK).box(.5, .62, .34, 0, 1.05, 0, '#e8b200').box(.34, .03, .02, 0, 1.24, .175, '#16181a').box(.52, .03, .37, 0, 1.37, 0, '#c99a00').done();
  K.kasten = new Kit().box(.7, 1.55, .42, 0, .8, 0, '#878d8c').box(.6, 1.35, .02, 0, .82, .215, '#747a79').box(.74, .05, .46, 0, 1.6, 0, '#6c7271').done();
  { const k = new Kit(); k.tube(V(0, 0, 0), V(0, 3.35, 0), .055, GREY); for (const [y, c] of [[3.1, '#3a0f0b'], [2.8, '#3a2a08'], [2.5, '#0c2a18']]) k.box(.3, .29, .2, 0, y, .17, '#15181a').add(new THREE.CircleGeometry(.1, 18).translate(0, y, .275), c).add(new THREE.CylinderGeometry(.115, .115, .13, 14, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, y, .33), '#15181a'); k.box(.2, .4, .14, .2, 2.05, 0, '#15181a').box(.12, .2, .08, 0, 1.05, .07, '#e0b010'); K.ampel = k.done(); }
  K.halte = new Kit().tube(V(0, 0, 0), V(0, 3.1, 0), .04, GREY).add(new THREE.CylinderGeometry(.27, .27, .04, 28).rotateX(Math.PI / 2).translate(0, 2.85, .02), '#e8c400').add(new THREE.CylinderGeometry(.2, .2, .045, 28).rotateX(Math.PI / 2).translate(0, 2.85, .02), '#1d6b38').box(.5, .16, .03, 0, 2.45, .02, '#f2efe6').box(.42, .6, .04, 0, 1.5, .05, '#e9e6dc').done();
  K.buegel = new Kit().path([V(0, 0, -.38), V(0, .72, -.38), V(0, .84, -.27), V(0, .85, 0), V(0, .84, .27), V(0, .72, .38), V(0, 0, .38)], .024, '#8d9294', 40).done();
  { const k = new Kit(); k.q = .5; k.lathe([[0, 0], [.2, 0], [.18, .03], [.02, .05], [.02, .71], [.33, .72], [.33, .745], [0, .75]], '#33302c'); for (const s of [-1, 1]) { const x = s * .56; k.box(.4, .03, .4, x, .45, 0, '#8a5a34'); for (const a of [-.17, .17]) for (const b of [-.17, .17]) k.tube(V(x + a, 0, b), V(x + a, .45, b), .012, DARK); for (let i = 0; i < 3; i++) k.box(.02, .06, .4, x + s * .2, .6 + i * .11, 0, '#8a5a34'); for (const b of [-.18, .18]) k.tube(V(x + s * .19, .45, b), V(x + s * .21, .88, b), .012, DARK); } k.ball(.1, .79, .05, .035, '#f1ece0').ball(-.12, .78, -.08, .03, '#f1ece0'); K.tisch = k.done(); }
  { const k = new Kit(.6), O = ['#c8641c', '#b3261e', '#6f8f2c', '#d9b33a', '#7a4a86', '#8fae52']; for (let i = 0; i < 4; i++) { const x = (i - 1.5) * .5; k.box(.46, .22, .36, x, .62, .12, i % 2 ? '#2f6b45' : '#7d5c36', .32).box(.46, .22, .36, x, .34, -.02, '#7d5c36', .2).box(.05, .55, .3, x - .2, .28, -.1, '#5a5c5c'); for (let j = 0; j < 16; j++) k.ball(x - .17 + j % 4 * .11, .755 - (j >> 2) * .031 + r() * .015, .0 + (j >> 2) * .085, .05, O[i + (r() < .1 ? 1 : 0)]); } K.kisten = k.done(); }
  { const k = new Kit(.5), O = ['#c23b52', '#e3b63a', '#e8e3dc', '#8d5aa3', '#d9702f', '#c98aa5']; for (let i = 0; i < 5; i++) { const x = (i % 3 - 1) * .36 + (i > 2 ? .18 : 0), z = i > 2 ? .2 : -.1; k.lathe([[0, 0], [.1, 0], [.14, .3], [.13, .3]], i % 2 ? '#4b5250' : '#8f9693', x, 0, z, 14); for (let j = 0; j < 13; j++) { const a = r() * 6.28, q = r() * .15, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, Y = .45 + r() * .16; k.tube(V(x + (X - x) * .3, .25, z + (Z - z) * .3), V(X, Y, Z), .006, '#3f6a2c').ball(X, Y, Z, .034, O[(i + (r() < .25 ? 1 : 0)) % 6]).ball(X + .04, Y - .07, Z, .03, '#456f30', 1.5, .4, .8); } } K.eimerblumen = k.done(); }
  { const k = new Kit(.7), O = ['#2a3142', '#7a3b34', '#b9a98a', '#56604f', '#1d1e20', '#8c8f92', '#a5702f']; for (const s of [-1, 1]) k.tube(V(s * .62, 0, -.22), V(s * .62, 0, .22), .014, '#9aa0a2').tube(V(s * .62, 0, 0), V(s * .62, 1.45, 0), .014, '#9aa0a2'); k.tube(V(-.64, 1.45, 0), V(.64, 1.45, 0), .014, '#9aa0a2'); for (let i = 0; i < 15; i++) { const x = -.55 + i * .078, l = .6 + r() * .35; k.box(.035, l, .42, x, 1.38 - l / 2, 0, O[r() * 7 | 0], 0, (r() - .5) * .2).box(.03, .12, .24, x, 1.38, 0, O[r() * 7 | 0]); } K.stange = k.done(); }
  { const k = new Kit(.7); for (const [x, c] of [[-.7, '#20262a'], [0, '#8a6a1c'], [.7, '#24508a']]) { k.box(.58, .95, .6, x, .58, 0, '#25282a').box(.62, .07, .68, x, 1.09, 0, c, -.06); for (const s of [-1, 1]) k.tube(V(x + s * .22, .1, -.25), V(x + s * .28, .1, -.25), .1, '#111'); } K.muell = k.done(); }
  const bulb = new THREE.MeshBasicNodeMaterial(); bulb.colorNode = vec3(1, .74, .42).mul(night.mul(7).add(.62));
  K.oberleitung = new Kit(.7).tube(V(0, 0, 0), V(0, 7.4, 0), .1, '#4b5a52', .07).tube(V(0, 0, 0), V(0, .5, 0), .14, '#4b5a52').done();
  const scooter = c => { const k = new Kit(.6); return k.box(.15, .05, .62, 0, .13, 0, '#202326').box(.13, .01, .5, 0, .158, 0, c).tube(V(0, .12, .33), V(0, 1.08, .22), .024, c).tube(V(-.24, 1.1, .2), V(.24, 1.1, .2), .015, '#17181a').add(new THREE.CylinderGeometry(.11, .11, .05, 14).rotateZ(Math.PI / 2).translate(0, .11, .37), '#101112').add(new THREE.CylinderGeometry(.11, .11, .05, 14).rotateZ(Math.PI / 2).translate(0, .11, -.36), '#101112').done(); };
  K.roller0 = scooter('#2fae5f'); K.roller1 = scooter('#e3512b'); K.roller2 = scooter('#17b6b0');
  // a U for the underground: blue cube on a post, stairs behind a stone wall
  K.ubahn = new Kit().tube(V(0, 0, 0), V(0, 3.5, 0), .05, '#3b4246').box(.72, .72, .16, 0, 3.7, 0, '#0b4fa3').box(.1, .42, .18, -.17, 3.74, 0, '#f4f4f0').box(.1, .42, .18, .17, 3.74, 0, '#f4f4f0').box(.44, .1, .18, 0, 3.53, 0, '#f4f4f0').box(.22, 1.0, 4.4, 1.1, .5, -2.4, '#8f8a80').box(.22, 1.0, 4.4, -1.1, .5, -2.4, '#8f8a80').box(2.4, 1.0, .22, 0, .5, -4.6, '#8f8a80').box(2, .02, 4.2, 0, .03, -2.4, '#17181a').done();
  return { K, mat: isStill(kitMaterial()), bikes: ['#1f4e79', '#8c1d18', '#1d1f21', '#5d7a66'].map(c => parkedBike(c)), bulb: [new THREE.SphereGeometry(.18, 16, 10).scale(1, .75, 1).translate(0, 4.815, .87), isStill(bulb)] };
}
