import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  applyEdits,
  applyPlan,
  compareValues,
  createAtlas,
  draw,
  fromTable,
  matchModels,
  mergeModels,
  nextBase,
  planEdits,
  openFile,
  parseTable,
  planUpdate,
  sameNames,
  toSvg,
  toWorkbookBytes,
  withIds,
  withNeeds,
} from '../dist/capviz.js'

const read = (file) => withIds(JSON.parse(readFileSync('models/' + file, 'utf8')))
const samples = readdirSync('models').filter((f) => f.endsWith('.json'))
const leavesOf = (m) => {
  const out = []
  const visit = (n) => (n.children?.length ? n.children.forEach(visit) : out.push(n))
  m.roots.forEach(visit)
  return out
}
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
      // A program can sort the changes, for example to show them.
      const sorted = { ...plan, changes: [...plan.changes].reverse() }
      same(applyPlan(mine, sorted, 'all'), theirs, about + ', in another order')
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

/** The merge with only the plan. `mergeModels` takes the other side as it is when one side has no change. */
const byPlan = (base, mine, theirs) => {
  const plan = planUpdate(mine, theirs, { base, exact: true, whole: true })
  return { model: applyPlan(mine, plan), conflicts: plan.changes.filter((c) => c.by === 'both'), plan }
}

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

// One month of a bank with 3,073 capabilities. The list of what really changed is not from CapViz.
const december = JSON.parse(readFileSync('tests/files/bank-december.json', 'utf8'))
const bank = freeze(
  (() => {
    const { roots, links, measures, sets } = read('universal-bank.json')
    const people = ['Anna Berg', 'Jonas Holm', 'Priya Nair', 'Lucas Meyer', 'Sofia Rossi', 'Omar Haddad']
    const owned = new Map(people.map((p) => [p, []]))
    const keep = ({ id, name, maturity, target, importance, spend, children }) => ({
      ...{ id, name, maturity, target, importance, spend },
      ...(children && { children: children.map(keep) }),
    })
    const groups = roots.flatMap((r) => r.children)
    groups.forEach((g, i) => {
      const who = g.id === december.owner[0] ? 'Nora Lindqvist' : people[i % people.length]
      walk({ roots: [g] }, (n) => owned.set(who, [...(owned.get(who) ?? []), n.id]))
    })
    const items = [...owned].map(([name, capabilities]) => ({ name, capabilities }))
    return {
      name: 'Bank',
      measures: Object.fromEntries(
        ['maturity', 'target', 'importance', 'spend'].map((k) => [k, measures[k]]),
      ),
      sets: { owners: { label: 'Owner', role: 'units', items }, systems: sets.systems },
      roots: roots.map(keep),
      links,
    }
  })(),
)
/** The same bank one month later. */
const later = (model) => {
  const at = new Map(all(model).map(({ n, path }) => [path.join(' / '), n.id]))
  const cut = (path) => [path.slice(0, path.lastIndexOf(' / ')), path.slice(path.lastIndexOf(' / ') + 3)]
  const under = all({ roots: [find(model, december.owner[0])] })
  let next = applyEdits(model, [
    ...december.renamed.map(([id, , name]) => ({ do: 'set', id, values: { name } })),
    ...december.rated.map(([id, , maturity]) => ({ do: 'set', id, values: { maturity } })),
    ...december.removed.map(([id]) => ({ do: 'remove', id })),
    ...december.moved.map(([id, , to]) => ({ do: 'move', id, parent: at.get(to), at: 0 })),
  ])
  next = applyEdits(next, [
    ...december.added.map(([id, path]) => ({
      do: 'add',
      capability: { id, name: cut(path)[1], maturity: 1, target: 3, importance: 4, spend: 0.1 },
      parent: at.get(cut(path)[0]),
      at: 0,
    })),
    ...under
      .filter(({ n }) => find(next, n.id))
      .map(({ n }) => ({ do: 'list', set: 'owners', id: n.id, names: [december.owner[2]] })),
  ])
  return next
}
const bankLater = freeze(later(bank))
/** What a plan says, with the ids of the test. */
const facts = (plan, id = (x) => x) => {
  const of = (kind, f) =>
    plan.changes
      .filter((c) => c.kind === kind)
      .map(f)
      .sort()
  return {
    added: of('added', (c) => [...c.path, c.name].join(' / ')),
    removed: of('removed', (c) => id(c.id)),
    renamed: of('renamed', (c) => id(c.id) + ': ' + c.from + ' > ' + c.to),
    moved: of('moved', (c) => id(c.id) + ': ' + c.to.join(' / ')),
    value: of('value', (c) => id(c.id) + ' ' + c.label + ': ' + c.from + ' > ' + c.to),
    list: of('list', (c) => c.from + ' > ' + c.to),
    all: plan.changes.length,
    questions: plan.questions.length,
  }
}
const truth = {
  added: december.added.map(([, path]) => path).sort(),
  removed: december.removed.map(([id]) => id).sort(),
  renamed: december.renamed.map(([id, from, to]) => id + ': ' + from + ' > ' + to).sort(),
  moved: december.moved.map(([id, , to]) => id + ': ' + to).sort(),
  value: december.rated.map(([id, from, to]) => id + ' Maturity: ' + from + ' > ' + to).sort(),
  list: Array(33).fill('Nora Lindqvist > Anna Berg'),
  all: 30 + 15 + 40 + 25 + 200 + 33,
  questions: 0,
}

test('the December file of a bank has the known changes and no others', () => {
  const start = performance.now()
  const plan = planUpdate(bank, bankLater)
  const time = performance.now() - start
  assert.deepEqual(facts(plan), truth)
  assert.equal(all(applyPlan(bank, plan)).length, 3088)
  assert.ok(time < 3000, 'It took ' + Math.round(time) + ' ms')
  assert.deepEqual(facts(planUpdate(bank, bankLater, { base: bank })), truth)
})

test('the changes are the same when a new row gives other numbers, and when the file has no ids', () => {
  const ids = (model) => all(model).map(({ n }) => n.id)
  const back = (coded, model) => new Map(ids(coded).map((id, i) => [id, ids(model)[i]]))
  for (const kind of ['place', 'code', 'name']) {
    const mine = coded(bank, kind)
    const map = back(mine, bank)
    const plan = planUpdate(mine, coded(bankLater, kind))
    assert.deepEqual(
      facts(plan, (id) => map.get(id)),
      truth,
      kind,
    )
  }
  // Without ids, a new name gives a new id. The lists and the links need ids, so they are not here.
  const bare = ({ name, roots }) => {
    const strip = ({ id: _, children, ...n }) => ({
      ...n,
      ...(children && { children: children.map(strip) }),
    })
    return withIds({ name, measures: bank.measures, roots: roots.map(strip) })
  }
  const mine = bare(bank)
  const map = back(mine, bank)
  const plan = planUpdate(mine, bare(bankLater))
  assert.deepEqual(
    facts(plan, (id) => map.get(id)),
    { ...truth, list: [], all: truth.all - 33 },
  )
})

test('a file about a part of the model changes only that part', () => {
  const [first] = bankLater.roots.filter((r) => r.id === '5')
  const parts = {
    domain: { roots: [first] },
    group: { roots: [first.children[1]] },
    levels: {
      roots: bankLater.roots.map((r) => ({ ...r, children: r.children.map(({ children: _, ...g }) => g) })),
    },
    column: {
      roots: bankLater.roots.map(function bare({ id, name, maturity, children }) {
        return { id, name, maturity, ...(children && { children: children.map(bare) }) }
      }),
    },
    list: { roots: december.rated.map(([id, , maturity]) => ({ name: find(bank, id).name, maturity })) },
    codes: {
      roots: december.rated.map(([id, , maturity]) => ({
        id,
        name: find(bank, id).name,
        Rating: maturity,
      })),
    },
  }
  const plans = Object.fromEntries(
    Object.entries(parts).map(([k, m]) => [k, planUpdate(bank, m, { base: bank })]),
  )
  const count = (k) => all(applyPlan(bank, plans[k])).length
  // The three that went from this domain, and nothing in the other eleven.
  assert.equal(plans.domain.scope.kind, 'part')
  assert.deepEqual(plans.domain.scope.says, [
    'This file has only Payments. The other 11 domains stay as they are',
  ])
  assert.equal(count('domain'), 3070)
  assert.ok(plans.domain.changes.every((c) => !c.take || c.path[0] === 'Payments' || c.kind === 'moved'))
  assert.equal(count('group'), 3073)
  assert.equal(count('levels'), 3073)
  // A column that is not in the file stays, and a note says so.
  assert.equal(count('column'), 3088)
  assert.ok(plans.column.notes.some((s) => s.startsWith('The file has no column for Target')))
  assert.ok(plans.column.changes.every((c) => c.kind !== 'value' || c.column === 'maturity'))
  for (const k of ['list', 'codes']) {
    assert.equal(plans[k].scope.kind, 'list')
    assert.deepEqual(facts(plans[k]).value, truth.value, k)
    assert.equal(count(k), 3073)
  }
  assert.ok(plans.codes.columns.some((c) => c.file === 'Rating' && c.mine === 'maturity'))
})

test('two people change one model, and only what both changed needs a decision', () => {
  const [value, own] = december.rated
  const mine = applyEdits(bank, [
    { do: 'set', id: value[0], values: { maturity: 1.25 } },
    { do: 'set', id: '1.1.1.1', values: { maturity: 4.5 } },
    { do: 'set', id: december.removed[0][0], values: { spend: 9 } },
    { do: 'link', from: december.removed[1][0], to: '1.1.1.1' },
    { do: 'add', capability: { id: 'mine', name: 'Mine' }, parent: '1.1.1' },
  ])
  const { model, conflicts, plan } = mergeModels(bank, mine, bankLater)
  assert.deepEqual(
    conflicts.map((c) => [c.kind, c.id, c.from, c.to, c.was, c.says]),
    [
      [
        'removed',
        december.removed[1][0],
        undefined,
        undefined,
        undefined,
        ['Now with a link to Market research analysis'],
      ],
      ['removed', december.removed[0][0], undefined, undefined, undefined, ['Yearly spend: 0.27 to 9']],
      ['value', value[0], 1.25, value[2], value[1], undefined],
    ],
  )
  assert.equal(find(model, value[0]).maturity, 1.25)
  assert.equal(find(model, own[0]).maturity, own[2])
  assert.equal(find(model, '1.1.1.1').maturity, 4.5)
  assert.ok(find(model, 'mine'))
  assert.equal(all(model).length, 3088 + 1 + 2)
  assert.ok(plan.changes.every((c) => c.by !== 'you' || !c.take))
  // The other side gets the same model, and a merge with no change on one side takes the other side.
  same(byPlan(bankLater, bankLater, model).model, model, 'the other side')
  assert.deepEqual(byPlan(bank, mine, bank).model, mine)
  assert.deepEqual(mergeModels(bank, mine, mine).conflicts, [])
})

