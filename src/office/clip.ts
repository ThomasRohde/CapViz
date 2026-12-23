import type { Segment, Shape } from './paint.js'

/** The area that a drawing shows of a shape: the inside of these lines. */
export type Window = readonly (readonly Point[])[]

export interface Extent {
  x: number
  y: number
  width: number
  height: number
}
type Point = [number, number]

const on = (p: readonly number[], t: number) => {
  const u = 1 - t
  return u * u * u * p[0] + 3 * u * u * t * p[1] + 3 * u * t * t * p[2] + t * t * t * p[3]
}

/** The room that a path takes, without the width of its line. */
export function boxOf(path: readonly Segment[]): Extent {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  let x = 0,
    y = 0
  const add = (a: number, b: number) => {
    x0 = Math.min(x0, a)
    y0 = Math.min(y0, b)
    x1 = Math.max(x1, a)
    y1 = Math.max(y1, b)
  }
  for (const s of path) {
    if (s[0] === 'Z') continue
    if (s[0] === 'C') {
      // The curve goes to the points where its direction changes, and not to its control points.
      const px = [x, s[1], s[3], s[5]],
        py = [y, s[2], s[4], s[6]]
      for (const p of [px, py]) {
        const a = p[3] - 3 * p[2] + 3 * p[1] - p[0],
          b = 2 * (p[2] - 2 * p[1] + p[0]),
          c = p[1] - p[0]
        const root = Math.sqrt(Math.max(0, b * b - 4 * a * c))
        const list = Math.abs(a) < 1e-9 ? [-c / b] : [(-b + root) / (2 * a), (-b - root) / (2 * a)]
        for (const t of list) if (t > 0 && t < 1) add(on(px, t), on(py, t))
      }
    }
    ;[x, y] = s.slice(-2) as Point
    add(x, y)
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

export const formBox = (form: Shape['form']): Extent => {
  if (form.type === 'path') return boxOf(form.path)
  if (form.type === 'rect') return form
  return { x: form.x - form.rx, y: form.y - form.ry, width: 2 * form.rx, height: 2 * form.ry }
}

/** The lines of a form as points. A curve becomes short lines. */
function linesOf(form: Shape['form']): { points: Point[]; closed: boolean }[] {
  if (form.type === 'ellipse') {
    const steps = Math.min(180, Math.max(24, Math.round((form.rx + form.ry) / 2)))
    const points = Array.from({ length: steps }, (_, i): Point => {
      const t = (2 * Math.PI * i) / steps
      return [form.x + form.rx * Math.cos(t), form.y + form.ry * Math.sin(t)]
    })
    return [{ points, closed: true }]
  }
  if (form.type === 'rect') {
    const { x, y, width: w, height: h, r } = form
    const corner = (cx: number, cy: number, from: number): Point[] =>
      r
        ? [0, 1, 2, 3, 4].map((i) => {
            const t = ((from + i / 4) * Math.PI) / 2
            return [cx + r * Math.cos(t), cy + r * Math.sin(t)]
          })
        : [[cx, cy]]
    const points = [
      ...corner(x + w - r, y + h - r, 0),
      ...corner(x + r, y + h - r, 1),
      ...corner(x + r, y + r, 2),
      ...corner(x + w - r, y + r, 3),
    ]
    return [{ points, closed: true }]
  }
  const out: { points: Point[]; closed: boolean }[] = []
  let line: Point[] = []
  let [x, y]: Point = [0, 0]
  const finish = (closed: boolean) => {
    if (line.length > 1) out.push({ points: line, closed })
  }
  for (const s of form.path) {
    if (s[0] === 'Z') {
      finish(true)
      ;[x, y] = line[0] ?? [x, y]
      line = [[x, y]]
      continue
    }
    if (s[0] === 'M') {
      finish(false)
      line = []
    } else if (!line.length) line.push([x, y])
    if (s[0] === 'C') {
      const px = [x, s[1], s[3], s[5]],
        py = [y, s[2], s[4], s[6]]
      for (let i = 1; i <= 12; i++) line.push([on(px, i / 12), on(py, i / 12)])
    } else line.push([s[1], s[2]])
    ;[x, y] = s.slice(-2) as Point
  }
  finish(false)
  return out
}

/** The part of a surface inside the frame, with the method of Sutherland and Hodgman. */
function cutSurface(points: Point[], f: Extent): Point[] {
  const sides: [0 | 1, number, 1 | -1][] = [
    [0, f.x, 1],
    [0, f.x + f.width, -1],
    [1, f.y, 1],
    [1, f.y + f.height, -1],
  ]
  for (const [axis, limit, sign] of sides) {
    const out: Point[] = []
    points.forEach((b, i) => {
      const a = points[(i || points.length) - 1]
      const [da, db] = [sign * (a[axis] - limit), sign * (b[axis] - limit)]
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db)
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
      }
      if (db >= 0) out.push(b)
    })
    points = out
    if (!points.length) break
  }
  return points
}

