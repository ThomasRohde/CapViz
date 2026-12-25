import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  applyEdits,
  applyPlan,
  createAtlas,
  fromTable,
  matchModels,
  nextBase,
  parseTable,
  planUpdate,
  sameNames,
  withIds,
  withNeeds,
} from '../dist/capviz.js'

const read = (file) => withIds(JSON.parse(readFileSync('models/' + file, 'utf8')))
const samples = readdirSync('models').filter((f) => f.endsWith('.json'))
const freeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    Object.values(o).forEach(freeze)
  }
  return o
}

/** The same seed gives the same numbers. */
const dice = (seed) => {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    under: (n) => Math.floor(next() * n),
    pick: (list) => list[Math.floor(next() * list.length)],
  }
}

const walk = (model, visit) => {
  const go = (n, parent, path) => {
    visit(n, parent, [...path, n.name])
    n.children?.forEach((c) => go(c, n, [...path, n.name]))
  }
  model.roots.forEach((r) => go(r, null, []))
}
const all = (model) => {
  const list = []
  walk(model, (n, parent, path) => list.push({ n, parent, path }))
  return list
}
const names = (model) => all(model).map(({ path }) => path.join(' / '))
const find = (model, id) => all(model).find(({ n }) => n.id === id)?.n

/** All that a model says, without its ids. */
function says(model) {
  const where = new Map()
  const seen = new Map()
  walk(model, (n, _, path) => {
    const p = path.join(' / ')
    const i = (seen.get(p) ?? 0) + 1
    seen.set(p, i)
    where.set(n.id, p + (i > 1 ? ' #' + i : ''))
  })
  const clean = (o) =>
    Object.fromEntries(
      Object.entries(o)
        .filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length))
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    )
  const node = ({ id: _, children, ...rest }) => ({ ...clean(rest), children: (children ?? []).map(node) })
  return {
    tree: model.roots.map(node),
    links: (model.links ?? [])
      .filter((l) => where.has(l.from) && where.has(l.to))
      .map((l) => JSON.stringify(clean({ ...l, from: where.get(l.from), to: where.get(l.to) })))
      .sort(),
    sets: Object.fromEntries(
      Object.entries(model.sets ?? {}).map(([id, { items, ...set }]) => [
        id,
        {
          ...clean(set),
          items: items
            .filter((i) => i.capabilities?.length)
            .map(({ id: _, capabilities, ...item }) => {
              const steps = capabilities.map((c) =>
                typeof c === 'string' ? where.get(c) : clean({ ...c, capability: where.get(c.capability) }),
              )
              return JSON.stringify(
                clean({ ...item, steps: set.role === 'journeys' ? steps : steps.sort() }),
              )
            })
            .sort(),
        },
      ]),
    ),
    measures: clean(model.measures ?? {}),
  }
}

