// node tools/music/build.cjs: renders the song's layers to src/assets/music (needs ffmpeg; takes about 15 seconds)
const fs = require('fs'), vm = require('vm'), cp = require('child_process'), path = require('path')
const here = __dirname, out = path.join(here, '../../src/assets/music'), tmp = require('os').tmpdir()
vm.runInThisContext(['synth.js', 'song.js'].map((f) => fs.readFileSync(path.join(here, f), 'utf8')).join('\n') + '\n;globalThis.X = { SONG, LAYERS, MOMENTS, renderSong }')
const { SONG: song, LAYERS, MOMENTS, renderSong } = X
// Loudness the song is set to at each moment, in LUFS
const GOAL = { pick: -24, wave: -20.5, mid: -19, end: -17.5, boss: -17, last: -15.5 }
const RUNUP = 8820, SCALE = 0.5   // the loop's last 0.2 s come first, and its first 0.2 s again at the end: MP3 adds silence, so the page cuts the loop out of the middle
const raw = (b, f) => { const n = b[0].length, o = new Float32Array((n + 2 * RUNUP) * 2); for (let i = 0; i < n + 2 * RUNUP; i++) for (let c = 0; c < 2; c++) o[i * 2 + c] = b[c][(i - RUNUP + n) % n] * SCALE; fs.writeFileSync(f, Buffer.from(o.buffer)) }
const ff = (f, ...a) => cp.spawnSync('ffmpeg', ['-hide_banner', '-y', '-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', f, ...a], { encoding: 'utf8' }).stderr
fs.mkdirSync(out, { recursive: true })
const L = {}, file = path.join(tmp, song.id + '.raw')
for (const l of LAYERS) {
  const b = L[l] = renderSong(song, l), n = b[0].length
  raw(b, file); ff(file, '-c:a', 'libmp3lame', '-b:a', '128k', path.join(out, `${l}.mp3`))
}
const n = L.cards[0].length, mix = {}
for (const m of MOMENTS) {
  const b = [0, 1].map((c) => { const d = new Float32Array(n); for (const [l, g] of Object.entries(m.mix)) for (let i = 0; i < n; i++) d[i] += L[l][c][i] * g; return d })
  raw(b, file); const all = [...ff(file, '-af', 'ebur128', '-f', 'null', '-').matchAll(/I:\s+(-?[\d.]+) LUFS/g)], now = +all.at(-1)[1] - 20 * Math.log10(SCALE), g = 10 ** ((GOAL[m.id] - now) / 20)
  mix[m.id] = Object.fromEntries(Object.entries(m.mix).map(([l, x]) => [l, +(x * g / SCALE).toFixed(3)]))
}
fs.unlinkSync(file)
fs.writeFileSync(path.join(out, 'song.json'), JSON.stringify({ samples: n, bars: song.bars, mix }, null, 1) + '\n')
