// The stage: one model, always the same capabilities. It reads the outline of
// each capability from the SVG of a view, and turns the outlines of one view
// into the outlines of the next. At rest you see the SVG that the library made.

const POINTS = 56
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const lerp = (a, b, t) => a + (b - a) * t

const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
const known = new Map()
// Any CSS colour as [r, g, b, a]. Gradients and "none" give null.
export function rgba(color) {
  if (!color || color === 'none' || color.startsWith('url')) return null
  if (!known.has(color)) {
    swatch.clearRect(0, 0, 1, 1)
    swatch.fillStyle = '#000'
    swatch.fillStyle = color
    swatch.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data
    known.set(color, [r, g, b, a / 255])
  }
  return known.get(color)
}
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))
export const css = ([r, g, b, a = 1]) => `rgb(${r | 0} ${g | 0} ${b | 0} / ${a.toFixed(3)})`

function area(p) {
  let sum = 0
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) sum += p[j] * p[i + 1] - p[i] * p[j + 1]
  return sum / 2
}

// Walk round a shape in equal steps, in the coordinates of the drawing.
function outline(shape, toRoot) {
  // A mark without a size, such as a circle with radius 0, has no outline.
  const { width, height } = shape.getBBox()
  if (!width || !height) return null
  const length = shape.getTotalLength()
  const p = new Float32Array(POINTS * 2)
  for (let i = 0; i < POINTS; i++) {
    const q = shape.getPointAtLength((i / POINTS) * length)
    p[2 * i] = toRoot.a * q.x + toRoot.c * q.y + toRoot.e
    p[2 * i + 1] = toRoot.b * q.x + toRoot.d * q.y + toRoot.f
  }
  let cx = 0
  let cy = 0
  for (let i = 0; i < p.length; i += 2) {
    cx += p[i] / POINTS
    cy += p[i + 1] / POINTS
  }
  // The same direction and the same first corner in every view. Without this,
  // shapes turn inside out on the way.
  const forward = area(p) >= 0
  let first = 0
  let best = Infinity
  for (let i = 0; i < POINTS; i++) {
    const turn = Math.abs(Math.atan2(p[2 * i + 1] - cy, p[2 * i] - cx) + (3 * Math.PI) / 4)
    if (turn < best) {
      best = turn
      first = i
    }
  }
  const out = new Float32Array(POINTS * 2)
  for (let i = 0; i < POINTS; i++) {
    const k = (((forward ? first + i : first - i) % POINTS) + POINTS) % POINTS
    out[2 * i] = p[2 * k] - cx
    out[2 * i + 1] = p[2 * k + 1] - cy
  }
  return { cx, cy, p: out }
}

const shapes = 'path,rect,circle,ellipse,polygon'
function body(group) {
  if (group.matches(shapes)) return group
  const named = group.querySelector('[data-mark]')
  if (named) return named.matches(shapes) ? named : named.querySelector(shapes)
  let best = null
  let size = -1
  for (const el of group.querySelectorAll(shapes)) {
    const style = getComputedStyle(el)
    if (style.fill === 'none' || style.fillOpacity === '0') continue
    const box = el.getBBox()
    if (box.width * box.height > size) {
      size = box.width * box.height
      best = el
    }
  }
  return best
}

// Read every capability of a drawn view.
export function read(svg, fallback = () => '#087961', colors = null) {
  const base = svg.getScreenCTM()
  if (!base) return new Map()
  const back = base.inverse()
  const marks = new Map()
  for (const group of svg.querySelectorAll('[data-cap]')) {
    const id = group.dataset.cap
    const shape = body(group)
    if (!shape) continue
    const line = outline(shape, back.multiply(shape.getScreenCTM()))
    if (!line) continue
    const style = getComputedStyle(shape)
    let alpha = +style.opacity * +style.fillOpacity
    for (let el = shape.parentElement; el && el !== svg; el = el.parentElement)
      alpha *= +getComputedStyle(el).opacity
    const own = colors?.get(id)
    if (own) alpha = 1
    const fill = own ?? rgba(style.fill) ?? rgba(fallback(id))
    const stroke = rgba(style.stroke)
    const size = Math.abs(area(line.p))
    const old = marks.get(id)
    // A capability can be on a view more than once. The largest mark speaks for it.
    if (old && old.size >= size) continue
    marks.set(id, {
      ...line,
      size,
      fill: [fill[0], fill[1], fill[2], fill[3] * alpha],
      stroke: stroke && parseFloat(style.strokeWidth) > 0 ? stroke : null,
    })
  }
  return marks
}

// Place a drawing inside a pane of the stage.
export function fit(box, pane, grow = 1) {
  const s = Math.min(pane.w / box.width, pane.h / box.height) * grow
  return {
    s,
    x: pane.x + (pane.w - box.width * s) / 2 - box.x * s,
    y: pane.y + (pane.h - box.height * s) / 2 - box.y * s,
  }
}

// Draw every capability between scene a and scene b. The value t goes from 0 to 1.
export function between(
  ctx,
  a,
  b,
  t,
  order,
  { stagger = 0.42, bend = 0.16, edge = [255, 255, 255, 0.55] } = {},
) {
  const n = order.length
  const p = new Float32Array(POINTS * 2)
  order.forEach((id, i) => {
    const m = a.marks.get(id)
    const q = b.marks.get(id)
    if (!m && !q) return
    const wait = (i / n) * stagger
    const k = ease(clamp((t - wait) / (1 - stagger)))
    // A capability that is not in one of the views grows or fades in its place.
    const from = m ?? { ...q, p: null, fill: [...q.fill.slice(0, 3), 0] }
    const to = q ?? { ...m, p: null, fill: [...m.fill.slice(0, 3), 0] }
    const A = m ? a.place : b.place
    const B = q ? b.place : a.place
    const x0 = from.cx * A.s + A.x
    const y0 = from.cy * A.s + A.y
    const x1 = to.cx * B.s + B.x
    const y1 = to.cy * B.s + B.y
    const arc = Math.sin(Math.PI * k) * bend
    const x = lerp(x0, x1, k) - (y1 - y0) * arc
    const y = lerp(y0, y1, k) + (x1 - x0) * arc
    for (let j = 0; j < p.length; j++)
      p[j] = lerp((from.p ? from.p[j] : 0) * A.s, (to.p ? to.p[j] : 0) * B.s, k)
    ctx.beginPath()
    ctx.moveTo(x + p[0], y + p[1])
    for (let j = 2; j < p.length; j += 2) ctx.lineTo(x + p[j], y + p[j + 1])
    ctx.closePath()
    ctx.fillStyle = css(mix(from.fill, to.fill, k))
    ctx.fill()
    const line = mix(from.stroke ?? edge, to.stroke ?? edge, k)
    ctx.strokeStyle = css([
      line[0],
      line[1],
      line[2],
      line[3] * Math.min(1, lerp(from.fill[3], to.fill[3], k) * 1.5),
    ])
    ctx.lineWidth = 1
    ctx.stroke()
  })
}
