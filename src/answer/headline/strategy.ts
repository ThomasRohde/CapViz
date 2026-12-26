import type { Node } from '../../model/types.js'
import { allLevels } from '../../model/count.js'
import { levelAt } from '../../views/balance.js'
import { floorOf } from '../../views/fortress.js'
import { brief } from '../../views/fortress-names.js'
import { lower } from '../../views/parts.js'
import { paid, slipsOf } from '../../views/receipt-slips.js'
import { highFrom } from '../../views/view.js'
import type { Bound, Context, Param } from '../../views/view.js'
import type { Teller, Telling } from '../tell.js'
import {
  a,
  amount,
  amountName,
  amounts,
  at,
  cell,
  divided,
  drafts,
  drawn,
  every,
  flat,
  given,
  half,
  itemsOf,
  last,
  mean,
  moneyInBand,
  exact,
  limit,
  neat,
  none,
  place,
  same,
  share,
  sum,
  takes,
  top,
  tops,
  totalOf,
  percentOf,
  whole,
  word,
} from './help-a.js'
import type { Draft, Names, Stock } from './help-a.js'
import { openedOf, capital, plain } from './words.js'

/** The capabilities of a finding, by its first words. */
const told = (t: Telling, test: RegExp) =>
  t.scene.findings.find((f) => test.test(f.text))?.nodes.flatMap((id) => t.atlas.find(id) ?? []) ?? []

interface Amounts {
  list: { node: Node; value: number }[]
  total: number
}
const partHead = 'Part of the total (%)'

/** The domain with the most of an amount. */
function largest(t: Telling, s: Stock, m: Bound, { total }: Amounts): Draft | undefined {
  const { domains } = s.atlas
  if (domains.length < 2) return undefined
  const [, parts] = tops(t)
  const list = domains
    .map((d) => ({ d, value: sum(d.leaves.map((l) => m.of(l) ?? 0)) }))
    .sort((x, y) => y.value - x.value)
  const { value, all } = top(list, (x) => x.value)
  const what = amountName(s, m)
  const n = whole(domains.length)
  return {
    text:
      all.length === domains.length
        ? () => `each of the ${n} ${parts} ${takes(m, true)} the same part of the ${what}`
        : all.length < 4
          ? (name) =>
              `${name.list(all.map((x) => x.d))} ${takes(m, all.length === 1)} ${share(value, total)} of the ${what}${all.length > 1 ? ' each' : ''}`
          : () =>
              `${whole(all.length)} of ${n} ${parts} ${takes(m, false)} ${share(value, total)} of the ${what} each`,
    plain: () =>
      `${word(all.length)} of ${n} ${parts} ${takes(m, all.length === 1)} ${share(value, total)} of the ${what}${all.length > 1 ? ' each' : ''}`,
    nodes: all.length === domains.length ? [] : all.map((x) => x.d),
    how:
      `The ${what} of each of the ${n} ${parts}, divided by the total of ${amount(m, total)}. The largest is ${amount(m, value)}.` +
      s.notes(t, m),
    columns: [s.head(m), partHead],
    rows: list.map((x) => ({ node: x.d, values: [cell(x.value), percentOf(x.value, total)] })),
  }
}

const territory: Teller = (t) => {
  const s = drawn(t)
  const m = s.measure('size')
  const all = amounts(s, m)
  if (!all) return []
  const what = amountName(s, m)
  const [, parts] = tops(t)
  const domains = s.atlas.domains.map((d) => ({ d, value: sum(d.leaves.map((l) => m.of(l) ?? 0)) }))
  domains.sort((x, y) => y.value - x.value)
  // How few domains have more than half. It says something only when they are a small part of them.
  let count = 0
  for (let v = 0; v < all.total / 2 - 1e-9; count++) v += domains[count].value
  const first = domains.slice(0, count)
  const before = sum(first.map((x) => x.value))
  const lead = top(all.list, (x) => x.value)
  const five = all.list.slice(0, 5)
  // The model does not say which capability is the largest when it gives the amount at a higher level.
  const split = divided(s, m)
  const deep = given(t, 'size') ?? last(t, 'size')
  const dm = deep.measure('size')
  const below = amounts(deep, dm)
  const biggest = below && !deep.drawn ? top(below.list, (x) => x.value) : undefined
  // The colour of the land is a second measure. With own limits, it says how much of the land is red.
  const tone = t.maybe('color')
  const ground = tone?.bands ? last(t, 'size', 'color') : undefined
  return drafts(t, [
    flat(t) ? undefined : largest(t, s, m, all),
    ground && moneyInBand(t, ground, ground.measure('size'), ground.measure('color')),
    !flat(t) &&
      count > 1 &&
      count <= domains.length / 2 && {
        text: () =>
          `${whole(count)} of ${whole(domains.length)} ${parts} ${takes(m, false)} ${share(before, all.total)} of the ${what}`,
        nodes: first.map((x) => x.d),
        how:
          `The largest ${parts} first, until they have half of the total. Together they have ${amount(m, before)} of ${amount(m, all.total)}.` +
          s.notes(t, m),
        columns: [s.head(m), partHead],
        rows: first.map((x) => ({ node: x.d, values: [cell(x.value), percentOf(x.value, all.total)] })),
      },
    s.leaves.length >= 15 &&
      !split &&
      all.list[4]?.value > all.list[5]?.value && {
        text: () =>
          `the five ${s.many} with the most ${lower(m.label)} ${takes(m, false)} ${share(sum(five.map((x) => x.value)), all.total)} of ${totalOf(s, m)}`,
        nodes: five.map((x) => x.node),
        how:
          `The five largest have ${amount(m, sum(five.map((x) => x.value)))}, and the total is ${amount(m, all.total)}.` +
          s.notes(t, m),
        columns: [s.head(m), partHead],
        rows: five.map((x) => ({ node: x.node, values: [cell(x.value), percentOf(x.value, all.total)] })),
      },
    lead.all.length === 1 &&
      !split &&
      all.list.length > 1 && {
        text: [
          (name) =>
            `${name(lead.all[0].node)} has the highest ${lower(m.label)} ${s.among(all.list.length)}: ${amount(m, lead.value)}`,
          (name) => s.before(`${name(lead.all[0].node)} has the highest ${what}: ${amount(m, lead.value)}`),
        ],
        nodes: [lead.all[0].node],
        how:
          `The ${what} of each ${s.one}, the largest first. The total is ${amount(m, all.total)}.` +
          s.notes(t, m),
        columns: [s.head(m), partHead],
        rows: all.list.map((x) => ({
          node: x.node,
          values: [cell(x.value), percentOf(x.value, all.total)],
        })),
      },
    biggest?.all.length === 1 && {
      text: [
        (name) =>
          `${name(biggest.all[0].node)} has the highest ${lower(m.label)} ${deep.among(below!.list.length)}: ${amount(dm, biggest.value)}`,
        (name) =>
          deep.before(`${name(biggest.all[0].node)} has the highest ${what}: ${amount(dm, biggest.value)}`),
      ],
      nodes: [biggest.all[0].node],
      how: `The ${what} of each ${deep.one}, the largest first.` + deep.notes(t, dm),
      columns: [deep.head(dm)],
      rows: below!.list.map((x) => ({ node: x.node, values: [cell(x.value)] })),
    },
  ])
}