test('the next update asks what was open, and does not call an empty cell a change of the person', () => {
  const base = {
    roots: [
      { id: 'a', name: 'A', x: 1, y: 1 },
      { id: 'b', name: 'B', x: 2, y: 2 },
      { id: 'c', name: 'C', x: 3 },
    ],
  }
  const mine = applyEdits(base, [{ do: 'set', id: 'a', values: { x: 5 } }])
  const file = {
    roots: [
      { id: 'a', name: 'A', x: 6 },
      { id: 'b', name: 'B', x: 9, y: 2 },
      { id: 'c', name: 'C', x: 3 },
    ],
  }
  const plan = planUpdate(mine, file, { base })
  assert.deepEqual(
    plan.changes.map((c) => [c.key.replaceAll('\n', ' '), c.hold]),
    [
      ['value a x', 'conflict'],
      ['value b x', undefined],
      ['value a y', 'empty'],
    ],
  )
  const next = applyPlan(mine, plan)
  const again = planUpdate(next, file, { base: nextBase(base, plan) })
  assert.deepEqual(
    again.changes.map((c) => [c.key.replaceAll('\n', ' '), c.hold]),
    [
      ['value a x', 'conflict'],
      ['value a y', 'empty'],
    ],
  )
  // After a decision, it is a change of the person, and it stays without a question.
  const done = planUpdate(next, file, { base: nextBase(base, plan, new Map([['value\na\nx', false]])) })
  assert.deepEqual(done.changes.find((c) => c.column === 'x').hold, 'yours')
})

test('the file as it came has each row of the file, also when a decision is open', () => {
  const [[gone], [rated]] = [december.removed[0], december.rated[0]]
  const changed = applyEdits(bank, [
    { do: 'set', id: gone, values: { maturity: 5 } },
    { do: 'set', id: rated, values: { maturity: 1 } },
  ])
  const group = (name, ...children) => ({ name, children: children.map((c) => ({ name: c })) })
  const small = withIds({
    roots: [group('Sales', 'Reporting', 'Price list'), group('Risk', 'Reporting', 'Credit check')],
  })
  const other = {
    roots: [
      group('Sales', 'Reporting'),
      group('Risk', 'Credit check'),
      group('Tax', 'Reporting', 'Prices'),
    ],
  }
  for (const [base, mine, file] of [
    [bank, changed, bankLater],
    [small, small, other],
  ]) {
    const plan = planUpdate(mine, file, { base })
    assert.ok(plan.changes.some((c) => c.hold === 'conflict' || c.hold === 'question'))
    const came = nextBase(base, plan, 'all')
    assert.deepEqual(names(came).sort(), names(file).sort())
    // The app keeps this state, and what takes it back to the base with the open decisions.
    const open = nextBase(base, plan)
    const back = planEdits(came, planUpdate(came, open, { exact: true, whole: true }), 'all')
    const next = applyPlan(mine, plan)
    const again = (base) =>
      planUpdate(next, file, { base, codes: plan.codes }).changes.map((c) => [c.key, c.hold, c.from, c.to])
    assert.ok(back.length > 0 && back.length < 10, back.length + ' edits')
    assert.ok(again(open).some(([, hold]) => hold === 'conflict' || hold === 'question'))
    assert.deepEqual(again(applyEdits(came, back)), again(open))
  }
})

test('a column in another unit is one question, and no new capability brings a wrong number', () => {
  const euro = ({ spend, children, ...n }) => ({
    ...n,
    ...(spend !== undefined && { spend: spend * 1e6 }),
    ...(children && { children: children.map(euro) }),
  })
  const plan = planUpdate(bank, { ...bankLater, roots: bankLater.roots.map(euro) }, { base: bank })
  const [ask] = plan.questions
  assert.equal(ask.kind, 'scale')
  assert.equal(Math.round(ask.factor), 1e6)
  const total = (m) => all(m).reduce((a, { n }) => a + (n.spend ?? 0), 0)
  assert.ok(total(applyPlan(bank, plan)) < 1500)
  assert.ok(
    total(
      applyPlan(bank, plan, [...plan.changes.filter((c) => c.take).map((c) => c.key), ...ask.changes]),
    ) > 1e9,
  )
})

test('CapViz asks when it is not sure which capability it is, and the answer always wins', () => {
  const group = (name, ...children) => ({ name, children: children.map((c) => ({ name: c })) })
  const mine = withIds({
    roots: [
      group('Sales', 'Reporting', 'Price list'),
      group('Risk', 'Reporting', 'Credit check'),
      group('Old', 'Audit'),
    ],
  })
  const file = {
    roots: [
      group('Sales', 'Reporting'),
      group('Risk', 'Credit check'),
      group('Tax', 'Reporting', 'Prices list'),
    ],
  }
  const plan = planUpdate(mine, file)
  const pairs = plan.questions.filter((q) => q.kind === 'pair')
  assert.ok(pairs.length)
  assert.ok(plan.changes.every((c) => !pairs.some((q) => q.key === c.ask) || !c.take))
  const q = pairs[0]
  for (const same of [true, false]) {
    const { pairs: found } = matchModels(mine, file, {
      pairs: [{ mine: q.mine.id, theirs: q.theirs.id, same }],
    })
    const got = found.find((p) => p.theirs === q.theirs.id)
    if (same) assert.deepEqual([got.mine, got.how, got.ask], [q.mine.id, 'you', undefined])
    else assert.notEqual(got?.mine, q.mine.id)
  }
  // The same name in two places is two capabilities, also without ids.
  const twins = planUpdate(mine, {
    roots: mine.roots.map(({ id: _, ...r }) => ({
      ...r,
      name: r.name === 'Risk' ? 'Risk and control' : r.name,
    })),
  })
  assert.deepEqual(
    twins.changes.map((c) => [c.kind, c.from, c.to]),
    [['renamed', 'Risk', 'Risk and control']],
  )
  assert.deepEqual(sameNames(mine, file), { same: 5, of: 7 })
})

test('a place, a name, what is inside, and who owns it each tell which capability it is', () => {
  const node = (name, ...children) => ({ name, ...(children.length && { children }) })
  const says = (mine, file) =>
    planUpdate(mine, file).changes.map((c) => [c.kind, c.name, [c.to ?? ''].flat().join(' / ')].join(': '))
  const mine = withIds({
    roots: [
      node('Sales', node('Offers', node('Price list'), node('Discounts'), node('Quotes')), node('Leads')),
      node('Risk', node('Credit', node('Limits'), node('Scores')), node('Fraud detection')),
    ],
  })
  // The file has one box above all others, or it leaves it out.
  assert.deepEqual(says(mine, { roots: [node('Our company', ...mine.roots)] }), [])
  assert.deepEqual(
    says(withIds({ roots: [node('Our company', ...mine.roots)] }), { roots: mine.roots }),
    [],
  )
  // A group with a new name in another place is still the group, because of what is in it.
  const bare = ({ id: _, children, ...n }) => ({ ...n, ...(children && { children: children.map(bare) }) })
  const [sales, risk] = mine.roots.map(bare)
  assert.deepEqual(
    says(mine, {
      roots: [
        node('Sales', node('Leads')),
        node('Risk', node('Credit', node('Limits'), node('Scores')), node('Fraud detection'), {
          ...sales.children[0],
          name: 'Commercial terms',
        }),
      ],
    }),
    ['renamed: Offers: Commercial terms', 'moved: Offers: Risk'],
  )
  // A new place and almost the same name.
  assert.deepEqual(
    says(mine, {
      roots: [node('Sales', ...sales.children, node('Fraud detections')), node('Risk', risk.children[0])],
    }),
    ['renamed: Fraud detection: Fraud detections', 'moved: Fraud detection: Sales'],
  )
  // Two have the same name, and the owner tells which one moved.
  const owned = (roots, who) => ({
    roots,
    sets: {
      owners: {
        role: 'units',
        items: Object.entries(who).map(([name, capabilities]) => ({ name, capabilities })),
      },
    },
  })
  const twins = owned(
    [
      { id: 'a', name: 'North', children: [{ id: 'a1', name: 'Reporting' }] },
      {
        id: 'b',
        name: 'South',
        children: [
          { id: 'b1', name: 'Reporting' },
          { id: 'b2', name: 'Audit' },
        ],
      },
      { id: 'c', name: 'West', children: [{ id: 'c1', name: 'Claims' }] },
    ],
    { 'Anna Berg': ['a1', 'c1'], 'Omar Haddad': ['b1'], 'Chen Wei': ['b2'] },
  )
  const moved = owned(
    [
      { id: '1', name: 'North' },
      { id: '2', name: 'South', children: [{ id: '3', name: 'Audit' }] },
      {
        id: '4',
        name: 'West',
        children: [
          { id: '5', name: 'Claims' },
          { id: '6', name: 'Reporting' },
        ],
      },
    ],
    { 'Anna Berg': ['5'], 'Omar Haddad': ['6'], 'Chen Wei': ['3'] },
  )
  const { pairs } = matchModels(twins, moved)
  assert.equal(pairs.find((p) => p.theirs === '6').mine, 'b1')
})

/** Each fact of a model on its own: a name, a place, a value, a capability of a system, a link. */
const loose = (model) => {
  const out = new Map()
  const put = (key, value) => value !== undefined && out.set(key, JSON.stringify(value))
  walk(model, (n, parent) => {
    put('place ' + n.id, parent?.id ?? '')
    for (const [k, v] of Object.entries(n))
      if (k !== 'id' && k !== 'children') put('value ' + n.id + ' ' + k, v)
  })
  for (const [id, m] of Object.entries(model.measures ?? {}))
    for (const [k, v] of Object.entries(m)) put('measure ' + id + ' ' + k, v)
  for (const l of model.links ?? []) {
    put('link ' + l.from + ' ' + l.to, 1)
    put('delay ' + l.from + ' ' + l.to, l.delay)
  }
  for (const [id, s] of Object.entries(model.sets ?? {}))
    for (const { capabilities, ...item } of s.items) {
      for (const [k, v] of Object.entries(item)) put('item ' + id + ' ' + item.id + ' ' + k, v)
      for (const c of capabilities ?? []) put('on ' + id + ' ' + item.id + ' ' + c, 1)
    }
  return out
}

