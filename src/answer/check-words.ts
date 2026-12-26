// The words and the numbers of a sentence. A person writes one number in many ways: 28 %, "a quarter", EUR 1.2m.
import { sizeOfUnit } from '../model/units.js'

/** A word, a number or a sign, with its place in the text. */
export interface Token {
  text: string
  /** Small letters without accents and without the s at the end, so that `Payment` finds `Payments`. */
  stem: string
  low: string
  from: number
  to: number
  /** No space before it. */
  glued: boolean
  number: boolean
}

export const lower = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** A name that starts with one capital letter gets a small one, but `AI` stays. */
export const small = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s)
export const stem = (low: string) =>
  low.length > 3 && low.endsWith('s') && !low.endsWith('ss')
    ? low.length > 4 && low.endsWith('ies')
      ? low.slice(0, -3) + 'y'
      : low.slice(0, -1)
    : low

const parts =
  /\d+(?:[,\u00a0\u202f]\d{3})+(?:\.\d+)?(?!\d)|\d+(?:[.,]\d+)?|[\p{L}\p{M}][\p{L}\p{M}\p{N}]*(?:[’']t\b)?|[’']s\b|[^\s]/gu

export function tokensOf(text: string): Token[] {
  const out: Token[] = []
  let end = -1
  for (const m of text.matchAll(parts)) {
    const low = lower(m[0]).replace(/’/g, "'")
    out.push({
      text: m[0],
      low,
      stem: stem(low),
      from: m.index,
      to: m.index + m[0].length,
      glued: m.index === end,
      number: /^\d/.test(low),
    })
    end = m.index + m[0].length
  }
  return out
}

/** A number of a sentence, with what the writer says about how exact it is. */
export interface Quantity {
  /** With `million` and its kind. A percentage and a fraction are a part of 1. */
  value: number
  /** The number in front of `million`, as it stands in the text. */
  digits: number
  scale: number
  decimals: number
  kind: 'number' | 'percent' | 'fraction' | 'times'
  /** A word, such as `twelve` or `a quarter`. */
  word: boolean
  sign: '=' | '~' | 'almost' | 'over' | '<' | '<=' | '>' | '>='
  currency?: string
  /** The place of all its words, and of the number alone. */
  at: [number, number]
  bare: [number, number]
}

const ones =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  )
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const small10 = (w: string) => ones.indexOf(w)
const tenOf = (w: string) => (tens.indexOf(w) + 2) * 10 * Number(tens.includes(w))

const scales: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  tusind: 1e3,
  m: 1e6,
  mn: 1e6,
  mm: 1e6,
  mio: 1e6,
  mill: 1e6,
  mil: 1e6,
  million: 1e6,
  bn: 1e9,
  b: 1e9,
  mia: 1e9,
  mrd: 1e9,
  billion: 1e9,
  milliard: 1e9,
}
/** Scales of one or two letters. They count only close to a number or beside a currency. */
const letters = ['k', 'm', 'mn', 'mm', 'mil', 'bn', 'b']

const currencies: Readonly<Record<string, string>> = {
  '€': 'EUR',
  eur: 'EUR',
  euro: 'EUR',
  $: 'USD',
  usd: 'USD',
  dollar: 'USD',
  '£': 'GBP',
  gbp: 'GBP',
  pound: 'GBP',
  dkk: 'DKK',
  sek: 'SEK',
  nok: 'NOK',
  chf: 'CHF',
  franc: 'CHF',
  jpy: 'JPY',
  yen: 'JPY',
  kr: 'KR',
  krone: 'KR',
  kroner: 'KR',
  krona: 'KR',
  kronor: 'KR',
  crown: 'KR',
}
export const currencyOf = (t: Token | undefined) => t && (currencies[t.low] ?? currencies[t.stem])

/** Read a unit such as `million euro`, `EUR m`, `DKK mio` or `t€`. */
export function unitOf(unit: string): { scale: number; currency?: string; scaled: boolean } {
  let scale = 1,
    scaled = false,
    currency: string | undefined
  for (const t of tokensOf(unit)) {
    const money = currencyOf(t)
    const joined = /^([mkt])(eur|usd|gbp|dkk|sek|nok|chf)$/.exec(t.low)
    const by = joined ? { m: 1e6, k: 1e3, t: 1e3 }[joined[1]] : (scales[t.low] ?? scales[t.stem])
    if (money || joined) currency = money ?? currencies[joined![2]]
    if (by) {
      scale *= by
      scaled = true
    }
  }
  // `t.kr.`, `DKKk` and `1.000 kr.` are not in the words of a sentence, but they are the unit of a column.
  const size = scaled ? 1 : sizeOfUnit(unit)
  return size > 1 ? { scale: size, currency, scaled: true } : { scale, currency, scaled }
}

