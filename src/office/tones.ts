import { contrast, legible, luminance, mix } from '../scene/color.js'
import { dark as night, light as day } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { faceFor } from './measure.js'
import { childOf } from './xml.js'
import type { XmlNode } from './xml.js'

/** The colours of a theme by their name, and the name that each role has on a slide. */
export interface Tones {
  scheme: Readonly<Record<string, string>>
  map: Readonly<Record<string, string>>
}

type Three = [number, number, number]
const read = (hex: string): Three => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Three
const write = (rgb: readonly number[]) =>
  '#' +
  rgb
    .map((v) =>
      Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()

function toHsl([r, g, b]: Three): Three {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    l = (max + min) / 2
  if (!d) return [0, 0, l]
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l]
}
function fromHsl([h, s, l]: Three): Three {
  const a = Math.max(0, Math.min(1, s)) * Math.min(l, 1 - l)
  return [0, 8, 4].map((n) => {
    const k = (n + h * 12) % 12
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }) as Three
}
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

/** The names that people use most. The others count as black. */
const named: Readonly<Record<string, string>> = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#FF0000',
  green: '#008000',
  blue: '#0000FF',
  yellow: '#FFFF00',
  gray: '#808080',
  grey: '#808080',
  silver: '#C0C0C0',
  navy: '#000080',
  orange: '#FFA500',
}
const kinds = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'])

/**
 * The colour in an element such as `a:solidFill`, with its changes. `own` is the colour that a style of the
 * theme has a free place for.
 */
export function colorIn(
  parent: XmlNode | undefined,
  tones: Tones,
  own?: string,
): { color: string; alpha: number } | undefined {
  const node = parent?.children.find((c) => kinds.has(c.name))
  if (!node) return undefined
  const { attrs } = node
  const val = attrs.val ?? ''
  const part = (v: string | undefined) => {
    const x = parseFloat(v ?? '') / (v?.endsWith('%') ? 100 : 100000)
    return Number.isFinite(x) ? x : 1
  }
  let color: string | undefined
  if (node.name === 'srgbClr') color = '#' + val
  else if (node.name === 'sysClr')
    color = attrs.lastClr ? '#' + attrs.lastClr : val === 'windowText' ? '#000000' : '#FFFFFF'
  else if (node.name === 'schemeClr') color = val === 'phClr' ? own : tones.scheme[tones.map[val] ?? val]
  else if (node.name === 'prstClr') color = named[val] ?? '#000000'
  else if (node.name === 'scrgbClr') color = write([attrs.r, attrs.g, attrs.b].map((v) => toGamma(part(v))))
  else color = write(fromHsl([(Number(attrs.hue) || 0) / 21600000, part(attrs.sat), part(attrs.lum)]))
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined
  let rgb = read(color)
  let alpha = 1
  for (const change of node.children) {
    const v = part(change.attrs.val)
    const hsl = () => toHsl(rgb)
    if (change.name === 'alpha') alpha = v
    else if (change.name === 'lumMod') rgb = fromHsl([hsl()[0], hsl()[1], Math.min(1, hsl()[2] * v)])
    else if (change.name === 'lumOff')
      rgb = fromHsl([hsl()[0], hsl()[1], Math.max(0, Math.min(1, hsl()[2] + v))])
    else if (change.name === 'satMod') rgb = fromHsl([hsl()[0], hsl()[1] * v, hsl()[2]])
    else if (change.name === 'tint') rgb = rgb.map((c) => toGamma(toLinear(c) * v + 1 - v)) as Three
    else if (change.name === 'shade') rgb = rgb.map((c) => toGamma(toLinear(c) * v)) as Three
    else if (change.name === 'inv') rgb = rgb.map((c) => 1 - c) as Three
  }
  return { color: write(rgb), alpha }
}

/** The mean colour of a gradient. */
export function gradientIn(fill: XmlNode, tones: Tones, own?: string) {
  const stops = (childOf(fill, 'gsLst')?.children ?? []).flatMap((s) => colorIn(s, tones, own) ?? [])
  if (!stops.length) return undefined
  const mean = [0, 1, 2].map((i) => stops.reduce((sum, s) => sum + read(s.color)[i], 0) / stops.length)
  return { color: write(mean), alpha: stops.reduce((sum, s) => sum + s.alpha, 0) / stops.length }
}

