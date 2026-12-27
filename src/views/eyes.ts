import { levelEnd, shownCount } from '../model/count.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, h, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, random, range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import { alive } from './alive.js'
import { breast, campfire, eyes as look, night, owl, spark, spruce, wings } from './eyes-art.js'
import type { FireState } from './eyes-art.js'
import { makeClearing } from './eyes-fires.js'
import type { Fire, Seat, Sign } from './eyes-fires.js'
import { branchEnd, plantForest, sizeText } from './eyes-forest.js'
import type { Forest, Who } from './eyes-forest.js'
import { At, insideOf } from './inside.js'
import { halo } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'
import { firstOf, gapText, idleText, splitOf } from './work.js'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const long = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const monthAt = (t: number, names = months) => names[((t % 12) + 12) % 12] + ' ' + Math.floor(t / 12)

/** The programmes that still work or start later. One that has ended gives no light. */
const firesOf = (data: Data) => splitOf(data.atlas, data.set('programmes')).live

/** The first and the last month of the programmes, or undefined when they have no time. */
function timeOf(data: Data): Point | undefined {
  if (!data.set('programmes')?.dated) return undefined
  const { live, over } = splitOf(data.atlas, data.set('programmes'))
  const timed = live.filter((i) => i.start !== undefined && i.end !== undefined)
  if (!timed.length) return undefined
  const first = Math.min(...timed.map((i) => i.start!)),
    last = Math.max(...timed.map((i) => i.end!))
  // The picture does not have the programmes that have ended, so it cannot show the months in which they worked.
  return [Math.floor(over.length ? Math.max(first, data.atlas.today()) : first), Math.floor(last)]
}

const stateOf = (item: Item, at: number | undefined): FireState =>
  at === undefined || item.start === undefined || item.end === undefined
    ? 'burns'
    : item.start >= at + 1
      ? 'cold'
      : item.end < at
        ? 'out'
        : 'burns'

function readWho(c: Data): Who[] {
  const maturity = c.measure('maturity'),
    target = c.measure('target'),
    importance = c.maybe('importance')
  const { live: items, over } = splitOf(c.atlas, c.set('programmes'))
  return c.atlas.leaves.map((node) => {
    const a = maturity.of(node),
      b = target.of(node)
    const gap = a === undefined || b === undefined ? undefined : Math.max(0, b - a)
    return {
      node,
      fires: items.filter((i) => i.nodes.includes(node)),
      over: over.some((i) => i.nodes.includes(node)),
      gap,
      need: (gap ?? 0) * (importance ? (importance.of(node) ?? 0) : 1),
    }
  })
}

/** Quiet spruces where no fire gives light, so that the forest goes on round the fires. */
function thicket(c: Context, fires: readonly Fire[], top: number) {
  const next = random('thicket')
  const out: { x: number; y: number; w: number }[] = []
  for (let t = 0; t < 420 && out.length < 60; t++) {
    const x = -40 + next() * (c.width + 80),
      w = 26 + next() * 34,
      y = top + 60 + next() * (c.height - top - 40)
    const high = w * 1.7
    const free = fires.every((f) => {
      const light = [0, 0.5, 1].some(
        (q) =>
          ((x - f.x) / (f.rx + w * 0.6)) ** 2 + ((y - q * high - f.y - f.ry * 0.4) / (f.ry + 8)) ** 2 < 1,
      )
      const label = Math.abs(x - f.x) < f.title.width / 2 + w && y > f.top - 4 && y - high < f.y
      const seat = [...f.seats, ...f.signs].some(
        (s) => Math.abs(s.x - x) < w * 0.6 + 34 && y > s.y - 40 && y - high < s.y + 34,
      )
      return !light && !label && !seat
    })
    const far = out.every((o) => Math.hypot(o.x - x, (o.y - y) * 1.6) > (o.w + w) * 0.62)
    if (free && far && y - high > top) out.push({ x, y, w })
  }
  return out
    .sort((a, b) => a.y - b.y)
    .map((o, i) => path(spruce(o.x, o.y, o.w, o.w * 1.7, 5, next), { fill: i % 3 ? '#0D2630' : '#0B202A' }))
}

// The forest ------------------------------------------------------------------------------------

