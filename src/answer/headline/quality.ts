import type { Item, Node } from '../../model/types.js'
import { clamp } from '../../scene/geometry.js'
import { allLevels } from '../../model/count.js'
import { border, lower, month } from '../../views/parts.js'
import { splitOf } from '../../views/work.js'
import type { Atlas } from '../../model/atlas.js'
import type { Bound } from '../../views/view.js'
import type { Teller, Telling } from '../tell.js'
import {
  a,
  amount,
  at,
  cell,
  clean,
  drafts,
  drawn,
  every,
  exact,
  groupNoun,
  inBands,
  flat,
  head,
  last,
  limit,
  mean,
  neat,
  lastOwn,
  partOf,
  place,
  same,
  step,
  stepLimit,
  sum,
  top,
  tops,
  percentOf,
  whole,
  word,
} from './help-a.js'
import type { Draft, Names, Stock } from './help-a.js'
import { capital, join, rowName } from './words.js'

/** The capabilities with both values, and the gap between them. */
const gapsOf = (s: Stock, now: Bound, target: Bound, nodes = s.leaves) =>
  nodes.flatMap((node) => {
    const from = now.of(node),
      to = target.of(node)
    // The computer makes 4.2 - 4.2 a very small number sometimes.
    return from === undefined || to === undefined
      ? []
      : [{ node, from, to, gap: Math.round((to - from) * 1e9) / 1e9 }]
  })
/** What to say when some capabilities have no value. */
const some = (n: number, s: Stock, what: string) => (n < s.leaves.length ? ' with ' + what : '')

function below(t: Telling, s: Stock): Draft | undefined {
  const now = s.measure('now'),
    target = s.measure('target')
  const all = gapsOf(s, now, target).sort((x, y) => y.gap - x.gap || x.node.index - y.node.index)
  if (!all.length) return undefined
  const far = all.filter((x) => x.gap > 1e-9)
  const p = s.part(far.length, all.length, some(all.length, s, 'both values'))
  const label = s.label(now)
  const how =
    `The gap is the ${lower(target.label)} minus the ${label}. ${s.count(far.length)} ${far.length === 1 ? 'has' : 'have'} a gap above 0.` +
    s.notes(t, now, target)
  const columns = [s.head(now), s.head(target), 'Gap']
  const rows = (far.length ? far : all).map((x) => ({
    node: x.node,
    values: [cell(x.from), cell(x.to), cell(x.gap)],
  }))
  if (!far.length) {
    const q = s.part(all.length, all.length, some(all.length, s, 'both values'))
    return { text: () => `${q.text} ${q.are} at or above ${q.their} target`, how, columns, rows }
  }
  const most = top(far, (x) => x.gap)
  const size = step(now, most.value)
  const nodes = far.map((x) => x.node)
  if (all.length === 1)
    return {
      text: (name) => `${name(nodes[0])} is ${size} below its target of ${amount(target, all[0].to)}`,
      nodes,
      how,
      columns,
      rows,
    }
  const mean = s.combined ? 'on average ' : ''
  return {
    text:
      most.all.length === far.length
        ? () => `${p.text} ${p.are} ${mean}${size} below ${p.their} target`
        : [
            most.all.length === 1
              ? (name) =>
                  `${p.text} ${p.are} ${mean}below ${p.their} target, and ${name(most.all[0].node)} is ${size} below`
              : () =>
                  `${p.text} ${p.are} ${mean}below ${p.their} target, and ${word(most.all.length)} are ${size} below`,
            () => `${p.text} ${p.are} ${mean}below ${p.their} target`,
          ],
    nodes,
    how,
    columns,
    rows,
  }
}

