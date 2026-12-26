import type { Atlas } from './atlas.js'
import type { ItemSet, Node } from './types.js'

/**
 * The words for a count of capabilities. All texts of CapViz use them, so that one number always stands for one
 * thing, also when a person copies it to a slide.
 *
 * | The picture shows              | A model with three levels                    | A model with more levels                            |
 * | the full model                 | 87 capabilities in 8 domains and 24 groups   | 3,073 capabilities on 5 levels, 2,230 at the lowest level |
 * | a part of its lowest level     | 32 of 87 capabilities                        | 32 of the 2,230 capabilities at the lowest level    |
 * | a part of a higher level       | 5 of the 24 capabilities at level 2          | 36 of the 90 capabilities at level 2                |
 */

const number = (v: number) => v.toLocaleString('en-GB')
const some = (v: number, one: string) => `${number(v)} ${v === 1 ? one : one.replace(/y$/, 'ie') + 's'}`

/**
 * The levels above the top of the picture: those of the opened capability, and those that a part of a model lost. A
 * file with a part of a model has the number of levels above its own top names in `levelsAbove`.
 */
export function levelsAbove(atlas: Atlas): number {
  const lost = atlas.input.levelsAbove
  if (typeof lost !== 'number') return atlas.trail.length
  // The only name at the top is not in the picture, but here it is a part of a larger model and not the company.
  return atlas.trail.length + lost + (atlas.root ? 1 : 0)
}

/**
 * In a model with more than three levels, a name on each level is a capability. In a smaller one, only the lowest
 * names are capabilities, and the others are its domains and groups. An opened part has the words of its model.
 */
export function isDeep(atlas: Atlas): boolean {
  const { full } = atlas
  return levelsAbove(full) + full.levels.length > 3
}

/** The same part of the model with all its levels. */
export const allLevels = (atlas: Atlas): Atlas => atlas.with({ level: undefined })

/** Does the picture hide a level? */
const isHigher = (atlas: Atlas) => (atlas.options.level ?? Infinity) < atlas.levels.length

/** The first and the last level of the picture, and the last one that is there. The top of the model is level 1. */
export function levelsOf(atlas: Atlas): { first: number; shown: number; last: number } {
  const over = levelsAbove(atlas)
  const { length } = atlas.levels
  return {
    first: over + 1,
    shown: over + Math.min(atlas.options.level ?? length, length),
    last: over + length,
  }
}

/** "at level 2", "at the lowest level", or nothing when the picture has all the capabilities of a small model. */
export function levelName(atlas: Atlas): string {
  if (isHigher(atlas)) return 'at level ' + levelsOf(atlas).shown
  return isDeep(atlas) && atlas.levels.length > 1 ? 'at the lowest level' : ''
}

/** The same for the middle of a sentence, when the picture hides a level: "each capability at level 2 has a block". */
export const levelEnd = (atlas: Atlas): string => (isHigher(atlas) ? ' ' + levelName(atlas) : '')

/** `Level 2 of 5` as a label for a picture that hides a level, or nothing. */
export function levelLabel(atlas: Atlas): string {
  const { shown, last } = levelsOf(atlas)
  return shown < last ? `Level ${shown} of ${last}` : ''
}

/** The level of the picture when it hides one, as a number. */
export const levelOf = (atlas: Atlas): number | undefined =>
  isHigher(atlas) ? levelsOf(atlas).shown : undefined

/** The level at which some nodes stand, in words. Nodes of different levels have none in common. */
export function levelOfAll(atlas: Atlas, nodes: readonly Node[]): string {
  const depths = new Set(nodes.map((n) => atlas.full.find(n.id)?.depth))
  return depths.size === 1 ? ' at level ' + [...depths][0] : ''
}

/** The number of capabilities at the lowest level in a visible one. */
export const lowestIn = (atlas: Atlas, node: Node): number => atlas.full.find(node.id)?.leaves.length ?? 1

/**
 * Start a sentence with the level of the picture, when it hides one: "At level 2, the largest gap is 2." A sentence
 * that starts with a name keeps its first letter.
 */
export function atLevel(atlas: Atlas, sentence: string, name = false): string {
  if (!isHigher(atlas)) return sentence
  return `At level ${levelsOf(atlas).shown}, ${name ? sentence[0] : sentence[0].toLowerCase()}${sentence.slice(1)}`
}

/** What the picture shows: "87 capabilities" or "90 capabilities at level 2". */
export function shownCount(atlas: Atlas, value = atlas.leaves.length): string {
  return [some(value, 'capability'), levelName(atlas)].filter(Boolean).join(' ')
}

/** All of them: "the only capability", "both capabilities" or "all 5 capabilities". */
export const allOf = (value: number, one: string, more: string): string =>
  value === 1 ? 'the only ' + one : value === 2 ? 'both ' + more : `all ${number(value)} ${more}`

/** "a row for 1 domain", but "a row for each of 5 domains". The text starts with its number. */
export const eachOf = (counted: string): string => (/^1 /.test(counted) ? counted : 'each of ' + counted)

/** The first letter of a sentence: "Both capabilities have an owner." */
export const sentence = (text: string): string => text && text[0].toUpperCase() + text.slice(1)

/**
 * A part of what the picture shows: "36 of 87 capabilities" or "36 of the 90 capabilities at level 2". The total can
 * be a smaller number, the capabilities with a value: "3 of the 7 capabilities with a value". When the part is all of
 * them, it is "all 87 capabilities", "both capabilities" or "the only capability". `Context.find` starts a sentence
 * with a capital letter, and other texts can use `sentence`.
 */