/** A row of trees in one flat tone. The trees are lower in front of the moon. */
function treeLine(
  c: Context,
  f: Forest,
  seed: string,
  o: { high: number; step: number; wide: number; tiers: number; fill: string },
) {
  const next = random(seed)
  let d = ''
  for (let x = -90; x < c.width + 90; x += o.step * (0.6 + next() * 0.8)) {
    const near = clamp(1 - Math.abs(x - f.moon.x) / (f.moon.r * 2.4), 0, 1)
    const roof = f.ground - f.moon.y - f.moon.r - 6
    const tall = o.high * (0.62 + next() * 0.5)
    const high = near > 0 ? Math.min(tall, roof + (1 - near) * f.moon.r * 2) : tall
    d += spruce(
      x,
      f.ground + 14,
      o.wide * (0.75 + next() * 0.5) * (0.6 + 0.4 * (high / tall)),
      high,
      o.tiers,
      next,
    )
  }
  return path(d, { fill: o.fill })
}

/** The ground of the forest, with grass. */
function meadow(c: Context, f: Forest) {
  const next = random('grass')
  let d = 'M-90 ' + n(c.height + 90) + 'L-90 ' + n(f.ground + 4)
  for (let x = -90; x < c.width + 90; x += 5 + next() * 9) {
    const y = f.ground + 3 + 4 * Math.sin(x / 130) + 2 * Math.sin(x / 47)
    d +=
      next() < 0.6
        ? 'L' + n(x) + ' ' + n(y)
        : 'L' +
          n(x) +
          ' ' +
          n(y) +
          'L' +
          n(x + 3) +
          ' ' +
          n(y - 5 - next() * 7) +
          'L' +
          n(x + 5) +
          ' ' +
          n(y)
  }
  return path(d + 'L' + n(c.width + 90) + ' ' + n(c.height + 90) + 'Z', { fill: c.ground })
}

export const eyes = defineView({
  id: 'eyes',
  title: 'Eyes in the dark',
  question: 'Which gaps does nobody work on?',
  family: 'change',
  limit: 130,
  guide:
    'Each fire is a programme. The owls round it are the capabilities that it changes. The eyes in the dark are gaps without a programme. Large eyes show a large gap in an important capability.',
  aspect: 1.6,
  ground: () => night.ground,
  channels: [
    {
      key: 'programmes',
      label: 'Fires',
      kind: 'set',
      roles: ['programmes'],
      whole: true,
      hint: 'Add a set of change programmes with the role "programmes". Give each one a start, an end and the capabilities that it changes.',
    },
    {
      key: 'maturity',
      label: 'Maturity',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add a maturity for each capability.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      hint: 'Add a target for each capability, on the same scale as the maturity.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add an importance, so that the eyes of an important capability are larger.',
    },
  ],
  params: (data) => {
    const time = timeOf(data)
    return time
      ? [
          {
            key: 'month',
            label: 'Time of the plan',
            type: 'range',
            min: 0,
            max: time[1] - time[0] + 1,
            step: 1,
            default: 0,
            // The first position shows all programmes together. Then one month comes after the other.
            labels: ['All months', ...range(time[1] - time[0] + 1).map((i) => monthAt(time[0] + i, long))],
          },
        ]
      : []
  },
  draw(c) {
    const set = c.set('programmes')!
    const items = firesOf(c)
    const time = timeOf(c)
    const step = c.range('month')
    const now = time && step > 0 ? time[0] + step - 1 : undefined
    const who = readWho(c)
    const dark = who.filter((w) => !w.fires.length && w.gap)
    const calm = who.filter((w) => !w.fires.length && !w.gap)
    const lit = who.filter((w) => w.fires.length)
    const { high, forest, fires, others } = c.keep('forest', () => {
      const time = (i: Item) =>
        set.dated && i.start !== undefined && i.end !== undefined
          ? monthAt(Math.floor(i.start)) + ' to ' + monthAt(Math.floor(i.end))
          : ''
      const place = makeClearing(c, items, who, dark.length, time)
      return { ...place, forest: plantForest(c, dark, calm, place.high) }
    })
    const waits = lit.filter(
      (w) =>
        w.gap &&
        now !== undefined &&
        w.fires.every((i) => stateOf(i, now) !== 'burns') &&
        w.fires.some((i) => stateOf(i, now) === 'cold'),
    )

    drawForest(c, forest)
    drawMoon(c, forest, dark.length, waits.length, now)
    drawPerches(c, forest)
    c.add(c.keep('thicket' + high, () => thicket(c, fires, high)))
    drawFires(c, fires, now)
    if (others.length) c.add(drawOthers(c, others, who, fires))

    notes(c, who, now)
    c.legends.push(...legend(c, calm, items.length > 0))
    if (c.atlas.domains.length <= 12) c.domainLegend()
    tell(c, { items, dark, calm, lit, waits, now })
    c.description =
      'A forest at night with ' +
      count(items.length, 'camp fire') +
      '. ' +
      count(dark.length, 'pair') +
      ' of eyes in the dark ' +
      (dark.length === 1 ? 'shows a gap' : 'show gaps') +
      ' without a programme. Each pair is a capability' +
      levelEnd(c.atlas) +
      '.'
  },
})