const iris: Teller = (t) => {
  const s = last(t, 'now', 'target')
  const now = s.measure('now'),
    target = s.measure('target')
  const all = gapsOf(s, now, target)
  if (!all.length) return []
  const done = all.filter((x) => x.gap <= 1e-9)
  const p = s.part(done.length, all.length, some(all.length, s, 'both values'))
  const [, parts] = tops(t)
  // The values of the domains and of the model are those of the picture, where each capability at the lowest level
  // counts once.
  const domains = t.atlas.domains
    .flatMap((d) => {
      // The mean of the maturity and the mean of the target can come from different capabilities, so the difference
      // between them is not the gap.
      const gap = t.atlas.gap(now.measure, target.measure, d)
      return gap === undefined ? [] : [{ d, from: now.of(d)!, to: target.of(d)!, gap }]
    })
    .sort((x, y) => y.gap - x.gap)
  const { atlas } = t
  const meanNow = atlas.overall(now.measure),
    meanGoal = atlas.overall(target.measure)
  // The same decimals as in the finding. The difference is rounded at its end: 2.834 and 3.96 differ by 1.13, not 1.12.
  const short = (v: number) => Number(v.toFixed(now.high - now.low <= 10 ? 2 : 0))
  const full = allLevels(atlas)
  const both = full.leaves.every((l) => (now.of(l) === undefined) === (target.of(l) === undefined))
  const average = !both || meanNow === undefined || meanGoal === undefined ? 0 : short(meanGoal - meanNow)
  const text = (m: Bound, v: number) =>
    limit(m, short(v)).replace(exact(short(v)), v.toFixed(now.high - now.low <= 10 ? 2 : 0))
  const worst = domains.length > 1 && !flat(t) ? top(domains, (x) => x.gap) : undefined
  const which = `the ${lower(target.label)} minus the ${s.label(now)}`
  return drafts(t, [
    below(t, s),
    !s.drawn && below(t, drawn(t)),
    worst &&
      worst.value > 0 &&
      worst.all.length < 3 && {
        text: [
          (name) =>
            `${name.list(worst.all.map((x) => x.d))} ${worst.all.length === 1 ? 'is' : 'are'} the furthest below target of ${domains.length < atlas.domains.length ? `the ${domains.length} ${parts} with both values` : `${domains.length} ${parts}`}: ${step(now, worst.value)} on average`,
          (name) =>
            `${name.list(worst.all.map((x) => x.d))} ${worst.all.length === 1 ? 'is' : 'are'} the furthest below target: ${step(now, worst.value)} on average`,
        ],
        nodes: worst.all.map((x) => x.d),
        how:
          `The mean of the ${lower(target.label)} minus the ${lower(now.label)} in each of the ${parts}. Each capability at the lowest level${both ? '' : ' that has both values'} counts once.` +
          s.notes(t, now, target),
        columns: [
          `Mean ${lower(s.head(now)).replace(/^mean /, '')}`,
          `Mean ${lower(s.head(target)).replace(/^mean /, '')}`,
          'Mean gap',
        ],
        rows: domains.map((x) => ({ node: x.d, values: [neat(x.from), neat(x.to), neat(x.gap)] })),
      },
    all.length > 1 &&
      average > 0 && {
        text: [
          () =>
            `the mean ${lower(now.label)} is ${text(now, meanNow!)}, ${stepLimit(now, average)} below the mean target of ${text(target, meanGoal!)}`,
          () => `on average, the ${lower(now.label)} is ${stepLimit(now, average)} below the target`,
        ],
        how:
          `The mean of the ${lower(now.label)} and the mean of the ${lower(target.label)}. Each capability at the lowest level counts once.` +
          s.notes(t, now, target),
        columns: [s.head(now), s.head(target), 'Gap'],
        rows: [...all]
          .sort((x, y) => y.gap - x.gap)
          .map((x) => ({ node: x.node, values: [cell(x.from), cell(x.to), cell(x.gap)] })),
      },
    done.length > 0 &&
      done.length < all.length && {
        text: () => `${p.text} ${p.are} at or above ${p.their} target`,
        nodes: done.map((x) => x.node),
        how: `The gap is ${which}. These have no gap.` + s.notes(t, now, target),
        columns: [s.head(now), s.head(target)],
        rows: done.map((x) => ({ node: x.node, values: [cell(x.from), cell(x.to)] })),
      },
  ])
}