/** The parts of a line inside the frame, with the method of Liang and Barsky. */
function cutLine(points: Point[], f: Extent): Point[][] {
  const out: Point[][] = []
  let now: Point[] = []
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    let from = 0,
      to = 1
    for (const [p, q] of [
      [-dx, a[0] - f.x],
      [dx, f.x + f.width - a[0]],
      [-dy, a[1] - f.y],
      [dy, f.y + f.height - a[1]],
    ])
      if (p < 0) from = Math.max(from, q / p)
      else if (p > 0) to = Math.min(to, q / p)
      else if (q < 0) from = 2
    if (from > to) {
      if (now.length > 1) out.push(now)
      now = []
      continue
    }
    if (from > 0 || !now.length) {
      if (now.length > 1) out.push(now)
      now = [[a[0] + from * dx, a[1] + from * dy]]
    }
    now.push([a[0] + to * dx, a[1] + to * dy])
    if (to < 1) {
      out.push(now)
      now = []
    }
  }
  if (now.length > 1) out.push(now)
  return out
}

/** Is a point inside these lines? A line in the opposite direction makes a hole. */
function inside(area: Window, [x, y]: Point): boolean {
  let turns = 0
  for (const line of area)
    for (let i = 0; i < line.length; i++) {
      const a = line[(i || line.length) - 1],
        b = line[i]
      if (a[1] <= y === b[1] <= y) continue
      if (a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) > x) turns += b[1] > a[1] ? 1 : -1
    }
  return turns !== 0
}

/**
 * Cut lines where they cross the lines of another area, and keep the parts that are inside it. The ends of a
 * part have the name of their crossing, so the parts of two areas find each other.
 */
function parts(lines: Window, area: Window, closed: boolean, cross: (i: number, j: number) => string) {
  const edges = area.flatMap((line) =>
    line.map((b, i): [Point, Point] => [line[(i || line.length) - 1], b]),
  )
  const out: { points: Point[]; from?: string; to?: string }[] = []
  let k = 0
  for (const line of lines) {
    const made: typeof out = []
    const first = closed ? 0 : 1
    let now: (typeof out)[number] = { points: [line[(first || line.length) - 1]] }
    for (let i = first; i < line.length; i++, k++) {
      const a = line[(i || line.length) - 1],
        b = line[i]
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const cuts: { t: number; name: string }[] = []
      const [left, right] = dx < 0 ? [b[0], a[0]] : [a[0], b[0]]
      const [top, low] = dy < 0 ? [b[1], a[1]] : [a[1], b[1]]
      edges.forEach(([p, q], j) => {
        if (Math.max(p[0], q[0]) < left || Math.min(p[0], q[0]) > right) return
        if (Math.max(p[1], q[1]) < top || Math.min(p[1], q[1]) > low) return
        const [ex, ey] = [q[0] - p[0], q[1] - p[1]]
        const down = dx * ey - dy * ex
        if (!down) return
        const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / down,
          u = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / down
        if (t >= 0 && t < 1 && u >= 0 && u < 1) cuts.push({ t, name: cross(k, j) })
      })
      cuts.sort((c, d) => c.t - d.t)
      for (const { t, name } of cuts) {
        const point: Point = [a[0] + t * dx, a[1] + t * dy]
        now.points.push(point)
        now.to = name
        made.push(now)
        now = { points: [point], from: name }
      }
      now.points.push(b)
    }
    // The last part of a closed line goes on in its first part.
    if (closed && made.length)
      made[0] = { ...made[0], from: now.from, points: [...now.points, ...made[0].points] }
    else made.push(now)
    for (const part of made) {
      const { points } = part
      // The middle of the longest piece is far from each crossing.
      let best = -1,
        middle = points[0]
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]]
        const long = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (long > best) {
          best = long
          middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        }
      }
      if (inside(area, middle)) out.push(part)
    }
  }
  return out
}

const turned = (points: readonly Point[]) =>
  points.reduce((sum, b, i) => {
    const a = points[(i || points.length) - 1]
    return sum + a[0] * b[1] - b[0] * a[1]
  }, 0)

