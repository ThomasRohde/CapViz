import { mix } from '../scene/color.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, range } from '../scene/geometry.js'
import type { FitOptions, Fitted } from '../scene/text.js'
import { alive } from './alive.js'
import { isWhole } from './chains-model.js'
import type { Repair } from './chains-model.js'
import { signOf } from './chains-plan.js'
import type { Deck, Hung, Plan } from './chains-plan.js'
import { disc, front, side } from './chains-steel.js'
import type { Tones } from './chains-steel.js'
import { count } from './view.js'
import type { Context } from './view.js'

/** A strength in percent. Only a link that has all of its strength gets 100. */
export const percent = (strength: number) =>
  (isWhole(strength) ? Math.round(strength * 100) : Math.min(99, Math.round(strength * 100))) + '%'

/** The sea and a ship, far away. They have no data. */
export function backdrop(c: Context, p: Plan, t: Tones): Child[] {
  const { hung } = p.decks[p.decks.length - 1]
  const low = hung[hung.length - 1].load
  const y = low.y + low.height * 0.42
  // The ship is in the free water on the right.
  const free = c.width - low.x - low.width
  const s = Math.min(low.height / 100, free / 172)
  const x = c.width - free / 2 - 75 * s
  return [
    rect(0, y, c.width, p.quay.y - y, { fill: t.sea }),
    // The ship is on the horizon, and its lower part is behind the line of the sea.
    g(
      alive('drift', { time: 60, by: 8 * s }),
      path(
        'M' +
          [x, y - 9 * s].map(n).join(' ') +
          'h' +
          n(150 * s) +
          'l' +
          n(-12 * s) +
          ' ' +
          n(9 * s) +
          'h' +
          n(-128 * s) +
          'Z',
        { fill: t.far },
      ),
      range(5).map((i) =>
        rect(x + (30 + i * 19) * s, y - (i % 2 ? 25 : 19) * s, 17 * s, (i % 2 ? 16 : 10) * s, {
          fill: t.far,
        }),
      ),
      path(
        'M' +
          n(x + 8 * s) +
          ' ' +
          n(y - 9 * s) +
          'v' +
          n(-24 * s) +
          'h' +
          n(15 * s) +
          'v' +
          n(24 * s) +
          'Z',
        {
          fill: t.far,
        },
      ),
    ),
  ]
}

/** The words on a beam. The first ones stand on a painted part above the chains that break first. */
export interface Signs {
  /** The words for the first chains, the longest ones first, and the number of the chains that break first. */
  first?: { texts: string[]; chains: number }
  /** The words for the last chain. */
  last?: string
  /** The words for the chains that have no room. */
  more?: string
}

