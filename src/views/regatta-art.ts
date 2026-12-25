import { circle, g, n, path } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { mix } from '../scene/color.js'
import { range } from '../scene/geometry.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import type { State } from './regatta-course.js'
import { flagHigh } from './regatta-plan.js'

/** The colours of the water and of what is on it. */
export interface Sea {
  water: string
  /** Every second lane. */
  lane: string
  wave: string
  /** The line of a value of the scale. */
  mark: string
  /** Under a hull. */
  shade: string
  foam: string
  sail: string
  jib: string
  /** A thin line round a sail, for paper only. */
  hem?: string
  buoy: string
  /** The dark squares of a flag. */
  dark: string
}
const seas: Record<'light' | 'dark' | 'print', Sea> = {
  light: {
    water: '#A6CEDB',
    lane: '#B4D7E2',
    wave: '#93C0CF',
    mark: '#8DBBCB',
    shade: '#86B5C5',
    foam: '#F4FBFD',
    sail: '#FFFFFF',
    jib: '#E6F0F2',
    buoy: '#F5C431',
    dark: '#102B35',
  },
  print: {
    water: '#FFFFFF',
    lane: '#EEF5F8',
    wave: '#D8E7ED',
    mark: '#C6DAE2',
    shade: '#C9DDE5',
    foam: '#CFE3EB',
    sail: '#FFFFFF',
    jib: '#EEF3F5',
    hem: '#2A434E',
    buoy: '#F5C431',
    dark: '#102B35',
  },
  dark: {
    water: '#0D2B39',
    lane: '#113444',
    wave: '#1B4456',
    mark: '#235064',
    shade: '#071E29',
    foam: '#5E8B9D',
    sail: '#EDF4F5',
    jib: '#C3D3D8',
    buoy: '#F0BE35',
    dark: '#0D2B39',
  },
}
export const seaOf = (t: Theme): Sea => {
  const sea = t.dark ? seas.dark : t.name === 'print' ? seas.print : seas.light
  const water = groundOf(t, sea.water, sea.water)
  return water === sea.water ? sea : { ...sea, water, lane: mix(water, sea.lane, 0.4) }
}

/** A path from numbers that are parts of the length of a hull. The letters stay as they are. */
const shape = (d: string, size: number) =>
  d.replace(/-?\d*\.?\d+/g, (v) => ' ' + n(Number(v) * size)).replace(/([A-Z]) /g, '$1')

const hull = 'M-1-.2C-.7-.16-.3-.17 0-.235C-.03-.13-.08-.04-.15.015Q-.5.06-.9.015Q-.97-.08-1-.2Z'
const stripe = 'M-.975-.115C-.7-.08-.3-.09-.04-.145L-.066-.09C-.3-.04-.7-.03-.955-.065Z'
const cabin = 'M-.86-.2L-.82-.262Q-.6-.268-.5-.26L-.43-.19Z'
const shadow = 'M-1.02.02Q-.5-.05 .02.02Q-.5.1-1.02.02Z'
const boom = 'M-.43-.31L-1-.33'
const limp = {
  main: 'M-.45-1.08C-.5-.94-.47-.82-.53-.7C-.58-.6-.52-.52-.62-.42C-.67-.37-.78-.36-.86-.33L-.45-.31Z',
  jib: 'M-.38-.96C-.36-.82-.31-.72-.27-.61C-.22-.5-.23-.4-.14-.3C-.2-.33-.27-.3-.3-.36C-.32-.5-.37-.7-.38-.96Z',
  fold: 'M-.485-.94C-.49-.78-.51-.62-.5-.36',
}
const rolled = 'M-.47-.32C-.6-.41-.85-.42-.98-.345C-.85-.3-.6-.29-.47-.32Z'
const pennant = 'M-.42-1.12L-.2-1.05L-.42-.98Z'

/** Two sails. With more wind, they are wider and go out further. */
function sails(wind: number) {
  const w = 0.34 + 0.66 * wind
  const x = (from: number, wide: number) => (from - wide * w).toFixed(4)
  const main =
    `M-.45-1.08C${x(-0.45, 0.24)}-.9 ${x(-0.45, 0.52)}-.62 ${x(-0.45, 0.55)}-.33` +
    `Q${x(-0.45, 0.28)}-.28-.45-.31Z`
  const front = (v: number, wide: number) => (v + wide * w).toFixed(4)
  const jib = `M-.385-.98C${front(-0.385, 0.14)}-.86 ${front(-0.385, 0.32)}-.56 ${front(-0.385, 0.35)}-.27Q${front(-0.385, 0.18)}-.33-.36-.32Z`
  const batten = (y: number, wide: number) => `M${x(-0.45, wide)} ${y}L${x(-0.45, wide * 0.6)} ${y - 0.01}`
  return { main, jib, battens: batten(-0.84, 0.24) + batten(-0.66, 0.38) + batten(-0.48, 0.46) }
}