test('no change of a list, a link or a column goes without a word when two people change one model', () => {
  const base = freeze({
    measures: { cost: { unit: 'kEUR', label: 'Cost' }, risk: { label: 'Risk' } },
    sets: {
      owners: {
        label: 'Owners',
        role: 'units',
        items: [
          { id: 'anna', name: 'Anna Berg', capabilities: ['c1', 'c2'] },
          { id: 'bo', name: 'Bo Lund', capabilities: ['c3', 'c4'] },
        ],
      },
      systems: {
        label: 'Systems',
        role: 'systems',
        items: [
          { id: 'crm', name: 'CRM', layer: 'Front', capabilities: ['c1', 'c2', 'c3'] },
          { id: 'sap', name: 'SAP', layer: 'Core', capabilities: ['c4'] },
          { id: 'kyriba', name: 'Kyriba', capabilities: ['c5', 'c6'] },
        ],
      },
    },
    links: [
      { from: 'c1', to: 'c4', delay: 4 },
      { from: 'c2', to: 'c5', delay: 8 },
    ],
    roots: ['a', 'b'].map((id, i) => ({
      id,
      name: 'Group ' + id,
      children: [1, 2, 3].map((n) => ({
        id: 'c' + (i * 3 + n),
        name: 'Part ' + (i * 3 + n),
        // One in each group has no cost yet.
        ...(n < 3 && { cost: n }),
        risk: 2,
      })),
    })),
  })
  /** One change. What one person can do in Atlas. */
  const edit = (d, who) => {
    const cap = () => 'c' + (1 + d.under(6))
    const system = () => d.pick(['crm', 'sap', 'kyriba'])
    return d.pick([
      () => [{ do: 'item', set: 'systems', item: system(), values: { name: 'New ' + who } }],
      () => [{ do: 'item', set: 'systems', item: system(), values: { layer: who } }],
      () => [{ do: 'item', set: 'systems', item: system(), values: null }],
      () => [{ do: 'list', set: 'systems', id: cap(), names: ['CRM', 'ERP'] }],
      () => [{ do: 'list', set: 'systems', id: cap(), names: [] }],
      () => [{ do: 'list', set: 'owners', id: cap(), names: ['Anna Berg', who] }],
      () => [{ do: 'item', set: 'owners', item: d.pick(['anna', 'bo']), values: { name: who } }],
      () => [{ do: 'define', set: 'systems', values: null }],
      () => [{ do: 'link', from: 'c1', to: 'c4', values: { delay: d.under(3) + 9 } }],
      () => [{ do: 'link', from: 'c2', to: 'c' + (3 + d.under(4)) }],
      () => [{ do: 'unlink', from: 'c1', to: 'c4' }],
      () => [{ do: 'measure', id: 'cost', values: { unit: who } }],
      () => [{ do: 'measure', id: 'cost', values: null }],
      () => [
        { do: 'measure', id: 'cost', values: null },
        { do: 'measure', id: 'cost', values: { label: 'Cost ' + who } },
        { do: 'set', id: cap(), values: { cost: 3 } },
      ],
      () => [{ do: 'set', id: cap(), values: { cost: 50 + d.under(9) } }],
      () => [{ do: 'remove', id: cap() }],
      () => [{ do: 'add', capability: { id: who, name: 'New ' + who, cost: 7 }, parent: 'a' }],
    ])()
  }
  let merges = 0
  for (let seed = 1; seed <= 1500; seed++) {
    const d = dice(seed)
    const [a, b] = ['Mine', 'Theirs'].map((who) => freeze(applyEdits(base, edit(d, who))))
    const { model, conflicts } = mergeModels(base, a, b)
    const [was, mine, theirs, now] = [base, a, b, model].map(loose)
    createAtlas(model)
    merges++
    // A side without a change takes all of the other one.
    assert.deepEqual(loose(byPlan(base, base, b).model), theirs, 'only theirs, seed ' + seed)
    assert.deepEqual(byPlan(base, a, base).model, a, 'only mine, seed ' + seed)
    for (const k of new Set([...was.keys(), ...mine.keys(), ...theirs.keys()])) {
      const [o, m, t, n] = [was, mine, theirs, now].map((x) => x.get(k))
      const about = 'seed ' + seed + ', ' + k + ': ' + [o, m, t, n].join(' | ')
      if (m !== o && m !== t && n !== m) assert.ok(conflicts.length, 'my change is gone, ' + about)
      if (t !== o && m !== t && n !== t) assert.ok(conflicts.length, 'their change is gone, ' + about)
    }
  }
  assert.equal(merges, 1500)
})

test('two systems with almost the same name stay two when one of them goes away', () => {
  const model = (...items) =>
    freeze({
      sets: { s: { role: 'systems', items } },
      roots: ['a', 'b'].map((id) => ({ id, name: 'Part ' + id })),
    })
  const one = (cost, ...capabilities) => ({ id: 'x', name: 'Salesforce', cost, capabilities })
  const two = { id: 'y', name: 'Sales force', cost: 20, capabilities: ['a'] }
  const base = model(one(10, 'a'), two)
  for (const other of [one(30, 'a'), one(10, 'a', 'b')])
    for (const [mine, theirs, items] of [
      [model(two), model(other, two), [two]],
      [model(other, two), model(two), [other, two]],
    ]) {
      const { model: out, conflicts } = mergeModels(base, mine, theirs)
      assert.equal(conflicts.length, 1)
      assert.deepEqual(out.sets.s.items, items)
    }
  assert.deepEqual(mergeModels(base, model(two), base).model.sets.s.items, [two])
})

test('a journey that comes two times to one capability keeps the visit that each person left', () => {
  const [start, finish] = ['Start', 'Finish'].map((stage) => ({ capability: 'a', stage }))
  const model = (...capabilities) =>
    freeze({
      sets: { j: { role: 'journeys', items: [{ id: 'x', name: 'Buy', capabilities }] } },
      roots: ['a', 'b', 'c'].map((id) => ({ id, name: 'Part ' + id })),
    })
  const base = model(start, finish, 'b')
  const merge = (mine, theirs) => {
    const { model: out, conflicts, plan } = mergeModels(base, mine, theirs)
    return [
      out.sets.j.items[0].capabilities,
      conflicts.length,
      applyPlan(mine, plan, 'all').sets.j.items[0].capabilities,
    ]
  }
  // Each one removes another visit. Nobody can tell what is correct, so the person decides.
  assert.deepEqual(merge(model(finish, 'b'), model(start, 'b')), [[finish, 'b'], 1, [start, 'b']])
  assert.deepEqual(merge(model('b'), model(start, 'b')), [['b'], 1, [start, 'b']])
  // Both remove the same one, or only one person changes something.
  assert.deepEqual(merge(model(finish, 'b'), model(finish, 'b')).slice(0, 2), [[finish, 'b'], 0])
  assert.deepEqual(merge(model(finish, 'b'), base).slice(0, 2), [[finish, 'b'], 0])
  assert.deepEqual(merge(base, model(start, 'b')).slice(0, 2), [[start, 'b'], 0])
})

test('a column that one person removes and another one fills is one decision, in both directions', () => {
  const base = freeze({
    measures: { risk: { type: 'number' } },
    roots: [
      { id: 'a', name: 'Alpha', risk: 2 },
      { id: 'b', name: 'Beta' },
      { id: 'c', name: 'Gamma', risk: 4 },
    ],
  })
  const gone = freeze(applyEdits(base, [{ do: 'measure', id: 'risk', values: null }]))
  const risks = (model) => model.roots.map((n) => n.risk)
  const cases = [
    [{ do: 'set', id: 'b', values: { risk: 3 } }],
    [{ do: 'set', id: 'a', values: { risk: 3 } }],
    [{ do: 'measure', id: 'risk', values: { label: 'Danger' } }],
    [{ do: 'add', capability: { id: 'd', name: 'Delta', risk: 5 } }],
  ]
  for (const edits of cases) {
    const other = freeze(applyEdits(base, edits))
    const what = JSON.stringify(edits)
    for (const [mine, theirs] of [
      [gone, other],
      [other, gone],
    ]) {
      const { model, conflicts, plan } = mergeModels(base, mine, theirs)
      assert.ok(
        conflicts.some((c) => c.kind === 'attribute' && c.column === 'risk'),
        what,
      )
      // Without a decision, the column stays as it is here. A new capability does not bring it back.
      assert.deepEqual(model.measures, mine.measures, what)
      assert.deepEqual(risks(model).slice(0, 3), risks(mine).slice(0, 3), what)
      if (mine === gone)
        assert.ok(
          risks(model).every((x) => x === undefined),
          what,
        )
      // The other decision gives the full column of the other side.
      const taken = applyPlan(mine, plan, 'all')
      assert.deepEqual([taken.measures ?? {}, risks(taken)], [theirs.measures ?? {}, risks(theirs)], what)
    }
  }
  // No one changed the column after it went away, so nobody must decide.
  const named = applyEdits(base, [{ do: 'set', id: 'a', values: { name: 'Alfa' } }])
  for (const pair of [
    [gone, named],
    [named, gone],
  ]) {
    const { model, conflicts } = mergeModels(base, ...pair)
    assert.deepEqual([conflicts, model.measures, model.roots[0].name], [[], undefined, 'Alfa'])
    assert.deepEqual(risks(model), [undefined, undefined, undefined])
  }
})

test('the own systems, owners and links of the person stay when the file changes others', () => {
  const rows = (tax, contracts, extra = '') =>
    'ID,Capability,Parent ID,Owner,Systems' +
    (extra && ',Cost') +
    '\na,Sales,,,\nb,Finance,,,\n' +
    'a1,Pricing,a,Anna Berg,SAP ERP; CRM\na2,Offers,a,Anna Berg,Sales force\na3,Contracts,a,Anna Berg,' +
    contracts +
    '\nb1,Ledger,b,Bo Lund,SAP ERP\nb2,Tax,b,Bo Lund,' +
    tax +
    '\n'
  const read = (text) => withIds(fromTable(parseTable(text)))
  const base = freeze(read(rows('Salesforce', 'DocuSign')))
  const on = (model, set) =>
    Object.fromEntries(
      model.sets[set].items.map((i) => [i.name, [...(i.capabilities ?? [])].sort().join(' ')]),
    )
  const [systems] = Object.keys(base.sets).filter((k) => base.sets[k].items.some((i) => i.name === 'CRM'))
  const crm = base.sets[systems].items.find((i) => i.name === 'CRM').id
  // The person makes one name of two, gives a new system, a new name and a link.
  const force = base.sets[systems].items.find((i) => i.name === 'Sales force').id
  const mine = freeze(
    applyEdits(base, [
      { do: 'list', set: systems, id: 'b2', names: ['Salesforce', 'Workday'] },
      { do: 'item', set: systems, item: force, values: { name: 'Salesforce' } },
      { do: 'item', set: systems, item: crm, values: { name: 'Customer hub' } },
      { do: 'link', from: 'a1', to: 'b1', values: { delay: 4 } },
    ]),
  )
  const file = freeze(read(rows('Salesforce', 'DocuSign; Workday; Sales force; CRM')))
  const plan = planUpdate(mine, file, { base })
  const next = applyPlan(mine, plan)
  assert.deepEqual(on(next, systems), {
    'SAP ERP': 'a1 b1',
    'Customer hub': 'a1 a3',
    Salesforce: 'a2 a3 b2',
    DocuSign: 'a3',
    Workday: 'a3 b2',
  })
  assert.deepEqual(next.links, mine.links)
  assert.equal(plan.changes.filter((c) => c.by === 'both').length, 0)
  // What the person did is there to see, and the person can go back to the file.
  const own = plan.changes.filter((c) => c.by === 'you')
  assert.deepEqual(own.map((c) => c.name + ': ' + c.says.join('. ')).sort(), [
    'Customer hub: Name: Customer hub to CRM',
    'Workday: Not on Tax any more',
  ])
  assert.match(plan.notes.join(), /Salesforce for Sales force. Your name stays/)
  // The next file has nothing new, and the person still has the own changes.
  const again = planUpdate(next, file, { base: nextBase(base, plan) })
  assert.deepEqual([...new Set(again.changes.map((c) => c.by))], ['you'])
})

