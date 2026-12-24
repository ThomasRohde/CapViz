import type { Scene } from '../scene/frame.js'
import type { Mark } from '../scene/node.js'
import { clip, cut, formBox, windowOf } from './clip.js'
import type { Extent, Window } from './clip.js'

/**
 * A drawing in its simplest form, for a program that reads only a part of SVG. All shapes are in the units of
 * the scene. There are no classes, no inherited values, no filters, and no transforms except the turn of a
 * text. The SVG file and the native shapes for PowerPoint both come from this form.
 */
export type Item = Group | Shape | Label | Other

export interface Group {
  kind: 'group'
  /** The id of the capability, when the group stands for one. */
  id?: string
  items: Item[]
}
export interface Ink {
  /** Six digits, without `#`. */
  color: string
  alpha: number
}
/** Colours that go from one into the next along a line. */
export interface Shade {
  id: string
  from: [number, number]
  to: [number, number]
  stops: (Ink & { at: number })[]
}
export interface Stroke extends Ink {
  width: number
  cap: 'flat' | 'round' | 'square'
  join: 'miter' | 'round' | 'bevel'
  dash?: number[]
}
export interface Shape {
  kind: 'shape'
  form:
    | { type: 'rect'; x: number; y: number; width: number; height: number; r: number }
    | { type: 'ellipse'; x: number; y: number; rx: number; ry: number }
    | { type: 'path'; path: Segment[] }
  /** With a `shade`, the colour is the mean one, for a program that has no shades. */
  fill?: Ink & { shade?: Shade }
  stroke?: Stroke
  /** A part inside another part is a hole, in each direction of the lines. */
  evenodd?: boolean
  /** The size of a soft edge, from a blur. */
  blur?: number
}
export interface Run extends Ink {
  text: string
  bold: boolean
  /** The space after each letter, when it is not the one of the label. */
  spacing?: number
}
export interface Label {
  kind: 'label'
  /** With `places`, each letter has the middle of its own place, as on a board with flaps. */
  lines: { x: number; y: number; runs: Run[]; places?: number[] }[]
  anchor: 'start' | 'middle' | 'end'
  size: number
  family: string
  /** Degrees, clockwise. The positions are before the turn, and the turn is about the first line. */
  turn: number
  spacing: number
  strike: boolean
  halo?: Stroke
}
/** A mark that CapViz does not make itself, such as an image in a view of the host. */
export interface Other {
  kind: 'other'
  mark: Mark
  matrix: Matrix
}

/** A move, a line, a curve with two control points, or the end of a shape. */
export type Segment =
  | ['M' | 'L', number, number]
  | ['C', number, number, number, number, number, number]
  | ['Z']
export type Matrix = readonly [number, number, number, number, number, number]

const still: Matrix = [1, 0, 0, 1, 0, 0]
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
const at = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
]
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
const upright = (m: Matrix) => Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9 && m[0] > 0 && m[3] > 0

const numbers = (s: string) => (s.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number)

function matrixOf(transform: unknown): Matrix {
  let m = still
  if (typeof transform !== 'string') return m
  for (const [, name, body] of transform.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const [a = 0, b, c, d = 0, e = 0, f = 0] = numbers(body)
    if (name === 'translate') m = times(m, [1, 0, 0, 1, a, b ?? 0])
    else if (name === 'scale') m = times(m, [a, 0, 0, b ?? a, 0, 0])
    else if (name === 'matrix') m = times(m, [a, b ?? 0, c ?? 0, d, e, f])
    else if (name === 'rotate') {
      const t = (a * Math.PI) / 180
      const turn: Matrix = [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0]
      m = times(times(times(m, [1, 0, 0, 1, b ?? 0, c ?? 0]), turn), [1, 0, 0, 1, -(b ?? 0), -(c ?? 0)])
    } else if (name === 'skewX') m = times(m, [1, 0, Math.tan((a * Math.PI) / 180), 1, 0, 0])
    else if (name === 'skewY') m = times(m, [1, Math.tan((a * Math.PI) / 180), 0, 1, 0, 0])
  }
  return m
}

const counts: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
}