function drawForest(c: Context, f: Forest) {
  const id = c.uid + '-mist'
  c.defs.push(
    h(
      'linearGradient',
      { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      night.mist.map((color, i) => h('stop', { offset: [0, 0.3, 0.72, 1][i], 'stop-color': color })),
    ),
  )
  // The trunks go up into the dark. The top has the colour of the ground, so that no edge shows.
  const bark = c.uid + '-bark'
  c.defs.push(
    h(
      'linearGradient',
      { id: bark, x1: 0, y1: 0, x2: 0, y2: n(f.ground * 0.4), gradientUnits: 'userSpaceOnUse' },
      h('stop', { offset: 0, 'stop-color': night.ground }),
      h('stop', { offset: 1, 'stop-color': night.trunk }),
    ),
  )
  const { x, y, r } = f.moon
  const next = random('twigs')
  c.add(
    rect(-90, 0, c.width + 180, f.ground + 16, { fill: 'url(#' + id + ')' }),
    circle(x, y, r * 1.55, { fill: night.moon, 'fill-opacity': 0.05 }),
    circle(x, y, r * 1.26, { fill: night.moon, 'fill-opacity': 0.07 }),
    treeLine(c, f, 'far', { high: f.ground * 0.66, step: 26, wide: 52, tiers: 7, fill: night.far }),
    treeLine(c, f, 'mid', { high: f.ground * 0.5, step: 47, wide: 74, tiers: 7, fill: night.mid }),
    // Tall trunks that go up into the dark.
    f.trunks.map((t) => {
      const lean = (next() - 0.5) * 14
      const twigs = [0.22, 0.5, 0.78].map((q) => {
        const yy = f.ground * (q + next() * 0.1)
        const s = next() < 0.5 ? -1 : 1
        const w = t.w * 0.5
        return (
          'M' +
          n(t.x + s * w * 0.6) +
          ' ' +
          n(yy) +
          'L' +
          n(t.x + s * (w + 13 + next() * 14)) +
          ' ' +
          n(yy - 9 - next() * 6) +
          'L' +
          n(t.x + s * w * 0.6) +
          ' ' +
          n(yy + 5) +
          'Z'
        )
      })
      return path(
        'M' +
          n(t.x - t.w * 0.72) +
          ' ' +
          n(f.ground + 16) +
          'Q' +
          n(t.x - t.w * 0.46) +
          ' ' +
          n(f.ground - 20) +
          ' ' +
          n(t.x - t.w * 0.44 + lean * 0.3) +
          ' ' +
          n(f.ground * 0.6) +
          'L' +
          n(t.x - t.w * 0.34 + lean) +
          ' 0L' +
          n(t.x + t.w * 0.34 + lean) +
          ' 0' +
          'L' +
          n(t.x + t.w * 0.44 + lean * 0.3) +
          ' ' +
          n(f.ground * 0.6) +
          'Q' +
          n(t.x + t.w * 0.46) +
          ' ' +
          n(f.ground - 20) +
          ' ' +
          n(t.x + t.w * 0.72) +
          ' ' +
          n(f.ground + 16) +
          'Z' +
          twigs.join(''),
        { fill: 'url(#' + bark + ')' },
      )
    }),
    treeLine(c, f, 'near', { high: f.ground * 0.2, step: 74, wide: 58, tiers: 5, fill: night.near }),
    meadow(c, f),
  )
}

/** The moon carries the answer: the number of gaps that nobody works on. */
function drawMoon(c: Context, f: Forest, dark: number, waits: number, now: number | undefined) {
  const { x, y, r } = f.moon
  const ink = '#1B2A30'
  const small = clamp(r * 0.19, 8.5, 14)
  const rows = c.text.wrap(dark === 1 ? 'gap in the dark' : 'gaps in the dark', small, r * 1.5, 600)
  c.add(
    circle(x, y, r, { fill: night.moon }),
    circle(x - r * 0.74, y - r * 0.22, r * 0.1, { fill: night.spot }),
    circle(x + r * 0.66, y - r * 0.42, r * 0.13, { fill: night.spot }),
    circle(x + r * 0.62, y + r * 0.6, r * 0.09, { fill: night.spot }),
    now !== undefined &&
      c.label(x, y - r * 0.52, monthAt(now), small, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: ink,
      }),
    c.label(x, y + r * 0.17, decimal(dark), r * (dark < 1000 ? 0.78 : 0.64), {
      'text-anchor': 'middle',
      'font-weight': 700,
      'letter-spacing': '-0.02em',
      fill: ink,
    }),
    c.lines(x, y + r * 0.42, rows, small, small * 1.1, {
      'text-anchor': 'middle',
      'font-weight': 600,
      fill: ink,
    }),
    // With very many gaps, the smallest ones have no eyes.
    f.missing.length > 0 &&
      c.label(x, y + r * 0.76, decimal(dark - f.missing.length) + ' shown', small, {
        'text-anchor': 'middle',
        'font-weight': 600,
        fill: '#5A5338',
      }),
    waits > 0 &&
      !f.missing.length &&
      c.label(x, y + r * 0.76, 'and ' + waits + (waits === 1 ? ' waits' : ' wait'), small, {
        'text-anchor': 'middle',
        'font-weight': 600,
        fill: '#5A5338',
      }),
  )
}

