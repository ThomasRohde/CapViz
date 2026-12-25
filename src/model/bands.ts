import type { Band, BandInput, BandsInput } from './types.js'

/** The colour names that a person writes in a sheet. For another colour, write its number, such as `#0A3D62`. */
const colours: Readonly<Record<string, string>> = {
  black: '#000000',
  white: '#FFFFFF',
  grey: '#808080',
  gray: '#808080',
  silver: '#C0C0C0',
  red: '#C62828',
  maroon: '#800000',
  brown: '#795548',
  orange: '#EF6C00',
  gold: '#D9A400',
  yellow: '#FDD835',
  olive: '#808000',
  green: '#2E7D32',
  lime: '#9CCC3C',
  teal: '#00796B',
  cyan: '#00ACC1',
  blue: '#1565C0',
  navy: '#0A2A5E',
  purple: '#6A3FA0',
  pink: '#D8437A',
}

/** A colour as `#RRGGBB`, or `undefined` for a text that is not a colour. */
export function colorOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim().toLowerCase()
  if (Object.hasOwn(colours, text)) return colours[text]
  const hex = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(text)?.[1] ?? /^#([0-9a-f]{3})$/.exec(text)?.[1]
  if (hex) return '#' + (hex.length === 3 ? hex.replace(/./g, '$&$&') : hex).toUpperCase()
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/][^)]*)?\)$/.exec(text)
  const parts = rgb?.slice(1).map(Number)
  if (!parts || parts.some((v) => v > 255)) return undefined
  return '#' + parts.map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('')
}

/** For these roles, a high value is a problem. For all others, a high value is good. */
const worse = new Set(['risk', 'cost', 'assessed', 'load', 'restart'])

/** The names of the colours that CapViz uses when bands have only limits, from bad to good. */
export const grades = ['Dark red', 'Red', 'Orange', 'Amber', 'Yellow', 'Green'] as const
/** The words for a grade in a cell, such as `Amber`. They are English, Danish and German. */
const gradeWords: readonly (readonly string[])[] = [
  ['dark red', 'mørkerød', 'dunkelrot'],
  ['red', 'rød', 'rot'],
  ['orange'],
  ['amber', 'yellow', 'gul', 'gelb'],
  [],
  ['green', 'grøn', 'grün'],
]
/** The places in `grades` for some names. Nothing when these names are not the colours of a traffic light. */
export function gradesOf(names: readonly string[]): (number | undefined)[] | undefined {
  const found = names.map((name) => {
    const at = gradeWords.findIndex((words) => words.includes(name.trim().toLowerCase()))
    return at < 0 ? undefined : at
  })
  return found.filter((at) => at !== undefined).length > 1 ? found : undefined
}
/** The grades for each number of bands. */
const steps: readonly (readonly number[])[] = [
  [],
  [5],
  [1, 5],
  [1, 3, 5],
  [1, 2, 4, 5],
  [1, 2, 3, 4, 5],
  [0, 1, 2, 3, 4, 5],
]

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Read the bands of a measure: only limits, or a list with a limit, a label and a colour for each band. The
 * result is a sentence when CapViz cannot use them.
 */
export function readBands(
  input: BandsInput,
  role: string | undefined,
  high?: unknown,
): { bands: Band[]; notes: string[] } | string {
  const own =
    !Array.isArray(input) && input && typeof input === 'object'
      ? (input as { limits?: unknown; high?: unknown })
      : undefined
  const list = (own ? own.limits : input) as readonly unknown[]
  const way = own?.high ?? high
  if (!Array.isArray(list) || !list.length) return 'needs a list of limits, for example [2, 3.5]'
  if (way !== undefined && way !== 'good' && way !== 'bad')
    return 'has a `high` that is not "good" or "bad"'
  const bad = way === undefined ? worse.has(role ?? '') : way === 'bad'
  const notes: string[] = []
  const short = list.every(finite)
  let parts: BandInput[]
  if (short) parts = [...list.map((below) => ({ below })), {}]
  else {
    if (!list.every((b) => b && typeof b === 'object')) return 'mixes limits and other values'
    parts = list as BandInput[]
    if (parts.slice(0, -1).some((b) => !finite(b.below)))
      return 'needs a number in `below` for each band but the last one'
    const last = parts[parts.length - 1]
    // A list can end with a limit. Then the values above it need a band too.
    if (last.below !== undefined && !finite(last.below)) return 'has a `below` that is not a number'
    if (last.below !== undefined) parts = [...parts, {}]
  }
  const limits = parts.slice(0, -1).map((b) => b.below!)
  if (limits.some((v, i) => i && v <= limits[i - 1])) return 'needs limits that go up'
  if (short && limits.length > 5) return 'has more than 5 limits. Give a label and a colour for each band'
  const own5 = steps[Math.min(parts.length, 6)]
  const bands = parts.map((b, i): Band => {
    const place = bad ? parts.length - 1 - i : i
    const grade = own5[Math.round((place / Math.max(1, parts.length - 1)) * (own5.length - 1))]
    const color = colorOf(b.color)
    if (b.color !== undefined && !color)
      notes.push('has a colour that CapViz does not know: ' + JSON.stringify(b.color))
    const label = typeof b.label === 'string' && b.label.trim() ? b.label.trim() : undefined
    return {
      label: label ?? grades[grade],
      named: label !== undefined,
      color,
      grade,
      from: i ? limits[i - 1] : undefined,
      below: limits[i],
      worst: place === 0,
    }
  })
  return { bands, notes }
}

/** The band of a value. A value that is exactly on a limit is in the higher band. */
export const bandOf = (bands: readonly Band[], value: number): Band =>
  bands.find((b) => b.below === undefined || value < b.below) ?? bands[bands.length - 1]
