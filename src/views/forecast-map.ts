import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import type { Mark } from '../scene/node.js'
import { centroid, clamp, dense, draw, flow, overlap, superellipse } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import { divide } from '../scene/voronoi.js'
import { borders, fast, perMaturity } from './forecast-air.js'
import type { Air, Known, Station } from './forecast-air.js'
import type { Sky } from './forecast-art.js'
import { halo } from './parts.js'
import { count } from './view.js'
import type { Context } from './view.js'

interface Country {
  domain: Node
  area: Polygon
  d: string
}
export interface Land {
  coast: string
  countries: Country[]
  at: Map<Node, Point>
  /** The typical distance between two places. */
  space: number
  /**
   * With many places, only the storms have a large sign and a name. All others have a small sign, so that
   * the reader sees the trouble first.
   */
  full: boolean
}

const manyPlaces = 40

/** A country for each domain, and a place in it for each group. A flow makes the coast natural. */
export function makeLand(c: Context, nodes: readonly Node[], high: number): Land {
  const domains = c.atlas.domains.filter((d) => nodes.some((x) => x.domain === d))
  const cx = c.width / 2,
    cy = high / 2 + 6
  const rx = c.width / 2 - Math.min(46, c.width * 0.045),
    ry = high / 2 - 30
  const clip = superellipse(cx, cy, rx, ry, 3.1, 80)
  const move = flow(
    'forecast coast',
    30 * Math.min(1, high / 700),
    clamp(Math.min(c.width, high * 1.6) / 1300, 0.4, 1.3),
  )
  const bend = (p: Polygon) => dense(p, 6).map(move)
  const own = domains.map((d) => nodes.filter((x) => x.domain === d))
  let turn = -Math.PI * 0.86
  const start = own.map((list): Point => {
    const step = (list.length / nodes.length) * 2 * Math.PI
    const a = turn + step / 2
    turn += step
    return [cx + Math.cos(a) * rx * 0.62, cy + Math.sin(a) * ry * 0.6]
  })
  const lands = divide(
    clip,
    own.map((l) => l.length),
    'forecast',
    start,
  )
  const at = new Map<Node, Point>()
  own.forEach((list, i) => {
    const cells = divide(
      lands[i],
      list.map(() => 1),
      'forecast' + domains[i].id,
    )
    list.forEach((node, k) => at.set(node, centroid(bend(cells[k]))))
  })
  return {
    coast: draw(bend(clip)),
    countries: domains.map((domain, i) => {
      const area = bend(lands[i])
      return { domain, area, d: draw(area) }
    }),
    at,
    space: Math.sqrt((c.width * high * 0.86) / nodes.length),
    full: nodes.length > manyPlaces,
  }
}

/**
 * Move the places whose signs or names touch each other a little apart. `boxes` has the space of each one.
 * A place never leaves its country.
 */
export function settle(land: Land, known: readonly Known[], boxes: readonly Box[], width: number): Land {
  const at = new Map(land.at)
  const area = known.map((s) => land.countries.find((x) => x.domain === s.node.domain)!.area)
  const own = boxes.map((b) => ({ ...b }))
  const move = (i: number, dx: number, dy: number) => {
    const [x, y] = at.get(known[i].node)!
    const b = own[i]
    if (!holds(area[i], [x + dx, y + dy]) || b.x + dx < 0 || b.x + b.width + dx > width) return
    at.set(known[i].node, [x + dx, y + dy])
    b.x += dx
    b.y += dy
  }
  for (let t = 0; t < 60; t++) {
    let still = true
    for (let i = 0; i < own.length; i++)
      for (let j = i + 1; j < own.length; j++) {
        const [a, b] = [own[i], own[j]]
        if (!overlap(a, b, 3)) continue
        still = false
        const dx = a.x + a.width / 2 - b.x - b.width / 2,
          dy = a.y + a.height / 2 - b.y - b.height / 2
        const x = (a.width + b.width) / 2 + 3 - Math.abs(dx),
          y = (a.height + b.height) / 2 + 3 - Math.abs(dy)
        // The shorter way is the better one.
        const step = Math.min(x, y) / 2 + 0.2
        const [u, v] = x < y ? [Math.sign(dx || 1) * step, 0] : [0, Math.sign(dy || 1) * step]
        move(i, u, v)
        move(j, -u, -v)
      }
    if (still) break
  }
  return { ...land, at }
}

