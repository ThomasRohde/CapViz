import { allOf, sentence } from '../model/count.js'
import type { Node } from '../model/types.js'
import { mean } from '../scene/geometry.js'
import { lower } from './parts.js'
import { isHigh } from './stadium-need.js'
import type { Queue, Seat } from './stadium-need.js'
import { count, decimal, list } from './view.js'
import type { Context } from './view.js'

/** What the seats are: all capabilities of the lowest level, or those of a higher level. */
export function levelOf(c: Context) {
  const { atlas } = c
  if (atlas.leaves.some((l) => atlas.below(l) > 0))
    return ' at level ' + (atlas.trail.length + (atlas.options.level ?? atlas.levels.length))
  return atlas.levels.length > 3 || atlas.total > 1000 ? ' at the lowest level' : ''
}

const verb = (n: number, one: string, many: string) => (n === 1 ? one : many)
/** Names in a sentence. With an "and" inside a name, all of them get quotes. */
function names(words: readonly string[], max = 3) {
  const mixed = words.length > 1 && words.slice(0, max).some((w) => /,| and /.test(w))
  return list(mixed ? words.map((w) => '“' + w + '”') : [...words], max)
}
const nodes = (seats: readonly Seat[]) => seats.map((s) => s.node)

/** The seats that have the same need as this one. */
export const equals = (q: Queue, s: Seat) => q.waiting.filter((x) => x.need === s.need)

/** The first names that no equal one follows. When the first need has many seats, it is three of them. */
function leaders(q: Queue, first: readonly Seat[]) {
  const whole = [3, 2, 1].find((n) => n <= first.length && q.waiting[n]?.need !== first[n - 1].need)
  return first.slice(0, whole ?? 3)
}

/** At most four sentences: where to start, what the first ones have in common, how many, and what is unknown. */
export function report(c: Context, q: Queue, first: readonly Seat[]) {
  if (first.length) start(c, q, first)
  else nothing(c, q)
  together(c, q, first)
  const bad = q.known.filter((s) => s.bad)
  many(c, q, bad)
  const empty = q.seats.filter((s) => s.need === undefined)
  const last = empty.length && q.known.length ? absent : cut
  // The mean of the value says nothing about a cost or a date.
  if (c.findings.length < 3 && q.mode !== 'cost' && q.mode !== 'assessed') hidden(c, q, bad)
  if (last === absent) absent(c, q, empty)
  else if (first.length) cut(c, q, first)
}

function nothing(c: Context, q: Queue) {
  const { known, noun } = q
  if (!known.length)
    c.find('No capability has a known ' + noun + ', so the first one is not known: ' + lacks(q.seats) + '.')
  else
    c.find(
      'No capability needs us first: the ' +
        noun +
        (known.length === 1
          ? ' of ' + known[0].node.short
          : ' of all ' + count(known.length, 'capability')) +
        (known.length < q.seats.length && known.length > 1 ? ' with values' : '') +
        ' is ' +
        q.text(0) +
        '.',
      nodes(known),
    )
}

/** How many pass the border of the rule, and in which domains. */
function many(c: Context, q: Queue, bad: readonly Seat[]) {
  const all = q.seats.length
  const total = count(all, 'capability') + levelOf(c)
  const none = (n: number, words: string) =>
    n === 2 ? 'Neither ' + words.replace(/^2 capabilities/, 'capability') : 'None of the ' + words
  if (!bad.length) {
    if (q.known.length > 1 && q.known.length === all) c.find(none(all, total) + ' ' + q.one + '.')
    else if (q.known.length > 1)
      c.find(
        none(q.known.length, count(q.known.length, 'capability')) +
          ' with a known ' +
          q.noun +
          ' ' +
          q.one +
          '.',
      )
    return
  }
  if (all === 1) return c.find(bad[0].node.short + ' ' + q.one + '.', nodes(bad))
  // One without a value can also pass the border. Nobody knows it, so it is not in the total.
  const lost = q.known.length < all
  const known = count(q.known.length, 'capability') + levelOf(c)
  const part =
    (bad.length < q.known.length
      ? decimal(bad.length) + (levelOf(c) || lost ? ' of the ' : ' of ') + known
      : sentence(allOf(q.known.length, 'capability', 'capabilities')) + levelOf(c)) +
    (lost ? ' with a known ' + q.noun : '')
  c.find(part + ' ' + (bad.length === 1 ? q.one : q.many) + '.' + whereOf(c, bad), nodes(bad))
}

