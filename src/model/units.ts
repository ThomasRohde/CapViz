/** The units that people write in a heading or beside a number. */
export interface Unit {
  /** 1000 for `kEUR`, 1000000 for `million euro`. Without it, the text does not say it. */
  size?: number
  /** `EUR`, `USD`, `GBP`, or `kr` for the crowns of all countries. */
  currency?: string
  percent?: boolean
  /** The hours in one unit of time. */
  hours?: number
}

const currencies: readonly [string, RegExp][] = [
  ['EUR', /^(€|eur|euros?)$/],
  ['USD', /^(\$|usd|dollars?)$/],
  ['GBP', /^(£|gbp|pounds?)$/],
  ['JPY', /^(¥|jpy|yen)$/],
  ['kr', /^(kr|kroner|dkk|sek|nok)$/],
  ['CHF', /^chf$/],
  ['PLN', /^pln$/],
  ['INR', /^(₹|inr)$/],
]
const sizes: readonly [number, RegExp][] = [
  [1e3, /^('?000'?s?|k|thousands?|tsd|tausend|tusind|tusinde|t)$/],
  [1e6, /^(m|mm|mn|mln|mio|mill|millions?|millionen|millioner)$/],
  [1e9, /^(bn|b|billions?|mrd|milliarden?|milliarder|mia)$/],
]
const times: readonly [number, RegExp][] = [
  [1 / 60, /^(min|mins|minutes?|minutter|minuten)$/],
  [1, /^(h|hr|hrs|hours?|timer|stunden|std)$/],
  [24, /^(d|days?|dage|tage)$/],
  [168, /^(w|weeks?|uger|wochen)$/],
]
const glued = /^(k|t|m|mio|bn)(eur|usd|gbp|dkk|sek|nok|chf|kr)$/
/** Words that say nothing about the size: `in EUR million per year`. */
const around = /^(in|of|per|a|pr|p|pa|year|yr|annual|yearly|annually|år|jahr|årligt|the)$/
const find = <T>(list: readonly (readonly [T, RegExp])[], word: string) =>
  list.find(([, words]) => words.test(word))?.[0]

/** The unit in a text such as `EUR m`, `mio. kr.`, `kDKK` or `%`. All its words must belong to the unit. */
export function unitOf(text: string): Unit | undefined {
  const words = text.toLowerCase().match(/'?000'?s?|%|\p{Sc}|\p{L}+|[^\s.,/\-–]/gu)
  if (!words || words.length > 8) return undefined
  const unit: Unit = {}
  for (const word of words) {
    const pair = glued.exec(word)
    if (pair && !unit.currency) {
      unit.size = find(sizes, pair[1])
      unit.currency = find(currencies, pair[2])
      continue
    }
    const currency = find(currencies, word)
    const size = find(sizes, word)
    const hours = find(times, word)
    if (currency && !unit.currency) unit.currency = currency
    else if (size && !unit.size) unit.size = size
    else if (/^(%|percent|pct|prozent|procent)$/.test(word)) unit.percent = true
    else if (hours && !unit.hours) unit.hours = hours
    else if (!around.test(word)) return undefined
  }
  return Object.keys(unit).length ? unit : undefined
}

/**
 * How many of the currency are in one of a unit: 1000 for `kDKK`, `DKK k`, `DKKk`, `t.kr.`, `1.000 kr.` and `EUR (000)`.
 * It is 1 for a unit that says nothing about it.
 */
export function sizeOfUnit(unit: string): number {
  const text = unit
    .replace(/\b(eur|usd|gbp|dkk|sek|nok|chf)(k|t|m|bn)\b/gi, '$2 $1')
    .replace(/\b1[.,\s]?000\b|\(\s*'?000'?s?\s*\)/g, ' 000 ')
    .replace(/[()[\]]/g, ' ')
  return unitOf(text)?.size ?? 1
}

/** What a heading says about its column. */
export interface Heading {
  /** The heading as it is in the file, on one line. */
  text: string
  /** The heading without its unit and its scale: `Run cost 2026`. */
  base: string
  /** The words of the unit: `EUR m`. */
  unit?: string
  about: Unit
  /** The lowest and the highest value, such as 1 and 5. */
  scale?: [number, number]
  /** The time that the values are about: now, or later. */
  when?: 'now' | 'target'
}

