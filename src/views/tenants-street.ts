import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { g, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { alive } from './alive.js'
import { bars, cellar, outline, shutter } from './tenants-art.js'
import type { Tones } from './tenants-art.js'
import type { Flat, Tenant } from './tenants-homes.js'
import { large, roomOf, sideOf, smallest, weightOf } from './tenants-plan.js'
import type { Block, Plan, Plot } from './tenants-plan.js'
import { count } from './view.js'
import type { Context } from './view.js'

/** A name for a floor. A long one is a little smaller, and gets an ellipsis only when that does not help. */
function nameIn(c: Context, p: Plan, name: string, room: number, weight: number) {
  const min = Math.min(p.text, Math.max(smallest, c.text.floor))
  if (p.floor > large)
    return c.text.place(name, { width: room, height: p.floor * 0.6, max: p.text, min, weight, lines: 2 })
  const best = Math.floor((p.text * room * 10) / c.text.width(name, p.text, weight)) / 10
  const size = clamp(best, min, p.text)
  const line = c.text.cut(name, size, room, weight)
  return { lines: [line], size, leading: size, width: c.text.width(line, size, weight), height: size }
}

/** The colour of a wall. Two houses next to each other have two tones. At night, the walls are dark. */
function wallOf(c: Context, node: Node, odd: boolean, quiet: boolean) {
  const own = c.theme.dark ? c.tint(c.color(node), 0.46) : c.color(node)
  if (quiet) return c.tint(own, 0.74)
  return odd ? mix(own, c.theme.dark ? c.ground : c.ink, 0.14) : own
}

/**
 * The flats with a name on each floor, and the thin ones above them. The system that the reader chose always
 * has a name.
 */
function floorsOf({ house, named }: Plot, chosen: Tenant | undefined): [Flat[], Flat[]] {
  const { flats } = house
  const all = flats.flatMap((f) => f.tenants)
  const kept = new Set(all.slice(0, named))
  if (chosen && all.includes(chosen) && !kept.has(chosen)) {
    kept.delete(all[named - 1])
    kept.add(chosen)
  }
  const part = (test: (t: Tenant) => boolean) =>
    flats.map((f) => ({ ...f, tenants: f.tenants.filter(test) })).filter((f) => f.tenants.length)
  return [part((t) => kept.has(t)), part((t) => !kept.has(t))]
}

/** What all floors of one house have in common. */
interface Walls {
  c: Context
  t: Tones
  p: Plan
  x: number
  width: number
  wall: string
  /** The system that the reader chose, and true for a house where it does not live. */
  chosen?: Tenant
  quiet: boolean
}

/** The house of one capability: the walls, a window for each flat, and the number of tenants in the roof. */
export function drawHouse(
  c: Context,
  t: Tones,
  p: Plan,
  plot: Plot,
  ground: number,
  odd: boolean,
  chosen: Tenant | undefined,
): Mark {
  const { house, x, named } = plot
  const width = plot.width - 1
  const quiet = !!chosen && !house.flats.some((f) => f.tenants.includes(chosen))
  const wall = wallOf(c, house.node, odd, quiet)
  const walls = { c, t, p, x, width, wall, chosen, quiet }
  const eaves = ground - p.base - named * p.floor - (house.floors - named) * p.thin
  const lines = outline(house.node.domain.tone, x, ground, width, eaves, p.roof)
  const light = mix(wall, '#FFFFFF', c.theme.dark ? 0.35 : 0.62)
  const bold = { 'text-anchor': 'middle', 'font-weight': 700, fill: quiet ? c.quiet : c.on(wall) }
  const middle = x + width / 2
  const marks: Child[] = [
    path(lines.house, { fill: wall, 'data-mark': 1 }),
    !quiet &&
      path(lines.trim, { fill: 'none', stroke: light, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }),
    c.label(middle, eaves - p.roof * 0.26, String(house.floors), Math.min(p.roof * 0.62, 22), bold),
  ]
  let low = ground - p.base
  const [full, thin] = floorsOf(plot, chosen)
  for (const flat of full) {
    marks.push(drawFlat(walls, flat, low))
    low -= flat.tenants.length * p.floor
  }
  for (const flat of thin) {
    marks.push(drawThin(walls, flat, low))
    low -= flat.tenants.length * p.thin
  }
  const side = sideOf(plot.width)
  const { vacant, parts } = house
  if (!quiet && vacant.length && parts.length > 1)
    marks.push(cellar(vacant.length, x + side, width - 2 * side, ground, p.base, t.cellar))
  const box = boxOf(plot, ground, ground - eaves + p.roof)
  return c.cap(house.node, box, {}, ...marks, nameOf(c, p, plot, ground, quiet))
}

/** The colour of a window. After a choice, only the flat of the chosen system stays yellow: who does its work? */
function paneOf({ c, t, wall, chosen, quiet }: Walls, { tenants, shared }: Flat) {
  const lit = shared && (!chosen || tenants.includes(chosen))
  const calm = !!chosen && !lit
  const pane = quiet ? c.tint(wall, 0.55) : lit ? t.lit : calm ? mix(t.pane, wall, 0.25) : t.pane
  return { lit, calm, pane }
}

/** A system that a reader can choose with a click. */
const choice = (t: Tenant, on = false) => ({
  'data-set': t.listed ? 'system=' + (on ? '' : t.item.id) : null,
})

/** The thin floors of tenants without room for their names. The colours are the same as on the other floors. */
function drawThin(walls: Walls, flat: Flat, low: number): Child[] {
  const { t, p, x, width, quiet } = walls
  const { calm, pane } = paneOf(walls, flat)
  const side = sideOf(width + 1)
  return flat.tenants.map((tenant, i) => {
    const last = i === flat.tenants.length - 1
    return rect(
      x + side,
      low - (i + 1) * p.thin + (last ? 1.2 : 0),
      width - 2 * side,
      p.thin - (last ? 1.2 : 0),
      {
        fill: tenant.leaves && !calm && !quiet ? t.shutter : pane,
        ...choice(tenant),
      },
    )
  })
}

/** One window with the names of the tenants that share it. `low` is the lower edge of its first floor. */
function drawFlat(walls: Walls, flat: Flat, low: number): Child[] {
  const { c, t, p, x, width, wall, chosen, quiet } = walls
  const { tenants } = flat
  const { lit, calm, pane } = paneOf(walls, flat)
  const ink = quiet ? c.tint(c.quiet, 0.3) : lit ? t.litInk : t.paneInk
  const side = sideOf(width + 1)
  const inside = width - 2 * side
  const height = tenants.length * p.floor
  const inset = tenants.length > 1 ? 1.5 : 0
  return [
    rect(x + side, low - height + 1, inside, height - 2, { fill: pane }),
    p.floor > large &&
      bars(x + side, low - height + 1, inside, tenants.length, p.floor, mix(pane, wall, 0.5)),
    tenants.map((tenant, i) => {
      const top = low - (i + 1) * p.floor
      const on = tenant === chosen
      const closed = tenant.leaves && !calm && !quiet && !on
      const weight = on ? 700 : weightOf(tenant)
      const name = nameIn(c, p, tenant.name, roomOf(width + 1) - (closed ? inset : 0), weight)
      // On a high floor, the bars of the window are above the name.
      const line = top + p.floor * (p.floor > large ? 0.68 : 0.5)
      const box = {
        x: x + side + inset,
        y: top + 1 + inset,
        width: inside - 2 * inset,
        height: p.floor - 2 - 2 * inset,
      }
      const text = {
        'text-anchor': 'middle',
        'font-weight': weight,
        fill: on ? t.chosenInk : closed ? c.on(t.shutter) : ink,
      }
      const middle = x + width / 2
      return g(
        choice(tenant, on),
        rect(x, top, width, p.floor, on ? { fill: t.chosen } : { fill: wall, 'fill-opacity': 0 }),
        closed && shutter(t, box, name, line),
        name.lines.length > 1
          ? c.block(middle, line, name, text)
          : c.label(middle, line + name.size * 0.35, name.lines[0], name.size, text),
      )
    }),
  ]
}

const boxOf = (plot: Plot, ground: number, height: number): Box => ({
  x: plot.x,
  y: ground - height,
  width: plot.width - 1,
  height,
})

const nameOf = (c: Context, p: Plan, plot: Plot, ground: number, quiet: boolean) =>
  c.lines(
    plot.x + (plot.width - 1) / 2,
    ground + p.name * 1.12,
    plot.name.lines,
    plot.name.size,
    plot.name.leading,
    { 'text-anchor': 'middle', 'font-weight': 600, fill: quiet ? c.tint(c.quiet, 0.2) : c.ink },
  )

/** A plot without a house: no known system does this work. */
export function drawPlot(c: Context, p: Plan, plot: Plot, ground: number, faded: boolean): Mark {
  const { house, x, width } = plot
  const w = width - 1
  const middle = x + w / 2
  const size = Math.min(p.text, 15)
  const text = ['No system', 'Empty', 'None'].find((s) => c.text.width(s, size, 600) < w - 10) ?? '0'
  const board = { width: Math.min(w - 4, c.text.width(text, size, 600) + 10), height: size * 1.6 }
  const y = ground - p.base - size * 1.1 - board.height
  const line = faded ? c.tint(c.quiet, 0.5) : c.quiet
  return c.cap(
    house.node,
    boxOf(plot, ground, p.base + size * 1.1 + board.height),
    {},
    path('M' + n(middle) + ' ' + n(ground) + 'V' + n(y + board.height), {
      stroke: line,
      'stroke-width': 2,
      fill: 'none',
    }),
    rect(middle - board.width / 2, y, board.width, board.height, {
      rx: 1.5,
      fill: c.ground,
      stroke: line,
      'stroke-width': 1.3,
    }),
    c.label(middle, y + board.height / 2 + size * 0.35, text, size, {
      'text-anchor': 'middle',
      'font-weight': 600,
      fill: faded ? c.tint(c.quiet, 0.2) : c.ink,
    }),
    rect(x, ground - 4, w, 4, { fill: c.tint(c.color(house.node), 0.62), 'data-mark': 1 }),
    nameOf(c, p, plot, ground, faded),
  )
}

/** The street in front of the houses, with its name. */
export function drawStreet(c: Context, p: Plan, block: Block, y: number): Child {
  const { x, domain } = block
  const width = block.width - 1
  if (!domain) return rect(x, y, width, p.street, { fill: c.tint(c.quiet, 0.55) })
  const fill = c.plate(c.theme.dark ? c.tint(c.color(domain), 0.46) : c.color(domain))
  const box = { x, y, width, height: p.street }
  const marks = [
    rect(x, y, width, p.street, { fill, 'data-mark': 1 }),
    c.label(x + 7, y + p.street / 2 + p.sign * 0.35, c.title(domain, p.sign, width - 12, 700), p.sign, {
      'font-weight': 700,
      fill: c.on(fill),
    }),
  ]
  return c.cap(domain, box, { 'data-group': 1 }, ...marks)
}

/** Flat clouds in the free sky of a row. A row without free sky has none. */
export function drawSky(c: Context, plan: Plan): Mark[] {
  const fill = mix(
    c.ground,
    c.theme.dark ? '#FFFFFF' : c.theme.name === 'print' ? '#8FA6AE' : '#FFFFFF',
    c.theme.dark ? 0.06 : c.theme.name === 'print' ? 0.12 : 0.62,
  )
  return plan.rows.flatMap(({ sky }, i) => {
    const free = sky.to - sky.from
    if (free < 46) return []
    const h = Math.min(26, free * 0.3)
    return [0.16, 0.71].map((at, k) => {
      const wide = h * (k ? 5.4 : 7)
      const x = ((at + i * 0.23) % 0.86) * c.width
      const y = sky.from + free * (k ? 0.62 : 0.34)
      // Two bars with round ends, one a little higher and shorter.
      return g(
        alive('drift', { time: 40 + 14 * k + 6 * i, by: 16 }),
        rect(x, y, Math.min(wide, c.width - x), h / 2, { rx: h / 4, fill }),
        rect(x + wide * 0.2, y - h * 0.42, wide * 0.42, h * 0.7, { rx: h * 0.35, fill }),
      )
    })
  })
}

/** The systems with the most houses, in one line above the roofs. */
export function drawBoard(
  c: Context,
  t: Tones,
  tenants: readonly Tenant[],
  chosen: Tenant | undefined,
  size: number,
): Mark[] {
  let x = 0
  const y = size * 1.5
  const title = 'Largest tenants: '
  const out: Mark[] = [c.label(0, y, title, size, { fill: c.quiet, 'font-weight': 500 })]
  x = c.text.width(title, size, 500) + 8
  for (const tenant of tenants) {
    const label = tenant.name + ', ' + count(tenant.homes, 'house')
    const w = c.text.width(label, size, 600) + 16
    if (x + w > c.width) break
    const on = tenant === chosen
    out.push(
      g(
        { 'data-set': 'system=' + (on ? '' : tenant.item.id) },
        rect(x, y - size * 1.08, w, size * 1.6, { rx: 2, fill: on ? t.chosen : c.tint(c.quiet, 0.86) }),
        c.label(x + 8, y, label, size, { 'font-weight': 600, fill: on ? t.chosenInk : c.ink }),
      ),
    )
    x += w + 8
  }
  return out
}
