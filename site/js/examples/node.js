import { readFileSync, writeFileSync } from 'node:fs'
import { createAtlas, draw, overview, toSvg } from '@trohde/capviz'

// No browser is necessary. Use this in a build, a report or a chat bot.
const atlas = createAtlas(JSON.parse(readFileSync('retail-bank.json', 'utf8')))

// Which views does this model support?
const ready = overview(atlas).filter((view) => view.ready)
console.log(ready.length + ' views are ready')

const scene = draw(atlas, 'shockwave', {
  frame: 'poster',
  width: 1440,
  params: { capability: 'payment-processing' },
})

// The library also says what it found, in plain sentences.
for (const { text } of scene.findings) console.log(text)

writeFileSync('shock-wave.svg', toSvg(scene))