const dim = (c: Context, node: Node, amount: number) => mix(bright(c, node), '#0B212B', amount)
/** The light theme has strong colours for a white ground. They need more light at night. */
const bright = (c: Context, node: Node) => (c.theme.dark ? c.color(node) : c.shade(c.color(node), 0.2))

function drawPerches(c: Context, f: Forest) {
  const next = random('blink')
  // The other gaps: only eyes, in front of a dark hole between the trees.
  c.add(
    f.pairs.map(({ who, x, y, w, box }, i) =>
      c.cap(
        who.node,
        box,
        {},
        h('ellipse', {
          cx: x,
          cy: y - w * 0.76,
          rx: w * 0.5,
          ry: w * 0.3,
          fill: dim(c, who.node, 0.74),
          'data-mark': 1,
        }),
        look(x, y, w, i < 40 ? { time: 4.5 + next() * 6, delay: next() * 9 } : undefined),
      ),
    ),
  )
  const arms = f.perches.flatMap((p) => {
    if (!p.trunk) return []
    const end = branchEnd(p.trunk, p.x, p.w)
    const s = Math.sign(end - p.trunk.x)
    const thick = clamp(p.w * 0.09, 4, 9)
    const y = p.y
    return path(
      'M' +
        n(p.trunk.x) +
        ' ' +
        n(y + thick * 1.5) +
        'Q' +
        n((p.trunk.x + end) / 2) +
        ' ' +
        n(y - thick * 0.2) +
        ' ' +
        n(end) +
        ' ' +
        n(y - 1) +
        'L' +
        n(end + s * 9) +
        ' ' +
        n(y - 7) +
        'L' +
        n(end + s * 2) +
        ' ' +
        n(y + 2) +
        'Q' +
        n((p.trunk.x + end) / 2) +
        ' ' +
        n(y + thick) +
        ' ' +
        n(p.trunk.x) +
        ' ' +
        n(y + thick * 3.2) +
        'Z',
      { fill: night.trunk },
    )
  })
  c.add(
    arms,
    f.trees.map(({ who, x, y, w, box, name }) =>
      c.cap(
        who.node,
        box,
        {},
        path(spruce(x, y, w, w * 1.5, 4, random(who.node.id)), {
          fill: who.gap === undefined ? night.ground : mix(bright(c, who.node), '#143540', 0.72),
          stroke: who.gap === undefined ? night.quiet : null,
          'stroke-dasharray': who.gap === undefined ? '3 2.5' : null,
        }),
        name && nameBelow(c, x, y, name, { fill: night.quiet, 'font-weight': 500 }),
      ),
    ),
    f.perches.map(({ who, x, y, w, box, name, note }) =>
      c.cap(
        who.node,
        box,
        {},
        path(owl(x, y, w), { fill: dim(c, who.node, 0.74), 'data-mark': 1 }),
        w > 34 &&
          path(breast(x, y, w), {
            fill: 'none',
            stroke: dim(c, who.node, 0.58),
            'stroke-width': n(w * 0.02),
            'stroke-linecap': 'round',
          }),
        look(x, y, w, { time: 4.5 + next() * 6, delay: next() * 9 }),
        name &&
          nameBelow(c, x, y + 2, name, { fill: '#F2EAD3', 'font-weight': 700, ...halo('#0A1E27', 3.4) }),
        name &&
          note &&
          c.label(x, y + 6 + name.height + 11, note, 11.5, {
            'text-anchor': 'middle',
            fill: '#BCD0D6',
            ...halo('#0A1E27', 3.4),
          }),
      ),
    ),
  )
}

