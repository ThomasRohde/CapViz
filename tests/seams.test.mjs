import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { draw } from '../dist/capviz.js'

// Some sentences gave another answer at each level of the picture, or named a winner that is not there. These tests
// count again from the files, without the code of the views.

const read = (name) => JSON.parse(readFileSync(`models/${name}.json`, 'utf8'))
const [bank, retail] = [read('universal-bank'), read('retail-bank')]

/** The tree of a model: the top level, the parent of each capability, and its own values. */
function treeOf(model) {
  const nodes = new Map()
  const visit = (n, up) => {
    nodes.set(n.id, { ...n, up })
    n.children?.forEach((c) => visit(c, n.id))
  }
  const top = model.roots.length === 1 ? model.roots[0].children : model.roots
  top.forEach((n) => visit(n, null))
  const line = (id) => (id && nodes.has(id) ? [id, ...line(nodes.get(id).up)] : [])
  const lowest = [...nodes.values()].filter((n) => !n.children?.length)
  /** The nearest value on the way up. */
  const value = (n, key) =>
    line(n.id)
      .map((id) => nodes.get(id)[key])
      .find((v) => v !== undefined)
  return { top, nodes, line, lowest, value }
}
const tree = treeOf(bank)
const keyOf = (model, role) => Object.entries(model.measures).find(([, m]) => m.role === role)[0]

const says = (model, view, options = {}) =>
  draw(model, view, { width: 1200, height: 800, ...options }).findings.map((f) => f.text)
/** One sentence, without the place of the capability in the picture. */
const one = (texts, pattern) => {
  const found = texts.filter((t) => pattern.test(t))
  assert.equal(found.length, 1, `${pattern} in ${texts.join(' ')}`)
  return found[0].replace(/ \([^()]*\)\.$/, '.')
}
/** The same sentence at each level of the picture. */
const atEach = (levels, view, pattern, options) => {
  const all = levels.map((detail) => one(says(bank, view, { ...options, detail }), pattern))
  assert.deepEqual([...new Set(all)], [all[0]])
  return all[0]
}

/** The links between neighbours in a list of capabilities, counted from the file. */
function seamsOf(model, list) {
  const { line } = treeOf(model)
  const place = (id) => list.findIndex((n) => line(id).includes(n.id))
  const seen = new Set(model.links.map((l) => l.from + ' ' + l.to))
  const seams = list.slice(1).map((n, i) => ({ names: [list[i], n], links: 0 }))
  for (const pair of seen) {
    const [a, b] = pair.split(' ').map(place)
    if (a >= 0 && b >= 0 && Math.abs(a - b) === 1) seams[Math.min(a, b)].links++
  }
  return seams
}

test('the contact map counts the same links at a seam at each level', () => {
  for (const [model, focus] of [[bank], [bank, '11'], [bank, '2'], [bank, '9.4'], [retail]]) {
    const { top, nodes } = treeOf(model)
    const seams = seamsOf(model, focus ? nodes.get(focus).children : top)
    const numbers = seams.map((s) => s.links)
    const [least, most] = [Math.min(...numbers), Math.max(...numbers)]
    for (const detail of [1, 2, 3]) {
      const texts = says(model, 'contact', { focus, detail })
      const [best, worst] = texts
      assert.match(worst, new RegExp(`\\b${most} links? `), worst)
      const worstOnes = seams.filter((s) => s.links === most)
      if (worstOnes.length === 1)
        assert.ok(worst.includes(`between ${worstOnes[0].names.map((n) => n.name).join(' and ')}: `), worst)
      else assert.ok(worst.startsWith(`${worstOnes.length} seams are the weakest`), worst)
      const bestOnes = seams.filter((s) => s.links === least)
      if (least) assert.match(best, new RegExp(`\\b${least} link`), best)
      else assert.ok(best.startsWith('No link crosses'), best)
      if (bestOnes.length > 1) assert.match(best, new RegExp(`\\b${bestOnes.length} (are|of) `), best)
      else assert.ok(best.includes(bestOnes[0].names.map((n) => n.name).join(' and ')), best)
    }
  }
})

const small = (links, sets) => ({
  roots: ['Sales', 'Product', 'Finance', 'People'].map((name) => ({
    id: name,
    name,
    children: [1, 2].map((i) => ({ id: name + i, name: `${name} part ${i}` })),
  })),
  links: links.map(([from, to]) => ({ from, to })),
  sets,
})