export interface Look {
  sea: Sea
  hue: string
  alert: string
  ink: string
  /** The colour of the water, for a thin line that keeps a boat apart from the one behind it. */
  edge?: string
}

/** A small yacht from the side. Its bow is at 0, 0 on the line of the water. The hull is the mark of the capability. */
export function yacht(
  size: number,
  state: State,
  wind: number,
  { sea, hue, alert, ink, edge }: Look,
): Mark[] {
  const rig = {
    fill: 'none',
    stroke: ink,
    'stroke-width': Math.max(0.7, size * 0.022),
    'stroke-linecap': 'round',
  }
  const apart: Attrs = edge
    ? { stroke: edge, 'stroke-width': 1.6, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }
    : {}
  const cloth: Attrs = sea.hem
    ? { stroke: sea.hem, 'stroke-width': 0.6, 'stroke-linejoin': 'round' }
    : apart
  const { main, jib, battens } = sails(wind)
  const large = size > 60
  const slack = state === 'calm' ? alert : mix(sea.sail, ink, 0.42)
  return [
    path(shape(shadow, size), { fill: sea.shade }),
    path(shape('M-.42-.2L-.42-1.12' + (state === 'unknown' ? '' : boom), size), rig),
    ...(state === 'wind'
      ? [
          path(shape(jib, size), { fill: sea.jib, ...cloth }),
          path(shape(main, size), { fill: sea.sail, ...cloth }),
          ...(large
            ? [
                path(shape(battens, size), {
                  ...rig,
                  stroke: mix(sea.jib, ink, 0.3),
                  'stroke-width': size * 0.01,
                }),
              ]
            : []),
        ]
      : state === 'calm' || state === 'idle'
        ? [
            path(shape(limp.jib, size), { fill: slack, ...apart }),
            path(shape(limp.main, size), { fill: slack, ...apart }),
            ...(size > 40
              ? [
                  path(shape(limp.fold, size), {
                    ...rig,
                    stroke: mix(slack, ink, 0.4),
                    'stroke-width': size * 0.012,
                  }),
                ]
              : []),
          ]
        : state === 'arrived'
          ? [
              path(shape(rolled, size), { fill: sea.sail, ...cloth }),
              path(shape(pennant, size), { fill: hue }),
            ]
          : []),
    ...(large ? [path(shape(cabin, size), { fill: mix(hue, '#FFFFFF', 0.72) })] : []),
    path(shape(hull, size), { fill: hue, 'data-mark': 1, ...apart }),
    ...(size > 34 ? [path(shape(stripe, size), { fill: mix(hue, '#FFFFFF', 0.72) })] : []),
  ]
}

/** The outline of a boat that has no place on the course, because its maturity is not known. */
export const outline = (size: number, ink: string, water: string): Mark[] => [
  path(shape(hull, size), {
    fill: water,
    stroke: ink,
    'stroke-dasharray': '2.4 2',
    'stroke-width': 1,
    'data-mark': 1,
  }),
  path(shape('M-.42-.2L-.42-.9', size), { fill: 'none', stroke: ink, 'stroke-dasharray': '2.4 2' }),
]

/** A round buoy with a belt. It marks what a boat reaches at the end of a project. */
export const buoy = (x: number, y: number, r: number, sea: Sea, ink: string): Mark =>
  circle(x, y, r, { fill: sea.buoy, stroke: ink, 'stroke-width': Math.max(0.9, r * 0.3) })

/** The flag of the finish, with its squares. The pole stands at the target. */
export function flag(x: number, y: number, size: number, sea: Sea, ink: string): Mark[] {
  const high = size * flagHigh,
    w = size * 0.33,
    h = size * 0.27
  const cells = range(6)
    .filter((i) => (Math.floor(i / 3) + (i % 3)) % 2 === 0)
    .map(
      (i) =>
        `M${n(x + ((i % 3) * w) / 3)} ${n(y - high + (Math.floor(i / 3) * h) / 2)}h${n(w / 3)}v${n(h / 2)}h${n(-w / 3)}Z`,
    )
  return [
    path(`M${n(x)} ${n(y - high)}h${n(w)}v${n(h)}h${n(-w)}Z`, {
      fill: sea.sail,
      stroke: ink,
      'stroke-width': 0.6,
    }),
    path(cells.join(''), { fill: sea.dark }),
    path(`M${n(x)} ${n(y + 1)}V${n(y - high)}`, {
      stroke: ink,
      'stroke-width': Math.max(1, size * 0.035),
      'stroke-linecap': 'round',
    }),
  ]
}

