import type { Scene } from '../scene/frame.js'
import { Judge } from './check-claims.js'
import { filterClaims } from './check-filter.js'
import { symbolsOf, vocabularyOf } from './check-grammar.js'
import type { Vocabulary } from './check-grammar.js'
import { Reader } from './check-read.js'
import type { Reading } from './check-read.js'
import { otherAdvice, otherWords, sameWords, sentences, toldOf } from './check-told.js'
import type { Told } from './check-told.js'
import { tokensOf } from './check-words.js'
import type { Token } from './check-words.js'
import { worldOf } from './check-world.js'
import type { Checked, Claim, Verdict } from './types.js'

// How CapViz decides:
// 1. The view tells the same sentence: true. It tells it with one other number: false.
// 2. A pattern reads a complete part of the sentence, and each of its words has a meaning here. Then the data decides.
//    A part can have two meanings, such as two levels of the model. It is true when one of them is true, and false when
//    all of them are false.
// 3. All else is unknown.

interface Desk {
  judge: Judge
  words: Vocabulary
  told: Told
}
const desks = new WeakMap<Scene, Desk>()
function deskOf(scene: Scene): Desk {
  let desk = desks.get(scene)
  if (!desk) {
    const world = worldOf(scene)
    world.prepare()
    desk = { judge: new Judge(world), words: vocabularyOf(world), told: toldOf(scene) }
    desks.set(scene, desk)
  }
  return desk
}

const verdictOf = (claims: readonly Claim[]): Verdict =>
  claims.some((c) => c.verdict === 'false')
    ? 'false'
    : claims.length && claims.every((c) => c.verdict === 'true')
      ? 'true'
      : 'unknown'

/** Read some sentences that stand together. `Its gap is 1.2` needs the sentence before it. */
function read(text: string, tokens: readonly Token[], { judge, words }: Desk): Claim[] {
  const look = (names: Parameters<typeof symbolsOf>[2]) => {
    const { symbols, unclear } = symbolsOf(tokens, words, names)
    return { unclear, reading: new Reader(text, symbols, judge).read() }
  }
  const first = look('capital')
  if (!first.unclear) return first.reading.claims
  // `People` is a group of this model and a word of the language. Take the meaning that explains most of the text.
  const all: Reading[] = [first.reading, look('always').reading, look('never').reading]
  const best = Math.max(...all.map((r) => r.read))
  const good = all.filter((r) => r.read >= best - 1e-9)
  const yes = good.find((r) => verdictOf(r.claims) === 'true')
  if (yes) return yes.claims
  return (good.find((r) => verdictOf(r.claims) === 'unknown') ?? good[0]).claims
}

function claimsOf(text: string, desk: Desk): Claim[] {
  const tokens = tokensOf(text)
  if (!tokens.length || tokens[tokens.length - 1].low === '?') return []
  const filter = filterClaims(text, desk.judge.world.atlas)
  if (filter) return filter
  const parts = sentences(tokens)
  const written = (s: readonly Token[] | undefined) => s && text.slice(s[0].from, s[s.length - 1].to)
  const told = parts.map((s, i) => sameWords(desk.told, text, s, written(parts[i - 1])))
  // A finding of a large picture is about its groups. As a sentence about capabilities, it can be false.
  const { combined } = desk.judge.world
  if (told.every(Boolean)) {
    const mine = told.flatMap((c) => c!)
    // The picture can have another limit for `important`. The number that a filter finds in the data is also true.
    if (verdictOf(mine) === 'false') {
      const own = read(text, tokens, desk)
      if (own.some((c) => /” in CapViz\)/.test(c.because)) && verdictOf(own) === 'true') return own
    }
    const bad =
      combined &&
      verdictOf(mine) === 'true' &&
      read(text, tokens, desk).find((c) => c.verdict === 'false' || /Write the level/.test(c.because))
    // `46 important capabilities`: the picture has its own limit for the word, so its number is true with this limit.
    if (bad && /” in CapViz\)/.test(bad.because))
      return mine.map((c) =>
        c.at[0] === bad.at[0]
          ? { ...c, because: `The picture says the same, with its own limit for the word. ${bad.because}` }
          : c,
      )
    return bad ? [{ ...bad, verdict: 'unknown', instead: undefined }] : mine
  }
  const claims = read(text, tokens, desk)
  return parts.flatMap((s, i) => {
    const same = told[i]
    if (same) return same
    const from = s[0].from,
      to = s[s.length - 1].to
    const mine = claims.filter((c) => c.at[0] >= from && c.at[0] < to)
    if (mine.length && mine.every((c) => c.verdict !== 'unknown')) return mine
    const other = otherWords(desk.told, desk.words, text, s)
    if (!other) return mine.length ? mine : (otherAdvice(desk.told, text, s) ?? [])
    // The view explains all words of the sentence, so its answer wins from an open one.
    if (other.some((c) => c.verdict !== 'unknown')) {
      const covered = (c: Claim) => other.some((o) => o.at[0] < c.at[1] && c.at[0] < o.at[1])
      const sure = mine.filter((c) => c.verdict !== 'unknown' && !covered(c))
      return [...sure, ...other].sort((a, b) => a.at[0] - b.at[0])
    }
    return mine.length
      ? mine.map((c) => (c.verdict === 'unknown' ? (other.find((o) => o.at[0] === c.at[0]) ?? c) : c))
      : other
  })
}

/** Compare a sentence of a person with the data of the picture: its numbers, its names, and words such as `largest`. */
export function checkHeadline(text: string, scene: Scene): Checked {
  const desk = deskOf(scene)
  const claims = claimsOf(text, desk)
  const verdict = verdictOf(claims)
  const wrong = claims.filter((c) => c.verdict === 'false')
  if (!wrong.length || !wrong.every((c) => c.instead)) return { text, verdict, claims }
  let corrected = text
  for (const c of [...wrong].sort((a, b) => b.at[0] - a.at[0]))
    corrected = corrected.slice(0, c.at[0]) + c.instead + corrected.slice(c.at[1])
  // The new sentence must pass the same check. If not, the correction is not certain.
  const again = claimsOf(corrected, desk)
  if (again.some((c) => c.verdict === 'false') || !again.length)
    return { text, verdict, claims: claims.map(({ instead: _, ...c }) => c) }
  return { text, verdict, claims, ...(verdictOf(again) === 'true' && { corrected }) }
}
