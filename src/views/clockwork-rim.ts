import type { Node } from '../model/types.js'
import { clamp, range, ring, sum, superellipse } from '../scene/geometry.js'
import { circle, g, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { follow, gold, steel } from './clockwork-case.js'
import type { Metal } from './clockwork-case.js'
import type { Frame } from './clockwork-gears.js'
import type { Waiting } from './clockwork-loops.js'
import type { Context } from './view.js'

/** How the rim shows the capabilities without a gear. */
export interface Rim {
  /** Each jewel has its name. If not, each domain has its name and its number. */
  named: boolean
  /** The rows of jewels, when there are more than one row can hold. */
  rows: number
  /** The width of the rim at the sides, and its height at the top and the bottom. */
  depth: [number, number]
}
const ROW = 8.6

export function rimFor(c: Context, jewels: number, round: number): Rim {
  if (!jewels) return { named: false, rows: 0, depth: [0, 0] }
  if (round / jewels > 44) return { named: true, rows: 1, depth: [94, 61] }
  const rows = clamp(Math.ceil((jewels * ROW) / (round * 0.92)), 1, 6)
  const depth = 15.5 + (rows - 1) * ROW + textOf(c) * 1.5
  return { named: false, rows, depth: [depth, depth] }
}
const textOf = (c: Context) => (c.width < 1000 ? 10 : 11.5)

/**
 * A jewel. One that waits behind a loop has a gold ring. One that is in a loop, but has no gear in the
 * picture, is a very small gear.
 */
export function jewel(
  x: number,
  y: number,
  size: number,
  state: 'loop' | 'behind' | 'free',
  hue: string,
  back: string,
  /** The part of the capability that waits. The rest of the ring is steel. */
  part = 1,
): Mark[] {
  const mark = (r: number) => circle(x, y, r, { fill: hue, 'data-mark': 1 })
  if (state === 'free') return [mark(size * 0.6)]
  if (part < 1) return partly(x, y, size, state, back, part, mark(size * (state === 'loop' ? 0.92 : 1)))
  if (state === 'behind')
    return [
      circle(x, y, size + clamp(size * 0.75, 1.3, 4.2), { fill: gold.face }),
      circle(x, y, size + clamp(size * 0.28, 0.4, 1.5), { fill: back }),
      mark(size),
    ]
  const r = size + clamp(size * 0.45, 0.8, 2.6)
  const tooth = clamp(size * 0.42, 0.9, 2.2)
  // Short dashes on the outer edge are the teeth.
  const step = (Math.PI * (2 * r + tooth)) / (size > 3.4 ? 14 : 10)
  return [
    circle(x, y, r, { fill: gold.face }),
    circle(x, y, r + tooth / 2 - 0.2, {
      fill: 'none',
      stroke: gold.face,
      'stroke-width': tooth + 0.4,
      'stroke-dasharray': [step * 0.52, step * 0.48].map((v) => v.toFixed(2)).join(' '),
    }),
    mark(size * 0.92),
  ]
}

/** The same jewel, when only some parts of the capability wait. The gold starts at the top. */
function partly(x: number, y: number, size: number, state: string, back: string, part: number, mark: Mark) {
  const inner = size + clamp(size * 0.28, 0.4, 1.5)
  const outer = size + clamp(size * 0.75, 1.3, 4.2)
  const from = -Math.PI / 2
  const to = from + 2 * Math.PI * part
  const marks = [
    path(ring(x, y, inner, outer, to, from + 2 * Math.PI), { fill: steel.face }),
    path(ring(x, y, inner, outer, from, to), { fill: gold.face }),
  ]
  if (state === 'loop') {
    const teeth = size > 3.4 ? 14 : 10
    const tooth = clamp(size * 0.42, 0.9, 2.2)
    for (let i = 0; (i + 0.52) / teeth <= part; i++) {
      const at = from + (i / teeth) * 2 * Math.PI
      marks.push(
        path(ring(x, y, outer - 0.3, outer + tooth, at, at + (0.52 / teeth) * 2 * Math.PI), {
          fill: gold.face,
        }),
      )
    }
  }
  return [circle(x, y, inner, { fill: back }), ...marks, mark]
}

type Share = (node: Node) => [number, number]
const partOf = (share: Share, l: Node) => {
  const [wait, all] = share(l)
  return all ? wait / all : 1
}
const stateOf = (now: Waiting, l: Node) =>
  now.inside.has(l) ? 'loop' : now.behind.has(l) ? 'behind' : 'free'

/** The line on which the jewels lie, from the top and to the right. */
function edgeOf(f: Frame, by: number) {
  const edge = superellipse(f.cx, f.cy, f.rx - by, f.ry - by, f.power, 360)
  return follow([...edge.slice(270), ...edge.slice(0, 270)])
}

export function rim(
  c: Context,
  how: Rim,
  now: Waiting,
  nodes: readonly Node[],
  f: Frame,
  bezel: number,
  colour: Metal,
  /** The loops are too large for the picture, so some of their capabilities are here. */
  large: boolean,
  /** How many capabilities in a node wait, and of how many. */
  share: Share,
): Mark[] {
  if (!nodes.length) return []
  if (!how.named) return domains(c, how, now, nodes, f, bezel, colour, share)
  const line = edgeOf(f, bezel + 14)
  const pitch = line.all / nodes.length
  let places = nodes.map((_, i) => (i + 0.5) * pitch)
  const names = (max: number) =>
    nodes.map((l, i) => {
      const { ny } = line.at(places[i])
      const word = Math.max(...l.short.split(/\s+/).map((x) => c.text.width(x, max)))
      return c.text.place(l.short, {
        width: Math.min(80, Math.max(word + 1, Math.abs(ny) > 0.9 ? clamp(pitch - 10, 46, 80) : 62)),
        height: 38,
        max,
        min: 9.5,
        lines: 3,
      })
    })
  let texts = names(11.5)
  // Each name gets the space that it needs along the rim, and all get the same gap.
  for (let t = 0; t < 6; t++) {
    const need = nodes.map((_, i) => {
      const { nx, ny } = line.at(places[i])
      return Math.max(15, Math.abs(ny) * texts[i].width + Math.abs(nx) * texts[i].height)
    })
    const gap = (line.all - need.reduce((a, b) => a + b, 0)) / nodes.length
    let s = 0
    places = need.map((v) => (s += v + gap) - (v + gap) / 2)
    texts = names(gap < 5 ? 9.5 : gap < 9 ? 10.5 : 11.5)
  }
  const size = clamp(pitch * 0.12, 2.2, 6)
  return nodes.map((l, i) => {
    const { x, y, nx, ny } = line.at(places[i])
    const text = texts[i]
    const far = 11 + (Math.abs(nx) * text.width) / 2 + (Math.abs(ny) * text.height) / 2
    return c.cap(
      l,
      { x: x - 8, y: y - 8, width: 16, height: 16 },
      {},
      jewel(
        x,
        y,
        large ? Math.min(size, 5) : size,
        stateOf(now, l),
        c.color(l),
        colour.rim,
        partOf(share, l),
      ),
      c.block(
        // On the left and the right, the lines of a name start at the jewel.
        Math.abs(nx) > 0.85 ? x + Math.sign(nx) * 11.5 : x + nx * far,
        y + ny * far,
        text,
        { fill: colour.text, 'text-anchor': nx > 0.85 ? 'start' : nx < -0.85 ? 'end' : 'middle' },
      ),
    )
  })
}

/** Many jewels without names. Each domain has its part of the rim, with its name and its number. */
function domains(
  c: Context,
  { rows: wish, depth }: Rim,
  now: Waiting,
  nodes: readonly Node[],
  f: Frame,
  bezel: number,
  colour: Metal,
  share: Share,
): Mark[] {
  const rows = Math.max(1, wish)
  const first = 7.5
  const line = edgeOf(f, bezel + first)
  const size = textOf(c)
  // The rim has no room for very many domains, so their jewels stand in one line without names.
  const parts = c.crowded
    ? [{ domain: c.atlas.domains[0], list: nodes }]
    : c.atlas.domains.map((domain) => ({ domain, list: nodes.filter((l) => l.domain === domain) }))
  const own = parts
    .filter((d) => d.list.length)
    .map((d) => {
      const [wait, all] = share(d.domain)
      const much = wait + ' of ' + all + (wait === 1 ? ' waits' : ' wait')
      return { ...d, texts: [d.domain.short + '  ' + much, d.domain.short, ''] }
    })
  const gap = 16
  // The names have their own line, nearer to the gears, but clear of the edge of the rim.
  const inner = edgeOf(f, bezel + depth[0] - size * 0.68 - 2.8)
  const spots = range(360).map((i) => {
    const s = (i / 360) * inner.all
    return { s, ...inner.at(s) }
  })
  const wide = (text: string) => c.text.width(text, size, 700) + 6
  // All domains have their number, or no domain has one.
  const free = line.all - own.length * gap
  const fits = [0, 1].find((k) => sum(own.map((d) => wide(d.texts[k]))) < free * 0.94)
  const level = c.crowded ? 2 : (fits ?? 2)
  const least = own.map((d) => (level < 2 ? wide(d.texts[level]) : 6))
  /** The length for each jewel, when a domain has at least the length of its name. */
  let each = free / nodes.length
  for (let t = 0; t < 30; t++) {
    const used = sum(own.map((d, i) => Math.max(least[i], d.list.length * each)))
    each *= Math.max(0.5, 1 - (used - free) / free)
  }
  const r = clamp(Math.min(each * rows, ROW) * 0.3, 1.6, 3)
  const near = (p: { x: number; y: number }) =>
    spots.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a)).s
  let s = 0
  return own.map(({ domain, list, texts }, i) => {
    const long = Math.max(least[i], list.length * each)
    const from = s + gap / 2
    s += long + gap
    const columns = Math.ceil(list.length / rows)
    const step = Math.min(long / columns, 22)
    const start = from + (long - step * columns) / 2
    const jewels = list.map((l, k) => {
      const p = line.at(start + (Math.floor(k / rows) + 0.5) * step)
      const x = p.x + p.nx * (k % rows) * ROW,
        y = p.y + p.ny * (k % rows) * ROW
      return c.cap(
        l,
        { x: x - 4, y: y - 4, width: 8, height: 8 },
        {},
        jewel(x, y, r, stateOf(now, l), c.color(l), colour.rim, partOf(share, l)),
      )
    })
    return g(
      {},
      jewels,
      curved(c, inner, near(line.at(from + long / 2)), texts[level], size, colour, domain),
    )
  })
}

