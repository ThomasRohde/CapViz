// Find the views for a question that a person writes in the words of a company. The words do not have
// to agree exactly: "depends" finds "dependency", and "budgte" finds "budget".

/** Words that are in nearly each question, so they do not help to find a view. */
const small = new Set(
  `a about an and any are as at be been business but by can capabilities capability company could did do
  does each every find for from get give had has have how i if in into is it its just let make many map
  may me model much must my need needs no not of on or our per please see should show so some than that
  the their them then there these they this those to too up us view want was we were what where which
  while will with work works would you your`.split(/\s+/),
)
/** These words help a little: a question with "who" is often about people. */
const weak = new Set(['who', 'when', 'why', 'most', 'more', 'all', 'one', 'other', 'use', 'using', 'go'])

/** Some short names have no value as words, so they become words first. */
const long = [
  [/\bm ?& ?a\b/gi, ' merger acquisition '],
  [/\bas-is\b/gi, ' asis '],
  [/\bto-be\b/gi, ' tobe '],
  // A method to sort applications. It has no relation to time.
  [/\btime model\b/gi, ' timemodel '],
  [/\bIT\b/g, ' technology '],
  // "it" is also a small word, so in lower case it needs a word such as "money" after it.
  [/\bit(?= (application|budget|cost|department|landscape|money|spend|strategy|system))/gi, ' technology '],
]

/** The part of a word that stays the same in "depends", "depending" and "depend". */
function stem(word) {
  let w = word
    .replace(/z/g, 's')
    .replace(/our$/, 'or')
    .replace(/mme(s?)$/, 'm$1')
  if (w.length > 3)
    w = w
      .replace(/ies$/, 'y')
      .replace(/(ss|sh|ch|x)es$/, '$1')
      .replace(/([^su])s$/, '$1')
  if (w.length > 5 && /(ing|ed)$/.test(w)) w = w.replace(/(ing|ed)$/, '').replace(/([^aeiouls])\1$/, '$1')
  return w.length > 3 ? w.replace(/e$/, '') : w
}

/** The words of a text that have a value for the search. */
export function words(text) {
  let s = String(text)
  for (const [from, to] of long) s = s.replace(from, to)
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .replace(/['’]s\b/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !small.has(w))
    .map(stem)
}

/** True when one letter is different, is missing, or changed places with the next one. */
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [x, y] = [a.slice(i), b.slice(i)]
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  )
}

/** How well a word of the question agrees with a word of a view, from 0 to 1. */
function agree(asked, word) {
  if (asked === word) return 1
  if (asked.length > 2 && word.startsWith(asked)) return 0.75
  if (word.length > 3 && asked.startsWith(word)) return 0.65
  return asked.length > 4 && word.length > 4 && near(asked, word) ? 0.5 : 0
}

const best = (asked, list) => list.reduce((most, w) => Math.max(most, agree(asked, w)), 0)

/** One view, ready for the search. `find` are phrases, `name` is the question and the title. */
export const entry = (id, { find, name, text }) => ({
  id,
  phrases: find.map(words).filter((p) => p.length),
  name: words(name),
  text: words(text),
})

/** The ids of the views that fit a question, the nearest first. It is empty when no word fits. */
export function rank(question, entries) {
  const asked = [...new Set(words(question))]
  const scores = entries.map(() => 0)
  const worth = new Map()
  for (const word of asked) {
    const hits = entries.map((e) => {
      // A phrase of one word says more about a view than one word of a long phrase.
      const phrase = e.phrases.reduce((m, p) => Math.max(m, best(word, p) * (0.6 + 0.4 / p.length)), 0)
      return Math.max(3 * phrase, 2.6 * best(word, e.name), 0.8 * best(word, e.text))
    })
    const strong = hits.filter((h) => h > 1).length || hits.filter(Boolean).length
    // A word that finds only a few views is worth more than a word that finds many.
    const value = Math.log(1 + entries.length / (strong || 1)) * (weak.has(word) ? 0.3 : 1)
    worth.set(word, value)
    hits.forEach((h, i) => (scores[i] += h * value))
  }
  // All words of one phrase together are a stronger sign than each word alone.
  entries.forEach((e, i) => {
    let extra = 0
    for (const p of e.phrases) {
      if (p.length < 2) continue
      const used = p.map((w) => asked.find((a) => agree(a, w) >= 0.65))
      if (used.every(Boolean)) extra = Math.max(extra, used.reduce((sum, a) => sum + worth.get(a), 0) * 1.5)
    }
    scores[i] += extra
  })
  const top = Math.max(...scores)
  if (!(top > 0)) return []
  return entries
    .map((e, i) => ({ id: e.id, score: scores[i] }))
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .filter((e, i) => i < 3 || (i < 8 && e.score > top * 0.4))
    .map((e) => e.id)
}
