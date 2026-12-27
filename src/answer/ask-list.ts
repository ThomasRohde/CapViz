import type { Atlas } from '../model/atlas.js'
import type { ItemSet } from '../model/types.js'
import type { Match } from './ask-names.js'
import { extras, isClear, plain, Sentence } from './ask-sentence.js'
import { choiceIn, join, lookOf } from './ask-table.js'
import { capabilitiesOf, counted, groupsOf, itemsOf, peopleIn, wordsOf } from './ask-things.js'
import type { Things } from './ask-things.js'
import { split } from './ask-words.js'
import { number } from './say.js'
import type { Fact } from './types.js'

// `Which risks do we have?`, `our projects` and `the red ones of the risks`. The question wants a list as it is, or the
// items with one word in a column. It wants no number and no ranking.

const asks =
  /^(?:please )?(?:(?:list|show|give|name|tell|see|find)(?: me| us)?|which|what|how many)\b|\b(?:do|did) we (?:have|know|run|own|use)(?: got)?\b|\b(?:are there|exist|have we got|is there|is on our list)\b/g
const small =
  /\b(?:all|every|each|the|our|we|of|complete|full|whole|different|various|lists?|overview|names?|are|is|have|has|with|that|which|there|any|marked|in)\b/g
const hidden = /^(?:id|name|short|color|description|start|url|link|capabilities)$/i

/** The number of columns that a person can read in the proof. */
const most = 4

export function listFact(
  question: string,
  names: readonly Match[],
  atlas: Atlas,
  full: readonly string[],
): (Fact & { taken?: string }) | undefined {
  // `Security` in `the security risks` is a word of the list, and also a part of a name.
  if (names.some((n) => isClear(n) || n.not)) return undefined
  const text = plain(question, [], [], [...full])
  const people = peopleIn(atlas)
  const all = [...atlas.sets.values(), ...(people ? [people] : [])].filter((s) => s.items.length)
  for (const set of all) {
    const own = new RegExp(`\\b(?:${wordsOf(set)})\\b`, 'u')
    if (!own.test(text)) continue
    const found = choiceIn(text, atlas)
    const choice = found?.set === set && own.test(found.text) ? found : undefined
    const s = new Sentence(choice?.text ?? text)
    s.take(own)
    const [verb] = /^(?:list|show|see|find)(?: me)?\b/.exec(s.text) ?? []
    s.drop(asks)
    s.drop(extras)
    s.drop(small)
    if (choice) s.drop(/\b(?:stat(?:e|us)|value|column|from|by)\b/g)
    if (s.text) continue
    const things = itemsOf(set, atlas)
    const on = choice ? things.list.filter((t) => choice.items.has(t.item)) : things.list
    return {
      text: choice
        ? `${on.length} of the ${counted(set.items.length, things)} ${on.length === 1 ? 'has' : 'have'} ${choice.says}${on.length < 6 ? `: ${join(on.map((t) => t.name))}` : ''}`
        : `The model has ${counted(on.length, things)}${on.length < 6 ? `: ${join(on.map((t) => t.name))}` : ''}`,
      nodes: choice ? [...new Set(on.flatMap((t) => t.leaves.map((l) => l.id)))] : [],
      proof: rowsOf(set, { ...things, list: on }),
      look: {
        ...lookOf(question, { atlas, things, amount: capabilitiesOf() }, choice ? on : []),
        ...(!choice && set.role !== 'units' && { params: { marks: set.id } }),
      },
      ...(verb && { taken: verb }),
    }
  }
  // `Which vendors do we have?`
  for (const set of all)
    for (const { label, things } of groupsOf(set, atlas)) {
      const s = new Sentence(text)
      if (!s.take(new RegExp(`\\b(?:${things.one}|${things.more})\\b`, 'u'))) continue
      s.drop(asks)
      s.drop(extras)
      s.drop(small)
      if (s.text) continue
      const { list } = things
      return {
        text: `The ${counted(set.items.length, itemsOf(set, atlas))} have ${counted(list.length, things)}${list.length < 6 ? `: ${join(list.map((t) => t.name))}` : ''}`,
        nodes: [],
        proof: {
          how: `These are all names in the column ${label} of the list ${set.label}.`,
          columns: [set.label],
          rows: list.map((t) => ({ name: t.name, values: [t.items!.length] })),
        },
        look: lookOf(question, { atlas, things, amount: capabilitiesOf() }, []),
      }
    }
  return undefined
}

/** The rows of a list, with its first columns. */
function rowsOf(set: ItemSet, { list, more }: Things): Fact['proof'] {
  const keys = [...new Set(set.items.flatMap((i) => Object.keys(i.data)))]
    .filter((k) => !hidden.test(k))
    .filter((k) =>
      set.items.some((i) => ['string', 'number'].includes(typeof i.data[k]) && i.data[k] !== ''),
    )
    .slice(0, most)
  const title = (k: string) =>
    k === 'end' && set.role === 'systems' ? 'End of support' : k[0].toUpperCase() + k.slice(1)
  return {
    how: `These are the ${more} of the list ${set.label}, in its order.`,
    columns: [...keys.map(title), 'Capabilities'],
    rows: list.map((t) => ({
      name: t.name,
      values: [
        ...keys.map((k) => {
          const v = t.item!.data[k]
          return typeof v === 'number' || typeof v === 'string' ? v : undefined
        }),
        t.leaves.length,
      ],
    })),
  }
}

/**
 * The words for a list or for one of its columns in a question, when a headline is not about this list. A picture of the
 * maturity is no answer to `the total risk score`, and `risk` alone is also a usual word.
 */
export function listsNotSaid(plainText: string, said: string, about: ReadonlySet<string>, atlas: Atlas) {
  const text = split(plainText).join(' ')
  const has = split(said).join(' ')
  return [...atlas.sets.values()].flatMap((set) => {
    const own = new RegExp(`\\b(?:${wordsOf(set)})\\b`, 'u')
    const word = own.exec(text)
    if (!set.items.length || !word) return []
    if (about.has(set.id) || own.test(has)) {
      // `The status of our projects` is not in a picture of their dates.
      const keys = new Set(set.items.flatMap((i) => Object.keys(i.data)))
      return [...keys].flatMap((key) => {
        if (hidden.test(key) || key === 'end') return []
        const label = key === 'state' ? 'stat(?:e|us)' : split(key.replace(/ *\([^()]*\)$/, '')).join(' ')
        const column = label.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${label}(?![\\p{L}\\p{N}])`, 'u')
        const found = column && column.exec(text)
        return found && !column.test(has) ? found[0].split(' ') : []
      })
    }
    const chosen = choiceIn(text, atlas)
    const value = chosen?.set === set ? split(chosen.says).filter((w) => text.split(' ').includes(w)) : []
    return [...new Set([...word[0].split(' '), ...value])]
  })
}
