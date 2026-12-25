import type { Context } from './view.js'

/** The least number of letters in a shorter word. */
const least = 3
const letters = /^\p{L}{5,}$/u
const vowel = /[aeiouyæøåäöü]$/iu

/**
 * The next shorter form of a word, or undefined. It ends at a consonant, as people do it: "Vect.", "Cust."
 * Only when this is not enough, it can end at each letter.
 */
function shorter(word: string, now: number, each: boolean): number | undefined {
  if (!letters.test(word)) return undefined
  // The point needs room too, so the first step takes two letters or more.
  for (let k = Math.min(now - 1, word.length - 2); k >= least; k--)
    if (each || !vowel.test(word.slice(0, k))) return k
  return undefined
}

/** True when a reader can take this form for that name: each of its words starts the word in the same place. */
function means(form: readonly string[], name: readonly string[]) {
  return (
    form.length === name.length &&
    form.every((w, i) => (w.endsWith('.') ? name[i].startsWith(w.slice(0, -1)) : w === name[i]))
  )
}

export interface Names {
  /** The name in a width: the full name, or a shorter form that no other system has. */
  in: (name: string, size: number, room: number, weight: number) => string
  /** The width of the shortest form that is still clear, for letters of one pixel. */
  least: (name: string, weight: number) => number
}

/**
 * Shorter names for a narrow floor. "Ledger Core" and "Ledger Hub" must not become the same text, so a form
 * counts only when it can mean one system.
 */
export function namesOf(c: Context, all: readonly string[]): Names {
  const wordsOf = (name: string) => name.split(/\s+/).filter(Boolean)
  const list = [...new Set(all)].map((name) => ({ name, words: wordsOf(name) }))
  // Two names can only have the same form when they start with the same letters.
  const start = (name: string) => name.slice(0, least)
  const near = new Map<string, typeof list>()
  const common = new Map<string, number>()
  for (const one of list) {
    near.set(start(one.name), [...(near.get(start(one.name)) ?? []), one])
    for (const w of one.words) common.set(w, (common.get(w) ?? 0) + 1)
  }
  const clear = (name: string, form: readonly string[]) =>
    (near.get(start(name)) ?? []).every((o) => o.name === name || !means(form, o.words))

  const forms = new Map<string, string[]>()
  /** All clear forms of a name, the longest one first. */
  const formsOf = (name: string) => {
    const kept = forms.get(name)
    if (kept) return kept
    const words = wordsOf(name)
    const size = words.map((w) => w.length)
    const out = [name]
    for (let each = false; ; ) {
      let next: { i: number; to: number } | undefined
      // The longest word is the first to become shorter. Of two equal ones, a word that many names have is
      // easier to know again.
      for (const [i, w] of words.entries()) {
        const to = shorter(w, size[i], each)
        const more = next ? size[i] - size[next.i] || common.get(w)! - common.get(words[next.i])! : 1
        if (to !== undefined && more > 0) next = { i, to }
      }
      if (!next && each) break
      if (!next) {
        each = true
        continue
      }
      size[next.i] = next.to
      const form = words.map((w, i) => (size[i] < w.length ? w.slice(0, size[i]) + '.' : w))
      if (clear(name, form)) out.push(form.join(' '))
    }
    forms.set(name, out)
    return out
  }

  /** The start of a name, or its start and its end when the start alone can mean two systems. */
  const cut = (name: string, size: number, room: number, weight: number) => {
    const others = list.filter((o) => o.name !== name).map((o) => o.name)
    const fits = (text: string) => c.text.width(text, size, weight) <= room
    const head = c.text.cut(name, size, room, weight, true)
    if (!others.some((o) => o.startsWith(head.slice(0, -1)))) return head
    for (let k = 1; k < name.length - 2; k++) {
      const end = name.slice(-k)
      let n = name.length - k - 1
      while (n > 1 && !fits(name.slice(0, n).trimEnd() + '…' + end)) n--
      if (n < 2) break
      const start = name.slice(0, n).trimEnd()
      if (!others.some((o) => o.startsWith(start) && o.endsWith(end))) return start + '…' + end
    }
    return head
  }

  return {
    in(name, size, room, weight) {
      if (c.text.width(name, size, weight) <= room) return name
      return (
        formsOf(name).find((form) => c.text.width(form, size, weight) <= room) ??
        cut(name, size, room, weight)
      )
    },
    least: (name, weight) => c.text.width(formsOf(name).at(-1)!, 100, weight) / 100,
  }
}
