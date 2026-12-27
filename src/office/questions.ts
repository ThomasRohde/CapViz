import { slug } from '../model/table.js'
import type { Question } from '../model/reading.js'

/** `1,457.68`. The signs do not depend on the computer. */
export const number = (v: number, digits = 2) =>
  v.toLocaleString('en-GB', { maximumFractionDigits: digits })
/** `1 row`, `3,073 rows`. */
export const many = (n: number, one: string, more = one + 's') => number(n) + ' ' + (n === 1 ? one : more)
/** `Low, Medium and High`. */
export const listed = (words: readonly string[], most = 4) => {
  const some = words.slice(0, most)
  const rest = words.length - some.length
  if (rest) return some.join(', ') + ' and ' + number(rest) + ' more'
  return some.length > 1 ? some.slice(0, -1).join(', ') + ' and ' + some.at(-1) : (some[0] ?? '')
}
/** A long text of a cell, cut for a sentence. */
export const cut = (text: string, most = 60) => {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > most ? t.slice(0, most - 1).trimEnd() + '…' : t
}

/** The questions of one file. An answer of the plan wins over the guess. */
export class Questions {
  readonly list: Question[] = []

  constructor(private readonly answers: Readonly<Record<string, string>> = {}) {}

  /**
   * Add a question, and give the choice that counts. `guess` is the most probable one. It is `sure` when the plan
   * gives the answer in another way, such as with the role of a column.
   */
  add(question: Omit<Question, 'chosen' | 'answered'>, guess: string, sure = false): string {
    let id = question.id
    for (let k = 2; this.list.some((q) => q.id === id); k++) id = question.id + '-' + k
    const wish = Object.hasOwn(this.answers, id) ? this.answers[id] : undefined
    const answered = question.choices.length > 1 && (sure || question.choices.some((c) => c.id === wish))
    const chosen = answered && !sure ? wish! : guess
    this.list.push({ ...question, id, chosen, ...(answered ? { answered } : {}) })
    return chosen
  }

  /** The questions that can change a number or a name come first, and then those about the most cells. */
  sorted(): Question[] {
    const rank = (q: Question) => (q.weight === 'ask' ? 0 : 1)
    return [...this.list].sort((a, b) => rank(a) - rank(b))
  }
}

/**
 * The first part of the id of a question. It has no year and no unit, so `Run cost 2026 (EUR m)` and
 * `Run cost 2027 (EUR m)` keep the same answer.
 */
export const topic = (prefix: string, base: string) =>
  prefix + slug(base.replace(/\b(?:19|20)\d\d\b/g, ' ').trim() || base)