const phrases = (text: string) => text.split('|').map((p) => p.trim().split(' '))
/** Words before a number. The longest ones come first. */
const before: [Quantity['sign'], string[][]][] = [
  ['>=', phrases('no less than|not less than|no fewer than|not fewer than|at least|a minimum of|≥|> =')],
  ['<=', phrases('no more than|not more than|at most|a maximum of|up to|≤|< =')],
  [
    'over',
    phrases('slightly more than|a little more than|a little over|slightly over|just over|just above'),
  ],
  [
    'almost',
    phrases(
      'slightly less than|a little less than|a little under|slightly under|just under|just below|almost|nearly|not quite',
    ),
  ],
  ['>', phrases('well over|far more than|much more than|more than|greater than|higher than|over|above|>')],
  ['<', phrases('far less than|much less than|less than|fewer than|lower than|well under|under|below|<')],
  ['~', phrases('close to|about|around|roughly|approximately|approx|some|circa|ca|c|~')],
  ['=', phrases('exactly|precisely|a total of|as much as|as many as|=')],
]
const after: [Quantity['sign'], string[][]][] = [
  ['>=', phrases('or more|or higher|or above|or better|or over|and above|and more|and higher|and over|+')],
  ['<=', phrases('or less|or lower|or below|or fewer|or worse|or under|and below|and lower|and under')],
]
const fits = (tokens: readonly Token[], i: number, words: readonly string[]) =>
  words.every((w, k) => tokens[i + k]?.low === w)
function phraseAt(tokens: readonly Token[], i: number, table: typeof before) {
  let best: { sign: Quantity['sign']; length: number } | undefined
  for (const [sign, list] of table)
    for (const words of list)
      if (words.length > (best?.length ?? 0) && fits(tokens, i, words))
        best = { sign, length: words.length }
  return best
}

/** `or more` after a number and its unit. */
export const trailAt = (tokens: readonly Token[], i: number) => phraseAt(tokens, i, after)

const parted: Readonly<Record<string, number>> = {
  half: 2,
  halve: 2,
  third: 3,
  quarter: 4,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
}

/** A number in words, without `million`. */
function spoken(tokens: readonly Token[], i: number): { value: number; end: number } | undefined {
  const w = tokens[i]?.low
  if (w === undefined) return undefined
  if (w === 'dozen') return { value: 12, end: i + 1 }
  let value = -1,
    end = i
  if (small10(w) >= 0) {
    value = small10(w)
    end = i + 1
  } else if (tens.includes(w)) {
    value = tenOf(w)
    end = i + 1
    const k = tokens[end]?.low === '-' ? end + 1 : end
    const one = small10(tokens[k]?.low ?? '')
    if (one > 0 && one < 10) {
      value += one
      end = k + 1
    }
  } else if (
    w === 'a' &&
    ['dozen', 'hundred', 'thousand', 'million', 'billion'].includes(tokens[i + 1]?.low)
  ) {
    value = 1
    end = i + 1
  } else if (w === 'hundred') return { value: 100, end: i + 1 }
  if (value < 0) return undefined
  if (tokens[end]?.low === 'dozen') return { value: value * 12, end: end + 1 }
  if (tokens[end]?.low === 'hundred') {
    value *= 100
    end++
    const rest = spoken(tokens, tokens[end]?.low === 'and' ? end + 1 : end)
    if (rest && rest.value < 100) return { value: value + rest.value, end: rest.end }
  }
  return { value, end }
}

const decimalsOf = (text: string) =>
  /[.,](\d+)$/.exec(text.replace(/[,\u00a0\u202f](?=\d{3}(?:\D|$))/g, ''))?.[1].length ?? 0
const read = (text: string) =>
  Number(text.replace(/[,\u00a0\u202f](?=\d{3}(?:\D|$))/g, '').replace(',', '.'))

