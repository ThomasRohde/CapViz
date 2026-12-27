import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createAtlas, draw, toSvg } from '../dist/capviz.js'
import { headlines } from '../dist/answers.js'

// A value that is missing is not a low value, and a tie has no single winner. Each test counts the true answer from the
// model file, not with the code of the view.

const read = (name) => JSON.parse(readFileSync(`models/${name}.json`, 'utf8'))
const size = { width: 1200, height: 800 }
const say = (model, view, options) => draw(model, view, { ...size, ...options }).findings.map((f) => f.text)
/** The words of the legend. */
const legend = (scene) =>
  (toSvg(scene).split('class="cv-legend"')[1] ?? '')
    .replace(/<[^>]*>/g, '|')
    .split('|')
    .filter((w) => w.trim())
    .join(' ')
const sum = (list) => list.reduce((a, b) => a + b, 0)
const percent = (part) => Math.round(100 * part) + '%'
const number = (v) => v.toLocaleString('en-GB')
const lowest = (n) => (n.children?.length ? n.children.flatMap(lowest) : [n])

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']
const values = {
  maturity: [2, 4, 3, 2.5, 4.5, 3, 1.5, 3.5, 2, 5],
  target: [4, 4, 4, 4.5, 4.5, 3, 3, 4, 3, 5],
  importance: [5, 4, 3, 5, 2, 1, 2, 3, 4, 5],
  cost: [10, 20, 30, 5, 15, 8, 12, 25, 6, 40],
  lead: [80, 60, 40, 70, 20, 10, 30, 50, 90, 65],
  seen: [90, 80, 70, 60, 55, 10, 0, 20, 5, 30],
  assessed: '2026-10 2025-01 2026-08 2024-06 2026-11 2023-03 2026-05 2025-11 2026-09 2022-01'.split(' '),
  skills: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
  process: [5, 4, 3, 2, 1, 5, 4, 3, 2, 1],
  data: [2, 2, 3, 3, 4, 4, 1, 1, 5, 5],
  load: [90, 120, 80, 130, 70, 60, 110, 100, 50, 95].map((v) => months.map((_, i) => v + (i % 4) * 10)),
}
/** The capabilities that keep their values: 7, 3, 1 or none of the ten. */
const kept = { 10: [...Array(10).keys()], 7: [0, 2, 3, 4, 6, 7, 9], 3: [0, 4, 7], 1: [0], 0: [] }

/** Ten capabilities in two domains. Only some of them have the values of these keys. */
function ten(have = 10, keys = Object.keys(values)) {
  const aspect = (label) => ({ label, role: 'aspect', domain: [1, 5] })
  const caps = Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, name: 'Work ' + i }))
  for (const [key, list] of Object.entries(values))
    caps.forEach((cap, i) => {
      if (!keys.includes(key) || kept[have].includes(i)) cap[key] = list[i]
    })
  const items = (...list) => list.map(([id, ...ends]) => ({ id, name: id, capabilities: ends }))
  return {
    asOf: '2026-12-01',
    measures: {
      maturity: { role: 'maturity', domain: [1, 5] },
      target: { role: 'target', domain: [1, 5] },
      importance: { role: 'importance', domain: [1, 5] },
      cost: { role: 'cost', unit: 'million euro', aggregate: 'sum' },
      lead: { role: 'advantage', unit: 'points', domain: [0, 100] },
      seen: { role: 'visibility', unit: '%', domain: [0, 100] },
      assessed: { role: 'assessed' },
      skills: aspect('Skills'),
      process: aspect('Process'),
      data: aspect('Data'),
      load: { role: 'load', unit: '%', limit: 100, domain: [0, 160], labels: months },
    },
    roots: [
      { id: 'x', name: 'Front', children: caps.slice(0, 5) },
      { id: 'y', name: 'Back', children: caps.slice(5) },
    ],
    links: ['9-0', '9-2', '5-1', '6-5', '7-4', '8-3', '1-2', '3-4'].map((s) => {
      const [from, to] = s.split('-')
      return { from: 'c' + from, to: 'c' + to }
    }),
    sets: {
      products: {
        role: 'products',
        items: items(['Loan', 'c0', 'c1', 'c2', 'c9'], ['Card', 'c3', 'c4', 'c9']),
      },
      journeys: {
        role: 'journeys',
        items: items(['Join', 'c3', 'c1', 'c5', 'c9'], ['Ask', 'c4', 'c2', 'c9']),
      },
    },
  }
}