/** Random changes, as a person makes them in a file. */
function change(model, seed, times) {
  const d = dice(seed)
  let m = model
  const words = ['Digital', 'Partner', 'Global', 'Local', 'Smart', 'Shared', 'Green', 'Urgent']
  for (let i = 0; i < times; i++) {
    const list = all(m)
    const { n, parent } = d.pick(list)
    const other = d.pick(list).n
    const number = Object.keys(n).filter((k) => typeof n[k] === 'number')
    const sets = Object.entries(m.sets ?? {}).filter(([, s]) => s.items.length)
    const kinds = {
      add: () => [
        {
          do: 'add',
          capability: {
            name: d.pick(words) + ' ' + n.name.toLowerCase() + ' ' + i,
            maturity: 1 + d.under(5),
            ...(d.next() < 0.3 && {
              children: [{ name: 'Part ' + i }, { name: 'Other part ' + i, spend: 2 }],
            }),
          },
          parent: n.id,
          at: d.under(4),
        },
      ],
      top: () => [{ do: 'add', capability: { name: d.pick(words) + ' domain ' + i }, at: d.under(3) }],
      remove: () => (list.length > 12 && !(n.children?.length > 4) ? [{ do: 'remove', id: n.id }] : []),
      rename: () => [
        {
          do: 'set',
          id: n.id,
          values: { name: n.name + d.pick([' and control', ' services', 's', ' (new)']) },
        },
      ],
      name: () => [{ do: 'set', id: n.id, values: { name: d.pick(words) + ' thing ' + i } }],
      move: () => [{ do: 'move', id: n.id, parent: d.next() < 0.1 ? null : other.id, at: d.under(5) }],
      order: () => [{ do: 'move', id: n.id, parent: parent?.id ?? null, at: d.under(6) }],
      value: () =>
        number.length ? [{ do: 'set', id: n.id, values: { [d.pick(number)]: 1 + d.under(9) / 2 } }] : [],
      clear: () => (number.length ? [{ do: 'set', id: n.id, values: { [d.pick(number)]: null } }] : []),
      text: () => [
        { do: 'set', id: n.id, values: { description: 'About ' + i, status: d.pick(['Open', 'Closed']) } },
      ],
      column: () => [
        { do: 'measure', id: 'heat', values: { label: 'Heat', unit: 'degrees' } },
        { do: 'set', id: n.id, values: { heat: i } },
      ],
      list: () => {
        const own = m.sets?.units
        return own
          ? [
              {
                do: 'list',
                set: 'units',
                id: n.id,
                names: [d.pick([...own.items.map((x) => x.name), 'Unit ' + d.under(3)])],
              },
            ]
          : []
      },
      item: () => {
        if (!sets.length) return []
        const [id, s] = d.pick(sets)
        const item = d.pick(s.items)
        const what = d.under(4)
        if (what === 0)
          return [{ do: 'item', set: id, item: item.id, values: { name: item.name + ' ' + i } }]
        if (what === 1) return [{ do: 'item', set: id, item: item.id, values: null }]
        if (what === 2)
          return [
            {
              do: 'item',
              set: id,
              item: item.id,
              values: {
                capabilities: [...(item.capabilities ?? []).slice(1), n.id].filter(
                  (c, x, a) => a.findIndex((y) => (y.capability ?? y) === (c.capability ?? c)) === x,
                ),
              },
            },
          ]
        return [
          {
            do: 'define',
            set: id,
            values: {
              items: [...s.items, { id: 'new-' + i, name: 'New ' + i, note: 'x', capabilities: [n.id] }],
            },
          },
        ]
      },
      link: () =>
        n !== other ? [{ do: 'link', from: n.id, to: other.id, values: { delay: d.under(9) } }] : [],
      unlink: () =>
        m.links?.length ? [{ do: 'unlink', ...(({ from, to }) => ({ from, to }))(d.pick(m.links)) }] : [],
    }
    try {
      m = applyEdits(m, d.pick(Object.values(kinds))())
    } catch (error) {
      // Some of them are not possible, such as a move into itself.
      if (error.name !== 'ModelError') throw error
    }
  }
  return m
}

