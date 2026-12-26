import type { Node } from '../../model/types.js'
import { allLowest, article, complete, kindsOf, missing, percent } from '../../views/jigsaw-facts.js'
import type { Fact } from '../../views/jigsaw-facts.js'
import { loadsOf } from '../../views/jugglers-load.js'
import type { Load, Loads } from '../../views/jugglers-load.js'
import { loadOf } from '../../views/jugglers-plan.js'
import { adds } from '../../views/jugglers-load.js'
import { an, wordOf } from '../../views/jugglers-report.js'
import { belowZero, lower } from '../../views/parts.js'
import { equals } from '../../views/stadium-words.js'
import { queue } from '../../views/stadium-need.js'
import type { Mode, Seat } from '../../views/stadium-need.js'
import { homesOf } from '../../views/tenants-homes.js'
import type { Homes, Part, Tenant } from '../../views/tenants-homes.js'
import { takenFromGroup } from '../../model/count.js'
import { highFrom } from '../../views/view.js'
import type { Context } from '../../views/view.js'
import type { Teller, Telling } from '../tell.js'
import {
  Stock,
  a,
  amount,
  at,
  cell,
  drafts,
  drawn,
  exact,
  flat,
  given,
  last,
  limit,
  mean,
  neat,
  partOf,
  percentOf,
  share,
  sum,
  top,
  whole,
} from './help-a.js'
import type { Draft, Names } from './help-a.js'
import { capital, itemNames, join, plain } from './words.js'

// The headlines of tenants, jugglers, stadium and jigsaw. They count with the functions of these views.

const list = (n: number, one: string, more: string) => `${n ? whole(n) : 'no'} ${n < 2 ? one : more}`
/** The visible capability that holds one of any level. */
const holder = (t: Telling, n: Node) => t.atlas.visible(n.id) ?? n

// Tenants -------------------------------------------------------------------------------------------------------

/** The names of the systems of a part, for one cell of a proof. */
const systems = (tenants: readonly Tenant[]) => tenants.map((x) => x.name).join('; ') || 'none'

/** The parts where a system that leaves has nobody on its layer who stays. */
const lostIn = (homes: Homes) =>
  homes.parts.filter((p) =>
    p.tenants.some((t) => t.leaves && !p.tenants.some((o) => o.layer === t.layer && !o.leaves)),
  )

