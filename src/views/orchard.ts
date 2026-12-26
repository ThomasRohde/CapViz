import { atLevel, levelEnd } from '../model/count.js'
import type { Node } from '../model/types.js'
import { circle, g, h, line, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, random, range, sum } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import type { Fitted } from '../scene/text.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { alive } from './alive.js'
import { branch, covered, hang, leaf, leaves, meadow, shadow, shape, trunk, twigs } from './orchard-tree.js'
import type { Flower, Fruit, Taken, Tree } from './orchard-tree.js'
import { At, insideOf } from './inside.js'
import type { Inside } from './inside.js'
import { halo } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

interface Look {
  /** The sky from the top to the horizon. */
  sky: string
  high: string
  low: string
  sun: string
  cloud: string
  hills: string[]
  grass: string
  field: string
  /** Dark, middle and light, for each of the two kinds of tree that take turns. */
  crowns: string[][]
  bark: string
  wood: string
  plank: string
  /** The colour that makes the other fruit quiet. */
  pale: string
  paper: string
}
const looks: Record<string, Look> = {
  light: {
    sky: '#EDF2EA',
    high: '#FBF1D8',
    low: '#F9D79E',
    sun: '#F6C467',
    cloud: '#FFFDF6',
    hills: ['#E3E3C3', '#D0DBB4', '#BCCFA0'],
    grass: '#9DBB7D',
    field: '#8AAD6C',
    crowns: [
      ['#22543C', '#2D6748', '#3A7A55'],
      ['#3D5A2C', '#4B6B35', '#587A3E'],
    ],
    bark: '#6B4A33',
    wood: '#C99B63',
    plank: '#B4854E',
    pale: '#FFF1D2',
    paper: '#FBF3E1',
  },
  print: {
    sky: '#FFFFFF',
    high: '#FFFFFF',
    low: '#FFF6E4',
    sun: '#F6D08A',
    cloud: '#F3F6F4',
    hills: ['#F0F1E4', '#E4EAD5', '#D8E2C7'],
    grass: '#C3D5AE',
    field: '#B5CB9D',
    crowns: [
      ['#22543C', '#2D6748', '#3A7A55'],
      ['#3D5A2C', '#4B6B35', '#587A3E'],
    ],
    bark: '#6B4A33',
    wood: '#D6B486',
    plank: '#C09A68',
    pale: '#FFF1D2',
    paper: '#FBF3E1',
  },
  dark: {
    sky: '#0D1B26',
    high: '#1C2935',
    low: '#5A3F3A',
    sun: '#D9793E',
    cloud: '#1B2A36',
    hills: ['#1D2F38', '#182A31', '#14262B'],
    grass: '#1B3A2E',
    field: '#163227',
    crowns: [
      ['#1C4B38', '#235A43', '#2C6A4F'],
      ['#33502A', '#3E5F32', '#4A6E3B'],
    ],
    bark: '#8A6A50',
    wood: '#8E6A41',
    plank: '#735433',
    pale: '#FFF1D2',
    paper: '#FBF3E1',
  },
}
/** The colours for a theme. A ground that the host sets comes first. */
const lookOf = (t: Theme): Look => {
  const look = t.dark ? looks.dark : t.name === 'print' ? looks.print : looks.light
  return { ...look, sky: groundOf(t, look.sky, look.sky) }
}

/** The capabilities with a gap to their target, with the value and the effort of closing it. */
function gaps(data: Data) {
  const now = data.measure('now'),
    target = data.measure('target'),
    weight = data.maybe('importance'),
    cost = data.maybe('cost')
  const costs = data.atlas.leaves
    .map((l) => cost?.of(l))
    .filter((v): v is number => v !== undefined && v > 0)
  const usual = costs.length ? sum(costs) / costs.length : 1
  const out: Fruit[] = []
  for (const node of data.atlas.leaves) {
    const a = now.of(node),
      b = target.of(node)
    if (a === undefined || b === undefined || b - a <= 1e-9) continue
    const gap = b - a
    const value = gap * (weight ? (weight.of(node) ?? (weight.low + weight.high) / 2) : 1)
    const effort = gap * (cost ? cost.of(node) || usual : 1)
    out.push({ node, gap, value, effort, r: 0, x: 0, y: 0, pick: 0, main: false, named: false })
  }
  return out.sort((a, b) => a.effort - b.effort || b.value - a.value)
}

/**
 * The height of an effort, from 0 to 1. The effort of the largest is often fifty times the effort of the
 * smallest, so the height is the cube root. It keeps the order and makes room near the ground.
 */
function heightOf(fruits: readonly Fruit[]) {
  const lo = Math.cbrt(fruits[0]?.effort ?? 0),
    hi = Math.cbrt(fruits[fruits.length - 1]?.effort ?? 1)
  return (effort: number) => (hi - lo > 1e-9 ? (Math.cbrt(effort) - lo) / (hi - lo) : 0.4)
}

