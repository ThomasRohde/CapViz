import test from 'node:test'
import assert from 'node:assert/strict'
import { createAtlas, ModelError, rank, simulate } from '../dist/capviz.js'
import { wave } from '../dist/scene/wave.js'
import { json, large, tiny } from './samples.mjs'

const code = (want) => (e) => e instanceof ModelError && e.code === want

/** A model from links such as "a b 2": b stops when a is down for 2 hours. */
const net = (links, values = {}, more = {}) => {
  const list = links.map((l) => l.split(' '))
  const ids = [...new Set([...list.flatMap(([a, b]) => [a, b]), ...Object.keys(values)])]
  return {
    roots: ids.map((id) => ({ id, name: id.toUpperCase(), ...values[id] })),
    links: list.map(([from, to, delay]) => ({ from, to, delay: Number(delay) })),
    ...more,
  }
}
/** The times down of one capability, as "1-5", or "1-" when it is still down at the end. */
const down = (s, id) =>
  (s.outages.find((o) => o.id === id)?.stops ?? []).map((x) => x.from + '-' + (x.to ?? '')).join(' ')

test('a failure goes down a chain, and the chain starts again together', () => {
  const s = simulate(net(['a b 2', 'b c 3']), { fail: { id: 'a', at: 1, hours: 10 } })
  assert.deepEqual(
    ['a', 'b', 'c'].map((id) => down(s, id)),
    ['1-11', '3-11', '6-11'],
  )
  assert.deepEqual(
    s.events.map((e) => [e.hour, e.kind, e.id, e.cause.kind, e.cause.id].join(' ')),
    [
      '1 stop a fault a',
      '3 stop b supplier a',
      '6 stop c supplier b',
      '11 work a fault a',
      '11 work b supplier a',
      '11 work c supplier b',
    ],
  )
  assert.deepEqual(s.path('c'), ['a', 'b', 'c'])
  assert.deepEqual(s.path('nobody'), [])
  assert.deepEqual(s.peak, { hour: 6, down: 3 })
  assert.deepEqual(
    s.timeline.map((x) => [x.hour, x.down]),
    [
      [0, 0],
      [1, 1],
      [3, 2],
      [6, 3],
      [11, 0],
    ],
  )
  assert.equal(s.loss.total, 10 + 8 + 5)
  assert.deepEqual(s.at(4), { hour: 4, down: ['a', 'b'], restarting: [], breached: [] })
  assert.deepEqual(s.at(11).down, [])
  assert.deepEqual(s.deadlocks, [])
})

test('in a diamond, the first way stops a capability, and all its suppliers must be back', () => {
  const model = net(['a b 1', 'a c 4', 'b d 1', 'c d 1'], { c: { restart: 5 } })
  const s = simulate(model, { fail: { id: 'a', hours: 6 } })
  assert.equal(down(s, 'b'), '1-6')
  assert.equal(down(s, 'c'), '4-11')
  // B is back at 6, but C holds D down since hour 5.
  assert.equal(down(s, 'd'), '2-11')
  const [stop] = s.outages.find((o) => o.id === 'd').stops
  assert.deepEqual([stop.cause.id, stop.release.id], ['b', 'c'])
  assert.deepEqual(s.path('d'), ['a', 'b', 'd'])
})

test('a buffer saves a capability when the supplier is back in time', () => {
  const model = net(['a b 5', 'b c 0'])
  const s = simulate(model, { fail: { id: 'a', hours: 5 } })
  assert.equal(down(s, 'b'), '')
  assert.deepEqual(s.saved, [
    { id: 'b', name: 'B', supplier: { kind: 'supplier', id: 'a', name: 'A' }, from: 0, to: 5, left: 0 },
  ])
  assert.match(s.findings.map((f) => f.text).join(' '), /The buffer saves B/)
  assert.equal(down(simulate(model, { fail: { id: 'a', hours: 5.5 } }), 'c'), '5-5.5')
  // The buffer is full again after each fault, so two short faults do no harm.
  const twice = simulate(model, {
    fail: [
      { id: 'a', hours: 4 },
      { id: 'a', at: 4.5, hours: 4 },
    ],
  })
  assert.equal(down(twice, 'b'), '')
  assert.equal(down(twice, 'a'), '0-4 4.5-8.5')
  // The closest call comes first.
  const calls = simulate(net(['a b 9', 'a c 6', 'c b 1']), {
    fail: [
      { id: 'a', hours: 4 },
      { id: 'a', at: 10, hours: 5 },
    ],
  })
  assert.deepEqual(
    calls.saved.map((x) => [x.id, x.from, x.to, x.left].join(' ')),
    ['c 10 15 1', 'b 10 15 4'],
  )
  // Two faults without a break between them are one stop.
  const long = simulate(model, {
    fail: [
      { id: 'a', hours: 4 },
      { id: 'a', at: 4, hours: 4 },
    ],
  })
  assert.equal(down(long, 'a'), '0-8')
  assert.equal(down(long, 'b'), '5-8')
  // A supplier that is still down has saved nobody yet.
  assert.deepEqual(simulate(model, { fail: 'a', until: 3 }).saved, [])
})