/** The retail bank, where these keys have a value for only three of ten capabilities. */
function holes(...keys) {
  const model = read('retail-bank')
  model.roots.flatMap(lowest).forEach((n, i) => {
    if (i % 10 > 2) for (const key of keys) delete n[key]
  })
  return model
}

test('Iceberg: a capability without a value is not below the water', () => {
  const model = holes('seen')
  const caps = model.roots.flatMap(lowest)
  const known = caps.filter((n) => n.seen !== undefined)
  const below = known.filter((n) => n.seen < 50)
  const open = caps.filter((n) => n.seen === undefined)
  const all = sum(caps.map((n) => n.spend))
  const share = (list) => percent(sum(list.map((n) => n.spend)) / all)
  assert.ok(open.length > 50 && below.length > 5)
  for (const detail of [undefined, 1, 2]) {
    const scene = draw(model, 'iceberg', { ...size, detail })
    const text = scene.findings.map((f) => f.text).join(' ')
    // A picture of a higher level gives the level of its numbers.
    const at = detail ? ' at level 3' : ''
    assert.ok(
      text.includes(
        `${share(below)} of the money is in work that the customer does not see: ${below.length} of the ${known.length} capabilities${at} with a value.`,
      ),
      text,
    )
    const of = detail ? `the ${caps.length} capabilities at level 3` : `${caps.length} capabilities`
    assert.ok(
      text.includes(
        `For ${open.length} of ${of}, it is not known if the customer sees them. They take ${share(open)} of the money.`,
      ),
      text,
    )
    // The largest amount can be one that the customer sees.
    assert.doesNotMatch(text, /largest amount below/)
    assert.ok(legend(scene).includes(`Not known if the customer sees it (${open.length})`), legend(scene))
    assert.match(toSvg(scene), /stroke-dasharray/)
  }
})

test('Iceberg: with journeys only, it does not say what the customer sees', () => {
  // The customer meets the first capability of each journey: 3 and 4.
  const money = sum(values.cost)
  for (const model of [ten(0, ['seen']), ten(0, ['seen'])].map((m, i) =>
    i ? m : (delete m.measures.seen, m),
  )) {
    const scene = draw(model, 'iceberg', size)
    const text = scene.findings.map((f) => f.text).join(' ')
    assert.ok(
      text.includes(
        `${percent(1 - (5 + 15) / money)} of the money is in work that is not at the start of a journey: 8 of 10 capabilities.`,
      ),
      text,
    )
    assert.doesNotMatch(text + legend(scene), /not known|with a value|customer/i)
  }
})

test('Iceberg: without the visibility and journeys, it says what others need', () => {
  // A supplies B and C, B supplies C, and D has no link. C and D are not needed: 30 of 100, and A supports C only.
  const model = {
    measures: { spend: { label: 'Cost', role: 'cost' } },
    roots: [
      {
        id: 'x',
        name: 'X',
        children: [
          { id: 'a', name: 'A', spend: 60 },
          { id: 'b', name: 'B', spend: 10 },
        ],
      },
      {
        id: 'y',
        name: 'Y',
        children: [
          { id: 'c', name: 'C', spend: 25 },
          { id: 'd', name: 'D', spend: 5 },
        ],
      },
    ],
    links: [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'b', to: 'c' },
    ],
  }
  const scene = draw(model, 'iceberg', size)
  const told = [...headlines(scene).map((h) => h.text), ...scene.findings.map((f) => f.text)]
  assert.equal(
    told[0],
    '70% of the cost is in capabilities that other capabilities need: 2 of 4 capabilities',
  )
  assert.ok(told.includes('A has the largest cost of the ones that others need: 60'), told.join('\n'))
  assert.doesNotMatch(told.join(' ') + toSvg(scene), /customer/i)
  for (const h of headlines(scene)) assert.match(h.proof.how, /does not say what the customer sees/)
})

test('Iceberg: complete data has no word about missing values', () => {
  for (const name of ['retail-bank', 'universal-bank', 'insurer'])
    for (const detail of [undefined, 1]) {
      const scene = draw(read(name), 'iceberg', { ...size, detail })
      const text = [...scene.findings.map((f) => f.text), scene.description, legend(scene)].join(' ')
      assert.doesNotMatch(text, /not known|with a value|known steps/i, name)
    }
})

