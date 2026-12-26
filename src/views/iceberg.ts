import { levelEnd } from '../model/count.js'
import type { Node } from '../model/types.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import {
  area,
  centroid,
  clamp,
  clipHalf,
  draw,
  overlap,
  random,
  range,
  signedArea,
  spanAt,
  sum,
} from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { mix, ramp } from '../scene/color.js'
import { boxIn } from '../scene/voronoi.js'
import { alive } from './alive.js'
import { carryOf, depthsOf, sightOf, supportFor } from './iceberg-depth.js'
import type { Depths, Sight } from './iceberg-depth.js'
import { freeze, holds, mould } from './iceberg-ice.js'
import type { Cut, Facet, Ice, Layer, Piece } from './iceberg-ice.js'
import { lower } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

/**
 * Make one large piece for each domain, with small pieces in it, when there is no room for the name of
 * each capability. The smallest pieces are groups when also the capabilities are too small to see.
 */
function joined(nodes: readonly Node[], value: (l: Node) => number, by: readonly ((l: Node) => Node)[]) {
  const [first, ...rest] = by
  const lists = new Map<Node, Node[]>()
  for (const l of nodes) {
    const at = first(l)
    const old = lists.get(at)
    if (old) old.push(l)
    else lists.set(at, [l])
  }
  return [...lists].map(
    ([node, leaves]): Piece => ({
      node,
      leaves,
      value: sum(leaves.map(value)),
      parts: rest.length ? joined(leaves, value, rest) : undefined,
    }),
  )
}

interface World {
  sky: readonly [string, string]
  sun: string
  cloud: string
  /** The far ice: the side in the light and the side in the shadow. */
  far: readonly [string, string]
  /** The water, for each depth. */
  sea: readonly string[]
  /** The ice above the water, from shadow to light. */
  dry: readonly string[]
  /** The ice below the water, for each depth, from shadow to light. */
  wet: readonly (readonly string[])[]
  /** The ice that nobody measured. It is almost the water. */
  dim: readonly string[]
  foam: string
  boat: readonly [string, string]
}
const day: World = {
  sky: ['#CDE3EE', '#F4F8F8'],
  sun: '#FFFDF4',
  cloud: '#FFFFFF',
  far: ['#E3EEF3', '#C6DBE6'],
  sea: ['#1A6787', '#145676', '#0F4664', '#0A3450'],
  dry: ['#84B1C9', '#9CC3D6', '#C6DFEA', '#EAF3F8', '#FFFFFF'],
  wet: [
    ['#5FB0CA', '#7CC4D8', '#9FD8E5', '#C2E9F0'],
    ['#5097B8', '#61A7C5', '#7AB9D2', '#96CCDF'],
    ['#1F5F84', '#286B90', '#33779B'],
    ['#2C527B', '#386089', '#466F99'],
  ],
  dim: ['#164C69', '#1A526F'],
  foam: '#FFFFFF',
  boat: ['#0C3853', '#FFFFFF'],
}
const night: World = {
  sky: ['#0A1A25', '#173543'],
  sun: '#DDE9E6',
  cloud: '#1B3745',
  far: ['#274857', '#1D3B4A'],
  sea: ['#0F435B', '#0C374D', '#0A2C40', '#082232'],
  dry: ['#6F9BB1', '#8AB1C3', '#ABC9D6', '#CDDFE7', '#E8F1F4'],
  wet: [
    ['#4C9DB7', '#63AEC4', '#7FC1D2', '#9BD1DE'],
    ['#4A90AF', '#579DBA', '#69ABC5', '#7DB9CF'],
    ['#1D5878', '#256484', '#2F7192'],
    ['#334D68', '#3F5A76', '#4C6884'],
  ],
  dim: ['#10364B', '#143C52'],
  foam: '#BCD9E3',
  boat: ['#06141D', '#DDE9E6'],
}

const depths = ['', '1 step away', '2 steps away', '3 steps or more', 'Not known']
/** The customer can also see one of the capabilities without a value, and then the way is shorter. */
const sureDepths = ['', '1 step away', '2 known steps away', '3 known steps or more', 'Not known']
/** The layer for the capabilities without a value. */
const open = 4

