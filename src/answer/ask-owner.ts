import type { Atlas } from '../model/atlas.js'
import type { ItemSet } from '../model/types.js'
import type { Match } from './ask-names.js'
import { chosenBy } from './ask-part.js'
import { nameOf, plain, Sentence, verbs, isClear } from './ask-sentence.js'
import { article, join, lookOf } from './ask-table.js'
import { capabilitiesOf, counted, itemsOf, lowestOf, peopleIn, wordsOf, writtenIn } from './ask-things.js'
import { listed, many, number, partText } from './say.js'
import type { Fact } from './types.js'

// `Who owns Payments?` wants names, and `Which capabilities have nobody?` wants the ones without a name.

const duty = '(?:accountable|responsible|own\\w*|in charge|look\\w* after|manag\\w+|leads?|runs?)'
const ownersIn = (atlas: Atlas) =>
  [...atlas.sets.values()].find((s) => s.role === 'units' && s.items.length)
/** The owners of one thing of the model, or the capabilities that have none. */
export function ownerFact(
  question: string,
  names: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
  full: readonly string[],
): (Fact & { lacks?: string; taken?: string }) | undefined {
  const set = ownersIn(atlas) ?? peopleIn(atlas)
  if (!set) return undefined
  const text = plain(question, names, raw, [...full])
  if (names.some((_, k) => !text.includes(`§${k}`))) return undefined
  const clear = names.every(isClear)
  // `Who looks after the runway?` The answer has the complete name, such as `Runway management`.
  const told = clear || names.length === 1 ? ownersOf(question, text, names, set, atlas) : undefined
  // The picture shows a column as a colour, and not as a list. A column with more than 12 names has no colours.
  if (!atlas.sets.has(set.id)) {
    const found = told ?? (clear ? ownersOfSome(question, set, atlas) : undefined)
    const encode = atlas.measures.get(set.id)?.type === 'category' ? { color: set.id } : {}
    return found && { ...found, look: { ...found.look!, encode } }
  }
  if (!clear) return told
  return ownerless(question, text, names, atlas) ?? told ?? ownersOfSome(question, set, atlas)
}

/** `Who owns the weak ones in Payments?` The capabilities are a choice, and each owner has some of them. */
function ownersOfSome(
  question: string,
  set: ItemSet,
  atlas: Atlas,
): (Fact & { taken: string }) | undefined {
  const rest = new RegExp(
    `^\\W*(?:who (?:is |are )?(?:the )?(?:${duty}|${wordsOf(set)})(?: (?:for|of))?|whose are) (.+?)\\W*$`,
    'i',
  ).exec(question)?.[1]
  const chosen = rest && chosenBy(rest, atlas)
  if (!chosen || !chosen.ids.size) return undefined
  const things = itemsOf(set, atlas)
  const rows = things.list
    .map((t) => ({ t, n: t.leaves.filter((l) => chosen.ids.has(l.id)).length }))
    .filter((r) => r.n)
    .sort((a, b) => b.n - a.n || a.t.name.localeCompare(b.t.name))
  const [first, ...more] = rows
  if (!first) return undefined
  const total = chosen.ids.size
  const of = first.n === total ? `all ${number(total)}` : `${number(first.n)} of the ${number(total)}`
  const [one] = chosen.ids
  return {
    text:
      total === 1
        ? `${join(rows.map((r) => r.t.name))} ${more.length ? 'have' : 'has'} the capability ${chosen.phrase}: ${atlas.find(one)!.name}`
        : `${first.t.name} has ${of} capabilities ${chosen.phrase}${more.length ? `, then ${listed(more.slice(0, 2).map((r) => `${r.t.name} ${number(r.n)}`))}` : ''}`,
    nodes: [...chosen.ids],
    proof: {
      how: `This counts the capabilities at the lowest level for each ${things.one}: ${chosen.says}. The rows have all ${counted(rows.length, things)}.`,
      columns: ['Capabilities', 'Part'],
      rows: rows.map((r) => ({ name: r.t.name, values: [r.n, partText(r.n / total)] })),
    },
    look: {
      view: 'map',
      encode: { list: set.id },
      ...(chosen.where && { where: chosen.where }),
      asked: question,
    },
    taken: chosen.taken,
  }
}