const nameBelow = (c: Context, x: number, y: number, name: Fitted, attrs: Mark['attrs']) =>
  c.lines(x, y + 4 + name.size, name.lines, name.size, name.leading, { 'text-anchor': 'middle', ...attrs })

function drawFires(c: Context, fires: readonly Fire[], now: number | undefined) {
  const state = new Map(fires.map((f) => [f.item, stateOf(f.item, now)]))
  const burning = fires.filter((f) => state.get(f.item) === 'burns')
  // All pools of one tone together, so that the light of two fires becomes one.
  for (const [size, tone] of [
    [1, night.light[0]],
    [0.8, night.light[1]],
    [0.56, night.light[2]],
    [0.3, night.light[3]],
  ] as const)
    c.add(
      burning.map((f) =>
        h('ellipse', {
          cx: f.x,
          cy: f.y + f.ry * 0.4 * size,
          rx: f.rx * size,
          ry: f.ry * size,
          fill: tone,
        }),
      ),
    )
  c.add(
    fires.map((f, i) => {
      const s = state.get(f.item)!
      const fill = s === 'burns' ? night.cream : night.quiet
      const word =
        s === 'cold' ? 'Starts ' + monthAt(Math.floor(f.item.start!)) : s === 'out' ? 'Finished' : f.time
      return g(
        { 'data-item': c.set('programmes')!.id + '/' + f.item.id },
        campfire(f.x, f.y - 2, f.flame, s, i),
        c.label(f.x, f.top + f.title.size * 0.95, f.title.lines[0], f.title.size, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill,
          ...halo(c.ground, 3),
        }),
        word &&
          c.label(
            f.x,
            f.top + f.title.size * 0.95 + f.title.size * 1.02,
            word,
            Math.max(c.width < 1000 ? 7.4 : 9.5, f.title.size * 0.8),
            {
              'text-anchor': 'middle',
              fill: night.quiet,
              ...halo(c.ground, 3),
            },
          ),
      )
    }),
    fires.flatMap((f) => [
      ...f.seats.map((seat) => drawSeat(c, f, seat, now)),
      ...f.signs.map((sign) => drawSign(c, f, sign, now)),
    ]),
  )
}

/** The programmes for which the clearing has no room, and what they change. */
function drawOthers(c: Context, others: readonly Item[], who: readonly Who[], fires: readonly Fire[]) {
  // The fires stay between two drawings and `who` is new each time, so the ids tell what is the same.
  const seen = new Set(fires.flatMap((f) => f.seats.map((s) => s.who.node.id)))
  const more = who.filter((w) => w.fires.length && !seen.has(w.node.id)).length
  const text =
    'and ' +
    count(others.length, 'more programme') +
    (more
      ? (others.length === 1 ? ', which changes ' : ', which change ') + count(more, 'other capability')
      : '')
  return c.label(c.width / 2, c.height - 8, text, 13, {
    'text-anchor': 'middle',
    'font-weight': 600,
    fill: night.quiet,
    ...halo(c.ground, 3),
  })
}

