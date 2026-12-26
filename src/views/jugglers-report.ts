import { groupWords, levelName, shareOf, shownCount, takenFromGroup } from '../model/count.js'
import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import { adds, countOf, groupsOf, isWhole } from './jugglers-load.js'
import type { Ball, Load, Loads, Part } from './jugglers-load.js'
import { loadOf } from './jugglers-plan.js'
import { belowZero, lower } from './parts.js'
import { count, decimal, list } from './view.js'
import type { Bound, Context } from './view.js'

/** The words for one item of the set. The default is an owner, but a host can also choose systems. */
export function wordOf(c: Context): string {
  const set = c.set('units')!
  if (set.role === 'units') return 'owner'
  const label = lower(set.label)
  if (/[^aeiou]ies$/.test(label)) return label.slice(0, -3) + 'y'
  return /[^s]s$/.test(label) ? label.slice(0, -1) : 'item'
}
const many = (word: string) => count(2, word).replace(/^2 /, '')
export const an = (word: string) => (/^[aeio]/.test(word) ? 'an ' : 'a ') + word

/** All capabilities of the model or of its opened part, in words: "both capabilities", "all 87 capabilities". */
const allOf = (atlas: Atlas) =>
  atlas.leaves.length === 1
    ? 'the only capability'
    : atlas.leaves.length === 2
      ? ['both capabilities', levelName(atlas)].filter(Boolean).join(' ')
      : 'all ' + shownCount(atlas)

/** The place of a count in an opened part: " in Payments". */
const inPart = (atlas: Atlas) => (atlas.options.focus === undefined ? '' : ' in ' + atlas.name)

const nodes = (balls: readonly Ball[]): Node[] => [...new Set(balls.map((b) => b.node))]
/** The visible capabilities that have these parts. */
const seen = (c: Context, parts: readonly Part[]): Node[] => [
  ...new Set(parts.map((p) => c.atlas.visible(p.node.id)!)),
]
const have = (k: number) => (k === 1 ? ' has ' : ' have ')

/** A sum in words. Without a unit, the reader must know what the number is. */
export const amount = (m: Bound, v: number) => m.text(v) + (m.unit ? '' : ' (' + lower(m.label) + ')')

/** One word for what the measure is. */
const thing = (m: Bound) =>
  m.measure.role === 'cost' ? 'money' : m.measure.role === 'people' ? 'people' : lower(m.label)

