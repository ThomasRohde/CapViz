import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createAtlas, draw, rank, simulate, toSvg } from '../dist/capviz.js'

// The words of Outage, Shock wave and Compass, against answers that these tests compute from the raw model.
const read = (name) => JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url), 'utf8'))
const raw = read('universal-bank')
const bank = createAtlas(raw)
const size = { width: 1200, height: 800 }
const findings = (atlas, view, params) => draw(atlas, view, { ...size, params }).findings.map((f) => f.text)
const texts = (atlas, view, params) =>
  toSvg(draw(atlas, view, { ...size, params }))
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const n = (value) => value.toLocaleString('en-GB')
const inside = (id, part) => id === part || id.startsWith(part + '.')

// All links of the bank stand at level 3. What is below has the times of its level 3.
const lowest = []
;(function visit(list) {
  for (const x of list) x.children?.length ? visit(x.children) : lowest.push(x.id)
})(raw.roots)
const cut = (id, level) => id.split('.').slice(0, level).join('.')

/** The shortest time from a start to each capability at the lowest level, over the raw links. */
function times(start) {
  const at = new Map()
  const units = new Set(lowest.map((id) => cut(id, 3)))
  for (const u of units) at.set(u, inside(u, start) ? 0 : Infinity)
  for (let more = true; more; ) {
    more = false
    for (const { from, to, delay } of raw.links)
      if (at.get(from) + delay < at.get(to)) {
        at.set(to, at.get(from) + delay)
        more = true
      }
  }
  return at
}
/** How many at a level feel a failure until an hour, without the start. In a part, only those inside. */
function feel(start, level, hour, part) {
  const at = times(start)
  const hit = lowest.filter(
    (id) => at.get(cut(id, 3)) <= hour && !inside(id, start) && (!part || inside(id, part)),
  )
  return new Set(hit.map((id) => (level ? cut(id, level) : id))).size
}

test('all links of the sample bank stand at level 3 and have a delay', () => {
  for (const l of raw.links) {
    assert.equal(l.from.split('.').length, 3)
    assert.equal(l.to.split('.').length, 3)
    assert.equal(typeof l.delay, 'number')
  }
  assert.equal(lowest.length, 2230)
})

test('Outage in an opened part counts in the full model, and says how many are inside', () => {
  const params = { capability: '11.5.1', hours: 8 }
  const s = simulate(raw, { fail: { id: '11.5.1', hours: 8 }, coldStart: 4 })
  const others = s.outages.map((o) => o.id).filter((id) => !inside(id, '11.5.1'))
  const own = others.filter((id) => inside(id, '11'))
  const down = s.at(s.peak.hour).down
  const [part, full] = [bank.with({ focus: '11' }), bank].map((a) => ({
    says: findings(a, 'outage', params),
    shows: texts(a, 'outage', params),
  }))
  const first = `If Identity and access stops for 8 hours, ${n(others.length)} other capabilities at the lowest level stop too.`
  assert.equal(full.says[0], first)
  assert.equal(part.says[0], `${first} ${own.length} of them are in Technology and data.`)
  // The number beside the profile is the same one in both pictures.
  for (const { shows } of [part, full]) {
    assert.ok(shows.includes(n(down.length)))
    assert.match(shows, /of 2,230 at the lowest level are down/)
    for (const [, a, b] of shows.matchAll(/([\d,]+) of ([\d,]+)/g))
      assert.ok(+a.replace(/,/g, '') <= +b.replace(/,/g, ''), `${a} of ${b}`)
  }
  const near = down.filter((id) => inside(id, '11')).length
  assert.match(part.shows, new RegExp(`${near} of 219 in Technology and data`))
  const outside = s.outages.filter((o) => !inside(o.id, '11')).length
  assert.match(part.shows, new RegExp(`${n(outside)} more at the lowest level stop outside this part`))
  // The other sentences do not change when a reader opens a part.
  assert.deepEqual(part.says.slice(2), full.says.slice(2))
})