const spread: Teller = (t) => {
  // An amount has a sum in each group, so the picture compares what it shows. Else the last level decides.
  const sums = t.measure('value').measure.aggregate === 'sum'
  const s = sums ? drawn(t) : last(t, 'value')
  const m = s.measure('value')
  if (m.measure.type !== 'number') return []
  const label = s.label(m)
  // The view calls it wide from the same part of the scale.
  const wide = (m.high - m.low) * 0.36
  const leaves = s.known(m).sort((x, y) => x.value - y.value || x.node.index - y.node.index)
  /** The groups of a picture, with the lowest and the highest value inside. */
  const about = (atlas: Atlas): (Draft | false)[] => {
    const inside = new Map<Node, typeof leaves>()
    for (const x of leaves) {
      const group = atlas.visible(x.node.id)?.group
      if (group) inside.set(group, [...(inside.get(group) ?? []), x])
    }
    const groups = atlas.groups.flatMap((group) => {
      const list = inside.get(group) ?? []
      if (list.length < 2) return []
      const low = list[0],
        high = list[list.length - 1]
      return [{ group, low, high, range: high.value - low.value, list }]
    })
    if (!groups.length) return []
    groups.sort((x, y) => y.range - x.range || x.group.index - y.group.index)
    const far = groups.filter((x) => x.range >= wide - 1e-9)
    const most = top(groups, (x) => x.range)
    const all = atlas.groups.length
    const noun = groupNoun(atlas)
    const [one, many] = noun
    const how =
      `For each of the ${many}, the highest ${label} of its ${s.many} minus the lowest one. A difference is large from ${stepLimit(m, wide)}, which is 36% of the scale.` +
      s.notes(t, m)
    const [x] = groups
    const p = partOf(far.length, all, noun)
    // Values that are missing can make a difference, also in a group with one value.
    const lost = leaves.length < s.leaves.length
    const lead: Draft = {
      text:
        !far.length && lost
          ? most.value
            ? () => `no ${one} is known to have large differences inside: ${step(m, most.value)} at most`
            : () => `no ${one} is known to have differences in ${label} inside`
          : far.length
            ? all === 1
              ? (name) =>
                  `the ${label} in ${name(x.group)} goes from ${amount(m, x.low.value)} to ${amount(m, x.high.value)}`
              : [
                  () =>
                    `the mean ${lower(m.label)} hides large differences in ${p}, up to ${step(m, most.value)}`,
                  () => `the mean ${lower(m.label)} hides large differences in ${p}`,
                ]
            : most.value
              ? [
                  () =>
                    `no ${one} has large differences inside: the ${label} differs by ${step(m, most.value)} at most`,
                  () => `no ${one} has large differences inside: ${step(m, most.value)} at most`,
                ]
              : () => `in each ${one}, all ${s.many} have the same ${label}`,
      nodes: far.map((x) => x.group),
      how,
      columns: ['Lowest', 'Highest', 'Difference'],
      rows: (far.length ? far : groups).map((x) => ({
        node: x.group,
        values: [cell(x.low.value), cell(x.high.value), cell(x.range)],
      })),
    }
    return [
      lead,
      all > 1 &&
        most.value > 0 && {
          text: [
            (name) =>
              `the ${label} in ${name(x.group)} goes from ${amount(m, x.low.value)} in ${name(x.low.node)} to ${amount(m, x.high.value)} in ${name(x.high.node)}`,
            (name) =>
              `the ${label} in ${name(x.group)} goes from ${amount(m, x.low.value)} to ${amount(m, x.high.value)}`,
          ],
          nodes: [x.group],
          how:
            `The ${s.many} in ${most.all.length > 1 ? `one of the ${whole(most.all.length)}` : 'the one'} of the ${many} with the widest spread. The mean is ${amount(m, mean(x.list.map((v) => v.value)))}.` +
            s.notes(t, m),
          columns: [s.head(m)],
          rows: [...x.list].reverse().map((v) => ({ node: v.node, values: [cell(v.value)] })),
        },
    ]
  }
  // The groups of the picture first. When they are domains, the groups below them say more.
  const { level } = t.atlas.options
  const below = t.atlas.groups.every((g) => g.implicit) && !s.drawn && level !== undefined && level < 3
  return drafts(t, [
    ...about(t.atlas),
    ...(below ? about(at(t, 3).atlas).slice(0, 1) : []),
    ...inBands(t, 'value').slice(0, 1),
  ])
}

