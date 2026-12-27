import type { Atlas } from '../model/atlas.js'
import { nameAt, namesOf, sole } from './check-names.js'
import { tokensOf } from './check-words.js'
import { factNames, maybeColumn } from './filter-columns.js'
import type { Column } from './filter-columns.js'
import { filterFrom, safe, testsOf } from './filter-read.js'
import { find, lastLevel, wordsToFilter } from './filter.js'
import { many, number } from './say.js'
import type { Claim, Filter } from './types.js'

// `21 of 87 capabilities fit: maturity below 3, owner Anna Berg` is the headline of a filter. The words after the colon
// are those of the filter, so CapViz can make the filter again and count.

const months =
  'January February March April May June July August September October November December'.split(' ')
/** `June 2025` as `2025-06`, and `9 June 2025` as `2025-06-09`. */
const dateIn = (text: string) => {
  const [, day, name, year] = /^(?:in )?(?:(\d{1,2}) )?([A-Z][a-z]+) (\d{4})$/.exec(text) ?? []
  const at = months.indexOf(name) + 1
  if (!at) return text
  const two = (n: number | string) => String(n).padStart(2, '0')
  return `${year}-${two(at)}${day ? '-' + two(day) : ''}`
}

const columns = (atlas: Atlas): Column[] =>
  [...factNames, 'gap', ...atlas.measures.keys(), ...atlas.sets.keys()]
    .flatMap((word) => maybeColumn(atlas, word) ?? [])
    .sort((a, b) => b.one.length - a.one.length)

/** Each filter that can have these words. The caller compares the words that the filter then has. */
function* wishes(part: string, all: readonly Column[]): Generator<string> {
  const inside = /^(not )?in (.+)$/.exec(part)
  if (inside) for (const key of ['domain', 'in']) yield `${key}${inside[1] ? '!=' : '='}${safe(inside[2])}`
  const rank =
    /^(?:and of these )?the (?:([\d,]+%?) with the )?(highest|lowest|largest|smallest|latest|earliest) (.+)$/.exec(
      part,
    )
  for (const { key, one } of all) {
    if (rank && (one === rank[3] || one.replace(/^last /, '') === rank[3])) {
      const way = /^(highest|largest|latest)$/.test(rank[2]) ? 'highest' : 'lowest'
      yield `${key}=${way}${rank[1] ? ' ' + rank[1].replace(',', '') : ''}`
    }
    if (part === `no ${one}`) yield `${key}=`
    if (part === `with a ${one}` || part === `with an ${one}`) yield `${key}!=`
    if (!part.startsWith(one + ' ')) continue
    const rest = part.slice(one.length + 1)
    for (const [form, sign] of [
      [/^(?:below|before) (.+)$/, '<'],
      [/^(?:above|after) (.+)$/, '>'],
      [/^(.+) or (?:less|lower|earlier)$/, '<='],
      [/^(.+) or (?:more|higher|later)$/, '>='],
      [/^not (.+)$/, '!='],
      [/^contains (.+)$/, '~'],
      [/^(.+)$/, '='],
      // `Priority Very low` is `Very low or lower`, because no word is below it.
      [/^(.+)$/, '<='],
      [/^(.+)$/, '>='],
    ] as const) {
      const value = form.exec(rest)?.[1]
      if (value === undefined) continue
      const mean = /^the average of /.test(value) ? 'average' : dateIn(value)
      yield key + sign + mean
      yield key + sign + safe(mean)
    }
  }
}

/** The filter with exactly these words, or a filter that a person can say in this way. */
function filterWith(says: string, atlas: Atlas): Filter | undefined {
  const all = columns(atlas)
  const read = (text: string): string[] | undefined => {
    const cuts = [...text.matchAll(/, /g)].map((m) => m.index)
    for (const cut of [...cuts, text.length]) {
      const part = text.slice(0, cut)
      for (const wish of wishes(part, all)) {
        let own: string
        try {
          const tests = testsOf(atlas, wish)
          // `In Payments` can be a domain or a group. Only one of them has the name.
          if (tests.some((t) => t.help)) continue
          own = filterFrom(tests).says
        } catch {
          continue
        }
        if (own !== part.replace(/^and of these /, '')) continue
        const rest = cut === text.length ? [] : read(text.slice(cut + 2))
        if (rest) return [wish, ...rest]
      }
    }
    return undefined
  }
  const parts = read(says)
  if (!parts) return wordsToFilter(says, atlas)
  const filter = filterFrom(testsOf(atlas, parts.join(' and ')))
  return filter.says === says ? filter : undefined
}

const line = /^(?:In (.+), )?(none|[\d,]+) of (?:the |our )?([\d,]+) capabilit(?:y|ies) fits?: (.+?)\.?$/i

/** The claims in the line of a filter: how many fit, and of how many. */
export function filterClaims(text: string, given: Atlas): Claim[] | undefined {
  const found = line.exec(text)
  if (!found) return undefined
  const [, place, count, of, says] = found
  let atlas = lastLevel(given)
  if (place !== undefined) {
    const tokens = tokensOf(place)
    const named = nameAt(namesOf(given.full), tokens, 0, true)
    const thing = named && named.length === tokens.length ? sole(named) : undefined
    if (!thing?.node) return undefined
    atlas = given.full.with({ focus: thing.id })
  } else if (given.options.focus !== undefined && Number(of.replace(/,/g, '')) === given.full.leaves.length)
    atlas = given.full
  const filter = filterWith(says, atlas)
  if (!filter) return undefined
  const { ids, of: all, unknown } = find(filter, atlas)
  const claim = (word: string, from: number, right: number, because: string): Claim => {
    const at = text.indexOf(word, from)
    const value = /^none$/i.test(word) ? 0 : Number(word.replace(/,/g, ''))
    const ok = value === right
    return {
      text: word,
      at: [at, at + word.length],
      verdict: ok ? 'true' : 'false',
      because,
      ...(!ok && { instead: right || !/^n/i.test(word) ? number(right) : 'None' }),
    }
  }
  const first = place === undefined ? 0 : place.length + 5
  const dark = unknown ? ` ${many(unknown, 'capability has', 'capabilities have')} no value for it.` : ''
  return [
    claim(
      count,
      first,
      ids.length,
      `${ids.length ? number(ids.length) : 'None'} of ${many(all, 'capability', 'capabilities')} ${ids.length > 1 ? 'fit' : 'fits'}: ${filter.says}.${dark}`,
    ),
    claim(of, first + count.length, all, `The number of capabilities is ${number(all)}.`),
  ]
}