const relief: Teller = (t) => {
  // The part of the amount is the one of the last level, as in the picture. The border comes from there too.
  const base = last(t, 'height', 'color')
  const scores = base.leaves
    .flatMap((node) => {
      const score = base.measure('color').of(node)
      return base.measure('height').of(node) === undefined || score === undefined ? [] : [score]
    })
    .sort((x, y) => x - y)
  if (!scores.length) return []
  const line = Number(scores[Math.floor(scores.length / 2)].toFixed(1))
  const read = (s: Stock) => {
    const m = s.measure('height'),
      tone = s.measure('color')
    const list = s.leaves.flatMap((node) => {
      const value = m.of(node),
        score = tone.of(node)
      return value === undefined || score === undefined ? [] : [{ node, value, score }]
    })
    const total = sum(list.map((x) => x.value))
    if (!(total > 0) || list.some((x) => x.value < 0)) return undefined
    const weak = list.filter((x) => x.score < line).sort((x, y) => y.value - x.value)
    const known = s.known(m).length === list.length
    return { s, m, tone, list, total, weak, known }
  }
  type Read = NonNullable<ReturnType<typeof read>>
  // Beside a picture of a higher level, a small model names its lowest level too.
  const deepest = base.drawn || base.level ? '' : 'at the lowest level'
  const about = ({ s, m, tone, total, weak, list, known }: Read): Draft | undefined => {
    if (!weak.length) return undefined
    const part = sum(weak.map((x) => x.value))
    const label = s.label(tone)
    const what = lower(m.label) + (known ? '' : ' with a known ' + lower(tone.label))
    const many = s.many + (deepest && s === base ? ' ' + deepest : '')
    const before = (words: string) => (deepest && s === base ? `${deepest}, ${words}` : s.before(words))
    return {
      text: [
        // A reader can count the capabilities of the picture, so the sentence has their number.
        ...(s.drawn && s.combined
          ? [
              () =>
                `${share(part, total)} of the ${what} is in the ${s.count(weak.length)} with ${a(label)} below ${limit(tone, line)}`,
            ]
          : []),
        () =>
          `${share(part, total)} of the ${what} is in ${many} with ${a(label)} below ${limit(tone, line)}`,
        () =>
          before(
            `${share(part, total)} of the ${what} has ${known ? a(label) : 'one'} below ${limit(tone, line)}`,
          ),
      ],
      nodes: weak.map((x) => x.node),
      how:
        `${capital(s.part(weak.length, list.length).text)} ${weak.length === 1 ? 'has' : 'have'} ${a(label)} below ${limit(tone, line)}. They have ${amount(m, part)} of ${amount(m, total)}.` +
        ` The border of the picture is ${limit(tone, line)}: with ${s === base ? `all ${whole(scores.length)}` : `the ${base.count(scores.length)}${deepest && ' ' + deepest}`} in order from low to high, it is the ${base.label(tone)} of number ${whole(Math.floor(scores.length / 2) + 1)}, with one decimal.` +
        s.notes(t, m, tone),
      columns: [s.head(m), s.head(tone), partHead],
      rows: weak.map((x) => ({
        node: x.node,
        values: [cell(x.value), cell(x.score), percentOf(x.value, total)],
      })),
    }
  }
  const now = read(drawn(t))
  const deep = base.drawn ? now : read(base)
  if (!now || !deep) return []
  const { m, tone, weak } = now
  const label = now.s.label(tone)
  const most = weak.length > 1 ? top(weak, (x) => x.value) : undefined
  // The view takes the highest blocks of all, also those without a colour.
  // One without a maturity can have more. Nobody knows it.
  const sure = now.s.leaves.some((l) => m.of(l) === undefined || tone.of(l) === undefined) ? 'known ' : ''
  const costed = now.s.known(m).sort((x, y) => y.value - x.value)
  const three = costed.slice(0, 3)
  const height = sum(costed.map((x) => x.value))
  return drafts(t, [
    // With own limits, those of the person are better than the middle of the picture.
    tone.bands && moneyInBand(t, base, deep.m, deep.tone),
    // The picture must prove the first sentence, so that one is about the level of the picture. When all of its means
    // are high, only the lowest level has something to say.
    now !== deep && about(now),
    about(deep),
    most?.all.length === 1 &&
      !divided(now.s, m) && {
        text: (name) =>
          now.s.before(
            `${name(most.all[0].node)} has the most ${sure}${lower(m.label)} below ${a(label)} of ${limit(tone, line)}: ${amount(m, most.value)}`,
          ),
        brief: (name) =>
          now.s.before(
            `${name(most.all[0].node)} has the most ${sure}${lower(m.label)} below ${a(label)} of ${limit(tone, line)}`,
          ),
        nodes: [most.all[0].node],
        how:
          `The ${now.s.many} with ${a(label)} below ${limit(tone, line)}, the one with the most ${lower(m.label)} first.` +
          now.s.notes(t, m),
        columns: [now.s.head(m), now.s.head(tone)],
        rows: weak.map((x) => ({ node: x.node, values: [cell(x.value), cell(x.score)] })),
      },
    costed.length > 6 &&
      costed.every((x) => x.value >= 0) &&
      !divided(now.s, m) &&
      three[2].value > costed[3].value && {
        text: () =>
          `the three ${now.s.many} with the most ${lower(m.label)} ${takes(m, false)} ${share(sum(three.map((x) => x.value)), height)} of ${totalOf(now.s, m)}`,
        nodes: three.map((x) => x.node),
        how:
          `The three largest have ${amount(m, sum(three.map((x) => x.value)))}, and ${totalOf(now.s, m).replace('it', 'the total')} is ${amount(m, height)}.` +
          now.s.notes(t, m),
        columns: [now.s.head(m), now.s.head(tone), partHead],
        rows: three.map((x) => ({
          node: x.node,
          values: [cell(x.value), cell(tone.of(x.node)), percentOf(x.value, height)],
        })),
      },
  ])
}