/** `Lucas Meyer has 66 of the 191 capabilities in Payments, then Mikkel Lund 53 and Anna Berg 34`. */
function ownersOf(
  question: string,
  text: string,
  names: readonly Match[],
  set: ItemSet,
  atlas: Atlas,
): (Fact & { lacks?: string }) | undefined {
  const [name, ...others] = names
  if (!name || others.length || (name.is.kind === 'item' && name.is.set === set)) return undefined
  const people = `(?:${wordsOf(set)})`
  const s = new Sentence(text)
  const asks = new RegExp(
    `\\b(?:who|whose|whom)\\b|\\b(?:which|what) (?:is |are )?(?:the |our )?${people}\\b`,
  )
  if (!s.take(asks) || s.has(/\b(?:most|least|too|more|less|no|not|without|if|when)\b/)) return undefined
  // `Who uses the payment hub?` is about its users.
  if (!new RegExp(`\\b(?:${duty}|${people})\\b`).test(text)) return undefined
  s.drop(new RegExp(`\\b(?:${duty}|${people}|clear|named|contact|boss|head|person)\\b`, 'g'))
  s.drop(/\b(?:capabilit(?:y|ies)|domain|area|group|system|application|product|project|journey)\b/g)
  if (s.left.length) return undefined
  const { is } = name
  const node = is.kind === 'item' ? undefined : atlas.find(is.node.id)
  const leaves =
    node?.leaves ?? (is.kind === 'item' ? [...new Set(is.item.nodes.flatMap((n) => n.leaves))] : [])
  if (!leaves.length) return undefined
  const { list, one, more } = itemsOf(set, atlas)
  const inside = new Set(leaves)
  const rows = list
    .map((t) => ({ t, n: t.leaves.filter((l) => inside.has(l)).length }))
    .filter((r) => r.n)
    .sort((a, b) => b.n - a.n || a.t.name.localeCompare(b.t.name))
  // The row of the group itself can have a name, and then this person is the first answer.
  const head = node?.children.length ? list.filter((t) => t.item!.nodes.includes(node)) : []
  const what = nameOf(name)
  const of = node ? what : `the capabilities of ${what}`
  const total = leaves.length
  const all = `${many(total, 'capability', 'capabilities')} in ${what}`
  const [first, ...rest] = rows
  const has = (r: (typeof rows)[number]) => (r.n === total ? `all ${all}` : `${number(r.n)} of the ${all}`)
  let answer: string
  if (!first) answer = `${of[0].toUpperCase()}${of.slice(1)} ${node ? 'has' : 'have'} no ${one} in the data`
  else if (head.length)
    answer = `The ${head.length === 1 ? one : more} of ${what} ${head.length === 1 ? 'is' : 'are'} ${join(head.map((t) => t.name))}, and ${first.t.name} has ${has(first)}`
  else if (total === 1 || (!rest.length && first.n === total))
    answer =
      rows.length === 1
        ? `The ${one} of ${total > 1 ? `all ${all}` : of} is ${first.t.name}`
        : `The ${more} of ${of} are ${join(rows.map((r) => r.t.name))}`
  else
    answer = `${first.t.name} has ${has(first)}${rest.length ? `, then ${listed(rest.slice(0, 2).map((r) => `${r.t.name} ${number(r.n)}`))}` : ''}`
  const without = leaves.filter((l) => !rows.some((r) => r.t.leaves.includes(l))).length
  const shared = rows.reduce((sum, r) => sum + r.n, 0) + without - total
  const things = itemsOf(set, atlas)
  return {
    text: answer,
    nodes: node ? [node.id] : leaves.map((l) => l.id),
    proof: {
      how:
        `This counts the capabilities at the lowest level for each ${one}. The rows have all ${counted(rows.length, things)}.` +
        (without ? ` ${many(without, 'capability has', 'capabilities have')} no ${one}.` : '') +
        (shared > 0 ? ` A capability with two or more ${more} counts for each one.` : ''),
      columns: ['Capabilities', 'Part'],
      rows: rows.map((r) => ({ name: r.t.name, values: [r.n, partText(r.n / total)] })),
    },
    look: {
      ...lookOf(
        question,
        { atlas, things, amount: capabilitiesOf(), place: node && { name: what, node } },
        [],
      ),
      ...(node
        ? {}
        : {
            where: `${is.kind === 'item' ? is.set.id : 'id'}=${/,|\b(?:and|or)\b/i.test(what) ? `"${what}"` : what}`,
          }),
      encode: { list: set.id },
    },
    ...(is.kind === 'item' &&
      is.set.role === 'systems' && {
        lacks: `Your data has no ${one} of ${what} itself. The names are those of the capabilities that use it.`,
      }),
  }
}

