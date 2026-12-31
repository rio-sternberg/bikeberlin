import { Kit, V } from './kit.js';

export const WHEEL = .34, FRONT = .56, REAR = -.5;
const RUB = '#111213', MET = '#b4b7ba', BLK = '#1a1b1d';

export function wheelKit(k = new Kit(), y = 0, z = 0, spokes = 24) {
  k.ring(WHEEL - .018, .018, RUB, 0, y, z).ring(WHEEL - .042, .011, MET, 0, y, z); k.tube(V(-.045, y, z), V(.045, y, z), .02, MET);
  for (let i = 0; i < spokes; i++) { const a = i / spokes * Math.PI * 2, s = i % 2 ? .03 : -.03, b = a + (i % 4 < 2 ? .5 : -.5); k.tube(V(s, y + Math.cos(b) * .02, z + Math.sin(b) * .02), V(0, y + Math.cos(a) * .295, z + Math.sin(a) * .295), .0016, MET, .0016, 4); }
  return k;
}
// City bike, +z is forward.
export function frameKit(color, k = new Kit()) {
  const bb = V(0, .29, -.06), rh = V(0, WHEEL, REAR), st = V(0, .8, -.23), ht = V(0, .88, .34), hb = V(0, .74, .39);
  k.tube(bb, st, .017, color).tube(V(0, .76, -.215), ht, .016, color).tube(bb, hb, .02, color).tube(hb, ht, .022, color);
  for (const s of [-1, 1]) k.tube(V(s * .02, .29, -.06), V(s * .055, WHEEL, REAR), .011, color).tube(V(s * .015, .74, -.21), V(s * .055, WHEEL, REAR), .009, color);
  k.tube(st, V(0, .93, -.27), .013, MET); k.ball(0, .955, -.31, .11, BLK, .72, .3, 1.05).ball(0, .955, -.19, .06, BLK, .5, .4, 1.6);
  for (const [z, a0, a1] of [[REAR, -.35, 1.9]]) { const p = []; for (let i = 0; i <= 10; i++) { const a = a0 + (a1 - a0) * i / 10; p.push(V(0, WHEEL + Math.cos(a) * .37, z - Math.sin(a) * .37)); } k.path(p, .014, BLK); }
  for (const s of [-1, 1]) k.tube(V(s * .06, .73, -.36), V(s * .06, .73, -.82), .007, BLK).tube(V(s * .06, .73, -.72), V(s * .06, WHEEL, REAR), .006, BLK); for (const z of [-.42, -.56, -.7, -.82]) k.tube(V(-.06, .73, z), V(.06, .73, z), .006, BLK);
  k.box(.07, .045, .03, 0, .68, -.86, '#a3150f'); k.box(.012, .07, .4, .05, .33, -.28, BLK); return k;
}
// Everything that turns with the handlebar; origin is the steering axis.
export function forkKit(color, k = new Kit()) {
  for (const s of [-1, 1]) k.path([V(s * .045, WHEEL, FRONT), V(s * .045, .55, .465), V(s * .03, .73, .4)], .011, color, 10);
  k.tube(V(0, .72, .4), V(0, 1.0, .3), .014, MET); k.tube(V(0, 1.0, .3), V(0, 1.03, .36), .016, BLK);
  k.path([V(-.31, 1.05, .2), V(-.2, 1.055, .3), V(-.06, 1.035, .36), V(0, 1.033, .365), V(.06, 1.035, .36), V(.2, 1.055, .3), V(.31, 1.05, .2)], .0125, '#a9adb0', 40); for (const s of [-1, 1]) k.tube(V(s * .135, 1.046, .334), V(s * .165, 1.051, .319), .019, '#2a2c2e').tube(V(s * .2, 1.055, .3), V(s * .212, 1.056, .292), .0205, '#2a2c2e');
  for (const s of [-1, 1]) { k.tube(V(s * .225, 1.056, .283), V(s * .325, 1.049, .185), .0175, RUB, .0175, 14); k.path([V(s * .15, 1.045, .345), V(s * .21, 1.035, .345), V(s * .31, 1.03, .25)], .005, MET, 12, 6); k.path([V(s * .13, 1.04, .35), V(s * .08, 1.0, .47), V(0, .86, .44)], .0035, BLK, 16, 5); }
  k.ball(-.12, 1.075, .345, .026, '#c79a3a', 1, .8, 1); k.tube(V(0, .93, .41), V(0, .93, .47), .035, BLK, .04, 16);
  const p = []; for (let i = 0; i <= 10; i++) { const a = -.5 + 1.9 * i / 10; p.push(V(0, WHEEL + Math.cos(a) * .37, FRONT - Math.sin(a) * .37)); } k.path(p, .014, BLK); return k;
}
export function parkedBike(color) { const k = frameKit(color, new Kit(.45)); forkKit(color, k); wheelKit(k, WHEEL, REAR, 12); wheelKit(k, WHEEL, FRONT, 12); k.tube(V(0, .29, -.06), V(.09, .14, .02), .009, MET).tube(V(0, .29, -.06), V(-.09, .44, -.14), .009, MET); k.tube(V(.05, .3, -.1), V(.16, .01, -.2), .008, BLK); return k.done(); }
