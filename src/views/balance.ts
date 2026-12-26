import { levelEnd, shownCount } from '../model/count.js'
import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { clamp, sum } from '../scene/geometry.js'
import { rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Fitted } from '../scene/text.js'
import { groundOf } from '../scene/theme.js'
import { crate, pack, singles } from './balance-crate.js'
import { areaFor, arrange, clearance, pile } from './balance-pile.js'
import type { Outline, Stone, Taste, Weight } from './balance-pile.js'
import { beam, hanger, hookOf, stand, tones, turnOf } from './balance-scale.js'
import type { Rig, Tones } from './balance-scale.js'
import { At, insideOf } from './inside.js'
import { belowZero, known, lower } from './parts.js'
import { insideLacking, shareKnown } from './unknown.js'
import { count, decimal, defineView } from './view.js'
import type { Bound, Context, Data } from './view.js'

const totalOf = (list: readonly Weight[]) => sum(list.map((x) => x.value))
/** With at most one decimal. Many weights ask for it, so it does not use the slow function for all languages. */
const tenth = (v: number) => (v < 1000 ? String(Math.round(v * 10) / 10) : decimal(v))
const percent = (v: number) => (v > 0 && v < 0.01 ? 'less than 1' : String(Math.round(v * 100))) + '%'

/** All capabilities with money, the largest first. */
const weightsOf = (data: Data, m: Bound): Weight[] =>
  known(data.atlas.leaves, m)
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value || a.node.index - b.node.index)

/** The number of capabilities on the left side that brings the beam nearest to level. */
export function levelAt(list: readonly Weight[]): number {
  const half = totalOf(list) / 2
  let best = 1,
    least = Infinity
  list.reduce((before, x, i) => {
    const now = before + x.value
    if (Math.abs(now - half) < least - 1e-9) {
      least = Math.abs(now - half)
      best = i + 1
    }
    return now
  }, 0)
  return best
}

/** What the measure is, in one common word. */
const wordOf = (m: Bound) =>
  m.measure.role === 'cost' ? 'money' : m.measure.role === 'people' ? 'people' : lower(m.label)

/** The size of all parts. Each pan is as wide as its half of the space permits. */
function rigOf(c: Context): Rig {
  const { width, height } = c
  const u = clamp(Math.min(width / 1100, height / 840), 0.45, 2)
  const middle = 46 * u
  const pan = Math.min((width - middle) / 4 - 2, height * 0.56)
  const arm = middle / 2 + pan
  const y = 66 * u
  const plinth = height - 40 * u
  const most = Math.min(0.2, (47 * u) / arm)
  const swing = arm * Math.sin(most)
  const drop = plinth - 33 * u - swing - y
  const neck = 24 * u
  return {
    u,
    width,
    height,
    x: width / 2,
    y,
    arm,
    pan,
    drop,
    neck,
    plinth,
    horizon: height - 52 * u,
    most,
    dial: Math.min(drop * 0.4, 250 * u),
  }
}

/** From the middle of a pan to its chain, at a height above the pan. */
const chainAt = (r: Rig, height: number) => (r.pan - 7 * r.u) * (1 - height / (r.drop - r.neck))

/**
 * The sides of a pile and the area for all the money, so that a side with a little more than half of
 * it still fits. The upper corners of a row go past the side of the pile by half of a step. The steps
 * are high near the pan, where the large weights are, so the pile needs more space there.
 */
function planOf(r: Rig, all: number, first: number, last: number): { o: Outline; scale: number } {
  const steep = (r.pan - 7 * r.u) / (r.drop - r.neck)
  const gap = Math.max(1.5, 2 * r.u)
  let best = { o: { base: r.pan, slope: 0, gap }, scale: 0 }
  for (let part = 0.5; part <= 0.8; part += 0.03) {
    const high = part * (r.drop - r.neck)
    const outline = (scale: number): Outline => {
      const step = (value: number) => (Math.sqrt((value * scale) / 1.5) * 1.2 * steep) / 2 + 9 * r.u
      const base = 2 * (chainAt(r, 0) - step(first)),
        top = 2 * (chainAt(r, high) - step(last))
      return { base, slope: Math.max(0.02, (base - top) / high), gap }
    }
    let lo = 0,
      hi = (r.pan * r.drop * 2) / all
    for (let i = 0; i < 30; i++) {
      const scale = (lo + hi) / 2
      const o = outline(scale)
      const fits =
        o.base > 40 * r.u && o.base - o.slope * high > 36 * r.u && areaFor(high, o) > scale * all * 0.53
      if (fits) lo = scale
      else hi = scale
    }
    if (lo > best.scale) best = { o: outline(lo), scale: lo }
  }
  return best
}