const now =
  /^(as[\s-]?is|current|currently|now|today|actual|baseline|ist|nu|nuværende|aktuell|heute|i dag)$/i
const later =
  /^(to[\s-]?be|target|targeted|goal|desired|future|ambition|wanted|aspired|aspiration|soll|ziel|mål|ønsket|fremtidig|zukunft|planned)$/i
/** The words in a longer heading that make it a target: `Target maturity`, `Maturity goal`, `Soll-Reifegrad`. */
const laterWord =
  /(^|[^\p{L}])(to[\s-]?be|target|goal|desired|future|ambition|wanted|aspired|aspiration|soll|ziel|mål|ønsket|fremtidig)([^\p{L}]|$)|^(ziel|soll)\p{L}/iu
const scaleWords = /^(?:scale\s*)?(\d+)\s*(?:-|–|to|\.\.|til|bis)\s*(\d+)$/i
/** `1 = low, 5 = high` */
const scaleEnds = /^(\d+)\s*=[^=]*[,;/]\s*(\d+)\s*=[^=]*$/
/** A pivot table puts the kind of the sum before the name. */
const pivot =
  /^(?:sum|average|mean|max|min|count|summe|mittelwert|sum af|gennemsnit|middel)\s*(?:of|von|af|:)\s+/i

/** Take a heading apart: `Maturity (as-is, 1-5)`, `Run cost 2026 (EUR m)`, `Cost kEUR`. */
export function headingOf(raw: string): Heading {
  const text = raw.replace(/\s+/g, ' ').trim()
  const own = text.replace(pivot, '')
  const out: Heading = { text, base: own, about: {} }
  const bracket = /^(.*?\S)\s*[([]([^()[\]]*)[)\]]\s*$/.exec(own)
  if (bracket) {
    const pieces = scaleEnds.test(bracket[2].trim()) ? [bracket[2]] : bracket[2].split(/[,;]/)
    const units: string[] = []
    const rest: string[] = []
    for (const piece of pieces.map((p) => p.trim()).filter(Boolean)) {
      const scale = scaleWords.exec(piece) ?? scaleEnds.exec(piece)
      if (scale && Number(scale[1]) < Number(scale[2])) out.scale = [Number(scale[1]), Number(scale[2])]
      else if (now.test(piece)) out.when = 'now'
      else if (later.test(piece)) out.when = 'target'
      else if (unitOf(piece)) units.push(piece)
      else rest.push(piece)
    }
    // Words that are not known stay the unit, as in `Storage (TB)`.
    const unit = [...units, ...(out.scale || out.when ? [] : rest)].join(', ')
    out.base = bracket[1]
    if (unit) out.unit = unit
    out.about = unitOf(units.join(' ')) ?? {}
    if (rest.length && (out.scale || out.when || units.length)) out.base = own
  } else {
    // The heading above can have the unit: `Cost (EUR m)` over `2025`.
    const inside = /^(.*?\S)\s*\(([^()]*)\)\s+(\S.*)$/.exec(own)
    const unit = inside && unitOf(inside[2])
    if (inside && unit) {
      const rest = headingOf(inside[1] + ' ' + inside[3])
      return { ...rest, text, unit: rest.unit ?? inside[2].trim(), about: { ...unit, ...rest.about } }
    }
    // A unit at the end without brackets needs a currency or a percent sign: `Cost kEUR`, `Cost in EUR m`.
    const words = own.split(' ')
    for (let k = Math.max(1, words.length - 3); k < words.length; k++) {
      const end = words.slice(k).join(' ')
      const unit = unitOf(end)
      if (!unit || !(unit.currency || unit.percent)) continue
      out.unit = end.replace(/^(in|i)\s+/i, '')
      out.about = unit
      out.base = words
        .slice(0, k)
        .join(' ')
        .replace(/[\s,:\-–]+$/, '')
      break
    }
    if (/^%\s*\S/.test(text)) {
      out.unit = '%'
      out.about = { percent: true }
    }
    if (!out.base) out.base = own
  }
  const words = out.base.split(/[\s:_-]+/)
  if (!out.when)
    if (words.some((w) => later.test(w)) || laterWord.test(out.base)) out.when = 'target'
    else if (now.test(words[0]) || now.test(words.at(-1)!)) out.when = 'now'
  return out
}
