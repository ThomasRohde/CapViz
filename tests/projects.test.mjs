/**
 * The answers about owners and projects, checked with an own calculation from the JSON of the model. A picture of a
 * higher level or of an opened part must say the same as the lowest level of the full model.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, draw, support, toSvg, views } from '../dist/capviz.js'

const load = (name) => JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url)))
const bank = load('universal-bank'),
  retail = load('retail-bank')
const size = { width: 1200, height: 800 }
const scene = (model, view, options = {}) => {
  const { level, focus, ...more } = options
  const atlas = createAtlas(model).with({ level, focus })
  return draw(atlas, view, { ...size, ...more })
}
const says = (...args) => scene(...args).findings.map((f) => f.text)
const texts = (...args) =>
  [...toSvg(scene(...args)).matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(([, t]) => t.replace(/<[^>]*>/g, ''))

/** The lowest capabilities of a model, each with those above it, read without the library. */
function lowest(model) {
  const out = []
  const walk = (n, above) =>
    n.children?.length ? n.children.forEach((c) => walk(c, [n, ...above])) : out.push({ n, above })
  model.roots.forEach((r) => walk(r, []))
  return out
}
const inside = ({ n, above }, id) => n.id === id || above.some((x) => x.id === id)

/** What each owner has: the nearest owner wins, and two owners of one capability share its money. */
function owned(model, focus) {
  const names = new Map()
  for (const i of model.sets.units.items)
    for (const id of i.capabilities) names.set(id, [...(names.get(id) ?? []), i.name])
  const all = lowest(model).filter((l) => focus === undefined || inside(l, focus))
  const loads = new Map()
  for (const { n, above } of all) {
    const near = [n, ...above].find((x) => names.has(x.id))
    const own = near ? names.get(near.id) : []
    for (const name of own) {
      const l = loads.get(name) ?? { name, count: 0, money: 0 }
      l.count++
      l.money += (n.spend ?? 0) / own.length
      loads.set(name, l)
    }
  }
  const total = all.reduce((a, { n }) => a + (n.spend ?? 0), 0)
  return { all: all.length, total, loads: [...loads.values()] }
}
const short = (v) =>
  (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en-GB', {
    maximumFractionDigits: 1,
  })

for (const [name, model, levels] of [
  ['universal bank', bank, [1, 2, 3, 5]],
  ['retail bank', retail, [1, 2, 3]],
])
  test(`Jugglers: the money and the number of each owner are the same at each level of the ${name}`, () => {
    const { all, total, loads } = owned(model)
    assert.ok(Math.abs(loads.reduce((a, l) => a + l.money, 0) - total) < 1e-6, 'the parts add up')
    const most = [...loads].sort((a, b) => b.count - a.count)[0]
    const few = []
    for (const l of [...loads].sort((a, b) => b.money - a.money)) {
      if (few.reduce((a, x) => a + x.money, 0) >= total / 2) break
      few.push(l)
    }
    const part = Math.round((100 * few.reduce((a, x) => a + x.money, 0)) / total)
    const first = new Set()
    for (const level of levels) {
      const said = says(model, 'jugglers', { level })
      first.add(said.join(' '))
      assert.match(
        said[0],
        new RegExp(`^${most.name} has the most: ${most.count} of (the )?${short(all)} `),
      )
      assert.ok(
        said.some((s) =>
          s.startsWith(`${few.length} of ${loads.length} owners have ${part}% of the money`),
        ),
        said.join('\n'),
      )
      const shown = texts(model, 'jugglers', { level })
      for (const l of loads) {
        assert.ok(shown.includes(String(l.count)), `${l.name} has ${l.count} at level ${level}`)
        assert.ok(
          shown.includes(short(l.money) + ' million euro'),
          `${l.name}: ${l.money} at level ${level}`,
        )
      }
    }
    assert.equal(first.size, 1, 'one answer for all levels')
  })