/** Read the `d` of a path. Each form of SVG becomes a move, a line or a curve with absolute positions. */
export function readPath(d: string): Segment[] {
  const out: Segment[] = []
  let x = 0,
    y = 0,
    x0 = 0,
    y0 = 0
  // The control point before this one, for the short forms S and T.
  let cx = 0,
    cy = 0,
    before = ''
  const curve = (a: number, b: number, c: number, d: number, e: number, f: number) => {
    out.push(['C', a, b, c, d, e, f])
    x = e
    y = f
  }
  for (const [, letter, body] of d.matchAll(/([a-z])([^a-z]*(?:e[-+]?\d[^a-z]*)*)/gi)) {
    const upper = letter.toUpperCase()
    const size = counts[upper]
    if (size === undefined) continue
    const list = upper === 'A' ? arcNumbers(body) : numbers(body)
    let first = true
    for (let i = 0; first || (size > 0 && i + size <= list.length); i += size) {
      if (size && i + size > list.length) break
      const v = list.slice(i, i + size)
      if (letter !== upper) {
        if (upper === 'H') v[0] += x
        else if (upper === 'V') v[0] += y
        else if (upper === 'A') {
          v[5] += x
          v[6] += y
        } else for (let k = 0; k < size; k++) v[k] += k % 2 ? y : x
      }
      if (upper === 'M') {
        out.push([first ? 'M' : 'L', v[0], v[1]])
        ;[x, y] = v
        if (first) [x0, y0] = v
      } else if (upper === 'L' || upper === 'H' || upper === 'V') {
        if (upper === 'L') [x, y] = v
        else if (upper === 'H') x = v[0]
        else y = v[0]
        out.push(['L', x, y])
      } else if (upper === 'C' || upper === 'S') {
        const [a, b] = upper === 'C' ? v : /[CS]/.test(before) ? [2 * x - cx, 2 * y - cy] : [x, y]
        const [c, d, e, f] = upper === 'C' ? v.slice(2) : v
        ;[cx, cy] = [c, d]
        curve(a, b, c, d, e, f)
      } else if (upper === 'Q' || upper === 'T') {
        const [a, b] = upper === 'Q' ? v : /[QT]/.test(before) ? [2 * x - cx, 2 * y - cy] : [x, y]
        const [e, f] = upper === 'Q' ? v.slice(2) : v
        ;[cx, cy] = [a, b]
        curve(
          x + (2 / 3) * (a - x),
          y + (2 / 3) * (b - y),
          e + (2 / 3) * (a - e),
          f + (2 / 3) * (b - f),
          e,
          f,
        )
      } else if (upper === 'A') arc(x, y, v, curve, (a, b) => (out.push(['L', a, b]), (x = a), (y = b)))
      else {
        out.push(['Z'])
        x = x0
        y = y0
      }
      before = upper
      first = false
    }
  }
  return out
}

/** The two flags of an arc are one digit each, and can stand without a space: `a5 5 0 0110 10`. */
function arcNumbers(body: string) {
  const out: number[] = []
  let rest = body
  while (rest) {
    const flag = out.length % 7 === 3 || out.length % 7 === 4
    const m = (flag ? /^[\s,]*([01])/ : /^[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i).exec(rest)
    if (!m) break
    out.push(Number(m[1]))
    rest = rest.slice(m[0].length)
  }
  return out
}

/** An arc as curves of 90 degrees at most, with the method from the SVG standard. */
function arc(
  x1: number,
  y1: number,
  [rxIn, ryIn, tilt, large, sweep, x2, y2]: number[],
  curve: (a: number, b: number, c: number, d: number, e: number, f: number) => void,
  line: (x: number, y: number) => void,
) {
  let rx = Math.abs(rxIn),
    ry = Math.abs(ryIn)
  if (x1 === x2 && y1 === y2) return
  if (!rx || !ry) return line(x2, y2)
  const phi = (tilt * Math.PI) / 180
  const cos = Math.cos(phi),
    sin = Math.sin(phi)
  const dx = (x1 - x2) / 2,
    dy = (y1 - y2) / 2
  const px = cos * dx + sin * dy,
    py = -sin * dx + cos * dy
  const grow = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry))
  if (grow > 1) {
    rx *= grow
    ry *= grow
  }
  const under = rx * rx * py * py + ry * ry * px * px
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - under) / under))
  const qx = (k * rx * py) / ry,
    qy = (-k * ry * px) / rx
  const mx = cos * qx - sin * qy + (x1 + x2) / 2,
    my = sin * qx + cos * qy + (y1 + y2) / 2
  const from = Math.atan2((py - qy) / ry, (px - qx) / rx)
  let sweepBy = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - from
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI
  const n = Math.max(1, Math.ceil(Math.abs(sweepBy) / (Math.PI / 2) - 1e-6))
  const step = sweepBy / n
  const h = (4 / 3) * Math.tan(step / 4)
  const point = (a: number, b: number): [number, number] => [
    mx + rx * cos * a - ry * sin * b,
    my + rx * sin * a + ry * cos * b,
  ]
  for (let i = 0; i < n; i++) {
    const a = from + i * step,
      b = a + step
    const [c1, c2] = point(Math.cos(a) - h * Math.sin(a), Math.sin(a) + h * Math.cos(a))
    const [c3, c4] = point(Math.cos(b) + h * Math.sin(b), Math.sin(b) - h * Math.cos(b))
    const [ex, ey] = i === n - 1 ? [x2, y2] : point(Math.cos(b), Math.sin(b))
    curve(c1, c2, c3, c4, ex, ey)
  }
}

