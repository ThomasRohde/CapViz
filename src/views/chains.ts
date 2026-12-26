import type { Node } from '../model/types.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { g } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import {
  chainRoles,
  floorOf,
  hang,
  isKnown,
  isWhole,
  nounOf,
  repairsOf,
  same,
  setsOf,
  tally,
  yardOf,
} from './chains-model.js'
import type { Chain, Part, Repair, Yard } from './chains-model.js'
import { beamGap, planOf, signOf } from './chains-plan.js'
import type { Hung, Plan } from './chains-plan.js'
import { backdrop, beamOf, loadOf, numberFill, percent, quayOf, ropes, sizeOf } from './chains-scene.js'
import type { Board, Signs } from './chains-scene.js'
import { coil, crack, disc, doubt, front, missing, side, steel, tonesOf } from './chains-steel.js'
import type { Tones } from './chains-steel.js'
import { halo, lower } from './parts.js'
import { findings } from './chains-words.js'
import { decimal, defineView } from './view.js'
import type { Context, Data } from './view.js'

/** The level that the sets are about. Deeper parts are in the words of the tooltip and the findings. */
const levelOf = (data: Data) => Math.max(...setsOf(data).map((s) => data.atlas.deepest({ set: s.id })))

const plansOf = (data: Data, yard: Yard): Repair[] =>
  data.atlas.memo('chains repairs ' + yard.set.id + JSON.stringify(data.encoding), () => repairsOf(yard))

export const chains = defineView({
  id: 'chains',
  title: 'Weakest link',
  question: 'Which goal breaks first, and at which capability?',
  family: 'strategy',
  guide:
    'A load is a goal, and its links are the capabilities that it needs. The strength of a link is its maturity divided by its target. A goal is as strong as its weakest link. The list starts with the repair that helps most goals.',
  aspect: 1.6,
  least: 820,
  limit: 160,
  // The links are what the author of the model named, so the view needs no level below them.
  counts: (data) => ((data.atlas.options.level ?? data.atlas.levels.length) > levelOf(data) ? Infinity : 1),
  ground: (theme: Theme) => groundOf(theme, '#EEF3F5', '#0E1F28'),
  channels: [
    {
      key: 'goals',
      label: 'Loads',
      kind: 'set',
      roles: chainRoles,
      any: 'unknown',
      hint: 'Add a set of goals, and give each goal the capabilities that it needs.',
    },
    {
      key: 'maturity',
      label: 'Thickness of the steel',
      kind: 'measure',
      roles: ['maturity'],
      any: 'unknown',
      hint: 'Add a maturity for each capability, for example from 1 to 5.',
    },
    {
      key: 'target',
      label: 'Full thickness',
      kind: 'measure',
      roles: ['target'],
      optional: true,
      hint: 'Add a target maturity for each capability.',
    },
    {
      key: 'importance',
      label: 'Order of equal links',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add an importance for each capability.',
    },
  ],
  params: (data) => {
    const sets = setsOf(data)
    const steps = Math.max(...sets.map((s) => plansOf(data, yardOf(data, s)).length))
    return [
      {
        key: 'loads',
        label: 'Loads',
        type: 'choice',
        options: sets.map((s) => ({ value: s.id, label: s.label })),
        default: data.set('goals')!.id,
      },
      ...(steps
        ? [
            {
              key: 'repairs',
              label: 'Repairs that are done',
              type: 'range' as const,
              min: 0,
              max: steps,
              step: 1,
              default: 0,
            },
          ]
        : []),
    ]
  },
  draw(c) {
    const set = c.atlas.sets.get(String(c.param('loads'))) ?? c.set('goals')!
    const yard = yardOf(c, set)
    const repairs = plansOf(c, yard)
    const steps = Math.min(repairs.length, c.range('repairs') || 0)
    const done = new Set(repairs.slice(0, steps).map((r) => r.part.id))
    const chains = hang(yard, done)
    const noun = nounOf(set)
    const t = tonesOf(c)
    const board = boardOf(c, yard, repairs, steps, chains, noun)
    const p = planOf(c, chains, 1 + board.steps.length + (board.end ? 1 : 0))
    const numbers = new Map(repairs.map((r, i) => [r.part.id, i + 1]))
    const hand: Hand = { c, p, t, numbers, done, floor: floorOf(chains), seen: new Set(), named: false }
    hand.named = p.decks.every((d) => d.hung.every(({ chain }) => fitsNamed(hand, chain.links[0])))

    c.add(backdrop(c, p, t))
    const size = sizeOf(c, p)
    const signs = signsOf(chains, p.more, noun)
    // The chains that break first can go on below the next beam.
    let rest = signs.first?.chains ?? 0
    p.decks.forEach((d, i) => {
      const last = i === p.decks.length - 1
      const texts = i ? [rest === 1 ? 'Breaks first too' : 'Break first too'] : (signs.first?.texts ?? [])
      const first = signs.first && (!i || rest > 0) ? { texts, chains: rest } : undefined
      rest -= d.hung.length
      c.add(
        beamOf(c, p, d, t, {
          first,
          last: last ? signs.last : undefined,
          more: last ? signs.more : undefined,
        }),
        d.hung.map((h) => [chainOf(hand, h), loadOf(c, h, { set: set.id, size }, t)]),
      )
    })
    c.add(quayOf(c, p, t, board))
    const weak = chains.some((k) => !isWhole(k.strength ?? 1))
    const hidden = p.decks.some((d) =>
      d.hung.some(({ chain, shown }) =>
        shown.some((l) => !done.has(l.id) && !chain.weak.includes(l) && hides(chain, l)),
      ),
    )
    legend(c, t, { weak, unknown: !isKnown(chains), hidden, steps, repairs: repairs.length })
    notes(c, chains, done, noun)
    findings(c, { yard, chains, repairs, steps, noun })
    c.description =
      tally(chains.length, noun) +
      ' on chains. Each link is a capability that the ' +
      noun +
      ' needs, with the weakest link at the top.'
  },
})

