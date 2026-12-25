import { clamp, sum } from '../scene/geometry.js'
import { Storm, heap } from './jugglers-storm.js'
import type { Placed } from './jugglers-storm.js'
import type { Ball, Load, Loads } from './jugglers-load.js'

/** One juggler on the stage. */
export interface Place {
  load: Load
  x: number
  balls: Placed[]
  /** The height of the load above the lowest arc. */
  high: number
}

export interface Plan {
  places: Place[]
  /** The owners with less than the ones on the stage. They stand together in one group. */
  others: Load[]
  /** The middle of that group. */
  crowd: number
  /** The width of a storm, and the distance between two jugglers. */
  width: number
  pitch: number
  /** Where the first juggler starts, and where the last one ends. */
  start: number
  end: number
  /** The place without a juggler: its middle, its width and the balls on its floor. */
  empty?: { x: number; width: number; balls: Placed[]; high: number }
  /** The height of a juggler from the feet to the hands. */
  body: number
  /** The upper edge of the stage, and the lower edge of the lowest arc. */
  floor: number
  base: number
  /** The height of a load of one. */
  unit: number
  /** The radius of a ball with the size 1. */
  scale: number
}

export interface Wish {
  width: number
  /** The upper edge of the stage, and the highest place for a ball. */
  floor: number
  top: number
  /** The height shows the size, and not the number. */
  sized: boolean
  byName: boolean
  /** The least distance between two jugglers. */
  least: number
}

/** The load that gives the height of a storm. */
export const loadOf = (l: Load, sized: boolean) => (sized ? l.size : l.balls.length)

/** The part of a storm or a heap that is balls, and not air. */
const dense = 0.66

export function planOf(q: Loads, w: Wish): Plan {
  const { sized } = w
  const list = [...q.all].sort(
    (a, b) => loadOf(b, sized) - loadOf(a, sized) || b.size - a.size || a.item.index - b.item.index,
  )
  const { free } = q
  const most = Math.max(2, Math.floor((w.width * (free.length ? 0.83 : 1)) / w.least))
  const shown = list.length > most ? list.slice(0, most - 1) : list
  const others = list.slice(shown.length)
  const columns = shown.length + (others.length ? 1 : 0)
  if (w.byName) shown.sort((a, b) => a.item.name.localeCompare(b.item.name, 'en'))

  const largest = Math.max(...shown.map((l) => loadOf(l, sized)), 1e-9)
  const biggest = Math.max(1e-9, ...[...shown.flatMap((l) => l.balls), ...free].map((b) => b.area))
  const areaOf = (balls: readonly Ball[]) => Math.PI * sum(balls.map((b) => b.area))
  const heapArea = areaOf(free)
  /** The most area for a height of one. The fullest storm decides the scale for all. */
  const fullest = Math.max(
    1e-9,
    // One ball alone always has its place.
    ...shown
      .filter((l) => l.balls.length > 1)
      .map((l) => areaOf(l.balls) / Math.max(1e-9, loadOf(l, sized))),
  )

  /** The sizes when this part of the stage is for the balls on the floor. */
  const attempt = (part: number) => {
    const place = free.length ? w.width * part : 0
    const pitch = Math.min((w.width - place) / columns, 320)
    const width = Math.min(pitch * (pitch > 150 ? 0.88 : 0.84), 200)
    const body = clamp(width / 0.74, 52, (w.floor - w.top) * 0.29)
    const base = w.floor - body * 1.05 - width * 0.22
    const room = base - w.top
    const limits = [
      (width * 0.23) / Math.sqrt(biggest),
      Math.sqrt((room * width * dense) / largest / fullest),
    ]
    if (free.length)
      limits.push(
        Math.sqrt((place ** 2 * 0.85 * Math.min(0.3, (room * 0.6) / place) * 0.62 * dense) / heapArea),
      )
    return { place, pitch, width, body, base, room, scale: Math.min(...limits) }
  }
  let best = attempt(0.165)
  if (free.length)
    for (let part = 0.2; part <= 0.62; part += 0.03) {
      const next = attempt(part)
      // A wide place takes room from the jugglers, so it must give clearly larger balls.
      if (next.scale > best.scale * 1.02) best = next
    }

  const { place, pitch, width, body, base, room } = best
  const storms = new Map(shown.map((l) => [l, new Storm(l.balls, width)]))
  let { scale } = best
  for (let i = 0; i < 6; i++) {
    const over = Math.max(
      ...shown.map((l) => {
        const storm = storms.get(l)!
        // One ball is the least, also for a very small load.
        const high = Math.max((room * loadOf(l, sized)) / largest, 2.1 * scale * Math.sqrt(storm.largest))
        return storm.least(scale) / high
      }),
    )
    if (over <= 1) break
    scale *= Math.max(0.6, 0.99 / Math.sqrt(over))
  }
  // A few balls do not need the full height of the stage.
  const need = Math.max(
    ...shown.map((l) => storms.get(l)!.least(scale) / Math.max(1e-9, loadOf(l, sized) / largest)),
  )
  const unit = Math.min(room, Math.max(need * 1.5, room * 0.3)) / largest
  const left = (w.width - place - pitch * columns) / 2
  const pile = free.length ? heap(free, place * 0.44, scale) : []
  return {
    places: shown.map((load, i) => {
      const high = loadOf(load, sized) * unit
      return { load, x: left + (i + 0.5) * pitch, high, balls: storms.get(load)!.at(scale, high) }
    }),
    others,
    crowd: left + (columns - 0.5) * pitch,
    width,
    pitch,
    start: left,
    end: left + shown.length * pitch,
    empty: free.length
      ? {
          x: w.width - place / 2,
          width: place,
          balls: pile,
          high: Math.max(...pile.map((p) => p.r - p.y)),
        }
      : undefined,
    body,
    floor: w.floor,
    base,
    unit,
    scale,
  }
}
