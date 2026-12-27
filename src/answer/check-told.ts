import type { Scene } from '../scene/frame.js'
import { nameAt } from './check-names.js'
import type { Vocabulary } from './check-grammar.js'
import { agrees, quantityAt, tokensOf } from './check-words.js'
import type { Quantity, Token } from './check-words.js'
import { headlines } from './headline.js'
import { number } from './say.js'
import type { Claim } from './types.js'

// What the view tells itself: its findings, its headlines and its notes. Some numbers are nowhere else, such as those
// from the simulation of an outage. A sentence with the same words and one other number is false.

interface Amount {
  q: Quantity
  /** The word that says what it counts, such as `hour` or `capability`. */
  noun: string
  /** Its place among the words. */
  at: number
  /** A limit or a setting, such as `for 8 hours`. Another number makes a different question, not a false answer. */
  given: boolean
}
interface Line {
  text: string
  /** All words, with # for a number. */
  form: string
  words: string[]
  strong: Set<string>
  amounts: Amount[]
  /** The sentence before it in the same finding, such as `Not yet: Payments.` Alone, the second one says nothing. */
  after?: string
}
export interface Told {
  lines: Line[]
  byForm: Map<string, Line[]>
  /** The settings of the picture that are numbers. */
  settings: Set<number>
  scene: Scene
}

const weak = new Set(
  `the a an of in at on to is are be has have with its their it that this and or also too still only just now by for from
  as so will other others there s they them which who`.split(/\s+/),
)
/** Words that a sentence can leave out. */
const plain = new Set('capability together total yearly directly'.split(' '))
const limits = new Set('below above under over than for least most within'.split(' '))

/** Split a text in sentences. A point in a number or in a name does not end one. */
function sentences(tokens: readonly Token[]): Token[][] {
  const out: Token[][] = [[]]
  tokens.forEach((t, i) => {
    if (/^[.!?]$/.test(t.low) && !tokens[i + 1]?.glued) out.push([])
    else out[out.length - 1].push(t)
  })
  return out.filter((s) => s.length)
}

function lineOf(text: string, tokens: readonly Token[], settings: ReadonlySet<number>): Line {
  const words: string[] = []
  const amounts: Amount[] = []
  const lows: string[] = []
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i]
    const amount = quantityAt(tokens, i)
    if (amount) {
      const before = lows[lows.length - 1]
      const { q } = amount
      // `27 of the 90 take half` is a result, also when the view has the 27 as a setting.
      const part = tokens[amount.end]?.low === 'of'
      // `Sofia has the most: 345 of them`: the colon ends the words before it.
      const limit = tokens[i - 1]?.low !== ':' && limits.has(before)
      const given = q.sign !== '=' || limit || (settings.has(q.digits) && q.kind === 'number' && !part)
      amounts.push({ q, noun: '', at: words.length, given })
      words.push('#')
      lows.push('#')
      i = amount.end
      continue
    }
    if (/^[\p{L}\p{N}]/u.test(t.low)) {
      words.push(t.stem)
      lows.push(t.low)
    }
    i++
  }
  for (const a of amounts) {
    let k = a.at + 1
    let part = ''
    // `7 of 24 groups`: both count groups, and one of them is the whole.
    while (k < words.length && (weak.has(words[k]) || (words[k] === '#' && words[k - 1] === 'of'))) {
      if (words[k] === '#') part = ' part'
      k++
    }
    if (words[k] === undefined || words[k] === '#') {
      k = a.at - 1
      while (k > 0 && weak.has(words[k])) k--
    }
    a.noun = (words[k] ?? '') + part
  }
  return {
    text,
    form: words.join(' '),
    words,
    strong: new Set(words.filter((w) => w !== '#' && !weak.has(w))),
    amounts,
  }
}

