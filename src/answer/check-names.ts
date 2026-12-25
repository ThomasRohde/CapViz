import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { stem, tokensOf } from './check-words.js'
import type { Token } from './check-words.js'

/** A thing with a name: a capability at any level, or an item of a set, such as a system. */
export interface Thing {
  id: string
  name: string
  short: string
  /** The capability in the full model. */
  node?: Node
  set?: ItemSet
  item?: Item
}

/** What a part of a sentence can name. */
export interface Named {
  things: readonly Thing[]
  /** True when the sentence has the full name or the short name. */
  exact: boolean
  /** Other things with these words in their names. */
  maybe: readonly Thing[]
  /** The number of tokens. */
  length: number
}

interface Index {
  exact: Map<string, Thing[]>
  /** Each run of words in a name, to find a part of a name. */
  runs: Map<string, Thing[]>
  initials: Map<string, Thing[]>
}

/** The one capability of a name, or the one item when no capability has this name. */
export function sole(n: Named | undefined): Thing | undefined {
  if (!n) return undefined
  const caps = n.things.filter((t) => t.node)
  const list = caps.length ? caps : n.things
  return list.length === 1 ? list[0] : undefined
}

/** Words that stand in many names and in many sentences. One of them alone names nothing. */
const common = new Set(
  `first new next good best other our more most time work year day home up out over one two three all own change open part
  use high low small large long short fast real main key same right left end start plan case level point line place
  market customer business service management process system group team`.split(/\s+/),
)
const link = new Set('and of the for in to on a or with by'.split(' '))
const isWord = (t: Token) => /^[\p{L}\p{N}]/u.test(t.low) || t.low === '&'
const keyOf = (t: Token) => (t.low === '&' ? 'and' : t.stem)
const joins = new Set(['-', '–', '/', "'", '’', '.'])

function indexOf(atlas: Atlas): Index {
  const exact = new Map<string, Thing[]>(),
    runs = new Map<string, Thing[]>(),
    initials = new Map<string, Thing[]>()
  const note = (map: Map<string, Thing[]>, key: string, thing: Thing) => {
    const list = map.get(key)
    if (!list) map.set(key, [thing])
    else if (list[list.length - 1] !== thing) list.push(thing)
  }
  const add = (thing: Thing) => {
    for (const name of new Set([thing.name, thing.short])) {
      const words = tokensOf(name).filter(isWord).map(keyOf)
      if (!words.length) continue
      note(exact, words.join(' '), thing)
      for (let i = 0; i < words.length; i++) {
        let key = ''
        for (let k = i; k < Math.min(words.length, i + 7); k++) {
          key += (k > i ? ' ' : '') + words[k]
          note(runs, key, thing)
        }
      }
      // The long names need all their runs from the start, so that a sentence can have the complete name.
      let key = words.slice(0, 7).join(' ')
      for (let k = 7; k < words.length; k++) note(runs, (key += ' ' + words[k]), thing)
      const strong = words.filter((w) => !link.has(w))
      if (strong.length > 1) note(initials, strong.map((w) => w[0]).join(''), thing)
    }
  }
  for (const n of atlas.full.nodes) add({ id: n.id, name: n.name, short: n.short, node: n })
  for (const set of atlas.full.sets.values())
    for (const item of set.items)
      if (item.name) add({ id: set.id + '/' + item.id, name: item.name, short: item.name, set, item })
  return { exact, runs, initials }
}
export const namesOf = (atlas: Atlas) => atlas.full.memo('answer names', () => indexOf(atlas))

/** The highest things of a list: a person who writes `Technology` means the domain, not a small part of it. */
function highest(list: readonly Thing[]) {
  const caps = list.filter((t) => t.node)
  if (!caps.length) return list
  const top = Math.min(...caps.map((t) => t.node!.depth))
  return caps.filter((t) => t.node!.depth === top)
}

/** The longest name that starts at a token. `whole` permits only a complete name. */
export function nameAt(
  index: Index,
  tokens: readonly Token[],
  start: number,
  whole: boolean,
): Named | undefined {
  let key = '',
    found: Named | undefined
  const signs = new Set<string>()
  for (let i = start; i < tokens.length; i++) {
    const t = tokens[i]
    if (!isWord(t)) {
      if (i === start || !tokens[i + 1]) break
      // A sign between two words belongs to the name when it joins them, or when the name has it.
      if (!(joins.has(t.low) && t.glued && tokens[i + 1].glued)) signs.add(t.text)
      if (signs.size > 2) break
      continue
    }
    key += (key ? ' ' : '') + keyOf(t)
    const run = index.runs.get(key)
    if (!run) break
    const suits = (list: readonly Thing[] | undefined) =>
      (list ?? []).filter((x) => [...signs].every((s) => x.name.includes(s) || x.short.includes(s)))
    const written = plainText(tokens.slice(start, i + 1))
    const alike = suits(index.exact.get(key))
    // The product `Current account` is not the capability `Current accounts`.
    const equal = alike.filter((x) => [x.name, x.short].some((n) => plainText(tokensOf(n)) === written))
    const same = equal.length ? equal : alike
    if (same.length) {
      // `Technology` can also mean the domain `Technology and data`, but `Data` does not mean `Data quality`.
      const depth = Math.min(...same.map((x) => x.node?.depth ?? 0))
      const others = suits(run).filter(
        (x) => x.node && x.node.depth < depth && [x.name, x.short].some((n) => startsWith(n, key)),
      )
      found = { things: same, exact: true, maybe: others, length: i - start + 1 }
    } else if (!whole && !link.has(t.stem) && !link.has(tokens[start].stem) && key.length > 2) {
      const begins = (x: Thing) => [x.name, x.short].some((n) => startsWith(n, key))
      // One word with a small letter must be the first word of a capability.
      const bare = i === start && !/^\p{Lu}/u.test(t.text)
      if (bare && common.has(t.stem)) continue
      const list = suits(run).filter((x) => !bare || (x.node && begins(x)))
      if (!list.length) continue
      const begin = list.filter(begins)
      const best = highest(begin.length ? begin : list)
      found = {
        things: best.length === 1 ? best : [],
        exact: false,
        maybe: list.filter((x) => best.length > 1 || x !== best[0]),
        length: i - start + 1,
      }
    }
  }
  if (!found && !whole) {
    // `KYC` for `Know your customer`.
    const t = tokens[start]
    const list = /^\p{Lu}{2,6}$/u.test(t.text) ? (index.initials.get(t.low) ?? []) : []
    const best = highest(list)
    if (best.length === 1)
      return { things: best, exact: false, maybe: list.filter((x) => x !== best[0]), length: 1 }
  }
  return found
}
const startsWith = (name: string, key: string) =>
  (tokensOf(name).filter(isWord).map(keyOf).join(' ') + ' ').startsWith(key + ' ')
const plainText = (tokens: readonly Token[]) =>
  tokens
    .filter(isWord)
    .map((t) => t.low)
    .join(' ')
