import type { Need } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { circle, path } from '../scene/node.js'
import type { Movement, State } from './clockwork.js'
import { gold, orange, steel } from './clockwork-case.js'
import type { Metal } from './clockwork-case.js'
import { toothed } from './clockwork-gears.js'
import type { Gear } from './clockwork-gears.js'
import { sizeOf } from './clockwork-loops.js'
import type { Waits } from './clockwork-loops.js'
import { waitsAt, worksOf } from './clockwork-net.js'
import { jewel } from './clockwork-rim.js'
import { count, list } from './view.js'
import type { Context, Legend } from './view.js'

// The legend and the findings of the watch.

/** A small gear for the legend. */
const token = (label: string, tone: typeof gold, hue = '#5B7480'): Legend => {
  const x: Gear = { x: 11, y: 12, r: 8.5, teeth: 14, phase: 0 }
  return {
    type: 'art',
    label,
    width: 22,
    height: 24,
    marks: [path(toothed(x), { fill: tone.face }), circle(11, 12, 4.6, { fill: hue })],
  }
}

/** The colour of a gear for a capability outside the open part. */
export const strange = (c: Context) => c.empty

function legendOf(c: Context, w: Waits, geared: readonly Node[], colour: Metal) {
  const { shown, hidden } = worksOf(c)
  // The same signs after each cut, because a change of the legend would move the gears.
  c.domainLegend()
  if (w.loops.length) {
    c.legends.push(token('In a loop', gold))
    if (w.behind.length)
      c.legends.push({
        type: 'art',
        label: 'Behind a loop',
        width: 18,
        height: 24,
        marks: jewel(9, 12, 4.6, 'behind', c.quiet, colour.rim),
      })
  }
  c.legends.push(token('Can start', steel))
  // A visible capability has parts, and often not all of them wait.
  if (hidden && w.loops.length)
    c.legends.push({
      type: 'art',
      label: 'Only some parts of it wait',
      width: 20,
      height: 24,
      marks: jewel(10, 12, 4.6, 'loop', c.quiet, colour.rim, 0.6),
    })
  if (geared.some((x) => !shown(x))) c.legends.push(token('Outside ' + c.atlas.name, gold, strange(c)))
  if (w.loops.length)
    c.legends.push({
      type: 'art',
      label: 'Link to cut',
      width: 30,
      height: 24,
      marks: [
        circle(6, 12, 5.5, { fill: orange }),
        path('M6 9.5L20 8L30 12L20 16L6 14.5Z', { fill: orange }),
      ],
    })
}

/** What each finding needs. */
function wordsOf(c: Context, { cuts: all }: Waits, { next, cuts, same, left }: State) {
  const { net, mine, units, shown, level, size } = worksOf(c)
  // An open part can wait for a loop that goes on outside it.
  const part = mine.size < net.nodes.length ? c.atlas.name : undefined
  const own = (nodes: Iterable<Node>) => [...nodes].filter((x) => mine.has(x) && !net.groups.has(x))
  /** The visible capabilities for a finding, each one once. */
  const seen = (nodes: Iterable<Node>) => [...new Set([...nodes].flatMap((x) => shown(x) ?? []))]
  const free = (a: number, b: number) => {
    const still = new Set(waitsAt(c, b))
    return waitsAt(c, a).filter((l) => !still.has(l))
  }
  return {
    part,
    own,
    seen,
    free,
    some: (n: number) => count(n, 'capability') + level,
    names: (nodes: readonly Node[]) => list([...new Set(nodes)].map((x) => x.short)),
    /** How many wait behind the loops, and how much this is with the loops. */
    behind: (n: number, them: string) =>
      (n
        ? count(n, 'more capability', 'more capabilities') +
          (n === 1 ? ' waits' : ' wait') +
          ' behind ' +
          them
        : '') +
      (n ? '. ' : '') +
      'Together, this is ' +
      Math.round((left / own(units).length) * 100) +
      '% of ' +
      (part ?? 'the model') +
      '.',
    /** What the next cut gives, and how many cuts open all loops. */
    ahead(end: boolean) {
      if (next.length) {
        const start = free(cuts, cuts + next.length)
        const ends = [...new Set(next.map((l) => l.to))]
        c.find(
          (cuts ? 'Next, cut ' : 'First, cut ') +
            (next.length === 1
              ? 'the link from ' + next[0].from.short + ' to ' + next[0].to.short
              : ends.length === 1
                ? 'the ' + next.length + ' links in the loop that ' + ends[0].short + ' waits for'
                : count(next.length, 'link')) +
            '. ' +
            (start.length
              ? 'Then ' + count(start.length, 'capability') + (part ? ' in ' + part : '') + ' can start.'
              : 'It opens a loop, but no capability can start before the next cut.') +
            (same.size ? ' A cut at an orange arrow has the same result.' : ''),
          seen(start.length ? start : [next[0].from, next[0].to]),
        )
      }
      if (end)
        c.find(
          'Cut ' +
            all.list.length +
            ' of ' +
            count(size, 'link') +
            (part ? ', and nothing in ' + part + ' waits for a loop.' : ', and no loop is left.'),
          seen(all.list.flatMap((l) => [l.from, l.to])),
        )
    },
  }
}