/** The words on the beam. The link that breaks more than one chain has its name there. */
function signsOf(chains: readonly Chain[], hidden: number, noun: string): Signs {
  const floor = floorOf(chains)
  const more = hidden ? 'and ' + tally(hidden, 'more ' + noun) : undefined
  if (isWhole(floor))
    return isKnown(chains) ? { first: { texts: ['Each ' + noun + ' holds'], chains: 0 }, more } : { more }
  const first = chains.filter((k) => same(k.strength ?? Infinity, floor))
  const all = first.length === chains.length
  const known = chains[chains.length - 1].strength !== undefined
  const last = all ? undefined : known ? 'Breaks last' : 'Not known'
  if (first.length === 1)
    return {
      first: { texts: [chains.length > 1 ? 'Breaks first' : 'The weakest link'], chains: 1 },
      last,
      more,
    }
  const [link] = first[0].weak.filter((w) => first.every((k) => k.weak.some((v) => v.id === w.id)))
  const who = all ? 'All ' + tally(chains.length, noun) : first.length + ' of ' + tally(chains.length, noun)
  const start = who + ' break first'
  const texts = link
    ? [
        start + ', at the same link: ' + link.own.name,
        start + ', at the same link',
        'Break first, at the same link',
        'Same link',
      ]
    : [all ? who + ' are equally weak' : start, all ? 'Equally weak' : 'Break first']
  return { first: { texts, chains: first.length }, last, more }
}

interface Hand {
  c: Context
  p: Plan
  t: Tones
  /** The place of a capability in the list of repairs. */
  numbers: ReadonlyMap<string, number>
  done: ReadonlySet<string>
  /** The strength of the weakest chain. */
  floor: number
  /** The capabilities that have a place in the picture. */
  seen: Set<Node>
  /** The first links have the name of the measure before their values, when there is room in all chains. */
  named: boolean
}

/** True when a part inside the link is weaker than the weakest link of the chain. A mean hides it. */
const hides = (chain: Chain, part: Part) =>
  part.strength !== undefined &&
  part.inner !== undefined &&
  part.inner.strength < Math.min(1, chain.strength!) - 0.01