/** The capabilities of the universal bank at level 3, and which ones each of them needs, from the file. */
function levelThree() {
  const model = read('universal-bank')
  const nodes = new Map()
  const walk = (node, depth, parent) => {
    nodes.set(node.id, { node, depth, parent })
    node.children?.forEach((c) => walk(c, depth + 1, node.id))
  }
  model.roots.forEach((r) => walk(r, 1))
  const path = (id) => (id ? [id, ...path(nodes.get(id).parent)] : [])
  const level = [...nodes.values()].filter((x) => x.depth === 3).map((x) => x.node.id)
  const under = (id) =>
    nodes.get(id).depth >= 3
      ? [path(id).find((p) => nodes.get(p).depth === 3)]
      : level.filter((l) => path(l).includes(id))
  const needs = new Map(level.map((id) => [id, new Set()]))
  for (const { from, to } of model.links)
    for (const f of under(from)) for (const t of under(to)) if (f !== t) needs.get(t).add(f)
  const top = new Set(level.filter((id) => nodes.get(id).node.seen >= 50))
  const spend = (id) => sum(lowest(nodes.get(id).node).map((n) => n.spend ?? 0))
  const reached = (starts) => {
    const seen = new Set(starts)
    for (const id of seen) for (const next of needs.get(id)) seen.add(next)
    return seen
  }
  return {
    model,
    nodes,
    level,
    top,
    spend,
    reached,
    part: (id) => level.filter((l) => path(l).includes(id)),
  }
}

test('Iceberg: a tie of the most needed capability has no single winner', () => {
  const { model, level, top, spend, reached, nodes } = levelThree()
  const times = new Map()
  for (const id of top)
    for (const other of reached([id])) if (!top.has(other)) times.set(other, (times.get(other) ?? 0) + 1)
  const most = Math.max(...times.values())
  const best = [...times].filter(([, n]) => n === most).map(([id]) => id)
  assert.equal(best.length, 215)
  const [largest] = best.sort((a, b) => spend(b) - spend(a))
  const text = say(model, 'iceberg').join(' ')
  assert.ok(
    text.includes(
      `${best.length} capabilities at level 3 below the water each support ${most} of the ${top.size} capabilities that the customer sees`,
    ),
    text,
  )
  assert.ok(text.includes(`The largest of these is ${nodes.get(largest).node.name}`), text)
  assert.ok(
    text.includes(`: ${level.length - top.size} of the ${level.length} capabilities at level 3.`),
    text,
  )
})

test('Iceberg: an opened part has the water line of the full model', () => {
  const { model, top, spend, reached, part } = levelThree()
  const path = reached(top)
  for (const focus of ['11', '2', '9.4']) {
    const own = part(focus)
    const below = own.filter((id) => !top.has(id))
    const text = say(model, 'iceberg', { focus }).join(' ')
    if (below.length === own.length) assert.match(text, /^The customer sees none of the/, focus)
    else assert.ok(text.includes(`${below.length} of the ${own.length} capabilities at level 3.`), text)
    const loose = own.filter((id) => !path.has(id))
    if (!loose.length) continue
    const share = percent(sum(loose.map(spend)) / sum(own.map(spend)))
    assert.match(
      text,
      new RegExp(`${loose.length} capabilit(y|ies) at level 3 ha(s|ve) no path .* take(s)? ${share}`),
      focus,
    )
  }
})

/** The age in months on the date of the model. A value is good for twelve months. */
const age = (model, date) => {
  const [y, m] = date.split('-').map(Number)
  const [year, month] = model.asOf.split('-').map(Number)
  return (year - y) * 12 + month - m
}