test('a list that both sides made is one list, and two new capabilities with one id are two', () => {
  const base = {
    roots: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ],
  }
  const list = (who, id, set = 'owners') => [{ do: 'list', set, id, names: [who] }]
  const mine = applyEdits(base, list('Anna Berg', 'a'))
  const { model, conflicts } = mergeModels(base, mine, applyEdits(base, list('Bo Lund', 'b')))
  assert.deepEqual(conflicts, [])
  assert.deepEqual(
    model.sets.owners.items.map((i) => i.name + ' ' + i.capabilities),
    ['Anna Berg a', 'Bo Lund b'],
  )
  assert.equal(mergeModels(base, mine, applyEdits(base, list('Bo Lund', 'a'))).conflicts.length, 1)
  const add = (name, parent) =>
    applyEdits(base, [{ do: 'add', capability: { id: 'new-capability', name }, parent }])
  const both = mergeModels(base, add('Fraud detection', 'a'), add('Lending', 'b'))
  assert.deepEqual(both.conflicts, [])
  assert.deepEqual(names(both.model), ['A', 'A / Fraud detection', 'B', 'B / Lending'])
})

test('the values and the unit of a column come together, or they stay together', () => {
  const model = (cost, f, n = 40, domains = 4) =>
    withIds(
      fromTable(
        parseTable(
          'Domain,Capability,' +
            cost +
            '\n' +
            Array.from(
              { length: n },
              (_, i) => 'Domain ' + (i % domains) + ',Part ' + i + ',' + f(((i % 7) + 1) / 10),
            ).join('\n'),
        ),
      ),
    )
  const facts = (m) => {
    const [[id, cost]] = Object.entries(m.measures)
    const total = all(m).reduce((a, { n }) => a + (n[id] ?? 0), 0)
    return (Math.round(total * 100) / 100).toLocaleString('en-US') + ' ' + cost.unit
  }
  const million = freeze(model('Cost (EUR m)', (x) => x))
  const euroOf = () => model('Cost (EUR)', (x) => x * 1e6)
  assert.equal(facts(million), '15.5 EUR m')
  // Three capabilities are enough to see it, when the file says that the unit is another one.
  for (const n of [40, 3]) {
    const mine = freeze(model('Cost (EUR m)', (x) => x, n))
    const euro = freeze(model('Cost (EUR)', (x) => x * 1e6, n))
    const plan = planUpdate(mine, euro, { base: mine })
    const [ask, ...more] = plan.questions
    assert.deepEqual([ask.kind, ask.mine, ask.theirs, more.length], ['scale', 'EUR m', 'EUR', 0])
    // An open question leaves the values and the unit.
    assert.deepEqual(applyPlan(mine, plan), mine)
    // The values as they are, with their unit.
    assert.equal(facts(applyPlan(mine, plan, ask.changes)), facts(euro))
    // Divided, the values are those of the model, and so is the unit.
    const units = { [plan.columns.find((c) => c.kind === 'attribute').file]: 1e6 }
    const divided = planUpdate(mine, euro, { base: mine, units })
    assert.deepEqual(divided.changes, [])
    assert.deepEqual(divided.questions, [])
  }
  // A file with one domain does not change the unit of the others, or all of them change with it.
  const one = { ...model('Cost (EUR)', (x) => x * 1e6) }
  const part = planUpdate(million, { ...one, roots: one.roots.slice(0, 1) }, { base: million })
  assert.equal(part.scope.kind, 'part')
  assert.deepEqual(applyPlan(million, part), million)
  assert.equal(facts(applyPlan(million, part, part.questions[0].changes)), facts(euroOf()))
  // Another currency with the same numbers: only a person knows if the heading or the numbers are wrong.
  const dollar = planUpdate(
    million,
    model('Cost (USD m)', (x) => x),
    { base: million },
  )
  assert.equal(dollar.questions[0].same, true)
  assert.equal(facts(applyPlan(million, dollar)), '15.5 EUR m')
  assert.equal(facts(applyPlan(million, dollar, 'all')), '15.5 USD m')
})

/** A table with 40 capabilities in 4 domains. `f` gives the text of the last column. */
const rated = (heading, f, rows = [...Array(40).keys()], more = []) =>
  withIds(
    fromTable(
      parseTable(
        [
          'Domain;Capability;' + heading,
          ...rows.map((i) => ['Domain ' + (i % 4), 'Part ' + i, f(i)].join(';')),
          ...more,
        ].join('\n'),
      ),
    ),
  )
const grade = (i) => 1 + ((i * 7) % 5)
const amount = (i) => (((i * 37) % 97) + 4) / 10
const scaleOf = (plan) => plan.questions.filter((q) => q.kind === 'scale')

test('a column in another currency, size or scale asks, and the unit is true after each answer', () => {
  const cents = (v) => Number(v.toFixed(2))
  const cases = [
    ['Maturity (1-5)', 'Maturity (1-10)', (v) => v * 2],
    ['Maturity (1-5)', 'Maturity', (v) => v * 2],
    ['Modenhed', 'Modenhed (%)', (v) => v * 20],
    ['Reifegrad (1-5)', 'Reifegrad (0-4)', (v) => v - 1],
    ['Cost (EUR m)', 'Cost (DKK m)', (v) => cents(v * 7.46), 7.46],
    ['Cost (EUR m)', 'Cost (USD m)', (v) => cents(v * 1.1), 1.1],
    ['Omkostning (mio. DKK)', 'Omkostning (kEUR)', (v) => Math.round((v / 7.46) * 1000), 1 / 7.46],
    ['Cost (EUR m)', 'Cost (EUR)', (v) => v * 1e6],
    ['Cost (EUR m)', 'Cost', (v) => v * 1e6],
  ]
  for (const [heading, other, to, rate] of cases)
    for (const part of [false, true]) {
      const say = [heading, other, part].join()
      const first = rate || /Cost/.test(heading) ? amount : grade
      const base = freeze(rated(heading, first))
      const col = Object.keys(base.measures ?? { Modenhed: 1 })[0]
      // The person has a new capability with 4.
      const parent = base.roots[0].id
      const mine = freeze(
        applyEdits(base, [{ do: 'add', capability: { id: 'own', name: 'Own', [col]: 4 }, parent }]),
      )
      const rows = [...Array(40).keys()].filter((i) => !part || i % 4 === 0)
      const month = (changed, value) =>
        rated(other, (i) => (i === 12 ? '' : to(i === changed ? value : first(i))), rows, [
          'Domain 0;Fresh;' + to(3),
        ])
      const file = freeze(month(8, 2))
      const plan = planUpdate(mine, file, { base, rows: true })
      const [ask, ...more] = scaleOf(plan)
      assert.ok(ask && !more.length, say)
      /** The value of a capability in the first unit. */
      const value = (m, name) => {
        const v = all(m).find(({ n }) => n.name === name).n[col]
        const { unit, domain } = m.measures?.[col] ?? {}
        if (v === undefined || (unit ?? '1 to 5') === (base.measures?.[col]?.unit ?? '1 to 5'))
          return domain?.[1] === 10 ? v / 2 : domain?.[0] === 0 ? v + 1 : v
        if (unit === '%') return v / 20
        return rate ? v / rate / (unit === 'kEUR' ? 1000 : 1) : v / 1e6
      }
      const near = (m, name, want, about) =>
        assert.ok(Math.abs(value(m, name) - want) < 0.006, [say, about, name, value(m, name), want].join())
      // Nothing of the column comes in before the answer, and a new capability has no value yet.
      const open = applyPlan(mine, plan)
      assert.deepEqual(open.measures, mine.measures)
      for (const i of [0, 8, 12]) near(open, 'Part ' + i, first(i), 'open')
      assert.equal(value(open, 'Fresh'), undefined)
      // No single change can come without its unit.
      for (const c of plan.changes.filter((c) => c.ask)) {
        const m = applyPlan(mine, plan, [c.key])
        near(m, 'Own', 4, 'one')
        near(m, 'Part 1', first(1), 'one')
      }
      if (rate) assert.ok(Math.abs(ask.rate.guess / rate - 1) < 0.002, say)
      const way = ask.way ?? { by: rate * ask.rate.size }
      for (const what of ['convert', 'take', 'leave']) {
        const answer = { do: what, ...way, mine: ask.mine, theirs: ask.theirs }
        const done = planUpdate(mine, file, {
          base,
          rows: true,
          units: { [Object.keys(file.measures ?? { [col]: 1 })[0]]: answer },
        })
        assert.deepEqual(done.questions, [], say + what)
        const got = applyPlan(mine, done)
        const taken = what !== 'leave'
        for (const i of [0, 1, 12]) near(got, 'Part ' + i, first(i), what)
        near(got, 'Part 8', taken ? 2 : first(8), what)
        near(got, 'Own', 4, what)
        if (taken) near(got, 'Fresh', 3, what)
        else assert.equal(value(got, 'Fresh'), undefined)
        // What only the rounding of the file changed is no change.
        assert.ok(done.changes.filter((c) => c.kind === 'value' && c.take).length <= 2, say + what)
        // The next month does not ask again, and it has only its own change.
        const next = planUpdate(got, month(16, 5), {
          ...{ base: nextBase(base, done), codes: done.codes, units: done.units, rows: true },
        })
        assert.deepEqual(next.questions, [], say + what)
        const last = applyPlan(got, next)
        near(last, 'Part 16', taken ? 5 : first(16), what)
        near(last, 'Own', 4, what)
        assert.ok(!next.changes.some((c) => c.hold === 'conflict'), say + what)
      }
    }
})

