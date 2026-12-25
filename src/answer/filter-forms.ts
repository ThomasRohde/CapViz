import { boxOf } from '../office/clip.js'
import { readPath } from '../office/paint.js'
import type { Scene } from '../scene/frame.js'
import type { Box } from '../scene/geometry.js'
import type { Mark } from '../scene/node.js'

type Matrix = readonly [number, number, number, number, number, number]
const still: Matrix = [1, 0, 0, 1, 0, 0]
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
/** The moves, turns and sizes in a `transform`. The views use no other ones. */
function matrixOf(transform: string): Matrix {
  let m = still
  for (const [, name, body] of transform.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const [a = 0, b, c, d = 1, e = 0, f = 0] = body
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    if (name === 'translate') m = times(m, [1, 0, 0, 1, a, b ?? 0])
    else if (name === 'scale') m = times(m, [a, 0, 0, b ?? a, 0, 0])
    else if (name === 'matrix') m = times(m, [a, b ?? 0, c ?? 0, d, e, f])
    else if (name === 'rotate') {
      const t = (a * Math.PI) / 180
      m = times(m, [1, 0, 0, 1, b ?? 0, c ?? 0])
      m = times(m, [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0])
      m = times(m, [1, 0, 0, 1, -(b ?? 0), -(c ?? 0)])
    }
  }
  return m
}
/** The box around a box that moved or turned. */
function moved(m: Matrix, b: Box): Box {
  const xs: number[] = []
  const ys: number[] = []
  for (const x of [b.x, b.x + b.width])
    for (const y of [b.y, b.y + b.height]) {
      xs.push(m[0] * x + m[2] * y + m[4])
      ys.push(m[1] * x + m[3] * y + m[5])
    }
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}
/** The box around all of these, or undefined for none. */
export function around(boxes: readonly Box[]): Box | undefined {
  if (!boxes.length) return undefined
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))]
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  }
}

/** The shape of a capability in the picture: the mark, where it is, and how much of it has a colour. */
export interface Form {
  mark: Mark
  /** All moves of the shape and of the groups around it. */
  transform: string
  /** How many times larger the shape is in the picture than in its own units. */
  scale: number
  box: Box
  area: number
  /** The space of the shape together with its words, such as a full line on a receipt. */
  row: Box
}

function formOf(mark: Mark, transform: string): Form | undefined {
  const value = (key: string) => Number(mark.attrs[key] ?? 0)
  const m = matrixOf(transform)
  const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1
  let own: Box
  let area: number
  if (mark.tag === 'rect') {
    own = { x: value('x'), y: value('y'), width: value('width'), height: value('height') }
    area = own.width * own.height
  } else if (mark.tag === 'circle' || mark.tag === 'ellipse') {
    const [rx, ry] = mark.tag === 'circle' ? [value('r'), value('r')] : [value('rx'), value('ry')]
    own = { x: value('cx') - rx, y: value('cy') - ry, width: 2 * rx, height: 2 * ry }
    area = Math.PI * rx * ry
  } else if (mark.tag === 'path') {
    const path = readPath(String(mark.attrs.d ?? ''))
    if (!path.length) return undefined
    own = boxOf(path)
    // The ends of the parts are enough to know how full the box is.
    const p = path.flatMap((s) => (s[0] === 'Z' ? [] : [s.slice(-2) as [number, number]]))
    area = Math.abs(
      p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0) / 2,
    )
  } else return undefined
  const box = moved(m, own)
  return { mark, transform, scale, box, area: area * scale * scale, row: box }
}

/**
 * The space of a text. The width is an estimate, because the scene does not keep the font tools. A turned text gives
 * a chain of small boxes, because one box around it would be much too large.
 */
function textBoxes(text: Mark, transform: string): Box[] {
  interface Line {
    x: number
    y: number
    size: number
    anchor: string
    letters: number
    end: number
  }
  const lines: Line[] = []
  const visit = (mark: Mark, line: Line) => {
    const { x, y, dy } = mark.attrs
    const size = Number(mark.attrs['font-size'] ?? line.size)
    // The digits of a number can have one position each.
    const spots =
      x === undefined || x === null || x === false ? [] : String(x).trim().split(/\s+/).map(Number)
    const base = y === undefined || y === null || y === false ? line.y : Number(y)
    let own: Line = { ...line, size, anchor: String(mark.attrs['text-anchor'] ?? line.anchor) }
    if (spots.length || base !== line.y || dy)
      own = {
        ...own,
        x: spots[0] ?? line.x,
        y: base + (parseFloat(String(dy || 0)) || 0),
        letters: 0,
        end: 0,
      }
    else if (mark !== text) own = line
    if (spots.length > 1) own.end = spots[spots.length - 1] + size * 0.5
    if (own !== line) lines.push(own)
    for (const c of mark.children)
      if (typeof c === 'string') own.letters += c.trim().length
      else visit(c, own)
  }
  visit(text, { x: 0, y: 0, size: 12, anchor: 'start', letters: 0, end: 0 })
  const m = matrixOf(transform)
  return lines.flatMap(({ x, y, size, anchor, letters, end }) => {
    if (!letters) return []
    const width = end ? end - x : letters * size * 0.5
    const left = end || anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
    const [top, height] = [y - 0.76 * size, 0.98 * size]
    const parts = Math.abs(m[1]) > 0.02 && Math.abs(m[0]) > 0.02 ? Math.ceil(width / size) : 1
    return Array.from({ length: parts }, (_, i) =>
      moved(m, { x: left + (width / parts) * i, y: top, width: width / parts, height }),
    )
  })
}

export interface Forms {
  /** All shapes of a capability. It can have more than one, such as a line on three receipts. */
  shapes: Map<string, Form[]>
  /** The words of a capability that has no shape. */
  words: Map<string, Box>
  /** The space of all words in the picture. */
  texts: Box[]
}

/** Read the shapes of some capabilities, and the place of all words, from a picture. */
export function formsOf(scene: Scene, wanted: (id: string) => boolean): Forms {
  const out: Forms = { shapes: new Map(), words: new Map(), texts: [] }
  /** One element with `data-cap`, and what it holds. */
  interface Part {
    id: string
    forms: Form[]
    words: Box[]
  }
  const visit = (mark: Mark, transform: string, part: Part | undefined) => {
    const own = mark.attrs.transform ? (transform + ' ' + String(mark.attrs.transform)).trim() : transform
    const id = mark.attrs['data-cap']
    const here: Part | undefined =
      id === undefined ? part : wanted(String(id)) ? { id: String(id), forms: [], words: [] } : undefined
    if (mark.tag === 'text') {
      const boxes = textBoxes(mark, own)
      out.texts.push(...boxes)
      here?.words.push(...boxes)
      return
    }
    if (here && mark.attrs['data-mark']) {
      const form = formOf(mark, own)
      if (form) here.forms.push(form)
    }
    for (const c of mark.children) if (typeof c !== 'string') visit(c, own, here)
    if (!here || here === part) return
    const words = around(here.words)
    for (const f of here.forms) f.row = around([f.box, ...here.words])!
    if (here.forms.length) out.shapes.set(here.id, [...(out.shapes.get(here.id) ?? []), ...here.forms])
    else if (words && !out.words.has(here.id)) out.words.set(here.id, words)
  }
  scene.marks.forEach((m) => visit(m, '', undefined))
  return out
}