/** Read the number that starts at a token, with the words around it. `end` is the token after it. */
export function quantityAt(
  tokens: readonly Token[],
  start: number,
): { q: Quantity; end: number } | undefined {
  const lead = phraseAt(tokens, start, before)
  let i = start + (lead?.length ?? 0)
  // `More than the 19 smallest`
  if (lead && tokens[i]?.low === 'the') i++
  const first = i
  let currency = currencyOf(tokens[i])
  if (currency) i++
  // A minus stands close to its number, and it has a space before it.
  const minus = /^[-−–]$/.test(tokens[i]?.low ?? '') && !tokens[i].glued && !!tokens[i + 1]?.glued
  if (minus && tokens[i + 1].number) i++
  const t = tokens[i]
  if (!t) return undefined
  let value: number,
    decimals = 0,
    scale = 1,
    word = false,
    kind: Quantity['kind'] = 'number',
    end: number
  let made: { value: number; end: number } | undefined

  // `a quarter`, `two thirds`, `half`: a part of a whole. `The third` is a place in a row.
  const part = (k: number, needsOf: boolean) => {
    const d = parted[tokens[k]?.stem ?? ''] ?? parted[tokens[k]?.low ?? '']
    if (!d) return undefined
    const next = tokens[k + 1]
    const free = !next || !/^[\p{L}\p{N}]/u.test(next.low) || ['of', 'more', 'less'].includes(next.low)
    return needsOf && d > 2 && !free ? undefined : d
  }
  const w = t.low
  if (w === 'half' && (tokens[i + 1]?.low === 'as' || tokens[i + 1]?.low === 'the')) {
    if (tokens[i + 1].low === 'as') {
      made = { value: 0.5, end: i + 1 }
      kind = 'times'
    }
  }
  // `Half a point`, `half a million`
  if (!made && w === 'half' && tokens[i + 1]?.low === 'a') {
    made = { value: 0.5, end: i + 2 }
    decimals = 1
    word = true
  }
  if (!made && ['twice', 'double', 'thrice', 'triple'].includes(w)) {
    made = { value: w === 'thrice' || w === 'triple' ? 3 : 2, end: i + 1 }
    kind = 'times'
    word = true
  }
  if (!made && part(i, true)) {
    if (w !== 'half' && tokens[i - 1]?.low === 'the') return undefined
    if (w !== 'half' && !lead && tokens[i + 1]?.low !== 'of') return undefined
    made = { value: 1 / part(i, true)!, end: i + 1 }
    kind = 'fraction'
    word = true
  }
  if (!made && (w === 'a' || w === 'one') && part(i + 1, true)) {
    made = { value: 1 / part(i + 1, true)!, end: i + 2 }
    kind = 'fraction'
    word = true
  }
  if (!made) {
    const say = t.number ? undefined : spoken(tokens, i)
    if (say) {
      word = true
      const k = tokens[say.end]?.low === '-' ? say.end + 1 : say.end
      const d = part(k, true)
      if (d && say.value < d && say.value > 0 && d > 2) {
        made = { value: say.value / d, end: k + 1 }
        kind = 'fraction'
      } else if (['in', 'out'].includes(tokens[say.end]?.low ?? '')) {
        // One in four. `Two in Sales` has no second number.
        const of = say.end + (tokens[say.end].low === 'out' ? 2 : 1)
        const all = spoken(tokens, of)
        if (all && tokens[say.end].low === 'in' && all.value > say.value && all.value <= 10) {
          made = { value: say.value / all.value, end: all.end }
          kind = 'fraction'
        }
      }
      made ??= say
    }
  }
  if (made) ({ value, end } = made)
  else {
    if (!t.number) return undefined
    const next = tokens[i + 1]
    // 3D, 2nd, 24/7, 10-12, 1.2.3 and 2026-12 are not amounts.
    const tail = next?.glued ? next.low : ''
    const known = scales[tail] || ['x', '%', '+', 'pp', 'pt', 'pct', 'h'].includes(tail) || currencies[tail]
    if (/^\p{L}/u.test(tail) && !known) return undefined
    if ('/-–.:'.includes(tail || ' ') && tokens[i + 2]?.glued && tokens[i + 2].number) {
      const a = read(t.text),
        b = read(tokens[i + 2].text)
      if (tail !== '/' || !(a < b && b <= 10)) return undefined
      value = a / b
      kind = 'fraction'
      end = i + 3
    } else {
      value = read(t.text)
      decimals = decimalsOf(t.text)
      end = i + 1
      if (tokens[end]?.low === 'in' && value > 0 && Number.isInteger(value) && tokens[end + 1]?.number) {
        const all = read(tokens[end + 1].text)
        if (all > value && all <= 10 && Number.isInteger(all)) {
          value /= all
          kind = 'fraction'
          end += 2
        }
      }
    }
  }
  if (minus) value = -value
  const digits = value
  if (kind === 'number') {
    const s = tokens[end]
    const by = s && (scales[s.low] ?? scales[s.stem])
    if (by && (!letters.includes(s.low) || s.glued || currency || currencyOf(tokens[end + 1]))) {
      scale = by
      end++
    }
    const u = tokens[end]
    const next = tokens[end + 1]
    if (
      u &&
      (u.low === '%' || u.low === 'percent' || u.low === 'pct' || (u.low === 'per' && next?.low === 'cent'))
    ) {
      end += u.low === 'per' ? 2 : 1
      const k = tokens[end]?.low === '-' ? end + 1 : end
      // Percentage points are an amount on a scale of 100, not a part of something.
      if (!/^points?$/.test(tokens[k]?.low ?? '')) {
        kind = 'percent'
        value /= 100
      }
    } else if (u?.low === 'percentage' && /^points?$/.test(next?.low ?? '')) end++
    else if ((u?.low === 'x' && u.glued) || u?.low === '×' || u?.low === 'times') {
      kind = 'times'
      end++
    } else {
      const money = currencyOf(u)
      if (money) {
        currency ??= money
        end++
        // "1,457.68 EUR m": the letter of the unit stands after the currency.
        const last = tokens[end]
        const size = last && scale === 1 ? (scales[last.low] ?? scales[last.stem]) : undefined
        if (size) {
          scale = size
          end++
        }
      }
    }
    value *= scale
  }
  const trail = kind === 'times' ? undefined : phraseAt(tokens, end, after)
  const bare: [number, number] = [tokens[first].from, tokens[end - 1].to]
  const last = end + (trail?.length ?? 0)
  return {
    q: {
      value,
      digits,
      scale,
      decimals,
      kind,
      word,
      sign: trail?.sign ?? lead?.sign ?? '=',
      ...(currency && { currency }),
      at: [tokens[start].from, tokens[last - 1].to],
      bare,
    },
    end: last,
  }
}

