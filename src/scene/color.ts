type Rgb = [number, number, number]
const read = (hex: string): Rgb => {
  const h = hex.length === 4 ? hex.replace(/[^#]/g, (c) => c + c) : hex
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
}
const write = (rgb: number[]) =>
  '#' +
  rgb
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')

/** A colour on the line from `a` to `b`. */
export function mix(a: string, b: string, t: number) {
  const x = read(a),
    y = read(b)
  return write(x.map((v, i) => v + (y[i] - v) * t))
}

/** A colour from a list of stops, with `t` from 0 to 1. */
export function ramp(stops: readonly string[], t: number) {
  const p = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(p))
  return mix(stops[i], stops[i + 1], p - i)
}

export function luminance(hex: string) {
  const [r, g, b] = read(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** The text colour that is easiest to read on `ground`. White wins when it is good enough. */
export function readable(ground: string, dark = '#102B35', light = '#FFFFFF') {
  const l = contrast(ground, light)
  return l >= 4.5 || l > contrast(ground, dark) ? light : dark
}

/** Move `color` towards `ink` until it is readable on `ground`. */
export function legible(color: string, ground: string, ink: string, ratio = 4.5) {
  let c = color
  for (let t = 0.1; t <= 1 && contrast(c, ground) < ratio; t += 0.1) c = mix(color, ink, t)
  return c
}

/**
 * A ground on which text is easy to read. Between two tones, neither a dark nor a light text has enough
 * contrast. A ground in that range moves to its nearest edge, so an order of tones stays the same.
 */
export function carry(ground: string, dark = '#102B35', light = '#FFFFFF', ratio = 4.55) {
  if (contrast(ground, light) >= ratio || contrast(ground, dark) >= ratio) return ground
  for (let t = 0.02; t < 0.6; t += 0.02) {
    const deeper = mix(ground, '#000000', t)
    if (contrast(deeper, light) >= ratio) return deeper
    const paler = mix(ground, '#FFFFFF', t)
    if (contrast(paler, dark) >= ratio) return paler
  }
  return ground
}