test('Fog: only a value can be good, and it is good at each level', () => {
  const model = ten(3, ['maturity'])
  const good = kept[3].filter((i) => age(model, values.assessed[i]) < 12)
  assert.equal(good.length, 2)
  const scene = draw(model, 'fog', size)
  const text = scene.findings.map((f) => f.text).join(' ')
  assert.match(text, /the values of 2 of the 3 capabilities with a value are still good\./)
  assert.match(text, /7 capabilities have no maturity: Work 1, Work 2, Work 3 and 4 more\./)
  assert.ok(toSvg(scene).includes('no value'))
  for (const name of ['retail-bank', 'insurer']) {
    const bank = read(name)
    const caps = bank.roots.flatMap(lowest)
    const count = caps.filter((n) => age(bank, n.assessed) < 12).length
    assert.match(say(bank, 'fog').join(' '), new RegExp(`the values of ${count} of ${caps.length} `), name)
    for (const detail of [1, 2])
      assert.match(
        say(bank, 'fog', { detail }).join(' '),
        new RegExp(`At level 3, ${count} of ${caps.length} values are still good`),
        name,
      )
  }
  const open = holes('maturity')
  const none = open.roots.flatMap(lowest).filter((n) => n.maturity === undefined).length
  for (const detail of [1, 2])
    assert.match(
      say(open, 'fog', { detail }).join(' '),
      new RegExp(`At level 3, ${none} of 87 capabilities have no maturity\\.`),
    )
})

test('Sea level: a capability without a value is not below the water', () => {
  for (const have of [7, 3]) {
    for (const water of [15, 45, 85]) {
      const above = kept[have].filter((i) => values.lead[i] > water)
      const scene = draw(ten(have, ['lead']), 'sealevel', { ...size, params: { level: water } })
      const [first, ...rest] = scene.findings.map((f) => f.text)
      const at = `${have}/${water}: ${first}`
      assert.ok(
        first.includes(
          above.length === have
            ? `${have} capabilities with a value`
            : !above.length
              ? 'no capability with a value stays above'
              : `${above.length} of the ${have} capabilities with a value`,
        ),
        at,
      )
      assert.ok(first.includes(`${10 - have} have no value.`), at)
      assert.ok(legend(scene).includes(`No value (?): ${10 - have}`), legend(scene))
      assert.doesNotMatch(rest.join(' '), /of 10 /)
    }
  }
})

test('each picture tells how many values are missing', () => {
  const views = {
    ascent: [
      ['maturity', 'target'],
      'For 7 of 10 capabilities, the gap is not known, so they are not on the mountain.',
    ],
    balance: [['cost'], '7 capabilities have no cost, so the pans do not have them.'],
    fog: [['maturity'], '7 capabilities have no maturity: Work 1, Work 2, Work 3 and 4 more.'],
    forecast: [['load'], '7 capabilities have no load, so they are not on the map.'],
    garden: [['skills', 'process', 'data'], 'For 7 of 10 capabilities, one aspect or more is not known.'],
    mobile: [
      ['importance'],
      'For 7 of 10 capabilities, the importance is not known. They count as the mean of their group.',
    ],
    pulse: [['load'], '7 of 10 capabilities have no load, so nobody knows when they are busy.'],
    relief: [['cost'], 'For 7 of 10 capabilities, the cost or the maturity is not known.'],
    spread: [['maturity'], '7 of 10 capabilities have no maturity, so the means are not certain.'],
    // Six of the ten are on a journey, and one of these has a value.
    transit: [['maturity'], 'For 5 of 6 stations, the maturity is not known.'],
  }
  for (const [view, [keys, sentence]] of Object.entries(views)) {
    const said = say(ten(3, keys), view)
    assert.ok(said.includes(sentence), `${view}: ${said.join(' ')}`)
    const full = say(ten(), view).join(' ')
    assert.doesNotMatch(full, /not known|have no |with a value/, view)
  }
  assert.match(legend(draw(ten(3, ['cost']), 'division', size)), /7 without a value are small/)
  assert.match(legend(draw(ten(3, ['importance']), 'constellations', size)), /No value \(7\)/)
})

