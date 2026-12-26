import { headingOf, unitOf } from '../office/units.js'
import { empty, sameValue } from './match.js'
import type { BandsInput, MeasureInput } from './types.js'

/** From a number of the file to a number of the model: divided by `by`, and then `plus` more. */
export interface UnitWay {
  by: number
  plus?: number
}

/** The answer to a question about a unit or a scale. */
export interface UnitAnswer extends Partial<UnitWay> {
  /**
   * `convert`: the values get the unit of the model. `take`: the full column of the model gets the unit of the file.
   * `leave`: the values stay out.
   */
  do: 'convert' | 'take' | 'leave'
  /** The unit or the scale in the model and in the file, from the question. For others, CapViz asks again. */
  mine?: string
  theirs?: string
  /** Nothing in the file said it. So the numbers must tell the same before this answer counts for a later file. */
  quiet?: boolean
}

/** What the numbers of a column are, from its unit, its scale or its heading. */
export interface Unit {
  /** For a person: `EUR m`, `1 to 5` or `%`. */
  text?: string
  scale?: readonly [number, number]
  /** `EUR`, or the words that are not a size. */
  what?: string
  /** 1000 for `kEUR`. */
  size?: number
  /** A currency, a percentage or a time. Other words can be two names of the same thing. */
  sure?: boolean
  money?: boolean
}

/** `1-10` at the end of a heading. `2025-2026` is not a scale. */
const ends = /(?:^|[\s([,:])([01])\s*(?:-|–|to|til|bis)\s*(\d{1,3})\s*[)\]]?\s*$/i
const outOf = /^(?:out of|of|ud af|af|von|max\.?|\/)\s*(\d+)$/i
const crowns = ['DKK', 'SEK', 'NOK']