/** The beam at the top, with one trolley for each chain. The words have the part above the trolleys. */
export function beamOf(c: Context, p: Plan, d: Deck, t: Tones, signs: Signs) {
  const { x, y, width, height } = d.beam
  const { size, high: sign } = signOf(c.text.floor)
  const lip = 5
  const marks: Child[] = [
    rect(x, y, width, height, { fill: t.iron.base }),
    rect(x, y, width, lip, { fill: t.iron.light }),
    rect(x, y + height - lip, width, lip, { fill: t.iron.light }),
    rect(x, y + lip, width, 3, { fill: t.iron.dark }),
  ]
  const w = Math.max(14, p.thick * 1.15)
  const top = y + lip + sign
  for (const { x: at, y: link } of d.hung)
    marks.push(
      rect(at - w * 1.35, top, w * 2.7, y + height + 12 - top, { rx: 4, fill: t.iron.dark }),
      ...[-1, 1].map((k) => circle(at + k * w * 0.78, y + height - lip - 5, 5, { fill: t.iron.light })),
      // The last part of the trolley goes through the first link.
      side({ x: at, top: y + height + p.thick * 0.4, bottom: link, half: p.half }, p.thick, {
        fill: t.iron.dark,
      }),
    )
  const base = y + lip + sign / 2 + size * 0.36
  const wideOf = (s: string) => c.text.width(s, size, 700)
  const bold = { 'font-weight': 700 }
  const from = d.hung[0].x - w * 1.35
  const dim = { ...bold, fill: c.on(t.iron.base) }
  // The words of the last chain start at its trolley, and the ones for more chains stand at the right end.
  const lastAt = d.hung[d.hung.length - 1].x - w * 1.35
  const word = signs.more ?? signs.last
  const end = word === undefined ? width - 8 : signs.more ? width - 10 - wideOf(word) - 16 : lastAt - 16
  if (signs.more) marks.push(c.label(width - 10, base, signs.more, size, { ...dim, 'text-anchor': 'end' }))
  else if (word && d.hung.length > 1) marks.push(c.label(lastAt, base, word, size, dim))
  if (signs.first && !signs.first.chains) marks.push(c.label(from, base, signs.first.texts[0], size, dim))
  else if (signs.first) {
    const last = d.hung[Math.min(signs.first.chains, d.hung.length) - 1]
    const across = last.x + w * 1.35 - from
    const { texts } = signs.first
    const text = texts.find((s) => wideOf(s) + 20 <= Math.min(Math.max(across, p.step), end - from))
    if (text) {
      // The painted part goes over all chains that break first, and it has room for its words.
      const long = Math.min(Math.max(across, wideOf(text) + 20), end - from)
      marks.push(
        rect(from, y + lip, long, sign, { fill: t.rust.base }),
        c.label(from + 10, base, text, size, { ...bold, fill: c.on(t.rust.base) }),
      )
    }
  }
  return marks
}

/** The hook below the last link, the rope, and the two slings that hold the load. */
export function ropes(p: Plan, h: Hung, end: number, facing: boolean, t: Tones): Child[] {
  const { x, load } = h
  const rope = { stroke: t.iron.base, 'stroke-width': 2.6, 'stroke-linecap': 'round' }
  const corner = load.width / 2 - 9
  // The hook is turned a quarter from the last link, as each link is.
  const hook = { x, top: end, bottom: end + p.thick * 1.15, half: p.thick * 0.575 }
  const thick = p.thick * (facing ? 0.75 : 0.5)
  const low = hook.bottom + thick
  const top = Math.max(low, load.y - p.sling)
  return [
    line(x, low, x, top, rope),
    line(x, top, x - corner, load.y + 2, rope),
    line(x, top, x + corner, load.y + 2, rope),
    (facing ? side : front)(hook, thick, { fill: t.iron.base }),
    top > low + 6 && circle(x, top, 5.5, { fill: t.iron.dark }),
  ]
}

/** A name in lines of almost the same length, so that no short word stands alone. */
function even(c: Context, name: string, o: FitOptions): Fitted {
  const fit = c.text.place(name, o)
  if (fit.cut || fit.lines.length < 2) return fit
  let best = fit
  for (let width = o.width - 6; width > o.width * 0.5; width -= 6) {
    const lines = c.text.wrap(name, fit.size, width, o.weight)
    if (lines.length > fit.lines.length || lines.some((l) => c.text.width(l, fit.size, o.weight) > width))
      break
    best = { ...fit, lines }
  }
  return best
}

const rail = 6
const smallOf = (c: Context) => Math.max(11, c.text.floor)
/** The room for a name on a load. */
const roomOn = (c: Context, { load }: Hung, max: number): FitOptions => ({
  width: load.width - 26,
  height: load.height - 2 * rail - smallOf(c) * 1.5 - 4,
  max,
  min: 11,
  weight: 700,
  lines: 4,
})

/** One size for the names of all loads. A very long name can be smaller than the others. */
export function sizeOf(c: Context, p: Plan): number {
  const all = p.decks.flatMap((d) => d.hung)
  const max = clamp(all[0].load.height / 5.4, 14, 25)
  const sizes = all.map((h) => c.text.place(h.chain.item.name, roomOn(c, h, max)).size)
  return Math.max(Math.min(...sizes), max * 0.8)
}

