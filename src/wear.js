import * as THREE from 'three/webgpu';
import { rng } from './random.js';

// Everything that age does to a street, painted once at start: cracks, tar seams, crazed asphalt, fallen leaves, iron covers.
const S = 2048, TILE = 14; // pixels and metres of one repeating sheet
export const WEAR_TILE = TILE;
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const texture = (src, srgb, repeat = true) => { const t = new THREE.CanvasTexture(src); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };

function normalsFrom(height, w, h, k) { // height field -> normal map
  const o = canvas(w, h), g = o.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = height[y * w + (x + 1) % w] - height[y * w + (x + w - 1) % w], b = height[(y + 1) % h * w + x] - height[(y + h - 1) % h * w + x], nx = -a * k, ny = b * k, l = Math.hypot(nx, ny, 1); d[i * 4] = (nx / l * .5 + .5) * 255; d[i * 4 + 1] = (ny / l * .5 + .5) * 255; d[i * 4 + 2] = (1 / l * .5 + .5) * 255; d[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return o;
}

export function wearSheets() {
  const r = rng('risse'), c = canvas(S), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  const wrap = (x, y, R, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -R && x + ox < S + R && y + oy > -R && y + oy < S + R) { g.save(); g.translate(ox, oy); f(); g.restore(); } };
  // red: open cracks, jagged, changing width, breaking off and branching
  const crack = (x, y, a, len, w, depth = 0) => { const p = [[x, y, w]]; let drift = 0; for (let l = 0; l < len;) { const s = 5 + r() * 13; drift = drift * .86 + (r() - .5) * .34; a += (r() - .5) * .9 * .5; const b = a + drift + (r() - .5) * 1.1; x += Math.cos(b) * s; y += Math.sin(b) * s; l += s; p.push([x, y, w * (.35 + r() * .95) * Math.min(1, (len - l) / 160 + .25)]); if (depth < 3 && r() < .035) crack(x, y, a + (r() < .5 ? -1 : 1) * (.5 + r() * .9), len * (.15 + r() * .35), w * .65, depth + 1); }
    wrap(p[0][0], p[0][1], len + 20, () => { for (let i = 1; i < p.length; i++) { g.strokeStyle = `rgb(${120 + r() * 135 | 0},0,0)`; g.lineWidth = Math.max(.7, p[i][2]); g.beginPath(); g.moveTo(p[i - 1][0], p[i - 1][1]); g.lineTo(p[i][0], p[i][1]); g.stroke(); if (r() < .05 && p[i][2] > 1.6) { g.fillStyle = 'rgb(200,0,0)'; g.beginPath(); g.ellipse(p[i][0], p[i][1], 2 + r() * 5, 1.5 + r() * 3, r() * 3, 0, 7); g.fill(); } } }); };
  for (let i = 0; i < 15; i++) crack(r() * S, r() * S, r() * 6.28, 350 + r() * 1200, 1.4 + r() * 2.4);
  for (let i = 0; i < 26; i++) crack(r() * S, r() * S, r() * 6.28, 60 + r() * 220, .8 + r() * .8);
  // blue: tar poured over older cracks, a hand wide with wobbling edges
  for (let i = 0; i < 6; i++) { let x = r() * S, y = r() * S, a = r() * 6.28; const p = []; for (let k = 0; k < 90; k++) { a += (r() - .5) * .38; x += Math.cos(a) * 9; y += Math.sin(a) * 9; p.push([x, y, 9 + r() * 5]); } wrap(p[0][0], p[0][1], 900, () => { g.fillStyle = 'rgb(0,0,230)'; g.globalCompositeOperation = 'lighten'; for (const [u, v, w] of p) { g.beginPath(); g.ellipse(u, v, w * .62, w * .5, 0, 0, 7); g.fill(); } g.globalCompositeOperation = 'lighter'; }); }
  const im = g.getImageData(0, 0, S, S), d = im.data;
  // green: crazed areas where the ground has given way, cells of a hand's width
  for (let b = 0; b < 6; b++) { const bx = r() * S, by = r() * S, R = 110 + r() * 170, cell = 15 + r() * 9, n = Math.ceil(R * 2 / cell) + 3, pt = []; for (let k = 0; k < n * n; k++) pt.push([(k % n + r() * .95) * cell - R - cell, ((k / n | 0) + r() * .95) * cell - R - cell]);
    for (let y = -R | 0; y < R; y++) for (let x = -R | 0; x < R; x++) { const q = Math.hypot(x, y * 1.35) / R; if (q > 1) continue; const ci = Math.floor((x + R) / cell) + 1, cj = Math.floor((y + R) / cell) + 1; let f1 = 1e9, f2 = 1e9, who = 0; for (let j = cj - 2; j <= cj + 1; j++) for (let i = ci - 2; i <= ci + 1; i++) { const e = pt[j * n + i]; if (!e) continue; const D = Math.hypot(e[0] - x, e[1] - y); if (D < f1) { f2 = f1; f1 = D; who = j * n + i; } else if (D < f2) f2 = D; } const keep = (who * 7919 % 97) / 97 > q * q * 1.05, v = Math.max(0, 1 - (f2 - f1) / 2.1); if (keep && v > 0) { const X = (bx + x | 0) % S, Y = (by + y | 0) % S, o = ((Y + S) % S * S + (X + S) % S) * 4; d[o + 1] = Math.max(d[o + 1], v * 240); } } }
  g.putImageData(im, 0, 0); const h = new Float32Array(S * S); for (let i = 0; i < S * S; i++) h[i] = -Math.max(d[i * 4], d[i * 4 + 1] * .7) / 255 + d[i * 4 + 2] / 255 * .35;
  return { mask: texture(c, false), normal: texture(normalsFrom(h, S, S, 1.5), false) };
}