const move = (m: Matrix, path: readonly Segment[]): Segment[] =>
  path.map((s): Segment => {
    if (s[0] === 'Z') return s
    if (s[0] === 'C') return ['C', ...at(m, s[1], s[2]), ...at(m, s[3], s[4]), ...at(m, s[5], s[6])]
    return [s[0], ...at(m, s[1], s[2])]
  })

const named: Readonly<Record<string, string>> = {
  black: '000000',
  white: 'FFFFFF',
  red: 'FF0000',
  green: '008000',
  blue: '0000FF',
  gray: '808080',
  grey: '808080',
  yellow: 'FFFF00',
  orange: 'FFA500',
}
const stopsOf = (mark: Mark | undefined, alpha: number): Shade['stops'] =>
  (mark?.children ?? []).flatMap((c) => {
    if (typeof c === 'string' || c.tag !== 'stop') return []
    const ink = inkOf(c.attrs['stop-color'], alpha * num(c.attrs['stop-opacity'], 1))
    const at = num(c.attrs.offset) / (String(c.attrs.offset).endsWith('%') ? 100 : 1)
    return ink ? [{ ...ink, at: Math.max(0, Math.min(1, at)) }] : []
  })

/** The colour between two others. */
export function between(a: Ink, b: Ink, t: number): Ink {
  const part = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16)
  const color = [0, 2, 4].map((i) =>
    Math.round(part(a.color, i) + (part(b.color, i) - part(a.color, i)) * t)
      .toString(16)
      .padStart(2, '0'),
  )
  return { color: color.join('').toUpperCase(), alpha: a.alpha + (b.alpha - a.alpha) * t }
}