/** The unit in a heading, only when all its words are known. */
const headed = (label: string) => {
  const h = headingOf(label)
  return Object.keys(h.about).length || h.scale ? h : undefined
}
/** The heading without its unit and its scale: `Maturity 1-10` or `Cost (EUR m)`. */
export const bareHeading = (label: string) =>
  headed(label)?.base ?? label.replace(ends, '').replace(/[\s([,:]+$/, '')

export function unitFrom(m: MeasureInput | undefined, label = ''): Unit {
  const head = headed(label)
  const text = String((empty(m?.unit) ? head?.unit : m!.unit) ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  const [low, high] = m?.domain ?? []
  const [, first, last] = ends.exec(text) ?? ends.exec(label) ?? []
  const top = Number(outOf.exec(text)?.[1])
  const given: Unit['scale'] =
    low! < high!
      ? [low, high]
      : top
        ? [0, top]
        : (head?.scale ?? (first ? [Number(first), Number(last)] : undefined))
  const out: Unit = text ? { text } : {}
  const words: string[] = []
  let rest = text
  // `1.000 kr.` is a size too.
  const zeros = /(?:^|\s)1((?:[.,' ]?000)+)(?=\s|$)/.exec(text)
  if (zeros) {
    out.size = 1000 ** zeros[1].match(/000/g)!.length
    rest = text.replace(zeros[0], ' ')
  }
  for (const word of rest.match(/'?000'?s?|%|\p{Sc}|\p{L}+/gu) ?? []) {
    const unit = unitOf(word)
    if (unit?.size) out.size ??= unit.size
    if (unit?.currency) {
      const crown = /dkk|sek|nok/i.exec(word)?.[0].toUpperCase()
      Object.assign(out, { what: crown ?? unit.currency, sure: true, money: true })
    } else if (unit?.hours) {
      // An hour has 60 minutes. A day of work has 7 or 8 hours, or 24.
      Object.assign(out, { what: unit.hours > 1 ? unit.hours + ' h' : 'h', sure: true })
      out.size ??= Math.min(1, unit.hours)
    } else if (unit?.percent) Object.assign(out, { what: '%', sure: true })
    // `per` and `year` say nothing about the size.
    else if (!unit && !unitOf(word + ' %')) words.push(word.toLowerCase().replace(/s$/, ''))
  }
  if (!out.what && words.length) out.what = words.join(' ')
  if (out.what && out.sure) out.size ??= 1
  if (out.what === '%') return { ...out, text: '%', scale: given ?? [0, 100] }
  // The domain of an amount is only the length of an axis.
  if (!given || out.sure || out.size) return out
  return { ...out, text: given.join(' to '), scale: given }
}

/** What is between two units: another scale, another size, or two things that need a rate. */
export type Between = 'same' | 'unknown' | 'scale' | 'size' | 'rate' | 'words'
export function between(a: Unit, b: Unit): Between {
  if (!a.text || !b.text) return 'unknown'
  if (a.scale && b.scale) return a.scale[1] === b.scale[1] ? 'same' : 'scale'
  if (a.scale || b.scale) return (a.scale ? b : a).sure ? 'rate' : 'unknown'
  const crown = (x: Unit, y: Unit) => x.what === 'kr' && crowns.includes(y.what!)
  if (a.what && b.what && a.what !== b.what && !crown(a, b) && !crown(b, a))
    return a.sure || b.sure ? 'rate' : 'words'
  if (a.size && b.size) return a.size === b.size ? 'same' : 'size'
  return a.size === b.size || sameValue(a.text, b.text) ? 'same' : 'words'
}

/** The ways from one scale to another, the most usual one first: with the same top, or with the same two ends. */
export function waysBetween(from: readonly [number, number], to: readonly [number, number]): UnitWay[] {
  const by = (from[1] - from[0]) / (to[1] - to[0])
  const plus = round(to[0] - from[0] / by)
  const both: UnitWay = { by, ...(plus && { plus }) }
  if (from[1] <= 0 || to[1] <= 0) return [both]
  const top: UnitWay = { by: from[1] / to[1] }
  // 8 of 10 is 4 of 5. But 0 to 4 and 1 to 5 have the same five steps.
  return exact(top.by) ? [top, both] : [both, top]
}

const round = (v: number, digits = 12) => Number(v.toPrecision(digits))
const exact = (by: number) => Number.isInteger(round(by)) || Number.isInteger(round(1 / by))
/** A rate does not make more digits than a person can use. */
const digits = (w: UnitWay) => (w.plus || !exact(w.by) ? 6 : 12)

/** A number of the file in the unit of the model. A scale has no value below its lowest one. */
export const convert = (v: number, w: UnitWay, low = -Infinity) =>
  Math.max(low, round(v / w.by + (w.plus ?? 0), digits(w)))
/** A number of the model in the unit of the file. */
export const back = (v: number, w: UnitWay) => round((v - (w.plus ?? 0)) * w.by, digits(w))

/** The number of decimals that almost all of these numbers have. */
export function decimalsOf(values: readonly number[]) {
  const all = values.map(decimals).sort((a, b) => a - b)
  return all[Math.floor((all.length - 1) * 0.9)] ?? 0
}
const decimals = (v: number) => (Number.isInteger(v) ? 0 : (/\.(\d+)$/.exec(String(v))?.[1].length ?? 0))
/** True when a file with these decimals writes `v` as `raw`. */
export const near = (v: number, raw: number, common: number) =>
  Math.abs(v - raw) <= 0.5001 * 10 ** -Math.max(common, decimals(raw)) + 1e-9 * Math.abs(raw)

/** The limits for the colours in another unit. */
export function bandsIn(bands: BandsInput, f: (v: number) => number): BandsInput {
  const all = (list: readonly number[]) => list.map((v) => (typeof v === 'number' ? f(v) : v))
  if (!Array.isArray(bands)) {
    const own = bands as Extract<BandsInput, { limits: readonly number[] }>
    return Array.isArray(own.limits) ? { ...own, limits: all(own.limits) } : bands
  }
  return (bands as readonly unknown[]).map((b) =>
    typeof b === 'number'
      ? f(b)
      : b && typeof (b as { below?: unknown }).below === 'number'
        ? { ...b, below: f((b as { below: number }).below) }
        : b,
  ) as unknown as BandsInput
}