// Leaves lie one by one. Every leaf carries a rank; the shader shows those ranked high enough, so the cover can thin out leaf by leaf.
export const LEAF_TILE = 3.2;
export function leafSheets() {
  const N = 2048, M = N / LEAF_TILE, r = rng('laub'), a = canvas(N), b = canvas(N), g = a.getContext('2d'), k = b.getContext('2d', { willReadFrequently: true }), COL = ['#8a5a1f', '#a8701f', '#c08a2a', '#6f4419', '#93491a', '#b0581c', '#5a3a1c', '#a58a35', '#7a3318', '#4b3420', '#c79a3c'];
  g.fillStyle = '#6b4a22'; g.fillRect(0, 0, N, N); k.fillStyle = '#000'; k.fillRect(0, 0, N, N);
  const maple = c => { c.beginPath(); const P = [[0, .5], [.1, .22], [.42, .3], [.3, .08], [.52, -.08], [.26, -.14], [.3, -.36], [.1, -.24], [0, -.55]]; c.moveTo(...P[0]); for (const p of P.slice(1)) c.lineTo(...p); for (const [x, y] of P.slice(1, -1).reverse()) c.lineTo(-x, y); c.closePath(); }, oval = c => { c.beginPath(); c.moveTo(0, .5); c.bezierCurveTo(.38, .25, .34, -.2, 0, -.55); c.bezierCurveTo(-.34, -.2, -.38, .25, 0, .5); }, lime = c => { c.beginPath(); c.moveTo(0, .4); c.bezierCurveTo(.5, .45, .5, -.15, 0, -.55); c.bezierCurveTo(-.5, -.15, -.5, .45, 0, .4); };
  const total = 2300; for (let i = 0; i < total; i++) { const x = r() * N, y = r() * N, s = (.045 + r() * .06) * M, t = r() * 6.28, sq = .55 + r() * .45, shape = [maple, oval, lime][r() * 3 | 0], col = COL[r() * COL.length | 0], rank = 30 + (i / total) ** .8 * 225 | 0;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if (x + ox < -s || x + ox > N + s || y + oy < -s || y + oy > N + s) continue; for (const c of [g, k]) { c.save(); c.translate(x + ox, y + oy); c.rotate(t); c.scale(s * sq, s); shape(c); if (c === k) { c.fillStyle = `rgb(${rank},${rank},${rank})`; c.fill(); } else { c.shadowColor = 'rgba(20,10,0,.55)'; c.shadowBlur = 5; c.shadowOffsetY = 2; c.fillStyle = col; c.fill(); c.shadowColor = 'transparent'; c.lineWidth = .03; c.strokeStyle = 'rgba(40,20,5,.55)'; c.beginPath(); c.moveTo(0, .6); c.lineTo(0, -.45); for (const e of [-1, 1]) for (const q of [.2, -.05, -.25]) { c.moveTo(0, q); c.lineTo(e * .26, q - .16); } c.stroke(); c.globalAlpha = .28; c.fillStyle = '#e8c070'; c.beginPath(); c.ellipse(.12, -.05, .12, .3, .2, 0, 7); c.fill(); } c.restore(); } } }
  return { color: texture(a, true), rank: texture(b, false) };
}