const tenants: Teller = (t) => {
  const homes = homesOf(t.atlas, t.set('systems')!)
  const houses = drawn(t)
  // The level where the model names the systems can be below the picture.
  const parts = at(t, homes.level - t.atlas.trail.length)
  if (homes.houses.every((h) => !h.floors))
    return drafts(t, [
      {
        text: () => `no ${houses.one} has a known system`,
        how: `The model has no system for these, or it says that nothing supports them.` + houses.notes(t),
      },
    ])
  const layer = homes.layered ? ' on one layer' : ''
  const all = homes.parts.length
  const how =
    (homes.layered
      ? 'Two systems do the same work when they support one capability on the same layer.'
      : 'Two systems do the same work when they support one capability.') + parts.notes(t)
  const columns = ['Number of systems', 'Systems']
  const rows = (list: readonly Part[], of: (p: Part) => readonly Tenant[]) =>
    list.map((p) => ({ node: p.node, values: [of(p).length, systems(of(p))] }))

  const chosen = homes.tenants.find((x) => x.item.id === t.setting('system'))
  if (chosen) {
    const own = homes.houses.filter((h) => h.flats.some((f) => f.tenants.includes(chosen)))
    const p = houses.part(own.length, homes.houses.length)
    const others = (h: Homes['houses'][number]) =>
      h.flats.flatMap((f) => f.tenants).filter((x) => x !== chosen)
    const nodes = own.map((h) => h.node)
    return drafts(t, [
      {
        text:
          own.length < 3
            ? (name) => `${plain(chosen.name)} supports ${name.list(nodes)}`
            : () => `${plain(chosen.name)} supports ${p.text}`,
        nodes,
        how: `The model gives the capabilities of ${chosen.name}.` + houses.notes(t),
        columns: ['Other systems'],
        rows: own.map((h) => ({ node: h.node, values: [systems([...new Set(others(h))])] })),
      },
      chosen.leaves && {
        text: () => `${plain(chosen.name)} must leave, and it supports ${p.text}`,
        nodes,
        how: `The support of ${chosen.name} ends, or the decision is to stop it.` + houses.notes(t),
        columns: ['Other systems'],
        rows: own.map((h) => ({ node: h.node, values: [systems([...new Set(others(h))])] })),
      },
    ])
  }

  const same = homes.parts.filter((p) => p.same.length > 1)
  const most = same.length ? top(same, (p) => p.same.length) : undefined
  const s = parts.part(same.length, all)
  const leaving = homes.tenants.filter((x) => x.leaves)
  const lost = lostIn(homes)
  const vacant = homes.parts.filter((p) => !p.tenants.length)
  const v = parts.part(vacant.length, all)
  const large = homes.tenants.length > 1 ? top(homes.tenants, (x) => x.homes) : undefined
  const who = leaving.length === 1 ? plain(leaving[0]?.name) : `${whole(leaving.length)} systems`
  const kept = homes.parts.filter((p) => p.tenants.some((x) => x.leaves))
  return drafts(t, [
    same.length > 0 && {
      text: [
        ...(same.length > 1 && most!.all.length === 1 && most!.value > 2
          ? [
              (name: Names) =>
                `${s.text} ${s.have} two systems or more${layer}, and ${name(most!.all[0].node)} has ${most!.value}`,
            ]
          : []),
        ...(same.length === 1 && all > 1
          ? [
              (name: Names) =>
                parts.before(
                  `only ${name(same[0].node)} has ${whole(same[0].same.length)} systems${layer}`,
                ),
            ]
          : []),
        () => `${s.text} ${s.have} two systems or more${layer}`,
      ],
      nodes: same.map((p) => p.node),
      how,
      columns,
      rows: rows(
        [...same].sort((x, y) => y.same.length - x.same.length),
        (p) => p.same,
      ),
    },
    !same.length && {
      text: [
        () => `no ${parts.one} has two systems${layer}, so the model shows no overlap`,
        () => `no ${parts.one} has two systems${layer}`,
      ],
      how,
      columns,
      rows: rows(homes.parts, (p) => p.tenants),
    },
    leaving.length > 0 &&
      lost.length > 0 && {
        text: homes.layered
          ? [
              () =>
                `${who} must leave, and ${parts.count(lost.length)} then ${lost.length === 1 ? 'has' : 'have'} a layer without a system`,
              () => `${who} must leave, and ${parts.count(lost.length)} then lose the only system${layer}`,
            ]
          : () =>
              `${who} must leave, and ${parts.count(lost.length)} then ${lost.length === 1 ? 'has' : 'have'} no system`,
        plain: () =>
          `one system must leave, and ${parts.count(lost.length)} then ${lost.length === 1 ? 'has' : 'have'} ${homes.layered ? 'a layer without a' : 'no'} system`,
        nodes: lost.map((p) => p.node),
        how:
          `A system must leave when its support ends, or when the decision is to stop it: ${itemNames(leaving, 5)}.` +
          parts.notes(t),
        columns: ['Systems that must leave', 'Systems that stay'],
        rows: lost.map((p) => ({
          node: p.node,
          values: [systems(p.tenants.filter((x) => x.leaves)), systems(p.tenants.filter((x) => !x.leaves))],
        })),
      },
    leaving.length > 0 &&
      !lost.length &&
      kept.length > 0 && {
        text: [
          () =>
            `${who} must leave, and each capability that ${leaving.length === 1 ? 'it supports' : 'they support'} has another system${homes.layered ? ' on the same layer' : ''}`,
          () => `${who} must leave, and no capability loses its only system${layer}`,
        ],
        nodes: kept.map((p) => p.node),
        how:
          `A system must leave when its support ends, or when the decision is to stop it: ${itemNames(leaving, 5)}.` +
          parts.notes(t),
        columns: ['Systems that must leave', 'Systems that stay'],
        rows: kept.map((p) => ({
          node: p.node,
          values: [systems(p.tenants.filter((x) => x.leaves)), systems(p.tenants.filter((x) => !x.leaves))],
        })),
      },
    vacant.length > 0 && {
      text: () => `${v.text} ${v.have} no known system`,
      nodes: vacant.map((p) => p.node),
      how: `The model has no system for these, or it says that nothing supports them.` + parts.notes(t),
      rows: vacant.map((p) => ({ node: p.node, values: [] })),
    },
    large &&
      large.value > 1 &&
      large.all.length === 1 && {
        text: [
          () =>
            `${plain(large.all[0].name)} supports ${houses.part(large.value, homes.houses.length).text}, more than any other system`,
          () =>
            `${plain(large.all[0].name)} supports ${houses.part(large.value, homes.houses.length).text}`,
        ],
        nodes: large.all[0].item.nodes,
        how: `The number of ${houses.many} of each system.` + houses.notes(t),
        columns: [capital(houses.many)],
        rows: homes.tenants.map((x) => ({ name: x.name, values: [x.homes] })),
      },
  ])
}

