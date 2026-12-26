import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import { luminance, readable } from '../scene/color.js'
import type { Scene } from '../scene/frame.js'
import { clamp, shared } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { circle, g, h, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { formsOf } from './filter-forms.js'
import type { Form } from './filter-forms.js'

/** The capability of the picture that shows each one of these: itself, or the closed group that holds it. */
function holders(
  ids: readonly string[],
  scene: Scene,
): { on: Map<Node, number>; own: Set<Node>; hidden: number } {
  const { atlas, places } = scene
  const drawn = atlas.memo('filter drawn ' + scene.view.id, () => new WeakMap<Scene, Set<string>>())
  let shown = drawn.get(scene)
  if (!shown) {
    // A view of groups gives the shape of a group without a place, when the domain has no groups.
    shown = new Set(places.keys())
    const visit = (mark: Mark) => {
      if (mark.attrs['data-cap'] !== undefined) shown!.add(String(mark.attrs['data-cap']))
      for (const c of mark.children) if (typeof c !== 'string') visit(c)
    }
    scene.marks.forEach(visit)
    drawn.set(scene, shown)
  }
  // An open group shows its own capabilities. One that is not among them is not in the picture.
  const open = new Set<Node>()
  for (const id of shown) for (let n = atlas.find(id)?.parent; n; n = n.parent) open.add(n)
  const on = new Map<Node, number>()
  const own = new Set<Node>()
  let hidden = 0
  for (const id of new Set(ids)) {
    let node: Node | undefined | null = atlas.visible(id)
    while (node && !shown.has(node.id)) node = node.parent
    if (!node || (node.id !== id && open.has(node))) {
      hidden++
      continue
    }
    on.set(node, (on.get(node) ?? 0) + 1)
    if (node.id === id) own.add(node)
  }
  return { on, own, hidden }
}

/**
 * How many of these capabilities the picture does not show. Some views draw only a part of the model, such as the
 * stations of some journeys, so tell it beside the marks: `9 of 21 are not in this picture`.
 */
export const hidden = (ids: readonly string[], scene: Scene): number => holders(ids, scene).hidden

/**
 * The largest number at a ring: how many of these capabilities are in one closed box. 1: each ring is around one of them
 * and has no number. 0: there is no ring.
 */
export const ringed = (ids: readonly string[], scene: Scene): number =>
  Math.max(0, ...holders(ids, scene).on.values())

const geometry = ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd']
const middle = (b: Box) => [b.x + b.width / 2, b.y + b.height / 2] as const

/** A line around a place, or around the shape itself. */
interface Ring {
  /** The space that it takes. */
  box: Box
  draw: (color: string, width: number) => Mark
  /** True for a name on the paper: the outer line is not necessary, and it would hide other names. */
  bare?: boolean
  /** The box is around a circle. */
  round?: boolean
}

/** A box with a small space on each side, but not more than half of the space to its neighbour. */
function roomy(b: Box, places: readonly Box[], wide: number): Box {
  const [right, bottom] = [b.x + b.width, b.y + b.height]
  // Left, right, top, bottom.
  const free = [Infinity, Infinity, Infinity, Infinity]
  const see = (side: number, gap: number) => {
    if (gap > -1 && gap < free[side]) free[side] = gap
  }
  for (const p of places) {
    const [r, l] = [p.x + p.width, p.y + p.height]
    if (p.y < bottom - 1 && l > b.y + 1) {
      see(0, b.x - r)
      see(1, p.x - right)
    }
    if (p.x < right - 1 && r > b.x + 1) {
      see(2, b.y - l)
      see(3, p.y - bottom)
    }
  }
  const [x0, x1, y0, y1] = free.map((gap) => clamp(gap / 2 - wide * 0.6, -wide * 0.4, wide))
  return { x: b.x - x0, y: b.y - y0, width: b.width + x0 + x1, height: b.height + y0 + y1 }
}

const over = (a: Box, b: Box) => shared(a, b) > 0
const grown = (b: Box, by: number): Box => ({
  x: b.x - by,
  y: b.y - by,
  width: b.width + 2 * by,
  height: b.height + 2 * by,
})
const within = (a: Box, b: Box) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height

/** A box that does not cut its own words. The second line of a name can stand below the place of a capability. */
function whole(b: Box, place: Box, texts: readonly Box[], places: readonly Box[]): Box {
  const bottom = b.y + b.height
  let end = bottom
  for (const t of texts) {
    const cut = t.y > b.y && t.y < bottom && t.y + t.height > end
    if (!cut || t.x < b.x - 2 || t.x + t.width > b.x + b.width + 2) continue
    // Words in the place of a neighbour are the name of that neighbour.
    const half = (t.width * t.height) / 2
    if (places.some((p) => p !== place && shared(p, t) > half && !within(place, p))) continue
    end = Math.min(t.y + t.height, bottom + t.height)
  }
  return end > bottom ? { ...b, height: end - b.y } : b
}

/** Whether the outer line of a ring stands on some words. */
function hides({ box, round }: Ring, t: Box, wide: number): boolean {
  if (!over(t, grown(box, wide * 0.3))) return false
  if (!round) return !within(t, grown(box, -wide))
  const [x, y] = middle(box)
  const [dx, dy] = [Math.max(0, t.x - x, x - t.x - t.width), Math.max(0, t.y - y, y - t.y - t.height)]
  const far = Math.hypot(Math.max(x - t.x, t.x + t.width - x), Math.max(y - t.y, t.y + t.height - y))
  return Math.hypot(dx, dy) < box.width / 2 + wide * 0.3 && far > box.width / 2 - wide
}

const boxRing = (box: Box, wide: number, bare = false): Ring => ({
  box,
  bare,
  draw: (stroke, width) =>
    rect(box.x, box.y, box.width, box.height, {
      rx: 2 + wide,
      fill: 'none',
      stroke,
      'stroke-width': width,
    }),
})
function circleRing(form: Form, places: readonly Box[], wide: number): Ring {
  const [x, y] = middle(form.box)
  // The line around a very small dot is larger than the dot, when its neighbours permit it.
  const near = Math.min(
    ...places
      .map((p) => Math.hypot(middle(p)[0] - x, middle(p)[1] - y))
      .filter((d) => d > form.box.width / 2),
  )
  const r = Math.max(form.box.width / 2 + wide * 0.8, Math.min(2.4 * wide, near / 2))
  return {
    box: { x: x - r, y: y - r, width: 2 * r, height: 2 * r },
    round: true,
    draw: (stroke, width) => circle(x, y, r, { fill: 'none', stroke, 'stroke-width': width }),
  }
}
function ringOf(
  form: Form,
  place: Box | undefined,
  places: readonly Box[],
  texts: readonly Box[],
  wide: number,
): Ring {
  const { mark, transform, scale, box, area } = form
  // A small dot before a name, or a line through a wide row, is not the place that a person looks at.
  if (place && area < 0.2 * place.width * place.height) {
    const [small, large] = [Math.min(place.width, place.height), Math.max(place.width, place.height)]
    return large < 12 * wide && large < 1.6 * small
      ? circleRing(form, places, wide)
      : boxRing(whole(roomy(place, places, wide), place, texts, places), wide)
  }
  if (mark.tag === 'circle') return circleRing(form, places, wide)
  if (mark.tag === 'rect' && !/rotate|matrix/.test(transform))
    return boxRing(roomy(box, places, wide), wide)
  const shape = Object.fromEntries(
    geometry.filter((k) => mark.attrs[k] !== undefined).map((k) => [k, mark.attrs[k]]),
  )
  return {
    box: { x: box.x - wide / 2, y: box.y - wide / 2, width: box.width + wide, height: box.height + wide },
    draw: (stroke, width) =>
      h(mark.tag, {
        ...shape,
        ...(transform && { transform }),
        fill: 'none',
        stroke,
        'stroke-width': width / scale,
        'stroke-linejoin': 'round',
      }),
  }
}

/** The space in the picture that something uses, in squares, so that a question looks only at what is near. */
class Used {
  private readonly cells = new Map<number, { box: Box; weight: number }[]>()
  private keys(b: Box): number[] {
    const out: number[] = []
    for (let x = Math.floor(b.x / 48); x <= Math.floor((b.x + b.width) / 48); x++)
      for (let y = Math.floor(b.y / 48); y <= Math.floor((b.y + b.height) / 48); y++) out.push(x * 4096 + y)
    return out
  }
  add(box: Box, weight: number) {
    for (const k of this.keys(box)) {
      const cell = this.cells.get(k)
      if (cell) cell.push({ box, weight })
      else this.cells.set(k, [{ box, weight }])
    }
  }
  /** How much of what is there a box hides. */
  cost(b: Box): number {
    const seen = new Set<Box>()
    let total = 0
    for (const k of this.keys(b))
      for (const { box, weight } of this.cells.get(k) ?? [])
        if (!seen.has(box)) {
          seen.add(box)
          total += weight * shared(b, box)
        }
    return total
  }
}

/**
 * Marks on top of a picture for these capabilities, for the option `over` of `draw`. Each one gets a line around it, in
 * one colour that no view uses, with a second line outside it, so that it is visible on each fill. In a picture of a
 * higher level, a number tells how many of them are inside. A number without a free place, such as beside one of
 * twenty small dots, stays away. The marks are plain rectangles, circles, paths and texts, so they are also in an SVG,
 * a PNG and a slide. `hidden` counts the capabilities that a view does not show. `least` is the smallest size of a
 * number, because a slide makes a drawing smaller.
 */
export function marksOf(ids: readonly string[], _atlas: Atlas, least = 9): (scene: Scene) => Mark[] {
  return (scene) => {
    const { on, own } = holders(ids, scene)
    if (!on.size) return []
    const night = luminance(scene.ground) < 0.2
    const color = night ? '#FF5CAD' : '#D6006C'
    const edge = night ? '#0A141B' : '#FFFFFF'
    const k = clamp(Math.min(scene.width / 1440, scene.height / 900), 0.75, 2.5)
    const wide = 2.6 * k
    const names = new Set([...on.keys()].map((n) => n.id))
    const { shapes, words, texts } = formsOf(scene, (id) => names.has(id))
    const places = [...scene.places.values()]
    const rings: { ring: Ring; count?: number }[] = []
    for (const [node, inside] of on) {
      const place = scene.places.get(node.id)
      const all = shapes.get(node.id) ?? []
      const count = own.has(node) ? {} : { count: inside }
      if (!all.length) {
        const text = words.get(node.id)
        if (text && place) {
          const box = { x: place.x - wide, y: text.y, width: place.width + 2 * wide, height: text.height }
          rings.push({ ring: boxRing(box, wide, true), ...count })
        } else if (place)
          rings.push({
            ring: boxRing(whole(roomy(place, places, wide), place, texts, places), wide),
            ...count,
          })
        continue
      }
      const first = ringOf(all[0], place, places, texts, wide)
      rings.push({ ring: first, ...count })
      const done = [first.box]
      for (const form of all.slice(1)) {
        // The same row on another receipt has the same space around its shape and its words. Another kind of thing,
        // such as a crate for a fruit, has a different size, and then only the shape is certain.
        const [a, b] = [all[0].row, form.row]
        const same = Math.abs(a.width - b.width) < 0.1 * a.width && Math.abs(a.height - b.height) < 2
        const again =
          place && same ? { ...place, x: place.x + b.x - a.x, y: place.y + b.y - a.y } : undefined
        const ring = ringOf(form, again, places, texts, wide)
        const [x, y] = middle(ring.box)
        // Two shapes at one place are one thing with two parts.
        if (done.some((d) => x > d.x && x < d.x + d.width && y > d.y && y < d.y + d.height)) continue
        done.push(ring.box)
        rings.push({ ring })
      }
    }
    // An outer line must not hide a part of a word, so it is thin there. All of them come first, so that none hides
    // the line of a neighbour.
    const outer = (ring: Ring) => wide * (texts.some((t) => hides(ring, t, wide)) ? 1.4 : 2)
    return [
      ...rings.filter(({ ring }) => !ring.bare).map(({ ring }) => ring.draw(edge, outer(ring))),
      ...rings.map(({ ring }) => ring.draw(color, wide)),
      ...numbers(scene, rings, texts, { color, edge, k, least }),
    ]
  }
}

/** The numbers beside the lines. Each one goes to the place where it hides the least. */
function numbers(
  scene: Scene,
  rings: readonly { ring: Ring; count?: number }[],
  texts: readonly Box[],
  { color, edge, k, least }: { color: string; edge: string; k: number; least: number },
): Mark[] {
  const size = Math.max(least, 11 * k)
  const high = size * 1.35
  const used = new Used()
  const pills = new Used()
  texts.forEach((t) => used.add(t, 1.5))
  // A number can stand on the corner of a large place, but not on a small dot.
  const small = (b: Box) => b.width * b.height < 8 * high * high
  for (const { ring } of rings) if (small(ring.box)) used.add(ring.box, 0.8)
  for (const p of scene.places.values()) if (small(p)) used.add(p, 0.8)
  const top = Math.min(scene.figure.y, scene.height - high)
  return (
    rings
      // The line around a small dot already says that there is one.
      .flatMap(({ ring: { box }, count }) =>
        count === undefined || (count === 1 && small(box)) ? [] : [{ box, count }],
      )
      .sort((a, b) => b.count - a.count)
      .flatMap(({ box, count }) => {
        const text = String(count)
        const w = Math.max(high, text.length * size * 0.62 + size * 0.7)
        const [x, y] = middle(box)
        const [dx, dy] = [box.width / 2, box.height / 2]
        const [ox, oy] = [w * 0.42, high * 0.42]
        const spots = [
          [x + dx, y - dy],
          [x - dx, y - dy],
          [x + dx, y + dy],
          [x - dx, y + dy],
          [x + dx + ox, y],
          [x - dx - ox, y],
          [x, y - dy - oy],
          [x, y + dy + oy],
          [x + dx + ox, y - dy - oy / 2],
          [x - dx - ox, y - dy - oy / 2],
          [x + dx + ox, y + dy + oy / 2],
          [x - dx - ox, y + dy + oy / 2],
        ].map(([cx, cy]) => ({
          x: clamp(cx - w / 2, 0, Math.max(0, scene.width - w)),
          y: clamp(cy - high / 2, top, scene.height - high),
          width: w,
          height: high,
        }))
        const cost = spots.map((s, i) => used.cost(s) + 3 * pills.cost(s) + i * 0.015 * w * high)
        const spot = spots[cost.indexOf(Math.min(...cost))]
        if (pills.cost(spot) > 0.2 * w * high) return []
        pills.add(spot, 1)
        return [
          g(
            {},
            rect(spot.x, spot.y, w, high, {
              rx: high / 2,
              fill: color,
              stroke: edge,
              'stroke-width': 1.4 * k,
            }),
            h(
              'text',
              {
                x: spot.x + w / 2,
                y: spot.y + high / 2 + size * 0.35,
                'font-size': size,
                'font-weight': 700,
                'text-anchor': 'middle',
                fill: readable(color),
              },
              text,
            ),
          ),
        ]
      })
  )
}
