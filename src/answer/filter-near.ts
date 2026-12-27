import { listed } from './say.js'

/** Letters and digits only, so that `Yearly spend` and `yearly_spend` are the same. */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** The same, but `C#` and `C++` stay two names. A name with only signs keeps them. */
export const key = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]/gu, '') || s.trim()

/** The number of letters to change between two words. Two letters in the wrong order count as one. */
function distance(a: string, b: string) {
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], before[j - 2] + 1)
    }
    before = row
    row = next
  }
  return row[b.length]
}
/** The words of a list that a person can have meant, the best one first. */
export function near(word: string, list: readonly string[], most = 3): string[] {
  const w = plain(word)
  return [...new Set(list)]
    .map((s) => {
      const p = plain(s)
      const inside = w.length > 2 && p.length > 2 && (p.includes(w) || w.includes(p))
      return { s, cost: inside ? 1 : distance(w, p) }
    })
    .filter(({ s, cost }) => cost <= Math.max(1, Math.floor(Math.min(w.length, plain(s).length) / 3)))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, most)
    .map(({ s }) => s)
}
/** The end of an error message: the nearest names, or all names when there are only some. */
export function meant(word: string, list: readonly string[], all = 20): string {
  const close = near(word, list)
  if (close.length) return ` Did you mean ${listed(close, 'or')}?`
  return list.length && list.length <= all ? ` There is: ${list.join(', ')}.` : ''
}