export const iceberg = defineView({
  id: 'iceberg',
  title: 'Iceberg',
  question: 'How much work is below what the customer sees?',
  family: 'connection',
  limit: 130,
  most: 700,
  guide:
    'Each piece of ice is a capability, or its parts at one depth. Above the water is what the customer sees. When the model does not say that, it is what no other capability needs. Deeper ice is more links away, and the loose block has no path to the top. Select a top piece to see its support.',
  aspect: 1.6,
  follows: 'top',
  ground: (t) => (t.dark ? night : day).sky[0],
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities, from the one that supplies to the one that needs it.',
    },
    {
      key: 'seen',
      label: 'Seen by the customer',
      kind: 'measure',
      roles: ['visibility'],
      optional: true,
      hint: 'Add how much the customer sees of each capability, from 0 to 100.',
    },
    {
      key: 'size',
      label: 'Area of the ice',
      kind: 'measure',
      roles: ['cost', 'people', 'importance'],
      optional: true,
      hint: 'Add an amount, such as the cost or the number of people.',
    },
    {
      key: 'journeys',
      label: 'Journeys',
      kind: 'set',
      roles: ['journeys'],
      optional: true,
      whole: true,
      hint: 'Add the journeys of a customer. The first step of each one is above the water.',
    },
  ],
  params: (data) => {
    // A list with more names than this is too long to use.
    const size = data.maybe('size')
    const { dry, home } = depthsOf(data)
    const tops = joined(dry, (l) => size?.of(l) ?? 0, [home])
      .sort((a, b) => b.value - a.value)
      .slice(0, 40)
      .map((q) => q.node)
    return [
      {
        key: 'top',
        label: 'Show the work that supports',
        type: 'choice',
        options: [
          { value: '', label: 'All capabilities ' + sightOf(data).top },
          ...tops
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((l) => ({ value: l.id, label: l.name + ' (' + l.domain.short + ')' })),
        ],
        default: '',
      },
    ]
  },
  draw(c) {
    const world = c.theme.dark ? night : day
    const { atlas } = c
    const size = c.maybe('size')
    const depth = depthsOf(c)
    const { parts, home, hidden, steps, unknown } = depth
    const sight = sightOf(c)
    // Without a column that tells it, nobody knows what the customer sees.
    if (!sight.seen) c.question = 'How much work is below the water, behind the part that is in sight?'
    const top = atlas.find(String(c.param('top')))
    // With one capability in focus, the pieces that do not support it become pale.
    const own = new Set(depth.dry.filter((l) => home(l) === top))
    const chain = top && supportFor(c, [...own])
    const pale = (l: Node) => !!chain && !own.has(l) && !chain.has(l)
    // The data that decides what the customer sees. A layout that is kept depends on it.
    const source = [c.encoding.seen, c.encoding.journeys].join(' ')
    const worth = (l: Node) => (size ? Math.max(0, size.of(l) ?? 0) : 1)
    // A capability without an amount gets a small piece of ice, but it does not count in the sums.
    const small = Math.min(...parts.map(worth).filter((v) => v > 0))
    const value = (l: Node) => Math.max(Number.isFinite(small) ? small * 0.5 : 1, worth(l))
    /** The layer of a part: 0 is above the water. */
    const place = (l: Node) => {
      const far = steps.get(l)
      return unknown.has(l) ? open : far && Math.min(3, far)
    }
    const layer = (test: (s: number | undefined) => boolean): Layer => {
      const nodes = parts.filter((l) => test(place(l)))
      return { nodes, pieces: joined(nodes, value, [home]), value: sum(nodes.map(value)) }
    }
    const tip = layer((s) => s === 0)
    const levels = [1, 2, 3, open]
      .map((key) => ({ key, ...layer((s) => s === key) }))
      .filter((l) => l.nodes.length)
    const loose = layer((s) => s === undefined)

    const total = sum(parts.map(worth)) || 1
    const share = (nodes: readonly Node[]) => Math.round((sum(nodes.map(worth)) / total) * 100)
    /** True when the model has no amount for these. */
    const lacks = (nodes: readonly Node[]) =>
      !!size && !!nodes.length && nodes.every((l) => size.of(l) === undefined)
    const percent = (nodes: readonly Node[]) =>
      share(nodes) === 0 && nodes.some((l) => worth(l) > 0) ? 'less than 1%' : share(nodes) + '%'
    const role = size?.measure.role
    const blank = size ? parts.filter((l) => size.of(l) === undefined) : []
    // Without all amounts, a percentage is a part of the amounts that the model has.
    const sure = blank.length ? 'known ' : ''
    const what =
      role === 'cost'
        ? 'the ' + sure + 'money'
        : role === 'people'
          ? 'the ' + sure + 'staff'
          : size
            ? 'the ' + sure + lower(size.label)
            : 'the capabilities'

    const be = size ? ' is ' : ' are '

    const carry = carryOf(c)
    const key = atlas.memo(['iceberg key', source, size?.id].join(' '), () =>
      widest(
        c,
        [...carry.above].filter(([l]) => !unknown.has(l)),
      ),
    )

    const wide = c.width >= 1000
    const column = wide ? clamp(c.width * 0.125, 150, 230) : clamp(c.width * 0.17, 112, 140)
    const high = clamp(c.width * 0.09, 64, 150)
    const gap = clamp(c.height * 0.03, 12, 30)
    const below = levels.length + (loose.nodes.length ? 1 : 0)
    const form = c.keep(['form', size?.id, source].join(' '), () =>
      mould(
        { left: column + 6, right: c.width - 4, top: gap, bottom: c.height - (wide ? 24 : 14) },
        tip.value,
        levels.map((l) => l.value),
        loose.value,
        gap,
        // The words beside the ice need this height, also when almost all ice is on one side of the water.
        {
          above: c.height * 0.2,
          below: below ? Math.min(c.height * 0.36, Math.max(high * 0.74 + 34, 42 * below)) : 0,
        },
      ),
    )
    // With too many small pieces, the domains get the names.
    const pieces = [tip, ...levels, loose].flatMap((l) => l.pieces)
    const large = pieces.length > 100 && named(c, pieces, form.scale) < 0.45
    // The mean area of a piece decides what the small pieces are, and if some of them can have a name.
    const mean = (sum(pieces.map((q) => q.value)) * form.scale) / pieces.length
    const tiny = large && mean < 420
    if (large) {
      const domain = (l: Node) => (atlas.domains.length > 3 ? l.domain : l.group)
      const inner = (l: Node) => (tiny ? l.group : home(l))
      for (const l of [tip, ...levels, loose]) l.pieces = joined(l.nodes, value, [domain, inner])
    }
    const ice = c.keep(['ice', size?.id, source].join(' '), () =>
      freeze(
        form,
        tip,
        levels,
        loose,
        ({ node, leaves }, shape) => {
          // The flow changes a piece a little after this test, so the name must fit with some room.
          const [x, y] = centroid(shape)
          const less = shape.map(([a, b]): Point => [x + (a - x) * 0.93, y + (b - y) * 0.93])
          if (!nameIn(c, node.short, less, 9.5, 8)) return 0
          // The findings speak about one capability, so its name is worth more than the others.
          return key && leaves.includes(key.node) ? 30 : 1
        },
        large ? undefined : key?.node,
      ),
    )
    const boat = wide ? 50 : 34
    scenery(
      c,
      world,
      ice,
      levels.map((l) => l.key),
    )
    const cuts = [ice.tip, ...ice.body, ...(ice.loose ? [ice.loose] : [])]
    const tones = [
      world.dry,
      ...levels.map((l) => (l.key === open ? world.dim : world.wet[l.key - 1])),
      world.wet[3],
    ]
    const kinds = ['dry', ...levels.map((l) => (l.key === open ? 'open' : 'wet')), 'wet'] as const
    // What a large piece holds, or what one capability costs.
    const amount = (f: Facet) => {
      if (chain && (f.facets || hidden)) {
        const mine = f.leaves.filter((l) => !pale(l)).length
        return mine + ' of ' + f.leaves.length
      }
      if (lacks(f.leaves)) return undefined
      return size
        ? size.text(sum(f.leaves.map(worth)))
        : f.facets || hidden
          ? String(f.leaves.length)
          : undefined
    }
    const names: Names = new Map(
      cuts.flatMap((cut, k) =>
        cut.facets.map((f) => [f, nameOf(c, f, amount(f), !k || cut.facets.length === 1, large)]),
      ),
    )
    const clip = 'tip-' + c.uid
    if (ice.tip.facets.some((f) => f.open || f.facets?.some((v) => v.open)))
      c.defs.push({
        tag: 'clipPath',
        attrs: { id: clip },
        children: [path(draw(ice.outlines[0]), {})],
      })
    c.add(
      cuts.map((cut, k) =>
        large
          ? regions(c, cut, tones[k], kinds[k], names, pale, top ?? key?.node, mean > 1400)
          : cut.facets.map((f) =>
              facet(c, f, ramp(tones[k], f.light), kinds[k], names.get(f), f.leaves.every(pale)),
            ),
      ),
      surface(c, world, ice, boat),
    )

    // At the left: what each depth holds.
    const many = (nodes: readonly Node[]) => {
      const all = count(nodes.length, 'capability', 'capabilities')
      return chain ? nodes.filter((l) => !pale(l)).length + ' of ' + all : all
    }
    const labels = [
      ...ice.body.map((b, i) => ({
        ...b,
        name: (unknown.size ? sureDepths : depths)[levels[i].key],
        nodes: levels[i].nodes,
      })),
      ...(ice.loose
        ? [
            {
              ...ice.loose,
              name: (unknown.size ? 'No known path to ' : 'No path to ') + sight.goal,
              nodes: loose.nodes,
            },
          ]
        : []),
    ].map((l) => {
      const part = percent(l.nodes)
      const rows =
        chain || lacks(l.nodes)
          ? [many(l.nodes)]
          : l.bottom - l.top > 62
            ? [part + ' of ' + what, many(l.nodes)]
            : [part + ', ' + many(l.nodes)]
      return sideLabel(c, (l.top + l.bottom) / 2, l.name, rows, column)
    })
    spread(labels, ice.water + 8, c.height - 4)
    // In a low drawing, the words below the water need more height than there is.
    const crowd = sum(labels.map((l) => l.height + 4)) / (c.height - ice.water - 12)
    if (c.width < 1000 && crowd > 1) c.enlarge = Math.min(1.7, crowd)
    const over = ice.water - boat * 1.35 - 10
    const words = (rows: string[]) => sideLabel(c, 0, sight.title, rows, column)
    const seen = many(tip.nodes) + depth.level
    const long = words([seen, ...(sight.rule ? [sight.rule] : [])])
    const sky = long.height < over ? long : words([seen])
    sky.y = Math.max(0, over - sky.height)
    c.add(
      sky.draw(c.ink),
      labels.map((l) => l.draw('#FFFFFF')),
    )
    const taken: Box[] = [sky, ...labels].map((l) => ({ x: 0, y: l.y, width: column, height: l.height }))

    // The answer is the number below the water, so it is the larger one.
    const above = share(tip.nodes)
    const dark = parts.filter((l) => unknown.has(l))
    const wet = parts.filter((l) => steps.get(l) !== 0 && !unknown.has(l))
    const under = lacks(wet) ? undefined : dark.length || above === 100 ? percent(wet) : 100 - above + '%'
    const unsure = sight.unsure(dark.length) + '.'
    const numbers =
      top && chain
        ? [
            giant(
              c,
              ice,
              lacks([...own]) ? '?' : percent([...own]),
              'of ' + what + ': ' + top.short + (hidden ? ', above the water' : ''),
              high * 0.6,
              true,
            ),
            giant(
              c,
              ice,
              lacks([...chain]) ? '?' : percent([...chain]),
              'of ' +
                what +
                be +
                (dark.length ? 'lower in the ice and ' : 'below the water and ') +
                (size ? 'supports it' : 'support it'),
              high,
              false,
            ),
          ]
        : [
            lacks(tip.nodes)
              ? giant(c, ice, '?', 'The amount above the water is not known', high * 0.6, true)
              : giant(c, ice, percent(tip.nodes), 'of ' + what + be + 'above the water', high * 0.6, true),
            dark.length && !wet.length
              ? giant(c, ice, '?', `For ${count(dark.length, 'capability')}, ${unsure}`, high, false)
              : under === undefined
                ? giant(c, ice, '?', 'The amount below the water is not known', high, false)
                : giant(
                    c,
                    ice,
                    under,
                    dark.length
                      ? `of ${what}${be}${sight.inWork}. ` +
                          `For ${sum(dark.map(worth)) > 0 ? percent(dark) : count(dark.length, 'capability')}, it is not known.`
                      : 'of ' + what + be + 'below the water',
                    high,
                    false,
                  ),
          ]
    for (const number of numbers) {
      if (!number) continue
      c.add(number.draw)
      taken.push(number.box)
    }
    c.add(outside(c, ice, taken, names, pale, key?.node))
    c.domainLegend()
    c.legends.push({
      type: 'items',
      label:
        (size ? 'Area shows ' + lower(size.label) : 'Each piece of ice has the same area') +
        (large
          ? ', and each small plane is ' + (tiny ? 'a group' : 'a capability') + levelEnd(atlas)
          : '') +
        (hidden ? '. A capability has a piece at each depth where it has parts' : '') +
        (blank.length ? '. A capability without a value has a small piece' : ''),
      items: [],
    })
    if (dark.length)
      c.legends.push({
        type: 'items',
        items: [
          {
            label: capital(sight.unsure(1).replace('it is ', '')) + ' (' + decimal(dark.length) + ')',
            color: c.quiet,
            shape: 'dash',
          },
        ],
      })
    if (hidden) partNotes(c, depth, sight)
    else
      for (const l of parts) {
        const far = steps.get(l)
        if (far === 0) {
          c.note(l, sight.note, 'yes')
          const more = carry.open.get(l)
          c.note(
            l,
            'Supported by',
            count(carry.below.get(l) ?? 0, 'capability') +
              ' below the water' +
              (more ? ', and ' + decimal(more) + ' not known' : ''),
          )
        } else {
          if (unknown.has(l)) c.note(l, sight.note, 'not known')
          else
            c.note(
              l,
              (unknown.size && far !== 1 ? 'Known steps from ' : 'Steps from ') + sight.goal,
              far === undefined ? 'no path' : String(far),
            )
          const needs = carry.above.get(l) ?? 0
          if (needs) c.note(l, 'Supports', needs + ' of ' + tip.nodes.length + ' above the water')
        }
      }
    findings(c, {
      depth,
      loose: loose.nodes,
      key,
      what,
      sight,
      below: under,
      percent,
      top,
      chain,
      wet,
      blank,
    })
    c.description =
      'An iceberg. ' +
      (lacks(tip.nodes)
        ? 'The amount above the water is not known.'
        : above +
          '% of ' +
          what +
          be +
          (sight.seen
            ? `above the water, where ${sight.goal} sees ${size ? 'it' : 'them'}.`
            : 'above the water.')) +
      (dark.length
        ? ` For ${count(dark.length, 'capability')}${depth.level}, ${unsure}`
        : tip.nodes.length < parts.length
          ? ' The rest is in ' +
            count(levels.length + (loose.nodes.length ? 1 : 0), 'layer') +
            ' below the water.'
          : '')
  },
})

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