/** L, a and b, where equal steps look equal. */
function toLab(hex: string): Three {
  const [r, g, b] = read(hex).map(toLinear)
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047),
    y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
    z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** How different two colours look. Below 20, a person mixes them up when they are not side by side. */
export const distance = (a: string, b: string) => {
  const [x, y] = [toLab(a), toLab(b)]
  return Math.hypot(...x.map((v, i) => v - y[i]))
}
const chroma = (hex: string) => Math.hypot(...toLab(hex).slice(1))

/** The least contrast of an area with the ground, and the least difference between two domains. */
const seen = 2.4
const apart = 20
const most = 8

/** One colour for each domain: first the colours of the company, then their tones, then those of CapViz. */
function colorsOf(accents: readonly string[], ground: string, ink: string, spare: readonly string[]) {
  const chosen: string[] = []
  const add = (color: string) => {
    if (chosen.length >= most) return
    const c = legible(color, ground, ink, seen).toUpperCase()
    if (contrast(c, ground) < seen || distance(c, ink) < 14) return
    if (chosen.every((other) => distance(c, other) >= apart)) chosen.push(c)
  }
  // A light grey says that there is no value, so a grey must be strong.
  const strong = accents.filter((c) => chroma(c) >= 10)
  strong.forEach(add)
  const own = [...chosen]
  for (const c of own) add(mix(c, ink, 0.45))
  for (const c of own) add(mix(c, ground, 0.4))
  for (const c of accents) if (chroma(c) < 10 && contrast(c, ground) >= 4.5) add(c)
  spare.forEach(add)
  return chosen.length ? chosen : [...spare]
}

/** The colours and the fonts of a template as a theme for the drawings. */
export function themeFor(o: {
  ground: string
  ink: string
  accents: readonly string[]
  font: string
}): Theme {
  const ground = o.ground.toUpperCase()
  const dark = contrast(ground, '#FFFFFF') > contrast(ground, '#000000')
  const base = dark ? night : day
  // The text colour of the company, when it is easy to read here.
  const ink = contrast(o.ink, ground) >= 7 ? o.ink : dark ? '#FFFFFF' : base.ink
  const domains = colorsOf(o.accents, ground, ink, base.domains)
  const accent = legible(o.accents.find((c) => chroma(c) >= 10) ?? base.accent, ground, ink)
  // A problem must not have the colour of the company.
  const alerts = dark ? ['#F2935A', '#FF6B6B', '#F5C542'] : ['#B4500B', '#B3261E', '#8A1C6B']
  const alert = alerts.find((c) => distance(c, accent) >= 25) ?? alerts[0]
  // Low to high goes from the ground to the ink, so each step is stronger than the one before it.
  const hue = o.accents.find((c) => chroma(c) >= 10 && distance(c, base.heat[2]) >= 40)
  const middle = hue && legible(hue, ground, ink, 3.6)
  const steps = middle
    ? [
        mix(ground, middle, 0.12),
        mix(ground, middle, 0.34),
        mix(ground, middle, 0.62),
        middle,
        mix(middle, ink, 0.4),
        mix(middle, ink, 0.72),
      ]
    : []
  const light = (c: string) => luminance(c) * (dark ? 1 : -1)
  const even = steps.length > 0 && steps.every((c, i) => !i || light(c) > light(steps[i - 1]) + 0.004)
  return {
    ...base,
    name: 'template',
    ground,
    surface: dark
      ? mix(ground, ink, 0.07)
      : luminance(ground) > 0.85
        ? ground
        : mix(ground, '#FFFFFF', 0.6),
    ink,
    quiet: legible(mix(ink, ground, 0.35), ground, ink, 5),
    line: mix(ground, ink, 0.18),
    accent,
    alert: legible(alert, ground, ink),
    domains,
    members: domains.length > 3 ? [...domains.slice(2), ...domains.slice(0, 2)] : domains,
    scale: even ? steps : base.scale,
    fonts: { label: faceFor(o.font), body: faceFor(o.font) },
  }
}