const mobile: Teller = (t) => {
  const s = drawn(t)
  const m = s.measure('size'),
    weight = s.measure('weight')
  const all = amounts(s, m)
  const { domains } = s.atlas
  if (!all || domains.length < 2) return []
  // The same share as in the picture. The importance comes from the capabilities at the lowest level, each one counts
  // once, and one without an importance has the mean of its group.
  const full = allLevels(t.atlas)
  const inside = (d: Node) => full.find(d.id)?.leaves ?? []
  const means = new Map<Node | undefined, number | undefined>()
  const typical = (nodes: readonly Node[], key?: Node) => {
    if (!means.has(key)) {
      const own = nodes.flatMap((l) => weight.of(l) ?? [])
      means.set(key, own.length ? mean(own) : undefined)
    }
    return means.get(key)
  }
  const own = (l: Node) =>
    weight.of(l) ??
    typical(l.group.leaves, l.group) ??
    typical(l.domain.leaves, l.domain) ??
    typical(full.leaves) ??
    0
  const fair = (nodes: readonly Node[]) => sum(nodes.map((l) => Math.max(0.05, own(l))))
  const even = fair(full.leaves)
  // Only a domain with both values can get more or less than its importance.
  const has = (d: Node, m: Bound) => d.leaves.some((l) => m.of(l) !== undefined)
  const list = domains
    .filter((d) => has(d, m) && has(d, weight))
    .map((d) => ({
      d,
      load: sum(d.leaves.map((l) => m.of(l) ?? 0)) / all.total,
      fair: fair(inside(d)) / even,
    }))
    .map((x) => ({ ...x, more: x.load - x.fair }))
    .sort((x, y) => y.more - x.more)
  if (list.length < 2) return []
  const what = amountName(s, m)
  const [, parts] = tops(t)
  const name2 = lower(weight.label)
  const deep = at(t, t.atlas.levels.length)
  const holes = deep.leaves.length - deep.known(weight).length
  const both = list.length < domains.length ? ' with both values' : ''
  const how =
    `The ${what} of each of the ${parts}, divided by the total of ${amount(m, all.total)}. The ${name2} is the sum for all its capabilities at the lowest level, divided by the sum for the full picture, which is ${whole(even)}.` +
    (holes
      ? ` ${whole(holes)} ${holes === 1 ? deep.one + ' has' : deep.many + ' have'} no ${name2}, and ${holes === 1 ? 'it counts' : 'they count'} as the mean of the group.`
      : '') +
    s.notes(t, m)
  const columns = [
    s.head(m),
    `Sum of the ${name2}`,
    `Part of the ${lower(m.label)} (%)`,
    `Part of the ${name2} (%)`,
  ]
  const rows = (own: typeof list) =>
    own.map((x) => ({
      node: x.d,
      values: [cell(x.load * all.total), neat(x.fair * even), percentOf(x.load, 1), percentOf(x.fair, 1)],
    }))
  const about = (x: (typeof list)[number], own: typeof list): Draft => ({
    text: [
      (name) =>
        `${name(x.d)} ${takes(m, true)} ${share(x.load, 1)} of the ${what} for ${share(x.fair, 1)} of the ${name2}`,
      (name) =>
        `${name(x.d)} ${takes(m, true)} ${share(x.load, 1)} of the ${what} and ${share(x.fair, 1)} of the ${name2}`,
      (name) =>
        `${name(x.d)} ${takes(m, true)} ${share(x.load, 1)} of the ${what} for ${share(x.fair, 1)} of the ${name2.replace(/^strategic /, '')}`,
    ],
    plain: () =>
      `one of ${whole(list.length)} ${parts} ${takes(m, true)} ${share(x.load, 1)} of the ${what} for ${share(x.fair, 1)} of the ${name2}`,
    nodes: [x.d],
    how,
    columns,
    rows: rows(own),
  })
  const high = list[0],
    low = list[list.length - 1]
  const far = list.filter((x) => Math.abs(x.more) > 0.02)
  const near = list.length - far.length
  const wide = Math.max(...list.map((x) => Math.abs(x.more)))
  const points = Math.ceil(wide * 100 - 1e-9)
  return drafts(t, [
    high.more > 0.02 && about(high, list),
    low.more < -0.02 && about(low, [...list].reverse()),
    far.length > 1 && {
      text: () =>
        `the ${what} matches the ${name2} in ${near ? `${2 * near < list.length ? 'only ' : ''}${whole(near)} of ${both && 'the '}${whole(list.length)} ${parts}${both}` : none(list.length, parts + both)}`,
      nodes: far.map((x) => x.d),
      how: how + ' They match when the two parts differ by 2 points or less.',
      columns,
      rows: rows([...far].sort((x, y) => Math.abs(y.more) - Math.abs(x.more))),
    },
    !(high.more > 0.02 || low.more < -0.02) && {
      text: [
        () =>
          `the ${what} follows the ${name2} in ${every(list.length, parts + both)}, within ${points || 1} ${points > 1 ? 'points' : 'point'}`,
        () => `the ${what} follows the ${name2} in ${every(list.length, parts + both)}`,
      ],
      how,
      columns,
      rows: rows(list),
    },
  ])
}