/** How the parts of a visible capability are, for its tooltip. */
function partNotes(c: Context, { parts, home, steps, unknown }: Depths, sight: Sight) {
  const all = new Map<Node, Node[]>()
  for (const x of parts) all.set(home(x), [...(all.get(home(x)) ?? []), x])
  for (const [l, own] of all) {
    const of = (test: (x: Node) => boolean) => own.filter(test).length + ' of ' + count(own.length, 'part')
    c.note(
      l,
      sight.note,
      of((x) => steps.get(x) === 0),
    )
    const open = (x: Node) => unknown.has(x)
    if (own.some(open)) c.note(l, 'Not known', of(open))
    const lost = (x: Node) => !steps.has(x) && !open(x)
    if (own.some(lost)) c.note(l, 'No path to ' + sight.goal, of(lost))
  }
}

/** A large number at the right side with some words below it, as large as the free space permits. */
function giant(c: Context, ice: Ice, value: string, words: string, most: number, up: boolean) {
  const fill = up ? c.ink : '#FFFFFF'
  const free = (from: number, to: number) => {
    let edge = 0
    for (let y = from; y <= to; y += 5) for (const o of ice.outlines) edge = Math.max(edge, spanAt(o, y)[1])
    return c.width - edge - 18
  }
  for (let big = most; big >= 30; big -= 3)
    for (const small of big > 60 ? [15] : [15, 13])
      for (const room of [210, 170, 140, 110]) {
        // Lines of almost the same length are easier to read.
        let width = room
        while (
          width > 80 &&
          c.text.wrap(words, small, width - 5).length === c.text.wrap(words, small, room).length
        )
          width -= 5
        const lines = c.text.wrap(words, small, width)
        const wide = Math.max(
          c.text.width(value, big, 700),
          ...lines.map((l) => c.text.width(l, small, 500)),
        )
        const tall = big * 0.74 + 8 + lines.length * small * 1.2
        const y = up ? 6 : c.height - 14 - tall
        if (wide > free(y - 10, y + tall + 10)) continue
        if (up ? tall > ice.water - 20 : y < ice.water + 8) continue
        return {
          box: { x: c.width - wide, y, width: wide, height: tall },
          draw: g(
            {},
            c.label(c.width, y + big * 0.74, value, big, {
              'text-anchor': 'end',
              'font-weight': 700,
              'letter-spacing': '-0.02em',
              fill,
            }),
            c.lines(c.width, y + big * 0.74 + 8 + small * 0.85, lines, small, small * 1.2, {
              'text-anchor': 'end',
              fill,
            }),
          ),
        }
      }
  return undefined
}

/** The capability below the water that the most capabilities above the water need. */
interface Key {
  /** The one with the largest amount, when others have the same number. */
  node: Node
  above: number
  /** All that have this number, with the largest amount first. */
  same: readonly Node[]
}
function widest(c: Context, carried: readonly (readonly [Node, number])[]): Key | undefined {
  const size = c.maybe('size')
  const worth = (l: Node) => size?.of(l) ?? 0
  const above = Math.max(0, ...carried.map(([, n]) => n))
  const same = carried
    .flatMap(([node, n]) => (n === above ? [node] : []))
    .sort((a, b) => worth(b) - worth(a) || a.index - b.index)
  return same.length ? { node: same[0], above, same } : undefined
}

