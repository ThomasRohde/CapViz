import type { Node } from '../model/types.js'
import { path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { range } from '../scene/geometry.js'
import { levelOf, matesOf } from './tenants-homes.js'
import type { Homes, House, Part, Tenant } from './tenants-homes.js'
import { glow } from './tenants-art.js'
import type { Tones } from './tenants-art.js'
import { lower } from './parts.js'
import { count, list } from './view.js'
import type { Bound, Context } from './view.js'

/** What each sentence needs. */
interface Say {
  c: Context
  homes: Homes
  weight: Bound | undefined
  /** True when nothing below the houses has a system, so each house is one part. */
  same: boolean
  /** A number of houses or of parts in words, such as "405 capabilities at level 3". */
  houses: (n: number) => string
  parts: (n: number) => string
  /** The words for the place of the parts, such as " at level 3". */
  tail: string
  /** Two systems do the same work only when they are on one layer. */
  layer: string
  /** The part of the model that the reader opened, such as " in Payments". Systems can do more outside it. */
  inside: string
}
function sayOf(c: Context, homes: Homes): Say {
  const { atlas } = c
  const focus = atlas.options.focus === undefined ? undefined : atlas.trail[atlas.trail.length - 1]?.name
  const inside = focus ? ' in ' + focus : ''
  const whole = !focus && atlas.leaves.every((l) => !atlas.below(l))
  const domains = !whole && atlas.leaves.every((l) => l.domain === l) && atlas.topLevel === 'domain'
  const own = whole ? '' : ' at level ' + levelOf(atlas) + inside
  const same = homes.parts.length === homes.houses.length
  const tail = same ? own : (homes.lowest ? ' at the lowest level' : ' at level ' + homes.level) + inside
  const words = (n: number, end: string) =>
    domains && end === own ? count(n, 'domain') : count(n, 'capability', 'capabilities') + end
  return {
    c,
    homes,
    weight: c.maybe('importance'),
    same,
    houses: (n) => words(n, own),
    parts: (n) => words(n, tail),
    tail,
    layer: homes.layered ? ' on one layer' : '',
    inside,
  }
}

/** Some of all, with the correct verb: "3 of the 90 capabilities have", "Each of the 90 capabilities has". */
function some(n: number, total: number, words: (n: number) => string) {
  if (total === 1) return 'The only ' + words(1).replace(/^1 /, '') + ' has'
  if (total === 2 && n === 2) return 'Both ' + words(2).replace(/^2 /, '') + ' have'
  if (n === total) return 'Each of the ' + words(total) + ' has'
  return (n === 1 ? 'One' : n) + ' of the ' + words(total) + (n === 1 ? ' has' : ' have')
}

interface Row {
  node: Node
}
/** The most important first. Without an importance, the order of the model stays. */
const ranked = <T extends Row>(rows: readonly T[], { weight }: Say) =>
  weight ? [...rows].sort((a, b) => (weight.of(b.node) ?? -1) - (weight.of(a.node) ?? -1)) : [...rows]
const names = (rows: readonly Row[], { c }: Say) => list(rows.map((r) => c.names(r.node)[0]))
/** The visible capabilities that hold these parts. */
const shown = (rows: readonly Row[], { c }: Say) => [
  ...new Set(rows.flatMap((r) => c.atlas.visible(r.node.id) ?? [])),
]
const crowd = (parts: readonly Part[]) => Math.max(0, ...parts.map((p) => p.same.length))

type Sentence = [text: string, nodes: Node[]]

export function findings(c: Context, homes: Homes, chosen: Tenant | undefined) {
  const say = sayOf(c, homes)
  if (homes.houses.every((h) => !h.floors)) {
    c.find('No capability has a known system.')
    return
  }
  const all = [
    chosen && lives(chosen, say),
    overlap(say),
    // The other sentences are about the full picture, but a reader who chose a system asks about that one.
    ...(chosen ? [] : [never(say), gaps(say), leaving(say), highest(say), largest(say)]),
  ]
  for (const sentence of all.filter((q) => !!q).slice(0, 4)) c.find(...sentence)
}

/** Where the chosen system lives, and whether others do its work there. */
function lives(t: Tenant, say: Say): Sentence {
  const { houses, parts } = say.homes
  const at = houses.filter((h) => h.flats.some((f) => f.tenants.includes(t)))
  const own = parts.filter((p) => p.tenants.includes(t))
  const mates = (p: Part) => p.tenants.filter((o) => o !== t && o.layer === t.layer)
  const more = own.filter((p) => mates(p).length)
  const layer = say.layer && ' on the same layer'
  const where =
    t.homes < 3
      ? names(at, say)
      : (t.homes === houses.length ? 'each' : t.homes) + ' of the ' + say.houses(houses.length)
  const others = !more.length
    ? 'No other system' + layer + ' does this work.'
    : own.length === 1
      ? list(mates(own[0]).map((o) => o.name)) +
        ' ' +
        (mates(own[0]).length === 1 ? 'does' : 'do') +
        ' the same work.'
      : some(more.length, own.length, (n) => say.parts(n) + ' in its work') +
        ' another system' +
        layer +
        ' too.'
  const start = t.leaves ? t.name + ' must leave. It supports ' : t.name + ' supports '
  return [start + where + '. ' + others, at.map((h) => h.node)]
}

/** The systems with no work of their own. To stop one of them leaves no gap. */
function never(say: Say): Sentence | undefined {
  const { homes, inside } = say
  const work = new Map<Tenant, Part[]>()
  for (const p of homes.parts) for (const t of p.tenants) work.set(t, [...(work.get(t) ?? []), p])
  const alone = (p: Part, t: Tenant) => !p.tenants.some((o) => o !== t && o.layer === t.layer)
  const all = [...work]
    .filter(([t, parts]) => !parts.some((p) => alone(p, t)))
    .sort(([a, x], [b, y]) => y.length - x.length || a.item.index - b.item.index)
  if (!all.length) return undefined
  const one = all.length === 1
  const who = list(all.map(([t]) => t.name))
  return [
    (one
      ? who + ' never works alone' + inside
      : all.length === work.size
        ? 'No system' + inside + ' works alone'
        : all.length + ' of the ' + count(work.size, 'system') + inside + ' never work alone') +
      ': ' +
      (one ? 'each capability that it supports' : 'each capability that they support') +
      ' has another system' +
      (say.layer && ' on the same layer') +
      ' too.' +
      (one || all.length === work.size ? '' : ' They are ' + who + '.'),
    shown(
      all.flatMap(([, parts]) => parts),
      say,
    ),
  ]
}

/** The systems that support the most, for a model that has not much else to say. */
function largest(say: Say): Sentence | undefined {
  const { tenants, houses } = say.homes
  const most = tenants[0]?.homes ?? 0
  const tops = tenants.filter((t) => t.homes === most)
  if (most < 2 || tops.length > 3 || tenants.length < 2) return undefined
  const all = most === houses.length
  return [
    list(tops.map((t) => t.name)) +
      (tops.length > 1
        ? ' support the most capabilities: ' +
          (all ? (most === 2 ? 'both' : 'all ' + most) : most + ' each') +
          '.'
        : all
          ? ' supports ' +
            (most === 2 ? 'both ' + say.houses(2).replace(/^2 /, '') : 'each of the ' + say.houses(most)) +
            '.'
          : ' supports ' + most + ' of the ' + say.houses(houses.length) + ', more than any other system.'),
    houses.filter((h) => h.flats.some((f) => f.tenants.some((t) => tops.includes(t)))).map((h) => h.node),
  ]
}

/**
 * The highest houses, and whether their tenants really do the same work. Without parts and layers, a high
 * house is the same as a large overlap, so there is no more to say.
 */
function highest(say: Say): Sentence | undefined {
  const { houses, layered } = say.homes
  const most = Math.max(...houses.map((h) => h.floors))
  const tops = ranked(
    houses.filter((h) => h.floors === most),
    say,
  )
  if ((say.same && !layered) || tops.length > 3 || most < 2) return undefined
  const worst = Math.max(...tops.map((h) => crowd(h.parts)))
  const whole = tops.every((h) => h.parts.length < 2)
  const but =
    worst === most
      ? ''
      : whole
        ? worst < 2
          ? ' But each of these systems is on its own layer.'
          : ' But no layer has more than ' + worst + ' of them.'
        : ' But no part of this work has ' +
          (worst < 2 ? 'two systems' : 'more than ' + worst) +
          say.layer +
          '.'
  const one = tops.length === 1
  return [
    names(tops, say) +
      (one ? ' has' : ' have') +
      ' the most systems: ' +
      most +
      (one ? '.' : ' each.') +
      but,
    tops.map((h) => h.node),
  ]
}

/** The single parts where two systems or more do the same work. */
function overlap(say: Say): Sentence {
  const { parts } = say.homes
  const rows = parts.filter((p) => p.same.length > 1)
  if (!rows.length)
    return [
      'No capability' + say.tail + ' has two systems' + say.layer + ', so the model shows no overlap.',
      [],
    ]
  const most = crowd(rows)
  const tops = ranked(
    rows.filter((p) => p.same.length === most),
    say,
  )
  const start = some(rows.length, parts.length, say.parts) + ' two systems or more' + say.layer
  const one = tops.length === 1
  return [
    start +
      (tops.length === rows.length && most === 2
        ? ': ' + names(tops, say) + '.'
        : '. ' +
          names(tops, say) +
          (one ? ' has' : ' have') +
          ' the most: ' +
          most +
          (one ? '.' : ' each.')),
    shown(tops, say),
  ]
}

/** Work without a known system. */
function gaps(say: Say): Sentence | undefined {
  const { houses, parts } = say.homes
  const empty = ranked(
    houses.filter((h) => !h.floors),
    say,
  )
  const vacant = parts.filter((p) => !p.tenants.length)
  if (empty.length)
    return [
      some(empty.length, houses.length, say.houses) +
        ' no known system: ' +
        names(empty, say) +
        '.' +
        // A house with one system can still have parts without any.
        (houses.some((h) => h.floors && h.vacant.length)
          ? ' ' + some(vacant.length, parts.length, say.parts) + ' none.'
          : ''),
      empty.map((h) => h.node),
    ]
  if (!vacant.length) return undefined
  return [
    some(houses.length, houses.length, say.houses) +
      ' a known system, but ' +
      lower(some(vacant.length, parts.length, say.parts)) +
      ' none.',
    houses.filter((h) => h.vacant.length).map((h) => h.node),
  ]
}

/** The systems that must leave, and the parts where nobody stays. */
function leaving(say: Say): Sentence | undefined {
  const { tenants, parts } = say.homes
  const all = tenants.filter((t) => t.leaves)
  if (!all.length) return undefined
  const one = all.length === 1
  const who = (one ? all[0].name : all.length + ' systems') + ' must leave. '
  const lost = ranked(
    parts.filter((p) =>
      p.tenants.some((t) => t.leaves && !p.tenants.some((o) => o.layer === t.layer && !o.leaves)),
    ),
    say,
  )
  if (!lost.length)
    return [
      who +
        'Each capability that ' +
        (one ? 'it supports' : 'they support') +
        ' has another system' +
        (say.layer && ' on the same layer') +
        ' that stays.',
      shown(
        parts.filter((p) => p.tenants.some((t) => t.leaves)),
        say,
      ),
    ]
  return [
    who +
      'After that, ' +
      say.parts(lost.length).replace(/^1 /, 'one ') +
      (lost.length === 1 ? ' has' : ' have') +
      (say.layer ? ' a layer without a system: ' : ' no system: ') +
      names(lost, say) +
      '.',
    shown(lost, say),
  ]
}

/** The values for the tooltip. It has all names, also those without room in the picture. */
export function notes(c: Context, homes: Homes) {
  for (const h of homes.houses) {
    const all = h.flats.flatMap((f) => f.tenants)
    if (all.length)
      c.note(
        h.node,
        all.length > 1 ? 'Tenants' : 'Tenant',
        list(
          all.map((t) => t.name),
          16,
        ),
      )
    noteParts(c, h, homes.layered)
    const leaving = all.filter((t) => t.leaves)
    if (leaving.length)
      c.note(
        h.node,
        'Must leave',
        list(
          leaving.map((t) => t.name),
          6,
        ),
      )
  }
}
function noteParts(c: Context, h: House, layered: boolean) {
  if (h.parts.length < 2) return
  const worst = h.parts.reduce((a, b) => (b.same.length > a.same.length ? b : a))
  if (worst.same.length > 1)
    c.note(
      h.node,
      'Most in one part' + (layered ? ' and layer' : ''),
      worst.node.short + ', ' + worst.same.length,
    )
  if (h.vacant.length) c.note(h.node, 'Parts without a system', h.vacant.length + ' of ' + h.parts.length)
}

/** What the legend says about the picture. */
export interface Seen {
  /** Some floors are thin, and some go through two or more houses. */
  thin: boolean
  long: boolean
}

/** The legend has only what is in the picture. */
export function legend(c: Context, t: Tones, homes: Homes, chosen: Tenant | undefined, seen: Seen) {
  const { houses, layered, most } = homes
  const wall = c.tint(c.quiet, 0.25)
  const art = (label: string, width: number, ...marks: Child[]) =>
    c.legends.push({ type: 'art', label, width, height: 22, marks: marks.flat() as Mark[] })
  if (chosen) art('Floor of ' + chosen.name, 24, rect(1, 5, 22, 12, { fill: t.chosen }))
  else
    art(
      // One short sentence, because a second row of the legend takes the room of the names.
      'One floor is one system' +
        (seen.thin ? ' (thin: no room for a name)' : seen.long ? ', also through many houses' : ''),
      seen.long ? 42 : 24,
      rect(1, 3, seen.long ? 40 : 22, 16, { fill: wall }),
      seen.thin && [4.4, 7.4].map((y) => rect(3, y, seen.long ? 36 : 18, 2, { fill: t.pane })),
      rect(3, seen.thin ? 10.4 : 5, seen.long ? 36 : 18, seen.thin ? 7 : 12, { fill: t.pane }),
      seen.long && path('M15 3V19M27 3V19', { stroke: wall, 'stroke-width': 1 }),
    )
  // With one part in each house, the part is the capability.
  const part = homes.parts.length === houses.length ? 'capability' : 'part'
  const steps = [...new Set([2, Math.round((most + 2) / 2), most])]
  if (chosen && houses.some((h) => matesOf(h, chosen).size > 1))
    art(
      'Yellow: does the same work' + (layered ? ', on the same layer' : ''),
      24,
      rect(1, 3, 22, 16, { fill: wall }),
      rect(3, 5, 18, 12, { fill: glow(t, 2, 2) }),
    )
  else if (!chosen && most > 1)
    art(
      'systems support the same ' + part + (layered ? ' on the same layer' : ''),
      steps.length * 20 + 2,
      steps.map((k, i) => [
        rect(1 + i * 20, 3, 19, 16, { fill: wall }),
        rect(2.5 + i * 20, 4.5, 16, 13, { fill: glow(t, k, most) }),
        c.label(10.5 + i * 20, 15.3, String(k), 12, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: t.litInk,
        }),
      ]),
    )
  // The words of the model say why the system must leave.
  // After a choice, only the systems that do the same work have their shutters.
  const leaving = houses.flatMap((h) => {
    const near = chosen && matesOf(h, chosen)
    return h.flats.flatMap((f) =>
      f.tenants.filter((q) => q.leaves && q !== chosen && (!near || near.has(q))),
    )
  })
  const states = [...new Set(leaving.flatMap((q) => q.item.state ?? []))]
  if (states.length)
    art(
      'Shutter: must leave (' + list(states.map(lower)) + ')',
      24,
      rect(1, 4, 22, 14, { fill: t.shutter }),
      path(
        range(3)
          .map((i) => 'M1 ' + (7.5 + i * 3.5) + 'H23')
          .join(''),
        { stroke: t.slat, 'stroke-width': 1 },
      ),
    )
  if (houses.some((h) => h.floors && h.vacant.length))
    art(
      'Dark window: a part with no system',
      24,
      rect(1, 7, 22, 9, { fill: wall }),
      rect(4, 9, 6, 5, { fill: t.cellar }),
      rect(14, 9, 6, 5, { fill: t.cellar }),
    )
}