test('the contact map names no seam as the best or the weakest without a link that crosses it', () => {
  const inside = says(small([['Sales1', 'Sales2']]), 'contact')
  assert.match(inside[0], /^No link crosses a seam/)
  assert.doesNotMatch(inside.join(' '), /weakest|best|strongest/)
  // A link that goes over a domain does not cross the seam between two neighbours.
  const far = says(small([['Sales1', 'Finance1']]), 'contact')
  assert.doesNotMatch(far.join(' '), /weakest|best seam/)
  const [none, weak] = says(
    small([
      ['Sales1', 'Product1'],
      ['Product2', 'Sales2'],
    ]),
    'contact',
  )
  assert.match(none, /^No link crosses 2 of the 3 seams/)
  assert.match(weak, /^The weakest seam is between Sales and Product: 2 links cross it/)
  const same = says(
    small([
      ['Sales1', 'Product1'],
      ['Product1', 'Finance1'],
      ['Finance1', 'People1'],
    ]),
    'contact',
  )
  assert.match(same[0], /^Each seam .* has 1 link, so none is the best/)
  assert.doesNotMatch(same.join(' '), /weakest/)
})

test('units do the same work only when the model gives one capability to more than one of them', () => {
  const owners = new Map()
  for (const { name, capabilities } of bank.sets.units.items)
    for (const id of capabilities) owners.set(id, [...(owners.get(id) ?? []), name])
  const shared = [...owners].filter(([, names]) => names.length > 1).map(([id]) => tree.nodes.get(id))
  assert.equal(shared.length, 1)
  // The word of the model, as in the headline.
  const word = bank.sets.units.label.toLowerCase()
  assert.match(word, /s$/)
  for (const detail of [1, 2, 3])
    assert.equal(
      one(says(bank, 'patchwork', { detail }), /the same work/),
      `2 ${word} do the same work in 1 capability at level 2: ${shared[0].name}.`,
    )
  // The most units in one domain. Two of them have the same number.
  const inDomain = tree.top.map((d) => {
    const own = [...owners].filter(([id]) => tree.line(id).includes(d.id)).flatMap(([, names]) => names)
    return { name: d.short ?? d.name, units: new Set(own).size }
  })
  const most = Math.max(...inDomain.map((d) => d.units))
  const names = inDomain.filter((d) => d.units === most).map((d) => d.name)
  assert.equal(
    says(bank, 'patchwork', { detail: 1 })[0],
    `At level 1, the most ${word} work in ${names.join(' and ')}: ${most} in each.`,
  )
  // An opened part without such a capability does not say it.
  assert.doesNotMatch(says(bank, 'patchwork', { focus: '11', detail: 1 }).join(' '), /the same work/)
  const units = {
    role: 'units',
    items: ['A', 'B'].map((name, i) => ({ name, capabilities: ['Sales' + (i + 1)] })),
  }
  const apart = says(small([], { units }), 'patchwork', { detail: 1 }).join(' ')
  assert.doesNotMatch(apart, /the same work/)
  assert.match(apart, /At level 1, the most units work in Sales: 2\./)
  assert.match(apart, /6 capabilities have no owner/)
})

test('the zipper names the largest share, with the same numbers at each level', () => {
  const key = keyOf(bank, 'decision')
  const made = [...tree.nodes.values()].filter((n) => n[key] !== undefined)
  const shareIn = (list) => {
    const rows = list.map((d) => {
      const own = made.filter((n) => tree.line(n.id).includes(d.id))
      return { d, all: own.length, taken: own.filter((n) => n[key] === 'theirs').length }
    })
    return rows.sort((a, b) => b.taken / b.all - a.taken / a.all)
  }
  for (const focus of [undefined, '11', '2']) {
    const [first, second] = shareIn(focus ? tree.nodes.get(focus).children : tree.top)
    assert.ok(first.taken / first.all > second.taken / second.all)
    assert.equal(
      atEach([1, 2, 3, 'all'], 'zipper', /from the other side/, { focus }),
      `${first.d.short ?? first.d.name} takes the largest share from the other side: ${first.taken} of ${first.all} capabilities.`,
    )
    const own = made.filter((n) => !focus || tree.line(n.id).includes(focus))
    const of = (v) => own.filter((n) => n[key] === v).length
    assert.equal(
      atEach([1, 2, 3, 'all'], 'zipper', /a decision:/, { focus }),
      `All ${own.length} capabilities at level 3 have a decision: ${of('ours')} ours, ${of('theirs')} theirs and ${of('new')} new.`,
    )
  }
})