const linkOf = (value: unknown) => /^url\(\s*["']?#([^)"']+)/.exec(String(value ?? '').trim())?.[1]

/**
 * A colour of SVG as six digits and its strength. A gradient gives the colour in its middle. A pattern gives
 * no colour, because it is only a texture on top of one.
 */
export function inkOf(
  value: unknown,
  alpha = 1,
  defs: ReadonlyMap<string, Mark> = new Map(),
): Ink | undefined {
  const s = String(value ?? '').trim()
  if (!s || s === 'none' || s === 'transparent') return undefined
  const hex = /^#([0-9a-f]{3,8})$/i.exec(s)?.[1]
  if (hex) {
    const long = hex.length < 6 ? hex.replace(/./g, (c) => c + c) : hex
    const own = long.length === 8 ? parseInt(long.slice(6), 16) / 255 : 1
    return { color: long.slice(0, 6).toUpperCase(), alpha: alpha * own }
  }
  if (/^rgba?\(/i.test(s)) {
    const [r = 0, g = 0, b = 0, a = 1] = numbers(s)
    const color = [r, g, b].map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    return { color: color.join('').toUpperCase(), alpha: alpha * a }
  }
  const link = linkOf(s)
  if (link !== undefined) {
    const stops = stopsOf(defs.get(link), alpha)
    const next = stops.findIndex((p) => p.at >= 0.5)
    if (next < 1) return stops[next < 0 ? stops.length - 1 : 0]
    const [a, b] = [stops[next - 1], stops[next]]
    return between(a, b, (0.5 - a.at) / (b.at - a.at || 1))
  }
  const known = s.toLowerCase()
  return { color: Object.hasOwn(named, known) ? named[known] : '000000', alpha }
}

const passed = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'font-family',
  'font-size',
  'font-weight',
  'text-anchor',
  'letter-spacing',
  'paint-order',
  'text-decoration',
  'fill-rule',
]
type Style = Readonly<Record<string, string | number>>
interface State {
  style: Style
  matrix: Matrix
  opacity: number
  blur: number
  /** What the drawing shows of the marks in this group. */
  windows: readonly (Extent | Window)[]
}

const num = (v: unknown, other = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : other
}

/** The line of a gradient in the units of the scene. */
function shadeOf(
  value: unknown,
  alpha: number,
  defs: ReadonlyMap<string, Mark>,
  m: Matrix,
  form: Shape['form'],
): Shade | undefined {
  const id = linkOf(value)
  const mark = id ? defs.get(id) : undefined
  const stops = mark?.tag === 'linearGradient' ? stopsOf(mark, alpha) : []
  if (!mark || stops.length < 2) return undefined
  const { x1, y1, x2, y2, gradientUnits } = mark.attrs
  const ends: [number, number][] = [
    [num(x1), num(y1)],
    [num(x2, 1), num(y2)],
  ]
  const b = formBox(form)
  const [from, to] =
    gradientUnits === 'userSpaceOnUse'
      ? ends.map(([x, y]) => at(m, x, y))
      : ends.map(([x, y]): [number, number] => [b.x + x * b.width, b.y + y * b.height])
  return { id: id!, from, to, stops }
}

/** The simple form of a drawing. */
export function paint(scene: Scene): Item[] {
  const defs = new Map(scene.defs.map((d) => [String(d.attrs.id), d]))
  const visit = (mark: Mark, up: State): Item[] => {
    const { attrs } = mark
    const style: Record<string, string | number> = { ...up.style }
    for (const k of passed) {
      const v = attrs[k]
      if (v !== undefined && v !== null && v !== false && v !== 'inherit') style[k] = v
    }
    const filter = /#([^)"']+)/.exec(String(attrs.filter ?? ''))?.[1]
    const soft =
      filter && defs.get(filter)?.children.find((c) => typeof c !== 'string' && c.tag === 'feGaussianBlur')
    const matrix = attrs.transform ? times(up.matrix, matrixOf(attrs.transform)) : up.matrix
    const state: State = {
      style,
      matrix,
      opacity: up.opacity * num(attrs.opacity, 1),
      blur: soft && typeof soft !== 'string' ? num(soft.attrs.stdDeviation) * scaleOf(matrix) : up.blur,
      windows: up.windows,
    }
    const window = defs.get(linkOf(attrs['clip-path']) ?? '')
    if (window) {
      const forms = window.children.flatMap((c) => {
        const form =
          typeof c === 'string' ? undefined : formOf(c, times(matrix, matrixOf(c.attrs.transform)))
        return form ? [form] : []
      })
      const [first] = forms
      const plain = forms.length === 1 && first.type === 'rect' && !first.r
      state.windows = [...up.windows, plain ? formBox(first) : windowOf(forms, up.windows.length)]
    }
    // A mask that fades at its edges becomes a frame with clear edges.
    const fade = defs.get(linkOf(attrs.mask) ?? '')?.attrs
    if (fade?.maskUnits === 'userSpaceOnUse') {
      const [x, y] = at(matrix, num(fade.x), num(fade.y))
      const [a, b] = at(matrix, num(fade.x) + num(fade.width), num(fade.y) + num(fade.height))
      state.windows = [...state.windows, { x, y, width: a - x, height: b - y }]
    }
    if (state.opacity <= 0.001 || attrs.display === 'none' || attrs.visibility === 'hidden') return []
    if (mark.tag === 'g' || mark.tag === 'a') {
      const items = mark.children.flatMap((c) => (typeof c === 'string' ? [] : visit(c, state)))
      const id = attrs['data-cap'] ?? attrs['data-group']
      return typeof id === 'string' && items.length > 1 ? [{ kind: 'group', id, items }] : items
    }
    if (mark.tag === 'use') {
      // Office does not know a mark that stands for another one, so draw the other one here.
      const other = defs.get(String(attrs.href ?? '').slice(1))
      const place = times(matrix, [1, 0, 0, 1, num(attrs.x), num(attrs.y)])
      return other ? visit(other, { ...state, matrix: place }) : []
    }
    if (mark.tag === 'text') return labels(mark, state, defs)
    const form = formOf(mark, state.matrix)
    if (form === undefined) return [{ kind: 'other', mark, matrix }]
    const k = scaleOf(matrix)
    const alpha = (key: string) => state.opacity * num(style[key], 1)
    const fill = inkOf(style.fill ?? '#000000', alpha('fill-opacity'), defs)
    const stroke = strokeOf(style, alpha('stroke-opacity'), k, defs)
    // A shape without a colour is only there for the pointer.
    const seen = (ink: Ink | undefined) => ink && ink.alpha > 0.004
    if (!form || (!seen(fill) && !seen(stroke))) return []
    // A soft edge starts outside its shape, so such a shape keeps some room around the frame.
    const more = 1.5 * state.blur
    const shade = fill && shadeOf(style.fill, alpha('fill-opacity'), defs, matrix, form)
    const whole: Shape = {
      kind: 'shape',
      form,
      ...(seen(fill) ? { fill: { ...fill!, ...(shade ? { shade } : {}) } } : {}),
      ...(seen(stroke) ? { stroke } : {}),
      ...(style['fill-rule'] === 'evenodd' ? { evenodd: true } : {}),
      ...(state.blur ? { blur: state.blur } : {}),
    }
    // Office draws the line above the surface. So a line behind its surface is a shape of its own, below it.
    const behind = whole.fill && whole.stroke && style['paint-order'] === 'stroke'
    const layers = behind
      ? [
          { ...whole, fill: undefined },
          { ...whole, stroke: undefined },
        ]
      : [whole]
    const room = {
      x: -more,
      y: -more,
      width: scene.width + 2 * more,
      height: scene.height + 2 * more,
    }
    const shapes = layers.flatMap((l) => clip(l, room))
    return state.windows.reduce<Shape[]>(
      (list, w) => list.flatMap((s) => ('width' in w ? clip(s, w) : cut(s, w))),
      shapes,
    )
  }
  const start: State = {
    style: { 'font-family': scene.font, 'font-size': 13, 'font-weight': 500, fill: scene.ink },
    matrix: still,
    opacity: 1,
    blur: 0,
    windows: [],
  }
  return scene.marks.flatMap((m) => visit(m, start))
}

function strokeOf(
  style: Style,
  alpha: number,
  k: number,
  defs: ReadonlyMap<string, Mark>,
): Stroke | undefined {
  const ink = inkOf(style.stroke, alpha, defs)
  const width = num(style['stroke-width'], 1) * k
  if (!ink || !(width > 0)) return undefined
  const cap = style['stroke-linecap'],
    join = style['stroke-linejoin']
  const dash = numbers(String(style['stroke-dasharray'] ?? '')).map((v) => v * k)
  return {
    ...ink,
    width,
    cap: cap === 'round' || cap === 'square' ? cap : 'flat',
    join: join === 'round' || join === 'bevel' ? join : 'miter',
    ...(dash.some((v) => v > 0) ? { dash: dash.length % 2 ? [...dash, ...dash] : dash } : {}),
  }
}

/** The geometry of a mark, `null` when it has no size, or `undefined` when CapViz does not know the mark. */
function formOf({ tag, attrs }: Mark, m: Matrix): Shape['form'] | null | undefined {
  const v = (key: string) => num(attrs[key])
  if (tag === 'rect') {
    const [w, h] = [v('width'), v('height')]
    if (!(w > 0 && h > 0)) return null
    const r = Math.min(num(attrs.rx ?? attrs.ry), w / 2, h / 2)
    const [x, y] = at(m, v('x'), v('y'))
    if (upright(m)) return { type: 'rect', x, y, width: w * m[0], height: h * m[3], r: r * scaleOf(m) }
    const [a, b] = [v('x'), v('y')]
    const round = (dx: number, dy: number) => 'a' + r + ' ' + r + ' 0 0 1 ' + dx + ' ' + dy
    const d = r
      ? `M${a + r} ${b}h${w - 2 * r}${round(r, r)}v${h - 2 * r}${round(-r, r)}h${2 * r - w}${round(-r, -r)}v${2 * r - h}${round(r, -r)}z`
      : `M${a} ${b}h${w}v${h}h${-w}z`
    return { type: 'path', path: move(m, readPath(d)) }
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const [rx, ry] = tag === 'circle' ? [v('r'), v('r')] : [v('rx'), v('ry')]
    if (!(rx > 0 && ry > 0)) return null
    const [x, y] = at(m, v('cx'), v('cy'))
    if (upright(m)) return { type: 'ellipse', x, y, rx: rx * m[0], ry: ry * m[3] }
    const k = Math.hypot(m[0], m[1])
    if (rx === ry && Math.abs(k - Math.hypot(m[2], m[3])) < 1e-6)
      return { type: 'ellipse', x, y, rx: rx * k, ry: rx * k }
    const [a, b] = [v('cx'), v('cy')]
    const d = `M${a - rx} ${b}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0z`
    return { type: 'path', path: move(m, readPath(d)) }
  }
  let d: string
  if (tag === 'path') d = String(attrs.d ?? '')
  else if (tag === 'line') d = `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`
  else if (tag === 'polygon' || tag === 'polyline')
    d = 'M' + numbers(String(attrs.points ?? '')).join(' ') + (tag === 'polygon' ? 'z' : '')
  else return undefined
  const path = readPath(d)
  return path.length > 1 ? { type: 'path', path: m === still ? path : move(m, path) } : null
}

function labels(mark: Mark, state: State, defs: ReadonlyMap<string, Mark>): Item[] {
  const { matrix } = state
  const k = scaleOf(matrix)
  const size = num(state.style['font-size'], 13) * k
  const runOf = (text: string, style: Style): Run => {
    const ink = inkOf(style.fill, state.opacity * num(style['fill-opacity'], 1), defs)
    const weight = style['font-weight']
    return {
      text,
      bold: weight === 'bold' || num(weight, 400) >= 600,
      ...(ink ?? { color: '000000', alpha: 0 }),
    }
  }
  let x = num(mark.attrs.x),
    y = num(mark.attrs.y) + num(mark.attrs.dy)
  const lines: Label['lines'] = []
  const add = (run: Run, fresh: boolean) => {
    if (!run.text) return
    if (fresh || !lines.length) lines.push({ x, y, runs: [run] })
    else lines[lines.length - 1].runs.push(run)
  }
  for (const c of mark.children) {
    if (typeof c === 'string') {
      add(runOf(c, state.style), false)
      continue
    }
    if (c.tag !== 'tspan') continue
    const own: Record<string, string | number> = { ...state.style }
    for (const key of passed)
      if (c.attrs[key] !== undefined && c.attrs[key] !== null) own[key] = c.attrs[key] as string
    const placed = c.attrs.x !== undefined || c.attrs.y !== undefined || c.attrs.dy !== undefined
    if (c.attrs.x !== undefined) x = num(c.attrs.x)
    if (c.attrs.y !== undefined) y = num(c.attrs.y)
    y += num(c.attrs.dy)
    // Office does not know a distance between two parts of a line, so a space takes its place.
    const gap = num(c.attrs.dx) > 0.1 * num(state.style['font-size'], 13) ? '\u00A0' : ''
    add(runOf(gap + c.children.filter((t) => typeof t === 'string').join(''), own), placed)
  }
  // A list of places: one for each letter.
  const places = numbers(String(mark.attrs.x ?? '')).map((v) => at(matrix, v, y)[0])
  if (places.length > 1 && lines.length === 1 && upright(matrix)) lines[0] = { ...lines[0], places }
  const shown = lines.filter((l) => l.runs.some((r) => r.text.trim() && r.alpha > 0.004))
  if (!shown.length || !(size > 0)) return []
  const turn = (Math.atan2(matrix[1], matrix[0]) * 180) / Math.PI
  const spacing = String(state.style['letter-spacing'] ?? '')
  const anchor = state.style['text-anchor']
  const [ox, oy] = at(matrix, shown[0].x, shown[0].y)
  const stroke = strokeOf(state.style, state.opacity * num(state.style['stroke-opacity'], 1), k, defs)
  return [
    {
      kind: 'label',
      // The first line has its place in the scene. The other lines keep their distance to it.
      lines: shown.map((l) => ({
        x: ox + (l.x - shown[0].x) * k,
        y: oy + (l.y - shown[0].y) * k,
        runs: l.runs,
        ...(l.places ? { places: l.places } : {}),
      })),
      anchor: anchor === 'middle' || anchor === 'end' ? anchor : 'start',
      size,
      family: String(state.style['font-family'] ?? 'Arial'),
      turn: Math.abs(turn) < 0.05 ? 0 : turn,
      spacing: num(spacing) * (spacing.endsWith('em') ? size : k),
      strike: String(state.style['text-decoration'] ?? '').includes('line-through'),
      ...(stroke && state.style['paint-order'] === 'stroke' ? { halo: stroke } : {}),
    },
  ]
}