test('a share has only the values that are known', () => {
  // The costs that are left: 10, 15 and 25. The importance that is left: 5 and 2, and 3.
  const [first] = say(ten(3, ['cost']), 'balance')
  assert.equal(first, '1 of the 3 capabilities with a value takes 50% of the known money.')
  assert.deepEqual(say(ten(1, ['cost']), 'balance')[0], 'Only Work 0 has a weight: 10 million euro.')
  assert.match(say(ten(3, ['cost']), 'mobile').join(' '), /50% of the known cost/)
  assert.match(
    say(ten(1, ['cost', 'importance']), 'mobile').join(' '),
    /No two domains have both values, so nobody can compare the money with the strategy\./,
  )
  assert.match(say(ten(1, ['maturity']), 'spread')[0], /^No domain is known to hide a wide spread\.$/)
  assert.match(
    say(ten(3, ['maturity', 'target']), 'ascent').join(' '),
    /No capability is known to wait for another one\. With the known gaps, both can start now\./,
  )
  // Front leaves with 1 to 4 and 0, and it needs 5, 7, 8 and 9 of the rest.
  const part = ten()
  const [front, back] = part.roots.map((r) => r.children)
  front[1].cost = 5
  const money = () => say(part, 'division').find((t) => t.includes('million euro'))
  assert.match(money(), /takes 65 million euro of cost with it\. It also needs 4 .* take 79 million euro\./)
  delete back[0].cost
  assert.match(money(), /takes 65 million euro .* take at least 71 million euro\./)
  delete front[1].cost
  assert.equal(money(), undefined)
})

test('a tie names the tie, or no winner', () => {
  // Front has the means 3, 3 and 2.8, and Back has 3, 3 and 3.2.
  assert.equal(say(ten(), 'garden')[0], 'Each aspect is the weakest one in 1 of 2 domains.')
  const equal = ten()
  for (const r of equal.roots)
    for (const c of r.children) Object.assign(c, { skills: 3, process: 3, data: 3 })
  assert.equal(say(equal, 'garden')[0], 'No aspect is weaker than another one.')

  const score = (...steps) => {
    const model = ten()
    const capabilities = steps.map(([capability, start]) =>
      start === undefined ? { capability } : { capability, start, end: start + 2 },
    )
    model.sets.journeys.items = [{ id: 'j', name: 'Join', capabilities }]
    return say(model, 'score')
  }
  assert.deepEqual(score(['c0', 0], ['c1', 1], ['c5', 2], ['c9', 3]), [
    'Join has 4 notes in 5 steps. Front and Back play most, with 2 each.',
  ])
  assert.deepEqual(score(['c0', 0], ['c1', 1], ['c5']), [
    'Join has 2 notes in 3 steps. Front plays most, with 2.',
    '1 step has no time, so it has no note: Work 5.',
  ])
  assert.deepEqual(score(['c0', 0], ['c1', 1]).at(-1), 'Back does not play.')

  // Many capabilities of the bank have the oldest date.
  const bank = read('universal-bank')
  const caps = bank.roots.flatMap(lowest)
  const ages = caps.map((n) => age(bank, n.assessed))
  const oldest = Math.max(...ages)
  const good = ages.filter((a) => a < 12).length
  assert.match(
    say(bank, 'fog').join(' '),
    new RegExp(
      `${number(good)} of ${number(caps.length)} values are still good\\. ${ages.filter((a) => a === oldest).length} are the oldest: ${oldest} months\\.`,
    ),
  )
})

test('the target of a group stays on its scale when most parts have no target', () => {
  const part = (id, maturity, target) => ({
    id,
    name: 'Part ' + id,
    maturity,
    ...(target ? { target } : {}),
  })
  const others = Array.from({ length: 9 }, (_, i) => part('b' + i, 5))
  const model = {
    measures: {
      maturity: { role: 'maturity', domain: [1, 5] },
      target: { role: 'target', domain: [1, 5] },
    },
    roots: [
      { id: 'low', name: 'Low', children: [part('a', 1, 5), ...others] },
      { id: 'all', name: 'All', children: [part('c', 2, 3), part('d', 3, 4)] },
    ],
  }
  const scene = draw(createAtlas(model).with({ level: 1 }), 'iris', { ...size })
  assert.match(toSvg(scene), />4\.6 to 5</)
  // The gap is that of the one part with both values, and the reader can see it.
  assert.deepEqual(scene.notes.get('low'), [['Gap to the target', '4, in 1 of 10 parts']])
  assert.equal(scene.notes.get('all'), undefined)
  const [now, target] = ['maturity', 'target'].map((id) => scene.atlas.measures.get(id))
  assert.deepEqual(scene.atlas.pair(now, target, scene.atlas.find('low')), {
    now: 1,
    target: 5,
    part: [1, 10],
  })
})