test('a capability needs its restart time, and a new failure starts that time again', () => {
  const model = net(['a b 1', 'x b 0', 'b c 1'], { b: { restart: 4 } })
  const s = simulate(model, {
    fail: [
      { id: 'a', hours: 3 },
      { id: 'x', at: 5, hours: 1 },
    ],
  })
  const [stop] = s.outages.find((o) => o.id === 'b').stops
  assert.equal(down(s, 'b'), '1-10')
  assert.deepEqual([stop.ready, stop.release.id, stop.hours], [6, 'x', 9])
  assert.equal(down(s, 'c'), '2-10')
  assert.deepEqual(stop.tries, [{ from: 3, to: 5 }])
  assert.deepEqual(s.at(4).restarting, ['b'])
  assert.deepEqual(s.at(5).restarting, [])
  assert.deepEqual(
    s.events.filter((e) => e.id === 'b').map((e) => e.hour + ' ' + e.kind),
    ['1 stop', '3 restart', '6 restart', '10 work'],
  )
  // One number for all, and an attribute in minutes.
  assert.equal(down(simulate(model, { fail: { id: 'a', hours: 3 }, restart: 2 }), 'b'), '1-7')
  const minutes = { ...model, measures: { restart: { unit: 'minutes' } } }
  minutes.roots = model.roots.map((r) => (r.id === 'b' ? { ...r, restart: 30 } : r))
  assert.equal(down(simulate(minutes, { fail: { id: 'a', hours: 3 } }), 'b'), '1-3.5')
})

test('a loop holds itself down, and a cold start breaks it', () => {
  const model = net(['s a 1', 'a b 1', 'b c 1', 'c a 1', 'c d 2'], { b: { restart: 2 } })
  const fail = { id: 's', hours: 10 }
  const s = simulate(model, { fail, until: 50 })
  assert.equal(down(s, 's'), '0-10')
  assert.equal(down(s, 'a'), '1-')
  assert.deepEqual(s.deadlocks, [{ ids: ['a', 'b', 'c'], ring: ['a', 'b', 'c'], from: 10, waiting: ['d'] }])
  assert.match(
    s.findings[1].text,
    /^A, B and C wait for each other\. They cannot start again without help\.$/,
  )
  assert.deepEqual(
    s.events.filter((e) => e.kind === 'deadlock').map((e) => e.cause.id + ' holds ' + e.id),
    ['c holds a', 'a holds b', 'b holds c'],
  )
  const cold = simulate(model, { fail, until: 50, coldStart: 4 })
  assert.deepEqual(
    ['a', 'b', 'c', 'd'].map((id) => down(cold, id)),
    ['1-14', '2-16', '3-14', '5-14'],
  )
  assert.equal(cold.deadlocks[0].broken, 14)
  assert.deepEqual(cold.deadlocks[0].waiting, [])
  // The loop is not closed when the supplier is back in time.
  const short = simulate(model, { fail: { id: 's', hours: 2 }, until: 50 })
  assert.equal(down(short, 'a'), '1-2')
  assert.deepEqual(short.deadlocks, [])
  // A fault that lasts to the end is not a deadlock.
  assert.deepEqual(simulate(model, { fail: 's' }).deadlocks, [])
})