test('the rank of a failure is the one in the full model, at the level of the failures', () => {
  const place = (list, id) => list.findIndex((r) => r.id === id) + 1
  // The order is the hours down in all, so the place does not depend on the importance of a capability.
  const o = { hours: 8, coldStart: 4, by: 'hours' }
  const three = rank(bank.with({ level: 3 }), o)
  const ofPart = three.filter((r) => inside(r.id, '11'))
  const params = { capability: '11.5.1', hours: 8 }
  const text = `By the hours down in all, it is number ${place(three, '11.5.1')} of 405 failures of the same length at level 3`
  assert.equal(findings(bank, 'outage', params)[1], text + '.')
  assert.equal(
    findings(bank.with({ focus: '11' }), 'outage', params)[1],
    `${text}, and number ${place(ofPart, '11.5.1')} of ${ofPart.length} in Technology and data.`,
  )
  // One level higher, the failures are those of level 2.
  const two = rank(bank.with({ level: 2 }), o)
  assert.match(
    findings(bank.with({ focus: '11', level: 1 }), 'outage', { capability: '11.5' })[1],
    new RegExp(
      `^By the hours down in all, it is number ${place(two, '11.5')} of 90 failures of the same length at level 2, and `,
    ),
  )
  // The worst one of a part is not the worst one of the model.
  const [worst] = three.filter((r) => inside(r.id, '2'))
  assert.equal(
    findings(bank.with({ focus: '2' }), 'outage')[1],
    `By the hours down in all, it is number ${place(three, worst.id)} of 405 failures of the same length at level 3, and the worst of 34 in Product management.`,
  )
})

test('Shock wave gives the full number first at each level, and then the one inside the part', () => {
  const of = (id, level, part) => [1, 24].map((hour) => feel(id, level, hour, part))
  // The answer of the audit: 21 and 150 in the full bank, 3 and 14 in Technology and data.
  assert.deepEqual(of('11.5.1', 3), [21, 150])
  assert.deepEqual(of('11.5.1', 3, '11'), [3, 14])
  for (const [id, name, level] of [
    ['11', 'Technology', 1],
    ['11.5', 'Cyber security', 2],
    ['11.5.1', 'Identity and access', 3],
  ]) {
    const [soon, late] = of(id, level),
      [low, lower] = of(id)
    const all = findings(bank.with({ level }), 'shockwave', { capability: id })
    const first = `If ${name} stops, ${soon} capabilities at level ${level} feel it in 1 hour and ${late} in 1 day.`
    const second = `At the lowest level, ${n(low)} of 2,230 capabilities feel it in 1 hour and ${n(lower)} in 1 day.`
    assert.equal(all[0], first)
    assert.ok(all[1].startsWith(second), all[1])
    if (level === 1) continue
    const part = findings(bank.with({ focus: '11', level: level - 1 }), 'shockwave', { capability: id })
    const [a, b] = of(id, level, '11'),
      [c, d] = of(id, 0, '11')
    const own = (text, x, y) =>
      text
        .replace(' in 1 hour', ` in 1 hour (${x} in Technology and data)`)
        .replace(' in 1 day', ` in 1 day (${y} in Technology and data)`)
    assert.equal(part[0], own(first, a, b))
    assert.ok(part[1].startsWith(own(second, c, d)), part[1])
  }
})

test('the numbers beside the rings are those of the full model and of the part', () => {
  const shows = texts(bank.with({ focus: '11' }), 'shockwave', { capability: '11.5.1' })
  const hours = [1, 4, 24, 168]
  const rows = hours.map((h) => [feel('11.5.1', 3, h), feel('11.5.1', 3, h, '11')])
  assert.match(shows, /Full model This part/)
  for (const v of rows.flat()) assert.match(shows, new RegExp(` ${v} `))
  const [all, own] = rows[3]
  assert.match(shows, new RegExp(` ${all} capabilities at level 3 feel it in 1 week, ${own} of them in`))
})

test('the first ones to feel a failure are the first ones of the full model', () => {
  const at = times('11.5.1')
  at.delete('11.5.1')
  const least = Math.min(...at.values())
  const first = [...at].filter(([, t]) => t === least).map(([id]) => bank.find(id).short)
  const part = findings(bank.with({ focus: '11' }), 'shockwave', { capability: '11.5.1' })
  const text = part.find((t) => t.startsWith('The first to feel it'))
  assert.equal(first.length, 7)
  assert.match(text, /and 4 more, all at the same time\.$/)
  for (const name of /: (.+) and 4 more/.exec(text)[1].split(', ')) assert.ok(first.includes(name), name)
  assert.ok(findings(bank.with({ level: 3 }), 'shockwave', { capability: '11.5.1' }).includes(text))
  // Inside the part, others are the first ones, and the sentence says that it is about the part.
  const own = [...at].filter(([id]) => inside(id, '11')).sort((a, b) => a[1] - b[1])
  const inPart = part.find((t) => t.startsWith('The first in Technology and data: '))
  for (const [id] of own.slice(0, 4)) assert.ok(inPart.includes(bank.find(id).short), inPart)
})