/** The one or two domains with the most of them. Domains with the same number have no order, so they get no name. */
function whereOf(c: Context, bad: readonly Seat[]) {
  if (bad.length === 1) return ' It is ' + bad[0].node.short + '.'
  const [a, b, next] = shares(c, bad)
  if (!a || c.atlas.domains.length === 1) return ''
  if (!b) return (bad.length === 2 ? ' Both' : ' All') + ' of them are in ' + a.domain.short + '.'
  const [x, y, z] = [a.own.length, b.own.length, next?.own.length ?? 0]
  if (x === y) return ''
  const start = ' ' + decimal(x) + ' of them ' + verb(x, 'is', 'are') + ' in ' + a.domain.short
  return start + (y > z && y > 1 ? ', and ' + decimal(y) + ' in ' + b.domain.short : '') + '.'
}

/** Many of the first names can be parts of one capability. Then one owner can start with all of them. */
function together(c: Context, q: Queue, first: readonly Seat[]) {
  // Equal ones are on the field because of a rule for equal ones, so their place says nothing.
  if (first.length < 5 || drawn(q, first)?.own === first.length) return
  const inside = new Map<Node, Seat[]>()
  for (const s of first)
    for (const p of c.atlas.path(s.node).slice(1, -1))
      if (!p.implicit) inside.set(p, [...(inside.get(p) ?? []), s])
  const all = q.seats.length
  const [best] = [...inside]
    // Three names that stand together by chance say nothing.
    .filter(([p, own]) => own.length >= 3 && own.length / first.length > (3 * p.leaves.length) / all)
    .sort((a, b) => b[1].length - a[1].length || a[0].leaves.length - b[0].leaves.length)
  if (!best) return
  const [node, own] = best
  c.find(
    decimal(own.length) +
      ' of the ' +
      count(first.length, 'name') +
      ' on the field are parts of ' +
      node.short +
      ', in ' +
      node.domain.short +
      '. It has ' +
      decimal(node.leaves.length) +
      ' of the ' +
      count(all, 'seat') +
      '.',
    nodes(own),
  )
}

function start(c: Context, q: Queue, first: readonly Seat[]) {
  const top = equals(q, first[0])
  if (top.length > first.length && first.length > 1) {
    // Many capabilities share the first place, so no three of them come first.
    const next = q.waiting[first.length]
    c.find(
      count(top.length, 'capability') +
        ' share the first place: their ' +
        q.noun +
        ' is ' +
        q.text(top[0].need!) +
        ', the ' +
        q.best +
        ' of all. The field shows ' +
        decimal(first.length) +
        ' of them, and ' +
        q.decides(first[first.length - 1], next) +
        ' decides which.',
      nodes(top),
    )
    return
  }
  const lead = leaders(q, first)
  const last = lead[lead.length - 1]
  const needs = lead.map((s) => s.need!)
  const all = needs.map((v, i) => (i < needs.length - 1 ? q.number(v) : q.text(v)))
  const values = new Set(needs.map(q.number)).size === 1 ? all.slice(-1) : all
  const same = equals(q, last).length - lead.filter((s) => s.need === last.need).length
  c.find(
    'Start with ' +
      names(lead.map((s) => s.node.short)) +
      '. ' +
      (lead.length === 1 ? 'Its ' : 'Their ') +
      q.noun +
      ' is ' +
      list(values) +
      (q.seats.length === 1
        ? '.'
        : q.known.length === 1
          ? ', the only one that is known.'
          : ', the ' + q.best + ' of all.') +
      (same > 0 ? ' ' + count(same, 'other') + verb(same, ' has', ' have') + ' the same value.' : ''),
    nodes(lead),
  )
}