export function report(
  c: Context,
  q: Loads,
  o: {
    m: Bound | undefined
    sized: boolean
    shown: readonly Load[]
    others: readonly Load[]
    chosen: Load | undefined
  },
) {
  const { m, sized } = o
  const word = wordOf(c)
  const every = q.parts.length
  const here = inPart(q.atlas)
  const [single, plural] = groupWords(c.atlas)
  const found: [string, Node[]][] = []
  const list1 = [...q.all].sort((a, b) => loadOf(b, sized) - loadOf(a, sized))
  const all = sum(q.all.map((l) => loadOf(l, sized)))
  const mean = all / q.all.length
  const money = m && adds(m) ? sum(q.parts.map((p) => p.money ?? 0)) : 0
  const part = (l: Load) =>
    (sized
      ? decimal(l.size) + ' of ' + amount(m!, money)
      : l.count < every
        ? shareOf(q.atlas, l.count)
        : allOf(q.atlas)) + here
  /** Where these capabilities are: all of the groups when there are three or fewer, or the largest ones. */
  const places = (balls: readonly Ball[], by: boolean) => {
    const groups = groupsOf(balls, by)
    // A capability without a group is its own group.
    const single = countOf(balls) === 1
    if (single && groups[0].group.short === balls[0].parts[0].node.short) return ''
    if (!by && groups.length > 3 && groups[0].load < 2)
      return ' They are in ' + groups.length + ' ' + plural + '.'
    const start = single ? 'It is in ' : 'They are in '
    return groups.length === 1
      ? ' ' + start + groups[0].group.short + '.'
      : ' ' +
          (groups.length < 4 ? start : by ? 'The largest parts are in ' : 'The most are in ') +
          list(groups.slice(0, 3).map((x) => x.group.short + ' (' + decimal(x.load) + ')')) +
          '.'
  }
  const against = (v: number) => {
    if (!mean) return ''
    const k = Math.round((v / mean) * 10) / 10
    return k === 1 ? ', near the mean load' : ', ' + decimal(k) + ' times the mean load'
  }

  if (o.chosen) {
    const l = o.chosen
    found.push([
      l.item.name +
        ' has ' +
        part(l) +
        (q.all.length > 1 ? against(loadOf(l, sized)) : '') +
        '.' +
        places(l.balls, sized),
      nodes(l.balls),
    ])
  }

  const top = list1.filter((l) => Math.abs(loadOf(l, sized) - loadOf(list1[0], sized)) < 1e-9)
  const names = top.map((l) => l.item.name)
  if (o.chosen && names[0] === o.chosen.item.name) {
    // The sentence above says it.
  } else if (q.all.length === 1)
    found.push([names[0] + ' is the only ' + word + ' and has ' + part(top[0]) + '.', nodes(top[0].balls)])
  else if (top.length === q.all.length)
    found.push([
      (top.length === 2 ? 'Both ' + many(word) : 'All ' + count(top.length, word)) +
        (every === 1 ? ' have the only capability.' : ' have the same load: ' + part(top[0]) + ' each.'),
      nodes(top.flatMap((l) => l.balls)),
    ])
  else
    found.push([
      list(names) +
        have(names.length) +
        'the most: ' +
        part(top[0]) +
        (names.length > 1 ? ' each' : '') +
        against(loadOf(top[0], sized)) +
        '.',
      nodes(top.flatMap((l) => l.balls)),
    ])

  const shared = q.parts.filter((p) => p.owners > 1)
  const taken = takenFromGroup(q.atlas, c.set('units')!)
  const sharedNodes = seen(c, shared)
  /** How one with two owners counts. The money of all owners together must not be more than all of the money. */
  const twice =
    (shared.length === 1 ? ' It counts' : ' They count') +
    ' for each ' +
    word +
    (money ? ', with an equal part of the ' + thing(m!) : '') +
    '.'
  if (q.free.length) {
    const groups = groupsOf(q.free)
    const free = q.parts.filter((p) => !p.owners)
    const lost = sum(free.map((p) => p.money ?? 0))
    // A group without any owner is a larger hole than some capabilities here and there.
    const empty = groups.filter((x) => x.load > 1 && isWhole(c.atlas, x))
    const where =
      free.length < 4
        ? ''
        : empty.length === groups.length
          ? groups.length === 1
            ? ' This is all of ' + groups[0].group.short + '.'
            : ' These are ' +
              groups.length +
              ' whole ' +
              plural +
              ': ' +
              list([...new Set(groups.map((x) => x.group.short))], 4) +
              '.'
          : places(q.free, false)
    const which =
      free.length < 4 ? list(free.map((p) => p.node.short)) : shownCount(q.atlas, free.length) + here
    found.push([
      (word === 'owner'
        ? 'Nobody owns ' + which
        : which + (free.length === 1 ? ' has' : ' have') + ' no ' + word) +
        (lost
          ? (free.some((p) => p.money === undefined) ? ', with at least ' : ', with ') + amount(m!, lost)
          : '') +
        '.' +
        where,
      nodes(q.free),
    ])
  } else
    found.push([
      'Each capability has ' +
        an(word) +
        '.' +
        (shared.length
          ? ' ' +
            (shared.length === every
              ? every === 1
                ? 'It has'
                : (every === 2 ? 'Both' : 'All') + ' of them have'
              : shareOf(q.atlas, shared.length) + (shared.length === 1 ? ' has' : ' have')) +
            ' more than one.' +
            twice
          : '') +
        (taken.length
          ? ` ${shareOf(q.atlas, taken.length)} ${taken.length === 1 ? 'takes' : 'take'} the one of ${taken.length === 1 ? 'its' : 'their'} group.`
          : ''),
      sharedNodes,
    ])

  if (o.others.length) {
    const least = o.others.map((l) => loadOf(l, sized))
    const [a, b] = [Math.min(...least), Math.max(...least)]
    const range = a === b ? decimal(a) : decimal(a) + ' to ' + decimal(b)
    found.push([
      'The picture shows the ' +
        count(o.shown.length, word) +
        ' with the most. The other ' +
        decimal(o.others.length) +
        ' have ' +
        range +
        (sized && m!.unit ? ' ' + m!.unit.trim() : '') +
        ' each.',
      nodes(o.others.flatMap((l) => l.balls)),
    ])
  }

  if (
    money > 0 &&
    q.all.length > 3 &&
    !(
      m &&
      belowZero(
        q.parts.map((p) => p.node),
        m,
      )
    )
  ) {
    // The numbers below the jugglers add up to this part of the money.
    const few: Load[] = []
    const equal = (x: readonly Load[]) =>
      q.all.some((l) => !x.includes(l) && Math.abs(l.size - x[x.length - 1].size) < 1e-9)
    let got = 0
    for (const l of [...q.all].sort((a, b) => b.size - a.size)) {
      if (got >= money / 2) break
      few.push(l)
      got += l.size
    }
    if (got >= money / 2 && few.length <= q.all.length / 2)
      found.push([
        (few.length === 1 ? 'One' : decimal(few.length)) +
          ' of ' +
          count(q.all.length, word) +
          have(few.length) +
          Math.round((100 * got) / money) +
          '% of the ' +
          (q.parts.every((p) => p.money !== undefined) ? '' : 'known ') +
          thing(m!) +
          here +
          // The next one can have the same amount, and then these names are no answer.
          (few.length < q.all.length && equal(few)
            ? '.'
            : ': ' +
              list(
                few.map((l) => l.item.name),
                4,
              ) +
              '.'),
        nodes(few.flatMap((l) => l.balls)),
      ])
  }

  if (q.rule && q.all.length > 1) {
    // Only the capabilities with known values count, because a hole in the data is not a small gap.
    const partOf = (parts: readonly Part[]) => {
      const known = parts.filter((b) => b.weak !== undefined)
      const weak = known.filter((b) => b.weak)
      return { known, weak, share: known.length ? weak.length / known.length : 0 }
    }
    const usual = partOf(q.parts)
    const [worst, next] = q.all
      .map((l) => ({ l, ...partOf(l.balls.flatMap((b) => b.parts)) }))
      .filter((x) => x.known.length > 4)
      .sort((a, b) => b.share - a.share)
    const percent = (v: number) => Math.round(100 * v) + '%'
    const { one, many: more, text } = q.rule
    if (worst && worst.weak.length > 1 && worst.share > usual.share * 1.15)
      found.push([
        worst.l.item.name +
          ': ' +
          percent(worst.share) +
          ' of its capabilities have a ' +
          (one === more ? text : one) +
          (next && next.share === worst.share ? '' : ', more than for any other ' + word) +
          ' (' +
          [
            worst.weak.length + ' of ' + decimal(worst.known.length),
            levelName(q.atlas),
            worst.known.length < worst.l.count && 'with known values',
          ]
            .filter(Boolean)
            .join(' ') +
          '). The mean' +
          here +
          ' is ' +
          percent(usual.share) +
          '.',
        seen(c, worst.weak),
      ])
  }
  if (q.free.length && shared.length)
    found.push([
      (shared.length === 1 ? 'One capability' : shownCount(q.atlas, shared.length)) +
        have(shared.length) +
        'more than one ' +
        word +
        '.' +
        twice,
      sharedNodes,
    ])
  for (const [text, about] of found.slice(0, 4)) c.find(text, about)
}
