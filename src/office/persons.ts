import { nameGroups } from '../model/alike.js'
import { commas } from '../model/table.js'
import { isEmpty } from './amounts.js'

/** Two names with the same key differ only in case, spaces, accents and hyphens. `C`, `C++` and `C#` are three. */
export const sameKey = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[\s\-–_./'’,()]+/g, '')

const wordsIn = (s: string) => s.split(/[\s.]+/).filter(Boolean)
/** Two to four words that start with a capital letter, without a digit: `Anna Berg`, `J. van Dijk`. */
const person = (s: string) => {
  const words = wordsIn(s)
  return (
    words.length > 1 &&
    words.length < 5 &&
    words.every((w) => /^[\p{L}'’-]+$/u.test(w)) &&
    /^\p{Lu}/u.test(words[0]) &&
    /^\p{Lu}/u.test(words.at(-1)!)
  )
}
/** The number of a step, or a delay: `Book a flight (2)`. */
const atEnd = /\s*\(\d[^()]*\)$/

/** One cell with a list of names. */
interface Part {
  names: string[]
  /** What a person can see in another way: `Anna Berg / Jonas Holm`, or `Ann, Bo`. */
  doubt?: 'two' | 'comma'
  /** The names, when the doubt is the other way. */
  other?: string[]
}

/** The names in the cells of one column. */
export interface Names {
  parts: (Part | undefined)[]
  /** Cells with two names that a sign such as `/` or `&` divides. */
  two: number[]
  /** Cells with a comma that can stand between two names, or inside one name. */
  comma: number[]
}

/** The names that mean the same. */
export interface Forms {
  /** For each other form of a name, the usual form. */
  forms: Map<string, string>
  /** Only capital letters and spaces differ, in all of the forms. */
  simple: boolean
  /** Names that fit more than one other name, such as `A. Berg`. */
  unclear: { name: string; fits: string[] }[]
}

const usual = /[;|\n]/
/** Words for no person, in a column with owners. */
export const nobody =
  /^(vacant|unassigned|not assigned|nobody|none|no owner|open|ledig|ingen|niemand|keiner|offen|vakant)$/i
/** `Oracle, Inc.` is one name. */
const withCompany = (parts: string[], next: string) => {
  if (parts.length && /^\s*(inc|ltd|llc|gmbh|ag|a\/s|plc|corp|co|bv|sa)\.?\s*$/i.test(next))
    parts[parts.length - 1] += ',' + next
  else parts.push(next)
  return parts
}
const trimmed = (list: readonly string[]) =>
  list.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s && !isEmpty(s))

/** Split the cells of a column with names. `people` is true for owners and other persons. */
export function namesIn(cells: readonly string[], people: boolean): Names {
  const count = new Map<string, number>()
  const add = (name: string) => count.set(sameKey(name), (count.get(sameKey(name)) ?? 0) + 1)
  const known = (name: string) => (count.get(sameKey(name)) ?? 0) > 0
  const first = cells.map((c) => (c ? trimmed(c.split(usual)) : []))
  const list = first.some((l) => l.length > 1)
  // The names that are clear: alone in a cell, or beside a semicolon.
  for (const names of first)
    for (const n of names) if (!/[,/&+]| (?:and|og|und) /.test(n)) add(n.replace(atEnd, ''))
  const withComma = first.flat().filter((n) => commas(n).length > 1)
  /** `Berg, Anna` in all cells is one person in each. */
  const lastFirst =
    people &&
    withComma.length > 1 &&
    withComma.every((n) => /^[^,]+, ?[^,]+$/.test(n) && !person(n.split(',')[0]))
  // The parts that come back in other cells show that the comma stands between two names.
  const pieces = new Map<string, number>()
  for (const names of first)
    for (const n of names)
      for (const p of new Set(commas(n).map((q) => sameKey(q.trim().replace(atEnd, '')))))
        pieces.set(p, (pieces.get(p) ?? 0) + 1)
  const again = (p: string) => (pieces.get(sameKey(p.replace(atEnd, ''))) ?? 0) > 1
  const comma =
    !people &&
    !list &&
    withComma.some((n) => {
      const parts = commas(n).map((p) => p.trim())
      return parts.some(again) || parts.every((p) => atEnd.test(p))
    })
  const read = (name: string): Part => {
    const parts = trimmed(commas(name).reduce<string[]>(withCompany, []))
    if (parts.length > 1) {
      if (!people) {
        if (comma || parts.every(again)) return { names: parts }
        return { names: [name], ...(parts.some(again) || !list ? { doubt: 'comma', other: parts } : {}) }
      }
      const turned = parts.length === 2 && known(parts[1] + ' ' + parts[0])
      if (turned) return { names: [name] }
      if (parts.every((p) => person(p))) return { names: parts }
      if (parts.every(known)) return { names: parts, doubt: 'comma', other: [name] }
      if (lastFirst || !parts.some(known)) return { names: [name] }
      return { names: [name], doubt: 'comma', other: parts }
    }
    if (people) {
      const two = trimmed(name.split(/\s*\/\s*|\s+[&+]\s+|\s+(?:and|og|und)\s+/i))
      if (two.length > 1) {
        const slash = name.includes('/')
        if (two.every((p) => person(p) || known(p)) && (slash || two.some(known) || two.every(person)))
          // `Sales & Marketing` is often one department.
          return two.every(person)
            ? { names: two, doubt: 'two', other: [name] }
            : { names: slash ? two : [name], doubt: 'two', other: slash ? [name] : two }
      }
    }
    return { names: [name] }
  }
  const memory = new Map<string, Part | undefined>()
  const parts = cells.map((c, i) => {
    if (!c || !first[i].length) return undefined
    if (!memory.has(c)) {
      const all = first[i].map(read)
      const doubt = all.find((p) => p.doubt)?.doubt
      memory.set(c, {
        names: all.flatMap((p) => p.names),
        ...(doubt ? { doubt, other: all.flatMap((p) => p.other ?? p.names) } : {}),
      })
    }
    return memory.get(c)
  })
  const where = (doubt: Part['doubt']) => parts.flatMap((p, i) => (p?.doubt === doubt ? [i] : []))
  return { parts, two: where('two'), comma: where('comma') }
}

/** Find the names that mean the same, and give each of them its most usual form. */
export function formsOf(names: Iterable<string>, people: boolean): Forms {
  const forms = new Map<string, string>()
  const unclear: Forms['unclear'] = []
  let simple = true
  const all = [...names]
  const own = new Set(all)
  /** An address or a department is not a part of the name: `anna.berg@bank.com`, `Anna Berg (Risk)`. */
  const bare = (name: string) => {
    const mail = /^([\p{L}'’-]+[._][\p{L}'’._-]+)@/u.exec(name)
    if (mail) return mail[1].replace(/[._]/g, ' ')
    const short = name.replace(/\s*\([^()]*\)$/, '')
    return short !== name && own.has(short) ? short : name
  }
  if (!people) {
    const groups = new Map<string, Map<string, number>>()
    for (const n of all) {
      const key = sameKey(n)
      if (!groups.has(key)) groups.set(key, new Map())
      groups.get(key)!.set(n, (groups.get(key)!.get(n) ?? 0) + 1)
    }
    const tidy = (n: string) => (n !== n.toLowerCase() ? 0 : 1)
    for (const group of groups.values())
      if (group.size > 1) {
        const [best, ...rest] = [...group].sort((a, b) => tidy(a[0]) - tidy(b[0]) || b[1] - a[1])
        for (const [name] of rest) forms.set(name, best[0])
      }
    return { forms, simple, unclear }
  }
  // Only names with the same last word can be the same person, and this keeps a long list fast.
  const buckets = new Map<string, string[]>()
  for (const n of all) {
    const form = bare(n)
    const [last, given] = form.split(',')
    const key = sameKey(
      (given === undefined ? (wordsIn(form).at(-1) ?? form) : (wordsIn(last).at(-1) ?? last)).trim(),
    )
    const bucket = buckets.get(key)
    if (bucket) bucket.push(form)
    else buckets.set(key, [form])
  }
  const best = new Map<string, string>()
  for (const bucket of buckets.values()) {
    if (new Set(bucket).size === 1) {
      best.set(bucket[0], bucket[0])
      continue
    }
    const groups = nameGroups(bucket, true)
    for (const group of groups) for (const n of group) best.set(n, group[0])
    // `A. Berg` stays alone when there is an Anna Berg and an Adam Berg.
    for (const [name] of groups) {
      const words = wordsIn(name.includes(',') ? name.split(',').reverse().join(' ') : name)
      if (words.length < 2 || words[0].length !== 1) continue
      const fits = groups
        .map((g) => g[0])
        .filter((g) => g !== name && wordsIn(g)[0].toLowerCase().startsWith(words[0].toLowerCase()))
      if (fits.length > 1) unclear.push({ name, fits })
    }
  }
  for (const n of own) {
    const to = best.get(bare(n))!
    if (to === n) continue
    forms.set(n, to)
    if (sameKey(n) !== sameKey(to)) simple = false
  }
  return { forms, simple, unclear }
}

/** True when most of the names look like persons. */
export const arePeople = (names: readonly string[]) => {
  const some = names.slice(0, 500)
  return (
    some.length > 0 &&
    some.filter((n) => person(n) || /^\p{L}+, \p{L}+/u.test(n)).length >= some.length * 0.6
  )
}