test('a manual procedure keeps a capability at work without its suppliers', () => {
  const model = net(['a b 1', 'b c 1'], { b: { restart: 9 } })
  const s = simulate(model, { fail: { id: 'a', hours: 20 }, manual: [{ id: 'b', at: 5 }] })
  assert.equal(down(s, 'b'), '1-5')
  assert.equal(down(s, 'c'), '2-5')
  const early = simulate(model, { fail: { id: 'a', hours: 20 }, manual: ['b'] })
  assert.deepEqual([down(early, 'b'), early.saved], ['', []])
  // It does not help against a fault of its own.
  assert.equal(down(simulate(model, { fail: { id: 'b', hours: 2 }, manual: ['b'] }), 'b'), '0-11')
})

test('when a system stops, all that stands on it stops', () => {
  const sets = {
    apps: { role: 'systems', items: [{ id: 'crm', name: 'CRM', capabilities: ['a', 'c'] }] },
    b: { items: [{ id: 'b', name: 'Supplier B', capabilities: ['c'] }] },
  }
  const model = net(['a b 2'], { c: {} }, { sets })
  const s = simulate(model, { fail: { id: 'crm', hours: 3 } })
  assert.deepEqual(
    ['a', 'b', 'c'].map((id) => down(s, id)),
    ['0-3', '2-3', '0-3'],
  )
  assert.deepEqual(s.faults, [{ id: 'apps/crm', name: 'CRM', at: 0, hours: 3, capabilities: ['a', 'c'] }])
  assert.deepEqual(s.outages[0].stops[0].cause, { kind: 'fault', id: 'apps/crm', name: 'CRM' })
  assert.match(s.findings[0].text, /^If CRM stops for 3 hours, 1 other capability stops too\.$/)
  // A capability has the shorter name. The name of the set makes the item clear.
  assert.deepEqual(simulate(model, { fail: 'b' }).faults[0].capabilities, ['b'])
  assert.deepEqual(simulate(model, { fail: 'b/b' }).faults[0].capabilities, ['c'])
  const list = rank(model, { of: 'systems', hours: 3 })
  assert.deepEqual([list[0].id, list[0].others, list[0].loss], ['apps/crm', 1, 7])
  assert.equal(rank(model, { of: 'apps' }).length, 1)
})

test('a group stands for all capabilities below it', () => {
  const s = simulate(json('retail-bank'), { fail: { id: 'payments', hours: 1 } })
  const all = createAtlas(json('retail-bank'))
    .find('payments')
    .leaves.map((l) => l.id)
  assert.deepEqual(s.faults[0].capabilities, all)
})

/** Two groups, each with three capabilities: A with a1 to a3, and B with b1 to b3. */
const two = (links, values = {}) => {
  const child = (id) => ({ id, name: id.toUpperCase(), ...values[id] })
  return {
    roots: ['a', 'b', 'c'].map((g) => ({
      id: g,
      name: g.toUpperCase(),
      children: [1, 2, 3].map((k) => child(g + k)),
    })),
    links: net(links).links,
  }
}

test('a link at a group stays one link', () => {
  const model = two(['a b 2', 'b2 c1 1'], { a2: { restart: 3 } })
  // One part of A is not all of A.
  const part = simulate(model, { fail: { id: 'a1', hours: 9 } })
  assert.deepEqual(
    part.outages.map((o) => o.id),
    ['a1'],
  )
  // All of A stops all of B. A works again when its slowest part does.
  const all = simulate(model, { fail: { id: 'a', hours: 9 } })
  assert.deepEqual(
    ['a1', 'a2', 'b1', 'b2', 'b3', 'c1'].map((id) => down(all, id)),
    ['0-9', '0-12', '2-12', '2-12', '2-12', '3-12'],
  )
  assert.deepEqual(all.outages[3].stops[0].cause, { kind: 'supplier', id: 'a', name: 'A' })
  assert.deepEqual(
    all.outages.map((o) => o.stops[0].buffer),
    [undefined, undefined, undefined, 2, 2, 2, 1],
  )
  assert.deepEqual(all.path('c1'), ['a', 'b2', 'c1'])
  // Three faults of their own also stop the group, from the minute when the last part stops.
  const one = simulate(model, { fail: ['a1', { id: 'a2', at: 1 }, { id: 'a3', at: 4, hours: 4 }] })
  assert.equal(down(one, 'b1'), '6-')
  assert.deepEqual(one.path('b1'), ['a3', 'a', 'b1'])
  // The buffer of B holds when one part of A is back in time for all.
  assert.deepEqual(
    simulate(model, { fail: { id: 'a', hours: 2 }, restart: 0 }).saved.map((x) => x.id),
    ['b1', 'b2', 'b3'],
  )
})