export const orchard = defineView({
  id: 'orchard',
  title: 'Orchard',
  question: 'Which improvement gives the most for the least effort?',
  family: 'strategy',
  limit: 130,
  most: 700,
  guide:
    'Each fruit is a capability below its target. A large fruit gives more value: importance times gap. A high fruit needs more effort: gap times yearly cost. Pick the large fruit that the ladder reaches.',
  ground: (t) => lookOf(t).sky,
  aspect: 1.6,
  channels: [
    {
      key: 'now',
      label: 'Now',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add the maturity of each capability.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      hint: 'Add the target for the maturity of each capability.',
    },
    {
      key: 'importance',
      label: 'Value of one step',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance of each capability. Without it, only the gap gives the value.',
    },
    {
      key: 'cost',
      label: 'Effort of one step',
      kind: 'measure',
      roles: ['cost', 'people'],
      optional: true,
      hint: 'Add a yearly cost. Without it, only the gap gives the effort.',
    },
  ],
  params: (data) => [
    {
      key: 'reach',
      label: 'The ladder reaches this part of the fruit',
      type: 'range',
      min: 10,
      max: 100,
      step: 5,
      default: usual(gaps(data), crates(data)),
      unit: '%',
    },
  ],
  draw(c) {
    const look = lookOf(c.theme)
    const { fruits, plan, scale, topOf, trees } = grow(c)
    const { picks, near } = harvest(fruits, c.range('reach'), plan.crates)
    // The trees stay for the next drawing, and only the ladder and the basket change.
    fruits.forEach((f) => (f.pick = picks.indexOf(f) + 1))
    const line = topOf(near.length)
    // All names of domains have one size: the largest that fits each tree.
    const title = Math.min(
      ...trees.map((t) => clamp((t.width - 2) / c.text.width(t.domain.short, 1, 700), 9.5, 15)),
    )
    const signs = signsOf(c, trees, title)
    c.add(
      land(c, plan, look),
      ruler(c, plan, scale, fruits, line, look),
      trees.map((t) => growth(c, t, look)),
      ladders(c, plan, look, line),
      trees.map((t) => crop(c, t, look, title, signs.get(t)!)),
      basket(c, plan, look, picks, fruits),
    )
    key(c, look, trees, fruits.length)
    report(c, fruits, picks)
  },
})

/** The orchard without the ladder and the basket. It is slow, so it stays for the next drawing. */
const grow = (c: Context) =>
  c.keep('trees ' + ['now', 'target', 'importance', 'cost'].map((k) => c.encoding[k]).join('|'), () => {
    const fruits = gaps(c)
    const plan = layout(c)
    const scale = heightOf(fruits)
    /** The top of a ladder: between the last fruit that it reaches and the next one. */
    const topOf = (reached: number) => {
      const last = scale(fruits[reached - 1]?.effort ?? 0),
        next = fruits[reached]
      return next ? (last + scale(next.effort)) / 2 : last + 0.05
    }
    const { picks, near } = harvest(fruits, usual(fruits, plan.crates), plan.crates)
    picks.forEach((f) => (f.main = true))
    return { fruits, plan, scale, topOf, trees: plant(c, plan, fruits, near, scale, topOf(near.length)) }
  })

/** The fruit within reach, and the largest of it. Fruit with the same effort is all within reach, or none is. */
function harvest(fruits: readonly Fruit[], reach: number, most: number) {
  const limit = fruits[Math.ceil((fruits.length * reach) / 100) - 1]?.effort ?? 0
  const near = fruits.filter((f) => f.effort <= limit)
  return { near, picks: [...near].sort((a, b) => b.value - a.value || a.effort - b.effort).slice(0, most) }
}
/** The ladder with the best basket: the most value for the least effort, in parts of the total. */
function usual(fruits: readonly Fruit[], most: number) {
  let best = { reach: 50, score: -Infinity }
  for (let reach = 40; reach <= 70; reach += 5) {
    const { picks } = harvest(fruits, reach, most)
    const part = (of: (f: Fruit) => number) => sum(picks.map(of)) / Math.max(1e-9, sum(fruits.map(of)))
    const score = part((f) => f.value) - part((f) => f.effort)
    if (score > best.score + 1e-9) best = { reach, score }
  }
  return best.reach
}
/** The number of crates below the trees. */
const crates = (data: Data) => Math.min(6, Math.ceil(data.atlas.leaves.length / 3))

interface Plan {
  /** The y of the ground of each row of trees. */
  grounds: number[]
  /** The height of the lowest and of the highest fruit above the ground. */
  low: number
  high: number
  /** The radius of the fruit with the largest value. */
  big: number
  /** The place for the ladder, left of the trees. */
  left: number
  /** The domains of each row. */
  rows: Node[][]
  /** The number of crates, and the top of the field for them. */
  crates: number
  field: number
}