const garden: Teller = (t) => {
  const aspects = t.measures('aspects').slice(0, 9)
  const scales = new Set(aspects.map((x) => x.low + ' ' + x.high)).size
  const read = (s: Stock) => {
    const list = s.measures('aspects').slice(0, 9)
    return s.atlas.groups.flatMap((group) => {
      const values = list.map((x) => x.of(group)),
        parts = list.map((x) => x.part(group))
      if (values.some((v) => v === undefined)) return []
      const low = Math.min(...(parts as number[]))
      return [
        {
          group,
          values: values as number[],
          low: parts.map((p) => same(p!, low)),
          mean: mean(parts as number[]),
        },
      ]
    })
  }
  const about = (s: Stock): Draft | undefined => {
    const all = read(s)
    if (!all.length) return undefined
    const noun = groupNoun(s.atlas)
    const [one, many] = noun
    const counts = aspects.map((x, i) => ({ x, i, n: all.filter((g) => g.low[i]).length }))
    const most = top(counts, (x) => x.n)
    if (most.all.length === aspects.length) return undefined
    const names = most.all.map((x) => x.x.label)
    const lost = s.atlas.groups.length - all.length
    const where =
      all.length === 1 ? '' : ` in ${partOf(most.value, all.length, noun)}${lost ? ' with all scores' : ''}`
    const on = all.filter((g) => g.low[most.all[0].i])
    return {
      text: [
        (name) =>
          names.length === 1
            ? `${join(names)} is the weakest of ${aspects.length} aspects${where || ' in ' + name(all[0].group)}`
            : `${join(names)} have the lowest score of ${aspects.length} aspects${where || ' in ' + name(all[0].group)}${most.value < all.length ? ' each' : ''}`,
      ],
      nodes: names.length === 1 ? on.map((g) => g.group) : [],
      how:
        `In each ${one}, CapViz looks for the aspect with the lowest score${scales > 1 ? ' on its scale' : ''}. When two are equal, both count.` +
        (lost
          ? ` ${whole(lost)} of the ${many} ${lost === 1 ? 'has' : 'have'} no score for one aspect or more.`
          : ''),
      columns: aspects.map(head),
      rows: (names.length === 1 ? on : all).map((g) => ({ node: g.group, values: g.values.map(cell) })),
    }
  }
  const s = drawn(t)
  const all = read(s)
  const [, many] = groupNoun(s.atlas)
  // One level more, when the picture shows only domains but the model has groups with scores.
  const deeper = s.combined && s.atlas.groups.every((g) => g.implicit) ? at(t, 3) : s
  const among = (n: number) => `${/ at /.test(many) ? 'the ' : ''}${whole(n)} ${many}`
  // One mean of the full model for each aspect. It is the same at each level.
  const means = aspects.map((x) => ({ x, value: t.atlas.overall(x.measure) ?? NaN }))
  const low = top(means, (x) => -x.value),
    high = top(means, (x) => x.value)
  const worst = all.length ? top(all, (g) => -g.mean) : undefined
  return drafts(t, [
    about(s),
    !deeper.drawn && deeper.atlas.groups.some((g) => !g.implicit) && about(deeper),
    worst?.all.length === 1 &&
      all.length > 2 && {
        text: (name) =>
          scales > 1
            ? `${name(worst.all[0].group)} has the lowest mean score of ${among(all.length)}`
            : `${name(worst.all[0].group)} has the lowest mean score of ${among(all.length)}: ${amount(aspects[0], mean(worst.all[0].values))}`,
        nodes: [worst.all[0].group],
        how: `The mean of the ${aspects.length} aspects for each of the ${many}.`,
        columns: ['Mean', ...aspects.map(head)],
        rows: [...all]
          .sort((x, y) => x.mean - y.mean)
          .map((g) => ({ node: g.group, values: [neat(mean(g.values)), ...g.values.map(cell)] })),
      },
    scales === 1 &&
      all.length > 1 &&
      low.all.length === 1 &&
      high.all.length === 1 &&
      amount(aspects[0], low.all[0].value) !== amount(aspects[0], high.all[0].value) && {
        text: () =>
          `${low.all[0].x.label} has the lowest mean score, ${amount(aspects[0], low.all[0].value)}, and ${high.all[0].x.label} has the highest, ${amount(aspects[0], high.all[0].value)}`,
        how: `The mean score of each aspect. Each capability at the lowest level counts once. These are the lowest and the highest.`,
        columns: ['Mean score'],
        rows: [...means]
          .sort((x, y) => x.value - y.value)
          .map((x) => ({ name: x.x.label, values: [cell(x.value)] })),
      },
  ])
}