test('groups can wait for each other, and a link inside one group does no harm', () => {
  const model = two(['a b 1', 'b a 1', 'a a1 0', 'a1 a 1', 'b1 c1 1'])
  const s = simulate(model, { fail: { id: 'a', hours: 5 }, until: 50 })
  const [d] = s.deadlocks
  assert.deepEqual(
    [[...d.ids].sort(), d.ring, d.waiting],
    [['a1', 'a2', 'a3', 'b1', 'b2', 'b3'], ['a', 'b'], ['c1']],
  )
  assert.match(s.findings[1].text, /^A and B wait for each other\. They cannot start again without help\.$/)
  assert.equal(down(simulate(model, { fail: { id: 'a', hours: 5 }, coldStart: 2, until: 50 }), 'c1'), '2-7')
  // Alone, a link from a part to its own group stops the other parts, and all start again.
  const inside = simulate(two(['a a1 0', 'a1 a 1']), { fail: { id: 'a1', hours: 5 } })
  assert.deepEqual(
    ['a1', 'a2', 'a3'].map((id) => down(inside, id)),
    ['0-5', '1-5', '1-5'],
  )
})

test('the simulation uses all levels, also when the atlas shows only some of them', () => {
  const model = two(['a b 2', 'b2 c1 1'])
  const atlas = createAtlas(model)
  const top = atlas.with({ level: 1 })
  const s = simulate(top, { fail: { id: 'a', hours: 9 } })
  assert.equal(JSON.stringify(s), JSON.stringify(simulate(atlas, { fail: { id: 'a', hours: 9 } })))
  assert.equal(simulate(atlas.with({ focus: 'b' }), { fail: { id: 'a', hours: 9 } }).outages.length, 7)
  // The ranking lets each visible capability fail. With all levels, those are the parts, and A as one supplier.
  assert.deepEqual(
    rank(top).map((r) => [r.id, r.others]),
    [
      ['a', 4],
      ['b', 1],
      ['c', 0],
    ],
  )
  const all = rank(atlas)
  assert.deepEqual([all.length, all[0].id, all[0].others], [10, 'a', 4])
})

test('a breach is a stop that is longer than the tolerance', () => {
  const values = { a: { rto: 10 }, b: { rto: 3, importance: 5 }, c: { rto: 4, importance: 2 }, d: {} }
  const model = net(['a b 1', 'b c 2', 'c d 1'], values)
  const s = simulate(model, { fail: { id: 'a', hours: 7 } })
  assert.deepEqual(s.breaches, [{ id: 'b', name: 'B', hour: 4, tolerance: 3, hours: 6 }])
  assert.deepEqual(s.at(4).breached, [])
  assert.deepEqual(s.at(5).breached, ['b'])
  assert.ok(s.events.some((e) => e.kind === 'breach' && e.hour === 4 && e.id === 'b'))
  assert.match(
    s.findings.map((f) => f.text).join(' '),
    /1 capability is down longer than its tolerance\. It is B, after 4 hours\./,
  )
  // The loss uses the importance. A and D have none, so they count as the mean of the others.
  assert.deepEqual([s.loss.measure, s.loss.total], ['importance', 7 * 3.5 + 6 * 5 + 4 * 2 + 3 * 3.5])
  assert.equal(simulate(model, { fail: { id: 'a', hours: 7 }, measure: false }).loss.total, 20)
  assert.equal(simulate(model, { fail: { id: 'a', hours: 7 }, tolerance: 1 }).breaches.length, 4)
  assert.equal(simulate(model, { fail: { id: 'a', hours: 7 }, tolerance: 7 }).breaches.length, 0)
})

test('links without a delay get 24 hours beside links with a delay, and 1 hour alone', () => {
  const model = net(['a b 2', 'a c 2'])
  delete model.links[1].delay
  assert.equal(down(simulate(model, { fail: 'a' }), 'c'), '24-')
  assert.equal(down(simulate(model, { fail: 'a', delay: 7 }), 'c'), '7-')
  delete model.links[0].delay
  assert.equal(down(simulate(model, { fail: 'a' }), 'c'), '1-')
})

