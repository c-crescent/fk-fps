// Puts the built game into the app, and the files for a release into release/. Run `npm run build` in the main folder first.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import updates from './updates.cjs'

const here = (p) => new URL(p, import.meta.url)
const { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8')), short = updates.short(version)
const game = readFileSync(here('../dist/index.html'))
mkdirSync(here('game'), { recursive: true }); mkdirSync(here('release'), { recursive: true })
writeFileSync(here('game/index.html'), game)
writeFileSync(here(`release/fk-fps-${short}.html`), game)
writeFileSync(here('release/update.json'), JSON.stringify({ version, sha256: createHash('sha256').update(game).digest('hex'), shell: updates.SHELL }))

// The changelog entry becomes the release's notes
const entry = readFileSync(here('../CHANGELOG.md'), 'utf8').split(/^## /m).find((s) => s.startsWith(`${short} `))
if (entry) writeFileSync(here('release/notes.md'), entry.slice(entry.indexOf('\n') + 1).trim() + '\n')
else console.warn(`CHANGELOG.md has no entry for ${short}; it cannot be released without one`)