export function report(
  c: Context,
  w: Waits,
  parts: Movement['parts'],
  trains: Movement['trains'],
  state: State,
  colour: Metal,
) {
  const words = wordsOf(c, w, state)
  const gears = [...parts, ...trains].flatMap((p) => p.nodes)
  legendOf(c, w, gears, colour)
  if (state.cuts) afterCuts(c, state, words)
  else if (!w.loops.length) noLoop(c, w, words)
  else if (words.part) inPart(c, w, words)
  else inModel(c, w, parts, words)
  const [inside, behind] = [state.now.inside, state.now.behind].map((x) => words.own(x).length)
  c.description =
    'The inside of a watch. ' +
    (state.left
      ? words.some(inside) +
        ' in a loop are gold gears that cannot turn. ' +
        count(behind, 'capability') +
        (behind === 1 ? ' waits' : ' wait') +
        ' behind them.'
      : 'All gears can turn, because no loop is left in the links.')
}
type Words = ReturnType<typeof wordsOf>

function afterCuts(c: Context, { now, cuts, left }: State, { some, seen, own, free, names, ahead }: Words) {
  c.find(
    'After ' +
      count(cuts, 'cut') +
      ', ' +
      (left ? some(left) + ' still ' + (left === 1 ? 'waits' : 'wait') : 'no capability waits') +
      '. Before the cuts, it was ' +
      waitsAt(c, 0).length +
      '.',
    seen(left ? own([...now.inside, ...now.behind]) : free(0, cuts)),
  )
  const start = free(cuts - 1, cuts)
  if (start.length && start.length < 40)
    c.find(
      'The last cut lets ' + count(start.length, 'capability') + ' start: ' + names(start) + '.',
      seen(start),
    )
  ahead(false)
}

function noLoop(c: Context, { trains }: Waits, { part, some, seen, own }: Words) {
  c.find(
    part
      ? 'Nothing in ' + part + ' waits for a loop, so all gears can turn.'
      : 'This model has no loop. No capability waits for itself, so all gears can turn.',
  )
  const long = own(trains[0] ?? [])
  if (long.length > 1)
    c.find(
      'The longest chain has ' +
        some(long.length) +
        ', from ' +
        long[0].short +
        ' to ' +
        long[long.length - 1].short +
        '.',
      seen(long),
    )
}

/** An open part. The loops can go on outside it. */
function inPart(c: Context, w: Waits, { part, some, seen, own, names, behind, ahead }: Words) {
  const [inside, after] = [own(w.inside), own(w.behind)]
  const outside = sizeOf(worksOf(c).net, w.inside) - inside.length
  const loops = w.loops.length > 1 ? count(w.loops.length, 'loop') : 'a loop'
  if (inside.length) {
    c.find(
      some(inside.length) +
        ' in ' +
        part +
        (inside.length === 1 ? ' is in ' : ' are in ') +
        loops +
        (outside ? ' with ' + outside + ' outside it.' : ': ' + names(inside) + '.'),
      seen(inside),
    )
    c.find(behind(after.length, w.loops.length > 1 ? 'them' : 'it'), seen([...inside, ...after]))
  } else
    c.find(
      'No loop goes through ' +
        part +
        ', but ' +
        some(after.length) +
        (after.length === 1 ? ' waits' : ' wait') +
        ' for one outside it.',
      seen(after),
    )
  ahead(true)
}

function inModel(
  c: Context,
  { loops, behind: all }: Waits,
  parts: Movement['parts'],
  { some, seen, own, names, behind, ahead }: Words,
) {
  const [first] = loops
  const after = own(all)
  const rings = parts.filter((p) => p.large && p.loop === first).map((p) => p.ring)
  c.find(
    some(own(first.nodes).length) +
      ' wait for each other in ' +
      (loops.length > 1 ? 'the largest loop' : 'one loop') +
      (rings.length
        ? '. No ring of gears can show all of them, so the gears show ' +
          (rings.length === 1 ? 'one short loop' : rings.length + ' short loops') +
          ' inside it.'
        : ': ' + names(own([...(first.rings[0] ?? []), ...first.nodes])) + '.'),
    seen(first.nodes),
  )
  if (rings.length) {
    // The ring in which most other capabilities wait too.
    const links = (ring: readonly Node[]) =>
      first.links.reduce((s, l) => s + (ring.includes(l.from) || ring.includes(l.to) ? 1 : 0), 0) /
      ring.length
    const ring = rings.reduce((a, b) => (links(b) > links(a) ? b : a))
    c.find(
      'A short loop with many links goes from ' +
        ring
          .map((x) => x.short)
          .join(', to ')
          .replace(', to ', ' to ') +
        ' and back to ' +
        ring[0].short +
        '.',
      seen(ring),
    )
  }
  const them = loops.length > 1 ? 'them' : 'the loop'
  c.find(
    (loops.length > 1 ? 'The model has ' + count(loops.length, 'loop') + '. ' : '') +
      (after.length ? behind(after.length, them) : 'No other capability waits behind ' + them + '.'),
    seen(after.length ? after : first.nodes),
  )
  ahead(true)
}