test('the owners at the round table change when the reader adds the links', () => {
  const model = {
    roots: ['a', 'b'].map((id) => ({ id, name: 'Part ' + id })),
    links: [{ from: 'a', to: 'b' }],
    sets: {
      units: {
        role: 'units',
        items: [
          { id: 'one', name: 'One', capabilities: ['a'] },
          { id: 'two', name: 'Two', capabilities: ['b'] },
        ],
      },
      work: { role: 'programmes', items: [{ id: 'up', name: 'Upgrade', capabilities: ['a'] }] },
    },
  }
  const says = (atlas, encode) =>
    draw(atlas, 'table', { ...size, ...(encode ? { encode } : {}) })
      .findings.map((f) => f.text)
      .join(' ')
  const atlas = createAtlas(model)
  assert.doesNotMatch(says(atlas, { links: false }), /Two has no place/)
  assert.equal(says(atlas), says(createAtlas(model)))
  assert.match(says(atlas), /Two has no place/)
})

test('a group with a target for some parts only has the same gap in all views', () => {
  const part = ([id, maturity, target]) => ({
    ...{ id, name: 'Part ' + id, importance: 4, cost: 1 },
    ...(maturity === undefined ? {} : { maturity }),
    ...(target === undefined ? {} : { target }),
  })
  const group = (name, ...parts) => ({ id: name, name, children: parts.map(part) })
  // Each part of Cards and of Loans with a target is at its target. The other values of them are high and low, so
  // that the two means of Loans are not the same.
  const model = {
    measures: {
      maturity: { role: 'maturity', domain: [1, 5] },
      target: { role: 'target', domain: [1, 5] },
      importance: { role: 'importance' },
      cost: { role: 'cost', aggregate: 'sum' },
    },
    roots: [
      group('Cards', ['a1', 2, 2], ['a2', 5]),
      group('Loans', ['b1', 2, 2], ['b2', 4, 4], ['b3', 1]),
      group('Pay', ['c1', 3, 4], ['c2', 3, 3], ['c3', undefined, 5]),
      group('Trade', ['d1', 2, 3], ['d2', 2, 4]),
    ],
    links: ['a1', 'b1', 'c1', 'd1'].flatMap((from, i, all) =>
      all[i + 1] ? [{ from, to: all[i + 1] }] : [],
    ),
    sets: {
      work: {
        role: 'programmes',
        items: [
          { id: 'w', name: 'Up', start: '2026-01', end: '2026-12', capabilities: ['a2', 'b3', 'c1', 'd1'] },
        ],
      },
    },
  }
  const top = (view, options) => {
    const scene = draw(createAtlas(model).with({ level: 1 }), view, { ...size, ...options })
    return scene.findings.map((f) => f.text)
  }
  assert.ok(
    top('map', { params: { shows: 'gap' } })
      .at(-1)
      .startsWith('2 of the 4 capabilities at level 1 are'),
  )
  const iris = top('iris')
  assert.ok(iris.includes('Close these gaps first: Trade and Pay.'))
  assert.match(iris.at(-1), /^2 of the 4 capabilities at level 1 are at the target now\./)
  assert.match(top('orchard')[0], /^At level 1, pick these first: Trade and Pay\./)
  assert.match(top('stadium')[0], /^Start with Trade and Pay\. Their need is 6 and 2,/)
  assert.match(top('arrivals').join('\n'), /1 of 2 arrivals is for a part only.*\n.*: Trade and Pay\.$/)
  for (const view of ['eyes', 'arrivals', 'regatta', 'ladders'])
    assert.doesNotMatch(top(view).join('\n').replace('but it needs Loans', ''), /Cards|Loans/, view)
})

test('a journey with times is not on the map of the journeys, and Transit says so', () => {
  const hospital = say(read('city-hospital'), 'transit')
  assert.equal(
    hospital[0],
    'Referrals and Discharge plans are each on 3 of 4 journeys on this map. That is the most.',
  )
  assert.equal(
    hospital.at(-1),
    '1 more journey is not on this map: Hip fracture. It has times, and the view Score shows them.',
  )
  // Without times, all journeys are there.
  const plain = read('city-hospital')
  for (const j of Object.values(plain.sets).find((s) => s.role === 'journeys').items)
    j.capabilities = j.capabilities.map((c) => (typeof c === 'string' ? c : c.capability))
  const all = say(plain, 'transit').join('\n')
  assert.match(all, / of 5 journeys\. That is the most\.|all 5 journeys\./)
  assert.doesNotMatch(all, /on this map/)
})

