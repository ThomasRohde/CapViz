import type { Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import { groupsOf } from './jugglers-load.js'
import type { Ball, Load, Loads } from './jugglers-load.js'
import { loadOf } from './jugglers-plan.js'
import { lower } from './parts.js'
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

/** What a ball is: the visible capabilities can be the lowest ones, or those of a higher level. */
export function levelOf(c: Context): string {
  const { atlas } = c
  const cut = atlas.leaves.filter((l) => atlas.below(l) > 0)
  if (cut.length)
    return ' at level ' + (Math.max(...cut.map((l) => atlas.path(l).length)) + atlas.trail.length)
  return atlas.total > 200 ? ' at the lowest level' : ''
}

const nodes = (balls: readonly Ball[]): Node[] => balls.map((b) => b.node)
const have = (k: number) => (k === 1 ? ' has ' : ' have ')

/** The measure can be added up only when a group gets its value from a sum. */
export const adds = (m: Bound | undefined) => m?.measure.aggregate === 'sum'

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
  const level = levelOf(c)
  const every = c.atlas.leaves.length
  const found: [string, Node[]][] = []
  const list1 = [...q.all].sort((a, b) => loadOf(b, sized) - loadOf(a, sized))
  const all = sum(q.all.map((l) => loadOf(l, sized)))
  const mean = all / q.all.length
  const whole = sized ? sum(c.atlas.leaves.map((l) => Math.max(0, m!.of(l) ?? 0))) : every
  const part = (l: Load) =>
    sized
      ? decimal(l.size) + ' of ' + m!.text(whole)
      : decimal(l.balls.length) + ' of ' + count(every, 'capability') + level
  const against = (v: number) => {
    const k = Math.round((v / mean) * 10) / 10
    return k === 1 ? ', near the mean load' : ', ' + decimal(k) + ' times the mean load'
  }

  if (o.chosen) {
    const l = o.chosen
    const groups = groupsOf(l.balls, sized)
    found.push([
      l.item.name +
        ' has ' +
        part(l) +
        (q.all.length > 1 ? against(loadOf(l, sized)) : '') +
        '. ' +
        (groups.length === 1 ? 'All of it is in ' : 'The most are in ') +
        list(groups.slice(0, 3).map((x) => x.group.short + ' (' + decimal(x.load) + ')')) +
        '.',
      nodes(l.balls),
    ])
  }

  const top = list1.filter((l) => Math.abs(loadOf(l, sized) - loadOf(list1[0], sized)) < 1e-9)
  const names = top.map((l) => l.item.name)
  if (o.chosen && names[0] === o.chosen.item.name) {
    // The sentence above says it.
  } else if (q.all.length === 1)
    found.push([
      names[0] +
        ' is the only ' +
        word +
        ' and has ' +
        (every === 1
          ? 'the only capability'
          : top[0].balls.length === every
            ? 'all ' + count(every, 'capability') + level
            : part(top[0])) +
        '.',
      nodes(top[0].balls),
    ])
  else if (top.length === q.all.length)
    found.push([
      (top.length === 2 ? 'Both ' + many(word) : 'All ' + count(top.length, word)) +
        ' have the same load: ' +
        part(top[0]) +
        ' each.',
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

  const shared = [...new Set(q.all.flatMap((l) => l.balls))].filter((b) => b.owners > 1)
  const nobody = word === 'owner' ? 'Nobody owns ' : 'No ' + word + ' has '
  if (q.free.length) {
    const groups = groupsOf(q.free)
    const money = m && adds(m) ? sum(q.free.map((b) => b.size)) : 0
    // A group without any owner is a larger hole than some capabilities here and there.
    const empty = groups.filter((x) => x.balls.length === x.group.leaves.length && x.balls.length > 1)
    const where =
      q.free.length < 4
        ? ''
        : empty.length === groups.length
          ? groups.length === 1
            ? ' This is all of ' + groups[0].group.short + '.'
            : ' These are ' +
              groups.length +
              ' whole groups: ' +
              list([...new Set(groups.map((x) => x.group.short))], 4) +
              '.'
          : ' The most are in ' +
            list(groups.slice(0, 3).map((x) => x.group.short + ' (' + x.balls.length + ')')) +
            '.'
    found.push([
      nobody +
        (q.free.length < 4
          ? list(q.free.map((b) => b.node.short))
          : count(q.free.length, 'capability') + level) +
        (money ? ', with ' + m!.text(money) : '') +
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
                ? 'It'
                : 'All of them'
              : decimal(shared.length) + ' of ' + count(every, 'capability')) +
            (shared.length === every && every > 1 ? ' have ' : have(shared.length)) +
            'more than one, and ' +
            (shared.length === 1 ? 'counts' : 'count') +
            ' for each ' +
            word +
            '.'
          : ''),
      nodes(shared),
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
        (sized ? ' ' + m!.unit : '') +
        ' each.',
      nodes(o.others.flatMap((l) => l.balls)),
    ])
  }

  if (m && adds(m) && q.all.length > 3) {
    // A capability with two owners counts one time here, so this is a true part of the money.
    const money = sum(c.atlas.leaves.map((l) => Math.max(0, m.of(l) ?? 0)))
    const seen = new Set<Ball>()
    const few: Load[] = []
    let got = 0
    for (const l of [...q.all].sort((a, b) => b.size - a.size)) {
      if (got >= money / 2) break
      few.push(l)
      for (const b of l.balls)
        if (!seen.has(b)) {
          seen.add(b)
          got += b.size
        }
    }
    if (money > 0 && got >= money / 2 && few.length <= q.all.length / 2)
      found.push([
        (few.length === 1 ? 'One' : decimal(few.length)) +
          ' of ' +
          count(q.all.length, word) +
          have(few.length) +
          Math.round((100 * got) / money) +
          '% of the ' +
          (c.atlas.leaves.every((l) => m.of(l) !== undefined) ? '' : 'known ') +
          thing(m) +
          ': ' +
          list(
            few.map((l) => l.item.name),
            4,
          ) +
          '.',
        nodes([...seen]),
      ])
  }

  if (q.rule && q.all.length > 1) {
    // Only the capabilities with known values count, because a hole in the data is not a small gap.
    const partOf = (balls: readonly Ball[]) => {
      const known = balls.filter((b) => b.weak !== undefined)
      const weak = known.filter((b) => b.weak)
      return { known, weak, share: known.length ? weak.length / known.length : 0 }
    }
    const usual = partOf([...new Set([...q.all.flatMap((l) => l.balls), ...q.free])])
    const [worst] = q.all
      .map((l) => ({ l, ...partOf(l.balls) }))
      .filter((x) => x.known.length > 4)
      .sort((a, b) => b.share - a.share)
    const percent = (v: number) => Math.round(100 * v) + '%'
    const { one, many: more, text } = q.rule
    if (worst && worst.weak.length > 1 && worst.share > usual.share * 1.15)
      found.push([
        percent(worst.share) +
          ' of the capabilities of ' +
          worst.l.item.name +
          ' have a ' +
          (one === more ? text : one) +
          ' (' +
          worst.weak.length +
          ' of ' +
          decimal(worst.known.length) +
          (worst.known.length < worst.l.balls.length ? ' with known values' : '') +
          '). No other ' +
          word +
          ' has a larger part. For all capabilities, it is ' +
          percent(usual.share) +
          '.',
        nodes(worst.weak),
      ])
  }
  if (q.free.length && shared.length)
    found.push([
      count(shared.length, 'capability') +
        have(shared.length) +
        'more than one ' +
        word +
        '. ' +
        (shared.length === 1 ? 'It counts' : 'They count') +
        ' for each ' +
        word +
        '.',
      nodes(shared),
    ])
  for (const [text, about] of found.slice(0, 4)) c.find(text, about)
}