test('a file with the same unit in other words, or with a mistake, asks nothing about it', () => {
  const none = [
    ['Maturity (1-5)', 'Maturity (1-5)', grade],
    ['Maturity (1-5)', 'Maturity', grade],
    ['Maturity (1-5)', 'Maturity (0-5)', grade],
    ['Maturity', 'Maturity (1-5)', grade],
    // All are one better, and two have a typing mistake.
    ['Maturity (1-5)', 'Maturity (1-5)', (i) => Math.min(5, grade(i) + 1)],
    ['Maturity (1-5)', 'Maturity', (i) => ({ 4: 45, 9: 7 })[i] ?? grade(i)],
    ['Cost (EUR m)', 'Cost (million euro)', amount],
    ['Cost (EUR m)', 'Cost (€m)', amount],
    ['Cost (EUR m)', 'Cost', amount],
    ['Cost (mio. DKK)', 'Cost (mio. kr.)', amount],
    ['Cost (EUR m)', 'Cost (EUR m)', (i) => Number((amount(i) * 1.03).toFixed(2))],
    ['Staff (FTE)', 'Staff (people)', amount],
  ]
  for (const [heading, other, f] of none) {
    const base = rated(heading, /Mat/.test(heading) ? grade : amount)
    assert.deepEqual(planUpdate(base, rated(other, f), { base }).questions, [], heading + ', ' + other)
  }
  // Two versions of one model, and the copies of two people, have an answer already.
  const base = rated('Maturity (1-5)', grade)
  const ten = all(base).flatMap(({ n }) =>
    n.Maturity ? [{ do: 'set', id: n.id, values: { Maturity: n.Maturity * 2 } }] : [],
  )
  const later = applyEdits(base, [{ do: 'measure', id: 'Maturity', values: { domain: [1, 10] } }, ...ten])
  const { model, plan } = byPlan(base, base, later)
  assert.deepEqual(plan.questions, [])
  assert.deepEqual(model, later)
  assert.deepEqual(planUpdate(base, later, { exact: true }).questions, [])
})

test('an answer that no heading tells counts only when the numbers tell the same', () => {
  const base = rated('Maturity (1-5)', grade)
  const plan = (mine, f, rows, options) => planUpdate(mine, rated('Maturity', f, rows), options)
  const [ask] = scaleOf(plan(base, (i) => grade(i) * 2, undefined, { base }))
  assert.deepEqual([ask.mine, ask.theirs, ask.quiet, ask.way], ['1 to 5', '1 to 10', true, { by: 2 }])
  const answer = { do: 'convert', ...ask.way, mine: ask.mine, theirs: ask.theirs }
  const done = plan(base, (i) => grade(i) * 2, undefined, { base, units: { Maturity: answer } })
  const next = (f) => plan(base, f, [0, 4, 8, 12], { base: nextBase(base, done), units: done.units })
  // Four rows, all below 6: on the scale of the last file, on that of the model, and neither.
  const low = (i) => Math.min(grade(i), 2)
  assert.deepEqual([low(0), low(4), low(8), low(12)], [1, 2, 2, 2])
  assert.deepEqual(
    next((i) => grade(i) * 2).changes.filter((c) => c.kind === 'value'),
    [],
  )
  assert.deepEqual(
    next(grade).changes.filter((c) => c.kind === 'value'),
    [],
  )
  assert.deepEqual([next((i) => grade(i) * 2), next(grade)].flatMap(scaleOf), [])
  assert.equal(scaleOf(next((i) => (grade(i) % 5) + 0.7)).length, 1)
})

test('nothing goes by itself when the reader left out rows of the file', () => {
  const base = freeze(read('retail-bank.json'))
  const [gone] = all(base).filter(({ n }) => !n.children?.length)
  const file = freeze(applyEdits(base, [{ do: 'remove', id: gone.n.id }]))
  const plan = planUpdate(base, file, { base, unread: 3 })
  assert.deepEqual(
    plan.changes.filter((c) => c.kind === 'removed').map((c) => [c.id, c.take, c.hold]),
    [[gone.n.id, false, 'unread']],
  )
  assert.ok(find(applyPlan(base, plan), gone.n.id))
  // The next file asks again, until the person decides.
  const again = (choices) => planUpdate(base, file, { base: nextBase(base, plan, choices), unread: 3 })
  assert.equal(again().changes.find((c) => c.kind === 'removed').hold, 'unread')
  const kept = new Map([['removed\n' + gone.n.id, false]])
  assert.equal(again(kept).changes.find((c) => c.kind === 'removed').hold, 'yours')
  assert.ok(!find(applyPlan(base, plan, ['removed\n' + gone.n.id]), gone.n.id))
})

test('a table that comes back from Excel has only the changes of the person in it', async () => {
  const mine = freeze({
    name: 'Bank',
    measures: {
      Maturity: { domain: [1, 5] },
      'Maturity (to-be)': { label: 'Maturity (to-be)', role: 'target' },
    },
    roots: ['Sales', 'Payments', 'Risk'].map((name, d) => ({
      id: String(d + 1),
      name,
      children: ['Plan ', 'Run ', 'Check '].map((v, g) => ({
        id: d + 1 + '.' + (g + 1),
        name: v + name,
        children: [1, 2, 3].map((n) => ({
          id: d + 1 + '.' + (g + 1) + '.' + n,
          name: v + name + ' ' + n,
          Maturity: n,
          'Maturity (to-be)': 4,
          cost: n / 4,
        })),
      })),
    })),
  })
  const file = await openFile(await toWorkbookBytes(mine))
  assert.ok(file.reading)
  const plan = (model) => planUpdate(mine, model, { base: mine, rows: true })
  // The export writes out the type, the role and the sum of each column. Nobody changed them.
  assert.deepEqual(plan(file.model).changes, [])
  // A row that went to another group stands before the other rows of its new domain, and does not move the domain.
  const rows = [
    ['1', 'Sales', 'Plan Sales', 'Plan Sales 1'],
    ['3.2.2', 'Risk', 'Run Risk', 'Run Risk 2'],
    ['1.1.2', 'Risk', 'Run Risk', 'Plan Sales 2'],
    ['2.1.1', 'Payments', 'Plan Payments', 'Plan Payments 1'],
    ['2.1.3', 'Payments', 'Plan Payments', 'Plan Payments 3'],
    ['2.1.2', 'Payments', 'Plan Payments', 'Plan Payments 2'],
    ['3.1.1', 'Risk', 'Plan Risk', 'Plan Risk 1'],
  ]
  const tree = (rows) => ({
    roots: [...new Set(rows.map((r) => r[1]))].map((domain) => ({
      id: { Sales: '1', Payments: '2', Risk: '3' }[domain],
      name: domain,
      children: [...new Set(rows.filter((r) => r[1] === domain).map((r) => r[2]))].map((g) => ({
        id: { S: '1', P: '2', R: '3' }[domain[0]] + '.' + { P: 1, R: 2, C: 3 }[g[0]],
        name: g,
        children: rows.filter((r) => r[2] === g).map(([id, , , name]) => ({ id, name })),
      })),
    })),
  })
  const [first, , , ...others] = rows
  const before = freeze(
    tree([
      ['1.1.1', ...first.slice(1)],
      ['1.1.2', 'Sales', 'Plan Sales', 'Plan Sales 2'],
      rows[3],
      rows[5],
      rows[4],
      rows[6],
      rows[1],
    ]),
  )
  const after = tree([['1.1.1', ...first.slice(1)], rows[2], ...others, rows[1]])
  const moves = planUpdate(before, after, { base: before, rows: true })
  assert.deepEqual(
    moves.changes.map((c) => c.kind + ' ' + c.name),
    ['moved Plan Sales 2', 'order Plan Payments'],
  )
  assert.deepEqual(
    applyPlan(before, moves).roots.map((r) => r.name),
    ['Sales', 'Payments', 'Risk'],
  )
  // In JSON, each order is there on purpose.
  assert.ok(
    planUpdate(before, after, { base: before }).changes.some((c) => c.id === '' && c.kind === 'order'),
  )
})