test('Jugglers: a ball has only the part of its owner', () => {
  // The first two have 1 and 3 of the 4 capabilities, so the areas of their balls are 1 to 3.
  const model = {
    roots: [
      {
        id: 'a',
        name: 'Alpha',
        children: ['1', '2', '3', '4'].map((k) => ({ id: 'a' + k, name: 'Part ' + k, cost: 5 })),
      },
      {
        id: 'b',
        name: 'Beta',
        children: [
          { id: 'b1', name: 'Part 5' },
          { id: 'b2', name: 'Part 6' },
        ],
      },
    ],
    measures: { cost: { role: 'cost' } },
    sets: {
      units: {
        role: 'units',
        items: [
          { id: 'x', name: 'Ann', capabilities: ['a1'] },
          { id: 'y', name: 'Bo', capabilities: ['a2', 'a3', 'a4', 'b1'] },
        ],
      },
    },
  }
  const radii = [
    ...toSvg(scene(model, 'jugglers', { level: 1 })).matchAll(
      /data-cap="a"[^>]*>.*?<circle[^>]* r="([\d.]+)"/g,
    ),
  ]
    .map((m) => Number(m[1]))
    .sort((p, q) => p - q)
  assert.equal(radii.length, 2)
  assert.ok(Math.abs((radii[1] / radii[0]) ** 2 - 3) < 0.05, radii.join(' '))
  const said = says(model, 'jugglers', { level: 1 }).join(' ')
  assert.match(said, /Bo has the most: 4 of 6 capabilities/)
  assert.match(said, /Nobody owns Part 6\./)
  // Without a cost for the capabilities of Beta, nobody knows their money.
  assert.ok(texts(model, 'jugglers').includes('Cost not known'))
})

test('Jugglers: an opened part counts what is inside it', () => {
  for (const focus of ['2', '11', '9.4']) {
    const { all, loads } = owned(bank, focus)
    const most = [...loads].sort((a, b) => b.count - a.count)[0]
    const [first] = says(bank, 'jugglers', { focus })
    const name = createAtlas(bank).with({ focus }).name
    assert.ok(first.startsWith(most.name), first)
    assert.match(first, new RegExp(loads.length > 1 ? `: ${most.count} of the ${all} ` : ` all ${all} `))
    assert.ok(first.includes(' in ' + name), first)
  }
})

/** The programmes of each lowest capability, without those that ended before the date of the model. */
function worked(model, focus) {
  const asOf = model.asOf.slice(0, 7)
  const live = model.sets.programmes.items.filter((i) => !i.end || i.end >= asOf)
  const of = (list) => (l) => list.some((i) => i.capabilities.some((id) => inside(l, id)))
  return lowest(model)
    .filter((l) => focus === undefined || inside(l, focus))
    .map((l) => ({ ...l, live: of(live)(l), ever: of(model.sets.programmes.items)(l) }))
}
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length
/** The visible capabilities of a level, with the means of what is in them. */
function visible(parts, level) {
  const by = new Map()
  for (const p of parts) {
    const { n } = { n: [p.n, ...p.above].reverse()[level - 1] ?? p.n }
    by.set(n.id, { n, parts: [...(by.get(n.id)?.parts ?? []), p] })
  }
  return [...by.values()].map(({ n, parts }) => ({
    name: n.short ?? n.name,
    parts,
    now: mean(parts.map((p) => p.n.maturity)),
    goal: mean(parts.map((p) => p.n.target)),
    reach: mean(parts.map((p) => (p.live ? Math.max(p.n.maturity, p.n.target) : p.n.maturity))),
    live: parts.some((p) => p.live),
    ever: parts.some((p) => p.ever),
  }))
}
const one = (v) => String(Math.round(v * 10) / 10)
/** The same model with other dates for its programmes. */
const dated = (model, change) => {
  const copy = structuredClone(model)
  copy.sets.programmes.items.forEach(change)
  return copy
}
const over = (i) => Object.assign(i, { start: '2023-01', end: '2025-06' })
const undated = (i) => {
  delete i.start
  delete i.end
}