// Jugglers ------------------------------------------------------------------------------------------------------

const jugglers: Teller = (t) => {
  // The view counts the capabilities at the lowest level in each picture, because the parts of one can have
  // different owners.
  const s = at(t, t.atlas.levels.length)
  const m = s.maybe('size')
  const sized = t.setting('load') === 'size' && !!m && adds(m)
  const q = loadsOf(t, t.maybe('size'))
  const word = wordOf(t as unknown as Context)
  const words = word.endsWith('y') && !/[aeiou]y$/.test(word) ? word.slice(0, -1) + 'ies' : word + 's'
  const all = q.parts.length
  const load = (l: Load) => loadOf(l, sized)
  const total = sized ? sum(q.parts.map((p) => p.money ?? 0)) : all
  const middle = q.all.length ? sum(q.all.map(load)) / q.all.length : 0
  const part = (l: Load) =>
    sized ? `${amount({ ...m!, unit: '' }, l.size)} of ${amount(m!, total)}` : s.part(l.count, all).text
  const against = (l: Load) => {
    const times = Math.round((load(l) / middle) * 10) / 10
    return times === 1 ? ', near the mean load' : `, ${exact(times)} times the mean load`
  }
  const order = [...q.all].sort((a, b) => load(b) - load(a))
  const most = order.length ? top(order, load).all : []
  const names = (x: readonly Load[]) => join(x.map((l) => plain(l.item.name)))
  const columns = [capital(s.many), ...(m && adds(m) ? [s.head(m)] : [])]
  const loads = order.map((l) => ({
    name: l.item.name,
    values: [l.count, ...(m && adds(m) ? [cell(l.size)] : [])],
  }))
  const how =
    `The number of ${s.many} of each ${word}${m && adds(m) ? `, and the sum of their ${lower(m.label)}` : ''}. One with more than one ${word} counts for each of them${m && adds(m) ? `, with an equal part of the ${lower(m.label)}` : ''}. The mean load is ${sized ? amount(m!, middle) : neat(middle)}.` +
    s.notes(t)
  const each = `Each row is ${an(word)}. ` + how
  /** The largest loads in order. With them, a reader sees that no other one has more. */
  const ranked = () => {
    const shown = order
      .slice(0, 5)
      .map((l) => `${plain(l.item.name)} ${sized ? amount(m!, l.size) : whole(l.count)}`)
    const more = order.length - shown.length
    return `The largest loads: ${shown.join('; ')}${more ? `; and ${whole(more)} smaller` : ''}. `
  }
  const chosen = q.all.find((l) => l.item.id === t.setting('owner'))
  const taken = takenFromGroup(t.atlas, t.set('units')!)
  const nodes = (x: readonly { node: Node }[]) => x.map((b) => b.node)
  const partsOf = (l: Load) => l.balls.flatMap((b) => b.parts)
  const known = (l: { money: number | undefined }) => l.money ?? -1
  const ownRows = (l: Load) =>
    partsOf(l)
      .sort((a, b) => known(b) - known(a) || a.node.index - b.node.index)
      .map((p) => ({ node: p.node, values: m && adds(m) ? [cell(p.money), p.owners] : [] }))
  const one = (l: Load): Draft => ({
    text: [
      () => `${plain(l.item.name)} has ${part(l)}${q.all.length > 1 ? against(l) : ''}`,
      () => `${plain(l.item.name)} has ${part(l)}`,
    ],
    nodes: nodes(partsOf(l)),
    how,
    columns: m && adds(m) ? [s.head(m), 'Number of ' + words] : [],
    rows: ownRows(l),
  })
  const shared = q.parts.filter((p) => p.owners > 1)
  const free = q.parts.filter((p) => !p.owners)
  const freeMoney = sum(free.map((p) => p.money ?? 0))
  const least = free.some((p) => p.money === undefined) ? 'at least ' : ''
  const f = s.part(free.length, all),
    p = s.part(shared.length, all)
  const nobody = word === 'owner' ? 'nobody owns' : `no ${word} has`

  // The fewest owners that have half of the money. The owners of one capability share its money equally.
  const money = (): Draft | undefined => {
    if (
      !m ||
      !adds(m) ||
      q.all.length < 4 ||
      belowZero(
        q.parts.map((p) => p.node),
        m,
      )
    )
      return undefined
    const sumOf = sum(q.parts.map((p) => p.money ?? 0))
    const few: Load[] = []
    let got = 0
    for (const l of [...q.all].sort((a, b) => b.size - a.size)) {
      if (got >= sumOf / 2) break
      few.push(l)
      got += l.size
    }
    if (!(sumOf > 0) || got < sumOf / 2 || few.length > q.all.length / 2) return undefined
    const what = (s.known(m).length < all ? 'known ' : '') + lower(m.label)
    const last = few[few.length - 1].size
    const tie = q.all.some((l) => !few.includes(l) && Math.abs(l.size - last) < 1e-9)
    return {
      text: [
        // The next one can have the same amount, and then these names are no answer.
        ...(tie
          ? []
          : [
              () =>
                `${few.length === 1 ? 'one' : whole(few.length)} of ${whole(q.all.length)} ${words} ${few.length === 1 ? 'has' : 'have'} ${share(got, sumOf)} of the ${what}: ${names(few)}`,
            ]),
        () =>
          `${few.length === 1 ? 'one' : whole(few.length)} of ${whole(q.all.length)} ${words} ${few.length === 1 ? 'has' : 'have'} ${share(got, sumOf)} of the ${what}`,
      ],
      nodes: nodes(few.flatMap(partsOf)),
      how:
        `The ${words} with the most ${what} first, until they have half of ${amount(m, sumOf)}. Together they have ${amount(m, got)}, and a capability with two ${words} gives each of them half of its ${lower(m.label)}.` +
        s.notes(t, m),
      columns: [s.head(m), 'Part of the total (%)'],
      rows: few.map((l) => ({ name: l.item.name, values: [cell(l.size), percentOf(l.size, sumOf)] })),
    }
  }
  // Only known values count, because a hole in the data is not a small gap.
  const weakest = (): Draft | undefined => {
    const { rule } = q
    if (!rule || q.all.length < 2) return undefined
    const partOf = (parts: Loads['parts']) => {
      const known = parts.filter((b) => b.weak !== undefined)
      const weak = known.filter((b) => b.weak)
      return { known, weak, part: known.length ? weak.length / known.length : 0 }
    }
    const usual = partOf(q.parts)
    const [worst, next] = q.all
      .map((l) => ({ l, ...partOf(partsOf(l)) }))
      .filter((x) => x.known.length > 4)
      .sort((a, b) => b.part - a.part)
    if (!worst || worst.weak.length < 2 || worst.part <= usual.part * 1.15) return undefined
    if (next && Math.abs(next.part - worst.part) < 1e-9) return undefined
    const is = rule.one === rule.many ? 'a ' + rule.text : 'a ' + rule.one
    // Those without a value are not in the part, so the sentence names the others.
    const lost = worst.known.length < partsOf(worst.l).length ? ' with known values' : ''
    const own = `${percentText(worst.part)} of the capabilities of ${plain(worst.l.item.name)}${lost} have ${is}${rule.one === rule.many ? '' : ' to the target'}`
    return {
      text: [
        () => s.before(`${own}, and ${percentText(usual.part)} of all capabilities`),
        () => s.before(`${own}, and ${percentText(usual.part)} of all`),
        () => s.before(own),
      ],
      nodes: nodes(worst.weak),
      how:
        `${capital(is)} means ${rule.text}. For ${worst.l.item.name}, it is ${whole(worst.weak.length)} of ${whole(worst.known.length)}, and for all, it is ${whole(usual.weak.length)} of ${whole(usual.known.length)}. Only ${words} with 5 or more known ones count.` +
        s.notes(t, ...t.measures('maturity')),
      columns: t.measures('maturity').map((x) => s.head(x)),
      rows: worst.weak.map((b) => ({
        node: b.node,
        values: t.measures('maturity').map((x) => cell(x.of(b.node))),
      })),
    }
  }

  const first = most[0]
  return drafts(t, [
    chosen && one(chosen),
    ...(!first || first === chosen
      ? []
      : [
          q.all.length === 1
            ? {
                text: () => `${names(most)} is the only ${word}, with ${part(first)}`,
                nodes: nodes(partsOf(first)),
                how: each,
                columns,
                rows: loads,
              }
            : most.length === q.all.length
              ? {
                  text: [
                    () =>
                      `${most.length === 2 ? 'both' : 'all ' + whole(most.length)} ${words} have the same load: ${part(first)} each`,
                  ],
                  how: each,
                  columns,
                  rows: loads,
                }
              : {
                  text: [
                    ...(most.length < 4
                      ? [
                          () =>
                            `${names(most)} ${most.length === 1 ? 'has' : 'have'} the most: ${part(first)}${most.length > 1 ? ' each' : ''}${against(first)}`,
                          () =>
                            `${names(most)} ${most.length === 1 ? 'has' : 'have'} the most: ${part(first)}${most.length > 1 ? ' each' : ''}`,
                        ]
                      : []),
                    () =>
                      `${whole(most.length)} of ${whole(q.all.length)} ${words} have the most: ${part(first)} each`,
                  ],
                  nodes: nodes(most.flatMap(partsOf)),
                  // The sentence counts the capabilities of one owner, so the rows are these capabilities.
                  ...(most.length === 1
                    ? {
                        how:
                          `The rows are the ${whole(first.count)} ${first.count === 1 ? s.one : s.many} of ${plain(first.item.name)}. ` +
                          ranked() +
                          how,
                        columns: m && adds(m) ? [s.head(m), 'Number of ' + words] : [],
                        rows: ownRows(first),
                      }
                    : { how: each, columns, rows: loads }),
                },
        ]),
    free.length > 0 && {
      text: [
        ...(free.length < 4 && all > 1
          ? [(name: Names) => s.before(`${nobody} ${name.list(nodes(free))}`)]
          : []),
        ...(freeMoney > 0 && m!.unit
          ? [() => `${nobody} ${f.text}, with ${least}${amount(m!, freeMoney)}`]
          : []),
        () => `${nobody} ${f.text}`,
      ],
      nodes: nodes(free),
      how: `The ${s.many} that no item of ${t.set('units')!.label} has.` + s.notes(t, ...(m ? [m] : [])),
      columns: m && adds(m) ? [s.head(m)] : [],
      rows: free.map((p) => ({ node: p.node, values: m && adds(m) ? [cell(p.money)] : [] })),
    },
    !free.length &&
      q.all.length > 1 && {
        text: [
          ...(taken.length && !shared.length
            ? [
                () =>
                  `each ${s.one} has one ${word}, and ${whole(taken.length)} ${taken.length === 1 ? 'takes' : 'take'} the one of ${taken.length === 1 ? 'its' : 'their'} group`,
                () =>
                  `${s.part(taken.length, all).text} ${taken.length === 1 ? 'takes' : 'take'} the ${word} of ${taken.length === 1 ? 'its' : 'their'} group`,
              ]
            : []),
          () =>
            shared.length === all && all > 1
              ? `each ${s.one} has more than one ${word}`
              : shared.length
                ? `each ${s.one} has ${an(word)}, and ${p.text} ${p.have} more than one`
                : `each ${s.one} has one ${word}`,
          () => `${p.text} ${p.have} more than one ${word}`,
        ],
        nodes: nodes(shared),
        how:
          `The number of items of ${t.set('units')!.label} that each one has.` +
          (taken.length
            ? ` The data gives no ${word} of ${taken.length === 1 ? 'its' : 'their'} own to ${whole(taken.length)} of them, so CapViz takes the one of the group above.`
            : '') +
          s.notes(t),
        columns: ['Number of ' + words],
        rows: [...shared]
          .sort((a, b) => b.owners - a.owners || a.node.index - b.node.index)
          .map((b) => ({ node: b.node, values: [b.owners] })),
      },
    money(),
    weakest(),
  ])
}
const percentText = (v: number) => share(v, 1)