const scenes = new WeakMap<Scene, Told>()
export function toldOf(scene: Scene): Told {
  const old = scenes.get(scene)
  if (old) return old
  const settings = new Set<number>()
  for (const p of scene.params)
    if (p.type !== 'capability' && typeof scene.values[p.key] !== 'undefined') {
      const v = Number(scene.values[p.key])
      if (scene.values[p.key] !== '' && Number.isFinite(v)) settings.add(v)
    }
  const lines: Line[] = []
  const seen = new Set<string>()
  const texts = [...scene.findings.map((f) => f.text), ...headlines(scene).map((h) => h.text)]
  // A person leaves the usual level out: `80 capabilities are weak` is the same as `80 capabilities at the lowest level`.
  const short = texts
    .filter((t) => /at the lowest level/i.test(t))
    .map((t) => t.replace(/^At the lowest level, | at the lowest level\b/g, ''))
  for (const text of [...texts, ...short]) {
    if (seen.has(text)) continue
    seen.add(text)
    const tokens = tokensOf(text)
    let after: string | undefined
    for (const s of sentences(tokens)) {
      const line = lineOf(text.slice(s[0].from, s[s.length - 1].to), s, settings)
      lines.push({ ...line, ...(after !== undefined && { after }) })
      after = line.text
    }
    // `7 capabilities wait for each other: A, B and 5 more` is also true without the names.
    const colon = tokens.findIndex((t) => t.low === ':')
    if (colon > 2 && sentences(tokens).length === 1)
      lines.push(lineOf(text.slice(0, tokens[colon].from), tokens.slice(0, colon), settings))
    const whole = sentences(tokens)
    if (whole.length > 1) lines.push(lineOf(text, tokens, settings))
  }
  const byForm = new Map<string, Line[]>()
  for (const l of lines) byForm.set(l.form, [...(byForm.get(l.form) ?? []), l])
  const told = { lines, byForm, settings, scene }
  scenes.set(scene, told)
  return told
}

/**
 * Compare a number of a person with the one in a sentence of the view. `no` is only for a number of the same kind.
 * The view rounds its numbers, so a number that is almost the same stays open.
 */
function same(a: Quantity, b: Quantity): 'yes' | 'no' | 'open' {
  // `Twice` can be a round way to say 2.2 times, and it is never one for 4 times.
  if (a.kind === 'times' || b.kind === 'times')
    return a.kind !== b.kind
      ? 'open'
      : a.value === b.value
        ? 'yes'
        : Math.abs(a.value - b.value) >= 0.25 * b.value
          ? 'no'
          : 'open'
  if (
    (a.kind === 'number') !== (b.kind === 'number') ||
    (a.currency && b.currency && a.currency !== b.currency)
  )
    return 'open'
  const count = a.kind === 'number' && a.scale === 1 && !a.decimals && !b.decimals
  if (b.sign !== '=')
    return a.sign === b.sign && agrees({ ...a, sign: '=' }, b.value, count) ? 'yes' : 'open'
  if (!agrees(a, b.value, count)) return 'no'
  // `The lowest maturity is 1` is not a round way to say 1.5.
  const short = a.kind === 'number' && a.scale === 1 && a.decimals < b.decimals && Math.abs(b.value) <= 10
  return short && !agrees(a, b.value, count, 0.05) ? 'no' : 'yes'
}

const quoted = (l: Line) => 'The picture says: “' + l.text + '”'

/** The words of a sentence that the view tells in the same way, or nothing. `start` is the place of the sentence. */
export function sameWords(
  told: Told,
  text: string,
  tokens: readonly Token[],
  before = '',
): Claim[] | undefined {
  const mine = lineOf(text, tokens, new Set())
  const lines = told.byForm.get(mine.form)?.filter((l) => l.after === undefined || l.after === before)
  if (!lines?.length) return undefined
  const span: [number, number] = [tokens[0].from, tokens[tokens.length - 1].to]
  const rated = lines
    .map((l) => ({ l, bad: l.amounts.map((a, i) => same(mine.amounts[i].q, a.q) !== 'yes') }))
    .sort((a, b) => a.bad.filter(Boolean).length - b.bad.filter(Boolean).length)
  const { l, bad } = rated[0]
  const { atlas } = told.scene
  const last = atlas.with({ level: undefined }).leaves.length
  const level =
    last === atlas.leaves.length
      ? ''
      : ' It shows a higher level of the model: ' +
        number(atlas.leaves.length) +
        ' capabilities stand for ' +
        number(last) +
        '.'
  if (!mine.amounts.length)
    return [
      {
        text: text.slice(...span),
        at: span,
        verdict: 'true',
        because: 'The picture says the same.' + level,
      },
    ]
  const other = bad.some(
    (b, i) => b && (l.amounts[i].given || same(mine.amounts[i].q, l.amounts[i].q) === 'open'),
  )
  return mine.amounts.map(({ q }, i) => {
    const claim = { text: text.slice(...q.at), at: q.at }
    if (other)
      return { ...claim, verdict: 'unknown', because: quoted(l) + '. That is a different question.' }
    if (!bad[i]) return { ...claim, verdict: 'true', because: 'The picture says the same.' + level }
    return { ...claim, verdict: 'false', because: quoted(l) + '.', instead: written(l, i) }
  })
}
/**
 * `Look first at Payments` is advice, and no data can make it false. But when the view gives the same advice for other
 * capabilities, the person must know it.
 */