test('Ladders: a programme that changes a part of a group brings it only a part of the way', () => {
  const all = visible(worked(bank), 1)
  const compliance = all.find((x) => x.name === 'Compliance')
  assert.equal(compliance.parts.filter((p) => p.live).length, 68)
  assert.equal(one(compliance.reach), '2.9')
  const [longest] = all.filter((x) => x.live).sort((a, b) => b.reach - b.now - (a.reach - a.now))
  const said = says(bank, 'ladders', { level: 1 })
  const text = `The longest ladder takes ${longest.name} from ${one(longest.now)} to ${one(longest.reach)}.`
  assert.ok(
    said.some((s) => s.startsWith(text)),
    said.join('\n'),
  )
  assert.ok(!said.some((s) => /A programme lifts each/.test(s)))
  assert.ok(
    said.some((s) =>
      /^Programmes lift only a part of these weak capabilities: Compliance, Lending and Technology/.test(s),
    ),
  )
})

test('Ladders: equal ladders have no single winner', () => {
  const rises = lowest(retail).map(({ n }) => n.target - n.maturity)
  const most = Math.max(...rises)
  const count = rises.filter((r) => r === most).length
  assert.ok(count > 3)
  const said = says(retail, 'ladders').join('\n')
  assert.match(said, new RegExp(`${count} ladders are the longest, with ${most} each\\. One takes `))
})

test('Eyes: the numbers of the gaps come from the model, at each level', () => {
  for (const level of [1, 2, 3, 5]) {
    const all = visible(worked(bank), level)
    const dark = all.filter((x) => x.goal - x.now > 1e-9 && !x.live)
    // Without the option `detail`, the picture of all levels stops at a level with room for the names.
    const [first] = says(bank, 'eyes', level === 5 ? { detail: 5 } : { level })
    assert.ok(first.startsWith(short(dark.length) + ' capabilities at '), `${level}: ${first}`)
  }
  const parts = worked(bank).filter((p) => p.n.target > p.n.maturity)
  const dark = parts.filter((p) => !p.live)
  assert.ok(
    says(bank, 'eyes', { level: 1 }).some((s) =>
      s.startsWith(
        `At the lowest level, ${short(dark.length)} of ${short(parts.length)} gaps have no programme.`,
      ),
    ),
  )
})

test('A programme that has ended works on nothing now', () => {
  for (const [model, level] of [
    [bank, 1],
    [bank, 2],
    [retail, 3],
  ]) {
    const old = dated(model, over)
    const { length } = old.sets.programmes.items
    const open = visible(worked(old), level).filter((x) => x.goal - x.now > 1e-9)
    for (const view of ['eyes', 'arrivals', 'ladders', 'regatta']) {
      const text = says(old, view, { level }).join('\n')
      assert.match(text, new RegExp(`All ${length} (programme|project)s have ended`), view)
      assert.doesNotMatch(
        text,
        /A programme (lifts|works on)|longest ladder|come at the same time|next arrival/,
        view,
      )
      if (view === 'eyes' || view === 'arrivals')
        assert.match(text, new RegExp(`have ended\\. (All ${open.length}|${open.length} of) `), view)
    }
    const left = open.filter((x) => x.ever)
    const said = says(old, 'eyes', { level })
    assert.ok(
      said.some(
        (s) => s.startsWith(left.length + ' capabilities') && /that they changed still have a gap/.test(s),
      ),
      said.join('\n'),
    )
  }
  // Only one of them has ended. A month lasts to its end, so the month of the model still counts.
  const some = dated(bank, (i) => i.id === 'crime-shield' && over(i))
  const all = visible(worked(some), 2)
  // "No programme" is for none at all. The gaps after the last programme have their own number.
  const gaps = all.filter((x) => x.goal > x.now && !x.live)
  const after = gaps.filter((x) => x.ever).length
  assert.ok(after > 0)
  const [first] = says(some, 'eyes', { level: 2 })
  assert.ok(first.startsWith(gaps.length - after + ' '), first)
  assert.match(first, new RegExp(`For ${after} more, the last programme has ended`))
  assert.match(
    says(some, 'ladders', { level: 1 }).join('\n'),
    /No programme lifts this weak capability: Compliance\./,
  )
  const now = dated(bank, (i) => (i.end = '2026-12'))
  assert.doesNotMatch(says(now, 'eyes', { level: 2 }).join('\n'), /ended/)
})