/** One chain: the pale shapes first, then the links that face us, and then the ones that show their side. */
function chainOf(hand: Hand, h: Hung): Child[] {
  const { c, p, t, done, seen } = hand
  const { x, y, chain, shown, rest } = h
  const links = shown.map((part, i) => {
    const top = y + i * p.pitch
    const link = { x, top, bottom: top + p.pitch, half: p.half }
    const strength = part.strength
    const fixed = done.has(part.id)
    const weak = !fixed && chain.weak.some((w) => w.id === part.id) && !isWhole(strength ?? 1)
    const metal = fixed ? t.fresh : weak ? t.rust : t.steel
    const look = {
      front: i % 2 === 0,
      thick: Math.max(1.6, Math.min(1, strength ?? 0) * p.thick),
      full: p.thick,
      metal,
      // Only the chains that break first have an open link.
      broken: weak ? (same(strength!, hand.floor) ? ('open' as const) : ('crack' as const)) : undefined,
    }
    const box = {
      x: x - p.half - p.thick,
      y: top - p.thick,
      width: 2 * (p.half + p.thick),
      height: p.pitch + 2 * p.thick,
    }
    return { part, link, look, box, weak, fixed }
  })
  const tag = (part: Part, ...marks: Child[]) => g({ 'data-cap': part.node.id }, ...marks)
  const bodies = [...links]
    .sort((a, b) => Number(b.look.front) - Number(a.look.front))
    .map(({ part, link, look, box }) => {
      if (part.strength === undefined) return false
      if (seen.has(part.node)) return tag(part, steel(link, look, false))
      seen.add(part.node)
      return c.cap(part.node, box, {}, ...steel(link, look, true))
    })
  const end = y + shown.length * p.pitch
  const facing = shown.length % 2 === 1
  return [
    ropes(p, h, rest.length ? end + p.pitch * 0.94 : end, facing || rest.length > 0, t),
    links.map(({ part, link, look }) =>
      tag(
        part,
        missing(link, look, t, part.strength !== undefined),
        part.strength === undefined && doubt(c, link, p.thick),
      ),
    ),
    bodies,
    links.map(
      ({ part, link, look, weak, fixed }) =>
        !weak && !fixed && hides(chain, part) && tag(part, crack(link, look, t.rust.base, c.ground)),
    ),
    links.map((l, i) => nameOf(hand, h, l, i === 0)),
    rest.length > 0 && restOf(hand, h, end, facing),
  ]
}

const smallOf = ({ c, p }: Hand) => Math.max(p.text * 0.87, 10.5, c.text.floor)
/** The radius of the disc with the place in the list of repairs. */
const discOf = (p: Plan) => p.text * 0.75
const indentOf = ({ p, numbers }: Hand, part: Part) => (numbers.has(part.id) ? 2 * discOf(p) + 5 : 0)

/** The value and the target, such as "2.5 of 4.5". All links have this form. */
function valueOf(c: Context, part: Part) {
  if (part.value === undefined) return 'not known'
  return (
    decimal(part.value) +
    ' of ' +
    decimal(part.target ?? c.measure('maturity').high) +
    (c.has('target') && part.target === undefined ? ', no target' : '')
  )
}
const namedValue = (c: Context, part: Part) => lower(c.measure('maturity').label) + ' ' + valueOf(c, part)
const fitsNamed = (hand: Hand, part: Part) =>
  part.value === undefined ||
  hand.c.text.width(namedValue(hand.c, part), smallOf(hand)) <= hand.p.room - indentOf(hand, part)

/** The values of a link in words, the longest text first. */
function valuesOf(hand: Hand, part: Part, first: boolean): string[] {
  const value = valueOf(hand.c, part)
  if (part.strength === undefined) return [value]
  // The first link has its strength in large type.
  if (first) return [hand.named ? namedValue(hand.c, part) : value]
  const share = ' · ' + percent(part.strength),
    short = value.replace(', no target', '')
  return [value + share, short + share, short]
}

interface Drawn {
  part: Part
  link: { top: number; bottom: number }
  weak: boolean
  fixed: boolean
}

