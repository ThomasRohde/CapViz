import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { g, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { alive } from './alive.js'
import { bars, cellar, glow, outline, shutter } from './tenants-art.js'
import type { Tones } from './tenants-art.js'
import type { Rooms, Window } from './tenants-floors.js'
import type { Tenant } from './tenants-homes.js'
import type { Names } from './tenants-names.js'
import { large, roomOf, sideOf, smallest, weightOf } from './tenants-plan.js'
import type { Block, Plan, Plot } from './tenants-plan.js'
import { count } from './view.js'
import type { Context } from './view.js'

/** A name for a floor. A long one is a little smaller, and only then it gets a shorter form. */
function nameIn(c: Context, p: Plan, names: Names, name: string, room: number, weight: number) {
  const min = Math.min(p.text, Math.max(smallest, c.text.floor))
  if (p.floor > large) {
    const two = { width: room, height: p.floor * 0.6, max: p.text, min, weight, lines: 2 }
    const fit = c.text.fit(name, two)
    if (fit) return fit
  }
  const best = Math.floor((p.text * room * 10) / c.text.width(name, p.text, weight)) / 10
  const size = clamp(best, min, p.text)
  const line = names.in(name, size, room, weight)
  return { lines: [line], size, leading: size, width: c.text.width(line, size, weight), height: size }
}

/** The colour of a street and of its houses. At night, a colour of the theme is dark, and an own colour stays. */
const signOf = (c: Context, node: Node) => {
  const hue = c.color(node)
  return c.theme.dark && !c.given(hue) ? c.tint(hue, 0.46) : hue
}

/** The colour of a wall. Two houses next to each other have two tones, but not when the model gives the colour. */
function wallOf(c: Context, node: Node, odd: boolean, quiet: boolean) {
  const own = signOf(c, node)
  if (quiet) return c.tint(own, 0.74)
  return odd && !c.given(own) ? mix(own, c.theme.dark ? c.ground : c.ink, 0.14) : own
}

/** What all houses have in common. */
export interface Town {
  c: Context
  t: Tones
  plan: Plan
  names: Names
  /** The largest number of systems that do the same part. */
  most: number
  /** The system that the reader chose. */
  chosen?: Tenant
}
/** What all floors of one house have in common. */
interface Walls extends Town {
  x: number
  width: number
  wall: string
  rooms: Rooms
}

/** The house of one capability: the walls, a window for each flat, and the number of tenants in the roof. */
export function drawHouse(town: Town, plot: Plot, rooms: Rooms, ground: number, odd: boolean): Mark {
  const { c, t, plan: p } = town
  const { house, x, named } = plot
  const width = plot.width - 1
  const { quiet } = rooms
  const wall = wallOf(c, house.node, odd, quiet)
  const walls = { ...town, x, width, wall, rooms }
  const eaves = ground - p.base - named * p.floor - (house.floors - named) * p.thin
  const lines = outline(house.node.domain.tone, x, ground, width, eaves, p.roof)
  const light = mix(wall, '#FFFFFF', c.theme.dark ? 0.35 : 0.62)
  const bold = { 'text-anchor': 'middle', 'font-weight': 700, fill: quiet ? c.quiet : c.on(wall) }
  const middle = x + width / 2
  const marks: Child[] = [
    path(lines.house, { fill: wall, stroke: c.rim(wall), 'data-mark': 1 }),
    !quiet &&
      path(lines.trim, { fill: 'none', stroke: light, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }),
    c.label(middle, eaves - p.roof * 0.26, String(house.floors), Math.min(p.roof * 0.62, 22), bold),
  ]
  let low = ground - p.base
  let floor = 0
  for (const window of rooms.full) {
    marks.push(drawWindow(walls, window, low, floor))
    low -= window.tenants.length * p.floor
    floor += window.tenants.length
  }
  for (const window of rooms.thin) {
    marks.push(drawThin(walls, window, low))
    low -= window.tenants.length * p.thin
  }
  const side = sideOf(plot.width)
  const { vacant, parts } = house
  if (!quiet && vacant.length && parts.length > 1)
    marks.push(cellar(vacant.length, x + side, width - 2 * side, ground, p.base, t.cellar))
  const box = boxOf(plot, ground, ground - eaves + p.roof)
  return c.cap(house.node, box, {}, ...marks, nameOf(c, p, plot, ground, quiet))
}

/** The colour of a window. After a choice, only the systems that do its work stay yellow. */
function paneOf({ c, t, wall, most, chosen, rooms }: Walls, { same, lit }: Window) {
  const calm = !!chosen && !lit
  const pane = rooms.quiet
    ? c.tint(wall, 0.55)
    : lit
      ? glow(t, chosen ? 2 : same, chosen ? 2 : most)
      : calm
        ? mix(t.pane, wall, 0.25)
        : t.pane
  return { calm, pane }
}

/** A system that a reader can choose with a click. */
const choice = (t: Tenant, on = false) => ({
  'data-set': t.listed ? 'system=' + (on ? '' : t.item.id) : null,
})

/** The thin floors of tenants without room for their names. The colours are the same as on the other floors. */
function drawThin(walls: Walls, window: Window, low: number): Child[] {
  const { t, plan: p, x, width, rooms } = walls
  const { calm, pane } = paneOf(walls, window)
  const side = sideOf(width + 1)
  return window.tenants.map((tenant, i) => {
    const last = i === window.tenants.length - 1
    return rect(
      x + side,
      low - (i + 1) * p.thin + (last ? 1.2 : 0),
      width - 2 * side,
      p.thin - (last ? 1.2 : 0),
      {
        fill: tenant.leaves && !calm && !rooms.quiet ? t.shutter : pane,
        ...choice(tenant),
      },
    )
  })
}

/**
 * One window with the names of the tenants that share it. `low` is the lower edge of its first floor, and
 * `from` the number of that floor. A window of one tenant can go through two or more houses.
 */
function drawWindow(walls: Walls, window: Window, low: number, from: number): Child[] {
  const { c, t, plan: p, x, width, wall, names, chosen, rooms } = walls
  const { quiet } = rooms
  const { tenants, lit } = window
  const { calm, pane } = paneOf(walls, window)
  const ink = quiet ? c.tint(c.quiet, 0.3) : lit ? t.litInk : t.paneInk
  const side = sideOf(width + 1)
  const long = rooms.long.get(from)
  const left = long?.left ? x - 1 : x + side
  const right = long?.right ? x + width : x + width - side
  const height = tenants.length * p.floor
  const inset = tenants.length > 1 ? 1.5 : 0
  const post = mix(pane, wall, 0.5)
  return [
    rect(left, low - height + 1, right - left, height - 2, { fill: pane }),
    p.floor > large && bars(left, low - height + 1, right - left, tenants.length, p.floor, post),
    tenants.map((tenant, i) => {
      const top = low - (i + 1) * p.floor
      const on = tenant === chosen
      const closed = tenant.leaves && !calm && !quiet && !on
      const weight = on ? 700 : weightOf(tenant)
      const room = (long?.room ?? roomOf(width + 1)) - (closed ? inset : 0)
      const name = nameIn(c, p, names, tenant.name, room, weight)
      // On a high floor, the bars of the window are above the name.
      const line = top + p.floor * (p.floor > large ? 0.68 : 0.5)
      const middle = long?.middle ?? x + width / 2
      const box = {
        x: left + inset,
        y: top + 1 + inset,
        width: right - left - 2 * inset,
        height: p.floor - 2 - 2 * inset,
      }
      const text = {
        'text-anchor': 'middle',
        'font-weight': weight,
        fill: on ? t.chosenInk : closed ? c.on(t.shutter) : ink,
        // The name of a long floor can stand in front of another house. The pointer must find that house.
        'pointer-events': long ? 'none' : null,
      }
      return g(
        choice(tenant, on),
        rect(
          on ? Math.min(left, x) : x,
          top,
          on ? Math.max(right, x + width) - Math.min(left, x) : width,
          p.floor,
          {
            fill: on ? t.chosen : wall,
            'fill-opacity': on ? null : 0,
          },
        ),
        closed && shutter(t, box, { ...name, middle }, line),
        // The wall between two houses stops at the name.
        long?.left &&
          Math.abs(x - 0.5 - middle) > name.width / 2 + 2 &&
          rect(x - 1, top + 1, 1, p.floor - 2, {
            fill: on ? mix(t.chosen, t.chosenInk, 0.35) : closed ? t.slat : post,
          }),
        (!long || long.last) &&
          (name.lines.length > 1
            ? c.block(middle, line, name, text)
            : c.label(middle, line + name.size * 0.35, name.lines[0], name.size, text)),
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

/** A plot without a house: no known system does this work. Its sign has the colour of a problem. */
export function drawPlot(c: Context, p: Plan, plot: Plot, ground: number, faded: boolean): Mark {
  const { house, x, width } = plot
  const w = width - 1
  const middle = x + w / 2
  const size = Math.min(p.text, 15)
  // All signs have the same words, so the narrowest plot decides.
  const narrow = Math.min(...p.rows.flatMap((r) => r.blocks.map((b) => b.plots[0].width))) - 1
  const text = ['No system', 'Empty', 'None'].find((s) => c.text.width(s, size, 700) < narrow - 8) ?? '0'
  const board = { width: Math.min(w - 4, c.text.width(text, size, 700) + 12), height: size * 1.7 }
  const y = ground - p.base - size * 1.1 - board.height
  const fill = faded ? c.tint(c.quiet, 0.72) : c.plate(c.theme.alert)
  const legs = [-0.32, 0.32].map(
    (at) => 'M' + n(middle + at * board.width) + ' ' + n(ground) + 'V' + n(y + board.height),
  )
  return c.cap(
    house.node,
    boxOf(plot, ground, p.base + size * 1.1 + board.height),
    {},
    path(legs.join(''), { stroke: fill, 'stroke-width': 2, fill: 'none' }),
    rect(middle - board.width / 2, y, board.width, board.height, { rx: 1.5, fill }),
    c.label(middle, y + board.height / 2 + size * 0.35, text, size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: faded ? c.quiet : c.on(fill),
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
  const fill = c.plate(signOf(c, domain))
  const box = { x, y, width, height: p.street }
  const marks = [
    rect(x, y, width, p.street, { fill, stroke: c.rim(fill), 'data-mark': 1 }),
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
