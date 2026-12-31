// Cuts the field recordings (scripts/fetch_sounds.sh) into the short pieces the game plays: data/raw/sounds -> public/sounds. Needs ffmpeg.
import { execFileSync } from 'child_process'; import fs from 'fs'; import path from 'path';
const ROOT = path.resolve(import.meta.dirname, '..'), RAW = ROOT + '/data/raw/sounds/', OUT = ROOT + '/public/sounds/', SR = 44100, PAD = .12; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const cut = (n, from, len, f) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', `${RAW}${n}.ogg`, '-ac', '1', '-ar', String(SR), '-af', `${f ? f + ',' : ''}atrim=${from}:${from + len},asetpts=PTS-STARTPTS`, '-f', 'f32le', '-'], { maxBuffer: 1e9 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))); };
const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length), top = a => a.reduce((s, v) => Math.max(s, Math.abs(v)), 0), scale = (a, k) => a.map(v => v * k), db = v => 10 ** (v / 20);
// level: loops get the same loudness, single sounds the same peak
const loud = (a, d) => { const k = Math.min(db(d) / rms(a), .97 / top(a)); return scale(a, k); }, peak = (a, d) => scale(a, db(d) / top(a));
const fade = (a, i, o) => { const n = i * SR | 0, m = o * SR | 0; for (let k = 0; k < n; k++) a[k] *= k / n; for (let k = 0; k < m; k++) a[a.length - 1 - k] *= (k / m) ** 1.5; return a; };
// evens out swells, so a loop does not pump
const even = (a, w = .35, amount = 1) => { const n = w * SR | 0, s = new Float64Array(a.length + 1); for (let i = 0; i < a.length; i++) s[i + 1] = s[i] + a[i] * a[i]; const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { const p = Math.max(0, i - n), q = Math.min(a.length, i + n); o[i] = a[i] / (Math.sqrt((s[q] - s[p]) / (q - p)) + 1e-5) ** amount; } return o; };
// the end is blended into the beginning; a little of the loop is repeated on both sides, so it stays seamless whatever the decoder adds
const loop = (a, x) => { const X = x * SR | 0, L = a.length - X, o = a.slice(0, L); for (let i = 0; i < X; i++) { const t = i / X; o[i] = a[i] * Math.sqrt(t) + a[L + i] * Math.sqrt(1 - t); } const P = PAD * SR | 0, r = new Float32Array(L + 2 * P); for (let i = 0; i < r.length; i++) r[i] = o[((i - P) % L + L) % L]; return [r, L / SR]; };
const chain = (l, x) => l.reduce((a, b) => { const X = x * SR | 0, o = new Float32Array(a.length + b.length - X); o.set(a); for (let i = 0; i < X; i++) o[a.length - X + i] *= Math.sqrt(1 - i / X); for (let i = 0; i < b.length; i++) o[a.length - X + i] += b[i] * (i < X ? Math.sqrt(i / X) : 1); return o; });
const list = {}; let bytes = 0; const save = (n, a, len = 0, k = 96) => { const f = `${OUT}${n}.m4a`; execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'aac', '-b:a', k + 'k', f], { input: Buffer.from(a.buffer, a.byteOffset, a.byteLength) }); list[n] = +len.toFixed(5); bytes += fs.statSync(f).size; console.log(n.padEnd(8), (a.length / SR).toFixed(2) + ' s', (20 * Math.log10(rms(a))).toFixed(1) + ' dB', len ? 'loop' : ''); };

save('bell0', fade(peak(cut('1102', .09, 2.6, 'highpass=f=700'), -2), .001, .6)); save('bell1', fade(peak(cut('0028', .06, 1.7, 'highpass=f=1100'), -2), .001, .5));
save('brake', fade(peak(cut('1087', .08, 1.35, 'highpass=f=300'), -3), .03, .25));
save('wheel', ...loop(loud(even(cut('0140', .6, 5, 'highpass=f=1100'), .5), -24), .035)); // the freewheel ticks about 28 times a second here
save('tyre', ...loop(loud(even(cut('1282', 16, 11, 'highpass=f=90')), -22), 1));
save('tram0', ...loop(loud(even(cut('3540', 4.4, 4.6, 'highpass=f=45'), .5), -20), .7)); save('tram1', ...loop(loud(even(cut('3541', 12.4, 4.6, 'highpass=f=45'), .6, .75), -20), .6));
save('train', ...loop(loud(even(chain([cut('3595', 1.9, 3, 'highpass=f=35'), cut('3596', 1.9, 3.3, 'highpass=f=35')], .5), .5, .7), -19), .5));
save('car', ...loop(loud(even(cut('2987', 5.5, 2.6, 'highpass=f=60'), .3), -21), .6));
save('street', ...loop(loud(cut('3344', 0, 62, 'highpass=f=110,afftdn=nr=14:nf=-42'), -24), 2.5), 80);
save('people', ...loop(loud(cut('0527', 5, 17, 'highpass=f=170,afftdn=nr=16:nf=-38'), -22), 1.6), 80);
[1.13, 1.83, 2.17, 2.53, 3.58, 4.66, 7.17, 7.55].forEach((t, i) => save('step' + i, fade(peak(cut('0514', t - .012, .24, 'highpass=f=170,afftdn=nr=12:nf=-35'), -5), .004, .12)));
[[17.35, 3.7], [22.65, 4.7], [1.05, 4.8], [52.15, 5.6], [9.05, 4.2], [30.05, 4.4]].forEach(([t, l], i) => save('bird' + i, fade(peak(cut('3575', t, l, 'highpass=f=1300'), -4), .04, .3), 0, 80));
save('wings', fade(peak(cut('0840', .08, 1.5, 'highpass=f=140'), -3), .01, .5));
fs.writeFileSync(OUT + 'sounds.json', JSON.stringify({ pad: PAD, list })); console.log(Object.keys(list).length, 'sounds', (bytes / 1e6).toFixed(2), 'MB');