/** The part of one closed line that is inside an area. */
function cutArea(line: Point[], area: Window): Point[][] {
  const own = parts([line], area, true, (i, j) => i + ' ' + j)
  const other = parts(area, [line], true, (i, j) => j + ' ' + i)
  const out: Point[][] = []
  const open = [...own, ...other].filter((p) => {
    if (p.from === undefined) out.push(p.points)
    return p.from !== undefined
  })
  // Each crossing has one part of each area. Go from part to part until the line is closed.
  const ends = new Map<string, typeof open>()
  for (const p of open) for (const name of [p.from!, p.to!]) ends.set(name, [...(ends.get(name) ?? []), p])
  const done = new Set<(typeof open)[number]>()
  for (const start of open) {
    if (done.has(start)) continue
    const points: Point[] = []
    let part: typeof start | undefined = start,
      at = start.from!
    while (part) {
      done.add(part)
      const back: boolean = part.from !== at
      points.push(...(back ? [...part.points].reverse() : part.points))
      at = back ? part.from! : part.to!
      part = ends.get(at)?.find((p) => !done.has(p))
    }
    out.push(points)
  }
  // A hole in the area stays a hole, and all other parts go in the direction of the line.
  const way = turned(line)
  const largest = area.map(turned).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)
  const holes = new Set(other.filter((p) => !p.from && turned(p.points) * largest < 0).map((p) => p.points))
  return out.map((points) =>
    turned(points) * way * (holes.has(points) ? -1 : 1) < 0 ? points.reverse() : points,
  )
}

/** The lines of some shapes as one area. For an area inside another one, `depth` is the number of areas around it. */
export const windowOf = (forms: readonly Shape['form'][], depth = 0): Window =>
  // Two shapes with the same border have no clear crossings. So each area moves by its own distance, too small to see.
  forms.flatMap((form) =>
    linesOf(form).map(({ points }) =>
      points.map(([x, y]): Point => [x + (depth + 1) * 1.37e-4, y + (depth + 1) ** 2 * 0.83e-4]),
    ),
  )

/** Keep only the part of a shape that is inside an area of any form. */
export function cut(shape: Shape, area: Window): Shape[] {
  const { fill, stroke } = shape
  const lines = linesOf(shape.form)
  const out: Shape[] = []
  if (fill) {
    const path = lines.flatMap(({ points }) =>
      points.length > 2 ? cutArea(points, area).flatMap((p) => segments(p, true)) : [],
    )
    if (path.length) out.push({ ...shape, form: { type: 'path', path }, stroke: undefined })
  }
  if (stroke) {
    const path = lines.flatMap(({ points, closed }) =>
      parts([closed ? [...points, points[0]] : points], area, false, () => '').flatMap((p) =>
        segments(p.points, false),
      ),
    )
    if (path.length) out.push({ kind: 'shape', form: { type: 'path', path }, stroke })
  }
  return out
}

const segments = (points: Point[], closed: boolean): Segment[] => [
  ...points.map((p, i): Segment => [i ? 'L' : 'M', ...p]),
  ...(closed ? [['Z'] as Segment] : []),
]

/**
 * Keep only the part of a shape that is inside a frame. A browser cuts a drawing at its edges. PowerPoint
 * does not, so a hill or a wave would go over the rest of the slide.
 */
export function clip(shape: Shape, f: Extent): Shape[] {
  const { form, fill, stroke } = shape
  const b = formBox(form)
  const e = 0.01
  if (b.x > f.x + f.width || b.y > f.y + f.height || b.x + b.width < f.x || b.y + b.height < f.y) return []
  if (
    b.x >= f.x - e &&
    b.y >= f.y - e &&
    b.x + b.width <= f.x + f.width + e &&
    b.y + b.height <= f.y + f.height + e
  )
    return [shape]
  const lines = linesOf(form)
  const out: Shape[] = []
  if (fill) {
    const path = lines.flatMap(({ points }) => {
      const part = cutSurface(points, f)
      return part.length > 2 ? segments(part, true) : []
    })
    const { width, height } = path.length ? boxOf(path) : { width: 0, height: 0 }
    if (width > e && height > e)
      out.push({
        kind: 'shape',
        form: { type: 'path', path },
        fill,
        ...(shape.evenodd ? { evenodd: true } : {}),
        ...(shape.blur ? { blur: shape.blur } : {}),
      })
  }
  if (stroke) {
    const path = lines.flatMap(({ points, closed }) =>
      cutLine(closed ? [...points, points[0]] : points, f).flatMap((part) => segments(part, false)),
    )
    if (path.length) out.push({ kind: 'shape', form: { type: 'path', path }, stroke })
  }
  return out
}