/** The same model with other ids: from the places, from the names, or with codes. */
function coded(model, kind) {
  const to = new Map()
  const used = new Set()
  let i = 0
  const visit = (n, path) => {
    let id =
      kind === 'place'
        ? path
        : kind === 'code'
          ? 'C-' + String((i++ * 7919) % 100000).padStart(5, '0')
          : n.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    for (let k = 2; used.has(id); k++) id = id.replace(/~\d+$/, '') + '~' + k
    used.add(id)
    to.set(n.id, id)
    return {
      ...n,
      id,
      ...(n.children && { children: n.children.map((c, x) => visit(c, path + '.' + (x + 1))) }),
    }
  }
  const roots = model.roots.map((r, x) => visit(r, String(x + 1)))
  const at = (id) => to.get(id) ?? id
  return {
    ...model,
    roots,
    ...(model.links && { links: model.links.map((l) => ({ ...l, from: at(l.from), to: at(l.to) })) }),
    ...(model.sets && {
      sets: Object.fromEntries(
        Object.entries(model.sets).map(([k, s]) => [
          k,
          {
            ...s,
            items: s.items.map((it) => ({
              ...it,
              ...(it.capabilities && {
                capabilities: it.capabilities.map((c) =>
                  typeof c === 'string' ? at(c) : { ...c, capability: at(c.capability) },
                ),
              }),
            })),
          },
        ]),
      ),
    }),
  }
}
/** Two models that say the same. A failure shows only the first line that is not the same. */
const same = (a, b, message) => {
  const x = JSON.stringify(says(a), null, 1).split('\n'),
    y = JSON.stringify(says(b), null, 1).split('\n')
  const at = x.findIndex((line, i) => line !== y[i])
  if (at >= 0 || x.length !== y.length)
    assert.fail(
      message +
        ', line ' +
        at +
        '\n' +
        x.slice(at - 3, at + 2).join('\n') +
        '\n--- the file:\n' +
        y.slice(at - 3, at + 2).join('\n'),
    )
}

test('all changes give the file, no change gives the model, and one change is possible alone', () => {
  for (const file of samples) {
    const mine = freeze(read(file))
    const large = all(mine).length > 1000
    for (let seed = 1; seed <= (large ? 2 : 12); seed++) {
      const theirs = freeze(change(mine, seed * 101, large ? 400 : 5 + seed * 2))
      const about = file + ' ' + seed
      const plan = planUpdate(mine, theirs)
      const keys = plan.changes.map((c) => c.key)
      assert.equal(new Set(keys).size, keys.length, about + ': two changes have the same key')
      assert.deepEqual(JSON.parse(JSON.stringify(plan.changes)).length, keys.length)
      same(applyPlan(mine, plan, 'all'), theirs, about)
      assert.deepEqual(applyPlan(mine, plan, []), mine, about)
      const kept = new Set(all(mine).map(({ n }) => n.id))
      for (const { n } of all(applyPlan(mine, plan, 'all'))) kept.delete(n.id)
      assert.deepEqual(
        [...kept].sort(),
        plan.changes
          .filter((c) => c.kind === 'removed')
          .map((c) => c.id)
          .sort(),
      )
      const d = dice(seed)
      for (let i = 0; i < (large ? 5 : 12) && plan.changes.length; i++) {
        const one = d.pick(plan.changes)
        const next = applyPlan(mine, plan, [one.key])
        createAtlas(next)
        if (!one.needs.length) {
          assert.ok(next !== mine)
          createAtlas(applyEdits(mine, one.edits))
        }
        // Some of them together, too.
        const some = keys.filter(() => d.next() < 0.5)
        createAtlas(applyPlan(mine, plan, some))
        const take = withNeeds(mine, plan, some)
        for (const c of plan.changes)
          if (take.has(c.key)) for (const k of c.needs) assert.ok(take.has(k), k)
      }
      // The same file again has nothing new.
      const done = applyPlan(mine, plan, 'all')
      const choices = new Map(keys.map((k) => [k, true]))
      assert.deepEqual(
        planUpdate(done, theirs, { base: nextBase(mine, plan, choices), codes: plan.codes }).changes,
        [],
        about,
      )
    }
  }
})

test('all changes give the file, also when the file has other ids', () => {
  for (const file of samples) {
    if (file === 'universal-bank.json') continue
    for (const kind of ['place', 'name', 'code'])
      for (let seed = 1; seed <= 8; seed++) {
        const mine = seed % 2 ? read(file) : coded(read(file), kind)
        const theirs = coded(change(mine, seed * 77, 4 + seed * 2), kind)
        const plan = planUpdate(mine, theirs)
        same(applyPlan(mine, plan, 'all'), theirs, [file, kind, seed].join(' '))
      }
  }
})