export const balance = defineView({
  id: 'balance',
  title: 'Balance',
  question: 'How few capabilities take half of the money?',
  family: 'strategy',
  guide:
    'Each weight is a capability, and its area is its money. Small ones can share a weight with the name of their domain. The left pan has the largest ones, and the right pan has all the others. The lower pan has more money.',
  aspect: 1.6,
  ground: (t) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#EAF0F0', '#12242D'),
  channels: [
    {
      key: 'size',
      label: 'Weight',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add a cost or a number of people for each capability.',
    },
  ],
  params: (data) => {
    const m = data.maybe('size')
    const list = m ? weightsOf(data, m) : []
    return [
      {
        key: 'left',
        label: 'Capabilities on the left',
        type: 'range',
        min: 1,
        max: Math.max(2, list.length),
        step: 1,
        default: list.length ? levelAt(list) : 1,
      },
    ]
  },
  draw(c) {
    const m = c.measure('size')
    // The piles stay between two drawings, and they point to these weights.
    const list = c.keep('weights ' + m.id, () => weightsOf(c, m))
    const t = tones(c)
    const r = rigOf(c)
    const all = totalOf(list) || 1
    const left = list.slice(0, c.range('left')),
      right = list.slice(left.length)
    const share = totalOf(left) / all
    const difference = totalOf(left) - totalOf(right)
    const angle = list.length ? turnOf(r, difference / all) : 0

    // Both pans have one scale. It changes only when one side has much more than half.
    const level = levelAt(list)
    const needs = needsOf(c)
    type Plan = { o: Outline; scale: number; single: number }
    const shapeOf =
      ({ o, scale: most }: Plan) =>
      (side: 0 | 1, k: number) => {
        const mine = totalOf(list.slice(0, k)) / all
        const scale = (most * 0.53) / Math.max(0.53, mine, 1 - mine)
        // A small pile stands in the middle of its pan, with the same form as a large one.
        const size = ((side ? 1 - mine : mine) * scale) / (most * 0.53)
        return { scale, o: { ...o, base: o.base * Math.min(1, Math.sqrt(size / 0.4)) } }
      }
    /** Both piles. Very large weights have high steps, so they can need a smaller scale. */
    const stack = (p: Plan, k: number, keep: (key: string, make: () => Weight[][]) => Weight[][]) => {
      const shapeAt = shapeOf(p)
      const rows = arrange(list, k, level, p.single, shapeAt, needs.taste, keep)
      const whole = shapeAt(0, k).scale
      let part = 1
      const piles = () => rows.map((s, i) => pile(s, whole * part, shapeAt(i ? 1 : 0, k).o))
      let stones = piles()
      while (stones.some((s) => clearance(s, (h) => chainAt(r, h)) < 6 * r.u) && part > 0.1) {
        part *= 0.97
        stones = piles()
      }
      return { stones, part }
    }
    const plan = c.keep('plan ' + m.id, (): Plan => {
      const single = list.length
      const p = { ...planOf(r, all, list[0]?.value ?? 1, list[level - 1]?.value ?? 1), single }
      p.single = singles(list, p.scale, needs.area)
      if (p.single === single) return p
      // Large shared weights have high steps, so the scale is smaller, and fewer names have room.
      for (let i = 0; i < 2; i++) {
        const pans = [pack(list, p.single, 0, level), pack(list, p.single, level, single)]
        const first = Math.max(...pans.flat().map((w) => w.value))
        Object.assign(p, planOf(r, all, first, Math.min(...pans.map((x) => x[x.length - 1].value))))
        p.scale *= stack(p, level, (_, make) => make()).part
        p.single = Math.min(p.single, singles(list, p.scale, needs.area))
      }
      return p
    })
    const { stones } = stack(plan, left.length, (key, make) => c.keep([m.id, key].join('|'), make))

    const tops = stones.map((s) => Math.max(0, ...s.map((q) => -q.box.y)))
    c.add(stand(r, t), hanger(r, t, -1, angle, tops[0]), hanger(r, t, 1, angle, tops[1]), beam(r, t, angle))
    plate(c, r, t, m, difference)
    stones.forEach((s, i) => {
      const [x, y] = hookOf(r, i ? 1 : -1, angle)
      const alone = s.some((q) => !q.parts)
      s.forEach((q, k) => c.add(weight(c, m, q, x, y + r.drop, !i && !k, alone)))
    })
    list.forEach((x, i) => {
      c.note(x.node, 'Place by size', i + 1 + ' of ' + list.length)
      c.note(x.node, 'Part of the ' + wordOf(m), tenth((100 * x.value) / all) + '%')
    })
    const holes = c.atlas.leaves.some((l) => m.of(l) === undefined)
    numbers(c, r, [left, right], all, (holes ? 'known ' : '') + wordOf(m), m)
    c.domainLegend()
    report(c, m, list, left, right)
    c.description =
      list.length === 1
        ? `A balance with two pans. Only the left pan has a weight: ${list[0].node.short}.`
        : 'A balance with two pans. The left pan has the ' +
          shownCount(c.atlas, left.length) +
          ' with the most ' +
          wordOf(m) +
          ', and the right pan has the other ' +
          decimal(right.length) +
          '.'
  },
})