// Stadium -------------------------------------------------------------------------------------------------------

const stadium: Teller = (t) => {
  const mode = String(t.setting('show')) as Mode
  const s = drawn(t)
  const q = queue(t, mode)
  // The picture names the first ones that no equal one follows.
  const lead = (t.scene.findings.find((f) => /^Start with /.test(f.text))?.nodes ?? []).flatMap(
    (id) => q.waiting.find((x) => x.node.id === id) ?? [],
  )
  const uses = (['value', 'target', 'importance', 'cost', 'assessed'] as const).flatMap((key) => {
    const m = t.maybe(key)
    if (!m) return []
    if (mode === 'cost' || mode === 'assessed') return key === mode || key === 'value' ? [m] : []
    if (key === 'cost' || key === 'assessed') return []
    return mode === 'value' && key !== 'value' ? [] : mode === 'gap' && key === 'importance' ? [] : [m]
  })
  const head = capital(q.noun) + (q.unit && mode !== 'need' ? ` (${q.unit})` : '')
  const shown = mode === 'need' || mode === 'gap'
  const columns = [...(shown ? [head] : []), ...uses.map((m) => s.head(m))]
  const rows = (seats: readonly Seat[]) =>
    seats.map((x) => ({
      node: x.node,
      values: [...(shown ? [cell(x.need)] : []), ...uses.map((m) => cell(m.of(x.node)))],
    }))
  const known = q.known.length < q.seats.length ? ' with a known ' + q.noun : ''
  const how =
    (mode === 'need'
      ? `The need is the importance multiplied by the ${t.maybe('target') ? 'gap to the target' : 'distance to the best value'}.`
      : `The order is by ${q.noun}, the ${q.best} first.`) + s.notes(t, ...uses)
  const equal = q.waiting.length ? equals(q, q.waiting[0]) : []
  const bad = q.known.filter((x) => x.bad)
  const b = s.part(bad.length, q.known.length, known)
  // Words for many: "important and more than 1 point below target", or "have a maturity of 2 or less".
  const brief = q.brief.replace(/\u00A0/g, ' ')
  const are = (n: number) =>
    brief.startsWith('with ')
      ? (n === 1 ? 'has ' : 'have ') + brief.slice(5)
      : (n === 1 ? 'is ' : 'are ') + brief
  const rule = `Each of these ${q.many
    .replace(/ and are /, ', and they are ')
    .replace(/^are /, 'is ')
    .replace(/^have /, 'has ')}.`
  const domains = t.atlas.domains.map((d) => ({ d, own: bad.filter((x) => x.node.domain === d) }))
  const most =
    bad.length > 3 && domains.length > 2 && !flat(t) ? top(domains, (x) => x.own.length) : undefined
  // The same rule for the last level that has the values, where the means of the picture hide nothing.
  const keys = {
    need: ['value', 'target', 'importance'],
    gap: ['value', 'target'],
    value: ['value'],
    cost: ['cost'],
    assessed: ['assessed'],
  }
  const level = last(t, ...keys[mode])
  const split = mode === 'cost' && given(t, 'cost')
  const deep = level.drawn || split || mode === 'cost' ? undefined : level
  const below = deep && queue(deep, mode)
  const under = below?.known.filter((x) => x.bad) ?? []
  if (!q.known.length)
    return drafts(t, [
      {
        text: [
          () => `no ${s.one} has a known ${q.noun}, so the model does not say which one comes first`,
          () => `no ${s.one} has a known ${q.noun}`,
        ],
        how: how,
        columns,
        rows: rows(q.seats),
      },
    ])
  // The picture shows who needs us most. What to do first is a choice of a person, and other views help with it.
  const first = (name: Names) => `${name.list(lead.map((x) => x.node))} ${lead.length > 1 ? 'have' : 'has'}`
  return drafts(t, [
    lead.length > 0 && {
      text:
        q.known.length < 2
          ? (name) => `${name(lead[0].node)} is the only one with a known ${q.noun}`
          : [
              ...(known
                ? []
                : [(name: Names) => `${first(name)} the ${q.best} ${q.noun} ${s.among(q.known.length)}`]),
              (name) =>
                `${first(name)} the ${q.best} ${known ? 'known ' : ''}${q.noun}${s.level && ' ' + s.level}`,
            ],
      brief: (name) =>
        lead.length < 2
          ? `${first(name)} the ${q.best} ${known ? 'known ' : ''}${q.noun}${s.level && ' ' + s.level}`
          : `${name(lead[0].node)} and ${whole(lead.length - 1)} more have the ${q.best} ${known ? 'known ' : ''}${q.noun}${s.level && ' ' + s.level}`,
      nodes: lead.map((x) => x.node),
      how,
      columns,
      rows: rows(q.waiting),
    },
    !lead.length &&
      equal.length > 1 && {
        text: [
          () =>
            `${s.part(equal.length, q.known.length, known).text} share the first place: the ${q.best} ${q.noun}, ${q.text(equal[0].need!)}`,
          () =>
            `${s.count(equal.length)} share the first place: the ${q.best} ${known ? 'known ' : ''}${q.noun}`,
        ],
        nodes: equal.map((x) => x.node),
        how,
        columns,
        rows: rows(equal),
      },
    !q.waiting.length && {
      text: () =>
        q.known.length === 1
          ? `no ${s.one} needs us first: the ${q.noun} is ${q.text(0)}`
          : `no ${s.one} needs us first: the ${q.noun} of all${known ? ' with values' : ''} is ${q.text(0)}`,
      how,
      columns,
      rows: rows(q.known),
    },
    q.known.length > 1 && {
      text: [
        // "Where?" is the next question after "how many?", so the sentence names the domain with the most of them.
        ...(most?.all.length === 1 &&
        most.value > 1 &&
        most.value < bad.length &&
        brief.startsWith('important and ')
          ? [
              (name: Names) =>
                s.before(
                  `${bad.length} important ${s.many} are ${brief.slice(14)}, ${whole(most.value)} in ${name(most.all[0].d)}`,
                ),
            ]
          : []),
        () => `${b.text} ${are(bad.length || 1)}`,
        () => s.before(`${list(bad.length, 'capability', 'capabilities')} ${are(bad.length || 1)}`),
      ],
      nodes: bad.map((x) => x.node),
      how: (bad.length ? rule : `The rule: a capability ${q.one}.`) + s.notes(t, ...uses),
      columns,
      rows: rows(bad.length ? bad : q.known),
    },
    deep &&
      under.length > 0 && {
        text: [
          () => `${deep.part(under.length, below!.known.length).text} ${are(under.length)}`,
          () => deep.before(`${list(under.length, 'capability', 'capabilities')} ${are(under.length)}`),
        ],
        nodes: under.map((x) => x.node),
        how: rule + deep.notes(t, ...uses),
        columns,
        rows: under.map((x) => ({
          node: x.node,
          values: [
            ...(shown ? [cell(x.need)] : []),
            ...uses.map((m) => cell(deep.bind(m.measure).of(x.node))),
          ],
        })),
      },
    most?.all.length === 1 &&
      most.value > 1 && {
        text: [
          (name) =>
            most.value === bad.length
              ? `all ${s.count(bad.length)} that ${are(2)} are in ${name(most.all[0].d)}`
              : `${name(most.all[0].d)} has ${whole(most.value)} of the ${s.count(bad.length)} that ${are(2)}`,
        ],
        nodes: most.all[0].own.map((x) => x.node),
        how: rule + s.notes(t, ...uses),
        columns: [capital(s.many)],
        rows: domains
          .filter((x) => x.own.length)
          .sort((x, y) => y.own.length - x.own.length)
          .map((x) => ({ node: x.d, values: [x.own.length] })),
      },
    q.known.length < q.seats.length && {
      text: () => {
        const e = s.part(q.seats.length - q.known.length, q.seats.length)
        return `${e.text} ${e.have} no known ${q.noun}`
      },
      nodes: q.seats.filter((x) => x.need === undefined).map((x) => x.node),
      how: `A value is missing for these.` + s.notes(t),
      columns: ['Missing'],
      rows: q.seats
        .filter((x) => x.need === undefined)
        .map((x) => ({ node: x.node, values: [x.missing.join(', ')] })),
    },
  ])
}