/** Two groups of five. A stop of `a0` goes to `a1` and `b0`, and from there to `b1`. */
function small(values, delay = 1) {
  const list = (group) =>
    Array.from({ length: 5 }, (_, i) => ({
      id: group + i,
      name: `Part ${group}${i}`,
      ...values(group + i),
    }))
  return {
    roots: ['a', 'b'].map((id) => ({ id, name: 'Group ' + id, children: list(id) })),
    measures: { tolerance: { role: 'tolerance' }, restart: { role: 'restart' } },
    links: [
      { from: 'a0', to: 'a1', delay: 1 },
      { from: 'a0', to: 'b0', delay },
      { from: 'b0', to: 'b1', delay: 1 },
    ],
  }
}
const stop = (hours) => ({ capability: 'a0', hours })

test('a capability without a tolerance is not in time', () => {
  const some = small((id) => ({ restart: 1, ...(id === 'a0' || id === 'a3' ? { tolerance: 4 } : {}) }))
  const says = (model, hours) => findings(createAtlas(model), 'outage', stop(hours)).join(' ')
  // Down for 9 hours with a tolerance of 4. The other three that stop have none.
  assert.match(
    says(some, 8),
    /1 capability is down longer than its tolerance\. It is Part a0, after 4 hours\. 3 of the 4 that stop have no tolerance\./,
  )
  assert.match(
    says(some, 2),
    /No capability with a tolerance is down longer than it\. 3 of the 4 that stop have no tolerance\./,
  )
  // With all values, the sentence is the short one.
  const all = small(() => ({ restart: 1, tolerance: 12 }))
  assert.match(says(all, 2), /No capability is down longer than its tolerance\./)
  assert.doesNotMatch(says(all, 2), /no tolerance|no restart|no delay/)
  // Nobody that stops has a value.
  const none = small((id) => ({ restart: 1, ...(id === 'a3' ? { tolerance: 4 } : {}) }))
  assert.match(says(none, 2), /The model has no tolerance for what stops\./)
  assert.doesNotMatch(says(none, 2), /down longer than/)
})

test('the sentences say what the model does not know about the time', () => {
  const some = small((id) => ({ tolerance: 9, ...(id === 'a0' ? { restart: 1 } : {}) }), undefined)
  some.links[1] = { from: 'a0', to: 'b0' }
  const outage = findings(createAtlas(some), 'outage', stop(30))
  assert.equal(
    outage.at(-1),
    '1 of 3 links has no delay, so it counts as 1 day. 3 of the 4 that stop have no restart time, so they start at once.',
  )
  const wave = findings(createAtlas(some), 'shockwave', { capability: 'a0' })
  assert.equal(wave.at(-1), '1 of 3 links has no delay, so it counts as 1 day.')
  for (const l of some.links) delete l.delay
  assert.match(
    findings(createAtlas(some), 'outage', stop(8)).at(-1),
    /^No link has a delay, so each one counts as 1 hour\./,
  )
  // Without a delay, the rings are steps and not hours, so there is no guess.
  assert.doesNotMatch(findings(createAtlas(some), 'shockwave', { capability: 'a0' }).join(' '), /delay/)
})

test('a part without a value keeps the hours of the full model', () => {
  // Only the first group has restart times and tolerances.
  const model = small((id) => (id[0] === 'a' ? { restart: 3, tolerance: 2 } : {}))
  model.links.push({ from: 'b0', to: 'a4', delay: 1 })
  const atlas = createAtlas(model)
  const params = { capability: 'b0', hours: 8 }
  const full = findings(atlas, 'outage', params)
  const part = findings(atlas.with({ focus: 'b' }), 'outage', params)
  assert.match(full.join(' '), /1 capability is down longer than its tolerance\. It is Part a4/)
  assert.equal(part[0], full[0] + ' 1 of them is in Group b.')
  assert.deepEqual(part.slice(2), full.slice(2))
})

test('failures and breaches with the same number are named together', () => {
  // Three failures stop nothing else in the first group, and the first one of the model is alone.
  const model = small(() => ({ restart: 1, tolerance: 3 }))
  const atlas = createAtlas(model)
  assert.match(findings(atlas, 'outage', stop(8))[1], /, it is the worst of 10 failures/)
  // a1 and b0 stop one hour later, and all have the same tolerance.
  assert.match(
    findings(atlas, 'outage', stop(8))[2],
    /^4 capabilities are down longer than their tolerance\. The first one is Part a0, after 3 hours\.$/,
  )
  model.links = [
    { from: 'a0', to: 'a1', delay: 0 },
    { from: 'b0', to: 'b1', delay: 0 },
  ]
  const twins = createAtlas(model)
  assert.match(findings(twins, 'outage', stop(8))[1], /, it is one of the 2 worst of 10 failures/)
  assert.match(
    findings(twins, 'outage', stop(8))[2],
    /The first ones are Part a0 and Part a1, after 3 hours\.$/,
  )
  // Both groups have one worst failure, and b0 is the worst one of its group.
  assert.equal(
    findings(twins.with({ focus: 'b' }), 'outage', { capability: 'b2', hours: 8 })[1],
    'By the hours down in all, it is number 3 of 10 failures of the same length, and number 2 of 5 in Group b.',
  )
})