interface Reading {
  depth: Depths
  loose: readonly Node[]
  key: Key | undefined
  what: string
  sight: Sight
  /** The part that is below the water, when the model has an amount for it. */
  below: string | undefined
  percent: (nodes: readonly Node[]) => string
  top: Node | undefined
  chain: ReadonlySet<Node> | undefined
  /** The parts below the water. */
  wet: readonly Node[]
  /** The parts without an amount. */
  blank: readonly Node[]
}

function findings(c: Context, r: Reading) {
  const { depth, loose, key, what, sight, below, percent, top, chain, wet, blank } = r
  const { parts, home, dry: tip, steps, level, nameOf, seen: shown, unknown } = depth
  const size = c.maybe('size')
  const dark = parts.filter((l) => unknown.has(l))
  const some = (value: number) => count(value, 'capability') + level
  const take = (nodes: readonly Node[]) =>
    size && nodes.some((l) => size.of(l) !== undefined)
      ? (nodes.length === 1 ? ' It takes ' : ' They take ') + percent(nodes) + ' of ' + what + '.'
      : ''
  if (top && chain) {
    const open = dark.filter((l) => chain.has(l)).length
    c.find(
      chain.size
        ? top.short +
            ' needs ' +
            some(chain.size) +
            (open ? '' : ' below the water') +
            ', directly or through others.' +
            (open ? ` For ${decimal(open)} of them, ${sight.unsure(2)}.` : '') +
            take([...chain])
        : top.short + ' needs nothing below the water.',
      [...new Set([top, ...shown(chain)])],
    )
  }
  const inWork = size && below !== undefined
  if (dark.length) {
    // Only those with a value can be below the water. The others are not a "no".
    const of = `${decimal(wet.length)} of the ${some(tip.length + wet.length)} with a value`
    if (wet.length)
      c.find(
        inWork
          ? `${below} of ${what} is ${sight.inWork}: ${of}.`
          : capital(sight.under(of, wet.length)) + '.',
        shown(wet),
      )
    else if (tip.length)
      c.find(
        tip.length === 1
          ? capital(sight.above(nameOf(tip[0]), 1)) + `, the only capability${level} with a value.`
          : capital(sight.above(`all ${some(tip.length)} with a value`, 2)) + '.',
        shown(tip),
      )
    c.find(
      `For ${decimal(dark.length)} of ${level ? 'the ' : ''}${some(parts.length)}, ${sight.unsure(dark.length)}.` +
        take(dark),
      shown(dark),
    )
  } else if (!wet.length) {
    const each = sight.above(sight.seen ? 'each capability' : some(parts.length), parts.length)
    c.find((sight.seen ? 'The work is visible: ' + each : capital(each)) + '.', shown(tip))
  } else if (!tip.length) {
    const each = sight.seen
      ? sight.above(`none of the ${some(parts.length)}`, 1)
      : sight.under(`each of the ${some(parts.length)}`, 1)
    c.find(capital(each) + '.', shown(wet))
  } else {
    const many = wet.length + (level ? ' of the ' : ' of ') + some(parts.length)
    c.find(
      inWork
        ? below + ' of ' + what + ' is ' + sight.inWork + ': ' + many + '.'
        : capital(sight.under(many, wet.length)) + (size ? '.' : ': ' + below + '.'),
      shown(wet),
    )
  }
  const worth = (l: Node) => (size ? (size.of(l) ?? 0) : 1)
  // The capability with a name in the sentence about the support. It is not necessary to tell its amount again.
  let told: Node | undefined
  if (key && key.above > 1) {
    const { node, above, same } = key
    const all =
      (above < tip.length ? above + ' of the ' : tip.length > 2 ? 'all ' : 'both ') +
      (above < tip.length || tip.length > 2 ? tip.length + ' ' : '') +
      `capabilities ${sight.top}.`
    if (same.length === 1) {
      told = node
      c.find(`${nameOf(node)} is below the water, and supports ${all}`, [home(node)])
    } else if (same.length < 4)
      c.find(`${list(same.map(nameOf))} are below the water, and each one supports ${all}`, shown(same))
    else {
      if (size && worth(node) > worth(same[1])) told = node
      c.find(
        `${some(same.length)} below the water each support ${all}` +
          (told ? ` The largest of these is ${nameOf(node)}: ${size!.text(worth(node))}.` : ''),
        shown(same),
      )
    }
  }
  const most = Math.max(0, ...wet.map(worth))
  const large = wet.filter((l) => worth(l) === most)
  // One of the capabilities without a value can have a larger amount below the water.
  if (!chain && !dark.length && size && most > 0 && !(large.length === 1 && large[0] === told)) {
    const [first] = large
    const far = steps.get(first)
    c.find(
      large.length > 3
        ? `${some(large.length)} share the largest amount below the water: ${size.text(most)} each.`
        : large.length > 1
          ? `The largest amount below the water is ${size.text(most)}, in each of ${list(large.map(nameOf))}.`
          : `The largest amount below the water is ${nameOf(first)}: ${size.text(most)}` +
            (far === undefined
              ? `, with no path to ${sight.goal}.`
              : `, ${count(far, 'step')} from ${sight.goal}.`),
      shown(large),
    )
  }
  if (loose.length) {
    const path = dark.length ? 'no known path to ' : 'no path to '
    c.find(
      (loose.length === 1 ? nameOf(loose[0]) + ' has ' : some(loose.length) + ' have ') +
        path +
        sight.goal +
        '.' +
        take(loose),
      shown(loose),
    )
  } else if (wet.length && !dark.length)
    c.find('Each capability below the water has a path to ' + sight.goal + '.', shown(wet))
  if (blank.length)
    c.find(
      `${some(blank.length)} ${blank.length === 1 ? 'has' : 'have'} no ${lower(size!.label)}, so the percentages do not have ${blank.length === 1 ? 'it' : 'them'}.`,
      shown(blank),
    )
}

/** Some lines at the left side: a name and its numbers. */
function sideLabel(c: Context, middle: number, name: string, rows: readonly string[], width: number) {
  const title = c.text.wrap(name, 15.5, width, 700)
  const more = rows.flatMap((r) => c.text.wrap(r, 13.5, width))
  const height = title.length * 17 + more.length * 16
  return {
    y: middle - height / 2,
    height,
    draw(fill: string) {
      return g(
        {},
        c.lines(0, this.y + 13, title, 15.5, 17, { 'font-weight': 700, fill }),
        c.lines(0, this.y + title.length * 17 + 12.5, more, 13.5, 16, { fill }),
      )
    },
  }
}

/** Move labels that are too near to each other. They keep their order and stay between two limits. */
function spread(labels: { y: number; height: number }[], top: number, bottom: number, gap = 7) {
  let from = top
  for (const l of labels) {
    l.y = Math.max(l.y, from)
    from = l.y + l.height + gap
  }
  let to = bottom
  for (const l of [...labels].reverse()) {
    l.y = Math.min(l.y, to - l.height)
    to = l.y - gap
  }
}

/** The ways to break a name into lines, and their widths. The search for the best ice asks often. */
const known = new WeakMap<Context, Map<string, { lines: string[]; wide: number }[]>>()
function breaksOf(c: Context, name: string, size: number, weight: number) {
  const all = known.get(c) ?? new Map<string, { lines: string[]; wide: number }[]>()
  known.set(c, all)
  const key = size + ' ' + name
  let found = all.get(key)
  if (!found) {
    found = [190, 130, 92, 68, 50]
      .map((width) => c.text.wrap(name, size, width, weight))
      // A smaller width often gives the same lines.
      .filter((lines, k, list) => !k || lines.length !== list[k - 1].length)
      .map((lines) => ({ lines, wide: Math.max(...lines.map((s) => c.text.width(s, size, weight))) }))
    all.set(key, found)
  }
  return found
}