/** A container with the name of the goal. */
export function loadOf(c: Context, h: Hung, name: { set: string; size: number }, t: Tones): Mark {
  const { x, y, width, height } = h.load
  const m = t.crate
  const ribs = Math.max(4, Math.round((width - 20) / 11))
  const gap = (width - 20) / ribs
  const words = count(h.chain.links.length, 'link')
  const small = smallOf(c)
  const fit = even(c, h.chain.item.name, roomOn(c, h, name.size))
  const total = fit.height + small * 1.35
  const mid = y + height / 2 - total / 2 + fit.height / 2
  return g(
    { 'data-item': name.set + '/' + h.chain.item.id },
    rect(x, y, width, height, { rx: 2, fill: m.base }),
    range(ribs).map((i) =>
      rect(x + 10 + (i + 0.25) * gap, y + rail, gap * 0.5, height - 2 * rail, {
        fill: mix(m.base, m.dark, 0.3),
      }),
    ),
    rect(x, y, width, rail, { fill: m.light }),
    rect(x, y + height - rail, width, rail, { fill: m.dark }),
    [0, 1].flatMap((k) =>
      [0, 1].map((j) =>
        rect(x + k * (width - 11), y + j * (height - 9), 11, 9, { rx: 1.5, fill: t.iron.dark }),
      ),
    ),
    c.block(x + width / 2, mid, fit, { 'font-weight': 700, fill: '#FFFFFF' }),
    c.label(x + width / 2, mid + fit.height / 2 + small * 1.15, words, small, {
      'text-anchor': 'middle',
      fill: mix('#FFFFFF', m.base, 0.18),
    }),
  )
}

/** What the list on the wall of the quay says. */
export interface Board {
  title: string
  /** The words below the title, the longest ones first. */
  notes: string[]
  steps: { repair: Repair; done: boolean; text: string }[]
  end?: { title: string; note: string }
}

/** The quay below the loads. Its wall has the list of the best repairs. */
export function quayOf(c: Context, p: Plan, t: Tones, board: Board): Child[] {
  const { x, y, width, height } = p.quay
  const ink = c.on(t.quay)
  const soft = mix(ink, t.quay, 0.24)
  const { columns, width: w, height: h } = p.cells
  const place = (i: number) => ({ x: 14 + (i % columns) * w, y: y + 19 + Math.floor(i / columns) * h })
  const { size, small } = signOf(c.text.floor)
  const pair = (at: number, top: number, room: number, title: string, note: string) => [
    c.label(at, top + size, c.text.cut(title, size, room, 700), size, { 'font-weight': 700, fill: ink }),
    c.label(at, top + size + small * 1.44, c.text.cut(note, small, room), small, { fill: soft }),
  ]
  const note =
    board.notes.find((s) => c.text.width(s, small) <= w - 18) ?? board.notes[board.notes.length - 1]
  const cells: Child[] = [pair(place(0).x, place(0).y, w - 18, board.title, note)]
  board.steps.forEach(({ repair, done, text }, i) => {
    const b = place(i + 1)
    const r = 0.786 * size
    cells.push(
      g(
        { 'data-set': 'repairs=' + (done ? i : i + 1) },
        rect(b.x - 6, b.y - 4, w - 14, h - 6, {
          rx: 4,
          fill: done ? mix(t.quay, t.fresh.base, 0.4) : t.quay,
        }),
        disc(c, b.x + r, b.y + size * 0.64 + 7, r, String(i + 1), done ? t.fresh.base : numberFill(c)),
        g(
          { 'data-cap': repair.part.node.id },
          pair(
            b.x + 2 * r + 8,
            b.y,
            w - 2 * r - 26,
            c.title(repair.part.own, size, w - 2 * r - 26, 700),
            text,
          ),
        ),
      ),
    )
  })
  if (board.end) {
    const b = place(board.steps.length + 1)
    cells.push(pair(b.x, b.y, w - 18, board.end.title, board.end.note))
  }
  return [rect(x, y, width, height, { fill: t.quay }), rect(x, y, width, 7, { fill: t.quayTop }), ...cells]
}

/** The colour of the number of a repair. */
export const numberFill = (c: Context) => (c.theme.dark ? '#F2C14E' : '#F6C445')