const near = 1e-9

/**
 * Compare a number of a sentence with one of the data. Both are in the same unit. The last digit that a person writes
 * says how exact the number is: 28% is true for 28.4%, and 30% is not. With `about`, a tenth of it can be wrong.
 * `exact` is for a count, and `most` is the largest difference on a short scale: 2 is not 1.5.
 */
export function agrees(q: Quantity, actual: number, exact = false, most = Infinity): boolean {
  if (!Number.isFinite(actual)) return false
  const v = q.value
  const unit = (q.kind === 'percent' ? 0.01 : q.scale) * 10 ** -q.decimals
  const large = Math.abs(v) + near
  // `A quarter` and `twice` are words for a number that is near. The other numbers round at their last digit.
  const half = exact
    ? 0
    : q.kind === 'fraction'
      ? Math.min(0.02, v * 0.1)
      : q.kind === 'times' && !q.decimals
        ? v * 0.05
        : Math.max(Math.min(unit / 2, most), rounding(q))
  const e = large * near + near * unit
  // `Up to 7%` is true for 7.3%, because a person sees 7% in the picture.
  const loose = q.kind === 'percent' ? half : 0
  switch (q.sign) {
    case '=':
      return Math.abs(actual - v) <= half + e
    case '~':
      return Math.abs(actual - v) <= Math.max(half, 0.1 * large) + e
    case 'almost':
      return actual < v - e && actual >= v - Math.max(half, 0.1 * large)
    case 'over':
      return actual > v + e && actual <= v + Math.max(half, 0.1 * large)
    case '>':
      return actual > v + e
    case '>=':
      return actual >= v - e - loose
    case '<':
      return actual < v - e
    case '<=':
      return actual <= v + e + loose
  }
}
/** 1,360 million is a correct way to write 1,357 million: three digits are enough. */
function rounding(q: Quantity) {
  if (q.kind !== 'number' || q.decimals || q.word) return 0
  const s = String(q.digits)
  const zeros = /0*$/.exec(s)![0].length
  return zeros && s.length - zeros >= 3 ? (10 ** zeros / 2) * q.scale : 0
}