const sealevel: Teller = (t) => {
  const level = Number(t.setting('level'))
  const s = last(t, 'value'),
    now = drawn(t)
  const m = s.measure('value')
  // The level as the picture writes it, when a reader who counts with it gets the same numbers.
  const short = Number(level.toFixed(1))
  const same = [...s.known(m), ...now.known(now.measure('value'))].every(
    (x) => x.value > level === x.value > short,
  )
  const market = limit(m, same ? short : level)
  const about = (s: Stock): Draft | undefined => {
    const m = s.measure('value')
    const all = s.known(m).sort((x, y) => y.value - x.value || x.node.index - y.node.index)
    if (!all.length) return undefined
    const dry = all.filter((x) => x.value > level)
    if (all.length === 1)
      return {
        text: (name) => `${name(all[0].node)} has ${a(s.label(m))} of ${amount(m, all[0].value)}`,
        nodes: [all[0].node],
        how: `The value in the model. The level of the market in the picture is ${market}.` + s.notes(t, m),
        columns: [s.head(m)],
        rows: [{ node: all[0].node, values: [cell(all[0].value)] }],
      }
    const p = s.part(dry.length, all.length)
    return {
      text: () => `${p.text} ${p.have} ${a(s.label(m))} above ${market}`,
      nodes: dry.map((x) => x.node),
      how:
        `The ${s.label(m)} of these is more than ${market}, the level of the market in the picture.` +
        s.notes(t, m),
      columns: [s.head(m)],
      rows: (dry.length ? dry : all).map((x) => ({ node: x.node, values: [cell(x.value)] })),
    }
  }
  const all = s.known(m).sort((x, y) => y.value - x.value || x.node.index - y.node.index)
  if (!all.length) return []
  const high = top(all, (x) => x.value)
  const domains = s.atlas.domains
    .map((d) => {
      const own = s.known(m, d.leaves)
      return { d, all: own.length, dry: own.filter((x) => x.value > level).length }
    })
    .filter((x) => x.all)
  const lost = domains.filter((x) => !x.dry)
  // One without a value can be above the market too.
  const blank = lost.some((x) => x.all < x.d.leaves.length)
  const [, parts] = tops(t)
  const p = s.part(high.all.length, all.length)
  const names = high.all.map((x) => x.node)
  return drafts(t, [
    // The capabilities of the picture first, as in its own sentence.
    !s.drawn && about(now),
    about(s),
    all.length > high.all.length && {
      text:
        names.length < 3
          ? [
              (name) =>
                `${name.list(names)} ${names.length === 1 ? 'has' : 'have'} the highest ${s.label(m)} ${s.among(all.length)}: ${amount(m, high.value)}`,
              (name) =>
                s.before(
                  `${name.list(names)} ${names.length === 1 ? 'has' : 'have'} the highest ${s.label(m)}: ${amount(m, high.value)}`,
                ),
            ]
          : () => `${p.text} ${p.have} the highest ${s.label(m)}: ${amount(m, high.value)}`,
      nodes: names,
      how: `The ${s.label(m)} of each ${s.one}, the highest first.` + s.notes(t, m),
      columns: [s.head(m)],
      rows: all.map((x) => ({ node: x.node, values: [cell(x.value)] })),
    },
    domains.length > 1 &&
      !flat(t) &&
      lost.length > 0 &&
      lost.length < domains.length && {
        text: blank
          ? lost.length === 1
            ? (name) =>
                `no ${s.one} in ${name(lost[0].d)} is known to have ${a(s.label(m))} above ${market}`
            : () =>
                `in ${whole(lost.length)} of ${whole(domains.length)} ${parts}, no ${s.one} is known to have ${a(s.label(m))} above ${market}`
          : lost.length === 1
            ? (name) => `no ${s.one} in ${name(lost[0].d)} has ${a(s.label(m))} above ${market}`
            : () =>
                `${whole(lost.length)} of ${whole(domains.length)} ${parts} have no ${s.one} with ${a(s.label(m))} above ${market}`,
        nodes: lost.map((x) => x.d),
        how:
          `The ${s.many} in each of the ${parts} with ${a(s.label(m))} above ${market}, the level of the market in the picture.` +
          s.notes(t, m),
        columns: ['Above the market', capital(s.many)],
        rows: [...domains]
          .sort((x, y) => x.dry / x.all - y.dry / y.all)
          .map((x) => ({ node: x.d, values: [x.dry, x.all] })),
      },
  ])
}

const receipt: Teller = (t) => {
  const s = drawn(t)
  const cost = s.measure('cost')
  const set = t.set('products')!
  const all = amounts(s, cost)
  if (!all) return []
  // The view shares out the money, and this needs the data only.
  const { slips, loose, users } = slipsOf(
    t as unknown as Context,
    cost,
    set.id,
    set.items.filter((i) => i.nodes.length),
  )
  const things = itemsOf(set)
  const what = amountName(s, cost)
  const { total } = all
  const n = whole(slips.length)
  const how = `The model does not say how ${things} share a ${s.one}, so each one pays an equal part.`
  const row = (x: (typeof slips)[number]) => ({
    name: x.title,
    values: [cell(x.total), percentOf(x.total, total)],
  })
  const columns = [s.head(cost), partHead]
  const best = top(slips, (x) => x.total)
  const lines = (x: typeof loose) =>
    [...x.lines]
      .sort((p, q) => paid(q) - paid(p))
      .map((l) => ({ node: l.node, values: [cell(l.amount), percentOf(paid(l), total)] }))
  const often = users.size ? top([...users], ([, on]) => on.length) : undefined
  const common = often?.all.map(([l]) => l) ?? []
  return drafts(t, [
    slips.length > 0 &&
      best.value > 0 && {
        text:
          slips.length === 1
            ? () =>
                `${slips[0].title} costs ${amount(cost, best.value)}, ${share(best.value, total)} of the ${what}`
            : best.all.length === 1
              ? [
                  // An amount without a unit says less than its part of the total.
                  ...(cost.unit
                    ? []
                    : [
                        () =>
                          `${best.all[0].title} has the highest cost of ${n} ${things}: ${share(best.value, total)} of the ${what}`,
                      ]),
                  () =>
                    `${best.all[0].title} has the highest cost of ${n} ${things}: ${amount(cost, best.value)}, ${share(best.value, total)} of the ${what}`,
                  () =>
                    `of ${n} ${things}, ${best.all[0].title} costs the most: ${amount(cost, best.value)}, ${share(best.value, total)} of the ${what}`,
                  () =>
                    `${best.all[0].title} has the highest cost of ${n} ${things}: ${amount(cost, best.value)}`,
                  () =>
                    `${best.all[0].title} costs the most of ${n} ${things}: ${amount(cost, best.value)}`,
                ]
              : best.all.length === slips.length
                ? () => `each of the ${n} ${things} costs ${amount(cost, best.value)}`
                : () =>
                    `${whole(best.all.length)} of ${n} ${things} have the highest cost, ${amount(cost, best.value)} each`,
        nodes: best.all.flatMap((x) => x.lines.flatMap((l) => l.node ?? [])),
        how:
          `The ${what} of the capabilities of each item in ${set.label}. ${how} The total of the model is ${amount(cost, total)}.` +
          s.notes(t, cost),
        columns,
        rows: slips.map(row),
      },
    loose.total > 1e-9 && {
      text: () =>
        slips.length === 1
          ? `${share(loose.total, total)} of the ${what} is not in ${slips[0].title}`
          : `${share(loose.total, total)} of the ${what} is in ${none(slips.length, things)}`,
      nodes: loose.lines.flatMap((l) => l.node ?? []),
      how:
        `The ${what} that no item of ${set.label} uses is ${amount(cost, loose.total)}, and the total is ${amount(cost, total)}.` +
        s.notes(t, cost),
      columns,
      rows: lines(loose),
    },
    loose.total <= 1e-9 && {
      text: () => `all of the ${what} is in ${slips.length === 1 ? slips[0].title : `the ${n} ${things}`}`,
      how: `Each capability with ${a(what)} is in at least one item of ${set.label}.` + s.notes(t, cost),
      columns,
      rows: slips.map(row),
    },
    often &&
      often.value > 1 &&
      common.length < 4 && {
        text: [', and they share the cost', ''].map(
          (end) => (name: Names) =>
            `${name.list(common)} ${common.length === 1 ? 'is' : 'are'} in ${often.value === slips.length ? every(slips.length, things) : `${often.value} of ${n} ${things}`}${end}`,
        ),
        nodes: common,
        how: `The number of ${things} that have each ${s.one}, and its ${lower(cost.label)}.` + s.notes(t),
        columns: ['Number of ' + things, s.head(cost)],
        rows: [...users]
          .sort((x, y) => y[1].length - x[1].length || x[0].index - y[0].index)
          .map(([node, on]) => ({ node, values: [on.length, cell(cost.of(node))] })),
      },
  ])
}