const least = (c: Context) => (c.width < 1000 ? 8.5 : 9.5)
/** The name of a weight, or nothing when it is too small. */
function nameOf(c: Context, node: Node, width: number, height: number) {
  const min = least(c)
  const max = clamp(Math.sqrt(width * height) * 0.17, min, 30)
  const weight = max < min * 1.3 ? 600 : 700
  const room = width - 2 * Math.min(6, 1.2 + width * 0.025)
  const o = { width: room, height: height - 4.5, max, min, weight, lines: 3 }
  const fit = c.text.fit(node.short, o)
  return fit && { ...fit, weight }
}
/** The same lines, but with almost the same length. */
function even(c: Context, name: Fitted & { weight: number }): string[] {
  const text = name.lines.join(' ')
  let best = name.lines
  for (let w = name.width; w > name.width * 0.5; w *= 0.96) {
    const lines = c.text.wrap(text, name.size, w, name.weight)
    if (lines.length > best.length) break
    best = lines
  }
  return best
}
/**
 * The best weight has its name and is a little wider than high. The layout asks this many times, so
 * the smallest width for one, two and three lines of each name is ready before it starts.
 */
function needsOf(c: Context): { taste: Taste; area: (node: Node) => number } {
  const size = least(c)
  const needs = new Map<Node, number[]>()
  const needOf = (node: Node) => {
    const old = needs.get(node)
    if (old) return old
    const words = node.short.split(/[\s]+/)
    const widths = words
      .flatMap((_, i) => words.slice(i).map((_, k) => words.slice(i, i + k + 1).join(' ')))
      .map((t) => c.text.width(t, size, 600) + 0.01)
      .sort((x, y) => x - y)
    const own = [1, 2, 3].map(
      (n) =>
        widths.find((w) => {
          const lines = c.text.wrap(node.short, size, w, 600)
          return lines.length <= n && lines.every((l) => c.text.width(l, size, 600) <= w)
        }) ?? Infinity,
    )
    needs.set(node, own)
    return own
  }
  return {
    taste: (w, width, height) => {
      const shape = Math.log(width / height / 1.5)
      if (w.parts) {
        const short = Math.max(0, 1 - (width - 8) / (needOf(w.node)[0] * 1.15))
        return shape * shape * 0.6 + 6 * short + (height < size * 2.7 + 7 ? 2 : 0)
      }
      const lines = Math.min(3, Math.floor((height - 4.5) / (size * 1.08)))
      const named = lines > 0 && needOf(w.node)[lines - 1] <= width - 2.4 - width * 0.05
      return shape * shape * 0.3 + (named ? 0 : 1.5)
    },
    // A weight is not a long bar, so a name on one line also needs some height.
    area: (node) =>
      Math.min(
        ...needOf(node).map((w, i) => {
          const width = (w + 2.4) / 0.95
          return width * Math.max((i + 1) * size * 1.08 + 4.5, width / 3)
        }),
      ),
  }
}