/** The name of a group below its owls. */
function drawSign(c: Context, f: Fire, { node, x, y, name }: Sign, now: number | undefined) {
  const light = stateOf(f.item, now) === 'burns'
  return c.cap(
    node,
    { x: x - name.width / 2, y, width: name.width, height: name.height + 4 },
    { 'data-group': 1 },
    nameBelow(c, x, y - 1, name, {
      fill: light ? night.cream : night.quiet,
      'font-weight': 600,
      ...halo(light ? '#1C1711' : c.ground, 2.6),
    }),
  )
}

/** An owl at its fire. In the light it looks at the fire. In the dark it waits, with small eyes. */
function drawSeat(c: Context, f: Fire, { who, x, y, name }: Seat, now: number | undefined) {
  const w = f.owl
  const states = who.fires.map((i) => stateOf(i, now))
  const light = states.filter((s) => s === 'burns').length
  const waits = !light && states.includes('cold')
  const home = stateOf(f.item, now) === 'burns'
  const more = Math.min(4, home ? light - 1 : light)
  const hue = bright(c, who.node)
  const tall = w * 1.24
  const tiny = clamp(w * 0.3, 4, 10)
  return c.cap(
    who.node,
    { x: x - w / 2, y: y - tall, width: w, height: tall + (name ? name.height + 4 : 0) },
    {},
    path(owl(x, y, w), {
      fill: light ? hue : dim(c, who.node, 0.62),
      stroke: light ? '#2A1A0C' : null,
      'stroke-width': 0.8,
      'data-mark': 1,
    }),
    light > 0
      ? path(wings(x, y, w), { fill: mix(hue, '#1A1008', 0.32) })
      : waits &&
          !!who.gap &&
          look(x, y, w * 0.8, { time: 6 + (who.node.index % 7) * 0.6, delay: who.node.index * 0.7 }),
    range(more).map((k) =>
      path(spark(x + w / 2 + tiny * 0.55, y - 1 - k * tiny * 1.12, tiny), { fill: '#FFC04D' }),
    ),
    name &&
      nameBelow(c, x, y - 1, name, {
        fill: light ? night.cream : night.quiet,
        'font-weight': 600,
        ...halo(light ? '#1C1711' : c.ground, 2.6),
      }),
  )
}

/** Tell the tooltip what the picture shows: the size of the gap, and who works on it. */
function notes(c: Context, who: readonly Who[], now: number | undefined) {
  // Many gaps have the same size, and a number takes a long time to write.
  const sizes = new Map<number, string>()
  const programmes = new Map<number, string>()
  const once = (m: Map<number, string>, key: number, make: () => string) => {
    const text = m.get(key) ?? make()
    m.set(key, text)
    return text
  }
  for (const { node, gap, fires } of who) {
    if (gap !== undefined)
      c.note(
        node,
        'Gap',
        once(sizes, Math.round(gap * 100), () => sizeText(c, gap)),
      )
    const at = (state: FireState) => fires.filter((i) => stateOf(i, now) === state)
    const burn = at('burns').length
    const next = Math.min(...at('cold').map((i) => Math.floor(i.start!)))
    c.note(
      node,
      'Work',
      !fires.length
        ? 'No programme'
        : burn
          ? once(programmes, burn, () => count(burn, 'programme'))
          : next < Infinity
            ? 'Starts in ' + monthAt(next, long)
            : 'Finished',
    )
  }
}