const fortress: Teller = (t) => {
  const chosen = Number(t.setting('limit'))
  const limitOf = (params: readonly Param[] = []) => Number(params.find((p) => p.key === 'limit')?.default)
  const read = (s: Stock) => {
    // As in the view, each level has its own usual limit. A limit that a person chose is the same for all levels.
    const own = !s.drawn && chosen === limitOf(t.scene.params)
    const border = own ? limitOf(t.view.params?.(s)) : chosen
    const lead = s.measure('wall'),
      value = s.measure('importance')
    const floor = floorOf(s)
    const important = s
      .known(value)
      .filter((x) => x.value >= floor - 1e-6)
      .map((x) => ({ node: x.node, value: x.value, lead: lead.of(x.node) }))
    const open = important
      .filter((x): x is typeof x & { lead: number } => x.lead !== undefined && x.lead < border)
      .sort((x, y) => y.value - x.value || x.lead - y.lead || x.node.index - y.node.index)
    const known = important.filter((x): x is typeof x & { lead: number } => x.lead !== undefined)
    // A higher level can have a lower border, because few means are high. Then the word is another one too.
    const kind = floor < highFrom(value) - 1e-6 ? 'most important' : 'important'
    return { s, lead, value, floor, border, important, known, kind, open }
  }
  type Read = ReturnType<typeof read>
  const nameOf = (s: Stock, m: Bound) => (s.label(m).startsWith('mean ') ? 'mean ' : '') + lower(brief(m))
  const columns = ({ s, value, lead }: Read) => [s.head(value), s.head(lead)]
  const rows = (list: Read['important']) =>
    list.map((x) => ({ node: x.node, values: [cell(x.value), cell(x.lead)] }))
  const means = ({ s, lead, value, floor, important, known, kind }: Read) => {
    const p = s.part(important.length, s.leaves.length)
    const lost = important.length - known.length
    return (
      `${capital(kind)} means that the ${s.label(value)} is ${limit(value, floor)} or more, and ${p.text} ${p.have} that.` +
      (lost ? ` ${whole(lost)} of these ${lost === 1 ? 'has' : 'have'} no ${lower(lead.label)}.` : '')
    )
  }
  const about = (r: Read): Draft | undefined => {
    const { s, lead, border, important, known, kind, open } = r
    // One without a value is not strong. Nobody knows it, so it is not in the total.
    const sure = known.length < important.length ? ` with a known ${lower(brief(lead))}` : ''
    if (!important.length) return undefined
    const wall = `${a(nameOf(s, lead))} below ${limit(lead, border)}`
    const [, parts] = tops(t)
    const domains = s.atlas.domains.map((d) => ({ d, own: open.filter((x) => x.node.domain === d) }))
    const { value: n, all } = top(domains, (x) => x.own.length)
    const some =
      kind === 'important' || open.length === known.length
        ? `${whole(open.length)} ${kind} ${open.length === 1 ? s.one : s.many}`
        : `${whole(open.length)} of the ${whole(known.length)} ${kind} ${s.many}`
    const p = `${some} ${open.length === 1 ? 'has' : 'have'} ${wall}`
    if (!open.length) {
      if (!known.length) return undefined
      return {
        text: () => `no ${kind} ${s.one}${sure} has ${wall}`,
        how: means(r) + s.notes(t, lead),
        columns: columns(r),
        rows: rows([...known].sort((x, y) => x.lead - y.lead)),
      }
    }
    return {
      text: [
        ...(all.length === 1 && n > 1 && s.atlas.domains.length > 1 && !flat(t)
          ? [
              (name: (n: Node) => string) =>
                `${p}, and ${n < open.length ? word(n) + ' of them' : n === 2 ? 'both' : 'all of them'} are in ${name(all[0].d)}`,
              (name: (n: Node) => string) =>
                `${p}, ${n < open.length ? word(n) : n === 2 ? 'both' : 'all'} in ${name(all[0].d)}`,
            ]
          : []),
        ...(known.length > 1
          ? [sure, sure && ' with a value'].map(
              (end) => () =>
                `${open.length < known.length ? `${whole(open.length)} of ${s.level || sure ? 'the ' : ''}${whole(known.length)}` : open.length === 2 ? 'both' : `all ${whole(open.length)}`} ${kind} ${s.many}${end} ${open.length === 1 ? 'has' : 'have'} ${wall}`,
            )
          : []),
        () => p,
      ],
      nodes: open.map((x) => x.node),
      how: means(r) + ` The limit is ${limit(lead, border)}.` + s.notes(t, lead),
      columns: columns(r),
      rows: rows(open),
    }
  }
  const now = read(drawn(t))
  const s = last(t, 'wall', 'importance')
  const [first] = told(t, /rival can break in at /)
  const { lead, value, known: strong, kind } = now
  const thin = first && lead.of(first)!
  const little = first && (thin! > 0 ? 'only ' : '') + amount(lead, thin!)
  const best = strong.length > 1 ? top(strong, (x) => x.lead) : undefined
  return drafts(t, [
    about(now),
    first && {
      text: [
        (name) =>
          `${name(first)} has ${a(now.s.label(value))} of ${amount(value, value.of(first)!)}, but ${a(nameOf(now.s, lead))} of ${little}`,
        (name) =>
          `${name(first)} is ${kind === 'important' ? '' : 'one of the '}${kind}, but has ${a(nameOf(now.s, lead))} of ${little}`,
      ],
      nodes: [first],
      how:
        (lead.low < 0 || value.low < 0
          ? `The picture puts this one first: a high ${lower(value.label)} and a small ${lower(brief(lead))}.`
          : `This one is the first by this order: ${lower(value.label)} × (${exact(lead.high)} - ${lower(brief(lead))}).`) +
        now.s.notes(t),
      columns: columns(now),
      rows: rows([
        ...now.open.filter((x) => x.node === first),
        ...now.open.filter((x) => x.node !== first),
      ]),
    },
    !s.drawn && about(read(s)),
    best?.all.length === 1 && {
      text: (name) =>
        `${name(best.all[0].node)} has the highest ${nameOf(now.s, lead)} of ${now.s.level ? 'the ' : ''}${whole(strong.length)} ${kind} ${now.s.many}${strong.length < now.important.length ? ' with a value' : ''}: ${amount(lead, best.value)}`,
      nodes: [best.all[0].node],
      how: means(now) + now.s.notes(t),
      columns: columns(now),
      rows: rows([...strong].sort((x, y) => y.lead - x.lead)),
    },
  ])
}

