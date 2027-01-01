// The game's song, Machine yard. It has six layers of the same length: cards, start, more, full (the wave gets hotter), boss, last (the boss below 30%).
const each = (n, f) => { for (let i = 0; i < n; i++) f(i) }
const kicksOf = (pat, perBar, bars = 16) => { const p = pat.replace(/[| ]/g, ''), r = []; for (let i = 0; i < bars * perBar; i++) if (p[i % p.length] === 'X') r.push(i); return r }

const SONG = { key: 'B', id: 'machine-yard', name: 'Machine yard', style: 'Industrial', text: 'Distorted bass, struck metal and steam. Rhythm more than melody, as if the machines were playing it.', bpm: 126, perBeat: 4, bars: 16, echo: 3, room: { size: 0.8, decay: 1.3, damp: 0.25 }, gain: 1, kicks: kicksOf('X...X...X...X...', 16),
  layers() {
    const riff = (f) => each(4, (k) => tune(k % 2 ? 'e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 e1:1 e1:1 -:1 e1:1 bb1:1 -:1 a1:1 g1:1  e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 f1:2 -:1 f1:1 d1:2 -:1 d1:1  e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 e1:1 e1:1 -:1 e1:1 bb1:1 -:1 a1:1 g1:1  c2:2 -:1 b1:1 bb1:2 -:1 a1:1 g1:1 -:1 f1:1 -:1 e1:4' : 'e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 e1:1 e1:1 -:1 e1:1 bb1:1 -:1 a1:1 g1:1  e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 f1:2 -:1 f1:1 d1:2 -:1 d1:1  e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 e1:1 e1:1 -:1 e1:1 bb1:1 -:1 a1:1 g1:1  e1:1 e1:1 -:1 e1:1 g1:1 -:1 e1:1 -:1 f1:2 -:1 f1:1 g1:1 f1:1 d1:2', f, k * 64))
    const slow = 'e1:3 e1:3 -:2 e1:2 -:2 f1:4  e1:3 e1:3 -:2 bb1:4 a1:2 g1:2  e1:3 e1:3 -:2 e1:2 -:2 f1:4  d1:4 -:2 d1:2 f1:2 -:2 g1:2 f1:2'
    return {
      cards: (part, K) => {
        part(-24, { rev: 0.3, lp: 900 }, (b) => { K.synth(b, 0, 256, nt('e1'), { uni: 4, det: 12, cut: 210, lfo: [4, 1], a: 0.01, r: 0.01, s: 1 }); K.synth(b, 0, 256, nt('b1'), { uni: 2, det: 9, cut: 260, lfo: [8, 0.9], r: 0.01, s: 1, g: 0.4 }) })
        part(-21, { peak: 1, rev: 0.8, dly: 0.5 }, (b) => [[0, 310], [22, 455], [44, 262], [70, 390], [96, 310], [118, 520]].forEach(([s, f], i) => [0, 128].forEach((o) => K.metal(b, s + o, 0.9, { f, dec: 0.4, p: i % 2 ? 0.6 : -0.6, hit: 0.2 }))))
        part(-29, { peak: 1, rev: 0.2 }, (b) => beat(K, 'x...o...x...o.o.', (i, v) => K.hat(b, i, v, 0.012, -0.3, 5000)))
        part(-34, { rev: 0.5 }, (b) => [56, 120, 184, 248].forEach((s) => K.sweep(b, s, 8, 1, 2500, 900, { shape: -1.5 })))
      },
      start: (part, K) => {
        part(-6.5, { peak: 1, drive: 1.5 }, (b) => beat(K, 'X...X...X...X...', (i, v) => K.kick(b, i, v, { f: 50, dec: 0.13, hard: 2.6, click: 0.8 })))
        part(-17.5, { drive: 2.2, lp: 2600, pump: 0.35 }, (b) => riff((a, l, n) => K.synth(b, a, l * 0.8, n + 12, { cut: 300, env: 1.9, edec: 0.07, q: 2, sub: 0.9, uni: 2, det: 7, wid: 0.15 })))
        part(-24, { peak: 1 }, (b) => beat(K, '..x...x...x...x.', (i, v) => K.hat(b, i, v, 0.05, 0.1, 6000)))
      },
      more: (part, K) => {
        part(-8, { peak: 1, rev: 0.2 }, (b) => beat(K, '....X.......X...|....X.......X..o', (i, v) => { K.snare(b, i, v, { f: 205, dec: 0.1 }); K.metal(b, i, v * 0.5, { f: 330, dec: 0.1 }) }))
        part(-15, { peak: 1, rev: 0.25 }, (b) => beat(K, '..x..x...o.x..x.|..x..x.x.o.x....', (i, v) => K.metal(b, i, v, { f: [610, 470, 820][i % 3], dec: 0.07, p: i % 2 ? 0.55 : -0.55 })))
        part(-23, { peak: 1 }, (b) => beat(K, 'xoxoxoxoxoxoxoxo', (i, v) => K.hat(b, i, v, 0.018, 0.35, 8500)))
        part(-27, { rev: 0.25, dly: 0.2, pump: 0.5 }, (b) => each(128, (i) => K.synth(b, i * 2 + 1, 0.8, nt('e3') + [0, 0, 1, 0, 0, 3, 0, 6][i % 8], { w: 'sq', cut: 700, env: 2, edec: 0.05, q: 3, lfo: [8, 0.6], p: i % 2 ? 0.5 : -0.5 })))
      },
      full: (part, K) => {
        part(-19.5, { amp: 5, rev: 0.12, pump: 0.3 }, (b) => riff((a, l, n) => K.synth(b, a, l * 0.85, n + 24, { uni: 3, det: 15, wid: 1, cut: 3000, sub: 0.4 })))
        part(-23, { rev: 0.4, dly: 0.35, drive: 1.2, lp: 3500 }, (b) => each(4, (k) => tune('b4:6 bb4:6 g4:4 e4:16 b4:6 bb4:6 d5:4 e5:12 f5:4', (a, l, n) => K.synth(b, k * 64 + a, l * 0.9, n - 12, { w: 'sq', uni: 3, det: 22, wid: 0.9, cut: 1700, s: 0.8, a: 0.01, from: n - 17, vib: 1 }))))
        part(-17, { peak: 1, rev: 0.3 }, (b) => [0, 4, 8, 12].forEach((x) => K.crash(b, x * 16, 1, 0.5)))
        part(-27, { rev: 0.2 }, (b) => [3, 7, 11, 15].forEach((x) => K.sweep(b, x * 16, 16, 1, 500, 6000)))
      },
      boss: (part, K) => {
        part(-7.5, { peak: 1, drive: 1.8 }, (b) => beat(K, 'X..X..x...X.....|X..X....x.X...x.', (i, v) => K.kick(b, i, v, { f: 44, dec: 0.2, hard: 2.8, click: 0.9 })))
        part(-6.5, { peak: 1, rev: 0.45 }, (b) => beat(K, '........X.......|........X......x', (i, v) => { K.snare(b, i, v, { f: 160, dec: 0.2 }); K.metal(b, i, v * 0.7, { f: 240, dec: 0.25 }) }))
        part(-15.5, { drive: 2.6, lp: 3200 }, (b) => each(4, (k) => tune(slow, (a, l, n) => K.synth(b, k * 64 + a, l * 0.92, n + 12, { uni: 3, det: 12, wid: 0.25, cut: 380, env: 2.2, edec: 0.18, q: 2, sub: 0.55, from: n + 10 }))))
        part(-17, { amp: 6, rev: 0.15 }, (b) => each(4, (k) => tune(slow, (a, l, n) => [12, 19, 24].forEach((x) => K.synth(b, k * 64 + a, l * 0.9, n + x, { uni: 2, det: 14, wid: 1, cut: 2800, g: 0.6 })))))
        part(-16, { peak: 1, rev: 0.3 }, (b) => beat(K, 'x..o..x...o.x..o', (i, v) => K.metal(b, i, v, { f: [530, 710, 390, 860][(i * 7) % 4], dec: 0.09, p: i % 2 ? 0.6 : -0.6 })))
        part(-23, { peak: 1 }, (b) => beat(K, 'x.x.x.x.x.x.x.xo', (i, v) => K.hat(b, i, v, 0.05)))
        part(-16, { peak: 1, rev: 0.3 }, (b) => [0, 8].forEach((x) => K.crash(b, x * 16)))
      },
      last: (part, K) => {
        part(-11, { peak: 1, drive: 1.2 }, (b) => beat(K, '....X...x...X...', (i, v) => K.kick(b, i, v, { f: 50, dec: 0.1, hard: 2.4 })))
        part(-20, { peak: 1 }, (b) => beat(K, 'XxoxXxoxXxoxXxox', (i, v) => K.hat(b, i, v, 0.025, 0.3, 8000)))
        part(-21, { rev: 0.25, drive: 1.5, lp: 4000 }, (b) => each(256, (i) => K.synth(b, i, 0.75, nt('e4') + [0, 0, 1, 0, 6, 0, 3, 1][(i + (i >> 5)) % 8], { w: 'sq', uni: 2, det: 12, cut: 900, lfo: [4, 1], env: 1.2, edec: 0.05, q: 2.5 })))
        part(-23, { rev: 0.5 }, (b) => each(4, (k) => ['e4', 'f4', 'e4', 'g4'].forEach((n, j) => K.synth(b, k * 64 + j * 16, 15.5, nt(n), { uni: 5, det: 30, cut: 1500, env: -1, edec: 0.5, a: 0.05, s: 1, from: nt(n) - 1 }))))
        part(-15, { peak: 1, rev: 0.2 }, (b) => each(8, (k) => [10, 12, 13, 14, 15].forEach((s, j) => K.metal(b, k * 32 + 16 + s, 0.6 + j * 0.1, { f: 420 + j * 70, dec: 0.06 }))))
      },
    }
  } }
const LAYERS = ['cards', 'start', 'more', 'full', 'boss', 'last']
/** Which layers sound, and how loud, at each moment of a run */
const MOMENTS = [
  { id: 'pick', name: 'Picking a card', mix: { cards: 1 } },
  { id: 'wave', name: 'Wave starts', mix: { cards: 0.55, start: 1 } },
  { id: 'mid', name: 'Halfway through', mix: { cards: 0.4, start: 1, more: 1 } },
  { id: 'end', name: 'Last machines', mix: { start: 1, more: 1, full: 1 } },
  { id: 'boss', name: 'Boss', mix: { boss: 1 } },
  { id: 'last', name: 'Boss below 30%', mix: { boss: 1, last: 1 } },
]
function renderSong(song, name) { const K = kit(song); seed = 11 + LAYERS.indexOf(name) * 97; return layer(song, K, song.layers()[name]) }