const holds = (p: Polygon, [x, y]: Point) => {
  let odd = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (
      p[i][1] > y !== p[j][1] > y &&
      x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]
    )
      odd = !odd
  return odd
}

/** The name of a domain on its country. */
export interface Title {
  domain: Node
  x: number
  y: number
  size: number
  lines: string[]
  box: Box
}

/** The name of each domain, in a free part of its country, as near as possible to the middle. */
export function titlesOf(c: Context, land: Land, known: readonly Known[], busy: readonly Box[]): Title[] {
  const taken = [...busy]
  return land.countries.flatMap(({ domain, area }) => {
    // A group with the name of its domain already gives that name.
    if (known.some(({ node }) => node.domain === domain && node.short === domain.short)) return []
    const xs = area.map((p) => p[0]),
      ys = area.map((p) => p[1])
    const [left, right, top, low] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const [mx, my] = centroid(area)
    const large = land.full ? clamp(land.space * 0.16, 11, 17) : clamp(land.space * 0.088, 11, 19)
    for (let size = large; size >= 10.5; size -= 1.5)
      for (const lines of [
        c.text.wrap(domain.short, size, 1e4, 600),
        c.text.wrap(domain.short, size, size * 6, 600),
      ]) {
        const w = Math.max(...lines.map((l) => c.text.width(l, size, 600))),
          tall = lines.length * size * 1.05
        const tries: [number, number, number][] = []
        for (let y = top + tall; y < low - 6; y += 9)
          for (let x = left + w / 2; x < right - w / 2; x += 12)
            tries.push([x, y, Math.hypot(x - mx, y - my)])
        const spot = tries
          .sort((a, b) => a[2] - b[2])
          .find(([x, y]) => {
            const box = { x: x - w / 2, y: y - tall / 2, width: w, height: tall }
            if (taken.some((b) => overlap(box, b, land.full ? 4 : 7))) return false
            return [-0.5, 0, 0.5].every((u) =>
              [-0.7, 0.7].every((v) => holds(area, [x + u * (w + 10), y + v * tall])),
            )
          })
        if (!spot) continue
        const [x, y] = spot
        const box = { x: x - w / 2, y: y - tall / 2, width: w, height: tall }
        taken.push(box)
        return [{ domain, x, y, size, lines, box }]
      }
    return []
  })
}
export const drawTitles = (c: Context, sky: Sky, titles: readonly Title[]): Mark[] =>
  titles.map(({ domain, x, y, size, lines, box }) =>
    c.cap(
      domain,
      box,
      { 'data-group': 1 },
      c.block(
        x,
        y,
        { lines, size, leading: size * 1.05 },
        {
          'font-weight': 600,
          fill: mix(c.color(domain), sky.ink, 0.45),
          ...halo(mix(sky.land, c.color(domain), 0.16), 4),
        },
      ),
    ),
  )

/** All that stands at one place. */
export interface Spot {
  station: Station
  air: Air
  /** The middle of the sign, and its width. */
  x: number
  y: number
  w: number
  name?: Fitted
  /** The middle and the first line of the name. */
  nx: number
  ny: number
  cause?: string
  /** How much the pressure falls to the next period, when it falls fast. */
  fall?: number
  letter: '' | 'L' | 'H'
  /** The size of the letter and its place. */
  big: number
  lx: number
  ly: number
  box: Box
}

/** Why the weather is bad, in a few words. The texts are kept, because many places need the same ones. */
function causes(c: Context) {
  const load = c.measure('load')
  const texts = new Map<string, string>()
  return ({ mean, load: part, programmes, weak }: Air) => {
    const low = !programmes.length && part < 100 && weak >= perMaturity / 2
    const key = Math.round(mean) + ' ' + programmes.length + low
    let text = texts.get(key)
    if (text === undefined) {
      text = 'Load ' + load.text(Math.round(mean))
      if (programmes.length) text += ', ' + count(programmes.length, 'programme')
      else if (low) text += ', low maturity'
      texts.set(key, text)
    }
    return text
  }
}