const nearHalf = (part: number, all: number) => half(part, all, true)

/** The gaps of a level, with an estimate of what it gives to close them, and what it asks for. */
function fruits(t: Telling, s: Stock) {
  const now = s.measure('now'),
    target = s.measure('target'),
    weight = s.maybe('importance'),
    cost = s.maybe('cost')
  // Without a weight or a cost, the value of a step is its effort, and no improvement is better than another.
  if (!weight && !cost) return undefined
  const costs = s.leaves.flatMap((l) => cost?.of(l) ?? []).filter((v) => v > 0)
  const usual = costs.length ? sum(costs) / costs.length : 1
  const all = s.leaves.flatMap((node) => {
    const from = now.of(node),
      to = target.of(node)
    if (from === undefined || to === undefined || to - from <= 1e-9) return []
    const gap = to - from
    return [
      {
        node,
        gap,
        value: gap * (weight ? (weight.of(node) ?? (weight.low + weight.high) / 2) : 1),
        effort: gap * (cost ? cost.of(node) || usual : 1),
      },
    ]
  })
  if (!all.length || all.some((x) => x.effort < 0 || x.value < 0)) return undefined
  const value = sum(all.map((x) => x.value)),
    effort = sum(all.map((x) => x.effort))
  if (!(value > 0 && effort > 0)) return undefined
  const part = (list: typeof all, size = share) =>
    `${size(sum(list.map((x) => x.value)), value)} of the estimated value for ${share(sum(list.map((x) => x.effort)), effort)} of the effort`
  // The best ones by value for each unit of effort, until they give half of the value.
  // Many are equal, and then the picture takes the one with the least effort first.
  const order = [...all]
    .sort((x, y) => x.effort - y.effort || y.value - x.value)
    .sort((x, y) => y.value / y.effort - x.value / x.effort)
  const few: typeof all = []
  for (let have = 0; have < value / 2 && few.length < order.length; ) {
    have += order[few.length].value
    few.push(order[few.length])
  }
  const guess = (m: Bound | undefined, by: string) => {
    const n = m ? all.filter((x) => m.of(x.node) === undefined).length : 0
    return n
      ? ` ${whole(n)} of them ${n === 1 ? 'has' : 'have'} no ${lower(m!.label)}, and CapViz takes ${by}.`
      : ''
  }
  const how =
    `CapViz estimates both, and neither is an amount of money. The value of an improvement is its gap to the target${weight ? ` times its ${lower(weight.label)}` : ''}, and the effort is the gap${cost ? ` times its ${lower(cost.label)}` : ''}. Each part is a part of the sum for all ${whole(all.length)} improvements.` +
    guess(cost, 'the mean of the others') +
    guess(weight, 'the middle of the scale') +
    s.notes(t)
  const columns = [
    'Gap',
    ...(weight ? [s.head(weight)] : []),
    ...(cost ? [s.head(cost)] : []),
    'Part of the value (%)',
    'Part of the effort (%)',
  ]
  const rows = (list: typeof all) =>
    list.map((x) => ({
      node: x.node,
      values: [
        cell(x.gap),
        ...(weight ? [cell(weight.of(x.node))] : []),
        ...(cost ? [cell(cost.of(x.node))] : []),
        percentOf(x.value, value),
        percentOf(x.effort, effort),
      ],
    }))
  // An order says something only when the first ones give more than they ask for.
  const pays = (list: typeof all) =>
    sum(list.map((x) => x.value)) / value > sum(list.map((x) => x.effort)) / effort + 0.01
  /** The best ones that together give half of the value. */
  const best =
    all.length > 5 && pays(few)
      ? {
          text:
            few.length === 1
              ? () => s.before(`one of ${whole(all.length)} improvements gives ${part(few)}`)
              : [
                  () =>
                    s.before(
                      `${whole(few.length)} of ${whole(all.length)} improvements give ${part(few, nearHalf)}`,
                    ),
                  () => s.before(`${whole(few.length)} improvements give ${part(few, nearHalf)}`),
                  () =>
                    s.before(
                      `${whole(few.length)} improvements give ${part(few, nearHalf)}`.replace(
                        ' estimated',
                        '',
                      ),
                    ),
                ],
          nodes: few.map((x) => x.node),
          how: `${how} These give the most value for each unit of effort.`,
          columns,
          rows: rows(few),
        }
      : undefined
  return { s, all, cost, value, effort, part, pays, how, columns, rows, best }
}

const orchard: Teller = (t) => {
  const s = drawn(t)
  const read = fruits(t, s)
  if (!read) return []
  const { all, cost, value, effort, part, pays, how, columns, rows } = read
  const picks = told(t, /^(At [^,]+, p|P)ick /).flatMap((n) => all.filter((x) => x.node === n))
  // Small capabilities differ more than their means, so the last level gives the best half, as in the picture.
  const deep = last(t, 'now', 'target', 'importance', 'cost')
  const below = deep.drawn ? read : fruits(t, deep)
  const hard = top(all, (x) => x.effort)
  const [far] = hard.all
  const nodes = picks.map((x) => x.node)
  const gives = [part(picks), part(picks).replace(/ of the effort$/, ' of effort')]
  // "In what?" is the first question of a board, so the names come before the exact words for the numbers.
  const [full] = gives
  const short = full.replace(/ the estimated| the(?= effort$)/g, '')
  const tails = [full, full.replace(' estimated', ''), short, short.replace(' for ', ', ')]
  return drafts(t, [
    picks.length > 0 &&
      pays(picks) &&
      all.length > 1 && {
        text:
          picks.length === 1
            ? (name) => `start with ${name(nodes[0])}: it gives ${part(picks)}`
            : [
                // First the most names, and then the exact words.
                ...[3, 2, 1].flatMap((most) =>
                  tails.map((tail) => (name: Names) => {
                    const left = nodes.length - most
                    if (left < 2) return s.before(`start with ${name.list(nodes, 9)}: ${tail}`)
                    const first = nodes.slice(0, most).map((n) => name(n))
                    return s.before(`start with ${first.join(', ')} and ${whole(left)} others: ${tail}`)
                  }),
                ),
                (name) =>
                  s.before(
                    `start with ${name(nodes[0])} and ${word(nodes.length - 1)} more: ${part(picks)}`,
                  ),
                // The last sentence of a deck says what to do, so it starts with a verb, also when it must be short.
                ...gives.map(
                  (text) => (name: Names) =>
                    s.before(`improve ${name(nodes[0])} and ${whole(nodes.length - 1)} more: ${text}`),
                ),
                ...gives.map(
                  (text) => () => s.before(`improve ${whole(picks.length)} capabilities: ${text}`),
                ),
                () => s.before(`${whole(picks.length)} improvements give ${part(picks)}`),
              ],
        nodes,
        how,
        columns,
        rows: rows(picks),
      },
    below?.best,
    all.length > 5 &&
      hard.all.length === 1 &&
      !(cost && divided(s, cost)) &&
      far.effort / effort > far.value / value && {
        text: (name) =>
          `${name(far.node)} needs the most effort by estimate, ${share(far.effort, effort)}, for ${`only ${share(far.value, value)}`.replace('only less', 'less')} of the value`,
        nodes: [far.node],
        how,
        columns,
        rows: rows([...all].sort((x, y) => y.effort - x.effort)),
      },
  ])
}