/**
 * The same rules, tested again for each capability at each hour. Slow, but simple to read. A link goes from
 * a list of capabilities, which are down together or not at all, to a list of customers.
 */
function slow(size, links, faults, restart, manual, end) {
  const since = Array(size).fill(-1),
    ready = Array(size).fill(-1)
  // The hour from which all suppliers of a link are down, until all of them work again.
  const dark = links.map(() => -1)
  const stops = Array.from({ length: size }, () => [])
  for (let t = 0; t <= end; t++) {
    const held = (i) => faults.some((f) => f.node === i && f.at <= t && t < f.at + f.hours)
    const free = (i) =>
      !held(i) &&
      (t >= manual[i] || !links.some((l, k) => l.to.includes(i) && dark[k] >= 0 && t - dark[k] >= l.delay))
    const before = [...since],
      old = [...dark]
    const look = () =>
      links.forEach((l, k) => {
        // One that did not really start again also keeps its group down.
        const same = l.from.some((i) => before[i] >= 0 && since[i] === before[i])
        if (l.from.every((i) => since[i] < 0)) dark[k] = -1
        else if (dark[k] < 0 && old[k] >= 0 && same) dark[k] = old[k]
        else if (dark[k] < 0 && l.from.every((i) => since[i] >= 0)) dark[k] = t
      })
    if (t < end) for (let i = 0; i < size; i++) if (since[i] < 0 && held(i)) since[i] = t
    for (let again = true; again; ) {
      again = false
      for (let i = 0; i < size; i++) {
        if (since[i] < 0 || !free(i)) continue
        if (ready[i] < 0) ready[i] = t
        if (t - ready[i] < restart[i] && t !== manual[i]) continue
        since[i] = ready[i] = -1
        // One that stops in this hour stops after the others start again.
        links.forEach((l, k) => l.from.every((i) => since[i] < 0 || before[i] < 0) && (dark[k] = -1))
        again = true
      }
    }
    look()
    for (let again = t < end; again; ) {
      again = false
      for (let i = 0; i < size; i++) {
        if (since[i] >= 0 || free(i)) continue
        since[i] = before[i] >= 0 ? before[i] : t
        again = true
      }
      look()
    }
    for (let i = 0; i < size; i++) {
      if (since[i] >= 0 && !free(i)) ready[i] = -1
      if (before[i] < 0 && since[i] >= 0) stops[i].push([t])
      if (before[i] >= 0 && since[i] < 0) stops[i].at(-1).push(t)
    }
  }
  return stops
}

function dice(seed) {
  let s = seed
  return (n) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff
    return (s >>> 8) % n
  }
}

/** A small random model. With `groups`, some links stand at a group of capabilities. */
function chance(seed, groups) {
  const next = dice(seed)
  const size = 2 + next(7) + (groups ? 3 : 0)
  const id = (i) => 'c' + i
  const team = Array.from({ length: size }, (_, i) => (groups ? Math.floor(i / 3) : i))
  const ends = Array.from({ length: size }, (_, i) => ({ id: id(i), of: [i] }))
  if (groups)
    for (const g of new Set(team))
      ends.push({ id: 'g' + g, of: ends.flatMap((_, i) => (team[i] === g ? [i] : [])) })
  const wide = () => ends[next(ends.length)]
  const links = Array.from({ length: next(2.4 * size) }, () => ({
    from: wide(),
    to: wide(),
    delay: next(5),
  })).filter(
    (l, i, all) => l.from !== l.to && all.findIndex((o) => o.from === l.from && o.to === l.to) === i,
  )
  const restart = Array.from({ length: size }, () => (next(2) ? next(5) : 0))
  const faults = Array.from({ length: 1 + next(3) }, () => ({ node: wide(), at: next(12), hours: next(9) }))
  const manual = restart.map(() => (next(4) ? Infinity : next(12)))
  const leaves = restart.map((r, i) => ({ id: id(i), name: id(i), restart: r }))
  const roots = groups
    ? [...new Set(team)].map((g) => ({
        id: 'g' + g,
        name: 'g' + g,
        children: leaves.filter((_, i) => team[i] === g),
      }))
    : leaves
  return {
    model: { roots, links: links.map((l) => ({ ...l, from: l.from.id, to: l.to.id })) },
    options: {
      fail: faults.map((f) => ({ ...f, id: f.node.id })),
      delay: 1,
      manual: manual.flatMap((at, i) => (at < 40 ? [{ id: id(i), at }] : [])),
    },
    want: (end) =>
      slow(
        size,
        links.map((l) => ({
          from: l.from.of,
          to: l.to.of.filter((i) => !l.from.of.includes(i)),
          delay: l.delay,
        })),
        faults.flatMap((f) => f.node.of.map((node) => ({ ...f, node }))),
        restart,
        manual,
        end,
      ),
    ids: restart.map((_, i) => id(i)),
    /** True when one end of the ring holds the next one with a link. */
    joined: (a, b) => {
      const [x, y] = [a, b].map((k) => ends.find((e) => e.id === k))
      return links.some((l) => l.from === x && y.of.some((i) => l.to.of.includes(i) && !x.of.includes(i)))
    },
  }
}