/** One weight: a cast block with a light upper edge and a dark lower edge. */
function weight(
  c: Context,
  m: Bound,
  s: Stone,
  x: number,
  y: number,
  first: boolean,
  /** Some capabilities on this pan have a weight of their own. */
  alone: boolean,
): Mark {
  const box = { ...s.box, x: s.box.x + x, y: s.box.y + y }
  if (s.parts) {
    const more = s.parts.length + ' more'
    const number = alone ? more : count(s.parts.length, 'capability')
    const money = tenth(s.value)
    const extra = [[number, m.text(s.value)], [number, money], [more, money], [number], [more], []]
    return crate(c, s, box, first ? extra : extra.slice(1), least(c))
  }
  const fill = c.plate(c.color(s.node))
  const edge = Math.min(3, box.height * 0.09)
  const name = nameOf(c, s.node, box.width, box.height)
  const ink = c.on(fill)
  const small = name ? Math.max(least(c), name.size * 0.72) : 0
  const fits = (v: string) => c.text.width(v, small) < box.width - 8
  // The largest weight has its unit, and the others are shorter.
  const value = first && fits(m.text(s.value)) ? m.text(s.value) : tenth(s.value)
  const both = name && box.height - name.height > small * 1.5 + 6 && fits(value)
  const middle = box.x + box.width / 2
  const mid = box.y + box.height / 2 - (both ? small * 0.56 : 0)
  return c.cap(
    s.node,
    box,
    {},
    rect(box.x, box.y, box.width, box.height, { rx: Math.min(3, edge), fill, 'data-mark': 1 }),
    rect(box.x + 1, box.y + 0.6, box.width - 2, edge * 0.8, {
      rx: edge * 0.4,
      fill: mix(fill, '#FFFFFF', 0.38),
    }),
    rect(box.x + 1, box.y + box.height - edge, box.width - 2, edge, {
      rx: edge * 0.4,
      fill: mix(fill, '#000000', 0.24),
    }),
    name &&
      c.block(middle, mid, { ...name, lines: even(c, name) }, { 'font-weight': name.weight, fill: ink }),
    both &&
      c.label(middle, mid + name.height / 2 + small * 0.95, value, small, {
        'text-anchor': 'middle',
        fill: ink,
      }),
  )
}

/** The plate below the dial tells the difference in words. */
function plate(c: Context, r: Rig, t: Tones, m: Bound, difference: number) {
  const { u, x } = r
  const y = r.y + r.dial + 32 * u
  const size = Math.max(c.width < 1000 ? 8 : 11, 13.5 * u)
  const level = Math.abs(difference) < 1e-9
  const first = level ? 'Level' : difference > 0 ? 'Left is heavier by' : 'Right is heavier by'
  const second = level ? '' : m.text(Math.abs(difference))
  const width =
    Math.max(c.text.width(first, size), c.text.width(second, size * 1.12, 700)) + 26 * Math.max(u, 0.7)
  const height = size * (level ? 2 : 3.05)
  c.add(
    rect(x - width / 2 - 2.5 * u, y - 2.5 * u, width + 5 * u, height + 5 * u, { rx: 6 * u, fill: t.deep }),
    rect(x - width / 2, y, width, height, { rx: 4 * u, fill: t.enamel }),
    c.label(x, y + size * 1.28, first, size, { 'text-anchor': 'middle', fill: t.enamelInk }),
    !level &&
      c.label(x, y + size * 2.5, second, size * 1.12, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: t.enamelInk,
      }),
  )
}

/** The large number of each side, in the free corner outside its chains. */
function numbers(
  c: Context,
  r: Rig,
  sides: readonly (readonly Weight[])[],
  all: number,
  word: string,
  m: Bound,
) {
  const { u } = r
  const face = { 'font-family': c.theme.fonts.body.family, fill: c.ink }
  /** The room between the edge of the view and the chain, when that pan is at its highest place. */
  const room = (y: number) =>
    r.x - r.arm - (r.pan * (y - (r.y - r.arm * Math.sin(r.most)) - r.neck)) / (r.drop - r.neck) - 10 * u
  const wide = (size: number) =>
    Math.max(...sides.map((s) => c.body.width(decimal(s.length), size, 700) * 0.95))
  let size = 200 * u
  while (size > 30 * u && wide(size) > room(size * 0.78)) size -= 2 * u
  sides.forEach((s, i) => {
    const x = i ? c.width : 0
    const anchor = { 'text-anchor': i ? 'end' : 'start' }
    const base = size * 0.75
    const big = clamp(size * 0.105, c.width < 1000 ? 9 : 13, 22)
    const lines = [
      (i ? 'other ' : 'largest ') + (s.length === 1 ? 'capability' : 'capabilities'),
      percent(totalOf(s) / all) + ' of the ' + word,
    ]
    c.add(
      c.label(x + (i ? -size * 0.012 : -size * 0.03), base, decimal(s.length), size, {
        ...face,
        ...anchor,
        'font-weight': 700,
        'letter-spacing': '-0.04em',
      }),
      c.lines(x, base + big * 1.75, lines, big, big * 1.32, { ...face, ...anchor, 'font-weight': 600 }),
      m.unit !== '' &&
        c.label(x, base + big * (1.75 + 1.32 * 2), m.text(totalOf(s)), big * 0.88, {
          ...face,
          ...anchor,
          fill: c.quiet,
        }),
    )
  })
}

