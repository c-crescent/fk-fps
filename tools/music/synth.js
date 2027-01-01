// A small software synthesizer. Every instrument writes into a loop, and whatever rings past the end lands at its start, so loops have no seam.
const SR = 44100, TAU = Math.PI * 2
let seed = 1
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648) - 1
const hz = (n) => 440 * 2 ** ((n - 69) / 12)
/** 'a#3' -> 58, with c4 = 60 */
const nt = (s) => { const m = /^([a-g])([#b]?)(-?\d)$/.exec(s); if (!m) throw Error('note ' + s); return { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1) }
const ch = (s) => s.split(' ').map(nt)
const blep = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0
/** State-variable filter. f(x) after set(cutoff, q); mode 0 low, 1 band, 2 high. */
const svf = (mode) => {
  let a = 0, b = 0, k = 1, a1 = 0, a2 = 0, a3 = 0
  const f = (x) => { const v3 = x - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; return mode === 0 ? v2 : mode === 1 ? v1 * k : x - k * v1 - v2 }
  f.set = (hz, q = 0.7) => { const g = Math.tan(Math.PI * Math.min(hz, 19000) / SR); k = 1 / q; a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; return f }
  return f
}

/** Instruments for one song. Times are in steps of its grid, lengths too unless they say seconds. */
function kit(song) {
  const step = 60 / song.bpm / song.perBeat * SR, perBar = song.perBeat * 4, LEN = Math.round(song.bars * perBar * step)
  const write = (b, at, secs, f) => { let i = Math.round(at * step) % LEN; if (i < 0) i += LEN; const n = Math.round(secs * SR), L = b[0], R = b[1], o = [0, 0]; for (let k = 0; k < n; k++) { const t = k / SR, e = Math.min(1, (n - k) / 200); f(t, o, k); L[i] += o[0] * e; R[i] += o[1] * e; if (++i === LEN) i = 0 } }
  const pan = (p) => [Math.cos((p + 1) * Math.PI / 4) * 1.414, Math.sin((p + 1) * Math.PI / 4) * 1.414]
  const K = {
    step, perBar, LEN, write,
    /** Subtractive voice: stacked saws, squares or sines through a moving low-pass */
    synth(b, at, len, note, o = {}) {
      const { w = 'saw', uni = 1, det = 10, wid = 0.8, cut = 2000, env = 0, edec = 0.2, q = 0.8, a = 0.005, d = 0.2, s = 0.7, r = 0.08, g = 1, vib = 0, lfo, sub = 0, from, p = 0 } = o
      const hold = len * step / SR, V = [], base = hz(note), fl = svf(0), fr = svf(0), i0 = at * step
      for (let u = 0; u < uni; u++) { const x = uni > 1 ? u / (uni - 1) * 2 - 1 : 0, [l, rr] = pan(Math.max(-1, Math.min(1, p + x * wid))); V.push([(rnd() + 1) / 2, base * 2 ** (x * det / 1200) / SR, l / uni ** 0.6, rr / uni ** 0.6]) }
      let sp = 0, bend = 1, relFrom = 0
      write(b, at, hold + r * 4, (t, out, k) => {
        if (!(k & 15)) {
          let c = cut * 2 ** (env * Math.exp(-t / edec)); if (lfo) c *= 2 ** (lfo[1] * Math.sin(TAU * ((i0 + k) / (lfo[0] * perBar * step) + (lfo[2] || 0))))
          fl.set(c, q); fr.set(c, q)
          bend = (from ? 2 ** ((from - note) / 12 * Math.exp(-t * 28)) : 1) * (vib ? 1 + vib * 0.006 * Math.sin(TAU * 5.3 * t) * Math.min(1, t * 2.5) : 1)
        }
        let e = t < a ? t / a : s + (1 - s) * Math.exp(-(t - a) / d)
        if (t < hold) relFrom = e; else e = relFrom * Math.exp(-(t - hold) / r)
        let l = 0, rr = 0
        for (const v of V) { const dt = v[1] * bend; let ph = v[0] += dt; if (ph >= 1) ph = v[0] -= 1
          let x
          if (w === 'saw') x = 2 * ph - 1 - blep(ph, dt)
          else if (w === 'sq') { const h = (ph + 0.5) % 1; x = (ph < 0.5 ? 0.8 : -0.8) + 0.8 * (blep(ph, dt) - blep(h, dt)) }
          else if (w === 'tri') x = 4 * Math.abs(ph - 0.5) - 1
          else x = Math.sin(ph * TAU)
          l += x * v[2]; rr += x * v[3] }
        if (sub) { sp += base * bend * 0.5 / SR; const x = Math.sin(sp * TAU) * sub; l += x; rr += x }
        out[0] = fl(l) * e * g; out[1] = fr(rr) * e * g
      })
    },
    /** Two-operator bell, electric piano or hard bass, by ratio and index */
    fm(b, at, secs, note, { ratio = 2, idx = 2, idec = 0.2, dec = 0.5, a = 0.002, g = 1, p = 0, det = 0 } = {}) {
      const w = TAU * hz(note), [l, r] = pan(p)
      write(b, at, secs, (t, o) => { const e = Math.min(1, t / a) * Math.exp(-t / dec) * g, m = idx * Math.exp(-t / idec); o[0] = Math.sin(w * t + m * Math.sin(w * ratio * t)) * e * l; o[1] = det ? Math.sin(w * (1 + det) * t + m * Math.sin(w * ratio * t + 0.6)) * e * r : o[0] / l * r })
    },
    /** Plucked string, a different take on each side. mute 0 rings, 1 is a palm on the strings. */
    string(b, at, len, notes, { mute = 0, g = 1, bright = 0.7, both = true, p = 0 } = {}) {
      const secs = len * step / SR + 0.03, hold = len * step / SR, pp = pan(p)
      for (const side of both ? [0, 1] : [2]) for (const n of notes) {
        const T = SR / (hz(n) * (1 + (side === 1 ? 0.0022 : side === 0 ? -0.0018 : 0))) - 0.5, M = Math.ceil(T), buf = new Float32Array(M + 2), fr = M - T
        let lp = 0, last = 0, w = 0; const br = bright * (1 - mute * 0.45); for (let i = 0; i < M; i++) { lp += (rnd() - lp) * br; buf[i] = lp }
        const pick = Math.round(T * 0.16); for (let i = M - 1; i >= pick; i--) buf[i] -= buf[i - pick] * 0.8
        const fb = mute ? 0.9992 ** (T * (0.1 + mute * 0.55)) * 0.995 : 0.9988, soft = 0.5 - 0.2 * (1 - mute) * bright
        write(b, at + (side === 1 ? 0.02 : 0), secs, (t, o) => {
          const x = buf[w] * (1 - fr) + buf[(w + 1) % M] * fr, y = (x * (1 - soft) + last * soft) * fb; last = x; buf[w] = y; if (++w >= M) w = 0
          const e = g * (t > hold ? Math.exp(-(t - hold) * 120) : 1) * Math.min(1, t * 2000)
          o[0] = side === 1 ? 0 : y * e * (side === 2 ? pp[0] : 1); o[1] = side === 0 ? 0 : y * e * (side === 2 ? pp[1] : 1)
        })
      }
    },
    kick(b, at, v = 1, { f = 48, top = 170, sweep = 32, dec = 0.16, click = 0.5, hard = 1.6, secs = 0.5 } = {}) { let ph = 0, lp = 0; write(b, at, secs, (t, o) => { ph += (f + top * Math.exp(-t * sweep) + top * 5 * Math.exp(-t * 260)) / SR; lp += (rnd() - lp) * 0.5; o[0] = o[1] = Math.tanh((Math.sin(ph * TAU) * Math.exp(-((t / dec) ** 1.4)) + lp * click * Math.exp(-t * 320)) * hard) * v * Math.min(1, t * 3000) }) },
    snare(b, at, v = 1, { f = 185, tone = 0.7, dec = 0.13, gate = 0, air = 2200, secs = 0.5 } = {}) { let ph = 0; const h = [svf(2).set(air * 0.5), svf(2).set(air * 0.5)], pk = [svf(1).set(air * 1.6, 0.8), svf(1).set(air * 1.6, 0.8)]
      write(b, at, secs, (t, o) => { ph += (f + 130 * Math.exp(-t * 70)) / SR; const body = (Math.sin(ph * TAU) + 0.5 * Math.sin(ph * 1.58 * TAU)) * Math.exp(-t * 22) * tone, e = gate ? (t < gate ? 1 - 0.45 * t / gate : 0.55 * Math.exp(-(t - gate) * 90)) * 0.5 + 0.5 * Math.exp(-t * 30) : Math.exp(-t / dec) * 0.75 + 0.25 * Math.exp(-t * 60); for (let c = 0; c < 2; c++) { const n = rnd(); o[c] = Math.tanh((body + (h[c](n) * 0.5 + pk[c](n) * 0.9) * e) * 1.5) * v } }) },
    clap(b, at, v = 1, dec = 0.11) { const h = [svf(1).set(1500, 1.1), svf(1).set(1750, 1.1)]; write(b, at, 0.45, (t, o) => { const e = (t < 0.034 ? Math.exp(-(t % 0.0113) * 190) : Math.exp(-(t - 0.034) / dec)) * v * 1.6; o[0] = h[0](rnd()) * e; o[1] = h[1](rnd()) * e }) },
    hat(b, at, v = 1, dec = 0.03, p = 0.15, f = 7500) { const h = svf(2).set(f, 1), [l, r] = pan(p), m = [1, 1.342, 1.53, 1.81, 2.14, 2.67].map((x) => 3270 * x / SR), ph = [0, 0, 0, 0, 0, 0]; write(b, at, Math.min(1.6, dec * 7), (t, o) => { let x = 0; for (let i = 0; i < 6; i++) { ph[i] = (ph[i] + m[i]) % 1; x += ph[i] < 0.5 ? 1 : -1 } const y = h(x * 0.13 + rnd() * 0.6) * Math.exp(-t / dec) * v; o[0] = y * l; o[1] = y * r }) },
    crash(b, at, v = 1, dec = 0.9) { const h = [svf(2).set(3800), svf(2).set(4100)]; write(b, at, dec * 4, (t, o) => { const e = (Math.exp(-t / dec) * 0.7 + Math.exp(-t * 9) * 0.5) * v; o[0] = h[0](rnd()) * e; o[1] = h[1](rnd()) * e }) },
    /** Any drum with a skin, from a tom to a taiko */
    drum(b, at, v = 1, { f = 90, dec = 0.25, skin = 0.4, p = 0, bend = 0.5 } = {}) { let a = 0, c = 0, lp = 0; const [l, r] = pan(p); write(b, at, dec * 6, (t, o) => { const k = 1 + bend * Math.exp(-t * 26); a += f * k / SR; c += f * 1.59 * k / SR; lp += (rnd() - lp) * 0.16; const y = Math.tanh((Math.sin(a * TAU) * Math.exp(-t / dec) + 0.45 * Math.sin(c * TAU) * Math.exp(-t / dec * 2.3) + lp * skin * 3 * Math.exp(-t * 45)) * 1.4) * v; o[0] = y * l; o[1] = y * r }) },
    /** Struck metal: overtones that do not fit together */
    metal(b, at, v = 1, { f = 410, dec = 0.18, p = 0, hit = 0.5 } = {}) { const [l, r] = pan(p), R = [1, 1.47, 2.09, 2.56, 3.39, 4.91].map((x) => TAU * f * x * (1 + rnd() * 0.01)); write(b, at, dec * 6, (t, o) => { let x = 0; for (let i = 0; i < 6; i++) x += Math.sin(R[i] * t) * Math.exp(-t / dec * (1 + i * 0.5)) * 0.8 ** i; const y = Math.tanh((x * 0.5 + rnd() * hit * Math.exp(-t * 130)) * 1.3) * v; o[0] = y * l; o[1] = y * r }) },
    /** Noise that opens up, or closes when up is false: steam, risers, wind */
    sweep(b, at, len, v, f0, f1, { q = 1, shape = 2 } = {}) { const s = len * step / SR, h = [svf(1), svf(1)]; write(b, at, s, (t, o, k) => { const p = t / s; if (!(k & 31)) { const f = f0 * (f1 / f0) ** p; h[0].set(f, q); h[1].set(f * 1.07, q) } const e = (shape > 0 ? p ** shape : (1 - p) ** -shape) * v; o[0] = h[0](rnd()) * e; o[1] = h[1](rnd()) * e }) },
  }
  return K
}

/** Runs f over a loop with a run-up, so filters are already settled at the seam. */
const around = (d, f, run = 9000) => { const n = d.length, src = d.slice(); for (let i = n - run; i < n; i++) f(src[i]); for (let i = 0; i < n; i++) d[i] = f(src[i]) }
const amp = (b, gain) => b.forEach((d) => { const h = svf(2).set(95), l0 = svf(0).set(5500), l1 = svf(0).set(4300, 0.9), l2 = svf(0).set(5200), mid = svf(1).set(700, 0.8), out = svf(2).set(70); around(d, (x) => { let y = l0(h(x)) * gain; y = Math.tanh(y + 0.15) ; y = Math.tanh(y * 2.2) ; y = l2(l1(y)); return out(y - mid(y) * 0.35) }) })
/** Eight crossing echoes that blur into a room. Runs the loop twice and keeps the second round. */
function reverb([L, R], [oL, oR], { size = 1, decay = 2, damp = 0.35, low = 180 }) {
  const D = [1423, 1637, 1801, 2011, 2239, 2423, 2671, 2903].map((x) => Math.round(x * size)), B = D.map((n) => new Float32Array(n)), G = D.map((n) => 10 ** (-3 * n / SR / decay)), P = new Int32Array(8), lp = new Float64Array(8), x = new Float64Array(8), n = L.length, hl = svf(2).set(low), hr = svf(2).set(low)
  for (let pass = 0; pass < 2; pass++) for (let i = pass ? 0 : Math.max(0, n - Math.round(decay * SR * 1.1)); i < n; i++) {
    const inl = hl(L[i]), inr = hr(R[i]); let sum = 0
    for (let k = 0; k < 8; k++) { lp[k] += (B[k][P[k]] - lp[k]) * (1 - damp); x[k] = lp[k] * G[k]; sum += x[k] }
    sum *= 0.25
    for (let k = 0; k < 8; k++) { B[k][P[k]] = x[k] - sum + (k & 1 ? inr : inl); if (++P[k] === D[k]) P[k] = 0 }
    if (pass) { oL[i] += (x[0] - x[2] + x[4] - x[6]) * 0.5; oR[i] += (x[1] - x[3] + x[5] - x[7]) * 0.5 }
  }
}
function echo([L, R], [oL, oR], d, fb) { const n = L.length, l = new Float32Array(n), r = new Float32Array(n); let a = 0, c = 0
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const j = (i - d + n) % n; a += (r[j] - a) * 0.3; c += (l[j] - c) * 0.3; l[i] = (L[i] + R[i]) * 0.5 + a * fb; r[i] = c * fb + 0 * L[i] }
  for (let i = 0; i < n; i++) { const j = (i - d + n) % n; oL[i] += l[j]; oR[i] += r[j] } }
const dbg = (x) => 10 ** (x / 20)
/** How loud a part is: the peak for drums, the level of its loud moments for the rest. */
function level(b, peak) { const n = b[0].length; if (peak) { let m = 0; for (const d of b) for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); return m }
  const W = 4410, e = []; for (let i = 0; i + W <= n; i += W) { let s = 0; for (let j = i; j < i + W; j++) s += b[0][j] ** 2 + b[1][j] ** 2; e.push(s / W / 2) } e.sort((x, y) => x - y); return Math.sqrt(e[Math.floor(e.length * 0.9)]) || 1e-9 }

/** One layer of a song: parts mixed to set levels, then the room around them. */
function layer(song, K, draw) {
  const n = K.LEN, two = () => [new Float32Array(n), new Float32Array(n)], out = two(), toRoom = two(), toEcho = two()
  const part = (db, o, f) => {
    const b = two(); f(b)
    if (o.amp) amp(b, o.amp)
    if (o.drive) { const g = o.drive / level(b, o.peak); for (const d of b) for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * g) }
    if (o.hp) for (const d of b) around(d, svf(2).set(o.hp))
    if (o.lp) for (const d of b) around(d, svf(0).set(o.lp))
    const g = dbg(db) / level(b, o.peak)
    if (o.pump) { const env = new Float32Array(n).fill(1); for (const at of song.kicks) { let i = Math.round(at * K.step) % n; for (let k = 0; k < SR * 0.3; k++) { const e = 1 - o.pump * (1 - k / SR / 0.3) ** 1.5; if (e < env[i]) env[i] = e; if (++i === n) i = 0 } } for (const d of b) for (let i = 0; i < n; i++) d[i] *= env[i] }
    for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) { const x = b[c][i] * g; out[c][i] += x; if (o.rev) toRoom[c][i] += x * o.rev; if (o.dly) toEcho[c][i] += x * o.dly }
  }
  draw(part, K)
  const e = two(); echo(toEcho, e, Math.round(song.echo * K.step), song.echoBack ?? 0.45)
  for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) { out[c][i] += e[c][i]; toRoom[c][i] += e[c][i] * 0.3 }
  reverb(toRoom, out, song.room)
  for (const d of out) for (let i = 0; i < n; i++) d[i] *= song.gain
  return out
}

/** f(step, strength) for a drum pattern such as 'X..x|..x.', repeated to fill bars from..to */
const beat = (K, pat, f, from = 0, to = 16) => { const p = pat.replace(/[| ]/g, ''); for (let i = from * K.perBar; i < to * K.perBar; i++) { const c = p[(i - from * K.perBar) % p.length], v = { X: 1, x: 0.75, o: 0.45, '-': 0.22 }[c]; if (v) f(i, v * (1 + rnd() * 0.06)) } }
/** f(step, length, note) for a tune such as 'e5:6 -:2 d5:4' */
const tune = (s, f, at = 0) => { for (const w of s.trim().split(/\s+/)) { const [n, l] = w.split(':'); if (n !== '-') f(at, +l, nt(n)); at += +l } return at }