for (const groups of [false, true])
  test(
    '3000 random networks ' +
      (groups ? 'with links at groups ' : '') +
      'agree with a slow, simple simulation',
    () => {
      let loops = 0,
        many = 0,
        wide = 0
      for (let seed = 1; seed <= 3000; seed++) {
        const { model, options, want, ids, joined } = chance(seed, groups)
        const s = simulate(model, { ...options, until: 40 })
        const times = new Map(
          s.outages.map((o) => [
            o.id,
            o.stops.map((x) => (x.to === undefined ? [x.from] : [x.from, x.to])),
          ]),
        )
        const got = ids.map((id) => times.get(id) ?? [])
        assert.deepEqual(got, want(40), 'seed ' + seed)
        if (got.some((x) => x.length > 1)) many++
        if (s.outages.some((o) => o.stops[0].cause.id.startsWith('g'))) wide++
        for (const o of s.outages)
          for (const x of o.stops)
            assert.ok(x.cause.kind === 'fault' ? x.buffer === undefined : x.buffer >= 0)
        // After a long time, a capability is down only because of a loop, and the result names it.
        const long = simulate(model, { ...options, until: 1000 })
        const old = (s) =>
          s.outages.filter((o) => !o.stops.at(-1).to && o.stops.at(-1).hours > 400).map((o) => o.id)
        const named = new Set(long.deadlocks.flatMap((d) => [...d.ids, ...d.waiting]))
        assert.deepEqual(old(long).sort(), [...named].sort(), 'seed ' + seed)
        if (named.size) loops++
        for (const d of long.deadlocks) {
          assert.ok(d.ids.length > 1 && d.ids.every((x) => !d.waiting.includes(x)), 'seed ' + seed)
          d.ring.forEach((x, k) => {
            assert.ok(groups || d.ids.includes(x), 'seed ' + seed)
            assert.ok(joined(x, d.ring[(k + 1) % d.ring.length]), 'seed ' + seed + ' ' + d.ring)
          })
        }
        // With a cold start of one hour, no loop holds longer than that.
        const cold = simulate(model, { ...options, until: 1000, coldStart: 1 })
        assert.ok(
          cold.deadlocks.every((d) => (d.broken ?? 1000) <= d.from + 1),
          'seed ' + seed,
        )
        assert.ok(cold.loss.total <= long.loss.total, 'seed ' + seed)
      }
      assert.ok(loops > 100 && many > 100 && wide > 100 === groups, [loops, many, wide].join(' '))
    },
  )

test('a fault without an end reaches each capability at the time of the shock wave', () => {
  for (const name of ['retail-bank', 'city-hospital']) {
    const atlas = createAtlas(json(name))
    for (const start of atlas.leaves) {
      const { time } = wave(atlas.links, start, true)
      const s = simulate(atlas, { fail: start.id, until: Math.max(...time.values()) + 1 })
      assert.equal(s.outages.length, time.size)
      for (const o of s.outages) assert.ok(Math.abs(o.stops[0].from - time.get(atlas.find(o.id))) < 1e-9)
    }
  }
})

test('the same input gives the same result, and the model does not change', () => {
  const model = json('retail-bank')
  const before = JSON.stringify(model)
  const options = { fail: [{ id: 'iam', hours: 8 }], coldStart: 6 }
  const one = simulate(model, options),
    two = simulate(createAtlas(model), options)
  assert.equal(JSON.stringify(one), JSON.stringify(two))
  assert.equal(JSON.stringify(rank(model)), JSON.stringify(rank(model)))
  assert.equal(JSON.stringify(model), before)
})