const autumn: Teller = (t) => {
  const s = drawn(t)
  const m = s.measure('size'),
    importance = s.measure('importance'),
    lead = s.maybe('advantage')
  const all = amounts(s, m)
  if (!all) return []
  // The view tells how well each capability holds, and whether it falls.
  const hold = new Map<Node, { value: number; falls: boolean }>()
  for (const l of s.leaves) {
    const note = t.scene.notes.get(l.id)?.find(([label]) => label === 'Hold')?.[1]
    if (note) hold.set(l, { value: Number.parseInt(note), falls: note.endsWith('falls') })
  }
  const fallen = [...hold].filter(([, h]) => h.falls).map(([l]) => l)
  const byHold = (x: Node, y: Node) =>
    hold.get(x)!.value - hold.get(y)!.value || (m.of(y) ?? 0) - (m.of(x) ?? 0)
  const order = [...hold.keys()].sort(byHold)
  const cost = (nodes: readonly Node[]) => sum(nodes.map((l) => m.of(l) ?? 0))
  const what = amountName(s, m)
  const verb = m.measure.role === 'cost' ? ['costs', 'cost'] : ['has', 'have']
  const needed = new Map<Node, number>()
  // As in the picture of an opened part, those outside it that need a capability count too.
  if (t.has('links'))
    for (const n of t.atlas.wide.leaves) {
      const { out } = t.atlas.wide.degree(n)
      const node = t.atlas.find(n.id)
      if (out && node) needed.set(node, out)
    }
  const linked = needed.size > 0
  const reasons = [
    place(importance),
    ...(lead ? [place(lead)] : []),
    ...(linked
      ? [`the square root of (${s.many} that need it / ${whole(Math.max(1, ...needed.values()))})`]
      : []),
  ]
  const wind = Number(t.setting('wind'))
  const how = `Each ${s.one} has a number from 0 to 100${reasons.length > 1 ? `, the mean of these, multiplied by 100: ${reasons.join('; ')}` : `: 100 × ${reasons[0]}`}. The ones that matter least have a number below ${whole(wind)}, the wind in the picture.${linked && openedOf(t.atlas) ? ' One that is outside, and needs one of these, counts too.' : ''}`
  const columns = [
    'Number',
    s.head(m),
    s.head(importance),
    ...(lead ? [s.head(lead)] : []),
    ...(linked ? [`${capital(s.many)} that need it`] : []),
  ]
  const rows = (nodes: readonly Node[]) =>
    [...nodes].sort(byHold).map((node) => ({
      node,
      values: [
        hold.get(node)!.value,
        cell(m.of(node)),
        cell(importance.of(node)),
        ...(lead ? [cell(lead.of(node))] : []),
        ...(linked ? [needed.get(node) ?? 0] : []),
      ],
    }))
  const first =
    order.length > 1 ? order.filter((l) => hold.get(l)!.value === hold.get(order[0])!.value) : []
  const [, parts] = tops(t)
  const lost = t.atlas.domains
    .map((d) => ({ d, on: fallen.filter((l) => l.domain === d) }))
    .map((x) => ({ ...x, own: cost(x.d.leaves) }))
    .filter((x) => x.own > 0 && !(x.on.length && x.on.every((l) => m.of(l) === undefined)))
    .map((x) => ({ ...x, part: cost(x.on) / x.own }))
    .sort((x, y) => y.part - x.part)
  const most = lost.length > 2 && !flat(t) ? top(lost, (x) => x.part) : undefined
  // An amount that is missing is not zero. When no one has it, nobody knows what they take together.
  const blank = fallen.filter((l) => m.of(l) === undefined).length
  const dark = blank === fallen.length
  const total = dark
    ? ` ${fallen.length === 1 ? 'It has' : 'They have'} no ${lower(m.label)} in the data, so nobody knows what they take of ${amount(m, all.total)}.`
    : ` Together they have ${amount(m, cost(fallen))} of ${amount(m, all.total)}.` +
      (blank ? ` ${whole(blank)} of them ${blank === 1 ? 'has' : 'have'} no ${lower(m.label)}.` : '')
  const known =
    hold.size === s.leaves.length
      ? ''
      : ` ${whole(s.leaves.length - hold.size)} have no number, because their values are missing.`
  return drafts(t, [
    fallen.length > 0 &&
      fallen.length < s.leaves.length && {
        text: dark
          ? fallen.length === 1
            ? (name) => `${name(fallen[0])} matters the least, and its ${lower(m.label)} is not known`
            : () =>
                `the ${whole(fallen.length)} ${s.many} that matter least have no ${lower(m.label)}, so nobody knows ${m.measure.role === 'cost' ? 'what they cost' : 'how much that is'}`
          : fallen.length === 1
            ? [
                ...(m.unit
                  ? [
                      (name: Names) =>
                        `${name(fallen[0])} matters the least, and it ${verb[0]} ${amount(m, cost(fallen))}, ${share(cost(fallen), all.total)} of the ${what}`,
                    ]
                  : []),
                (name) =>
                  `${name(fallen[0])} matters the least, and it ${takes(m, true)} ${share(cost(fallen), all.total)} of the ${what}`,
              ]
            : hold.size < s.leaves.length
              ? () =>
                  `of ${s.count(hold.size)} with data, the ${whole(fallen.length)} that matter least ${takes(m, false)} ${share(cost(fallen), all.total)} of the ${what}`
              : [
                  ...(m.unit
                    ? [
                        () =>
                          `the ${s.count(fallen.length)} that matter least ${verb[1]} ${amount(m, cost(fallen))}, ${share(cost(fallen), all.total)} of the ${what}`,
                      ]
                    : []),
                  () =>
                    `the ${s.count(fallen.length)} that matter least ${takes(m, false)} ${share(cost(fallen), all.total)} of the ${what}`,
                ],
        nodes: fallen,
        how: how + total + known + s.notes(t, m),
        columns,
        rows: rows(fallen),
      },
    first.length > 0 &&
      fallen.length !== 1 &&
      // Nobody can say that a capability matters the least when its importance is not known.
      first.every((l) => importance.of(l) !== undefined) &&
      first.length < Math.min(4, order.length) && {
        text: [
          ...(divided(s, m) || !m.unit || first.some((l) => m.of(l) === undefined)
            ? []
            : [`, and ${verb[first.length === 1 ? 0 : 1]} ${amount(m, cost(first))}`]),
          '',
        ].flatMap((end) => {
          const verb = first.length === 1 ? 'matters' : 'matter'
          const all = `${s.level ? 'the ' : ''}${s.count(order.length)}${order.length < s.leaves.length ? ' with data' : ''}`
          return [
            (name: Names) => `${name.list(first)} ${verb} the least of ${all}${end}`,
            (name: Names) => s.before(`${name.list(first)} ${verb} the least${end}`),
          ]
        }),
        nodes: first,
        how: how + known + s.notes(t, m),
        columns,
        rows: rows(order),
      },
    most?.all.length === 1 &&
      most.all[0].on.length > 1 && {
        text: [
          (name) =>
            `${share(cost(most.all[0].on), most.all[0].own)} of the ${what} of ${name(most.all[0].d)} is in the ${whole(fallen.length)} ${s.many} that matter least`,
          (name) =>
            `${name(most.all[0].d)} has ${share(cost(most.all[0].on), most.all[0].own)} of its ${what} in ${s.many} that matter least`,
        ],
        nodes: most.all[0].on,
        how:
          `${how} For each of the ${parts}, this is their ${what}, divided by all its ${what}.` +
          s.notes(t, m),
        columns: [`${s.head(m)}: those that matter least`, `${s.head(m)}: all`, 'Part (%)'],
        rows: lost.map((x) => ({
          node: x.d,
          values: [cell(cost(x.on)), cell(x.own), percentOf(cost(x.on), x.own)],
        })),
      },
  ])
}

