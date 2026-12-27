/** Names that a person reads as the same: other case, spaces, accents, hyphens or a plural. */
const words = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** The key of a name. Two names with the same key differ only in case, spaces, accents and signs. */
export const nameKey = (name: string) => words(name).join(' ')

/** The number of letters that differ: one letter more, less or other, or two letters in the other order. */
function distance(a: string, b: string, most: number) {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let least = i
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      let v = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, before[j - 2] + 1)
      row.push(v)
      least = Math.min(least, v)
    }
    if (least > most) return most + 1
    before = last
    last = row
  }
  return last[b.length]
}

const small = new Set(['and', 'of', 'the', 'for', 'to', 'in', 'og', 'und', 'et', 'de'])
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ies|es|s)$/, (e) => (e === 'ies' ? 'y' : '')) : w)

/** Two words that are the same, or that differ only in a typing error. From 0 to 1. */
function wordLike(a: string, b: string) {
  if (a === b) return 1
  if (stem(a) === stem(b)) return 0.95
  // A digit is never a typing error: Region 1 is not Region 2.
  if (/\d/.test(a + b)) return 0
  const long = Math.max(a.length, b.length)
  const most = long >= 8 ? 2 : long >= 4 ? 1 : 0
  const d = most ? distance(a, b, most) : 1
  return d <= most ? 1 - d / long : 0
}

/**
 * How much two names look the same, from 0 to 1. The order of the words, small words and typing errors count
 * only a little. 1 is the same name, 0.85 and more is probably the same thing, and below 0.5 is a different one.
 */
export function alike(a: string, b: string): number {
  const x = words(a),
    y = words(b)
  if (!x.length || !y.length) return 0
  if (x.join(' ') === y.join(' ')) return 1
  const weight = (w: string) => (small.has(w) ? 0.2 : 1)
  const left = [...y]
  let hit = 0
  let moved = 0
  x.forEach((w, i) => {
    let best = 0,
      at = -1
    left.forEach((v, j) => {
      const s = v ? wordLike(w, v) : 0
      if (s > best) {
        best = s
        at = j
      }
    })
    if (at < 0) return
    hit += best * (weight(w) + weight(left[at]))
    if (at !== i) moved += 1
    left[at] = ''
  })
  const all = [...x, ...y].reduce((s, w) => s + weight(w), 0)
  return Math.max(0, Math.min(0.99, hit / all - Math.min(0.04, moved * 0.01)))
}

/** The words of a person, with the first name first, also for `Berg, Anna`. */
const partsOf = (name: string) => {
  const [last, first] = name.split(',')
  return words(first === undefined ? name : first + ' ' + last)
}

/** The same person in other words: `Anna Berg`, `Berg, Anna`, `anna berg`, and also `A. Berg`. */
function samePerson(x: readonly string[], y: readonly string[]) {
  if (x.join(' ') === y.join(' ')) return true
  if (x.length !== y.length || x.length < 2 || x.at(-1) !== y.at(-1)) return false
  return x.every((w, i) => w === y[i] || ((w.length === 1 || y[i].length === 1) && w[0] === y[i][0]))
}

/**
 * Put the names that mean the same in groups. The most usual name of each group comes first. A name that fits two
 * groups, such as `A. Berg` when there is an Anna Berg and an Adam Berg, stays alone.
 */
export function nameGroups(names: Iterable<string>, people = false): string[][] {
  const count = new Map<string, number>()
  for (const n of names) if (n.trim()) count.set(n, (count.get(n) ?? 0) + 1)
  // A name with all its words comes before one with only a first letter. Then the most usual one comes first.
  const isShort = (all: readonly string[]) => people && all.some((w) => w.length === 1)
  const tidy = (n: string) => (n === n.trim() && n !== n.toLowerCase() && !n.includes(',') ? 0 : 1)
  const all = [...count]
    .map(([name, count]) => {
      const own = words(name)
      const short = isShort(own)
      return { name, key: own.join(' '), short, rank: (short ? 2 : 0) + tidy(name), count }
    })
    .sort((a, b) => a.rank - b.rank || b.count - a.count)
  const groups: string[][] = []
  const byKey = new Map<string, string[]>()
  // A name with all its words is only the same as a name with the same words, because no short name is in a group yet.
  // A short name needs the same last word and the same first letters. This keeps a long list fast.
  type Person = { group: string[]; parts: string[] }
  const [exact, near] = [new Map<string, Person[]>(), new Map<string, Person[]>()]
  const listOf = (map: Map<string, Person[]>, key: string) => {
    const list = map.get(key) ?? []
    map.set(key, list)
    return list
  }
  for (const { name, key, short } of all) {
    const same = byKey.get(key)
    if (same) {
      same.push(name)
      continue
    }
    const parts = people ? partsOf(name) : []
    const alikes = listOf(near, [...parts.map((w) => w[0]), parts.at(-1)].join(' '))
    const equals = listOf(exact, parts.join(' '))
    const fits = people ? (short ? alikes : equals).filter((p) => samePerson(p.parts, parts)) : []
    const group = fits.length === 1 ? fits[0].group : []
    if (!group.length) {
      groups.push(group)
      alikes.push({ group, parts })
      equals.push({ group, parts })
    }
    group.push(name)
    byKey.set(key, group)
  }
  return groups
}