test('the events agree with the times down', () => {
  const s = simulate(json('retail-bank'), { fail: { id: 'iam', hours: 8 }, coldStart: 6 })
  for (let i = 1; i < s.events.length; i++) assert.ok(s.events[i].hour >= s.events[i - 1].hour)
  for (const x of s.timeline) assert.equal(s.at(x.hour).down.length, x.down)
  const now = new Set()
  for (const e of s.events) {
    if (e.kind === 'stop') now.add(e.id)
    if (e.kind === 'work') assert.ok(now.delete(e.id), e.id)
  }
  assert.deepEqual([...now].sort(), s.at(s.until).down.sort())
  for (const o of s.outages) {
    const way = s.path(o.id)
    assert.ok(s.faults[0].capabilities.includes(way[0]) && way.at(-1) === o.id, o.id)
  }
  assert.ok(s.findings.length >= 2 && s.findings.length <= 5)
  for (const f of s.findings) assert.match(f.text, /^[A-Z0-9].*\.$/)
})

test('the ranking puts the worst failure first, and it is fast', () => {
  const bank = createAtlas(json('retail-bank'))
  const list = rank(bank, { hours: 8 })
  assert.equal(list.length, 87)
  list.forEach((r, i) => assert.ok(!i || r.loss <= list[i - 1].loss))
  for (const r of [list[0], list[20], list.at(-1)]) {
    const s = simulate(bank, { fail: { id: r.id, hours: 8 } })
    assert.ok(Math.abs(s.loss.total - r.loss) < 1e-6)
    assert.deepEqual(
      [
        s.outages.length - 1,
        s.peak.down,
        new Set(s.breaches.map((b) => b.id)).size,
        s.deadlocks.length > 0,
      ],
      [r.others, r.peak, r.breaches, r.deadlock],
    )
  }
  const by = rank(bank, { hours: 8, by: 'others' })
  by.forEach((r, i) => assert.ok(!i || r.others <= by[i - 1].others))

  const model = large(4)
  const ids = createAtlas(model).leaves.map((l) => l.id)
  const next = dice(7)
  while (model.links.length < 1500)
    model.links.push({ from: ids[next(ids.length)], to: ids[next(ids.length)], delay: 1 + next(48) })
  const atlas = createAtlas(model)
  const start = performance.now()
  assert.equal(rank(atlas).length, 348)
  const time = performance.now() - start
  assert.ok(time < 1000, 'The ranking needs ' + time.toFixed(0) + ' ms')
})

test('the ranking says the same as one simulation of each failure', () => {
  // The ranking takes capabilities that always stop together as one. Many of them have the same links here.
  for (let seed = 1; seed <= 250; seed++) {
    const next = dice(seed)
    const roots = Array.from({ length: 2 + next(5) }, (_, g) => ({
      id: 'g' + g,
      name: 'g' + g,
      children: Array.from({ length: 1 + next(4) }, (_, k) => ({
        id: 'g' + g + k,
        name: 'g' + g + k,
        restart: next(3) ? 2 : next(5),
        importance: 1 + next(5),
        ...(next(3) ? { tolerance: next(12) } : {}),
      })),
    }))
    const leaves = roots.flatMap((g) => g.children.map((c) => c.id))
    const end = () => (next(4) ? 'g' + next(roots.length) : leaves[next(leaves.length)])
    const links = Array.from({ length: next(3 * roots.length) }, () => ({
      from: end(),
      to: end(),
      delay: next(5),
    }))
    const items = ['s', 't'].map((id) => ({ id, name: id, capabilities: leaves.filter(() => !next(3)) }))
    const sets = { systems: { role: 'systems', items: items.filter((i) => i.capabilities.length) } }
    const atlas = createAtlas({ roots, links, sets })
    const options = { until: 60, ...(next(3) ? { coldStart: next(4) } : {}) }
    if (!next(4)) options.manual = [{ id: end(), at: next(9) }]
    const lists = [
      rank(atlas, { ...options, hours: 6 }),
      rank(atlas.with({ level: 1 }), { ...options, hours: 6 }),
      rank(atlas, { ...options, hours: 6, of: 'systems' }),
    ]
    for (const r of lists.flat()) {
      const s = simulate(atlas, { ...options, fail: { id: r.id, hours: 6 } })
      const { capabilities } = s.faults[0]
      assert.ok(Math.abs(s.loss.total - r.loss) < 1e-6, 'seed ' + seed + ' ' + r.id)
      assert.deepEqual(
        [r.others, r.peak, r.breaches, r.deadlock],
        [
          s.outages.length - capabilities.length,
          s.peak.down,
          new Set(s.breaches.map((b) => b.id)).size,
          s.deadlocks.some((d) => d.broken === undefined),
        ],
        'seed ' + seed + ' ' + r.id,
      )
    }
  }
})