test('with the last file, the changes of the person stay and those of the file come in', () => {
  for (const file of samples) {
    // With codes, both sides agree on which capability is which.
    const base = freeze(coded(read(file), 'code'))
    const large = all(base).length > 1000
    for (let seed = 1; seed <= (large ? 2 : 15); seed++) {
      const about = file + ' ' + seed
      const mine = freeze(change(base, seed * 13, large ? 200 : 4 + seed))
      const theirs = freeze(change(base, seed * 7919, large ? 200 : 4 + seed))
      const plan = planUpdate(mine, theirs, { base })
      assert.ok(plan.based)
      const next = applyPlan(mine, plan)
      createAtlas(next)
      const [b, m, t, n] = [base, mine, theirs, next].map(
        (x) => new Map(all(x).map(({ n: node, parent }) => [node.id, { node, parent: parent?.id ?? '' }])),
      )
      const added = (id) => m.has(id) && t.has(id) && !b.has(id)
      for (const [id, own] of m) {
        const was = b.get(id)
        const now = n.get(id)
        if (!was) {
          assert.ok(now, about + ': the new capability ' + own.node.name + ' is gone')
          if (!added(id)) assert.equal(now.node.name, own.node.name)
          continue
        }
        if (!now) {
          // The file removed it, and the person did not touch it.
          assert.ok(!t.has(id), about + ' lost ' + id)
          assert.equal(own.node.name, was.node.name)
          assert.equal(own.parent, was.parent)
          continue
        }
        const their = t.get(id)
        const pick = (x, k) => x.node[k] ?? null
        for (const k of new Set([
          ...Object.keys(own.node),
          ...Object.keys(was.node),
          ...Object.keys(their?.node ?? {}),
        ])) {
          if (k === 'children' || k === 'id') continue
          const [o, w, f] = [pick(own, k), pick(was, k), their ? pick(their, k) : null]
          const got = pick(now, k)
          if (JSON.stringify(o) !== JSON.stringify(w))
            assert.deepEqual(got, o, about + ': ' + id + ' lost its own ' + k)
          else if (their && f !== null) assert.deepEqual(got, f, about + ': ' + id + ' did not get ' + k)
          else assert.deepEqual(got, o, about + ': ' + id + ' lost ' + k)
        }
        if (own.parent !== was.parent)
          assert.equal(now.parent, own.parent, about + ': ' + id + ' lost its place')
      }
      for (const [id] of b) if (!m.has(id)) assert.ok(!n.has(id), about + ': ' + id + ' came back')
      // Each conflict has the values of both, and the person can take each one.
      for (const c of plan.changes)
        if (c.by === 'both') {
          assert.equal(c.take, false)
          createAtlas(
            applyPlan(mine, plan, [...plan.changes.filter((x) => x.take).map((x) => x.key), c.key]),
          )
        }
      createAtlas(applyPlan(mine, plan, 'all'))
    }
  }
})

test('two full states of one model become one, for example those of two people', () => {
  for (const file of samples) {
    const base = freeze(read(file))
    const large = all(base).length > 1000
    for (let seed = 1; seed <= (large ? 1 : 10); seed++) {
      const about = file + ' ' + seed
      const mine = freeze(change(base, seed * 17, 6 + seed))
      const theirs = freeze(change(base, seed * 5003, large ? 200 : 6 + seed))
      // Without the state before, the other state wins, also where it is empty.
      same(applyPlan(mine, planUpdate(mine, theirs, { exact: true, whole: true })), theirs, about)
      // A side without a change takes all from the other one.
      const options = { base, exact: true, whole: true }
      same(applyPlan(base, planUpdate(base, theirs, options)), theirs, about + ', only theirs')
      assert.deepEqual(applyPlan(mine, planUpdate(mine, base, options)), mine, about + ', only mine')
      const plan = planUpdate(mine, theirs, options)
      createAtlas(applyPlan(mine, plan))
      assert.deepEqual(plan.questions, [])
      for (const c of plan.changes)
        assert.ok(c.take || c.by !== 'file' || c.needs.length, about + ' ' + c.key)
    }
  }
})