function legend(c: Context, calm: readonly Who[], fires: boolean) {
  const art = (label: string, width: number, ...marks: Mark[]) => ({
    type: 'art' as const,
    label,
    width,
    height: 24,
    marks,
  })
  const one = c.atlas.leaves[0]
  const hue = '#B9A58A'
  const tree = spruce(9, 21, 15, 20, 4, random('l'))
  return [
    art(
      'No programme',
      22,
      path(owl(10, 22, 17), { fill: dim(c, one, 0.8) }),
      ...look(10, 22, 17, { time: 6, delay: 0 }),
    ),
    ...(fires
      ? [
          art(
            'One programme',
            22,
            path(owl(10, 22, 17), { fill: hue }),
            path(wings(10, 22, 17), { fill: mix(hue, '#1A1008', 0.32) }),
          ),
          art('One more', 12, path(spark(5, 19, 12), { fill: '#FFC04D' })),
        ]
      : []),
    ...(calm.some((w) => w.gap !== undefined) ? [art('No gap', 20, path(tree, { fill: '#3E626D' }))] : []),
    ...(calm.some((w) => w.gap === undefined)
      ? [
          art(
            'No value',
            20,
            path(tree, { fill: night.ground, stroke: night.quiet, 'stroke-dasharray': '3 2.5' }),
          ),
        ]
      : []),
  ]
}

interface Story {
  items: Item[]
  dark: Who[]
  /** The capabilities without a programme that have no gap, or no value for it. */
  calm: Who[]
  lit: Who[]
  waits: Who[]
  now: number | undefined
}
function tell(c: Context, { items, dark, calm, lit, waits, now }: Story) {
  const names = (w: readonly Who[], max = 3) =>
    list(
      w.map((x) => x.node.short),
      max,
    )
  const order = [...dark].sort((a, b) => b.need - a.need || a.node.index - b.node.index)
  // The dark also has those whose last programme has ended. They are not without a programme.
  const none = order.filter((w) => !w.over)
  if (now !== undefined) {
    const burning = items.filter((i) => stateOf(i, now) === 'burns')
    const closed = lit.filter((w) => w.gap && w.fires.every((i) => stateOf(i, now) === 'out'))
    c.find(
      'In ' +
        monthAt(now, long) +
        ', ' +
        count(burning.length, 'programme works', 'programmes work') +
        '. ' +
        (waits.length
          ? count(waits.length, 'gap waits', 'gaps wait') + ' for a later programme.'
          : 'No gap waits for a later programme.') +
        (closed.length
          ? ' ' +
            count(closed.length, 'gap counts', 'gaps count') +
            ' as closed, because no programme for ' +
            (closed.length === 1 ? 'it' : 'them') +
            ' is left.'
          : ''),
      [...waits, ...closed].map((w) => w.node),
    )
  }
  const has = (w: readonly Who[]) => (w.length === 1 ? ' has' : ' have')
  // Without any programme in the picture, this is the answer. A gap that is not known does not count as no gap.
  const idle = idleText(c.atlas, c.set('programmes'))
  const known = [...dark, ...calm, ...lit].filter((w) => w.gap !== undefined).length
  if (idle)
    c.find(
      `${idle} ${gapText(c.atlas, order.length, known)}` + (order.length ? ' ' + largest(order) : ''),
      order.map((w) => w.node),
    )
  else if (order.length)
    c.find(
      (none.length
        ? shownCount(c.atlas, none.length) + has(none) + ' a gap and no programme. ' + moreEnded(order)
        : `The last programme for ${shownCount(c.atlas, order.length)} with a gap has ended. `) +
        largest(order),
      order.map((w) => w.node),
    )
  const inside = darkInside(c)
  if (!idle && !order.length)
    c.find(
      (inside ? 'A programme works on a part of each capability' : 'A programme works on each capability') +
        levelEnd(c.atlas) +
        (known < c.atlas.leaves.length ? ' with a known gap.' : ' with a gap.'),
    )
  if (inside) tellInside(c, inside)
  tellEnded(c)
  const done = lit.filter((w) => w.gap === 0)
  if (done.length && order.length)
    c.find(
      shownCount(c.atlas, done.length) +
        (done.length === 1 ? ' is' : ' are') +
        ' already at the target, but a programme changes ' +
        (done.length === 1 ? 'it' : 'them') +
        ': ' +
        names(done) +
        '.',
      done.map((w) => w.node),
    )
  // The domain with the most eyes, if it stands out.
  const byDomain = c.atlas.domains
    .map((d) => ({ d, own: none.filter((w) => w.node.domain === d) }))
    .sort((a, b) => b.own.length - a.own.length)
  if (none.length > 3 && byDomain[0].own.length > (byDomain[1]?.own.length ?? 0))
    c.find(
      decimal(byDomain[0].own.length) +
        ' of the ' +
        decimal(none.length) +
        ' gaps without a programme are in ' +
        byDomain[0].d.short +
        '.',
      byDomain[0].own.map((w) => w.node),
    )
  const unknown = calm.filter((w) => w.gap === undefined)
  if (unknown.length && c.findings.length < 4)
    c.find(
      (unknown.length === 1
        ? unknown[0].node.short + ' has no programme, and its gap is'
        : unknown.length + ' capabilities have no programme, and their gaps are') +
        ' not known, because a value is missing.',
      unknown.map((w) => w.node),
    )
}