const near = (land: Land, a: Node, b: Node) => {
  const [p, q] = [land.at.get(a)!, land.at.get(b)!]
  return a !== b && Math.hypot(p[0] - q[0], p[1] - q[1]) < land.space * 1.55
}

/** The fall of the pressure to the next period, when it makes a front. */
const fallOf = (s: Known, now: number) => {
  const fall = s.air[now + 1] ? s.air[now].pressure - s.air[now + 1].pressure : 0
  return fall >= fast ? fall : undefined
}

/**
 * The signs of a map with few places. Each place has its name and its cause. `box` holds them in each
 * period, so that nothing jumps.
 */
export function spotsOf(c: Context, land: Land, known: readonly Known[], now: number): Spot[] {
  const { space } = land
  const w = clamp(space * 0.34, 20, 84)
  const size = clamp(space * 0.074, 9.5, 16)
  const big = clamp(space * 0.24, 20, 50)
  const value = (s: Known) => s.air[now].pressure
  const causeOf = causes(c)
  return known.map((station) => {
    const [x, y0] = land.at.get(station.node)!
    const air = station.air[now]
    const others = known.filter((o) => near(land, o.node, station.node))
    const lowest = air.pressure < borders[1] && others.every((o) => value(o) >= value(station))
    const highest = air.pressure >= borders[0] && others.every((o) => value(o) <= value(station))
    const y = y0 - size * 0.9
    const name =
      space > 92 || lowest || air.weather === 3
        ? c.text.place(station.node.short, {
            width: Math.max(space * 0.78, 58),
            height: size * 2.3,
            max: size,
            min: 9,
            weight: 700,
            lines: 2,
          })
        : undefined
    const why = space > 128 ? station.air.map((a) => (a.weather > 1 ? causeOf(a) : '')) : []
    const lx = x - w * 0.62 - big * 0.36
    const wide = Math.max(name ? name.width + 24 : 0, ...why.map((t) => c.text.width(t, 11, 500)))
    const left = Math.min(lx - big * 0.34, x - wide / 2) - 3,
      right = Math.max(x + w * 0.56, x + wide / 2) + 3
    const top = y - w * 0.56
    const under = y + w * 0.55 + (name?.size ?? 0) * 0.9
    const low = name
      ? under + (name.lines.length - 1) * name.leading + (why.some(Boolean) ? 17 : 5)
      : y + w * 0.6
    return {
      station,
      air,
      ...{ x, y, w, name, nx: x, ny: under },
      cause: why[now] || undefined,
      fall: fallOf(station, now),
      letter: lowest ? 'L' : highest ? 'H' : '',
      ...{ big, lx, ly: y + big * 0.3 },
      box: { x: left, y: top, width: right - left, height: low - top },
    }
  })
}

const largeSign = (space: number) => clamp(space * 0.42, 19, 46)
/** The places of the signs on a map with many places, each as large as a storm. */
export const signBoxes = (land: Land, known: readonly Known[]) =>
  known.map(({ node }): Box => {
    const [x, y] = land.at.get(node)!
    const w = largeSign(land.space)
    return { x: x - w / 2, y: y - w / 2, width: w, height: w }
  })

/** The most letters L, causes and fronts on a map with many places. */
const mostLetters = 5
const mostCauses = 8
const mostFronts = 6

/**
 * The signs of a map with many places. A storm has a large sign and a name, the strongest one first. The
 * name takes a free side of the sign. All other places have a small sign.
 */