const fog: Teller = (t) => {
  const s = last(t, 'value', 'assessed')
  const m = s.measure('value'),
    age = s.measure('assessed')
  const plus = Number(t.setting('months')),
    good = Number(t.setting('good'))
  // The same border as in the picture, where the fog of an old value covers more than half of it.
  const clear = (v: number) => clamp(((v + plus) / good - 0.357) / 1.071, 0, 1) < 0.6
  const label = lower(m.label)
  const all = s.known(m).map(({ node }) => {
    const v = age.of(node)
    return { node, age: v, old: v === undefined || !clear(v) }
  })
  if (!all.length) return []
  const old = all
    .filter((x) => x.old)
    .sort((x, y) => (y.age ?? 1e9) - (x.age ?? 1e9) || x.node.index - y.node.index)
  const none = old.filter((x) => x.age === undefined).length
  const at = s.level && ' ' + s.level
  const n = (at ? 'the ' : '') + whole(all.length)
  const months = (v: number) => `${whole(v)} ${v === 1 ? 'month' : 'months'}`
  const how =
    `A value is old when its last assessment is ${months(good)} ago or more${plus ? `, ${months(plus)} from ${month(t.atlas.today())}` : ` in ${month(t.atlas.today())}`}.` +
    (none
      ? ` ${none === 1 ? 'One value has' : whole(none) + ' values have'} no date, so nobody knows how old.`
      : '') +
    s.notes(t, m)
  const columns = ['Months since the last assessment', s.head(m)]
  const row = (x: (typeof all)[number]) => ({ node: x.node, values: [cell(x.age), cell(m.of(x.node))] })
  const values = all.length === 1 ? `the ${label} value` : `${label} values${at}`
  const mean = s.combined ? 'on average ' : ''
  const be = plus ? 'will be' : old.length === 1 || !old.length ? 'is' : 'are'
  const when = plus ? `in ${months(plus)} without new assessments, ` : ''
  const ends =
    none === old.length && none
      ? 'without a date'
      : none
        ? `${months(good)} old or more, or without a date`
        : `${months(good)} old or more`
  const [, parts] = tops(t)
  // The least certain domain is the one of the picture, so its values are those that the picture shows.
  const shown = drawn(t)
  const [value2, age2] = [shown.measure('value'), shown.measure('assessed')]
  const domains = t.atlas.domains
    .map((d) => {
      const own = shown.known(value2, d.leaves)
      const fresh = own.filter(({ node }) => {
        const v = age2.of(node)
        return v !== undefined && clear(v)
      })
      return { d, own: own.length, fresh: fresh.length, part: fresh.length / d.leaves.length }
    })
    .filter((x) => x.own)
    .sort((x, y) => x.part - y.part)
  const least = domains.length > 1 && !flat(t) ? top(domains, (x) => -x.part) : undefined
  const oldest = old.filter((x) => x.age !== undefined)
  const first = oldest.length ? top(oldest, (x) => x.age!) : undefined
  return drafts(t, [
    {
      text: !old.length
        ? all.length === 1
          ? () => `${when}${values} ${be} less than ${months(good)} old`
          : () =>
              `${when}${every(all.length, values)} ${plus ? 'will be' : 'are'} ${mean}less than ${months(good)} old`
        : old.length === all.length
          ? all.length === 1
            ? () => `${when}${values} ${be} ${ends}`
            : () => `${when}${every(all.length, values)} ${be} ${mean}${ends}`
          : [
              () => `${when}${whole(old.length)} of ${n} ${values} ${be} ${mean}${ends}`,
              () => `${when}${whole(old.length)} of ${n} values${at} ${be} ${mean}${ends}`,
            ],
      nodes: old.map((x) => x.node),
      how,
      columns,
      rows: (old.length ? old : all).map(row),
    },
    least &&
      least.all.length === 1 &&
      old.length > 0 &&
      least.all[0].fresh < least.all[0].own && {
        text: [`${label} values`, 'values'].map((values) => (name: Names) => {
          const { d, own, fresh } = least.all[0]
          const level = shown.level && ' ' + shown.level
          const count = (2 * fresh < own && fresh ? 'only ' : '') + (fresh ? whole(fresh) : 'none')
          const verb = plus ? 'will be' : fresh > 1 ? 'are' : 'is'
          return `${when}${count} of the ${whole(own)} ${values}${level} in ${name(d)} ${verb} ${shown.combined ? 'on average ' : ''}less than ${months(good)} old`
        }),
        brief: (name) => {
          const { d, own, fresh } = least.all[0]
          const level = shown.level && ' ' + shown.level
          return `${when}${fresh ? 'only ' + whole(fresh) : 'none'} of the ${whole(own)} values${level} in ${name(d)} ${plus ? 'will be' : fresh > 1 ? 'are' : 'is'} still good`
        },
        nodes: [least.all[0].d],
        how:
          `For each of the ${parts}, the values that are less than ${months(good)} old, divided by all its values. Such a value is still good.` +
          shown.notes(t, value2),
        columns: [`Less than ${months(good)} old`, 'All values', 'Part (%)'],
        rows: domains.map((x) => ({ node: x.d, values: [x.fresh, x.own, percentOf(x.fresh, x.own)] })),
      },
    first &&
      all.length > 1 &&
      first.all.length < 3 &&
      !plus && {
        text: (name) =>
          s.before(
            `the oldest ${label} value${first.all.length === 1 ? ' is' : 's are'} for ${name.list(first.all.map((x) => x.node))}, from ${months(Math.floor(first.value))} ago`,
          ),
        nodes: first.all.map((x) => x.node),
        how:
          `The time since the last assessment, in ${month(t.atlas.today())}. A part of a month does not count.` +
          s.notes(t, m),
        columns,
        rows: oldest.map(row),
      },
    ...(plus ? [] : inBands(t, 'value')),
  ])
}