/** The gaps in the dark that had a programme: "For 14 more, the last programme has ended. " */
function moreEnded(dark: readonly Who[]) {
  const n = dark.filter((w) => w.over).length
  return n ? `For ${decimal(n)} more, the last programme has ended. ` : ''
}

/** The largest eyes. Many can have the same size, and then no single pair is the largest. */
function largest(order: readonly Who[]) {
  const [one] = order
  if (order.length === 1) return 'It is ' + one.node.short + '.'
  const first = firstOf(order, (w) => w.need)
  if (first.length > 3)
    return decimal(first.length) + ' have the largest eyes. One is ' + one.node.short + '.'
  // The second name is there only when nobody else has eyes of that size.
  const second = first.length > 1 ? [] : firstOf(order.slice(1), (w) => w.need)
  const names = [...first, ...(second.length === 1 ? second : [])].map((w) => w.node.short)
  return 'The largest eyes: ' + list(names) + '.'
}

/** A programme that has ended works on nothing now. This tells what it left open. */
function tellEnded(c: Context) {
  const { live, over } = splitOf(c.atlas, c.set('programmes'))
  if (!over.length) return
  const left = readWho(c).filter(
    (w) => w.gap && !w.fires.length && over.some((i) => i.nodes.includes(w.node)),
  )
  // The first sentence says that all of them have ended.
  if (!left.length && !live.length) return
  c.find(
    (live.length ? count(over.length, 'programme has', 'programmes have') + ' ended. ' : '') +
      (left.length
        ? shownCount(c.atlas, left.length) +
          ' that ' +
          (over.length === 1 ? 'it' : 'they') +
          ' changed still ' +
          (left.length === 1 ? 'has' : 'have') +
          ' a gap: ' +
          list(left.sort((a, b) => b.need - a.need).map((w) => w.node.short)) +
          '.'
        : 'No gap is left without another programme.'),
    left.map((w) => w.node),
  )
}

/** A programme for one part of a capability gives light to all of it, so most gaps in the dark are inside. */
function darkInside(c: Context) {
  const inside = insideOf(c, 'maturity', 'target', 'programmes')
  if (!inside) return undefined
  const open = readWho(inside.data).filter((w) => w.gap)
  const dark = open.filter((w) => !w.fires.length).sort((a, b) => b.need - a.need)
  return dark.length ? { inside, dark, all: open.length } : undefined
}
function tellInside(c: Context, { inside, dark, all }: NonNullable<ReturnType<typeof darkInside>>) {
  const none = dark.filter((w) => !w.over)
  const first = firstOf(none.length ? none : dark, (w) => w.need)
  const { node } = first[0]
  const more = none.length ? moreEnded(dark) : ''
  const share =
    none.length === 1 && !more
      ? 'one gap has no programme: '
      : (!none.length
          ? `the last programme for ${decimal(dark.length)} of ${decimal(all)} gaps has ended. `
          : none.length === all
            ? `none of the ${decimal(all)} gaps has a programme. `
            : `${decimal(none.length)} of ${decimal(all)} gaps ${none.length === 1 ? 'has' : 'have'} no programme. `) +
        (first.length === 1
          ? 'The most important is '
          : `${decimal(first.length)} are the most important. One is `)
  c.find(`${At(inside)}, ${share}${inside.name(node)}.${more && ' ' + more.trim()}`, [inside.holder(node)])
}
