import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable, simulate } from '../dist/capviz.js'
import * as game from '../site/play/outage-engine.js'

// The library and the game "Outage night" have two different engines for the same rules.
// These tests play the same night in both of them and look at each capability in each quarter of an hour.
// For more nights: FIRST=1000 NIGHTS=20000 node --test tests/outage-same.test.mjs

const FIRST = Number(process.env.FIRST ?? 1)
const NIGHTS = Number(process.env.NIGHTS ?? 1500)

/** Random numbers that are the same in each run. */
function dice(seed) {
  let s = (seed * 7919) % 2147483647
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 5; i++) next()
  const any = (n) => Math.floor(next() * n)
  return { next, any, of: (list) => list[any(list.length)], chance: (p) => next() < p }
}

/** The game counts in quarters of an hour, so the library gets the delays that the game uses. */
function inQuarters(model) {
  const usual = model.links.some((l) => typeof l.delay === 'number') ? 24 : 1
  return {
    ...model,
    links: model.links.map((l) => ({
      ...l,
      delay: Math.max(1, Math.round((l.delay ?? usual) * game.STEP)) / game.STEP,
    })),
  }
}

function randomModel({ next, any, chance }) {
  const size = 2 + any(chance(0.8) ? 9 : 30)
  const ids = Array.from({ length: size }, (_, i) => 'c' + i)
  const links = []
  const most = size * (0.5 + 2 * next())
  const delays = chance(0.85)
  for (let i = 0; i < most; i++) {
    const link = { from: ids[any(size)], to: ids[any(size)] }
    if (link.from === link.to) continue
    if (delays && !chance(0.08)) link.delay = chance(0.15) ? any(30) / 10 : any(chance(0.8) ? 16 : 70) / 4
    links.push(link)
  }
  const items = Array.from({ length: 1 + any(5) }, (_, i) => ({
    id: 'p' + i,
    name: 'Product ' + i,
    capabilities: ids.filter(() => chance(0.25)).concat(ids[any(size)]),
  }))
  return {
    capabilities: [{ id: 'all', name: 'All', children: ids.map((id) => ({ id, name: id })) }],
    links,
    sets: { products: { role: 'products', items } },
  }
}

function randomRule({ next, any, chance }, size) {
  return {
    teams: 1 + any(4),
    repair: (1 + any(48)) / 4,
    length: 4 + any(29),
    late: chance(0.6) ? 0 : any(12) / 4,
    crew: chance(0.3),
    limits: { p0: any(20) / 4, p2: any(40) / 4 },
    hand: Array.from({ length: size }, () => (chance(0.2) ? null : (1 + any(chance(0.7) ? 12 : 40)) / 4)),
  }
}

/** Play one night in both engines. The answer is the first difference, or undefined. */
function difference(atlas, same, rule, source, order) {
  const world = game.createWorld(atlas, rule)
  const night = game.begin(world, source, order)
  const dark = []
  while (night.t < world.end) {
    dark.push(night.down.map((d) => (d >= 0 ? 1 : 0)))
    game.advance(night)
  }
  const id = (i) => atlas.leaves[i].id
  const repair = night.done.find((j) => j.cap === source)
  const result = simulate(same, {
    fail: { id: id(source), hours: repair ? repair.to / game.STEP : undefined },
    manual: night.done.map((j) => ({ id: id(j.cap), at: j.to / game.STEP })),
    restart: 0,
    until: world.end / game.STEP,
  })
  const stops = new Map(result.outages.map((o) => [o.id, o.stops]))
  const isDown = (i, t) =>
    (stops.get(id(i)) ?? []).some((s) => s.from * game.STEP <= t && (s.to ?? Infinity) * game.STEP > t)
  for (let t = 0; t < world.end; t++)
    for (let i = 0; i < atlas.leaves.length; i++)
      if (isDown(i, t) !== !!dark[t][i])
        return `${id(i)} at ${t / game.STEP} h: the game says ${dark[t][i] ? 'down' : 'up'}`
  // The products, and the short way that the searches of the game use.
  let hours = 0
  for (const [k, g] of world.goods.entries())
    for (let t = 0; t < world.end; t++) {
      const closed = g.needs.some((i) => isDown(i, t))
      if (closed) hours++
      if (closed !== !!night.dark[k][t]) return `product ${g.id} at ${t / game.STEP} h`
    }
  const fast = game.lossOf(world, source, order)
  if (fast.hours !== hours / game.STEP) return `lossOf gives ${fast.hours} h, not ${hours / game.STEP} h`
  if (fast.above !== game.above(night)) return `lossOf gives ${fast.above} h above the limits`
  return undefined
}

const randomOrder = ({ any, chance }, size, source) => {
  const order = Array.from({ length: any(Math.min(size, 9) + 1) }, () => any(size))
  if (chance(0.7)) order.splice(any(order.length + 1), 0, source)
  return order
}

test('the library and the game give the same night in random networks', () => {
  const wrong = []
  for (let seed = FIRST; seed < FIRST + NIGHTS; seed++) {
    const d = dice(seed)
    const model = randomModel(d)
    const atlas = createAtlas(model)
    const size = atlas.leaves.length
    const rule = randomRule(d, size)
    const source = d.any(size)
    const order = randomOrder(d, size, source)
    const w = difference(atlas, createAtlas(inQuarters(model)), rule, source, order)
    if (w) wrong.push(`seed ${seed}: ${w}`)
  }
  assert.equal(
    wrong.length,
    0,
    `${wrong.length} of ${NIGHTS} nights differ\n` + wrong.slice(0, 20).join('\n'),
  )
})

for (const file of ['retail-bank.json', 'city-hospital.json', 'airline.tsv'])
  test(`the library and the game give the same night for each failure in ${file}`, () => {
    const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
    const model = file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text)
    const atlas = createAtlas(model)
    const same = createAtlas(inQuarters(model))
    const size = atlas.leaves.length
    const wrong = []
    for (let source = 0; source < size; source++)
      for (let k = 0; k < Math.max(3, Math.round(NIGHTS / 300)); k++) {
        const seed = FIRST + source * 1000 + k
        const d = dice(seed)
        const rule = k ? randomRule(d, size) : { repair: 8, length: 24 }
        const reach = game.reachOf(game.createWorld(atlas, rule), source)
        const order =
          k > 1 ? [...reach].sort(() => d.next() - 0.5) : k ? randomOrder(d, size, source) : [source]
        const w = difference(atlas, same, rule, source, order)
        if (w) wrong.push(`${atlas.leaves[source].id}, seed ${seed}: ${w}`)
      }
    assert.equal(wrong.length, 0, `${wrong.length} nights differ\n` + wrong.slice(0, 20).join('\n'))
  })
