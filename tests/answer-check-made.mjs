import { mean, open, plain, reads, sum } from './answer-check-sentences.mjs'
import { random } from './answer-check-changes.mjs'

// Sentences made from a pattern and the data of any model. Each pattern gets the correct value, and values that people
// take by mistake: another measure, another capability, another whole. The truth comes from the plain list.

const text = (v) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 })

export function made(model, seed, rounds = 6) {
  const next = random(seed)
  const pick = (list) => list[Math.floor(next() * list.length)]
  const p = plain(model)
  const key = (role) => Object.entries(model.measures ?? {}).find(([, m]) => m.role === role)?.[0]
  const now = key('maturity'),
    goal = key('target'),
    cost = key('cost'),
    weight = key('importance')
  if (!now || !goal || !cost || !weight) return []
  const label = (k) => model.measures[k].label.toLowerCase()
  const percent = model.measures[now].unit === '%' ? '%' : ''
  const unit = model.measures[cost].unit
  // Only names that mean one thing.
  const seen = new Map()
  const note = (n) => n && seen.set(n.toLowerCase(), (seen.get(n.toLowerCase()) ?? 0) + 1)
  for (const { node } of p.all) for (const n of new Set([node.name, node.short])) note(n)
  for (const s of Object.values(model.sets ?? {})) for (const i of s.items) note(i.name)
  const words = new Set(Object.values(model.measures).map((m) => m.label.toLowerCase()))
  const clear = (n) => seen.get(n.name.toLowerCase()) === 1 && !words.has(n.name.toLowerCase())
  const leaves = p.list.filter((n) => clear(n) && typeof n[now] === 'number' && typeof n[cost] === 'number')
  const domains = model.roots.filter(clear)
  const inside = (d) => p.leavesOf(d)
  const cash = (n) => sum(inside(n).map((x) => x[cost] ?? 0))
  const level = (n) =>
    mean(
      inside(n)
        .map((x) => x[now])
        .filter((x) => typeof x === 'number'),
    )
  const all = p.list
  const whole = sum(all.map((x) => x[cost] ?? 0))
  const out = []
  const add = (kind, sentence, truth) => out.push({ kind, text: sentence, truth })
  const digits = (v) => (String(v).split('.')[1] ?? '').length
  const said = (v, told) => reads(v, told, digits(told)) || Math.abs(v - told) < 1e-9
  // On a short scale, a person sees the difference between 2 and 1.5.
  const scored = (v, told) => said(v, told) && (!!percent || Math.abs(v - told) <= 0.051)

  for (let i = 0; i < rounds; i++) {
    const a = pick(leaves),
      b = pick(leaves),
      d = pick(domains),
      e = pick(domains)
    for (const v of new Set([a[now], a[goal], b[now], Number((a[goal] - a[now]).toFixed(1))]))
      add('value', `${a.name} has a ${label(now)} of ${v}${percent}`, scored(a[now], v))
    for (const v of new Set(
      [a[goal] - a[now], a[now], a[goal], b[goal] - b[now]].map((x) => Number(x.toFixed(1))),
    ))
      if (v > 0) add('gap', `${a.name} is ${v} points below target`, scored(a[goal] - a[now], v))
    add('side', `${a.name} is below its target`, a[now] < a[goal])
    add('side', `${a.name} is above its target`, a[now] > a[goal])
    add('side', `${a.name} is not below its target`, a[now] >= a[goal])
    const n = inside(d).length
    for (const v of new Set([n, n + 1, inside(e).length, d.children.length]))
      if (v > 1 && v !== p.sizeOf(d)) add('size', `${d.name} has ${v} capabilities`, v === n)
    const shares = [cash(d) / whole, cash(e) / whole, n / all.length, a[cost] / cash(p.domainNode(a))]
    for (const v of new Set(shares.map((x) => Math.round(x * 100))))
      if (v > 0)
        add('share', `${d.name} takes ${v}% of the ${label(cost)}`, said((cash(d) / whole) * 100, v))
    for (const v of new Set([a[cost], b[cost], Math.round((a[cost] / whole) * 100)]))
      if (v > 0) add('cost', `${a.name} costs ${text(v)} ${unit}`, said(a[cost], v))
    for (const v of new Set([cash(d), cash(e), cash(d) / n].map((x) => Number(x.toFixed(1)))))
      add('cost', `${d.name} costs ${text(v)} ${unit}`, said(cash(d), v))
    if (a !== b) {
      add('more', `${a.name} costs more than ${b.name}`, a[cost] > b[cost])
      add('more', `${a.name} costs less than ${b.name}`, a[cost] < b[cost])
      add('more', `${a.name} has a higher ${label(now)} than ${b.name}`, a[now] > b[now])
      add('more', `${a.name} is weaker than ${b.name}`, a[now] < b[now])
      const both = Number((a[cost] + b[cost]).toFixed(1))
      add('both', `${a.name} and ${b.name} cost ${text(both)} ${unit} together`, true)
      add(
        'both',
        `${a.name} and ${b.name} cost ${text(a[cost])} ${unit} together`,
        said(a[cost] + b[cost], a[cost]),
      )
    }
    if (d !== e) {
      const r = cash(d) / cash(e)
      if (Math.abs(r - 2) > 0.2 || Math.abs(r - 2) < 0.04)
        add('times', `${d.name} costs twice as much as ${e.name}`, Math.abs(r - 2) < 0.1)
      add('times', `${d.name} costs more than twice as much as ${e.name}`, r > 2)
      add('place', `${a.name} is in ${d.name}`, p.domainNode(a) === d)
      add('place', `${a.name} is in ${p.domainNode(a).name}`, true)
    }
    const total = all.length
    const count = (test) => all.filter(test).length
    const x = pick([...new Set(all.map((y) => y[now]).filter((y) => typeof y === 'number'))])
    const low = count((y) => y[now] < x)
    const same = count((y) => y[now] === x)
    const high = count((y) => y[now] < x && y[weight] >= 4)
    for (const v of new Set([low, same, high, total - low]))
      if (v > 1) {
        add('count', `${v} of ${total} capabilities have a ${label(now)} below ${x}${percent}`, v === low)
        add('count', `${v} capabilities have a ${label(now)} of ${x}${percent}`, v === same)
        add(
          'count',
          `${v} capabilities have a ${label(now)} below ${x}${percent} and a ${label(weight)} of 4 or more`,
          v === high,
        )
      }
    add(
      'part',
      `${Math.round((low / total) * 100)}% of the capabilities have a ${label(now)} below ${x}${percent}`,
      true,
    )
    add(
      'part',
      `${low}% of the capabilities have a ${label(now)} below ${x}${percent}`,
      said((low / total) * 100, low),
    )
    const under = inside(d).filter((y) => y[now] < y[goal]).length
    add('in', `${under} of the ${n} capabilities in ${d.name} are below target`, true)
    add('in', `${under + 1} of the ${n} capabilities in ${d.name} are below target`, false)
    add('all', `All capabilities in ${d.name} are below target`, under === n)
    add('all', `No capability in ${d.name} is below target`, under === 0)
    add('all', `Most capabilities in ${d.name} are below target`, under * 2 > n)
    for (const [word, sign] of [
      ['highest', 1],
      ['lowest', -1],
    ]) {
      const best = (list, of, it) => list.every((y) => y === it || sign * (of(it) - of(y)) > 1e-9)
      add(
        'top',
        `${a.name} has the ${word} ${label(now)} of all capabilities`,
        best(
          all.filter((y) => typeof y[now] === 'number'),
          (y) => y[now],
          a,
        ),
      )
      add('top', `${d.name} has the ${word} mean ${label(now)} of all domains`, best(model.roots, level, d))
      add('top', `${d.name} has the ${word} ${label(cost)} of all domains`, best(model.roots, cash, d))
    }
    const links = model.links ?? []
    const needs = new Set(links.filter((l) => l.to === a.id).map((l) => l.from)).size
    const feeds = new Set(links.filter((l) => l.from === a.id).map((l) => l.to)).size
    if (links.length && needs !== feeds && needs > 1 && feeds > 1) {
      add('needs', `${a.name} needs ${needs} other capabilities`, true)
      add('needs', `${feeds} other capabilities need ${a.name}`, true)
      add('needs', `${a.name} needs ${feeds} other capabilities directly`, false)
    }
  }
  const averages = [now, goal].map((k) =>
    Number(mean(all.map((y) => y[k]).filter((y) => typeof y === 'number')).toFixed(1)),
  )
  add('mean', `The mean ${label(now)} is ${averages[0]}${percent}`, true)
  add('mean', `The mean ${label(now)} is ${averages[1]}${percent}`, scored(averages[0], averages[1]))
  add('mean', `The mean ${label(goal)} is ${averages[0]}${percent}`, scored(averages[0], averages[1]))
  add('mean', `The total ${label(cost)} is ${text(Number(whole.toFixed(1)))} ${unit}`, true)
  add('mean', `The total ${label(cost)} is ${text(Number((whole / all.length).toFixed(1)))} ${unit}`, false)
  const row = [...model.roots].sort((x, y) => cash(y) - cash(x))
  if (row.length > 3 && clear(row[1]) && clear(row[2]) && cash(row[1]) > cash(row[2])) {
    add('rank', `${row[1].name} is the second most expensive domain`, true)
    add('rank', `${row[2].name} is the second most expensive domain`, false)
  }
  return out
}
export { open }