const ladders: Teller = (t) => {
  const s = drawn(t)
  const level = s.measure('level')
  const label = s.label(level)
  const at = (n: Node) => amount(level, level.of(n)!)
  const nodes = (test: RegExp) =>
    t.scene.findings.find((f) => test.test(f.text))?.nodes.flatMap((id) => t.atlas.find(id) ?? []) ?? []
  const falls = t.links.flatMap((l) => {
    const strong = level.of(l.to),
      weak = level.of(l.from)
    return strong === undefined || weak === undefined || strong <= weak
      ? []
      : [{ strong: l.to, weak: l.from }]
  })
  const [strong, weak] = nodes(/ is strong at /)
  const [hub, ...high] = nodes(/ stronger capabilities( at [^.]+)? need /)
  const [lifted] = nodes(/^The longest ladder takes /)
  const needs = `A dependency is a link in the model: one ${s.one} needs another one. In ${whole(falls.length)} of ${whole(t.links.length)}, the one that is needed has a lower ${label}.`
  const pair = (x: { strong: Node; weak: Node }) => ({
    node: x.strong,
    values: [
      cell(level.of(x.strong)),
      ...(weight ? [cell(weight.of(x.strong))] : []),
      rowName(t.atlas, x.weak),
      cell(level.of(x.weak)),
      neat(order(x)),
    ],
  })
  const weight = t.maybe('weight')
  const columns = [
    s.head(level),
    ...(weight ? [s.head(weight)] : []),
    'Needs',
    `Its ${lower(s.head(level))}`,
    'Order',
  ]
  const order = (x: { strong: Node; weak: Node }) =>
    ((level.of(x.strong)! - level.of(x.weak)!) / (level.high - level.low || 1)) *
    (0.2 + (weight?.part(x.strong) ?? 0.8))
  // What the programmes do is a count, so it looks at the last level.
  const deep = lastOwn(t, 'level', 'target')
  const target = deep.maybe('target')
  const set = t.set('programmes')
  const work = new Map<Node, Item[]>()
  // A programme that has ended works on nothing now.
  for (const i of splitOf(deep.atlas, set && deep.atlas.sets.get(set.id)).live)
    for (const n of i.nodes) work.set(n, [...(work.get(n) ?? []), i])
  const low = target ? gapsOf(deep, deep.measure('level'), target).filter((x) => x.gap > 1e-9) : []
  const busy = low.filter((x) => work.has(x.node))
  const goal = t.maybe('target')
  const list: (Draft | false | undefined)[] = [
    strong &&
      weak && {
        text: (name) =>
          `${name(strong)} has ${a(label)} of ${at(strong)}, but it needs ${name(weak)}, which has only ${at(weak)}`,
        brief: (name) => `${name(strong)} at ${at(strong)} needs ${name(weak)} at ${at(weak)}`,
        plain: () => `${a(s.one)} with ${a(label)} of ${at(strong)} needs one with only ${at(weak)}`,
        nodes: [strong, weak],
        how: `${needs} The first row has the highest order${weight ? `: the difference / ${exact(level.high - level.low || 1)} × (0.2 + ${place(weight)})` : ', the largest difference'}.`,
        columns,
        rows: [{ strong, weak }, ...falls.filter((x) => x.strong !== strong || x.weak !== weak)].map(pair),
      },
    !falls.length && {
      text: () =>
        t.links.some((l) => level.of(l.from) === undefined || level.of(l.to) === undefined)
          ? `no ${s.one} with a known ${label} needs one with a lower ${label}`
          : `no ${s.one} needs one with a lower ${label}`,
      how: needs,
    },
    hub && {
      text: [
        (name) =>
          `${whole(high.length)} stronger ${s.many} need ${name(hub)}, which has a ${label} of ${at(hub)}`,
        (name) => `${whole(high.length)} stronger ${s.many} need ${name(hub)}, which is at ${at(hub)}`,
      ],
      nodes: [hub, ...high],
      how: `The ${s.many} that need ${hub.name} and have a higher ${label}. ${hub.name} has ${at(hub)}.`,
      columns: [s.head(level)],
      rows: high
        .sort((x, y) => level.of(y)! - level.of(x)!)
        .map((node) => ({ node, values: [cell(level.of(node))] })),
    },
    work.size > 0 &&
      low.length > 1 && {
        text: () => {
          const end = deep.level && ' ' + deep.level
          const blank = deep.leaves.some(
            (l) => deep.measure('level').of(l) === undefined || target!.of(l) === undefined,
          )
          const kind = `capabilities ${blank ? 'known to be ' : ''}below target${end}`
          return busy.length === low.length
            ? `a programme works on each of the ${whole(low.length)} ${kind}`
            : `a programme works on ${busy.length ? whole(busy.length) : 'none'} of the ${whole(low.length)} ${kind}`
        },
        nodes: busy.map((x) => x.node),
        how:
          `${deep.count(low.length)} have a ${deep.label(deep.measure('level'))} below the target, and ${whole(busy.length)} of them are in ${set!.label}.` +
          deep.notes(t, deep.measure('level')),
        columns: [deep.head(level), 'Target', set!.label],
        rows: busy
          .sort((x, y) => y.gap - x.gap)
          .map((x) => ({
            node: x.node,
            values: [
              cell(x.from),
              cell(x.to),
              work
                .get(x.node)!
                .map((i) => i.name)
                .join('; '),
            ],
          })),
      },
    lifted &&
      goal &&
      !s.combined && {
        text: (name) =>
          `a programme must lift the ${label} of ${name(lifted)} from ${at(lifted)} to ${amount(goal, goal.of(lifted)!)}`,
        nodes: [lifted],
        how: `The ${label} now and the target. No other one with a programme has a larger gap.`,
        columns: [s.head(level), 'Target'],
        rows: [{ node: lifted, values: [cell(level.of(lifted)), cell(goal.of(lifted))] }],
      },
  ]
  const [bad] = inBands(t, 'level')
  return drafts(t, bad ? [list.find((d) => d), bad, ...list.filter((d) => d).slice(1)] : list)
}

