#!/usr/bin/env node
// Generates the animated havitat wall used by the profile README.
//
//   OCTANTES_SRC=../octantes.ar node tools/havitat.mjs gris
//
// OCTANTES_SRC defaults to a sibling octantes.ar checkout. Flags:
//   --step 8|10|12   sampling resolution (default 8, the site's)
//   --frame 0|1|2    write a single static boil frame
//   --out path       output file
//
// The art pipeline is reused straight from octantes.ar (src/03/brush.js and
// src/04/rooms.js), so the drawing can be regenerated when the rooms change.
// Everything is baked: three boil variants cycled with CSS, no JS at runtime.

import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC  = resolve(process.env.OCTANTES_SRC ?? resolve(HERE, '../../octantes.ar'))

const WALLS = { es: { gris: 'grey', naranja: 'orange', verde: 'green', azul: 'blue' } }

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? process.argv[i + 1] : fallback
}

const first = process.argv[2]
const requested = first && !first.startsWith('--') ? first : 'gris'
const wallId = WALLS.es[requested] ?? requested
const step = Number(arg('step', 8))
const frame = arg('frame', null)
const out = resolve(arg('out', resolve(HERE, '..', `havitat-${requested}.svg`)))

const { WALLS: ROOM_WALLS, drawnWall, layoutWall, LINE } = await import(pathToFileURL(resolve(SRC, 'src/04/rooms.js')))
const { BRUSH, seedOf, trace, ribbon, shape, sketchBox } = await import(pathToFileURL(resolve(SRC, 'src/03/brush.js')))

const FPS = BRUSH.fps
const COUNT = BRUSH.frames
const CYCLE = COUNT / FPS
const CARBON = '#1B1C1C'

const round = d => d.replace(/-?\d+\.\d+/g, n => String(Math.round(Number(n))))

const wall = drawnWall(ROOM_WALLS.find(w => w.id === wallId))
if (!wall) throw new Error(`unknown wall: ${requested} (try gris, naranja, verde, azul)`)

const [W, H] = wall.size
const layout = layoutWall(wall, W, H)
const inside = [LINE / 2, LINE / 2, W - LINE, H - LINE]

// one item's fill + ink for a given boil variant, mirroring sketch.vue

function prepare(item) {
  const seed = seedOf(wall.id + item.id)
  const pen = item.strokes
    ? { outline: item.strokes[0], ink: item.strokes }
    : sketchBox(item.box[2], item.box[3], seed, item.hidden)
  return {
    item, seed,
    outline: Array.from({ length: COUNT }, (_, v) => trace(pen.outline, item.box, seed, v, true, step)),
    lines:   Array.from({ length: COUNT }, (_, v) => pen.ink.map((s, k) => ribbon(
      trace(s, item.box, seed + k * 13, v, false, step),
      seed + k * 13 + v,
      k && item.marker ? item.marker : item.pen ?? (item.bare ? BRUSH.thin : BRUSH.width),
    ))),
  }
}

function itemMarkup(entry, v) {
  const { item } = entry
  const ink = item.ink ?? (item.bare ? item.fill : CARBON)
  const fill = `<path d="${round(shape(entry.outline[v]))}" fill="${item.fill}" fill-rule="evenodd"/>`
  const lines = entry.lines[v].map(d => `<path d="${round(d)}" fill="${ink}"/>`).join('')
  return `<g>${fill}${lines}</g>`
}

// the hand-drawn frame around the room, same math as sketch.vue's `edge`

function edgeMarkup(v) {
  const seed = seedOf(wall.id)
  const ex = BRUSH.width * 3 / inside[2]
  const ey = BRUSH.width * 3 / inside[3]
  const run = (from, to) => Array.from({ length: 5 }, (_, i) => [
    from[0] + (to[0] - from[0]) * i / 4,
    from[1] + (to[1] - from[1]) * i / 4,
  ])
  const sides = [
    run([-ex, 0], [1 + ex, 0]),
    run([1, -ey], [1, 1 + ey]),
    run([1 + ex, 1], [-ex, 1]),
    run([0, 1 + ey], [0, -ey]),
  ]
  return sides.map((side, k) => round(ribbon(
    trace(side, inside, seed + k * 7, v, false, step),
    seed + k * 7 + v,
    BRUSH.width * 1.4,
  ))).map(d => `<path d="${d}" fill="${CARBON}"/>`).join('')
}

const entries = layout.items.map(prepare)

// variants

const groups = frame !== null
  ? `<g clip-path="url(#inside)">${entries.map(e => itemMarkup(e, Number(frame))).join('')}</g><g>${edgeMarkup(Number(frame))}</g>`
  : entries.length && Array.from({ length: COUNT }, (_, v) => (
      `<g class="frame f${v}"><g clip-path="url(#inside)">${entries.map(e => itemMarkup(e, v)).join('')}</g>${edgeMarkup(v)}</g>`
    )).join('')

const staticStyle = frame !== null ? '' : `
  .frame { animation: boil ${CYCLE}s steps(1, end) infinite; }
  .f1 { animation-delay: -${CYCLE / COUNT}s; }
  .f2 { animation-delay: -${(CYCLE / COUNT) * 2}s; }
  .f1, .f2 { opacity: 0; }
  @keyframes boil {
    0%, 33.332% { opacity: 1; }
    33.333%, 100% { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .frame { animation: none; opacity: 0; }
    .f0 { opacity: 1; }
  }
`

const title = `havitat — ${wall.id} wall`
const desc = `Animated hand-drawn linework of the ${wall.id} wall from octantes' havitat, boiling at ${FPS} frames per second.`

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="havitat-title havitat-desc">
<title id="havitat-title">${title}</title>
<desc id="havitat-desc">${desc}</desc>
<style>${staticStyle}
  .surface { fill: ${wall.color}; }
</style>
<defs><clipPath id="inside"><rect x="${inside[0]}" y="${inside[1]}" width="${inside[2]}" height="${inside[3]}"/></clipPath></defs>
<rect class="surface" x="${inside[0]}" y="${inside[1]}" width="${inside[2]}" height="${inside[3]}"/>
${groups}
</svg>
`

await mkdir(dirname(out), { recursive: true })
await writeFile(out, svg)
console.log(`${out}  ${(Buffer.byteLength(svg) / 1024).toFixed(1)} KB  ${entries.length} items  ${frame !== null ? `frame ${frame}` : `${COUNT} boil variants @ ${FPS}fps`}`)