test('a failure goes through a link between two large groups, so the picture does not say that it is missing', () => {
  const part = bank.with({ focus: '9.4' })
  assert.ok(part.broad.length)
  for (const view of ['outage', 'shockwave'])
    assert.doesNotMatch(findings(part, view, { capability: '9.4.1' }).join(' '), /not here/)
  // All six parts of Fraud investigation feel it after four hours, over one link of the model.
  assert.match(
    findings(part, 'shockwave', { capability: '9.4.1' })[0],
    /and 6 in 1 day\. All of them are in Fraud prevention\.$/,
  )
})

test('the picture says "no end without help" only when nobody helps', () => {
  const at = (help) => texts(bank, 'outage', { capability: '11.5.1', hours: 8, help })
  assert.match(at('4'), /After the repair: some are still down after 7 days/)
  assert.doesNotMatch(at('4'), /no end without help/)
  assert.match(at(''), /After the repair: no end without help/)
})

test('Compass names all parts that most others need', () => {
  const two = bank.with({ level: 2 })
  let ties = 0
  for (const { id } of two.leaves) {
    const users = new Map()
    for (const l of raw.links)
      if (inside(l.from, id) && !inside(l.to, id))
        users.set(l.from, (users.get(l.from) ?? new Set()).add(cut(l.to, 2)))
    const most = Math.max(0, ...[...users.values()].map((u) => u.size))
    const top = [...users].filter(([, u]) => u.size === most).map(([part]) => bank.find(part).short)
    const text = findings(two, 'compass', { capability: id }).find((t) => / parts? /.test(t))
    if (most < 2 || !text) continue
    for (const name of top.slice(0, 3)) assert.ok(text.includes(name), `${name}: ${text}`)
    assert.equal(/ parts (that|[A-Z])/.test(text), top.length > 1, text)
    if (top.length > 1) ties++
  }
  assert.ok(ties > 0)
})

test('a small model with all its values has the same sentences as before', () => {
  const retail = createAtlas(read('retail-bank'))
  assert.deepEqual(findings(retail, 'outage'), [
    'If Technology operations stops for 8 hours, 28 other capabilities stop too.',
    'By the hours down in all, it is the worst of 87 failures of the same length.',
    'Technology operations and Identity and access wait for each other. A cold start brings them back after 12 hours.',
    '12 capabilities are down longer than their tolerance. The first one is Identity and access, after 3 hours.',
    'The repair is ready after 8 hours. All capabilities work again after 32.5 hours.',
  ])
  assert.deepEqual(findings(retail, 'shockwave'), [
    'If Technology operations stops, 4 capabilities feel it in 1 hour and 26 in 1 day.',
    'The first to feel it: Customer requests, Payment processing, Trade processing and Identity and access.',
  ])
})

test('a part of a capability with links has the failure of that capability, and a sentence says so', () => {
  const why =
    'The model gives the links of Identity and access, and not those of its part Identity and access architecture. ' +
    'So this picture shows a stop of all of Identity and access.'
  for (const view of ['shockwave', 'outage'])
    for (const focus of ['11.5', '11.5.1']) {
      const of = (capability) =>
        draw(bank.with({ focus }), view, { params: { capability } }).findings.map((f) => f.text)
      const [first, ...rest] = of('11.5.1.1')
      assert.equal(first, why, view + ' ' + focus)
      // In the opened part around it, the picture is the one of the capability with the links.
      if (focus === '11.5') assert.deepEqual(rest, of('11.5.1'))
      assert.doesNotMatch(rest.join(' '), /No other capability|no other capability/)
    }
  // The simulation keeps to the part, and does not say that nothing else stops.
  const alone = simulate(bank, { fail: { id: '11.5.1.1' } }).findings[0].text
  assert.match(alone, /the model does not tell what else stops\. It has the links of Identity and access/)
  // Each capability that supplies others has links of its own, or a part or a capability above it has them.
  const retail = createAtlas(read('retail-bank'))
  for (const l of retail.leaves) {
    const { neededBy } = retail.partners(l)
    assert.equal(retail.supplier(l), neededBy.size ? l : undefined, l.name)
  }
})