export function shareOf(atlas: Atlas, value: number, all = atlas.leaves.length): string {
  const valued = all < atlas.leaves.length ? 'with a value' : ''
  if (value > 0 && value === all)
    return [allOf(all, 'capability', 'capabilities'), levelName(atlas), valued].filter(Boolean).join(' ')
  const the = levelName(atlas) || valued ? 'the ' : ''
  return [`${number(value)} of ${the}${shownCount(atlas, all)}`, valued].filter(Boolean).join(' ')
}

/** All capabilities of the model, or of its opened part. The level of the picture does not matter. */
export function modelCount(atlas: Atlas): string {
  const { levels, total, leaves, domains, groups, options } = allLevels(atlas)
  if (levels.length < 2) return some(leaves.length, 'capability')
  if (isDeep(atlas))
    return `${some(total, 'capability')} on ${levels.length} levels, ${number(leaves.length)} at the lowest level`
  // A domain that is opened has groups at its top.
  const inner = groups.filter((g) => !g.implicit).length
  const names = [
    some(domains.length, options.focus === undefined ? 'domain' : 'group'),
    ...(inner ? [some(inner, 'group')] : []),
  ]
  return `${some(leaves.length, 'capability')} in ${names.join(' and ')}`
}

/** What is in one capability, at all levels of the model that count as capabilities. */
export function insideCount(atlas: Atlas, node: Node): number {
  if (isDeep(atlas)) return atlas.size(node)
  const own = allLevels(atlas).find(node.id)
  return own?.children.length ? own.leaves.length : 0
}

/** The same in words: "13 capabilities", or "43 capabilities, 34 at the lowest level". */
export function insideText(atlas: Atlas, node: Node): string {
  const all = insideCount(atlas, node)
  const lowest = allLevels(atlas).find(node.id)?.leaves.length ?? all
  return some(all, 'capability') + (lowest < all ? `, ${number(lowest)} at the lowest level` : '')
}

/** Where the groups of a model with many levels are, when all of them are at one level: " at level 2". */
function groupLevel(atlas: Atlas): string {
  if (!isDeep(atlas)) return ''
  const levels = new Set(atlas.groups.map((g) => (g.implicit ? 0 : g.depth)))
  const [level] = levels
  return levels.size === 1 && level ? ` at level ${levelsAbove(atlas) + level}` : ''
}

/** What the atlas has as groups: "24 groups", "90 groups at level 2", "12 domains" or "21 domains and groups". */
export function groupCount(atlas: Atlas, value = atlas.groups.length): string {
  const [one, more] = groupWords(atlas)
  return `${number(value)} ${value === 1 ? one : more}${groupLevel(atlas)}`
}

/** A part of the groups: "5 of 24 groups" or "4 of the 90 groups at level 2". All of them can be "both domains". */
export function groupShare(atlas: Atlas, value: number): string {
  if (value > 0 && value === atlas.groups.length)
    return allOf(value, ...groupWords(atlas)) + groupLevel(atlas)
  return `${number(value)} of ${groupLevel(atlas) ? 'the ' : ''}${groupCount(atlas)}`
}

/** The word for one and for more of the groups of an atlas. A domain without groups stands for itself. */
export function groupWords(atlas: Atlas): [one: string, more: string] {
  const { groups, topLevel, options } = atlas
  const own = groups.filter((g) => g.implicit).length
  // An opened domain of a small model has groups at its top.
  const inDomain = options.focus !== undefined && !isDeep(atlas) && allLevels(atlas).levels.length > 1
  if (!own || inDomain) return ['group', 'groups']
  if (own === groups.length || options.focus !== undefined) return [topLevel, topLevel + 's']
  return [`${topLevel} or group`, `${topLevel}s and groups`]
}

/**
 * The capabilities at the lowest level that an item of a set has only because it has a group above them. An owner of
 * a group goes down to all that is in it, but nobody gave these capabilities that owner. Without a clear list of
 * names, nobody knows, and then there are none.
 */
export function takenFromGroup(atlas: Atlas, set: ItemSet): Node[] {
  const refs = set.items.flatMap((i): unknown[] =>
    Array.isArray(i.data.capabilities) ? i.data.capabilities : [],
  )
  // The one capability above all others is not a node, but it can have an owner.
  const { full, root } = atlas
  const own = new Set(
    refs.map((r) => (typeof r === 'string' && (full.find(r) ? r : root?.id === r && r)) || ''),
  )
  if (!refs.length || own.has('')) return []
  const { leaves } = allLevels(atlas)
  const has = new Set(
    allLevels(atlas)
      .sets.get(set.id)
      ?.items.flatMap((i) => i.nodes),
  )
  return leaves.filter((l) => has.has(l) && !own.has(l.id))
}

/**
 * What the items of a set of owners are called, from the title of the set: `owner` for "Capability owners", `team` for
 * "Teams", and `unit` for "Organisation units" or for a title that is no English plural.
 */
export function unitNoun(set: Pick<ItemSet, 'label'> | undefined): readonly [one: string, more: string] {
  const [, word = ''] = /(\p{Ll}+)$/u.exec(set?.label.toLowerCase() ?? '') ?? []
  if (word === 'owner') return ['owner', 'owners']
  const one = /[^aeiou]ies$/.test(word)
    ? word.slice(0, -3) + 'y'
    : /(ch|sh|ss|x)es$/.test(word)
      ? word.slice(0, -2)
      : /[^su]s$/.test(word)
        ? word.slice(0, -1)
        : ''
  return one.length > 2 ? [one, word] : ['unit', 'units']
}