test('a key of a file can be any word, also one that each object of JavaScript has', () => {
  const words = ['toString', 'valueOf', 'constructor', '__proto__', 'hasOwnProperty']
  const plainWords = ['kaa', 'kbb', 'kcc', 'kdd', 'kee']
  const model = ([a, b, c, d, e], step) =>
    JSON.parse(
      JSON.stringify({
        name: 'Shop',
        measures: 'M',
        sets: 'S',
        roots: [
          {
            id: a,
            name: 'Sales',
            children: [{ id: b, name: 'Quotes' }, step > 0 && { id: 'new', name: 'Returns' }],
          },
          {
            id: 'risk',
            name: 'Risk',
            children: [
              step < 1 && { id: 'old', name: 'Audit' },
              { id: d, name: step > 0 ? 'Limits' : 'Limit' },
            ],
          },
        ].map((r) => ({ ...r, children: r.children.filter(Boolean) })),
      })
        .replace(`"id":"${b}"`, `"id":"${b}","${c}":${step < 0 ? 5 : 3 + step},"${e}":"x${step}"`)
        .replace('"measures":"M"', `"measures":{"${c}":{"label":"Cost"}}`)
        .replace(
          '"sets":"S"',
          `"sets":{"${d}":{"label":"Owner","role":"units","items":[{"id":"${a}","name":"Ann","capabilities":["${step > 0 ? d : b}"]}]}` +
            (step > 0 ? `,"${c}":{"items":[{"id":"${b}","name":"CRM","capabilities":["${b}"]}]}` : '') +
            '}',
        ),
    )
  const run = (names) => {
    const [base, mine, theirs] = [0, -1, 1].map((step) => model(names, step))
    const plan = planUpdate(mine, theirs, { base })
    const whole = mergeModels(base, mine, theirs)
    const all = {
      ...{ plan, merged: whole.model, says: whole.conflicts },
      ...{ next: applyPlan(mine, plan, 'all'), base: nextBase(base, plan) },
      // Without ids and with another unit, other steps look for the columns.
      loose: planUpdate(mine, JSON.parse(JSON.stringify(theirs).replace(/"id":"[^"]*",/g, '')), { base })
        .changes.length,
      units: applyPlan(
        mine,
        planUpdate(mine, theirs, { base, units: Object.fromEntries([[names[2], 1000]]) }),
        'all',
      ),
    }
    let text = JSON.stringify(all)
    // A label has a space before each capital letter.
    names.forEach(
      (n, i) => (text = text.replaceAll(new RegExp(n.replace(/([A-Z])/g, ' ?$1'), 'gi'), plainWords[i])),
    )
    return text
  }
  const [got, want] = [run(words), run(plainWords)]
  assert.ok(want.includes('Returns') && want.includes('CRM'))
  assert.equal(got, want)
})

test('a row with an ID and no name does not take the name away', () => {
  const model = (audit) => ({
    roots: [
      {
        id: 'r1',
        name: 'Risk',
        children: [
          { id: 'c1', name: 'Limits' },
          { id: 'c2', name: audit, cost: 2 },
        ],
      },
      { id: 'r2', name: 'Sales', children: [{ id: 'c3', name: 'Quotes' }] },
    ],
  })
  const plan = (mine) => planUpdate(mine, model('c2'), { base: model('Audit'), rows: true })
  assert.deepEqual(plan(model('Audit')).changes, [])
  assert.deepEqual(
    plan(model('My audit')).changes.map((c) => [c.kind, c.by, c.to]),
    [['renamed', 'you', 'Audit']],
  )
  assert.equal(find(nextBase(model('Audit'), plan(model('My audit'))), 'c2').name, 'Audit')
  // In a model, the name is what somebody wrote.
  assert.equal(planUpdate(model('Audit'), model('c2')).changes.length, 1)
})

test('a list with another heading is the same list when most of its names are the same', () => {
  const people = ['Lucas Meyer', 'Anna Berg', 'Bo Lund']
  const model = (owners, change = (n) => n) => ({
    roots: [
      {
        id: 'a',
        name: 'Sales',
        children: Array.from({ length: 9 }, (_, i) => ({ id: 'a' + i, name: 'Part ' + i })),
      },
    ],
    sets: {
      [owners]: {
        label: owners.replace('-', ' '),
        role: 'units',
        items: people.map((name, p) => ({
          name: change(name),
          capabilities: Array.from({ length: 9 }, (_, i) => 'a' + i).filter((_, i) => i % 3 === p),
        })),
      },
    },
  })
  const mine = freeze(model('Capability-owner'))
  const other = model('Accountable', (n) => n.split(' ').reverse().join(', ').toUpperCase())
  other.sets.Accountable.items[0].capabilities = ['a0', 'a3']
  other.sets.Accountable.items[1].capabilities = ['a1', 'a4', 'a7', 'a6']
  freeze(other)
  const plan = planUpdate(mine, other, { base: mine })
  // The heading is not a change of the file, and also not one of the person.
  assert.deepEqual(
    plan.changes.map((c) => [c.kind, c.id, c.from.join(), c.to.join(), c.by]),
    [['list', 'a6', 'Lucas Meyer', 'Anna Berg', 'file']],
  )
  assert.deepEqual(
    plan.columns.map((c) => [c.file, c.mine, c.heading, c.new]),
    [['Accountable', 'Capability-owner', 'Accountable', false]],
  )
  assert.deepEqual(planUpdate(applyPlan(mine, plan), other, { base: nextBase(mine, plan) }).changes, [])
  // The person can say that it is another list, or leave it out.
  const apart = planUpdate(mine, other, { base: mine, sets: { Accountable: 'Accountable' } })
  assert.deepEqual(
    apart.changes.map((c) => c.kind + ' ' + c.id),
    ['set Accountable'],
  )
  assert.deepEqual(planUpdate(mine, other, { base: mine, sets: { Accountable: null } }).changes, [])
})

test('a picture of a high level counts each change inside a box, and calls none of them a fact of the box', () => {
  const base = freeze({
    measures: {
      maturity: { label: 'Maturity', domain: [1, 5] },
      comment: { label: 'Comment', type: 'text' },
    },
    sets: {
      owners: { label: 'Owner', role: 'units', items: [{ name: 'Anna', capabilities: ['a', 'a1'] }] },
    },
    roots: ['a', 'b', 'c'].map((d) => ({
      id: d,
      name: 'Domain ' + d,
      children: [1, 2, 3].map((g) => ({
        id: d + g,
        name: 'Group ' + d + g,
        children: Array.from({ length: 9 }, (_, i) => ({
          id: d + g + '.' + i,
          name: 'Part ' + d + g + i,
          maturity: 1 + (i % 5),
        })),
      })),
    })),
  })
  const after = applyEdits(base, [
    // Far below, so the mean of the box is 2.67 before and after.
    { do: 'set', id: 'a2.0', values: { maturity: 1.01, comment: 'Ask Bo' } },
    { do: 'set', id: 'b1.1', values: { maturity: 4 } },
    { do: 'set', id: 'b1.2', values: { maturity: 4 } },
    { do: 'add', capability: { id: 'n', name: 'New part' }, parent: 'b1' },
    { do: 'list', set: 'owners', id: 'a1', names: ['Bo'] },
    { do: 'list', set: 'owners', id: 'a', names: ['Bo'] },
  ])
  const inside = compareValues(createAtlas(base, { level: 2 }), createAtlas(after, { level: 2 }))
  assert.deepEqual(
    inside.map((v) => [v.label, v.status, v.steps.map((s) => s.id)]),
    [['Owner', 'changed', ['a', 'a1']]].concat(
      inside.filter((v) => v.column !== 'owners').map((v) => [v.label, v.status, []]),
    ),
  )
  const text = (level) => {
    const scene = draw(createAtlas({ ...after, baseline: base }, { level }), 'redline', {
      width: 1200,
      height: 800,
    })
    const words = toSvg(scene)
      .replaceAll(/<style[\s\S]*?<\/style>/g, '')
      .replaceAll(/<[^>]+>/g, '\n')
    return {
      words: words
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean),
      says: scene.findings.map((f) => f.text),
    }
  }
  const { words, says } = text(2)
  const has = (t) => words.filter((x) => x === t).length
  // Two values in Group a2, two values and a new part in Group b1, and the owner of Group a1 itself.
  assert.equal(has('2 changed values'), 2)
  assert.equal(has('New part'), 1)
  assert.equal(has('Owner Anna to Bo'), 1)
  assert.ok(!words.some((t) => /Ask Bo|2\.67|Comment/.test(t)), words.join(' | '))
  assert.ok(
    says.some((t) => /^5 changes are below level 2: 1 added, 4 changed values\./.test(t)),
    says.join('\n'),
  )
  // The legend has the same numbers: six values, and two capabilities with a new value of their own.
  assert.equal(has('6 changed values'), 1)
  assert.equal(has('2 capabilities with a new value'), 1)
  // One level higher, all of it is inside.
  assert.ok(text(1).words.includes('3 changed values'))
})

test('two long flat lists with other names are fast', () => {
  const words = ['Payment', 'Risk', 'Credit', 'Loan', 'Fraud', 'Card', 'Report', 'Data', 'Market', 'Trade']
  const list = (id, from) => ({
    name: 'List',
    roots: Array.from({ length: 3000 }, (_, i) => ({
      id: id + i,
      name:
        [1, 10, 100].map((d) => words[Math.floor(i / d) % 10]).join(' ') + ' ' + (from + i).toString(36),
      cost: i % 97,
    })),
  })
  const [mine, file] = [list('a', 5000), list('b', 90000)]
  const start = process.cpuUsage().user
  const plan = planUpdate(mine, file)
  assert.deepEqual(names(applyPlan(mine, plan, 'all')), names(file))
  const time = (process.cpuUsage().user - start) / 1000
  // It was 47 seconds, because each new capability looked for its place in the full list.
  assert.ok(time < 6000, 'It took ' + Math.round(time) + ' ms')
})

test('a new heading of the file is not a change of the person, also when the last file said nothing about the column', async () => {
  const csv = (heads, one) =>
    [heads, `A,One,Ann,${one},100`, 'A,Two,Bo,3,200', 'B,Three,Cy,4,300'].join('\n')
  const file = async (text) => (await openFile(new TextEncoder().encode(text))).model
  const first = withIds(await file(csv('Domain,Capability,Owner,Maturity,Cost', 2)))
  const second = await file(csv('Domain,Capability,Responsible,Maturity rating,Annual run cost', 3))
  const plan = planUpdate(first, second, { base: first })
  assert.deepEqual(
    plan.changes.map((c) => [c.kind, c.by, c.take]),
    [
      ['attribute', 'file', true],
      ['value', 'file', true],
      ['attribute', 'file', true],
    ],
  )
  const mine = applyPlan(first, plan)
  assert.equal(createAtlas(mine).measures.get('Maturity').label, 'Maturity rating')
  // The next update compares with the file as it came, and sees nothing of the person.
  const base = nextBase(first, plan, 'all')
  assert.deepEqual(planUpdate(base, mine, { exact: true, whole: true }).changes, [])
})

test('a merge keeps a new capability above all others, and also when a person takes it away', () => {
  const flat = {
    roots: [
      { id: 'a', name: 'Sales' },
      { id: 'b', name: 'Risk' },
    ],
  }
  const grouped = { roots: [{ id: 'x', name: 'Operations', cost: 100, children: flat.roots }] }
  const roots = (base, mine, theirs) => {
    const { model, conflicts } = mergeModels(base, mine, theirs)
    assert.deepEqual(conflicts, [])
    return model.roots
  }
  assert.deepEqual(roots(flat, flat, grouped), grouped.roots)
  assert.deepEqual(roots(flat, grouped, flat), grouped.roots)
  assert.deepEqual(roots(grouped, grouped, flat), flat.roots)
  assert.deepEqual(roots(grouped, flat, grouped), flat.roots)
  // The other person changed a value in the meantime.
  const value = { roots: [{ id: 'a', name: 'Sales', cost: 5 }, flat.roots[1]] }
  assert.deepEqual(roots(flat, value, grouped), [{ ...grouped.roots[0], children: value.roots }])
})

test('a merge of two full states does not take one attribute for another because of its words', () => {
  const state = (key, value) => ({
    measures: { [key]: { label: 'Rating' } },
    roots: [{ id: 'a', name: 'Sales', [key]: value }],
  })
  const { model, conflicts } = byPlan(state('x', 1), state('x', 1), state('y', 2))
  assert.deepEqual(
    [model.roots, model.measures, conflicts],
    [state('y', 2).roots, { y: { label: 'Rating' } }, []],
  )
})

test('an owner who goes to another capability keeps the id and the colour, in each order', () => {
  const roots = ['a', 'b', 'c'].map((id) => ({ id, name: 'Capability ' + id }))
  const state = (...on) => ({
    roots,
    sets: {
      units: {
        role: 'units',
        items: [
          { id: 'person-1', name: 'Alice', color: '#ff0000', capabilities: [on[0]] },
          { id: 'person-2', name: 'Bo', color: '#00ff00', capabilities: [on[1]] },
        ],
      },
    },
  })
  for (const [from, to] of [
    [state('a', 'c'), state('b', 'c')],
    [state('b', 'c'), state('a', 'c')],
    [state('a', 'b'), state('b', 'a')],
    [state('a', 'b'), state('c', 'a')],
  ]) {
    const { model, conflicts } = byPlan(from, from, to)
    assert.deepEqual([model.sets, conflicts], [to.sets, []])
  }
  // An owner without a capability still goes away.
  const none = applyEdits(state('a', 'b'), [{ do: 'list', set: 'units', id: 'a', names: [] }])
  assert.deepEqual(
    none.sets.units.items.map((i) => i.name),
    ['Bo'],
  )
})

test('one person changes a step, and the other one takes it away: a decision', () => {
  const state = (capabilities) => ({
    roots: [
      { id: 'a', name: 'Sales' },
      { id: 'b', name: 'Risk' },
    ],
    sets: { systems: { role: 'systems', items: [{ id: 's', name: 'SAP', capabilities }] } },
  })
  const [old, edited, gone] = [
    state([{ capability: 'a', cost: 10 }, 'b']),
    state([{ capability: 'a', cost: 20 }, 'b']),
    state(['b']),
  ]
  for (const [mine, theirs] of [
    [edited, gone],
    [gone, edited],
  ]) {
    const { model, conflicts } = mergeModels(old, mine, theirs)
    assert.equal(conflicts.length, 1)
    assert.deepEqual(model.sets, mine.sets, 'the own state stays until the person decides')
  }
  const { model, conflicts } = byPlan(old, old, gone)
  assert.deepEqual([model.sets, conflicts], [gone.sets, []])
})

test('two persons give the same group another order: a decision, but not when only one did', () => {
  const state = (...ids) => ({ roots: ids.map((id) => ({ id, name: 'Capability ' + id })) })
  const order = (...three) => {
    const { model, conflicts } = mergeModels(...three)
    return [model.roots.map((r) => r.id).join(''), conflicts.map((c) => c.kind)]
  }
  const [abc, bac, acb] = [state('a', 'b', 'c'), state('b', 'a', 'c'), state('a', 'c', 'b')]
  assert.deepEqual(order(abc, bac, acb), ['bac', ['order']])
  assert.deepEqual(order(abc, abc, acb), ['acb', []])
  assert.deepEqual(order(abc, acb, abc), ['acb', []])
  assert.deepEqual(order(abc, acb, acb), ['acb', []])
})

test('two systems that change their names, and a new system with an old name, stay the systems that they are', () => {
  const state = (...items) => ({
    roots: ['a', 'b'].map((id) => ({ id, name: 'Capability ' + id })),
    sets: { systems: { role: 'systems', items } },
  })
  const [x, y] = [
    { id: 'x', name: 'SAP', cost: 1, capabilities: ['a'] },
    { id: 'y', name: 'CRM', cost: 2, capabilities: ['b'] },
  ]
  const old = state(x, y)
  const swapped = state({ ...x, name: 'CRM' }, { ...y, name: 'SAP' })
  const another = state({ ...x, id: 'z', cost: 7, capabilities: ['b'] }, y)
  const sorted = (m) => [...m.sets.systems.items].sort((p, q) => (p.id < q.id ? -1 : 1))
  for (const next of [swapped, another])
    for (const [mine, theirs] of [
      [old, next],
      [next, old],
      [next, next],
    ]) {
      const { model, conflicts } = mergeModels(old, mine, theirs)
      assert.deepEqual([sorted(model), conflicts], [sorted(next), []])
    }
  // Two persons who each add the same new system have one system.
  const { model } = mergeModels(state(x), state(x, y), state(x, { ...y, id: 'crm' }))
  assert.deepEqual(
    model.sets.systems.items.map((i) => i.name),
    ['SAP', 'CRM'],
  )
})

test('one person changes a step, and the other one takes its capability away: a decision', () => {
  const state = (cost, ...roots) => ({
    roots: roots.map((id) => ({ id, name: 'Capability ' + id })),
    sets: {
      systems: {
        role: 'systems',
        items: [
          {
            id: 's',
            name: 'SAP',
            capabilities: [...(roots.includes('a') ? [{ capability: 'a', cost }] : []), 'b'],
          },
        ],
      },
    },
  })
  const [old, edited, gone] = [state(10, 'a', 'b'), state(20, 'a', 'b'), state(10, 'b')]
  for (const [mine, theirs] of [
    [edited, gone],
    [gone, edited],
  ]) {
    const { model, conflicts } = mergeModels(old, mine, theirs)
    assert.ok(conflicts.some((c) => c.says?.includes('SAP in Systems: Cost: 10 to 20')))
    assert.deepEqual(model, mine, 'the own state stays until the person decides')
  }
  const { model, conflicts } = byPlan(old, old, gone)
  assert.deepEqual([model, conflicts], [gone, []])
})

test('one person clears a value, and the other one takes the capability away: a decision', () => {
  const state = (...roots) => ({ roots: [...roots, { id: 'b', name: 'Risk' }] })
  const [old, cleared, gone] = [
    state({ id: 'a', name: 'Sales', cost: 10 }),
    state({ id: 'a', name: 'Sales' }),
    state(),
  ]
  for (const [mine, theirs] of [
    [cleared, gone],
    [gone, cleared],
  ]) {
    const { model, conflicts } = mergeModels(old, mine, theirs)
    assert.deepEqual([model, conflicts.map((c) => c.id)], [mine, ['a']])
  }
  assert.deepEqual(byPlan(old, old, gone).conflicts, [])
})

test('two systems with one name stay two, and an id goes before a name', () => {
  const state = (...items) => ({
    roots: [
      { id: 'a', name: 'Alpha' },
      { id: 'b', name: 'Beta' },
    ],
    sets: { systems: { role: 'systems', label: 'Systems', items } },
  })
  const x = { id: 'x', name: 'CRM', cost: 1, capabilities: ['a'] }
  const y = { id: 'y', name: 'CRM', cost: 2, capabilities: ['b'] }
  const old = state(x, y)
  const next = state(x, { ...y, cost: 7, capabilities: ['a', 'b'] })
  for (const [mine, theirs] of [
    [old, next],
    [next, old],
  ])
    assert.deepEqual(mergeModels(old, mine, theirs).model.sets, next.sets)
  const [first] = applyEdits(old, [{ do: 'item', set: 'systems', item: 'y', values: { cost: 5 } }]).sets
    .systems.items
  assert.deepEqual(first, x)
  // A capability with one of the two keeps it.
  const listed = applyEdits(old, [{ do: 'list', set: 'systems', id: 'b', names: ['CRM'] }])
  assert.deepEqual(listed.sets, old.sets)
  // A new name that exists makes one system of two, but not with `apart`.
  const other = state({ ...x, name: 'SAP' }, y)
  const rename = { do: 'item', set: 'systems', item: 'x', values: { name: 'CRM' } }
  assert.equal(applyEdits(other, [rename]).sets.systems.items.length, 1)
  assert.deepEqual(applyEdits(other, [{ ...rename, apart: true }]).sets, old.sets)
  // The name of the first one is the id of the second one.
  const odd = state({ ...x, name: 'y' }, { ...y, name: 'ERP' })
  const [, second] = applyEdits(odd, [{ do: 'item', set: 'systems', item: 'y', values: { cost: 5 } }]).sets
    .systems.items
  assert.equal(second.cost, 5)
})

test('a merge gives the same answer from both sides, for each pair of changes', () => {
  const old = {
    name: 'Company',
    measures: { cost: { label: 'Cost (EUR)', unit: 'EUR' }, risk: { label: 'Risk', max: 5 } },
    sets: {
      systems: {
        role: 'systems',
        label: 'Systems',
        items: [
          { id: 's', name: 'SAP', cost: 10, capabilities: [{ capability: 'a', cost: 3 }, 'b'] },
          { id: 't', name: 'CRM', capabilities: ['b'] },
        ],
      },
      owners: {
        role: 'owners',
        label: 'Owners',
        items: [
          { id: 'p', name: 'Ann', color: '#ff0000', capabilities: ['a', 'b'] },
          { id: 'q', name: 'Bo', capabilities: ['c'] },
        ],
      },
      // Without ids, a name is all that a thing has.
      units: {
        role: 'units',
        label: 'Teams',
        items: [
          { name: 'Sales team', capabilities: ['a'] },
          { id: 'r', name: 'Risk team', color: '#0000ff', capabilities: ['b', 'c'] },
        ],
      },
    },
    links: [
      { from: 'a', to: 'b', delay: 4 },
      { from: 'b', to: 'c' },
    ],
    roots: [
      {
        id: 'g',
        name: 'Group',
        cost: 9,
        children: [
          { id: 'a', name: 'Alpha', cost: 1, risk: 2 },
          { id: 'b', name: 'Beta', cost: 2 },
        ],
      },
      { id: 'c', name: 'Gamma', risk: 3 },
    ],
  }
  const alpha = (m) => m.roots[0].children[0]
  const sap = (m) => m.sets.systems.items[0]
  const ann = (m) => m.sets.owners.items[0]
  /** Each change has the thing that it changes, and a removal takes that thing away. */
  const changes = {
    'alpha: value': (m) => (alpha(m).cost = 7),
    'alpha: no value': (m) => delete alpha(m).cost,
    'alpha: new value': (m) => (alpha(m).note = 'x'),
    'alpha: name': (m) => (alpha(m).name = 'Alfa'),
    'alpha: place': (m) => m.roots.push(m.roots[0].children.shift()),
    'alpha: child': (m) => (alpha(m).children = [{ id: 'n', name: 'New' }]),
    'alpha: removed': (m) => {
      m.roots[0].children.shift()
      m.links.shift()
      sap(m).capabilities.shift()
      ann(m).capabilities.shift()
      m.sets.units.items.shift()
    },
    'sap: value': (m) => (sap(m).cost = 11),
    'sap: no value': (m) => delete sap(m).cost,
    'sap: new value': (m) => (sap(m).note = 'x'),
    'sap: name': (m) => (sap(m).name = 'SAP 4'),
    'sap: name of another one': (m) => (sap(m).name = 'CRM'),
    'sap: name that is the id of another one': (m) => (sap(m).name = 't'),
    'crm: value': (m) => (m.sets.systems.items[1].cost = 2),
    'sap: step': (m) => (sap(m).capabilities[0].cost = 5),
    'sap: step without a value': (m) => (sap(m).capabilities[0] = 'a'),
    'sap: one step less': (m) => sap(m).capabilities.shift(),
    'sap: one step more': (m) => sap(m).capabilities.push('c'),
    'sap: removed': (m) => m.sets.systems.items.shift(),
    'ann: colour': (m) => (ann(m).color = '#00ff00'),
    'ann: no colour': (m) => delete ann(m).color,
    'ann: name': (m) => (ann(m).name = 'Anna'),
    'ann: name of another one': (m) => (ann(m).name = 'Bo'),
    'bo: colour': (m) => (m.sets.owners.items[1].color = '#ffff00'),
    'bo: one more': (m) => m.sets.owners.items[1].capabilities.push('a'),
    'ann: one less': (m) => ann(m).capabilities.shift(),
    'ann: one more': (m) => ann(m).capabilities.push('c'),
    'ann: removed': (m) => m.sets.owners.items.shift(),
    'crew: colour': (m) => (m.sets.units.items[1].color = '#00ffff'),
    'crew: no colour': (m) => delete m.sets.units.items[1].color,
    'crew: name': (m) => (m.sets.units.items[1].name = 'Control'),
    'crew: removed': (m) => m.sets.units.items.pop(),
    'crew on b: less': (m) => m.sets.units.items[1].capabilities.shift(),
    'crew on a: more': (m) => m.sets.units.items[1].capabilities.push('a'),
    'link: value': (m) => (m.links[0].delay = 6),
    'link: no value': (m) => delete m.links[0].delay,
    'link: removed': (m) => m.links.shift(),
    'other: link': (m) => m.links.push({ from: 'c', to: 'a' }),
    'risk: label': (m) => (m.measures.risk.label = 'Danger'),
    'risk: label in capitals': (m) => (m.measures.risk.label = 'RISK'),
    'cost: label without its unit': (m) => (m.measures.cost.label = 'Cost'),
    'team: name in capitals': (m) => (m.sets.units.items[0].name = 'Sales Team'),
    'risk: no limit': (m) => delete m.measures.risk.max,
    'systems: label': (m) => (m.sets.systems.label = 'Apps'),
    'owners: label in capitals': (m) => (m.sets.owners.label = 'OWNERS'),
    'other: name': (m) => (m.name = 'Group'),
    'other: no name': (m) => delete m.name,
  }
  const made = Object.entries(changes).map(([name, change]) => {
    const model = structuredClone(old)
    change(model)
    return [name, model]
  })
  /** The order of the things, the links and the values does not count here. */
  const sorted = (m) => {
    const text = (x) =>
      JSON.stringify(x, (_, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
          : v,
      )
    const list = (l) => l.map(text).sort()
    const sets = Object.entries(m.sets).map(([k, s]) => [
      k,
      s.label,
      list(s.items.map((i) => ({ ...i, capabilities: list(i.capabilities) }))),
    ])
    return text([m.name, m.measures, m.roots, sets, list(m.links)])
  }
  for (const [i, [name, a]] of made.entries()) {
    for (const [mine, theirs] of [
      [old, a],
      [a, old],
    ]) {
      const { model, conflicts } = mergeModels(old, mine, theirs)
      assert.deepEqual([sorted(model), conflicts], [sorted(a), []], name)
    }
    for (const [other, b] of made.slice(i + 1)) {
      const pair = name + ' and ' + other
      const [one, two] = [mergeModels(old, a, b), mergeModels(old, b, a)]
      const open = one.conflicts.length > 0
      assert.equal(two.conflicts.length > 0, open, pair)
      if (!open) assert.equal(sorted(one.model), sorted(two.model), pair)
      // One side takes the thing away, and the other one changes it: nobody loses that without a question.
      const [x, y] = [name, other].map((n) => n.split(': '))
      if (x[0] === y[0] && x[0] !== 'other' && (x[1] === 'removed') !== (y[1] === 'removed'))
        assert.ok(open, pair)
    }
  }
})

test('a merge gives exactly the other side when one side has no change', () => {
  const state = (x, name = 'Sales') => ({
    sets: {
      owners: {
        label: 'Owner',
        role: 'units',
        items: [
          { id: 'x', name: x, color: '#aa0000', capabilities: ['a'] },
          { id: 'y', name: 'Bo', color: '#0000aa', capabilities: ['b'] },
        ],
      },
    },
    roots: [
      { id: 'a', name },
      { id: 'b', name: 'Care' },
    ],
  })
  // Two owners that now have one name, and one more space in a name: the plan sees one owner and no new name.
  for (const next of [state('Bo'), state('Ann', 'Sales ')]) {
    const old = state('Ann')
    assert.deepEqual(mergeModels(old, old, next).model, next)
    assert.deepEqual(mergeModels(old, next, old).model, next)
    assert.deepEqual(mergeModels(old, old, next).conflicts, [])
  }
})

test('a new owner from a file does not change the owner whose id is the same word', () => {
  const state = (...items) => ({
    roots: ['a', 'b'].map((id) => ({ id, name: 'Capability ' + id })),
    sets: { owners: { role: 'units', items } },
  })
  const ann = { id: 'Bo', name: 'Ann Lee', color: '#aa0000', capabilities: ['a'] }
  const next = state(ann, { name: 'Bo', color: '#0000aa', capabilities: ['b'] })
  const { model } = byPlan(state(ann), state(ann), next)
  assert.deepEqual(
    model.sets.owners.items.map((i) => [i.name, i.color, i.capabilities]),
    next.sets.owners.items.map((i) => [i.name, i.color, i.capabilities]),
  )
})

test('a group with a new name is one question when the names of its parts changed with it', () => {
  const words = ['planning', 'records', 'reporting', 'approval']
  const group = (name, spend, list = words) =>
    list.map((w, i) => ({
      L1: 'Money',
      L2: name,
      L3: name + ' ' + w,
      Cost: spend + i,
      Maturity: 1 + (i % 4),
    }))
  const model = (...rows) =>
    withIds(
      fromTable([
        ...rows.flat(),
        { L1: 'Money', L2: 'Letters', L3: 'Send a letter', Cost: 9, Maturity: 3 },
      ]),
    )
  const mine = model(group('Demurrage', 100), group('Surcharges', 200))
  // The values can change too, because the names say enough.
  const file = model(group('Late return fees', 107), group('Surcharges', 200))
  const total = (m) => leavesOf(m).reduce((a, n) => a + (n.Cost ?? 0), 0)
  for (const options of [{ base: mine }, {}]) {
    const plan = planUpdate(mine, file, options)
    assert.deepEqual(
      plan.questions.map((q) => [q.kind, q.mine.name, q.theirs.name]),
      [['pair', 'Demurrage', 'Late return fees']],
    )
    assert.ok(plan.questions[0].reasons.some((r) => /apart from the name of the group: 4 of 4/.test(r)))
    // All that depends on the answer waits for it. Without an answer, nothing counts two times.
    const waits = plan.changes.filter((c) => c.kind !== 'about')
    assert.ok(waits.length >= 5 && waits.every((c) => c.ask === plan.questions[0].key && !c.take))
    assert.equal(total(applyPlan(mine, plan)), total(mine))

    const pair = { mine: 'demurrage', theirs: 'late-return-fees' }
    const yes = planUpdate(mine, file, { ...options, pairs: [{ ...pair, same: true }] })
    assert.equal(yes.questions.length, 0)
    assert.deepEqual(
      yes.changes.filter((c) => c.kind === 'renamed').map((c) => c.to),
      ['Late return fees', ...words.map((w) => 'Late return fees ' + w)],
    )
    assert.equal(
      yes.changes.some((c) => c.kind === 'added' || c.kind === 'removed'),
      false,
    )
    const no = planUpdate(mine, file, { ...options, pairs: [{ ...pair, same: false }] })
    assert.equal(no.questions.length, 0)
    assert.deepEqual(
      ['added', 'removed', 'renamed'].map((k) => no.changes.filter((c) => c.kind === k).length),
      [5, 5, 0],
    )
    for (const plan of [yes, no]) assert.equal(total(applyPlan(mine, plan)), total(file))
  }

  // The names of the parts do not have the name of the group, but their values are the same.
  const plain = (name, list) =>
    list.map((n, i) => ({ L1: 'Money', L2: name, L3: n, Cost: 311 + 7 * i, Maturity: 1 + (i % 4) }))
  const before = model(plain('Fees', ['Send bill', 'Take money', 'Chase']), group('Surcharges', 200))
  const after = model(plain('Dues', ['Write invoice', 'Collect', 'Remind']), group('Surcharges', 200))
  const asked = planUpdate(before, after, { base: before }).questions
  assert.deepEqual(
    asked.map((q) => [q.mine.name, q.theirs.name]),
    [['Fees', 'Dues']],
  )
  assert.ok(asked[0].reasons.includes('3 of 3 parts have the same values'))

  // Another group with other parts and other values is a new one, without a question.
  const other = ['Hire a crane', 'Pay the driver', 'Clean the yard'].map((n, i) => ({
    ...{ L1: 'Money', L2: 'Yard', L3: n, Cost: 40 + i, Maturity: 4 - i },
  }))
  const third = planUpdate(before, model(other, group('Surcharges', 200)), { base: before })
  assert.deepEqual(third.questions, [])
  assert.equal(third.changes.filter((c) => c.kind === 'removed').length, 4)
})

test('a small correction in the name of a group is not a question, also when its parts have it too', () => {
  const words = ['planning', 'records', 'reporting', 'approval']
  const model = (...names) =>
    withIds(
      fromTable(
        names.flatMap((name, g) =>
          words.map((w, i) => ({
            L1: 'Yard',
            L2: name,
            L3: name + ' ' + w,
            Cost: 100 * g + 7 * i,
            Maturity: 1 + i,
          })),
        ),
      ),
    )
  const mine = model('Refer plugs', 'Mooring crews', 'Yard slots')
  const plan = planUpdate(mine, model('Reefer plugs', 'Mooring crews', 'Yard slots'), { base: mine })
  assert.deepEqual(plan.questions, [])
  assert.equal(plan.changes.length, 5)
  assert.ok(plan.changes.every((c) => c.kind === 'renamed' && c.take))
})

test('when a group surely has a new name, its parts follow without a question', () => {
  const at = (name, id) => ({
    id,
    name,
    children: ['planning', 'records', 'approval'].map((w, i) => ({
      id: id + i,
      name: name + ' ' + w,
      Cost: i + 1,
    })),
  })
  const mine = {
    name: 'M',
    roots: [{ id: 'q', name: 'Top', children: [at('Vessel', 'x7'), at('Port', 'k2')] }],
  }
  const theirs = {
    name: 'M',
    roots: [{ id: 'q', name: 'Top', children: [at('Ship', 'x7'), at('Port', 'k2')] }],
  }
  // The file gives new ids to the parts.
  theirs.roots[0].children[0].children.forEach((c, i) => (c.id = 'n9' + i))
  const plan = planUpdate(mine, theirs, { base: mine })
  assert.deepEqual(plan.questions, [])
  assert.deepEqual(
    plan.changes.map((c) => [c.kind, c.to]),
    ['Ship', 'Ship planning', 'Ship records', 'Ship approval'].map((n) => ['renamed', n]),
  )
})
