import type { Box } from '../scene/geometry.js'

/** The part of a sheet that shows a box in full, in the shape of the sheet. */
export function windowOn(box: Box, width: number, height: number, margin = 0.02): Box {
  const w = Math.max(box.width, (box.height * width) / height) * (1 + 2 * margin)
  if (w >= width) return { x: 0, y: 0, width, height }
  const h = (w * height) / width
  return inside(
    { x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - h / 2, width: w, height: h },
    width,
    height,
  )
}

/** Keep a window on the sheet. */
export function inside(b: Box, width: number, height: number): Box {
  const w = Math.min(b.width, width),
    h = Math.min(b.height, height)
  return {
    x: Math.max(0, Math.min(width - w, b.x)),
    y: Math.max(0, Math.min(height - h, b.y)),
    width: w,
    height: h,
  }
}

/**
 * The smoothest way from one window to another: it goes up when the way is long, moves, and comes
 * down again. From "Smooth and efficient zooming and panning" by Van Wijk and Nuij, 2003.
 */
export function flight(a: Box, b: Box): { length: number; at: (t: number) => Box } {
  const rho = Math.SQRT2
  const shape = a.height / a.width
  const ax = a.x + a.width / 2,
    ay = a.y + a.height / 2
  const dx = b.x + b.width / 2 - ax,
    dy = b.y + b.height / 2 - ay
  const far = Math.hypot(dx, dy)
  const box = (x: number, y: number, w: number): Box => ({
    x: x - w / 2,
    y: y - (w * shape) / 2,
    width: w,
    height: w * shape,
  })
  if (far < a.width * 1e-4) {
    const length = Math.log(b.width / a.width) / rho
    return {
      length: Math.abs(length),
      at: (t) => box(ax + t * dx, ay + t * dy, a.width * Math.exp(rho * t * length)),
    }
  }
  const [u, v] = [a.width, b.width]
  const turn = (w: number, sign: number) => {
    const q = (v * v - u * u + sign * 4 * far * far) / (2 * w * 2 * far)
    return Math.log(Math.sqrt(q * q + 1) - q)
  }
  const r0 = turn(u, 1),
    r1 = turn(v, -1)
  const length = (r1 - r0) / rho
  const ch = Math.cosh(r0),
    sh = Math.sinh(r0)
  return {
    length: Math.abs(length),
    at: (t) => {
      const s = rho * t * length + r0
      const part = (u / (2 * far)) * (ch * Math.tanh(s) - sh)
      return box(ax + part * dx, ay + part * dy, (u * ch) / Math.cosh(s))
    },
  }
}