export function otherAdvice(told: Told, text: string, tokens: readonly Token[]): Claim[] | undefined {
  const start = (words: readonly string[]) => words.slice(0, 3).join(' ')
  const mine = lineOf(text, tokens, new Set())
  if (mine.words.length < 4) return undefined
  const line = told.lines.find((l) => l.words.length > 3 && start(l.words) === start(mine.words))
  const [from, to] = [tokens[0].from, tokens[tokens.length - 1].to]
  return (
    line && [
      { text: text.slice(from, to), at: [from, to], verdict: 'unknown', because: quoted(line) + '.' },
    ]
  )
}
const written = (l: Line, i: number) => {
  // The numbers of a line have their places in the text that it came from, so read them again there.
  const tokens = tokensOf(l.text)
  let n = -1
  for (let k = 0; k < tokens.length; ) {
    const a = quantityAt(tokens, k)
    if (a) {
      if (++n === i) return l.text.slice(...a.q.at)
      k = a.end
    } else k++
  }
  return undefined
}

/**
 * A sentence that the view tells with other words. Each word must be in one sentence of the view, and each number must
 * count the same thing. One word more, such as `not`, and CapViz cannot tell.
 */
export function otherWords(
  told: Told,
  v: Vocabulary,
  text: string,
  tokens: readonly Token[],
): Claim[] | undefined {
  const mine = lineOf(text, tokens, new Set())
  if (!mine.strong.size) return undefined
  const named: string[] = []
  const notes: Line[] = []
  for (let i = 0; i < tokens.length; ) {
    const n = nameAt(v.index, tokens, i, true)
    if (!n) {
      i++
      continue
    }
    const name = text.slice(tokens[i].from, tokens[i + n.length - 1].to)
    named.push(name)
    for (const t of n.things)
      for (const [label, value] of told.scene.notes.get(t.id) ?? []) {
        const s = name + ' ' + label + ': ' + value
        notes.push(lineOf(s, tokensOf(s), told.settings))
      }
    i += n.length
  }
  let doubt: Line | undefined
  for (const l of [...told.lines, ...notes]) {
    if (l.after !== undefined) continue
    if ([...mine.strong].some((w) => !l.strong.has(w))) continue
    // A word that the sentence leaves out can be a condition, such as `then`.
    const out = [...l.strong].filter((w) => !mine.strong.has(w))
    if (out.length > l.strong.size / 2) continue
    const complete = out.every((w) => plain.has(w))
    if (!ordered(mine.words, l.words)) continue
    const pairs = mine.amounts.map((a) => {
      const like = l.amounts.filter((b) => b.noun === a.noun)
      return { a, like, hit: like.find((b) => same(a.q, b.q) === 'yes') }
    })
    const settled = l.amounts.every((b) => !b.given || pairs.some((x) => x.hit === b))
    if (pairs.some((x) => !x.like.length)) continue
    if (!settled || !complete) {
      doubt ??= l
      continue
    }
    const wrong = pairs.filter((x) => !x.hit)
    // `Eleven capabilities` is not another number for the 87 in `11 of 87 capabilities`.
    const fair = mine.amounts.length === l.amounts.length
    if (
      wrong.some(
        (x) => !fair || x.like.length > 1 || x.like[0].given || same(x.a.q, x.like[0].q) === 'open',
      )
    ) {
      doubt ??= l
      continue
    }
    if (!pairs.length) {
      const span: [number, number] = [tokens[0].from, tokens[tokens.length - 1].to]
      return [{ text: text.slice(...span), at: span, verdict: 'true', because: quoted(l) + '.' }]
    }
    return pairs.map(({ a, like, hit }) => ({
      text: text.slice(...a.q.at),
      at: a.q.at,
      verdict: hit ? 'true' : 'false',
      because: quoted(l) + '.',
      ...(!hit && { instead: written(l, l.amounts.indexOf(like[0])) }),
    }))
  }
  if (doubt && mine.amounts.length)
    return mine.amounts.map((a) => ({
      text: text.slice(...a.q.at),
      at: a.q.at,
      verdict: 'unknown',
      because: quoted(doubt) + '.',
    }))
  return undefined
}
/** The order of the words must be the same. Without this, `A needs 11` and `11 need A` are one sentence. */
function ordered(a: readonly string[], b: readonly string[]) {
  let k = 0
  for (const w of a) {
    if (weak.has(w)) continue
    while (k < b.length && b[k] !== w) k++
    if (k++ >= b.length) return false
  }
  return true
}
export { sentences }