test('one run on 3,000 capabilities is fast enough for a slider, and the full ranking too', () => {
  const next = dice(3)
  const ids = Array.from({ length: 375 }, (_, g) => 'g' + g)
  const roots = ids.map((id) => ({
    id,
    name: id,
    children: Array.from({ length: 8 }, (_, k) => ({
      id: id + '.' + k,
      name: id + '.' + k,
      restart: next(5),
    })),
  }))
  const links = Array.from({ length: 900 }, () => ({
    from: ids[next(375)],
    to: ids[next(375)],
    delay: 1 + next(48),
  }))
  const atlas = createAtlas({ roots, links })
  const options = { hours: 24, coldStart: 4, until: 72 }
  const time = (work) => {
    const start = performance.now()
    const result = work()
    return [performance.now() - start, result]
  }
  const [all, list] = time(() => rank(atlas, options))
  assert.ok(list.length > 3300 && list[0].others >= 300, list.length + ' ' + list[0].others)
  const [one] = time(() => simulate(atlas, { ...options, fail: { id: list[0].id, hours: 24 } }))
  assert.ok(one < 100, 'One run needs ' + one.toFixed(0) + ' ms')
  assert.ok(all < 3000, 'The ranking needs ' + all.toFixed(0) + ' ms')
})

test('the simulation always ends, also when a failure goes round a loop', () => {
  // The failure of A goes round for ever, because each one is back before it comes again.
  const s = simulate(
    net(['a b 3', 'b c 3', 'c a 3'], { a: { restart: 3 }, b: { restart: 3 }, c: { restart: 3 } }),
    {
      fail: { id: 'a', hours: 0.5 },
      until: 1000,
    },
  )
  assert.ok(s.outages.every((o) => o.stops.length > 100))
  assert.deepEqual(s.deadlocks, [])
})

test('a model without links, without a fault, or without capabilities', () => {
  const alone = simulate([{ id: 'a', name: 'A' }], { fail: { id: 'a', hours: 2 } })
  assert.deepEqual(
    alone.findings.map((f) => f.text),
    ['If A stops for 2 hours, no other capability stops.', 'A is down for 2 hours.'],
  )
  const calm = simulate(tiny, { fail: [] })
  assert.deepEqual([calm.outages, calm.peak, calm.findings.length], [[], { hour: 0, down: 0 }, 1])
  assert.throws(() => simulate({ roots: [] }, { fail: 'a' }), code('empty-model'))
  assert.throws(() => rank({ roots: [] }), code('empty-model'))
})

test('a wrong option gives a clear error', () => {
  const model = net(['a b 1'], { a: { owner: 'Ann' } })
  assert.throws(
    () => simulate(model, { fail: 'z' }),
    (e) => code('unknown-capability')(e) && /z/.test(e.message),
  )
  assert.throws(() => simulate(model, { fail: [null] }), code('unknown-capability'))
  assert.throws(() => simulate(model, { fail: 'a', manual: ['z'] }), code('unknown-capability'))
  assert.throws(() => simulate(model, {}), code('missing-failure'))
  assert.throws(() => simulate(model, { fail: { id: 'a', hours: -1 } }), code('invalid-time'))
  assert.throws(() => simulate(model, { fail: { id: 'a', at: NaN } }), code('invalid-time'))
  assert.throws(() => simulate(model, { fail: 'a', until: 1e12 }), code('invalid-time'))
  assert.throws(() => simulate(model, { fail: 'a', restart: 'nothing' }), code('unknown-measure'))
  assert.throws(() => simulate(model, { fail: 'a', restart: 'owner' }), code('wrong-type'))
  assert.throws(() => rank(model, { of: 'systems' }), code('unknown-set'))
})