function layout(c: Context): Plan {
  const { domains } = c.atlas
  const left = clamp(c.width * 0.082, 40, 118)
  const wide = c.width > 820
  // Below narrow trees, the crates stand in rows of three. Each one is high enough for its fruit and its name.
  const crate = 26 + 1.8 * Math.max(9.5, c.text.floor)
  const strip = wide
    ? clamp(c.height * 0.175, 78, 150)
    : Math.max(clamp(c.height * 0.19, 110, 210), 42 + crate * Math.ceil(crates(c) / 3))
  const space = c.height - strip
  let rows = 1,
    best = 0
  for (let r = 1; r <= Math.min(6, domains.length); r++) {
    const score = Math.min((c.width - left) / Math.ceil(domains.length / r) / 150, space / r / 420)
    if (score > best * 1.02) {
      best = score
      rows = r
    }
  }
  const per = Math.ceil(domains.length / rows)
  const tall = space / rows
  // Much fruit is smaller fruit, so that no fruit covers another one.
  const many = Math.min(1, (130 / c.atlas.leaves.length) ** 0.3)
  const normal = clamp(Math.min(((c.width - left) / per) * 0.115, tall * 0.04), 3.2, 19)
  const big = Math.max(3.2, normal * many)
  return {
    grounds: range(rows).map((i) => (i + 1) * tall - clamp(tall * 0.055, 17, 32)),
    low: clamp(tall * 0.135, 16, 92) + normal,
    high: tall * 0.945 - normal * 3.2 - clamp(tall * 0.055, 17, 32),
    big,
    left,
    rows: range(rows).map((i) => domains.slice(i * per, (i + 1) * per)),
    crates: crates(c),
    field: space,
  }
}
const heightAt = (plan: Plan, row: number, part: number) =>
  plan.grounds[row] - plan.low - part * (plan.high - plan.low)

function plant(
  c: Context,
  plan: Plan,
  fruits: readonly Fruit[],
  near: readonly Fruit[],
  scale: (effort: number) => number,
  reach: number,
): Tree[] {
  const most = Math.max(1e-9, ...fruits.map((f) => f.value))
  const { big } = plan
  const { length } = c.atlas.leaves
  // A tree with much fruit has names for the best of it only.
  const naming = length < 160
  const easy = new Set(near)
  const small = Math.min(c.width, c.height) < 600
  const size =
    length < 30 ? 13 : clamp(Math.round(Math.sqrt(c.width * c.height) / 39) / 2, small ? 9.5 : 11, 12.5)
  return plan.rows.flatMap((row, i) => {
    const weights = row.map(
      (d) => sum(fruits.filter((f) => f.node.domain === d).map((f) => (f.main ? 3.4 : 1))) + 5,
    )
    // The leaves go a little past the space of a tree.
    const side = clamp(plan.high * 0.022, 4, 14)
    const room = c.width - plan.left - 2 * side,
      all = sum(weights)
    let x = plan.left + side
    const trees = row.map((domain, k): Tree => {
      const share = (room * weights[k]) / all
      const width = Math.min(share * 0.98, plan.high * 0.75)
      const crown = width * (plan.high - plan.low)
      const mine = fruits.filter((f) => f.node.domain === domain)
      // The best ones come first. When there is no room for all fruit, the smallest stay away.
      const best = [...mine].sort((a, b) => Number(b.main) - Number(a.main) || b.value - a.value)
      const own = best.slice(0, Math.max(12, Math.floor(crown / 900)))
      for (const f of own) {
        f.r = Math.max(1.8, big * Math.sqrt(f.value / most))
        f.y = heightAt(plan, i, scale(f.effort))
      }
      const names = naming
        ? own
        : own.filter((f) => easy.has(f)).slice(0, clamp(Math.round(crown / 7500), 1, 6))
      names.forEach((f) => (f.named = true))
      own.sort((a, b) => a.effort - b.effort || b.value - a.value)
      const tree: Tree = {
        domain,
        fruits: own,
        flowers: [],
        x: x + share / 2,
        ground: plan.grounds[i],
        width,
        top: heightAt(plan, i, 1),
        base: heightAt(plan, i, 0),
        line: heightAt(plan, i, reach),
        seed: domain.id,
      }
      x += share
      hang(tree, c.text, size)
      return tree
    })
    // The trunks, the ladder and the crowns are in the way of the flowers.
    const ground = plan.grounds[i]
    const taken = trees.flatMap((t): Taken[] => {
      const half = Math.max(t.width * 0.07, trunk(t)[0][2] + 2)
      return [{ x: t.x - half, y: ground - 80, width: 2 * half, height: 80 }, ...shadow(t)]
    })
    taken.push({ x: -100, y: 0, width: 100 + plan.left * 1.1, height: c.height })
    taken.push({ x: c.width, y: 0, width: 200, height: c.height })
    // Only what comes near the grass matters.
    const low = taken.filter((b) => b.y + b.height > ground - 90)
    for (const t of trees) {
      const done = t.domain.leaves.filter((l) => atTarget(c, l)).slice(0, naming ? undefined : 30)
      t.flowers = meadow(t, done, c.text, size - 0.5, naming ? clamp(big * 0.36, 2, 6) : 1.6, naming, low)
    }
    return trees
  })
}

const atTarget = (c: Context, l: Node) => {
  const a = c.measure('now').of(l),
    b = c.measure('target').of(l)
  return a !== undefined && b !== undefined && b - a <= 1e-9
}