/** A name that follows the rim. Each word is straight, so that it stays sharp. */
function curved(
  c: Context,
  line: ReturnType<typeof follow>,
  middle: number,
  text: string,
  size: number,
  colour: Metal,
  domain: Node,
): Mark | undefined {
  if (!text) return undefined
  const [name, much] = text.split('  ')
  const words = [
    ...name.split(' ').map((w) => ({ w, weight: 700 })),
    ...(much ?? '')
      .split(' ')
      .filter(Boolean)
      .map((w) => ({ w, weight: 500 })),
  ]
  const space = size * 0.26
  const total = sum(words.map((q) => c.text.width(q.w, size, q.weight) + space)) - space
  // At the bottom, the words go the other way, so that nobody must read upside down.
  const way = line.at(middle).ny < -0.02 ? -1 : 1
  let s = middle - (way * total) / 2
  const marks = words.map(({ w, weight }) => {
    const long = c.text.width(w, size, weight)
    const p = line.at(s + (way * long) / 2)
    s += way * (long + space)
    const turn = (Math.atan2(-p.nx * way, p.ny * way) * 180) / Math.PI
    return c.label(0, size * 0.35, w, size, {
      transform:
        'translate(' + [p.x, p.y].map((v) => v.toFixed(1)).join(' ') + ') rotate(' + turn.toFixed(1) + ')',
      'text-anchor': 'middle',
      'font-weight': weight,
      fill: colour.text,
    })
  })
  const { x, y } = line.at(middle)
  return c.cap(domain, { x: x - 20, y: y - 10, width: 40, height: 20 }, { 'data-group': 1 }, marks)
}

/** The length of the rim, near enough. */
export const roundOf = (f: Frame) => 3.7 * (f.rx + f.ry)