export function manySpotsOf(
  c: Context,
  land: Land,
  known: readonly Known[],
  now: number,
  busy: readonly Box[],
  high: number,
): Spot[] {
  const { space } = land
  const size = clamp(space * 0.135, 10, 14)
  const big = clamp(space * 0.28, 17, 30)
  const large = largeSign(space),
    small = clamp(space * 0.21, 10, 22)
  const causeOf = causes(c)
  const spots = known.map((station): Spot => {
    const [x, y] = land.at.get(station.node)!
    const air = station.air[now]
    const w = air.weather === 3 ? large : small
    return {
      station,
      air,
      ...{ x, y, w, nx: x, ny: y },
      letter: '',
      ...{ big, lx: x - w * 0.62 - big * 0.3, ly: y + big * 0.32 },
      box: { x: x - w * 0.55, y: y - w * 0.5, width: w * 1.1, height: w },
    }
  })
  const storms = spots.filter((s) => s.air.weather === 3).sort((a, b) => a.air.pressure - b.air.pressure)
  // A front goes to the places where the pressure falls most. A new storm is more news than an old one.
  const falls = known
    .flatMap((s, i) => ({
      spot: spots[i],
      fall: fallOf(s, now) ?? 0,
      old: s.air[now].weather === 3 ? 1 : 0,
    }))
    .filter((x) => x.fall)
    .sort((a, b) => a.old - b.old || b.fall - a.fall)
    .slice(0, mostFronts)
  for (const { spot, fall } of falls) spot.fall = fall
  // All that has a place, and the spot that it belongs to.
  const taken: { box: Box; own?: Spot }[] = [
    ...busy.map((box) => ({ box })),
    ...spots.map((own) => ({ box: own.box, own })),
  ]
  let letters = 0,
    whys = 0
  for (const s of storms) {
    if (letters === mostLetters) break
    const lowest = spots.every(
      (o) => o.air.pressure >= s.air.pressure || !near(land, o.station.node, s.station.node),
    )
    const letter = { x: s.lx - big * 0.32, y: s.ly - big * 0.75, width: big * 0.64, height: big * 0.8 }
    if (!lowest || taken.some((t) => t.own !== s && overlap(letter, t.box, 1))) continue
    s.letter = 'L'
    letters++
    taken.push({ box: letter })
    s.box = union(s.box, letter)
  }
  for (const s of new Set([...falls.map((x) => x.spot), ...storms])) {
    const others = taken
      .filter(({ box, own }) => own !== s && Math.abs(box.x - s.x) < 320 && Math.abs(box.y - s.y) < 120)
      .map((t) => t.box)
    // In a small picture, the names need the space of the causes.
    const cause = space > 64 && whys < mostCauses && s.air.weather === 3 ? causeOf(s.air) : undefined
    const found =
      place(c, s, size, others, cause, high) ?? (cause && place(c, s, size, others, undefined, high))
    if (!found) continue
    const { text, ...name } = found
    Object.assign(s, name)
    if (found.cause) whys++
    taken.push({ box: text })
    s.box = union(s.box, text)
  }
  return spots
}
const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}

/** A free place for the name of a storm: below, above, or at one side of its sign. */
function place(
  c: Context,
  s: Spot,
  size: number,
  others: readonly Box[],
  cause: string | undefined,
  high: number,
) {
  for (const width of [size * 14, size * 7.5]) {
    const name = c.text.fit(s.station.node.short, {
      ...{ width, height: size * 2.3, max: size, min: size, weight: 700, lines: width > size * 8 ? 1 : 2 },
    })
    if (!name) continue
    // The point with the colour of the domain stands before the name.
    const wide = Math.max(name.width + 18, cause ? c.text.width(cause, 11, 500) : 0),
      tall = name.height + (cause ? 12 : 0)
    const side = s.w * 0.55 + wide / 2 + 3
    for (const [dx, y] of [
      [0, s.y + s.w * 0.52],
      [side, s.y - tall / 2],
      [-side, s.y - tall / 2],
      [0, s.y - s.w * 0.52 - tall],
      [wide * 0.3, s.y + s.w * 0.52],
      [-wide * 0.3, s.y + s.w * 0.52],
      [wide * 0.3, s.y - s.w * 0.52 - tall],
      [-wide * 0.3, s.y - s.w * 0.52 - tall],
    ]) {
      if (s.letter && dx === -side) continue
      const text = { x: s.x + dx - wide / 2, y, width: wide, height: tall }
      if (text.x < 2 || text.x + wide > c.width - 2 || y < 2 || y + tall > high - 4) continue
      if (others.some((b) => overlap(text, b, 2))) continue
      return { name, cause, nx: s.x + dx + 5, ny: y + name.size * 0.86, text }
    }
  }
  return undefined
}