/** The sky, a low sun, three lines of hills and the grass. */
function land(c: Context, plan: Plan, look: Look): Child[] {
  // The picture goes past its own edges, because a poster has a margin.
  const out = Math.max(80, c.width * 0.06)
  const w = c.width + 2 * out
  const id = c.uid + '-sky'
  c.defs.push(
    h(
      'linearGradient',
      { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      h('stop', { offset: 0, 'stop-color': look.sky }),
      h('stop', { offset: 0.45, 'stop-color': look.high }),
      h('stop', { offset: 0.78, 'stop-color': look.low }),
    ),
  )
  const first = plan.grounds[0]
  /** A line of hills. With `far`, some rows of small trees stand on it: the orchard goes on behind this one. */
  const ridge = (y: number, tall: number, seed: string, bottom: number, fill: string, far = 0) => {
    const next = random(seed)
    const [a, b, p, q] = range(4).map(() => next())
    const at = (x: number) =>
      y + Math.sin(x / (150 + a * 160) + p * 6) * tall + Math.sin(x / (60 + b * 60) + q * 6) * tall * 0.3
    const xs = range(41).map((i) => -out + (w * i) / 40)
    const hill = path(
      'M' + xs.map((x) => n(x) + ' ' + n(at(x))).join('L') + 'V' + n(bottom) + 'H' + -out + 'Z',
      {
        fill,
      },
    )
    if (!far) return hill
    const crowns = [0, 1, 2].flatMap((row) => {
      const r = far * (0.55 + row * 0.2)
      const every = r * 2.5
      return range(Math.ceil(w / every)).map((i) => {
        const x = -out + (i + next() * 0.4) * every
        const top = at(x) + (0.6 + row * (1.9 + row * 0.3)) * far
        return (
          'M' +
          n(x - r) +
          ' ' +
          n(top) +
          'a' +
          n(r) +
          ' ' +
          n(r * 0.92) +
          ' 0 1 1 ' +
          n(2 * r) +
          ' 0a' +
          n(r) +
          ' ' +
          n(r * 0.7) +
          ' 0 1 1 ' +
          n(-2 * r) +
          ' 0Z'
        )
      })
    })
    return [hill, path(crowns.join(''), { fill: mix(fill, look.crowns[0][2], 0.13) })]
  }
  const tall = plan.high
  const last = plan.grounds.length - 1
  return [
    rect(-out, -14, w, first + 24, { fill: 'url(#' + id + ')' }),
    clouds(c, plan, look),
    [2.5, 1.7, 1].map((k) =>
      circle(plan.left * 0.72, first - tall * 0.43, clamp(tall * 0.12, 16, 74) * k, {
        fill: look.sun,
        'fill-opacity': k === 1 ? 1 : k < 2 ? 0.28 : 0.16,
      }),
    ),
    ridge(first - tall * 0.34, tall * 0.035, 'far', first + 40, look.hills[0]),
    ridge(first - tall * 0.2, tall * 0.028, 'middle', first + 40, look.hills[1], clamp(tall * 0.013, 3, 8)),
    ridge(first - tall * 0.085, tall * 0.016, 'near', first + 40, look.hills[2]),
    plan.grounds.map((y, i) => [
      // The next row of trees stands on lower ground, before the field of this one.
      i > 0 && ridge(plan.grounds[i - 1] + 36, 4, 'next' + i, y + 10, look.hills[0]),
      i > 0 && ridge(y - tall * 0.24, 6, 'row' + i, y + 10, look.hills[1]),
      ridge(y - 5, 2.2, 'grass' + i, i < last ? y + 60 : c.height + 220, look.grass),
      path(tufts(c, y, i < last ? y + 14 : c.height, i), {
        fill: 'none',
        stroke: look.field,
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
      }),
    ]),
  ]
}

/** A few long, thin clouds, as on a calm evening. They move slowly. */
function clouds(c: Context, plan: Plan, look: Look): Mark[] {
  const next = random('clouds')
  const count = clamp(Math.round(c.width / 330), 2, 6)
  return range(count).map((i) => {
    const w = clamp(c.width * 0.16, 80, 260) * (0.7 + next() * 0.6)
    const x = plan.left + ((i + 0.2 + next() * 0.5) / count) * (c.width - plan.left - w),
      y = plan.high * (0.02 + next() * 0.3)
    const t = w * 0.024
    const bar = (dx: number, dy: number, long: number) =>
      'M' +
      n(x + dx) +
      ' ' +
      n(y + dy) +
      'h' +
      n(long) +
      'a' +
      n(t) +
      ' ' +
      n(t) +
      ' 0 0 1 0 ' +
      n(2 * t) +
      'h' +
      n(-long) +
      'a' +
      n(t) +
      ' ' +
      n(t) +
      ' 0 0 1 0 ' +
      n(-2 * t) +
      'Z'
    return path(bar(0, 0, w * 0.72) + bar(w * 0.24, -t * 1.7, w * 0.36) + bar(w * 0.4, t * 1.7, w * 0.56), {
      fill: look.cloud,
      ...alive('drift', { time: 38 + i * 7, delay: i * 11, by: 22 }),
    })
  })
}

/** Short blades of grass, three by three. */
function tufts(c: Context, from: number, to: number, seed: number) {
  const next = random('grass' + seed)
  return range(Math.round(c.width / 14))
    .map(() => {
      const x = next() * c.width,
        y = from + 4 + next() * (to - from),
        t = 3.5 + next() * 3.5
      return [-0.45, 0, 0.5]
        .map(
          (k) =>
            'M' +
            n(x + k * 4) +
            ' ' +
            n(y) +
            'q0 ' +
            n(-t * 0.6) +
            ' ' +
            n(k * t) +
            ' ' +
            n(-t * (1.1 - Math.abs(k) * 0.4)),
        )
        .join('')
    })
    .join('')
}

/** Lines for the effort. The words are parts of the largest effort in the model. */
function ruler(
  c: Context,
  plan: Plan,
  scale: (effort: number) => number,
  fruits: readonly Fruit[],
  reach: number,
  look: Look,
): Child[] {
  const most = fruits[fruits.length - 1]?.effort
  if (!most) return []
  const size = plan.left < 70 ? 9.5 : 12
  return plan.grounds.map((_, i) =>
    (
      [
        [1, 'Largest effort'],
        [0.5, 'Half of it'],
        [0.25, 'A quarter'],
        [0.1, 'A tenth'],
      ] as const
    ).map(([part, word]) => {
      const t = scale(most * part)
      if (t < 0.12) return false
      const y = heightAt(plan, i, t)
      const words = part === 1 ? word.split(' ') : [word]
      // The line of the ladder must not go through the words.
      const top = heightAt(plan, i, reach)
      const below = top < y + 3 && top > y - 8 - words.length * size * 1.05
      return [
        line(0, y, c.width, y, {
          stroke: c.ink,
          'stroke-opacity': 0.16,
          'stroke-dasharray': '1 5',
          'stroke-linecap': 'round',
        }),
        c.lines(
          0,
          below ? y + size * 1.15 : y - 5 - (words.length - 1) * size * 1.05,
          words,
          size,
          size * 1.05,
          {
            'font-weight': 600,
            fill: c.quiet,
            // The sun can be behind the words.
            ...(i ? {} : halo(look.high, 3.4)),
          },
        ),
      ]
    }),
  )
}

/** A ladder as fruit pickers use it: wide on the ground, with one point at the top. */
function ladders(c: Context, plan: Plan, look: Look, part: number): Child[] {
  return plan.grounds.map((ground, i) => {
    const top = heightAt(plan, i, part)
    const x = plan.left * 0.66,
      half = plan.left * 0.2,
      tip = plan.left * 0.07
    const steps = Math.max(2, Math.round((ground - top) / clamp(plan.high * 0.045, 9, 24)))
    const wide = clamp(plan.left * 0.045, 2, 4.6)
    const at = (u: number) => half + (tip - half) * u
    const y = (u: number) => ground + 4 + (top - ground - 4) * u
    return [
      line(0, top, c.width, top, {
        stroke: mix(look.plank, c.ink, 0.25),
        'stroke-width': 2,
        'stroke-dasharray': '7 6',
      }),
      line(x + tip, top + 4, x + half * 2.1, ground, {
        stroke: look.plank,
        'stroke-width': wide * 0.8,
        'stroke-linecap': 'round',
      }),
      path(
        range(steps - 1)
          .map((k) => {
            const u = (k + 1) / steps
            return 'M' + n(x - at(u)) + ' ' + n(y(u)) + 'H' + n(x + at(u))
          })
          .join(''),
        { stroke: look.plank, 'stroke-width': wide * 0.9 },
      ),
      [-1, 1].map((k) =>
        line(x + k * half, ground + 4, x + k * tip, top - 3, {
          stroke: look.wood,
          'stroke-width': wide,
          'stroke-linecap': 'round',
        }),
      ),
    ]
  })
}

/** The trunk, the branches and the leaves of a tree. */
function growth(c: Context, t: Tree, look: Look): Child[] {
  const crown = leaves(t)
  const green = look.crowns[t.domain.tone % 2]
  const stem = trunk(t),
    wood = [stem, ...t.fruits.map((f) => branch(t, f))]
  return [
    h('ellipse', {
      cx: t.x + t.width * 0.1,
      cy: t.ground + 3,
      rx: t.width * 0.4,
      ry: clamp(t.width * 0.036, 2, 6),
      fill: look.field,
    }),
    path(wood.map((w) => shape(w)).join(''), { fill: look.bark }),
    path(shape(stem, 0.1), { fill: mix(look.bark, '#1B120C', 0.22) }),
    path(twigs(t, crown.edge), { fill: green[1] }),
    crown.layers.map((d, i) => path(d, { fill: green[i] })),
    // The wood goes on between the leaves, so that each fruit hangs on something.
    path(wood.flatMap((w) => covered(w, crown.leafy).map((q) => shape(q))).join(''), {
      fill: mix(green[0], look.bark, 0.36),
    }),
  ]
}

interface Sign {
  name: Fitted
  x: number
}
/** The names of the domains under their trees. A long one has two lines, and it moves its neighbours to the side. */
function signsOf(c: Context, trees: readonly Tree[], size: number): Map<Tree, Sign> {
  const place = (t: Tree, lines: number, width: number) =>
    c.text.place(t.domain.short, {
      width,
      height: size * 2.2 * lines,
      max: size,
      min: Math.min(size, 9.5),
      weight: 700,
      lines,
    })
  const out = new Map<Tree, Sign>()
  for (const ground of new Set(trees.map((t) => t.ground))) {
    const row = trees.filter((t) => t.ground === ground).sort((a, b) => a.x - b.x)
    const names = row.map((t) => {
      const one = place(t, 1, t.width * 1.12)
      if (!one.cut) return one
      // The narrowest form with all words leaves the most room for the names beside it.
      const two = [t.width * 0.95, t.width * 1.12, 64, 72, 80].map((w) => place(t, 2, w))
      return two.find((p) => !p.cut) ?? two.at(-1)!
    })
    const at = row.map((t) => t.x)
    // Two names that meet move apart by the same distance, so no name goes far from its tree.
    for (let turn = 0; turn < 60; turn++)
      at.forEach((x, i) => {
        const half = names[i].width / 2
        at[i] = clamp(x, half, c.width - half)
        const next = names[i + 1]
        const over = next ? half + next.width / 2 + 5 - (at[i + 1] - at[i]) : 0
        if (over <= 0) return
        at[i] -= over / 2
        at[i + 1] += over / 2
      })
    row.forEach((t, i) => out.set(t, { name: names[i], x: at[i] }))
  }
  return out
}

/** The fruit, the flowers and all names of a tree. */
function crop(c: Context, t: Tree, look: Look, size: number, { name, x }: Sign): Child[] {
  const hue = c.color(t.domain)
  const green = look.crowns[t.domain.tone % 2]
  const word = (f: Fruit | Flower, weight: number, leafy: boolean) => {
    if (!f.label) return false
    const { box, lines, size } = f.label
    return c.block(
      box.x + box.width / 2,
      box.y + box.height / 2,
      { lines, size, leading: size * 1.02 },
      {
        'font-weight': weight,
        fill: leafy ? '#FFFFFF' : c.ink,
        ...halo(leafy ? green[1] : look.hills[2], 2.6),
      },
    )
  }
  return [
    t.flowers.map((b) =>
      c.cap(
        b.node,
        { x: b.x - b.r, y: b.y - b.r, width: 2 * b.r, height: 2 * b.r },
        {},
        flower(b, t.ground, look),
        word(b, 500, false),
      ),
    ),
    t.fruits.map((f) =>
      c.cap(
        f.node,
        { x: f.x - f.r, y: f.y - f.r, width: 2 * f.r, height: 2 * f.r },
        {},
        apple(c, f.x, f.y, f.r, hue, look, f.pick),
        word(f, f.pick ? 700 : 500, true),
      ),
    ),
    c.cap(
      t.domain,
      { x: t.x - t.width / 2, y: t.ground, width: t.width, height: size * 1.8 },
      { 'data-group': 1 },
      c.block(
        x,
        t.ground + (name.lines.length > 1 ? 2 + name.leading : 7 + size * 0.75),
        { lines: name.lines, size: name.size, leading: name.leading },
        { 'font-weight': 700, fill: c.on(look.grass) },
      ),
    ),
  ]
}

/** A fruit with a stem, a leaf and some light. The ones for the basket have the full colour and their number. */
function apple(
  c: Context,
  x: number,
  y: number,
  r: number,
  hue: string,
  look: Look,
  pick: number,
): Child[] {
  const fill = pick ? hue : mix(hue, look.pale, 0.42)
  return [
    r > 3.4 &&
      path(
        'M' +
          n(x) +
          ' ' +
          n(y - r + 1) +
          'q' +
          n(r * 0.05) +
          ' ' +
          n(-r * 0.32) +
          ' ' +
          n(r * 0.22) +
          ' ' +
          n(-r * 0.5),
        {
          fill: 'none',
          stroke: look.bark,
          'stroke-width': clamp(r * 0.13, 1, 2),
          'stroke-linecap': 'round',
        },
      ),
    r > 5 &&
      path(leaf([x + r * 0.12, y - r - r * 0.14], r * 0.95, -0.35), {
        fill: look.crowns[0][2],
        stroke: look.crowns[0][0],
        'stroke-width': 0.6,
      }),
    circle(x, y, r, {
      fill,
      'data-mark': 1,
      stroke: pick ? '#FFFFFF' : null,
      'stroke-width': pick ? 1.8 : null,
    }),
    r > 5 &&
      !pick &&
      path(
        'M' +
          n(x - r * 0.62) +
          ' ' +
          n(y + r * 0.08) +
          'A' +
          n(r * 0.64) +
          ' ' +
          n(r * 0.64) +
          ' 0 0 1 ' +
          n(x - r * 0.1) +
          ' ' +
          n(y - r * 0.62),
        {
          fill: 'none',
          stroke: '#FFFFFF',
          'stroke-width': r * 0.13,
          'stroke-opacity': 0.55,
          'stroke-linecap': 'round',
        },
      ),
    pick > 0 &&
      r > 5 &&
      c.label(x, y + Math.max(9.5, r * 1.2) * 0.35, String(pick), Math.max(9.5, r * 1.2), {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: c.on(hue),
      }),
  ]
}

/** A stem in the grass and five white petals. */
const flower = (f: Flower, ground: number, look: Look): Child[] => [
  line(f.x, f.y, f.x, ground, { stroke: look.crowns[0][2], 'stroke-width': clamp(f.r * 0.26, 0.6, 1.5) }),
  petals(f, look),
]
const petals = ({ x, y, r }: Pick<Flower, 'x' | 'y' | 'r'>, look: Look): Child[] => [
  circle(x, y, r * 0.62, { fill: '#FFFFFF', 'data-mark': 1 }),
  path(
    range(5)
      .map((k) => {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2
        const [px, py] = [x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56]
        const q = r * 0.46
        return (
          'M' +
          n(px - q) +
          ' ' +
          n(py) +
          'a' +
          n(q) +
          ' ' +
          n(q) +
          ' 0 1 1 ' +
          n(2 * q) +
          ' 0a' +
          n(q) +
          ' ' +
          n(q) +
          ' 0 1 1 ' +
          n(-2 * q) +
          ' 0Z'
        )
      })
      .join(''),
    { fill: '#FFFFFF' },
  ),
  circle(x, y, r * 0.26, { fill: look.sun }),
]

/** The crates with the best fruit, and what all of them give together. */
function basket(
  c: Context,
  plan: Plan,
  look: Look,
  picks: readonly Fruit[],
  fruits: readonly Fruit[],
): Child[] {
  if (!picks.length) return []
  const now = c.measure('now'),
    target = c.measure('target')
  const ink = c.on(look.grass)
  const { given, taken } = shares(picks, fruits)
  const wide = c.width > 820
  const top = plan.field + (wide ? 8 : 40)
  const cols = wide ? picks.length : Math.min(3, picks.length)
  const rows = Math.ceil(picks.length / cols)
  const gap = 12
  const tall = (c.height - top - 2) / rows
  const peek = Math.min(plan.big * 2.3, tall * 0.42)
  const size = Math.min(clamp(c.width * 0.034, 18, 52), (c.height - top - peek) * 0.48)
  const word = wide ? clamp(c.width * 0.0112, 10, 16) : 13
  const total: [string, string][] = [
    [given + '%', 'of the value'],
    [taken + '%', 'of the effort'],
  ]
  const widest = Math.max(...total.map(([big]) => c.text.width(big, size, 700)))
  // The crates start after this text. A low picture on a slide has large letters for its width.
  const said = widest + 8 + Math.max(...total.map(([, small]) => c.text.width(small, word, 600)))
  const side = wide ? Math.max(clamp(c.width * 0.135, 92, 200), said * 1.04 + gap) : 0
  const w = Math.min(380, (c.width - side - gap * (cols - 1)) / cols)
  return [
    wide
      ? total.map(([big, small], i) => {
          const y = top + peek + (i + 0.76) * Math.min(size * 1.14, (c.height - top - peek) * 0.5)
          return [
            c.label(0, y, big, size, { 'font-weight': 700, fill: ink }),
            c.label(widest + 8, y, small, word, { 'font-weight': 600, fill: ink }),
          ]
        })
      : c.label(
          0,
          plan.field + 26,
          'The best fruit within reach: ' + given + '% of the value, ' + taken + '% of the effort',
          word,
          { 'font-weight': 700, fill: ink },
        ),
    picks.map((f, i) => {
      const x = side + (i % cols) * (w + gap),
        y = top + Math.floor(i / cols) * tall + peek
      const high = tall - peek - (rows > 1 ? 8 : 0)
      const detail = 'from ' + decimal(now.of(f.node)!) + ' to ' + target.text(target.of(f.node)!)
      const small = clamp(w * 0.068, 9.5, 12.5)
      const full = high > small * 4.6
      const post = clamp(w * 0.045, 4, 9)
      const name = c.text.place(f.node.short, {
        width: w - 2 * post - 16,
        height: high - 14 - (full ? small * 1.4 : 0),
        max: clamp(w * 0.085, 11, 16),
        min: 9.5,
        weight: 700,
        lines: 2,
      })
      const block = name.height + (full ? small * 1.3 : 0)
      const sheet = Math.min(high - 6, block + 14)
      const middle = y + high / 2
      const r = clamp(f.r, Math.min(8, peek * 0.42), peek * 0.43)
      const next = random(f.node.id + 'crate')
      const green = range(9).map((k) => {
        const at = x + post + ((k + 0.5) / 9) * (w - 2 * post)
        return Math.abs(at - x - w / 2) < r
          ? ''
          : leaf([at, y + 3], 9 + next() * 8, -Math.PI / 2 + (next() - 0.5) * 2)
      })
      return g(
        { 'data-cap': f.node.id },
        rect(x + 3, y - 5, w - 6, 12, { fill: mix(look.plank, '#000000', 0.4) }),
        path(green.join(''), { fill: look.crowns[0][2] }),
        apple(c, x + w / 2, y - r * 0.92, r, c.color(f.node), look, f.pick),
        rect(x + 2, y, w - 4, high - 1, { fill: mix(look.plank, '#000000', 0.4) }),
        range(4).map((k) => rect(x, y + (k * high) / 4, w, high / 4 - 1.8, { rx: 1, fill: look.wood })),
        [x, x + w - post].map((q) => rect(q, y - 4, post, high + 4, { rx: 1, fill: look.plank })),
        rect(x + post + 5, middle - sheet / 2, w - 2 * post - 10, sheet, { rx: 1.5, fill: look.paper }),
        c.lines(x + w / 2, middle - block / 2 + name.size * 0.84, name.lines, name.size, name.leading, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: '#2A2118',
        }),
        full &&
          c.label(x + w / 2, middle + block / 2 - small * 0.2, detail, small, {
            'text-anchor': 'middle',
            fill: '#5A4A38',
          }),
      )
    }),
  ]
}