// Jigsaw --------------------------------------------------------------------------------------------------------

const jigsaw: Teller = (t) => {
  const { facts, bare, absent } = kindsOf(t)
  // The holes are those of the lowest level, also when the picture shows a higher one.
  const s = at(t, t.atlas.levels.length)
  const all = allLowest(t)
  const total = all.length
  const opened = t.atlas.options.focus !== undefined
  const who = opened ? 'this part' : 'the model'
  if (bare)
    return drafts(t, [
      {
        text: () =>
          `${who} has only the ${total === 1 ? 'name of its only capability' : `names of its ${s.count(total)}`}`,
        how: 'No capability has a value, an owner, a system or a link.',
        rows: all.map((node) => ({ node, values: [] })),
      },
    ])
  const chosen = facts.find((f) => f.id === t.setting('fact'))
  const wanted = chosen ? [chosen] : facts
  const good = complete(t, wanted)
  const wanting = all.filter((l) => !good.has(l))
  const lost = facts.map((fact) => ({ fact, nodes: missing(t, fact) }))
  const parts = 1 - mean(lost.map((x) => x.nodes.length)) / total
  const every =
    facts.length === 1
      ? article(facts[0].noun)
      : `${facts.length === 2 ? 'both' : 'all ' + facts.length} kinds of facts`
  const holes = (l: Node) => wanted.filter((f) => !f.known.has(l))
  const kinds = facts.map((f) => f.noun).join(', ')
  const how = `The kinds of facts are: ${kinds}. A fact of a group is not a fact of the capabilities in it, but they have its owner and its systems.`
  const missed = (list: readonly Node[]) =>
    [...list]
      .sort((x, y) => holes(y).length - holes(x).length)
      .map((node) => ({
        node,
        values: [
          holes(node)
            .map((f) => f.noun)
            .join(', '),
        ],
      }))
  const hole = ({ fact, nodes }: { fact: Fact; nodes: readonly Node[] }): Draft | false => {
    const p = s.part(nodes.length, total)
    const be =
      fact.icon === 'links' || fact.icon === 'systems' ? ' For some of them, that can be right.' : ''
    return (
      nodes.length > 0 && {
        text: [
          ...(nodes.length < 4 && total > nodes.length
            ? [
                (name: Names) =>
                  s.before(
                    `only ${name.list(nodes)} ${nodes.length === 1 ? 'has' : 'have'} no ${fact.noun}`,
                  ),
              ]
            : []),
          () =>
            nodes.length === total && total > 1
              ? `none of the ${s.count(total)} has ${article(fact.noun)}`
              : `${p.text} ${p.have} no ${fact.noun}`,
        ],
        nodes,
        how: `The model has no ${fact.noun} for these.${be}`,
        rows: nodes.map((node) => ({ node, values: [] })),
      }
    )
  }
  const g = s.part(good.size, total)
  const m = t.maybe('importance')
  const important = (): Draft | false => {
    if (!m || chosen?.id === m.id || facts.length < 2) return false
    const { full } = t.atlas
    const line = highFrom(m)
    const value = (l: Node) => full.number(m.measure, l) ?? -Infinity
    const high = all.filter((l) => value(l) >= line)
    const open = wanting.filter((l) => value(l) >= line)
    if (!open.length) return false
    const least = `${lower(m.label)} of ${amount(m, line)} or more`
    const p = s.part(open.length, high.length, ` with ${a(least)}`)
    const end = chosen ? `${p.have} no ${chosen.noun}` : `${p.are} not complete`
    const level = s.level && ' ' + s.level
    const short = partOf(open.length, high.length, [
      'important capability' + level,
      'important capabilities' + level,
    ])
    return {
      text: [() => `${p.text} ${end}`, () => `${short} ${end}`],
      nodes: open,
      how:
        `Important means ${a(least)}. A capability is complete when the model has all these kinds of facts for it: ${wanted.map((f) => f.noun).join(', ')}.` +
        s.notes(t, m),
      columns: ['Missing', s.head(m)],
      rows: [...open]
        .sort((x, y) => value(y) - value(x) || holes(y).length - holes(x).length)
        .map((node) => ({
          node,
          values: [
            holes(node)
              .map((f) => f.noun)
              .join(', '),
            cell(value(node)),
          ],
        })),
    }
  }
  const kindsGone: Draft | false = !chosen &&
    absent.length > 0 && {
      text: () =>
        `no capability has ${absent
          .map(article)
          .join(', ')
          .replace(/, ([^,]*)$/, ' or $1')}`,
      how: 'Most views need these kinds of facts, and the model does not use them.',
    }
  if (!wanting.length)
    return drafts(t, [
      {
        text: chosen
          ? () =>
              `${total === 1 ? `the only ${s.one}` : `each of the ${s.count(total)}`} has ${article(chosen.noun)}`
          : [
              () =>
                `${total === 1 ? `the only ${s.one}` : `each of the ${s.count(total)}`} has ${every}${absent.length ? ' that the model uses' : ''}`,
              () => `${total === 1 ? `the only ${s.one}` : `each of the ${s.count(total)}`} has ${every}`,
            ],
        how,
      },
      kindsGone,
    ])
  const only = chosen ?? (facts.length === 1 ? facts[0] : undefined)
  if (only) return drafts(t, [hole({ fact: only, nodes: missing(t, only) }), important(), kindsGone])
  const worst = top(lost, (x) => x.nodes.length)
  const knows = `the model knows ${percent(parts)} of ${opened ? 'the' : 'its'} facts`
  return drafts(t, [
    {
      text: [
        () => `${knows}, and ${g.text} ${g.have} ${every}`,
        () => `${knows}, and ${g.text} ${g.have} ${every.replace(/ of facts$/, '')}`,
        () => `${knows}, and ${good.size ? s.count(good.size) : 'no ' + s.one} ${g.have} ${every}`,
        () => knows,
      ],
      whole: false,
      nodes: wanting,
      how: `${how} There are ${whole(facts.length)} kinds for ${s.count(total)}, so ${whole(facts.length * total)} facts. ${whole(sum(lost.map((x) => x.nodes.length)))} of them are missing.`,
      columns: ['Missing'],
      rows: missed(wanting),
    },
    hole(worst.all[0]),
    kindsGone,
    important(),
    // In a large model, the first sentence has no room for it.
    s.level !== '' && {
      text: () => `${g.text} ${g.have} ${every}`,
      nodes: [...good],
      how,
      columns: ['Missing'],
      rows: missed(wanting),
    },
  ])
}

/** The headlines of the new views of the families `overview` and `quality`, by the id of the view. */
export const newA: Readonly<Record<string, Teller>> = { tenants, jugglers, stadium, jigsaw }
