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
const names = (seats: readonly Seat[], max = 3) =>
  list(
    seats.map((s) => s.node.short),
    max,
  )
const nodes = (seats: readonly Seat[]) => seats.map((s) => s.node)

/** The seats that have the same need as this one. */
export const equals = (q: Queue, s: Seat) => q.waiting.filter((x) => x.need === s.need)

/** The first names that no equal one follows. When the first need has many seats, it is three of them. */
function leaders(q: Queue, first: readonly Seat[]) {
  const whole = [3, 2, 1].find((n) => n <= first.length && q.waiting[n]?.need !== first[n - 1].need)
  return first.slice(0, whole ?? 3)
}

export function report(c: Context, q: Queue, first: readonly Seat[]) {
  const level = levelOf(c)
  const all = q.seats.length
  if (first.length) start(c, q, first)
  else if (!q.known.length) c.find('The ' + q.noun + ' of the capabilities is not known.')
  else
    c.find(
      'No capability needs us first: the ' +
        q.noun +
        (q.known.length === 1
          ? ' of ' + q.known[0].node.short
          : ' of all ' + count(q.known.length, 'capability')) +
        ' is ' +
        q.text(0) +
        '.',
      nodes(q.known),
    )
  const bad = q.known.filter((s) => s.bad)
  const total = count(all, 'capability') + level
  if (bad.length && all === 1) c.find(bad[0].node.short + ' ' + q.one + '.', nodes(bad))
  else if (bad.length) {
    const top = shares(c, bad)
    const where =
      bad.length === 1
        ? ' It is ' + bad[0].node.short + '.'
        : top.length > 1
          ? ' ' +
            decimal(top[0].own.length) +
            ' of them ' +
            verb(top[0].own.length, 'is', 'are') +
            ' in ' +
            top[0].domain.short +
            ', and ' +
            decimal(top[1].own.length) +
            ' in ' +
            top[1].domain.short +
            '.'
          : c.atlas.domains.length > 1 && top.length
            ? ' All of them are in ' + top[0].domain.short + '.'
            : ''
    const part = bad.length === all && all > 1 ? 'All ' : decimal(bad.length) + ' of '
    c.find(part + total + ' ' + (bad.length === 1 ? q.one : q.many) + '.' + where, nodes(bad))
  } else if (q.known.length > 1) c.find('None of the ' + total + ' ' + q.one + '.')
  // The mean of the value says nothing about a cost or a date.
  if (q.mode !== 'cost' && q.mode !== 'assessed') hidden(c, q, bad)
  const empty = q.seats.filter((s) => s.need === undefined)
  if (empty.length) absent(c, q, empty)
  else if (first.length) cut(c, q, first)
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
      names(lead) +
      '. ' +
      (lead.length === 1 ? 'Its ' : 'Their ') +
      q.noun +
      ' is ' +
      list(values) +
      ', the ' +
      q.best +
      ' of all.' +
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

/** A domain that looks good by its mean, but has many bad ones inside. */
function hidden(c: Context, q: Queue, bad: readonly Seat[]) {
  const value = c.measure('value')
  const usual = (list: readonly Node[]) => mean(list.map(value.of).filter((v) => v !== undefined))
  const all = usual(c.atlas.leaves)
  const high = isHigh(value)
  const found = shares(c, bad).find(({ domain, own }) => {
    const m = usual(domain.leaves)
    return own.length > 1 && decimal(m) !== decimal(all) && (high ? m < all : m > all)
  })
  if (!found) return
  const { domain, own } = found
  c.find(
    domain.short +
      ' looks good: its mean ' +
      lower(value.label) +
      ' is ' +
      decimal(usual(domain.leaves)) +
      ', and the mean of all is ' +
      decimal(all) +
      '. But ' +
      decimal(own.length) +
      ' of its capabilities ' +
      q.many +
      '.',
    nodes(own),
  )
}

function absent(c: Context, q: Queue, empty: readonly Seat[]) {
  const gone = new Map<string, number>()
  for (const s of empty) for (const m of s.missing) gone.set(m, (gone.get(m) ?? 0) + 1)
  const parts = [...gone].sort((a, b) => b[1] - a[1])
  const top = shares(c, empty)[0]
  c.find(
    count(empty.length, 'seat') +
      verb(empty.length, ' is', ' are') +
      ' empty, because ' +
      (parts.length === 1
        ? verb(empty.length, 'it has no ', 'they have no ') + parts[0][0]
        : 'the ' +
          q.noun +
          ' is not known: ' +
          list(
            parts.map(([m, n], i) => decimal(n) + (i ? '' : verb(n, ' has', ' have')) + ' no ' + m),
            4,
          )) +
      '.' +
      (top && empty.length > 1
        ? ' ' + top.domain.short + ' has ' + decimal(top.own.length) + ' of them.'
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