/** The name and the values of a link, on its right side. The first link of a chain has its strength in large type. */
function nameOf(hand: Hand, h: Hung, { part, link, weak, fixed }: Drawn, first: boolean): Mark {
  const { c, p, t, numbers } = hand
  const x = h.x + p.half + p.thick + 9
  const number = numbers.get(part.id)
  const r = discOf(p)
  const indent = indentOf(hand, part)
  const strong = c.tone(fixed ? t.fresh.base : t.rust.base)
  const small = smallOf(hand)
  const large = Math.min(30, p.text * 2)
  const tall = 2 * (p.text + 1) * 1.05
  // In a low picture, the large number would stand on the beam. Then the first link has its strength after its value.
  const high = p.pitch + p.thick + beamGap - 4 >= large * 0.95 + tall + small * 1.25
  const big = first && high && part.strength !== undefined ? large : 0
  const room = p.pitch - small * 1.25 - (first ? 0 : 3)
  const name = c.name(part.own, {
    width: p.room - indent,
    height: Math.max(room, p.text * 2.2),
    max: p.text + (first ? 1 : 0),
    min: Math.max(10.5, p.text * 0.84),
    weight: weak || first ? 700 : 600,
    lines: 2,
    leading: 1.05,
  })
  const mid = (link.top + link.bottom) / 2
  // The large numbers of all chains stand on one line, with room for two lines of a name.
  const total = big * 0.95 + (big ? tall : name.height) + small * 1.25
  const top = first ? Math.min(mid - total / 2, link.bottom - total - 2) : mid - total / 2
  const y = top + big * 0.95
  const fill = weak || fixed ? strong : c.ink
  const edge = halo(c.ground, 3)
  const wide = p.room - indent
  // A narrow place has only the values. The thickness and the order show the rest.
  const texts = valuesOf(hand, part, big > 0)
  const value = fixed
    ? 'repaired'
    : (texts.find((s) => c.text.width(s, small) <= wide) ?? texts[texts.length - 1])
  // What the percent is a part of.
  const whole = part.target === undefined ? 'of the scale' : 'of target'
  const after = big > 0 ? c.text.width(percent(part.strength!), big, 700) + 2 : 0
  return g(
    { 'data-cap': part.node.id },
    big > 0 && [
      c.label(x, top + big * 0.74, percent(part.strength!), big, {
        'font-weight': 700,
        'letter-spacing': '-0.02em',
        fill: weak ? strong : c.ink,
      }),
      after + c.text.width(whole, small) <= p.room &&
        c.label(x + after, top + big * 0.74, whole, small, { fill: weak ? strong : c.quiet }),
    ],
    number !== undefined &&
      disc(c, x + r, y + name.size * 0.55, r, String(number), fixed ? t.fresh.base : numberFill(c)),
    c.lines(x + indent, y + name.size * 0.86, name.lines, name.size, name.leading, {
      'font-weight': weak || first ? 700 : 600,
      fill,
      ...edge,
    }),
    c.label(x + indent, y + name.height + small * 0.95, value, small, {
      fill: weak || fixed ? strong : c.quiet,
      ...edge,
    }),
  )
}

/** The coil for the links that are stronger than the ones with a name. */
function restOf(hand: Hand, h: Hung, end: number, facing: boolean): Mark {
  const { c, p, t } = hand
  const { x, rest } = h
  const r = p.pitch * 0.45
  const y = end + r + p.pitch * 0.08
  const least = rest[0].strength
  const unknown = rest.filter((part) => part.strength === undefined).length
  const word = rest.length === 1 ? 'link' : 'links'
  const above = (least ?? 0) > (h.shown[h.shown.length - 1].strength ?? 0) + 1e-9
  // A link without a value is not a strong one, so the coil says how many it has.
  const lines =
    least === undefined
      ? ['more ' + word, 'not known']
      : [
          (above && !unknown ? 'stronger ' : 'more ') + word,
          percent(least) + (rest.length - unknown > 1 ? ' or more' : ''),
          ...(unknown ? [unknown + ' not known'] : []),
        ]
  const small = smallOf(hand)
  const eye = { x, top: end, bottom: y, half: p.thick * 0.575 }
  return g(
    {},
    (facing ? side : front)(eye, p.thick * (facing ? 0.75 : 0.5), { fill: t.iron.base }),
    coil(c, x, y, r, t.steel, String(rest.length)),
    c.label(x + p.half + p.thick + 9, y - 1, lines[0], p.text, { 'font-weight': 600, fill: c.quiet }),
    lines
      .slice(1)
      .map((l, i) =>
        c.label(x + p.half + p.thick + 9, y - 1 + small * 1.25 * (i + 1), l, small, { fill: c.quiet }),
      ),
  )
}