/** The part of the capabilities whose name fits in one of their pieces. */
function named(c: Context, pieces: readonly Piece[], scale: number) {
  const size = Math.max(9.5, c.text.floor)
  const fits = ({ node, value }: Piece) =>
    breaksOf(c, node.short, size, 600).some(
      ({ lines, wide }) => (wide + 7) * (lines.length * size * 1.05 + 12) * 1.75 < value * scale,
    )
  const nodesOf = (list: readonly Piece[]) => new Set(list.map((q) => q.node)).size
  return nodesOf(pieces.filter(fits)) / nodesOf(pieces)
}

/** True when the edge of a box is inside a shape. */
const boxHeld = (p: Polygon, [x, y]: Point, width: number, height: number) =>
  [-0.5, -0.25, 0, 0.25, 0.5].every((u) =>
    [-0.5, 0, 0.5].every((v) => holds(p, [x + u * width, y + v * height])),
  )

/** The same as `boxIn`, also for a shape with a notch between two peaks. */
function boxInside(p: Polygon, width: number, height: number, tries?: number): Point | undefined {
  const usual = boxIn(p, width, height, tries)
  if (!usual || boxHeld(p, usual, width - 6, height - 6)) return usual
  const ys = p.map((q) => q[1])
  const top = Math.min(...ys),
    tall = Math.max(...ys) - top
  const [cx, cy] = centroid(p)
  let found: Point | undefined,
    near = Infinity
  for (const k of range(24)) {
    const y = top + ((k + 0.5) / 24) * tall
    const [x0, x1] = spanAt(p, y)
    for (const t of range(17)) {
      const x = x0 + ((x1 - x0) * (t + 0.5)) / 17
      const far = Math.hypot(x - cx, y - cy)
      if (far >= near || !boxHeld(p, [x, y], width, height)) continue
      near = far
      found = [x, y]
    }
  }
  return found
}

/** The largest name that fits in a facet, flat or, in a narrow facet, turned. */
function nameIn(
  c: Context,
  name: string,
  shape: Polygon,
  max: number,
  extra: number,
  least = 0,
  find: typeof boxIn = boxIn,
) {
  const weight = 600
  const min = Math.max(9.5, c.text.floor)
  const room = area(shape)
  const upright = shape.map(([x, y]): Point => [-y, x])
  for (let size = Math.max(max, min); size >= min; size -= 0.5) {
    const breaks = breaksOf(c, name, size, weight)
    for (const turned of size <= min + 1.5 && !least ? [false, true] : [false])
      for (const { lines, wide } of breaks) {
        const w = Math.max(least, wide) + 7
        const tall = lines.length * size * 1.05
        if (w * (tall + extra) > room) continue
        const at = find(turned ? upright : shape, w, tall + 4 + extra, 6)
        if (at) return { at, lines, size, leading: size * 1.05, tall, turned, wide: Math.max(least, wide) }
      }
  }
  return undefined
}

type Name = ReturnType<typeof nameOf>
/** The names in the ice. A piece without room has none. */
type Names = ReadonlyMap<Facet, Name>

/** True when a piece is the capability of the findings, or has it in it. */
const holdsKey = (f: Facet, key: Node) => f.node === key || f.leaves.includes(key)

/** Names beside the ice, for small pieces at an edge of it. */
function outside(
  c: Context,
  ice: Ice,
  taken: readonly Box[],
  names: Names,
  pale: (l: Node) => boolean,
  key?: Node,
): Mark[] {
  const boxes = [...taken]
  const marks: Mark[] = []
  const size = Math.max(11, c.text.floor)
  const cuts = [ice.tip, ...ice.body, ...(ice.loose ? [ice.loose] : [])]
  cuts.forEach((cut, k) => {
    const all = cut.facets.map((f) => f.shape),
      aside = all.map(turned)
    /** True when a line goes over a name in this layer. */
    const crosses = (ax: number, ay: number, bx: number, by: number) =>
      cut.facets.some((f) => {
        const name = names.get(f)
        if (!name) return false
        const wide = Math.max(...name.lines.map((line) => c.text.width(line, name.size, 600)))
        const [w, h] = name.turned ? [name.tall, wide] : [wide, name.tall]
        const [x, y] = name.turned ? [name.at[1], -name.at[0]] : name.at
        return range(9).some((k) => {
          const [px, py] = [ax + ((bx - ax) * k) / 8, ay + ((by - ay) * k) / 8]
          return Math.abs(px - x) < w / 2 + 2 && Math.abs(py - y) < h / 2 + 2
        })
      })
    // The capability in the findings chooses its place first.
    const own = (f: Facet) => !!key && holdsKey(f, key)
    const first = (f: Facet) => (own(f) ? 0 : 1)
    for (const f of [...cut.facets].sort((a, b) => first(a) - first(b))) {
      if (names.get(f)) continue
      const [cx, cy] = centroid(f.shape)
      const ys = f.shape.map((p) => p[1])
      const [y0, y1] = [Math.min(...ys), Math.max(...ys)]
      const xs = f.shape.map((p) => p[0])
      const [x0, x1] = [Math.min(...xs), Math.max(...xs)]
      const w = c.text.width(f.node.short, size, 600)
      const parts = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]
      const tries = parts.flatMap((t) => {
        const y = y0 + (y1 - y0) * t
        const mine = spanAt(f.shape, y),
          full = edgeAt(all, y)
        return [
          Math.abs(mine[0] - full[0]) < 2 && level(full[0], y, -1),
          Math.abs(mine[1] - full[1]) < 2 && level(full[1], y, 1),
        ].filter((v) => !!v)
      })
      // One shard can stand between the capability of the findings and the water. Its line goes over it.
      if (own(f))
        for (const y of [0.5, 0.3, 0.7, 0.1, 0.9, 1.2, -0.2].map((t) => y0 + (y1 - y0) * t)) {
          const full = edgeAt(all, y)
          const side = full[1] - cx < cx - full[0] ? 1 : -1
          const x = side > 0 ? full[1] : full[0]
          if (Math.abs(x - cx) < 130 && !crosses(cx, cy, x, y))
            for (const reach of [16, 28, 44]) tries.push(level(x, y, side, reach))
        }
      // A piece at the lower or the upper edge can have its name below or above it.
      for (const t of parts) {
        const x = x0 + (x1 - x0) * t
        const mine = spanAt(turned(f.shape), x),
          full = edgeAt(aside, x)
        if (Math.abs(mine[1] - full[1]) < 2) tries.push(upright(x, full[1], 1))
        if (Math.abs(mine[0] - full[0]) < 2) tries.push(upright(x, full[0], -1))
      }
      const free = tries
        .map((t) => ({
          ...t,
          box: { x: t.x - w * t.part, y: t.y - size * 0.64, width: w, height: size * 1.28 },
        }))
        .find(
          ({ box, from, to }) =>
            box.x > 2 &&
            box.x + w < c.width - 2 &&
            box.y > (k ? ice.water + 5 : 2) &&
            box.y + box.height < (k ? c.height : ice.water - 2) &&
            !boxes.some((b) => overlap(b, box, 3) || overlap(b, spanOf(from, to), 1)) &&
            !cuts.some((q) => q.facets.some((o) => touches(o.shape, box))),
        )
      if (!free) continue
      boxes.push(free.box, spanOf(free.from, free.to))
      const fill = k ? '#FFFFFF' : c.ink
      marks.push(
        g(
          { 'data-cap': f.node.id, ...(f.leaves.every(pale) ? { opacity: 0.22 } : {}) },
          path(draw([[cx, cy], free.from, free.to], false), {
            fill: 'none',
            stroke: fill,
            'stroke-width': 0.9,
          }),
          c.label(free.x, free.y + size * 0.36, f.node.short, size, {
            'text-anchor': free.part === 1 ? 'end' : free.part ? 'middle' : 'start',
            'font-weight': 600,
            fill,
          }),
        ),
      )
    }
  })
  return marks
}