test('A programme without a date is active, and nobody knows when it ends', () => {
  const none = dated(bank, undated)
  assert.deepEqual(says(none, 'eyes', { level: 2 }), says(bank, 'eyes', { level: 2 }))
  const said = says(none, 'arrivals', { level: 2 })
  const flying = visible(worked(none), 2).filter((x) => x.live && x.goal - x.now > 1e-9)
  assert.ok(
    said.some((s) =>
      s.startsWith(flying.length + ' capabilities at level 2 have a programme without an end'),
    ),
  )
  assert.doesNotMatch(said.join('\n'), /same time|next arrival/)
  const board = scene(none, 'arrivals', { level: 2 })
  const words = [...toSvg(board).matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(([, t]) =>
    t.replace(/<[^>]*>/g, ''),
  )
  // The large numbers at the top have the only "On time", and it is 0.
  assert.equal(words.filter((w) => w === 'On time').length, 1)
  assert.ok(words.includes('Not known'))
  // One with a date and one without: the last one is not known.
  const two = {
    asOf: '2026-12-01',
    roots: [
      { id: 'a', name: 'Alpha', maturity: 2, target: 4 },
      { id: 'b', name: 'Beta', maturity: 2, target: 3 },
    ],
    sets: {
      programmes: {
        role: 'programmes',
        items: [
          { id: 'p', name: 'One', end: '2027-06', capabilities: ['a', 'b'] },
          { id: 'q', name: 'Two', capabilities: ['a'] },
        ],
      },
    },
  }
  assert.ok(says(two, 'arrivals').some((s) => /^1 arrival has no date.*: Alpha\.$/.test(s)))
})

test('A part of the model without a programme gets an answer', () => {
  const inPart = worked(bank, '2')
  assert.ok(!inPart.some((p) => p.ever))
  const level3 = visible(inPart, 3)
  const open = level3.filter((x) => x.goal - x.now > 1e-9)
  const text = `No programme works in Product management. ${open.length} of the ${level3.length} capabilities at level 3 have a gap.`
  for (const view of ['eyes', 'arrivals'])
    assert.ok(says(bank, view, { focus: '2' })[0].startsWith(text), view)
  assert.match(says(bank, 'regatta', { focus: '2' })[0], /^No project works in Product management\./)
  // In a model without any project, nobody knows.
  const none = structuredClone(bank)
  delete none.sets.programmes
  assert.match(
    says(none, 'regatta', { focus: '2' })[0],
    /^No project is known, so this shows only the gaps\./,
  )
  // The other two views have nothing to draw without a programme.
  for (const view of ['loom', 'table'])
    assert.throws(() => scene(bank, view, { focus: '2' }), /No programme works in Product management/)
})

test('An end before the start gives an issue, and no view draws a negative length', () => {
  const model = structuredClone(retail)
  const [first, second, third] = model.sets.programmes.items
  Object.assign(first, { start: '2028-01', end: '2027-01' })
  // A month without a day lasts to its end, so this one is correct.
  Object.assign(second, { start: '2028-03-15', end: '2028-03' })
  third.capabilities[0] = { capability: third.capabilities[0], start: '2029-01', end: '2028-01' }
  const atlas = createAtlas(model)
  const issues = atlas.issues.filter((i) => i.code === 'invalid-dates')
  assert.deepEqual(
    issues.map((i) => [i.id, i.severity]),
    [
      [first.id, 'warning'],
      [third.capabilities[0].capability, 'warning'],
    ],
  )
  assert.match(issues[0].message, /^Core banking exit ends at 2027-01, before its start at 2028-01/)
  assert.match(issues[1].message, /in Instant payments ends at 2028-01/)
  assert.equal(createAtlas(retail).issues.filter((i) => i.code === 'invalid-dates').length, 0)
  for (const view of views) {
    if (!support(atlas, view).ready) continue
    const svg = toSvg(draw(atlas, view, size))
    assert.doesNotMatch(svg, /\s(width|height|r|rx|ry|textLength)="(-|NaN)/, view.id)
  }
})

test('Eyes: a forest without room for each name still shows the eyes', () => {
  // 14 gaps have no programme. With no place for all names, the picture had no eyes at all.
  const svg = toSvg(scene(retail, 'eyes', { level: 3, width: 800, height: 900 }))
  assert.doesNotMatch(svg, />0 shown</)
  assert.match(svg, />Value proposition|>Value</)
})

test('Loom and Round table tell that a programme has ended', () => {
  const model = structuredClone(retail)
  const items = model.sets.programmes.items
  for (const i of items.slice(0, 3)) [i.start, i.end] = ['2023-01', '2024-06']
  const ended = items.slice(0, 3).map((i) => i.name)
  assert.ok(
    says(model, 'loom').includes(
      `3 of ${items.length} programmes have ended: ${ended[0]}, ${ended[1]} and ${ended[2]}.`,
    ),
  )
  // The table starts with a programme that has not ended, and an own choice says so.
  assert.ok(!says(model, 'table').some((t) => / has ended/.test(t)))
  assert.equal(
    says(model, 'table', { params: { programme: items[0].id } })[0],
    `${ended[0]} has ended. The table shows who had to be in the room.`,
  )
  assert.ok(!says(retail, 'loom').some((t) => / ended/.test(t)))
  for (const i of items) [i.start, i.end] = ['2023-01', '2024-06']
  assert.ok(says(model, 'loom').includes(`All ${items.length} programmes have ended.`))
  assert.match(says(model, 'table')[0], / has ended\./)
})

test('Pulse has room for the highest value of the first line, also with two groups', () => {
  const model = structuredClone(retail)
  model.roots = model.roots.slice(0, 2).map((r) => ({ ...r, children: r.children.slice(0, 1) }))
  delete model.links
  delete model.sets
  delete model.baseline
  for (const m of [model, retail])
    for (const [, d] of toSvg(scene(m, 'pulse')).matchAll(/ d="([^"]+)"/g))
      for (const [, y] of d.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g))
        assert.ok(+y >= 0, `${y} is above the picture`)
})

test('Round table: a group brings only the owners of the parts that the programme touches', () => {
  const parts = { A: ['a1', 'a2'], B: ['b1', 'b2'], C: ['c1'] }
  const owners = { One: 'a1', Two: 'a2', Three: 'b1', Four: 'b2', Five: 'c1' }
  const model = {
    roots: Object.entries(parts).map(([id, ids]) => ({
      ...{ id, name: 'Area ' + id },
      children: ids.map((p) => ({ id: p, name: 'Part ' + p })),
    })),
    links: [{ from: 'a1', to: 'b1' }],
    sets: {
      units: {
        role: 'units',
        items: Object.entries(owners).map(([name, id]) => ({ id: name, name, capabilities: [id] })),
      },
      work: { role: 'programmes', items: [{ id: 'w', name: 'Upgrade', capabilities: ['a1'] }] },
    },
  }
  for (const level of [1, 2]) {
    const said = says(model, 'table', { level }).join('\n')
    assert.match(said, /^Upgrade needs 1 unit at the table\./)
    assert.match(said, /^Three has no place at the table/m)
    assert.doesNotMatch(said, /Two|Four|Five|more than one owner/)
    const place =
      level === 1
        ? ' at level 1 outside the programme feels the change: Area B.'
        : ' outside the programme feels the change, in the group Area B.'
    assert.ok(said.includes('One capability' + place), said)
  }
})

test('A project that has ended does not solve a risk on the map', () => {
  const rows = (end) => ({
    asOf: '2026-12',
    roots: ['a', 'b'].map((id) => ({ id, name: 'Work ' + id })),
    sets: {
      risks: {
        role: 'risks',
        label: 'Risks',
        items: [{ id: 'r', name: 'Fraud', capabilities: ['a', 'b'] }],
      },
      projects: {
        role: 'programmes',
        label: 'Projects',
        items: [
          { id: 'p', name: 'Shield', start: '2023-01', end, capabilities: ['a'] },
          { id: 'q', name: 'Hub', start: '2023-01', end: '2027-06', capabilities: ['b'] },
        ],
      },
    },
  })
  const said = (end) => says(rows(end), 'map').at(-1)
  assert.equal(said('2027-01'), 'Each capability with a risk also has a project.')
  assert.match(said('2024-06'), /^1 of 2 capabilities has a risk, but no active project: Work a\.$/)
})