/** The words of the list on the quay. */
function boardOf(
  c: Context,
  yard: Yard,
  repairs: readonly Repair[],
  steps: number,
  chains: readonly Chain[],
  noun: string,
): Board {
  const floor = floorOf(chains)
  if (chains.every((k) => k.strength === undefined))
    return { title: 'No repair to show', notes: ['No link has a known value'], steps: [] }
  if (!repairs.length)
    return isWhole(floor)
      ? {
          title: 'Nothing to repair',
          notes: [isKnown(chains) ? 'Each link has its full strength' : 'No link with a value is weak'],
          steps: [],
        }
      : { title: 'No repair to show', notes: [''], steps: [] }
  const one = yard.items.length === 1
  const last = repairs[repairs.length - 1]
  // Nobody can say that a chain with an unknown link is strong.
  const then = isWhole(last.floor)
    ? isKnown(chains)
      ? 'its full strength'
      : 'no weak link that is known'
    : percent(last.floor)
  const who = (one ? 'The ' : 'Weakest ') + noun
  // In a narrow drawing, the first cell also has the result.
  const wide = c.width >= (repairs.length + 2) * (13.6 * signOf(c.text.floor).size)
  const [a, b] = [percent(floor), percent(last.floor)]
  const now = ' now: ' + a
  const all = steps === repairs.length
  return {
    title: all ? 'These repairs are done' : 'Repair these first',
    notes:
      wide || all
        ? [who + now, 'Now ' + a]
        : a === b
          ? [who + ' stays at ' + a, 'Stays at ' + a]
          : [who + ': from ' + a + ' to ' + b, who + ': ' + a + ' to ' + b, 'From ' + a + ' to ' + b],
    steps: repairs.map((repair, i) => ({
      repair,
      done: i < steps,
      text: repair.better
        ? tally(repair.better, noun) + ' stronger'
        : 'needed by ' + tally(repair.part.uses, noun),
    })),
    end: wide
      ? {
          title: repairs.length === 1 ? 'After this repair' : 'After these ' + repairs.length,
          note:
            (one ? 'it' : 'each ' + noun) + ' has ' + then + (one || isWhole(last.floor) ? '' : ' or more'),
        }
      : undefined,
  }
}

function legend(
  c: Context,
  t: Tones,
  state: { weak: boolean; unknown: boolean; hidden: boolean; steps: number; repairs: number },
) {
  const missing = c.has('target') ? 'Pale: missing to the target' : 'Pale: missing to the top of the scale'
  c.legends.push({
    type: 'items',
    items: [
      { label: 'Steel: ' + lower(c.measure('maturity').label), color: t.steel.base },
      { label: missing, color: t.pale },
      ...(state.weak ? [{ label: 'Weakest link', color: t.rust.base }] : []),
      ...(state.hidden
        ? [
            {
              label: 'Crack: a part inside is weaker than the weakest link',
              color: t.rust.base,
              shape: 'line' as const,
            },
          ]
        : []),
      ...(state.unknown
        ? [{ label: 'Not known, so it can be weaker', color: t.doubt, shape: 'dash' as const }]
        : []),
      ...(state.steps ? [{ label: 'Repaired', color: t.fresh.base }] : []),
      ...(state.repairs
        ? [{ label: 'Place in the list of repairs', color: numberFill(c), shape: 'dot' as const }]
        : []),
    ],
  })
}

/** The values that the tooltip adds. */
function notes(c: Context, chains: readonly Chain[], done: ReadonlySet<string>, noun: string) {
  const seen = new Set<string>()
  for (const { links } of chains)
    for (const part of links) {
      if (seen.has(part.node.id)) continue
      seen.add(part.node.id)
      if (part.strength !== undefined)
        c.note(
          part.node,
          'Strength',
          percent(part.strength) + (done.has(part.id) ? ' after the repair' : ''),
        )
      const weak = chains.filter((k) => k.weak.some((w) => w.id === part.id)).length
      if (weak) c.note(part.node, 'Weakest link of', tally(weak, noun))
      if (part.inner)
        c.note(part.node, 'Weakest part', part.inner.node.name + ', ' + percent(part.inner.strength))
    }
}