/** The place of a name outside the ice: its line, the middle of its text, and the part of the text before `x`. */
interface Seat {
  from: Point
  to: Point
  x: number
  y: number
  part: 0 | 0.5 | 1
}
const level = (x: number, y: number, side: number, reach = 16): Seat => ({
  from: [x, y],
  to: [x + side * (reach - 4), y],
  x: x + side * reach,
  y,
  part: side < 0 ? 1 : 0,
})
const upright = (x: number, y: number, side: number): Seat => ({
  from: [x, y],
  to: [x, y + side * 6],
  x,
  y: y + side * 14,
  part: 0.5,
})
const spanOf = (a: Point, b: Point): Box => ({
  x: Math.min(a[0], b[0]),
  y: Math.min(a[1], b[1]),
  width: Math.abs(a[0] - b[0]),
  height: Math.abs(a[1] - b[1]),
})
const turned = (p: Polygon): Polygon => p.map(([x, y]): Point => [y, x])
/** The first and the last point of some shapes on the horizontal line at `y`. */
const edgeAt = (shapes: readonly Polygon[], y: number) => {
  const spans = shapes.map((p) => spanAt(p, y))
  return [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))] as const
}
const touches = (p: Polygon, b: Box) =>
  p.some(([x, y]) => x > b.x - 3 && x < b.x + b.width + 3 && y > b.y && y < b.y + b.height) ||
  [0, 0.5, 1].some((t) => [0, 1].some((u) => holds(p, [b.x + b.width * t, b.y + b.height * u])))

/**
 * The name of a facet at its best size, or nothing when the facet is too small. The ice above the water can have a
 * notch, and a layer with one piece has the wave of the layer below it.
 */
function nameOf(c: Context, f: Facet, amount: string | undefined, notched: boolean, large: boolean) {
  const big = clamp(Math.sqrt(area(f.shape)) / 6, 10.5, 20)
  const find = notched ? boxInside : boxIn
  const long =
    big > (large ? 11 : 14) && amount
      ? nameIn(c, f.node.short, f.shape, big, 26, c.text.width(amount, 12), find)
      : undefined
  if (long) return { ...long, amount }
  // The room above the name is for the sign of the domain.
  const name = nameIn(c, f.node.short, f.shape, big, 8, 0, find)
  return name && { ...name, amount: undefined }
}

/** The name of a piece with the sign of its domain, and its amount when there is room. */
function words(c: Context, f: Facet, name: NonNullable<Name>, fill: string, strong = false): Mark[] {
  const ink = c.on(fill)
  const hue = c.color(f.node)
  const [tx, ty] = name.at
  const mid = ty + (name.amount ? -5 : 3.5)
  const at: Point = name.turned ? [0, 0] : [tx, mid]
  const edge = strong ? { stroke: fill, 'stroke-width': 3.5, 'paint-order': 'stroke' } : {}
  const block = c.block(...at, name, { fill: ink, 'font-weight': strong ? 700 : 600, ...edge })
  const marks: Mark[] = [
    name.turned ? g({ transform: 'translate(' + n(ty) + ' ' + n(-tx) + ') rotate(-90)' }, block) : block,
  ]
  // The sign of the domain is in proportion to the name.
  if (!name.turned)
    marks.push(
      rect(
        tx - name.size * 0.8,
        mid - name.tall / 2 - 3 - name.size * 0.25,
        name.size * 1.6,
        Math.max(3.6, name.size * 0.29),
        { fill: hue, stroke: '#FFFFFF', 'stroke-width': 1, 'stroke-opacity': 0.9 },
      ),
    )
  if (name.amount)
    marks.push(
      c.label(tx, mid + name.tall / 2 + 11, name.amount, 12, {
        'text-anchor': 'middle',
        fill: ink,
        ...edge,
      }),
    )
  return marks
}

const boxOf = (shape: Polygon): Box => {
  const [x, y] = centroid(shape)
  const r = Math.sqrt(area(shape)) / 2
  return { x: x - r, y: y - r, width: 2 * r, height: 2 * r }
}

/** A piece between two peaks ends where the ice ends. */
const air = (c: Context, f: Facet) => (f.open ? { 'clip-path': 'url(#tip-' + c.uid + ')' } : {})

/** Ice above the water, ice below it, and the ice that nobody measured: an outline of dashes without planes. */
type Kind = 'dry' | 'wet' | 'open'
const edgeOf = (kind: Kind, fill: string) =>
  kind === 'dry' ? mix(fill, '#4C8BAA', 0.55) : mix(fill, '#FFFFFF', kind === 'open' ? 0.72 : 0.62)
const dashes = '5 4'

/** One piece of ice: flat planes that meet at one point, and that take more or less light. */
function facet(c: Context, f: Facet, fill: string, kind: Kind, name: Name, pale: boolean): Mark {
  const [x, y] = centroid(f.shape)
  // A capability can have a piece at more than one depth. Its first place is the one that other views use.
  return c.cap(
    f.node,
    boxOf(f.shape),
    pale ? { opacity: 0.22 } : {},
    path(draw(f.shape), {
      fill,
      stroke: edgeOf(kind, fill),
      'stroke-width': kind === 'dry' ? 1 : 1.2,
      'stroke-dasharray': kind === 'open' ? dashes : null,
      'stroke-linejoin': 'round',
      'data-mark': 1,
      ...air(c, f),
    }),
    g(
      { 'pointer-events': 'none', ...air(c, f) },
      kind !== 'open' && planesOf(f, fill, kind === 'dry'),
      name
        ? words(c, f, name, fill)
        : area(f.shape) > 60 && circle(x, y, 3.2, { fill: c.color(f.node), stroke: '#FFFFFF' }),
    ),
  )
}

/**
 * The ice of a very large model. The name of each domain stands on its part of the layer, and the
 * capabilities are the small planes in it.
 */
function regions(
  c: Context,
  cut: Cut,
  tones: readonly string[],
  kind: Kind,
  names: Names,
  pale: (l: Node) => boolean,
  key: Node | undefined,
  detail: boolean,
): Mark[] {
  const dry = kind === 'dry'
  const dash = kind === 'open' ? dashes : null
  const plane = (f: Facet) => {
    const fill = ramp(tones, f.light)
    const attrs = f.leaves.every(pale) ? { opacity: 0.22 } : {}
    const shape = path(draw(f.shape), {
      fill,
      stroke: edgeOf(kind, fill),
      'stroke-width': 0.6,
      'stroke-dasharray': dash,
      'stroke-linejoin': 'round',
      'data-mark': 1,
      ...air(c, f),
    })
    if (f.node.children.length === 0 && !f.node.implicit) return c.cap(f.node, boxOf(f.shape), attrs, shape)
    // A group can be in more than one layer. Its first place is the one that other views use.
    const id = f.node.implicit ? f.node.domain.id : f.node.id
    return c.places.has(id)
      ? g({ 'data-cap': id, ...attrs }, shape)
      : c.cap(f.node, boxOf(f.shape), { 'data-group': 1, ...attrs }, shape)
  }
  return [
    ...cut.facets.flatMap((f) => (f.facets ?? []).map(plane)),
    ...cut.facets.map((f) =>
      path(draw(f.shape), {
        fill: 'none',
        stroke: dry ? '#5F93AC' : mix(ramp(tones, 1), '#FFFFFF', 0.72),
        'stroke-width': dry ? 1.5 : 1.8,
        'stroke-dasharray': dash,
        'stroke-linejoin': 'round',
        'pointer-events': 'none',
        ...air(c, f),
      }),
    ),
    ...cut.facets.map((f) => {
      const name = names.get(f)
      const [x, y] = centroid(f.shape)
      return g(
        { 'pointer-events': 'none', ...(f.leaves.every(pale) ? { opacity: 0.3 } : {}) },
        name && smallNames(c, f, tones, name, pale, key, detail),
        name
          ? words(c, f, name, ramp(tones, f.light), true)
          : area(f.shape) > 60 && circle(x, y, 3.2, { fill: c.color(f.node), stroke: '#FFFFFF' }),
      )
    }),
  ]
}