/**
 * `Which capabilities have nobody accountable for them?` The owner of a group goes down to all that is in it, so a
 * capability without a name in its own cell has an owner that nobody gave it. The answer tells both.
 */
function ownerless(
  question: string,
  text: string,
  names: readonly Match[],
  atlas: Atlas,
): Fact | undefined {
  const set = [...atlas.sets.values()].find((s) => s.role === 'units' && s.items.length)
  if (!set) return undefined
  const { list, one, more } = itemsOf(set, atlas)
  const people = `(?:${wordsOf(set)})`
  const none = new RegExp(
    `\\b(?:no|without|without an?|missing|missing an?|lacks?|lacks? an?|not have an?) (?:clear |named )?${people}\\b|` +
      `\\b(?:nobody|no one|noone)(?: (?:is|has|who|that|feels))* ${duty}|\\bnot (?:owned|assigned)\\b|\\b(?:unowned|ownerless|orphan\\w*)\\b`,
  )
  const s = new Sentence(text)
  if (!s.take(none) || names.length > 1 || names.some((n) => n.is.kind === 'item')) return undefined
  s.drop(verbs)
  s.drop(/\b(?:anyone|anybody|them|show|list|find)\b/g)
  if (s.left.length) return undefined
  const node = names[0] && atlas.find(names[0].is.node!.id)
  const leaves = node?.leaves ?? atlas.leaves
  const owners = new Map<string, string[]>()
  for (const t of list) for (const l of t.leaves) owners.set(l.id, [...(owners.get(l.id) ?? []), t.name])
  const written = writtenIn(set, atlas)
  const nobody = leaves.filter((l) => !owners.has(l.id))
  const given = written ? leaves.filter((l) => owners.has(l.id) && !written.has(l.id)) : []
  const all = `of the ${many(leaves.length, 'capability', 'capabilities')}${node ? ` of ${node.name}` : ''}`
  const have = (n: number) => (n === 1 ? 'has' : 'have')
  const their = (n: number) => (n === 1 ? 'its' : 'their')
  const of = (n: number) => `${number(n)} ${all} ${have(n)}`
  const text1 =
    nobody.length && given.length
      ? `${of(nobody.length)} no ${one}, and ${number(given.length)} more take the one of their group`
      : nobody.length
        ? `${of(nobody.length)} no ${one}`
        : given.length
          ? `${of(given.length)} no ${one} of ${their(given.length)} own and ${given.length === 1 ? 'takes' : 'take'} the one of ${their(given.length)} group`
          : `Each ${all} has ${article(one)}`
  const rows = [...nobody, ...given]
  const things = lowestOf(atlas, node)
  return {
    text: text1,
    nodes: rows.map((l) => l.id),
    proof: {
      how:
        `This compares the list ${set.label} with the capabilities at the lowest level.` +
        (given.length
          ? ` For ${many(given.length, 'capability', 'capabilities')} the data has no name of ${their(given.length)} own, so CapViz takes the ${one} of the group above.`
          : written
            ? ''
            : ` The data does not tell which ${more} come from a group.`),
      columns: ['Domain', `${one[0].toUpperCase()}${one.slice(1)} of the group`],
      rows: rows.map((l) => ({
        id: l.id,
        name: l.name,
        values: [l.domain.name, listed(owners.get(l.id) ?? [])],
      })),
    },
    look: {
      ...lookOf(
        question,
        { atlas, things, amount: capabilitiesOf(), place: node && { name: node.name, node } },
        [],
      ),
    },
  }
}
