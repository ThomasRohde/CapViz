import type { Atlas } from '../../model/atlas.js'
import type { Node } from '../../model/types.js'
import { lower } from '../../views/parts.js'
import { decimal } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import type { Teller, Telling } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'
import { capital, join, leafNoun, nameOf, one, openedOf, room, rowId, rowName, withShort } from './words.js'
import type { Noun } from './words.js'

// Helpers for the headlines of the families connection and change.

const mark = '\u0000'
/** The texts of this view that say less than the best one. */
const lesser = new Set<string>()
/** A text that says less, such as one without the names. A better text with short names comes before it. */
export const less = (text: string) => mark + text
/** The first text that is short enough, or the shortest one. The best text comes first. */
export function fit(...texts: readonly string[]) {
  const size = (s: string) => s.replace(mark, '').length
  const best = texts.find((s) => size(s) <= room) ?? texts.reduce((a, b) => (size(b) < size(a) ? b : a))
  const text = best.replace(mark, '')
  if (text !== best) lesser.add(text)
  return text
}

/** The words of CapViz that can stand before a name. */
const small = /^(the|all|both|no|none|neither|one|more|less|only|at|each|in|if|a|an) /
/**
 * A sentence that is also true without the picture, because it names the opened part first. `words` starts with a
 * small letter, or with a name when `named` is true.
 */
export function told(t: Telling, words: string, named = false) {
  const open = openedOf(t.atlas)
  if (open) return 'In ' + nameOf(t.atlas.full, open) + ', ' + words
  return named && !small.test(words) ? words : capital(words)
}

/** What a reader must know about a picture of a higher level. */
export function combinedNote(t: Telling, text = '') {
  if (!t.combined) return ''
  const [, many] = leafNoun(t.atlas)
  const level = t.atlas.options.level
  const shows = openedOf(t.atlas)
    ? `The picture shows ${many}, and each one stands for all that is inside it.`
    : / \d+$/.test(many)
      ? `The picture shows level ${level}, and a capability there stands for all that is inside it.`
      : `The picture shows level ${level}, the ${many}, and each one stands for all that is inside it.`
  return ' ' + shows + (text && ' ' + text)
}
const ways = { mean: 'the mean', sum: 'the sum', min: 'the lowest', max: 'the highest' } as const
/** How the values of a higher level come from the values inside. */
export function valueNote(t: Telling, ...measures: (Bound | undefined)[]) {
  if (!t.combined) return ''
  const by = new Map<string, string[]>()
  for (const m of measures)
    if (m && (m.measure.type === 'number' || m.measure.type === 'series')) {
      const way = ways[m.measure.aggregate]
      by.set(way, [...new Set([...(by.get(way) ?? []), lower(m.label)])])
    }
  if (!by.size) return combinedNote(t)
  const each = [...by].map(([way, names]) => `the ${join(names)} ${one(names.length, 'is', 'are')} ${way}`)
  return combinedNote(t, `When it has no value itself, ${join(each)} of the values inside it.`)
}
/** The words for a value that is the mean of others. */
export const meanOf = (t: Telling, m: Bound) =>
  (t.combined && m.measure.aggregate === 'mean' ? 'mean ' : '') + lower(m.label)

/** What a link of the picture is called. Between two groups, all links in one direction are one. */
export function dependency(t: Telling): Noun {
  if (!t.combined) return ['dependency', 'dependencies']
  const [name] = leafNoun(t.atlas)
  const level = / at level \d+$/.exec(name)?.[0]
  return level
    ? ['dependency' + level, 'dependencies' + level]
    : [name + ' dependency', name + ' dependencies']
}
/** `24 groups` or `1 group`. */
export const counting = (noun: Noun) => (n: number) => `${decimal(n)} ${n === 1 ? noun[0] : noun[1]}`
/** The same for the others: `5 other groups`. */
export const countingOthers = (noun: Noun) => (n: number) =>
  `${decimal(n)} other ${n === 1 ? noun[0] : noun[1]}`

/** The capabilities of the picture that stand for these ones, which can come from a lower level. */
export const seenAs = ({ atlas }: Telling, nodes: readonly Node[]): Node[] => [
  ...new Set(nodes.flatMap((n) => atlas.visible(n.implicit ? (n.parent?.id ?? n.id) : n.id) ?? [])),
]

/** A row of a proof for a capability. */
export const rowOf = (atlas: Atlas, node: Node, ...values: ProofRow['values']): ProofRow => ({
  id: rowId(node),
  name: rowName(atlas, node),
  values,
})

/** All elements with the largest value. */
export function tops<T>(list: readonly T[], value: (x: T) => number): { most: number; all: T[] } {
  let most = -Infinity
  for (const x of list) most = Math.max(most, value(x))
  return { most, all: list.filter((x) => Math.abs(value(x) - most) <= 1e-9 * Math.max(1, Math.abs(most))) }
}

/** A part in percent with one decimal, for a cell of a proof. */
export const percentOf = (part: number, all: number) => Math.round((1000 * part) / (all || 1)) / 10
/** A part in percent for a sentence. A small part is not 0%, and a part that is not all is not 100%. */
export function shareOf(part: number, all: number) {
  const p = (100 * part) / (all || 1)
  if (p > 0 && p < 1) return 'less than 1%'
  if (p < 100 - 1e-9 && p >= 99.5) return 'more than 99%'
  // 39 of 200 is 19.5%, but the computer can have 19.4999. Excel says 20%.
  return Math.round(p + 1e-9) + '%'
}

/**
 * The headlines that a slide has place for. The first one answers the question of the view, so it stays when its names
 * are long. Another one that is too long only takes the place of a better one. A sentence has the full names when they
 * fit, and the short ones when they do not.
 */
export const ready = (tellers: Readonly<Record<string, Teller>>): Readonly<Record<string, Teller>> =>
  Object.fromEntries(
    Object.entries(tellers).map(([id, tell]) => [
      id,
      (t: Telling) => {
        lesser.clear()
        const good = (h: Headline) => h.text.length <= room && !lesser.has(h.text)
        const full = tell(t)
        const brief = full.every(good) ? full : withShort(() => tell(t))
        return full
          .map((h, i) =>
            good(h) || brief.length !== full.length || (h.text.length <= room && !good(brief[i]))
              ? h
              : brief[i],
          )
          .filter((h, i) => !i || h.text.length <= room)
          .slice(0, 4)
      },
    ]),
  )