/** The names of the largest small planes, where they do not touch the name of their domain. */
function smallNames(
  c: Context,
  f: Facet,
  tones: readonly string[],
  own: NonNullable<Name>,
  pale: (l: Node) => boolean,
  key: Node | undefined,
  detail: boolean,
): Mark[] {
  const [ow, oh] = [own.wide / 2 + 5, own.tall / 2 + (own.amount ? 18 : 10)]
  const [ox, oy] = own.turned ? [own.at[1], -own.at[0]] : own.at
  const taken: Box[] = [
    own.turned
      ? { x: ox - oh, y: oy - ow, width: 2 * oh, height: 2 * ow }
      : { x: ox - ow, y: oy - oh, width: 2 * ow, height: 2 * oh },
  ]
  const free = (box: Box) => !taken.some((b) => overlap(box, b, 2))
  const marks: Mark[] = []
  // The findings speak about one capability. It has a sign, and its name can stand on other planes.
  const first = f.facets?.find((v) => key && holdsKey(v, key) && !v.leaves.every(pale))
  if (first) {
    const size = Math.max(11, c.text.floor)
    const [x, y] = centroid(first.shape)
    const w = c.text.width(first.node.short, size, 600)
    const near = [0, size * 0.5, -size * 0.5].flatMap((dy) => [w / 2 + 8, -w / 2 - 8].map((dx) => [dx, dy]))
    const over = [1, -1].flatMap((way) =>
      [0, w / 4, -w / 4, w / 2, -w / 2].map((dx) => [dx, way * (size + 2)]),
    )
    const at = [...near, ...over]
      .map(([dx, dy]): Point => [x + dx, y + dy])
      .find(
        ([a, b]) =>
          boxHeld(f.shape, [a, b], w + 6, size * 1.3) &&
          free({ x: a - w / 2, y: b - size * 0.6, width: w, height: size * 1.2 }),
      )
    if (at) {
      const fill = ramp(tones, f.light)
      taken.push({
        x: Math.min(at[0] - w / 2, x - 5),
        y: Math.min(at[1] - size * 0.6, y - 5),
        width: w + 14,
        height: size * 1.3,
      })
      marks.push(
        circle(x, y, 3.6, { fill: c.color(first.node), stroke: '#FFFFFF' }),
        c.label(at[0], at[1] + size * 0.35, first.node.short, size, {
          'text-anchor': 'middle',
          'font-weight': 600,
          fill: c.on(fill),
          stroke: fill,
          'stroke-width': 3,
          'paint-order': 'stroke',
        }),
      )
    }
  }
  for (const v of (detail && f.facets) || []) {
    if (v.leaves.every(pale) || v.open || v === first) continue
    const name = nameIn(c, v.node.short, v.shape, 10.5, 0, 0, boxInside)
    if (!name || name.turned) continue
    const [x, y] = name.at
    const box = { x: x - name.wide / 2, y: y - name.tall / 2, width: name.wide, height: name.tall }
    if (free(box)) marks.push(c.block(x, y, name, { fill: c.on(ramp(tones, v.light)), 'font-weight': 500 }))
  }
  return marks
}

/** The planes of a piece. Each one is between two main corners and the point where all planes meet. */
function planesOf(f: Facet, fill: string, dry: boolean): Mark[] {
  const turn = signed(f.shape)
  const top = peak(f, turn)
  if (!top) return []
  const light = dry ? '#FFFFFF' : mix(fill, '#FFFFFF', 0.6)
  const dark = mix(fill, dry ? '#3F7FA0' : '#0A3450', 0.5)
  const main = corners(f.shape, 7)
  return main.map((from, k) => {
    const to = main[(k + 1) % main.length]
    const count = (to - from + f.shape.length) % f.shape.length || f.shape.length
    const side = range(count + 1).map((i) => f.shape[(from + i) % f.shape.length])
    const [p, q] = [side[0], side[count]]
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    // The outside of a side is to the right of its direction.
    const lit = (turn * ((q[1] - p[1]) * -0.62 - (q[0] - p[0]) * -0.78)) / long
    return path(draw([...side, top]), {
      fill: lit > 0 ? light : dark,
      'fill-opacity': Math.abs(lit) * (lit > 0 ? 0.36 : 0.26),
    })
  })
}

/** The places of the main corners of a polygon. The corner that changes the area least goes first. */
function corners(p: Polygon, most: number): number[] {
  const kept = range(p.length)
  const least = area(p) * 0.006
  while (kept.length > 3) {
    const sizes = kept.map((at, i) =>
      area([p[kept[(i + kept.length - 1) % kept.length]], p[at], p[kept[(i + 1) % kept.length]]]),
    )
    const i = sizes.indexOf(Math.min(...sizes))
    if (kept.length <= most && sizes[i] > least) break
    kept.splice(i, 1)
  }
  return kept
}
const signed = (p: Polygon) => Math.sign(signedArea(p)) || 1

/** The point where the planes of a piece meet. It is nearer to the light, and it sees each side of the piece. */
function peak(f: Facet, turn: number): Point | undefined {
  const [x, y] = centroid(f.shape)
  const r = Math.sqrt(area(f.shape)) / 2
  const next = random('plane' + f.node.id)
  const a = r * (0.1 + 0.4 * next()),
    b = r * (0.15 + 0.45 * next())
  const found = [1, 0.6, 0.25, 0, -0.4]
    .map((t): Point => [x - a * t, y - b * t])
    .find((top) =>
      f.shape.every((p, i) => signedArea([p, f.shape[(i + 1) % f.shape.length], top]) * turn > -0.01),
    )
  if (found) return found
  // A piece with a notch: find the part of it that sees each side.
  const sees = f.shape.reduce<Polygon>((left, p, i) => {
    const q = f.shape[(i + 1) % f.shape.length]
    const [u, v] = [(q[1] - p[1]) * turn, (p[0] - q[0]) * turn]
    return left.length ? clipHalf(left, u, v, u * p[0] + v * p[1]) : left
  }, f.shape)
  return sees.length > 2 ? centroid(sees) : undefined
}

const inSky = (points: readonly Point[], x: number, y: number, size: number): Polygon =>
  points.map(([a, b]): Point => [x + a * size, y - b * size])
/** Far ice on the horizon: the full outline, and the side in the shadow. */
const farIce: readonly (readonly [readonly Point[], readonly Point[]])[] = [
  [
    [
      [0, 0],
      [0.12, 0.1],
      [0.2, 0.26],
      [0.31, 0.34],
      [0.4, 0.62],
      [0.47, 0.55],
      [0.55, 0.3],
      [0.7, 0.24],
      [0.84, 0.09],
      [1, 0],
    ],
    [
      [0.4, 0.62],
      [0.47, 0.55],
      [0.55, 0.3],
      [0.7, 0.24],
      [0.84, 0.09],
      [1, 0],
      [0.6, 0],
      [0.5, 0.18],
      [0.42, 0.3],
    ],
  ],
  [
    [
      [0, 0],
      [0.05, 0.16],
      [0.2, 0.22],
      [0.52, 0.2],
      [0.62, 0.31],
      [0.75, 0.27],
      [0.9, 0.1],
      [1, 0],
    ],
    [
      [0.62, 0.31],
      [0.75, 0.27],
      [0.9, 0.1],
      [1, 0],
      [0.7, 0],
      [0.66, 0.14],
    ],
  ],
]

