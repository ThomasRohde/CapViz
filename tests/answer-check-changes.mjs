// Small lies: a true sentence of CapViz with one number or one name changed. The random numbers have a seed, so each
// run makes the same lies.

const words = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
]

/** A generator of numbers between 0 and 1 (mulberry32). */
export function random(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (list, next) => list[Math.floor(next() * list.length)]

/** All numbers of a sentence that are not inside a name. */
export function numbersIn(text, names) {
  const taken = []
  for (const name of names)
    if (/\d/.test(name))
      for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1))
        taken.push([i, i + name.length])
  const found = []
  for (const m of text.matchAll(/(?<![\p{L}\d.,/])\d[\d,]*(?:\.\d+)?(?![\p{L}\d/])/gu))
    found.push({
      at: m.index,
      end: m.index + m[0].length,
      value: Number(m[0].replace(/,/g, '')),
      told: m[0],
    })
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}-])(${words.join('|')})(?![\\p{L}-])`, 'giu')))
    found.push({
      at: m.index,
      end: m.index + m[0].length,
      value: words.indexOf(m[0].toLowerCase()) + 1,
      word: true,
    })
  return found.filter((f) => !taken.some(([a, b]) => f.at >= a && f.end <= b))
}

/** The sentence with one other number. */
export function otherNumber(text, names, next) {
  const numbers = numbersIn(text, names)
  if (!numbers.length) return undefined
  const it = pick(numbers, next)
  const digits = it.told?.split('.')[1]?.length ?? 0
  const step = 10 ** -digits
  let value = it.value
  // Some changes are small, as when a person types a digit wrong, and some are large.
  const size =
    next() < 0.5 ? step * (1 + Math.floor(next() * 3)) : Math.max(step, it.value * (0.2 + next()))
  value = next() < 0.5 && it.value - size > 0 ? it.value - size : it.value + size
  value = Number(value.toFixed(digits))
  if (value === it.value) value += step
  const told =
    it.word && words[value - 1]
      ? words[value - 1]
      : it.told?.includes(',')
        ? value.toLocaleString('en-GB')
        : value.toFixed(digits)
  return text.slice(0, it.at) + told + text.slice(it.end)
}

/** The sentence with one other name of the same level. `names` maps the names in use to a list of names. */
export function otherName(text, same, next) {
  const alone = (name) => {
    for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1))
      if (!/[\p{L}\d]/u.test(text[i - 1] ?? ' ') && !/[\p{L}\d]/u.test(text[i + name.length] ?? ' '))
        return true
    return false
  }
  const here = [...same.keys()].filter(alone)
  // A short name inside a longer one, such as `Data` in `Data quality`, is not the name that the sentence uses.
  const whole = here.filter((n) => !here.some((m) => m !== n && m.includes(n)))
  if (!whole.length) return undefined
  const name = pick(whole, next)
  const others = same
    .get(name)
    .filter((n) => n !== name && !text.includes(n) && !n.includes(name) && !name.includes(n))
  if (!others.length) return undefined
  return text.replace(name, () => pick(others, next))
}

/** For each name that a picture writes, the other names on the same level. */
export function namesOf(model) {
  const levels = []
  const walk = (node, level) => {
    ;(levels[level] ??= []).push(node.short ?? node.name)
    for (const child of node.children ?? []) walk(child, level + 1)
  }
  for (const root of model.roots) walk(root, 0)
  const same = new Map()
  for (const names of levels) {
    const once = [...new Set(names)]
    for (const name of once) if (!same.has(name)) same.set(name, once)
  }
  return same
}