test('Pulse does not call a time good when the time beside it is busy', () => {
  const model = (...lines) => ({
    measures: { load: { type: 'series', role: 'load', limit: 100, labels: ['Q1', 'Q2', 'Q3', 'Q4'] } },
    roots: lines.map((load, i) => ({ id: 'g' + i, name: 'Group ' + i, load })),
  })
  const text = (...lines) => say(model(...lines), 'pulse').join('\n')
  const near = text([120, 80, 80, 130], [70, 60, 70, 60])
  assert.match(
    near,
    /No quarter is good for a large change\. In Q2 and Q3, no group is above the limit, but one is just before or after\./,
  )
  assert.match(
    text([120, 110, 130, 130], [70, 60, 120, 60]),
    /No quarter is good for a large change\. The best are .*, with 1 part above the limit\./,
  )
})

test('important is the upper quarter of a scale, and the two highest steps of four', () => {
  const model = (high) => ({
    measures: {
      importance: { role: 'importance', domain: [1, high] },
      maturity: { role: 'maturity', domain: [1, 5] },
      target: { role: 'target', domain: [1, 5] },
    },
    roots: Array.from({ length: 12 }, (_, i) => ({
      ...{ id: 'c' + i, name: 'Work ' + i, importance: 1 + (i % high) },
      ...{ maturity: 1, target: 4 },
    })),
  })
  // 12 capabilities have the steps in turn. On a scale to 4, the steps 3 and 4 have three capabilities each.
  for (const [high, count, from] of [
    [4, 6, 3],
    [3, 4, 2.5],
  ]) {
    assert.match(
      say(model(high), 'stadium').join('\n'),
      new RegExp(`${count} of 12 capabilities have an importance of ${from} or more`),
    )
    assert.match(say(model(high), 'wordmap').join('\n'), new RegExp(`${count} capabilities are important`))
    const holes = model(high)
    for (const c of holes.roots) delete c.target
    delete holes.roots[0].maturity
    holes.roots[1].target = 4
    assert.match(say(holes, 'jigsaw').join('\n'), new RegExp(`with importance ${from} or more`))
    const walls = draw(model(high), 'fortress', size)
    assert.match(toSvg(walls), new RegExp(`of ${count} important walls`))
  }
})

test('Balance without a cost above zero says so', () => {
  const costs = (...all) => ({
    measures: { cost: { role: 'cost', aggregate: 'sum' } },
    roots: all.map((cost, i) => ({ id: 'c' + i, name: 'Work ' + i, cost })),
  })
  assert.deepEqual(say(costs(-3, -1, 0), 'balance'), ['No capability has a value above zero for cost.'])
  const mixed = say(costs(-3, 2, 1), 'balance')
  assert.match(mixed[0], /^1 of 3 capabilities takes 67% of the /)
  assert.equal(mixed.at(-1), 'The cost of 1 capability is 0 or less, so the pans do not have it.')
  assert.match(say(costs(0, 2, 1), 'balance').at(-1), /^The cost of 1 capability is 0, so /)
})

test('Pulse uses the names that the model gives to its times', () => {
  const model = (labels) => ({
    measures: { load: { type: 'series', role: 'load', limit: 100, ...(labels ? { labels } : {}) } },
    roots: [120, 90].map((v, i) => ({ id: 'g' + i, name: 'Group ' + i, load: [v, 80, 80, 80, 80, 80] })),
  })
  const named = say(model(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']), 'pulse')
  assert.equal(named[0], 'The best times for a large change: Mar to Jun.')
  assert.match(named[1], /^The busiest time is Jan\. /)
  // Two names for six times are only marks on the scale.
  for (const labels of [undefined, ['First', 'Last']])
    assert.match(
      say(model(labels), 'pulse').join('\n'),
      /change: steps 3 to 6\.\nThe busiest time is step 1\./,
    )
})

test('Snakes and ladders counts the red ones as the map does', () => {
  const bank = createAtlas(read('universal-bank')).with({ level: 2 })
  const red = (view) => {
    const { findings } = draw(bank, view, { ...size, bands: { maturity: [2, 3.5] } })
    return findings.map((f) => f.text).filter((t) => / red /.test(t))
  }
  assert.match(red('map')[0], /^3 of 90 capabilities at level 2 are red/)
  assert.deepEqual(red('ladders'), red('map'))
})