/** A cloud of flat bars with round ends. */
const cloud = (x: number, y: number, size: number, fill: string) =>
  g(
    {},
    [
      [0, 0, 1],
      [0.16, -0.085, 0.56],
      [0.3, -0.17, 0.27],
      [0.24, 0.085, 0.62],
    ].map(([dx, dy, w]) =>
      rect(x + dx * size, y + dy * size, w * size, size * 0.088, { rx: size * 0.044, fill }),
    ),
  )

/** The sky, the far ice and the water. Nothing here is data, except the depth of the water. */
function scenery(c: Context, world: World, ice: Ice, keys: readonly number[]) {
  const { water } = ice
  const x0 = -260,
    long = c.width + 520,
    end = c.height + 12
  const sky = 'sky-' + c.uid
  c.defs.push({
    tag: 'linearGradient',
    attrs: { id: sky, x1: 0, y1: 0, x2: 0, y2: 1 },
    children: world.sky.map((color, offset) => ({
      tag: 'stop',
      attrs: { offset, 'stop-color': color },
      children: [],
    })),
  })
  const k = clamp(Math.min(water / 330, c.width / 1100), 0.4, 1.3)
  c.add(
    rect(x0, 0, long, water, { fill: 'url(#' + sky + ')' }),
    circle(c.width * 0.2, water * 0.27, 34 * k, { fill: world.sun }),
    g(alive('drift', { time: 60, by: 22 }), cloud(c.width * 0.215, water * 0.31, 170 * k, world.cloud)),
    c.width >= 1000 &&
      g(
        alive('drift', { time: 80, by: 30, delay: 30 }),
        cloud(c.width * 0.7, water * 0.13, 130 * k, world.cloud),
      ),
    c.theme.dark && stars(c, water),
    [
      [0.145, 150, 0],
      [0.905, 190, 1],
    ].map(([x, size, i]) => [
      path(draw(inSky(farIce[i][0], c.width * x, water, size * k)), { fill: world.far[0] }),
      path(draw(inSky(farIce[i][1], c.width * x, water, size * k)), { fill: world.far[1] }),
    ]),
  )
  // Where one depth ends, the water is one tone darker.
  const floors: [number, number][] = [[water, 0]]
  ice.body.forEach((b, i) => i && floors.push([b.top, keys[i] - 1]))
  if (ice.loose) {
    const last = ice.body[ice.body.length - 1]
    floors.push([last ? (last.bottom + ice.loose.top) / 2 : ice.loose.top - 8, 3])
  }
  floors.forEach(([y, tone], i) => {
    const wave = range(Math.ceil(long / 40) + 1).map((j): Point => {
      const x = x0 + j * 40
      return [x, i ? y + 2.5 * Math.sin(x / 97 + i * 2) + 1.5 * Math.sin(x / 41 + i) : y]
    })
    c.add(path(draw([...wave, [x0 + long, end], [x0, end]]), { fill: world.sea[tone] }))
  })
  // Sunlight falls into the water. It ends before the deep.
  const beam = 'beam-' + c.uid
  c.defs.push({
    tag: 'linearGradient',
    attrs: { id: beam, x1: 0, y1: 0, x2: 0, y2: 1 },
    children: [c.theme.dark ? 0.07 : 0.17, 0].map((opacity, offset) => ({
      tag: 'stop',
      attrs: { offset, 'stop-color': '#FFFFFF', 'stop-opacity': opacity },
      children: [],
    })),
  })
  const deep = Math.min(c.height - water, c.height * 0.62)
  c.add(
    [-0.02, 0.1, 0.19, 0.62, 0.8, 0.9].map((x, i) => {
      const a = c.width * x,
        w = c.width * (0.03 + 0.022 * ((i * 2) % 3)),
        d = deep * (0.72 + 0.14 * ((i * 5) % 3))
      return path(
        draw([
          [a, water],
          [a + w, water],
          [a + w * 1.9 + d * 0.34, water + d],
          [a + d * 0.34, water + d],
        ]),
        {
          fill: 'url(#' + beam + ')',
        },
      )
    }),
    // Cold water round the ice, in two tones.
    ice.outlines.slice(1).flatMap((o) =>
      [30, 14].map((w) =>
        path(draw(o), {
          fill: 'none',
          stroke: world.foam,
          'stroke-opacity': 0.07,
          'stroke-width': w,
          'stroke-linejoin': 'round',
        }),
      ),
    ),
  )
}

/** Small stars, for the night only. */
function stars(c: Context, water: number): Mark[] {
  const next = random('stars')
  return range(Math.round((c.width * water) / 9000)).map((i) =>
    circle(next() * c.width, next() ** 1.5 * water * 0.8, 0.6 + next() * 0.7, {
      fill: '#EAF2F4',
      'fill-opacity': 0.3 + 0.5 * next(),
      ...(i % 5 ? {} : alive('twinkle', { time: 3 + 4 * next(), delay: 6 * next() })),
    }),
  )
}

/** The surface of the water, in front of the ice, and the customer in a small boat. */
function surface(c: Context, world: World, ice: Ice, boat: number): Mark {
  const { water } = ice
  // The small waves stay beside the ice, because names stand on the ice.
  const near = ice.outlines
    .flat()
    .filter((p) => p[1] < water + 34 && p[1] > water - 1)
    .map((p) => p[0])
  const from = Math.min(c.width, ...near) - 16,
    to = Math.max(0, ...near) + 16
  const next = random('ripples')
  const count = Math.round(c.width / 46)
  const s = boat / 50
  const [hull, sail] = world.boat
  const at = (points: readonly Point[]) =>
    draw(points.map(([x, y]): Point => [30 * s + x * s, water + y * s]))
  return g(
    {},
    line(-260, water, c.width + 260, water, { stroke: world.foam, 'stroke-width': 2.4 }),
    range(3).map((k) =>
      g(
        alive('drift', { time: 13 + 5 * k, by: 7 + 3 * k, delay: 4 * k }),
        range(Math.ceil(count / 3)).map((i) => {
          const x = ((i + next() * 0.8) * c.width * 3) / count + k * 30
          const w = 12 + next() * 26
          const y = water + 6 + k * 6 + next() * 3
          if (x + w > from && x < to) return undefined
          return line(x, y, x + w * (1 - k * 0.2), y, {
            stroke: world.foam,
            'stroke-opacity': 0.5 - 0.13 * k,
            'stroke-width': 1.6,
            'stroke-linecap': 'round',
          })
        }),
      ),
    ),
    g(
      alive('bob', { time: 5, by: 1.6 }),
      path(
        at([
          [-1.2, -8],
          [-1.2, -58],
          [1.2, -58],
          [1.2, -8],
        ]),
        { fill: hull },
      ),
      path(
        at([
          [3, -55],
          [3, -13],
          [25, -13],
        ]),
        { fill: sail },
      ),
      path(
        at([
          [-3, -48],
          [-3, -13],
          [-18, -13],
        ]),
        { fill: mix(sail, '#84B1C9', 0.45) },
      ),
      path(
        at([
          [-25, -9.5],
          [29, -9.5],
          [20, 3],
          [-17, 3],
        ]),
        { fill: hull },
      ),
    ),
  )
}