function report(
  c: Context,
  m: Bound,
  list: readonly Weight[],
  left: readonly Weight[],
  right: readonly Weight[],
) {
  if (!list.length) {
    const known = c.atlas.leaves.some((l) => m.of(l) !== undefined)
    c.find(
      'No capability' +
        levelEnd(c.atlas) +
        (known ? ` has a value above zero for ${lower(m.label)}.` : ` has a value for ${lower(m.label)}.`),
    )
    return
  }
  const all = totalOf(list)
  const word = wordOf(m)
  const names = (x: readonly Weight[]) => x.map((q) => q.node)
  const level = levelAt(list)
  const lost = c.atlas.leaves.filter((l) => m.of(l) === undefined)
  // A weight of 0 is known. It has no place on a pan either.
  const free = c.atlas.leaves.filter((l) => m.of(l) !== undefined && !list.some((x) => x.node === l))
  if (list.length === 1 && c.atlas.leaves.length > 1)
    c.find(`Only ${list[0].node.short} has a weight: ${m.text(list[0].value)}.`, names(list))
  else
    c.find(
      shareKnown(c.atlas, left.length, list.length + free.length) +
        (left.length === 1 ? ' takes ' : ' take ') +
        percent(totalOf(left) / all) +
        (lost.length ? ' of the known ' : ' of the ') +
        word +
        (belowZero(c.atlas.leaves, m) ? ' above zero' : '') +
        '.' +
        (left.length === level
          ? ''
          : ' The beam is nearest to level with ' + decimal(level) + ' on the left.'),
      names(left),
    )
  tellInside(c, word)
  const domains = c.atlas.domains.map((d) => ({ d, mine: left.filter((x) => x.node.domain === d) }))
  const [first] = [...domains].sort((a, b) => b.mine.length - a.mine.length)
  if (left.length > 3 && first.mine.length > 2 && domains.length > 2)
    c.find(
      first.d.short +
        ' has ' +
        decimal(first.mine.length) +
        ' of the ' +
        decimal(left.length) +
        ' largest capabilities.',
      names(first.mine),
    )
  const none = domains.filter((x) => !x.mine.length).map((x) => x.d)
  if (none.length && none.length < 5 && right.length && left.length > domains.length)
    c.find(
      (none.length === 1 ? 'One ' + c.top + ' has' : count(none.length, c.top) + ' have') +
        ' no weight on the left: ' +
        none.map((d) => d.short).join(', ') +
        '.',
      none,
    )
  // How many of the smallest ones the largest one can pay for.
  const back = [...list].reverse()
  let n = 0
  for (let s = 0; n < back.length - 1 && s + back[n].value < list[0].value; n++) s += back[n].value
  if (n > 2)
    c.find(
      list[0].node.short + ' takes more than the ' + decimal(n) + ' smallest capabilities together.',
      names([list[0], ...back.slice(0, n)]),
    )
  if (lost.length)
    c.find(
      count(lost.length, 'capability') +
        levelEnd(c.atlas) +
        (lost.length === 1 ? ' has' : ' have') +
        ' no ' +
        lower(m.label) +
        ', so the pans do not have ' +
        (lost.length === 1 ? 'it.' : 'them.'),
      lost,
    )
  const hidden = insideLacking(c, 'size')
  if (hidden) c.find(hidden)
  const zero = m.text(0) + (free.some((l) => m.of(l)! < 0) ? ' or less' : '')
  if (free.length)
    c.find(
      `The ${lower(m.label)} of ${count(free.length, 'capability')}${levelEnd(c.atlas)} is ${zero}, so the pans do not have ${free.length === 1 ? 'it' : 'them'}.`,
      free,
    )
}

/** A large capability is a sum. At the lowest level, far fewer can hold half of the money. */
function tellInside(c: Context, word: string) {
  const inside = insideOf(c, 'size')
  if (!inside) return
  const m = inside.data.measure('size')
  const all = weightsOf(inside.data, m)
  if (all.length < 3) return
  const half = levelAt(all)
  c.find(
    `${At(inside)}, ${decimal(half)} of ${decimal(all.length)} capabilities${all.length < inside.leaves.length ? ' with a weight' : ''} (${percent(half / all.length)}) take half of the ${word}. ` +
      `The largest is ${inside.name(all[0].node)}, with ${m.text(all[0].value)}.`,
    all.slice(0, half).map((x) => inside.holder(x.node)),
  )
}
