import type { TextTools } from '../scene/text.js'

const vowel = /[aeiouyæøåäöü]/i
/**
 * The longest beginning of a word that can stand for it, such as "Regulat." and then "Regul." for "Regulatory".
 * It ends before a vowel, as such short words do, and it has a vowel itself.
 */
function stem(word: string): string | undefined {
  if (!/^\p{L}+\.?$/u.test(word)) return undefined
  for (let i = word.length - 2; i > 2; i--)
    if (vowel.test(word[i]) && !vowel.test(word[i - 1])) {
      const part = word.slice(0, i)
      return vowel.test(part) ? part + '.' : undefined
    }
  return undefined
}

/**
 * A name on one line. The last word often tells two names apart ("Customer data", "Customer strategy"). So when
 * the room is too small, the long words before it become shorter first. An ellipsis is the last choice.
 */
export function shorten(text: TextTools, name: string, size: number, width: number, weight: number) {
  const fits = (s: string) => text.width(s, size, weight) <= width
  if (fits(name)) return name
  const words = name.replace(/ and /g, ' & ').split(' ')
  while (!fits(words.join(' '))) {
    const long = words
      .slice(0, -1)
      .map((w, i) => ({ i, w, next: w.length > 5 ? stem(w) : undefined }))
      .filter((x) => x.next)
      .sort((a, b) => b.w.length - a.w.length)[0]
    if (!long) return text.cut(words.join(' '), size, width, weight)
    words[long.i] = long.next!
  }
  return words.join(' ')
}