// Iron in the road: round cover, gully grate, valve cap, small square lid. One sheet of four, plus a normal map of the relief.
export function ironSheet() {
  const N = 512, c = canvas(N * 4, N), g = c.getContext('2d', { willReadFrequently: true }), r = rng('eisen'), m = N / 2; g.clearRect(0, 0, N * 4, N);
  const at = (i, f) => { g.save(); g.translate(i * N + m, m); f(); g.restore(); }, ring = (a, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, a, 0, 7); g.stroke(); }, disc = (a, col) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, a, 0, 7); g.fill(); };
  at(0, () => { disc(250, '#26272a'); disc(214, '#565350'); ring(214, '#1a1a1b', 6); disc(196, '#3f3d3c'); g.save(); g.beginPath(); g.arc(0, 0, 192, 0, 7); g.clip(); for (let y = -200; y < 200; y += 34) for (let x = -200; x < 200; x += 34) { const o = (y / 34 | 0) % 2 * 17; g.fillStyle = '#6d6965'; g.save(); g.translate(x + o, y); g.rotate(((x + y) / 34 | 0) % 2 ? .78 : -.78); g.fillRect(-13, -5, 26, 10); g.restore(); } g.restore(); disc(62, '#4a4744'); ring(62, '#77726c', 6); g.fillStyle = '#7b7670'; g.font = '800 30px "Helvetica Neue"'; g.textAlign = 'center'; g.fillText('KANAL', 0, 11); for (const s of [-1, 1]) { g.fillStyle = '#101011'; g.fillRect(s * 150 - 13, -7, 26, 14); } });
  at(1, () => { g.fillStyle = '#28282a'; g.fillRect(-250, -250, 500, 500); g.fillStyle = '#5d5956'; g.fillRect(-222, -222, 444, 444); for (const x of [-105, 105]) for (let i = 0; i < 8; i++) { g.fillStyle = '#060607'; g.beginPath(); g.roundRect(x - 88, -198 + i * 51, 176, 30, 12); g.fill(); } });
  at(2, () => { g.scale(1, .74); disc(246, '#2a2a2c'); disc(208, '#55514e'); ring(196, '#25241f', 8); g.fillStyle = '#7d7871'; g.font = '800 92px "Helvetica Neue"'; g.textAlign = 'center'; g.fillText('W', 0, 34); });
  at(3, () => { g.fillStyle = '#2b2b2c'; g.fillRect(-250, -250, 500, 500); g.fillStyle = '#5a5754'; g.fillRect(-216, -216, 432, 432); g.fillStyle = '#6f6b67'; for (let y = -190; y < 200; y += 38) for (let x = -190; x < 200; x += 38) g.fillRect(x, y, 22, 22); });
  const im = g.getImageData(0, 0, N * 4, N), d = im.data, h = new Float32Array(N * 4 * N); for (let i = 0; i < h.length; i++) { if (d[i * 4 + 3]) { h[i] = d[i * 4] / 255; const v = (r() - .5) * 14; d[i * 4] += v + (r() < .02 ? 24 : 4); d[i * 4 + 1] += v; d[i * 4 + 2] += v - 3; } } g.putImageData(im, 0, 0);
  return { color: texture(c, true, false), normal: texture(normalsFrom(h, N * 4, N, 3.4), false, false) };
}