const circuit: Teller = (t) => {
  const from = Number(t.setting('border'))
  const deep = lastOwn(t, 'automation', 'ready')
  const nodes = (test: RegExp) =>
    t.scene.findings.find((f) => test.test(f.text))?.nodes.flatMap((id) => t.atlas.find(id) ?? []) ?? []
  const read = (s: Stock) => {
    const work = s.measure('automation'),
      ready = s.measure('ready')
    const all = s.known(work)
    const wish = border(
      all.map((x) => x.value),
      work.low + (work.high - work.low) * 0.6,
    )
    // The border of the picture, and then the shortest number that divides them in the same way.
    const line = work.high - work.low >= 50 ? Math.floor(wish) : wish
    const much = all.filter((x) => x.value >= line - 1e-9).sort((x, y) => y.value - x.value)
    const less = all.filter((x) => !much.includes(x)).map((x) => x.value)
    const high = clean(Math.max(-Infinity, ...less), line)
    return {
      s,
      work,
      ready,
      all,
      high,
      much,
      on: much.filter((x) => (ready.of(x.node) ?? -Infinity) >= from),
    }
  }
  const percent = (work: Bound, v: number) => limit(work, v) + (!work.unit && work.high === 100 ? '%' : '')
  const about = ({ s, work, ready, all, high, much, on }: ReturnType<typeof read>): Draft | undefined => {
    if (!much.length) return undefined
    const p = s.part(much.length, all.length)
    const parts = work.unit === '%' || work.high === 100
    const then =
      much.length === 1
        ? `, and it is ${on.length ? '' : 'not '}ready`
        : on.length === much.length
          ? ', and all of them are ready'
          : on.length === 0
            ? ', and none of them is ready'
            : `, and ${whole(on.length)} of them ${on.length === 1 ? 'is' : 'are'} ready`
    const line = `${a(s.label(ready))} of ${limit(ready, from)} or more`
    return {
      text: parts
        ? [
            ...(all.length === 1
              ? [
                  (name: Names) =>
                    `AI can do ${percent(work, all[0].value)} of the work in ${name(all[0].node)}${then}`,
                ]
              : []),
            () => `AI can do ${percent(work, high)} or more of the work in ${p.text}${then}`,
            () =>
              `AI can do ${percent(work, high)} or more of the work in ${p.text}${then.replace(' of them', '')}`,
            () => `AI can do ${percent(work, high)} or more of the work in ${p.text}`,
          ]
        : () => `${p.text} ${p.have} ${a(lower(work.label))} of ${limit(work, high)} or more${then}`,
      nodes: much.map((x) => x.node),
      how:
        `Ready means ${line}. ${whole(on.length)} of the ${s.count(much.length)} ${on.length === 1 ? 'has' : 'have'} it.` +
        s.notes(t, work, ready),
      columns: [s.head(work), s.head(ready), 'Ready'],
      rows: much.map((x) => ({
        node: x.node,
        values: [cell(x.value), cell(ready.of(x.node)), on.includes(x) ? 'yes' : 'no'],
      })),
    }
  }
  const now = drawn(t)
  const { work, ready, all, on } = read(now)
  if (!all.length) return []
  const best = nodes(/^Start with /),
    [wait] = nodes(/^(Not yet: |Improve )/)
  const weight = t.maybe('weight')
  // Another one can be equal to the last of the best ones, and then this choice is not better than that one.
  const equal = (x: Node, y: Node) =>
    work.of(x) === work.of(y) && (!weight || weight.of(x) === weight.of(y)) && ready.of(x) === ready.of(y)
  const clear = on.every((x) => best.includes(x.node) || !best.some((b) => equal(b, x.node)))
  const least = best.length ? Math.floor(Math.min(...best.map((n) => work.of(n)!)) + 1e-9) : 0
  const columns = [now.head(work), now.head(ready), ...(weight ? [now.head(weight)] : [])]
  const row = (node: Node) => ({
    node,
    values: [cell(work.of(node)), cell(ready.of(node)), ...(weight ? [cell(weight.of(node))] : [])],
  })
  const parts = work.unit === '%' || work.high === 100
  const level = wait && ready.of(wait)
  return drafts(t, [
    about(read(deep)),
    !deep.drawn && about(read(now)),
    best.length > 0 &&
      clear &&
      all.length > 1 &&
      parts && {
        text: [
          (name) =>
            `${name.list(best)} ${best.length === 1 ? 'is' : 'are'} ready, and AI can do ${percent(work, least)} or more of the work there`,
          (name) => `start with AI in ${name.list(best)}`,
        ],
        nodes: best,
        how:
          `These are ready, and they come first${weight ? ` by this order: ${place(work)} × (0.2 + ${place(weight)})` : `, because AI can do the most there`}. ${whole(on.length)} ${on.length === 1 ? now.one + ' is' : now.many + ' are'} ready and have much work for AI.` +
          now.notes(t),
        columns,
        rows: [...best, ...on.map((x) => x.node).filter((n) => !best.includes(n))].map(row),
      },
    wait &&
      all.length > 1 &&
      parts && {
        text: [
          (name) =>
            level === undefined
              ? `AI can do ${percent(work, Math.round(work.of(wait)!))} of the work in ${name(wait)}, but its ${now.label(ready)} is not known`
              : `AI can do ${percent(work, Math.round(work.of(wait)!))} of the work in ${name(wait)}, but its ${now.label(ready)} is only ${amount(ready, level)}`,
        ],
        nodes: [wait],
        how:
          `${wait.name} is not ready, because it needs ${a(now.label(ready))} of ${limit(ready, from)} or more.` +
          now.notes(t),
        columns,
        rows: [row(wait)],
      },
  ])
}

/** The headlines of the views of the family `quality`, by the id of the view. */
export const quality: Readonly<Record<string, Teller>> = { iris, spread, garden, fog, ladders, circuit }