/** The domains with their seats of a list, the largest number first. */
function shares(c: Context, seats: readonly Seat[]) {
  if (c.atlas.domains.every((d) => !d.children.length)) return []
  return c.atlas.domains
    .map((domain) => ({ domain, own: seats.filter((s) => s.node.domain === domain) }))
    .filter((x) => x.own.length)
    .sort((a, b) => b.own.length - a.own.length)
}

/**
 * A domain that looks good by its mean, but has more bad ones than its size explains. A small difference of two
 * means is not something that a reader can see, so it does not count.
 */
function hidden(c: Context, q: Queue, bad: readonly Seat[]) {
  const value = c.measure('value')
  const usual = (list: readonly Node[]) => mean(list.map(value.of).filter((v) => v !== undefined))
  const all = usual(c.atlas.leaves)
  const least = (value.high - value.low) * 0.05
  const found = shares(c, bad).find(({ domain, own }) => {
    const better = (usual(domain.leaves) - all) * (isHigh(value) ? -1 : 1)
    return (
      own.length > 1 && better >= least && own.length / domain.leaves.length > bad.length / q.seats.length
    )
  })
  if (!found) return
  const { domain, own } = found
  c.find(
    'The mean ' +
      lower(value.label) +
      ' of ' +
      domain.short +
      ' looks good: ' +
      decimal(usual(domain.leaves)) +
      ', and ' +
      decimal(all) +
      ' for all. But ' +
      decimal(own.length) +
      ' of its ' +
      count(domain.leaves.length, 'capability') +
      ' ' +
      q.many +
      '.',
    nodes(own),
  )
}

/** "246 have no maturity and 101 no target" */
function lacks(empty: readonly Seat[]) {
  const gone = new Map<string, number>()
  for (const s of empty) for (const m of s.missing) gone.set(m, (gone.get(m) ?? 0) + 1)
  return list(
    [...gone]
      .sort((a, b) => b[1] - a[1])
      .map(([m, n], i) => decimal(n) + (i ? '' : verb(n, ' has', ' have')) + ' no ' + m),
    4,
  )
}

function absent(c: Context, q: Queue, empty: readonly Seat[]) {
  const why = new Set(empty.flatMap((s) => s.missing))
  const [top, next] = shares(c, empty)
  c.find(
    count(empty.length, 'seat') +
      verb(empty.length, ' is', ' are') +
      ' empty, because ' +
      (why.size === 1
        ? verb(empty.length, 'it has no ', 'they have no ') + [...why][0]
        : 'the ' + q.noun + ' is not known: ' + lacks(empty)) +
      '.' +
      (top && empty.length > 1 && top.own.length > (next?.own.length ?? 0) && c.atlas.domains.length > 1
        ? ' ' + top.domain.short + ' has ' + (next ? decimal(top.own.length) : 'all') + ' of them.'
        : ''),
    nodes(empty),
  )
}

/** The names on the field end between equal ones: say what decides. */
export function drawn(q: Queue, first: readonly Seat[]) {
  const last = first[first.length - 1]
  if (!last) return undefined
  const all = equals(q, last)
  const own = first.filter((s) => s.need === last.need).length
  return all.length > own ? { all, own, last, next: q.waiting[first.length] } : undefined
}
function cut(c: Context, q: Queue, first: readonly Seat[]) {
  const d = drawn(q, first)
  // When all names are equal, the first finding says it.
  if (!d || d.own === first.length) return
  c.find(
    count(d.all.length, 'capability') +
      ' have the same ' +
      q.noun +
      ' as the last name on the field. The field shows ' +
      decimal(d.own) +
      ' of them, and ' +
      q.decides(d.last, d.next) +
      ' decides which.',
    nodes(d.all),
  )
}