const [importance, lead, maturity, target, cost] = [
  'importance',
  'advantage',
  'maturity',
  'target',
  'cost',
].map((role) => keyOf(bank, role))

test('the fortress says when a level has no important wall, and counts the lowest level with one limit', () => {
  assert.match(
    says(bank, 'fortress', { detail: 1 })[0],
    /^No capability at level 1 has an importance of 4 or more, so no wall counts as important\.$/,
  )
  const pattern =
    /^At the lowest level, (\d+) capabilities with an importance of ([\d.]+) or more have a lead below ([\d.]+) points/
  for (const focus of [undefined, '11', '2']) {
    const text = atEach([1, 2], 'fortress', pattern, { focus })
    const [, count, floor, limit] = pattern.exec(text).map(Number)
    const own = tree.lowest.filter((n) => !focus || tree.line(n.id).includes(focus))
    const thin = (below) =>
      own.filter((n) => tree.value(n, importance) >= floor && tree.value(n, lead) < below).length
    assert.equal(count, thin(limit), text)
    // The limit of the reader is the limit at each level.
    const moved = atEach([1, 2], 'fortress', pattern, { focus, params: { limit: 35 } })
    assert.deepEqual(pattern.exec(moved).slice(1).map(Number), [thin(35), floor, 35])
  }
  const nobody = small([])
  nobody.roots.forEach((d) =>
    d.children.forEach((n, i) => Object.assign(n, i ? {} : { importance: 2, maturity: 3 })),
  )
  assert.match(says(nobody, 'fortress')[0], /^No capability is known to have an importance of/)
})

test('the first leaves to fall in autumn are those that fall', () => {
  for (const model of [bank, retail])
    for (const detail of [1, 2, 3]) {
      const scene = draw(model, 'autumn', { width: 1200, height: 800, detail })
      const [first, all] = scene.findings
      assert.match(first.text, /the first (leaf|leaves) to fall/i)
      assert.match(all.text, /in this wind/)
      assert.equal(Number(/^\d+/.exec(all.text)[0]), all.nodes.length)
      assert.ok(
        first.nodes.every((id) => all.nodes.includes(id)),
        first.text,
      )
    }
  assert.match(
    says(bank, 'autumn', { detail: 1 })[0],
    /^At level 1, the first leaves to fall are Payments and Lending\./,
  )
  const still = says(bank, 'autumn', { detail: 1, params: { wind: 0 } })
  assert.equal(still[0], 'No leaf falls in this wind.')
  assert.match(still[1], /with more wind, the first leaves to fall are/)
})

test('the word map counts the lowest level with one limit', () => {
  const pattern =
    /^At the lowest level, (\d+) capabilities are important, with a gap of ([\d.]+) or more to the target/
  for (const focus of [undefined, '11', '2']) {
    const text = atEach([1, 2, 3], 'wordmap', pattern, { focus })
    const [, count, limit] = pattern.exec(text).map(Number)
    const own = tree.lowest.filter(
      (n) =>
        (!focus || tree.line(n.id).includes(focus)) &&
        tree.value(n, importance) >= 4 &&
        tree.value(n, target) - tree.value(n, maturity) >= limit - 1e-9,
    )
    assert.equal(count, own.length, text)
  }
})

test('the orchard names one largest fruit of the lowest level', () => {
  const pattern = /^At the lowest level, the largest fruit that a ladder to (\d+)% reaches is (.*)\.$/
  for (const focus of [undefined, '11', '2']) {
    const text = atEach([1, 2, 3], 'orchard', /a ladder to/, { focus })
    const [, reach, name] = pattern.exec(text)
    const fruit = tree.lowest
      .filter((n) => !focus || tree.line(n.id).includes(focus))
      .map((n) => {
        const gap = tree.value(n, target) - tree.value(n, maturity)
        return { n, gap, value: gap * tree.value(n, importance), effort: gap * tree.value(n, cost) }
      })
      .filter((f) => f.gap > 1e-9)
      .sort((a, b) => a.effort - b.effort)
    const last = fruit[Math.ceil((fruit.length * reach) / 100) - 1].effort
    const near = fruit.filter((f) => f.effort <= last).sort((a, b) => b.value - a.value)
    assert.ok(near[0].value > near[1].value)
    assert.equal(name, near[0].n.name)
  }
})