/** The finish that most boats have in common: a line of two columns of squares on the water. */
export function finishLine(x: number, top: number, bottom: number, size: number, sea: Sea): Mark[] {
  const cell = Math.max(2.5, Math.min(size * 0.13, 7))
  const rows = Math.max(1, Math.round((bottom - top) / cell))
  const step = (bottom - top) / rows
  return [
    path(`M${n(x)} ${n(top)}h${n(2 * cell)}V${n(bottom)}h${n(-2 * cell)}Z`, { fill: sea.sail }),
    path(
      range(rows)
        .map((i) => `M${n(x + (i % 2) * cell)} ${n(top + i * step)}h${n(cell)}v${n(step)}h${n(-cell)}Z`)
        .join(''),
      { fill: sea.dark },
    ),
  ]
}

/** The way that a boat made: white water that becomes wide. It ends where the boat was. */
export function wake(from: number, bow: number, y: number, size: number, sea: Sea): Mark[] {
  const high = Math.min(size * 0.2, 9)
  const tail = Math.max(from, bow - size * 0.9)
  if (from >= tail) return []
  return [
    path(
      `M${n(from)} ${n(y - high * 0.5)}Q${n((from + tail) / 2)} ${n(y - high * 0.3)} ${n(tail)} ${n(y - 1)}V${n(y + 1)}Q${n((from + tail) / 2)} ${n(y + high * 0.3)} ${n(from)} ${n(y + high * 0.5)}Z`,
      { fill: sea.foam },
    ),
  ]
}

/** The way back of a boat that drifted: arrows from where it was to where it is. */
export function drift(from: number, bow: number, y: number, size: number, alert: string): Mark {
  const r = Math.max(2.2, Math.min(size * 0.1, 7))
  const step = r * 2.2
  const count = Math.max(1, Math.floor((from - bow) / step))
  const gap = (from - bow) / count
  return path(
    range(count)
      .map((i) => {
        const x = bow + i * gap + 1
        return `M${n(x + r)} ${n(y - r)}L${n(x)} ${n(y)}L${n(x + r)} ${n(y + r)}`
      })
      .join(''),
    {
      fill: 'none',
      stroke: alert,
      'stroke-width': Math.max(1.6, r * 0.42),
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    },
  )
}

/** A line of a course with holes for the words on it. */
export function course(
  from: number,
  to: number,
  y: number,
  holes: readonly { x: number; width: number }[],
  attrs: Attrs,
): Mark | false {
  let d = '',
    x = from
  const add = (end: number) => {
    if (end - x > 1.5) d += `M${n(x)} ${n(y)}H${n(end)}`
  }
  for (const h of [...holes].sort((a, b) => a.x - b.x)) {
    if (h.x + h.width < x || h.x > to) continue
    add(h.x - 3)
    x = h.x + h.width + 3
  }
  add(to)
  return d !== '' && path(d, { fill: 'none', ...attrs })
}

/** The place of a boat in the earlier version, or today when the time goes on. */
export const ghost = (x: number, y: number, r: number, color: string, fill: string): Mark =>
  circle(x, y, r, { fill, stroke: color, 'stroke-width': 1.2 })

/** A gull over the water. */
export const gull = (x: number, y: number, size: number, sea: Sea, attrs: Attrs): Mark =>
  path(
    `M${n(x - size)} ${n(y - size * 0.18)}Q${n(x - size * 0.5)} ${n(y - size * 0.62)} ${n(x)} ${n(y)}` +
      `Q${n(x + size * 0.5)} ${n(y - size * 0.62)} ${n(x + size)} ${n(y - size * 0.18)}` +
      `Q${n(x + size * 0.46)} ${n(y - size * 0.36)} ${n(x)} ${n(y + size * 0.24)}` +
      `Q${n(x - size * 0.46)} ${n(y - size * 0.36)} ${n(x - size)} ${n(y - size * 0.18)}Z`,
    { fill: sea.sail, ...attrs },
  )

/** Short waves in one line. */
export const ripples = (at: readonly (readonly [number, number, number])[], attrs: Attrs): Mark =>
  path(
    at.map(([x, y, w]) => `M${n(x)} ${n(y)}q${n(w / 4)} ${n(-w / 9)} ${n(w / 2)} 0t${n(w / 2)} 0`).join(''),
    { fill: 'none', 'stroke-linecap': 'round', ...attrs },
  )

export const moved = (x: number, y: number, ...marks: Mark[]) =>
  g({ transform: `translate(${n(x)} ${n(y)})` }, ...marks)