const balance: Teller = (t) => {
  const now = drawn(t)
  const s = now
  const m = s.measure('size')
  const all = amounts(s, m)
  if (!all) return []
  const left = Number(t.setting('left'))
  const list = all.list.filter((x) => x.value > 0)
  const heavy = list.slice(0, left)
  const what = amountName(s, m)
  const about = (s: Stock, m: Bound, list: Amounts['list'], n: number, total: number): Draft => {
    const own = sum(list.slice(0, n).map((x) => x.value))
    const p = s.part(n, list.length, list.length < s.leaves.length ? ` with ${a(lower(m.label))}` : '')
    const size = half(own, total, s !== now)
    return {
      text:
        n === 1
          ? (name) => `${name(list[0].node)} alone ${takes(m, true)} ${size} of the ${what}`
          : () =>
              `${p.text} ${m.measure.role === 'cost' ? p.take : p.have} ${size} of ${list.length < s.leaves.length ? 'it' : 'the ' + what}`,
      nodes: list.slice(0, n).map((x) => x.node),
      how:
        `The ${s.many} with the most ${lower(m.label)} first. The first ${whole(n)} have ${amount(m, own)} of ${amount(m, total)}, which is ${share(own, total)}.` +
        s.notes(t, m),
      columns: [s.head(m), partHead],
      rows: list
        .slice(0, n)
        .map((x) => ({ node: x.node, values: [cell(x.value), percentOf(x.value, total)] })),
    }
  }
  // At the last level, the number of capabilities that comes nearest to half, as in the picture.
  const split = given(t, 'size')
  const deep = split ?? last(t, 'size')
  const dm = deep.measure('size')
  const below = deep.drawn ? undefined : amounts(deep, dm)
  const few = below?.list.filter((x) => x.value > 0)
  const domains = s.atlas.domains.map((d) => ({ d, own: heavy.filter((x) => x.node.domain === d) }))
  const most = top(domains, (x) => x.own.length)
  // How many of the smallest ones the largest one can pay for.
  const back = [...list].reverse()
  let n = 0
  for (let v = 0; n < back.length - 1 && v + back[n].value < list[0].value - 1e-9; n++) v += back[n].value
  // The largest ones are clear only when the next one is smaller.
  const clear = !divided(s, m) && heavy.length < list.length && list[left - 1].value > list[left].value
  // All of them together have all of the money. Then the number that has half still says something.
  const mine =
    list.length > 1 &&
    about(s, m, list, heavy.length < list.length ? heavy.length : levelAt(list), all.total)
  const others = few && few.length > 1 && about(deep, dm, few, levelAt(few), below!.total)
  return drafts(t, [
    // The number of the picture comes first, also when CapViz divided the amount of a group.
    mine,
    others,
    clear &&
      heavy.length > 3 &&
      most.value > 2 &&
      most.all.length === 1 &&
      domains.length > 2 &&
      !flat(t) && {
        text: (name) =>
          `${name(most.all[0].d)} has ${most.value === heavy.length ? 'all of' : `${whole(most.value)} of`} the ${whole(heavy.length)} ${s.many} with the most ${lower(m.label)}`,
        nodes: most.all[0].own.map((x) => x.node),
        how:
          `The ${whole(heavy.length)} largest ${s.many} are on the left side of the picture.` +
          s.notes(t, m),
        columns: [s.head(m)],
        rows: most.all[0].own.map((x) => ({ node: x.node, values: [cell(x.value)] })),
      },
    n > 2 &&
      !split &&
      !same(list[0].value, list[1].value) && {
        text: [
          (name) =>
            `${name(list[0].node)} ${takes(m, true)} more of the ${what} than the ${whole(n)} smallest ${s.many} together`,
          (name) =>
            `${name(list[0].node)} ${takes(m, true)} more than the ${whole(n)} smallest ${s.many} together`,
          (name) =>
            s.before(
              `${name(list[0].node)} ${takes(m, true)} more than the ${whole(n)} smallest capabilities together`,
            ),
        ],
        nodes: [list[0].node, ...back.slice(0, n).map((x) => x.node)],
        how:
          `${list[0].node.name} has ${amount(m, list[0].value)}, and the ${whole(n)} smallest have ${amount(m, sum(back.slice(0, n).map((x) => x.value)))} together.` +
          s.notes(t, m),
        columns: [s.head(m)],
        rows: [list[0], ...back.slice(0, n).reverse()].map((x) => ({
          node: x.node,
          values: [cell(x.value)],
        })),
      },
  ])
}

/** The headlines of the views of the family `strategy`, by the id of the view. */
export const strategy: Readonly<Record<string, Teller>> = {
  territory,
  relief,
  mobile,
  sealevel,
  receipt,
  fortress,
  orchard,
  autumn,
  balance,
}