/** The part of the value and of the effort that some fruit has, in percent. A small part has a decimal. */
function shares(some: readonly Fruit[], all: readonly Fruit[], digits = 0) {
  const part = (of: (f: Fruit) => number) => {
    const v = (sum(some.map(of)) / Math.max(1e-9, sum(all.map(of)))) * 100
    return Number(v.toFixed(v < 1 ? Math.max(1, digits) : digits))
  }
  return { given: part((f) => f.value), taken: part((f) => f.effort) }
}

function key(c: Context, look: Look, trees: readonly Tree[], total: number) {
  const hue = c.color(c.atlas.domains[0])
  const hidden = total - sum(trees.map((t) => t.fruits.length))
  // The ladder of the legend is small, so it is stronger than the large one.
  const rail = mix(look.plank, c.on(look.grass), 0.4)
  c.legends.push({
    type: 'art',
    label:
      'Size: the value' + (hidden ? '. The ' + decimal(hidden) + ' smallest are not in the trees' : ''),
    width: 46,
    height: 24,
    marks: g(
      {},
      ...[4, 6.5, 9].map((r, i) => circle([5, 18, 36][i], 12, r, { fill: mix(hue, look.pale, 0.42) })),
    ).children as Mark[],
  })
  c.legends.push({
    type: 'art',
    label: 'Best fruit within reach',
    width: 20,
    height: 24,
    marks: [circle(10, 12, 9, { fill: hue, stroke: '#FFFFFF', 'stroke-width': 1.8 })],
  })
  c.legends.push({
    type: 'art',
    label: 'The ladder reaches ' + c.range('reach') + '% of the fruit',
    width: 14,
    height: 24,
    marks: [
      path('M3 7H11M3 12H11M3 17H11', { stroke: rail, 'stroke-width': 2 }),
      path('M3 2V22M11 2V22', { stroke: rail, 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
    ],
  })
  if (trees.some((t) => t.flowers.length))
    c.legends.push({
      type: 'art',
      label: 'Flower in the grass: at its target',
      width: 20,
      height: 24,
      marks: [
        circle(10, 12, 10, { fill: look.crowns[0][2] }),
        ...(g({}, petals({ x: 10, y: 12, r: 7 }, look)).children as Mark[]),
      ],
    })
}

function report(c: Context, fruits: readonly Fruit[], picks: readonly Fruit[]) {
  c.description =
    count(c.atlas.domains.length, 'tree') +
    ', one for each ' +
    c.top +
    ', with ' +
    count(fruits.length, 'fruit', 'fruits') +
    '. Each fruit is a capability' +
    levelEnd(c.atlas) +
    '. Its height is the effort and its size is the value of an improvement.'
  for (const f of fruits) {
    const { given, taken } = shares([f], fruits, 1)
    c.note(f.node, 'Value', given + '% of all value')
    c.note(f.node, 'Effort', taken + '% of all effort')
  }
  if (!picks.length) {
    c.find('No capability' + levelEnd(c.atlas) + ' has a gap to its target.')
    return
  }
  const { given, taken } = shares(picks, fruits)
  // When the reader can take all of them, a part of the value says nothing.
  // The same is true when they ask for as much as they give.
  const some = given > taken
  const names = list(picks.map((f) => f.node.short))
  c.find(
    atLevel(
      c.atlas,
      (picks.length === 1 ? `Pick ${names} first.` : `Pick these first: ${names}.`) +
        (some
          ? ` ${picks.length === 1 ? 'It gives' : 'They give'} ${given}% of the estimated value for ${taken}% of the effort.`
          : ''),
    ),
    picks.map((f) => f.node),
  )
  // Small capabilities differ more than their means, so the lowest level gives the best half.
  const inside = insideOf(c, 'now', 'target', 'importance', 'cost')
  if (inside) {
    const all = gaps(inside.data)
    // Each level has its own usual ladder. The one of the lowest level gives the same fruit in each picture.
    const own = c.range('reach')
    const reach = own === usual(gaps(c), crates(c)) ? usual(all, crates(inside.data)) : own
    const { picks } = harvest(all, reach, 2)
    const [first, second] = picks
    if (first && first.value > (second?.value ?? 0) + 1e-9)
      c.find(
        `${At(inside)}, the largest fruit that a ladder to ${reach}% reaches is ${inside.name(first.node)}.`,
        [inside.holder(first.node)],
      )
    tellHalf(c, all, inside)
  } else tellHalf(c, fruits)
  const top = [...fruits].sort((a, b) => b.effort - a.effort)[0]
  const one = shares([top], fruits)
  if (fruits.length > 5 && one.taken > one.given)
    c.find(
      top.node.short +
        ' is the highest fruit: it needs ' +
        one.taken +
        '% of the effort and gives ' +
        one.given +
        '% of the value.',
      [top.node],
    )
}

/** The best ones by value for each unit of effort, until they give half of the value. */
function tellHalf(c: Context, fruits: readonly Fruit[], inside?: Inside) {
  if (fruits.length <= 5) return
  const all = sum(fruits.map((f) => f.value))
  let have = 0
  const half: Fruit[] = []
  for (const f of [...fruits].sort((a, b) => b.value / b.effort - a.value / a.effort)) {
    if (have >= all / 2) break
    have += f.value
    half.push(f)
  }
  const best =
    half.length === 1 ? 'he best capability gives' : `he best ${decimal(half.length)} capabilities give`
  c.find(
    (inside ? `${At(inside)}, t` : 'T') +
      best +
      ' half of the value for ' +
      shares(half, fruits).taken +
      '% of the effort.',
    half.map((f) => (inside ? inside.holder(f.node) : f.node)),
  )
}
