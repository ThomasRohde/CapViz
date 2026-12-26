import {
  floorOf,
  hang,
  isKnown,
  isWhole,
  nounOf,
  repairsOf,
  same,
  tally,
  yardOf,
} from '../../views/chains-model.js'
import type { Chain, Part as Hook } from '../../views/chains-model.js'
import { percent } from '../../views/chains-scene.js'
import { degrees, isOut, tiesOf } from '../../views/freight-trains.js'
import { lower } from '../../views/parts.js'
import { sum } from '../../scene/geometry.js'
import { digitsFor, never, placeAt, readSeason, write } from '../../views/regatta-course.js'
import type { Boat, Part as Sailor } from '../../views/regatta-course.js'
import type { Node } from '../../model/types.js'
import { count, decimal } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import { say } from '../tell.js'
import type { Teller } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'
import {
  aLink,
  combinedNote,
  counting,
  fit,
  less,
  links,
  ready,
  rowOf,
  shareOf,
  told,
  tops,
} from './help-b.js'
import {
  capital,
  leafNoun,
  listed,
  lowestNoun,
  nameOf,
  namesOf,
  one,
  openedOf,
  part,
  partOf,
  rowName,
  topNoun,
} from './words.js'

const quote = (name: string) => '“' + name.replace(/[“”]/g, '"') + '”'
const unitOf = (m: Bound) => m.label + (m.unit ? ` (${m.unit})` : '')

/** Which goal breaks first. The view hangs the chains, and the same functions give the numbers here. */
const chains: Teller = (t) => {
  const { atlas } = t
  const set = atlas.sets.get(String(t.setting('loads'))) ?? t.set('goals')
  if (!set) return []
  const yard = yardOf(t, set)
  const plan = atlas.memo('chains repairs ' + set.id + JSON.stringify(t.encoding), () => repairsOf(yard))
  const steps = Math.min(plan.length, Number(t.setting('repairs') ?? 0) || 0)
  const done = new Set(plan.slice(0, steps).map((r) => r.part.id))
  const list = hang(yard, done)
  if (!list.length) return []
  const noun = nounOf(set)
  const some = (n: number) => tally(n, noun)
  const kinds = [noun, some(2).slice(2)] as const
  const maturity = t.measure('maturity'),
    target = t.maybe('target')
  const label = lower(maturity.label)
  const after = steps ? `after ${count(steps, 'repair')}, ` : ''
  const text = (words: string) => told(t, after + words)
  const plain = (words: string) => told(t, words)
  /** `Repair Name screening`, or `Next, repair Name screening` when others are done. */
  const repair = steps ? 'next, repair' : 'repair'
  const name = (p: Hook) => nameOf(atlas, p.own)
  const names = (list: readonly Hook[]) =>
    listed(
      namesOf(
        atlas,
        list.map((p) => p.own),
      ),
    )
  const value = (v: number) => maturity.text(v)
  /** `maturity 1.9 and target 3.5` */
  const values = (v: number, aim: number | undefined) =>
    aim === undefined
      ? `${label} ${value(v)} of ${value(maturity.high)}`
      : `${label} ${value(v)} and target ${value(aim)}`
  // A link without a target cannot show that it is far enough, so it is a part of the scale, as in the picture.
  const parts = new Map(list.flatMap((k) => k.links).map((p) => [p.id, p]))
  const bare = !target
    ? 0
    : [...parts.values()].filter((p) => p.value !== undefined && p.target === undefined).length
  const rule =
    ` The strength of a capability is its ${label} divided by ${target ? 'its ' + lower(target.label) : 'the top of the scale'}, and never more than 100%. A ${noun} is as strong as the weakest capability that it needs.` +
    (bare
      ? ` ${count(bare, 'capability', 'capabilities')} ${one(bare, 'has', 'have')} no ${lower(target!.label)}, so ${one(bare, 'its', 'their')} strength is a part of the top of the scale, ${value(maturity.high)}.`
      : '') +
    (steps ? ` The first ${count(steps, 'repair')} of the plan ${one(steps, 'is', 'are')} done.` : '')
  const nodes = (list: readonly Hook[]) => [...new Set(list.map((p) => p.node))]
  const columns = [
    'Strength (%)',
    'Weakest capability',
    unitOf(maturity),
    ...(target ? [unitOf(target)] : []),
  ]
  const hundred = (v: number | undefined) =>
    v === undefined ? undefined : Math.round(1000 * Math.min(1, v)) / 10
  const chainRow = (k: Chain): ProofRow => ({
    name: k.item.name,
    values: [
      hundred(k.strength),
      k.weak.map((p) => rowName(atlas, p.own)).join('; ') || undefined,
      k.weak[0]?.value,
      ...(target ? [k.weak[0]?.target] : []),
    ],
  })
  const partRow = (p: Hook, ...more: ProofRow['values']): ProofRow => ({
    id: p.own.id,
    name: rowName(atlas, p.own),
    values: [...more, p.value, ...(target ? [p.target] : [])],
  })
  const partColumns = [unitOf(maturity), ...(target ? [unitOf(target)] : [])]
  const out: Headline[] = []

  const known = list.filter((k) => k.strength !== undefined)
  const floor = floorOf(list)
  const first = known.filter((k) => same(k.strength!, floor))
  const weak = [...new Map(first.flatMap((k) => k.weak).map((p) => [p.id, p])).values()]
  const answer = (sentence: string, marked: readonly Hook[]) =>
    out.push(
      say(
        sentence,
        nodes(marked),
        `Each row is one ${noun}, the weakest one first.${rule}`,
        columns,
        list.map(chainRow),
      ),
    )
  if (!known.length) {
    answer(
      fit(
        text(`no capability of these ${kinds[1]} has a ${label}, so nobody knows the weakest one`),
        text(`the ${kinds[1]} name no capability with a ${label}`),
      ),
      [],
    )
    return out
  }
  if (isWhole(floor))
    answer(
      isKnown(list)
        ? fit(
            text(
              `${list.length === 1 ? quote(list[0].item.name) : `each of the ${some(list.length)}`} holds: no capability that it needs is below its target`,
            ),
            text(`each ${noun} holds: no capability that it needs is below its target`),
          )
        : text(`no capability with a value is below its target, but some have no ${label}`),
      [],
    )
  else if (first.length === 1) {
    const [k] = first
    const [p] = weak
    const starts = list.length === 1 ? 'is weakest at' : 'breaks first, at'
    answer(
      weak.length === 1
        ? fit(
            text(`${quote(k.item.name)} ${starts} ${name(p)}: ${values(p.value!, p.target)}`),
            text(`${quote(k.item.name)} ${starts} ${name(p)}`),
          )
        : fit(
            text(`${quote(k.item.name)} ${starts} ${names(weak)}, which are equally weak`),
            less(
              text(`${quote(k.item.name)} ${starts} ${count(weak.length, 'capability', 'capabilities')}`),
            ),
          ),
      weak,
    )
  } else
    answer(
      weak.length === 1
        ? fit(
            text(
              `${part(first.length, list.length, kinds)} break first at one capability: ${name(weak[0])}, with ${values(weak[0].value!, weak[0].target)}`,
            ),
            text(
              `${part(first.length, list.length, kinds)} break first at one capability: ${name(weak[0])}`,
            ),
          )
        : fit(
            text(`${part(first.length, list.length, kinds)} break first, at ${names(weak)}`),
            text(
              `${part(first.length, list.length, kinds)} break first, with ${percent(floor)} of their full strength`,
            ),
          ),
      weak,
    )

  // The next repair of the plan, and what it does for the goals that have only this one weakest link.
  const next = plan[steps]
  if (next) {
    const { part: p } = next
    const later = new Map(hang(yard, new Set([...done, p.id])).map((k) => [k.item, k]))
    const helped = list.filter((k) => k.weak.length === 1 && k.weak[0].id === p.id)
    const rows = helped.map((k): ProofRow => {
      const then = later.get(k.item)!
      return {
        name: k.item.name,
        values: [
          hundred(k.strength),
          hundred(then.strength),
          then.weak.map((x) => rowName(atlas, x.own)).join('; ') || undefined,
        ],
      }
    })
    const heads = ['Strength now (%)', 'Strength after the repair (%)', 'Weakest capability after it']
    const how = `Each row is a ${noun} that becomes stronger when ${name(p)} reaches ${target ? 'its target' : 'the top of the scale'}.${rule}`
    if (helped.length > 1) {
      const least = Math.min(...helped.map((k) => Math.min(1, later.get(k.item)!.strength!)))
      out.push(
        say(
          fit(
            plain(
              `${repair} ${name(p)}, and ${some(helped.length)} become stronger: from ${percent(p.strength!)} to ${percent(least)}${isWhole(least) ? '' : ' or more'}`,
            ),
            plain(`${repair} ${name(p)}, and ${some(helped.length)} become stronger`),
          ),
          nodes([p]),
          how,
          heads,
          rows,
        ),
      )
    } else if (helped.length === 1) {
      const [k] = helped
      const then = later.get(k.item)!
      const goal = quote(k.item.name)
      const [second] = then.weak
      const close = !isWhole(then.strength!) && then.strength! - p.strength! < 0.05
      out.push(
        say(
          isWhole(then.strength!)
            ? fit(
                plain(
                  `${repair} ${name(p)}, and ${goal} ${isKnown([then]) ? 'holds' : 'has no other link that is known to be weak'}`,
                ),
                plain(`${repair} ${name(p)}, and one ${noun} has no known weak link left`),
              )
            : close
              ? fit(
                  plain(
                    `one repair is not enough for ${goal}: behind ${name(p)}, ${name(second)} is almost as weak`,
                  ),
                  plain(
                    `one repair is not enough: behind ${name(p)} (${percent(p.strength!)}) comes ${name(second)} (${percent(then.strength!)})`,
                  ),
                  less(plain(`one repair is not enough for ${goal}`)),
                )
              : fit(
                  plain(
                    `${repair} ${name(p)}, and ${goal} goes from ${percent(p.strength!)} to ${percent(then.strength!)} of its strength`,
                  ),
                  plain(
                    `${repair} ${name(p)}, and one ${noun} goes from ${percent(p.strength!)} to ${percent(then.strength!)}`,
                  ),
                ),
          nodes(isWhole(then.strength!) ? [p] : [p, second]),
          how,
          heads,
          rows,
        ),
      )
    } else {
      const goal = list.find((k) => k.weak.some((x) => x.id === p.id))
      if (goal)
        out.push(
          say(
            fit(
              plain(
                `one repair does not help ${quote(goal.item.name)}: ${count(goal.weak.length, 'capability', 'capabilities')} are equally weak`,
              ),
              plain(
                `one repair is not enough: ${count(goal.weak.length, 'capability', 'capabilities')} are equally weak`,
              ),
            ),
            nodes(goal.weak),
            `The rows are the weakest capabilities of ${quote(goal.item.name)}. All of them have ${percent(goal.strength!)} of their full strength.${rule}`,
            partColumns,
            goal.weak.map((x) => partRow(x)),
          ),
        )
    }
  }

  const hooks = [...new Set(yard.items.flatMap((i) => i.parts))]
  // A capability can be a mean of its parts, and a mean hides the weakest one.
  const inner = hooks
    .filter((p) => p.inner && !done.has(p.id))
    .sort((a, b) => a.inner!.strength - b.inner!.strength || b.uses - a.uses)
  if (inner.length && inner[0].inner!.strength <= floor - 0.01) {
    const [p] = inner
    const { node, value: v, target: aim } = p.inner!
    out.push(
      say(
        fit(
          plain(`${name(p)} hides a weaker part: ${nameOf(atlas, node)}, with ${values(v, aim)}`),
          plain(`${name(p)} hides a weaker part: ${nameOf(atlas, node)}`),
          less(plain(`a mean hides a weaker part: ${nameOf(atlas, node)}, with ${values(v, aim)}`)),
        ),
        nodes([p]),
        `Each row is a capability that a ${noun} needs, with its weakest part. Its own ${label} is a mean of its parts.${rule}`,
        [
          'Weakest part',
          `${unitOf(maturity)} of the part`,
          ...(target ? [`${unitOf(target)} of the part`] : []),
          ...partColumns,
        ],
        inner.map((x) =>
          partRow(x, rowName(atlas, x.inner!.node), x.inner!.value, ...(target ? [x.inner!.target] : [])),
        ),
      ),
    )
  }
  const dark = hooks.filter((p) => p.strength === undefined)
  if (dark.length)
    out.push(
      say(
        fit(
          plain(
            `${dark.length < 3 ? names(dark) : count(dark.length, 'capability', 'capabilities')} ${one(dark.length, 'has', 'have')} no ${label}, so ${one(dark.length, 'it', 'they')} can be weaker than the picture shows`,
          ),
          plain(
            `${count(dark.length, 'capability', 'capabilities')} that a ${noun} needs ${one(dark.length, 'has', 'have')} no ${label} in the model`,
          ),
        ),
        nodes(dark),
        `The rows are capabilities that a ${noun} needs, without a ${label}${target ? ' or a target' : ''}.${rule}`,
        ['Used by'],
        dark.map((p) => ({
          id: p.own.id,
          name: rowName(atlas, p.own),
          values: [
            list
              .filter((k) => k.links.some((l) => l.id === p.id))
              .map((k) => k.item.name)
              .join('; '),
          ],
        })),
      ),
    )
  if (yard.empty.length)
    out.push(
      say(
        plain(
          `${some(yard.empty.length)} ${one(yard.empty.length, 'has', 'have')} no capability in the model`,
        ),
        [],
        `The rows are the ${kinds[1]} that name no capability, so nobody can say how strong they are.`,
        [],
        yard.empty.map((i) => ({ name: i.name, values: [] })),
      ),
    )
  const left = plan.slice(steps)
  const last = left[left.length - 1]
  if (left.length > 1 && percent(floor) !== percent(last.floor))
    out.push(
      say(
        plain(
          `${left.length} ${steps ? 'more ' : ''}repairs lift the ${dark.length ? 'known ' : ''}strength of the weakest ${noun} from ${percent(floor)} to ${percent(last.floor)}`,
        ),
        nodes(left.map((r) => r.part)),
        `The rows are the repairs in their order. A repair brings a capability to ${target ? 'its target' + (bare ? ', or to the top of the scale when it has none' : '') : 'the top of the scale'}. The next one is always the weakest capability that helps most ${kinds[1]}.${rule}`,
        ['Weakest strength after it (%)', ...partColumns],
        left.map((r) => partRow(r.part, hundred(r.floor))),
      ),
    )
  const often = tops(hooks, (p) => p.uses)
  if (often.most > 1 && often.all.length === 1)
    out.push(
      say(
        plain(
          often.most === list.length
            ? `${list.length === 2 ? 'both' : 'all'} ${list.length === 2 ? kinds[1] : some(list.length)} need ${name(often.all[0])}`
            : `${some(often.most)} need ${name(often.all[0])}, more than any other capability`,
        ),
        nodes(often.all),
        `Each row is a capability, with the number of ${kinds[1]} that need it.${rule}`,
        [`Number of ${kinds[1]}`, ...partColumns],
        [...hooks].sort((a, b) => b.uses - a.uses).map((p) => partRow(p, p.uses)),
      ),
    )
  return out
}

/** Who needs whom. The numbers are the wagons of the picture: each need between two capabilities counts once. */
const freight: Teller = (t) => {
  const { atlas } = t
  const { leaves } = atlas
  const ties = tiesOf(t)
  const { needs, needed } = degrees(ties.list)
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf)
  const open = openedOf(atlas)
  const text = (words: string, named = true) => told(t, words, named)
  const others = (n: number) => count(n, 'other')
  const note =
    ` ${aLink}` +
    combinedNote(t, 'One of them needs another one when a part of it does, and this counts once.')
  if (!ties.list.length)
    return leaves.length > 1
      ? [
          say(
            text(`no ${leaf[0]} here has a link to another one`, false),
            [],
            `The rows have no link in the model.${note}`,
            [],
            leaves.map((l) => rowOf(atlas, l)),
          ),
        ]
      : []
  const supply = new Map<Node, string[]>(),
    use = new Map<Node, string[]>()
  const put = (map: Map<Node, string[]>, key: Node, name: string) =>
    map.set(key, [...(map.get(key) ?? []), name])
  const said = (x: (typeof ties.list)[number]['from']) => (isOut(x) ? x.short : rowName(atlas, x))
  for (const { from, to } of ties.list) {
    if (!isOut(from)) put(supply, from, said(to))
    if (!isOut(to)) put(use, to, said(from))
  }
  const out: Headline[] = []
  const hub = t.scene.params.find((p) => p.key === 'capability')?.default
  const lit = atlas.find(String(t.setting('capability')))?.leaves[0]
  if (lit && hub !== undefined && String(t.setting('capability')) !== String(hub)) {
    const [a, b] = [needs(lit), needed(lit)]
    out.push(
      say(
        fit(
          text(
            `${nameOf(atlas, lit)} needs ${a ? others(a) : 'no other one'}, and ${b ? `${others(b)} ${one(b, 'needs', 'need')} it` : 'no other one needs it'}`,
          ),
        ),
        [lit],
        `Each row is one of the others.${note}`,
        ['Direction'],
        [
          ...(use.get(lit) ?? []).map((name) => ({ name, values: [`${rowName(atlas, lit)} needs it`] })),
          ...(supply.get(lit) ?? []).map((name) => ({ name, values: [`needs ${rowName(atlas, lit)}`] })),
        ],
      ),
    )
  }
  const table = (of: (n: Node) => number, names: Map<Node, string[]>) =>
    [...leaves]
      .filter((l) => of(l) > 0)
      .sort((a, b) => of(b) - of(a))
      .map((l) => rowOf(atlas, l, of(l), (names.get(l) ?? []).join('; ')))
  const first = tops(leaves, needed)
  if (first.most > 0) {
    const names = namesOf(atlas, first.all)
    const n = first.all.length
    const who = open ? others(first.most) : part(first.most, leaves.length, leaf)
    const verb = one(first.most, 'needs', 'need')
    out.push(
      say(
        n === leaves.length
          ? n === 1
            ? text(`${names[0]} is needed by ${others(first.most)}`)
            : text(
                `${n === 2 ? `each of the two ${leaf[1]}` : `each of the ${capabilities(n)}`} is needed by ${others(first.most)}`,
                false,
              )
          : n === 1
            ? fit(
                text(`${who} ${verb} ${names[0]}, more than any other one`),
                text(`${who} ${verb} ${names[0]}, the most of all`),
                less(text(`${who} ${verb} ${names[0]}`)),
              )
            : fit(
                ...(n < 4
                  ? [text(`${listed(names)} are needed the most: by ${others(first.most)} each`)]
                  : []),
                less(text(`${capabilities(n)} are needed the most: by ${others(first.most)} each`)),
              ),
        first.all,
        `Each row is a ${leaf[0]}, with the number and the names of the others that need it.${note}`,
        ['Others that need it', 'Names'],
        table(needed, supply),
      ),
    )
  }
  const most = tops(leaves, needs)
  if (most.most > 1 && most.all.length < leaves.length) {
    const names = namesOf(atlas, most.all)
    const n = most.all.length
    out.push(
      say(
        n === 1
          ? text(`${names[0]} needs the most: ${others(most.most)}`)
          : fit(
              ...(n < 4 ? [text(`${listed(names)} need the most: ${others(most.most)} each`)] : []),
              less(text(`${capabilities(n)} need the most: ${others(most.most)} each`)),
            ),
        most.all,
        `Each row is a ${leaf[0]}, with the number and the names of the others that it needs.${note}`,
        ['Others that it needs', 'Names'],
        table(needs, use),
      ),
    )
  }
  const pairs = ties.list.flatMap(({ from, to, both }): [Node, Node][] =>
    both && !isOut(from) && !isOut(to) && from.index < to.index ? [[from, to]] : [],
  )
  if (ties.list.length > 1)
    out.push(
      say(
        pairs.length === 1
          ? fit(
              text(`${listed(namesOf(atlas, pairs[0]))} need each other, and no other two do`),
              text(`${listed(namesOf(atlas, pairs[0]))} need each other`),
            )
          : pairs.length
            ? text(`${decimal(pairs.length)} pairs of ${leaf[1]} need each other`)
            : text(`no two ${leaf[1]} need each other`, false),
        [...new Set(pairs.flat())],
        `${pairs.length ? 'Each row is a pair in which each one needs the other.' : 'Between two of them, the need goes in one direction only.'}${note}`,
        [],
        pairs.map(([a, b]) => ({ name: `${rowName(atlas, a)} and ${rowName(atlas, b)}`, values: [] })),
      ),
    )
  const away = ties.list.filter((x) => isOut(x.from) || isOut(x.to))
  const alone = leaves.filter((l) => !needs(l) && !needed(l))
  if (away.length) {
    const times = new Map<string, number>()
    for (const { from, to } of away) {
      const name = said(isOut(from) ? from : to)
      times.set(name, (times.get(name) ?? 0) + 1)
    }
    out.push(
      say(
        text(
          `${part(away.length, ties.list.length, ['dependency', 'dependencies'])} ${one(away.length, 'is', 'are')} with another part of the model`,
        ),
        [],
        `Each row is outside the part, with the number of dependencies between the two.${note}`,
        ['Dependencies'],
        [...times].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, values: [n] })),
      ),
    )
  } else if (alone.length)
    out.push(
      say(
        fit(
          ...(alone.length < 4
            ? [
                text(
                  `${listed(namesOf(atlas, alone))} ${one(alone.length, 'needs', 'need')} nothing, and nobody needs ${one(alone.length, 'it', 'them')}`,
                ),
              ]
            : []),
          text(
            `${capabilities(alone.length)} ${one(alone.length, 'needs', 'need')} nothing, and nobody needs ${one(alone.length, 'it', 'them')}`,
          ),
        ),
        alone,
        `The rows have no link to another ${leaf[0]}.${note}`,
        [],
        alone.map((l) => rowOf(atlas, l)),
      ),
    )
  else if (t.combined && ties.inside)
    out.push(
      say(
        text(
          `${decimal(ties.inside)} of the ${links(ties.between + ties.inside)} ${one(ties.inside, 'stays', 'stay')} inside one ${leaf[0]}`,
        ),
        [],
        `The other ${links(ties.between)} go from one of them to another one, and make ${count(ties.list.length, 'dependency', 'dependencies')}.${note}`,
        ['Links to and from it'],
        [...leaves]
          .sort((a, b) => (ties.links.get(b) ?? 0) - (ties.links.get(a) ?? 0))
          .map((l) => rowOf(atlas, l, ties.links.get(l) ?? 0)),
      ),
    )
  return out
}

/** How the projects bring the capabilities to the target. The view reads the season, and the numbers are from it. */
const regatta: Teller = (t) => {
  const { atlas } = t
  const season = readSeason(t)
  const { fleet, parts, boats, digits } = season
  const maturity = t.measure('maturity'),
    target = t.measure('target')
  const label = lower(maturity.label)
  const lowest = lowestNoun(atlas),
    capabilities = counting(lowest)
  const text = (words: string, named = false) => told(t, words, named)
  const both = parts.filter((p) => p.now !== undefined && p.goal !== undefined)
  const gaps = both.filter((p) => p.gap > 0)
  if (fleet.now === undefined || fleet.goal === undefined)
    return [
      say(
        text(`no capability has a ${label} and a ${lower(target.label)}, so nobody knows its gap`),
        [],
        `The rows are the ${capabilities(parts.length)} of the picture.`,
        [unitOf(maturity), unitOf(target)],
        parts.map((p) => rowOf(atlas, p.node, p.now, p.goal)),
      ),
    ]
  const value = (v: number) => target.text(v).replace(decimal(v), write(v, digits))
  const round = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 100) / 100)
  const seen = (list: readonly Sailor[]) => {
    const own = new Set(list)
    return boats.filter((b) => b.parts.some((p) => own.has(p))).map((b) => b.node)
  }
  const missing = parts.length - both.length
  // A gap can be there also when one of its values is missing.
  const known = missing ? 'known ' : ''
  const rule =
    ` A gap is ${lower(target.label)} minus ${label}, when it is above 0. The projects of a capability close its gap in equal parts.` +
    (missing
      ? ` ${capabilities(missing)} without one of the values ${one(missing, 'does', 'do')} not count.`
      : '')
  const combined = combinedNote(t)
  const now = value(fleet.now),
    goal = value(fleet.goal)
  const columns = [unitOf(maturity), 'After the projects', unitOf(target)]
  const boatRows = (at: number) => {
    const gain = (b: Boat) => (b.now === undefined ? 0 : (placeAt(b, at) ?? b.now) - b.now)
    return [...boats]
      .filter((b) => b.now !== undefined)
      .sort((a, b) => gain(b) - gain(a))
      .map((b) => rowOf(atlas, b.node, round(b.now), round(placeAt(b, at)), round(b.goal)))
  }
  const out: Headline[] = []

  const chosen = season.items.find((i) => i.id === t.setting('project'))
  if (chosen) {
    const own = gaps.filter((p) => p.legs.some((l) => l.item === chosen))
    const all = gaps.reduce((a, p) => a + p.gap, 0)
    const closes = own.reduce((a, p) => a + p.gap / p.legs.length, 0)
    const name = quote(chosen.name)
    const when = chosen.end === undefined ? '' : `, and ends in ${season.name(chosen.end, true)}`
    out.push(
      say(
        fit(
          text(`${name} closes ${shareOf(closes, all)} of the full ${known}gap to the target${when}`),
          text(`${name} closes ${shareOf(closes, all)} of the full ${known}gap to the target`),
          text(`one project closes ${shareOf(closes, all)} of the full ${known}gap to the target`),
        ),
        seen(own),
        `The rows are the ${capabilities(own.length)} with a gap that this project moves.${rule}`,
        ['Gap', 'Projects for it'],
        [...own]
          .sort((a, b) => b.gap - a.gap)
          .map((p) => rowOf(atlas, p.node, round(p.gap), p.legs.length)),
      ),
    )
  }

  const step = Math.round(Number(t.setting('month') ?? 0)) || 0
  const moment = season.moments[step]
  // The mean of all known values can be another number. Then the sentence says of how many this one is.
  const mean = (list: (number | undefined)[]) => {
    const own = list.filter((v) => v !== undefined)
    return value(sum(own) / own.length)
  }
  const plain = mean(parts.map((p) => p.now)) === now
  const usual = `the mean ${known}${label}`
  const what =
    plain && mean(parts.map((p) => p.goal)) === goal
      ? usual
      : `the mean ${label} of ${capabilities(both.length)}`
  if (step > 0 && moment) {
    const then = value(placeAt(fleet, moment.time)!)
    const when = /^After/.test(moment.label) ? lower(moment.label) : 'in ' + moment.label
    out.push(
      say(
        fit(
          text(
            then === now
              ? `${when}, ${what} is still ${now}, and the target is ${goal}`
              : `${when}, ${what} is ${then}. Now it is ${now}, and the target is ${goal}`,
          ),
          text(`${when}, ${what} is ${then}, and now it is ${now}`),
        ),
        boats.filter((b) => b.parts.some((p) => p.legs.length)).map((b) => b.node),
        `Each row is a capability, with its place at that time, the longest way first. The target is the mean of all targets.${rule}${combined}`,
        [unitOf(maturity), capital(when), unitOf(target)],
        boatRows(moment.time),
      ),
    )
  } else if (!gaps.length)
    out.push(
      say(
        text(
          `${part(both.length, both.length, lowest)}${missing ? ' with both values' : ''} ${one(both.length, 'is', 'are')} at the target or above it`,
        ),
        [],
        `Each row has both values, and no gap.${rule}${combined}`,
        columns,
        boatRows(never),
      ),
    )
  else if (season.last === undefined)
    out.push(
      say(
        fit(
          text(
            `${season.planned ? 'no project is on the way to a target' : 'the model has no projects'}: ${what} is ${now}, and the target is ${goal}`,
          ),
          text(`${what} is ${now}, the target is ${goal}, and no project works on it`),
        ),
        seen(gaps),
        `Each row is a capability with its values. The target is the mean of all targets.${rule}${combined}`,
        columns,
        boatRows(never),
      ),
    )
  else {
    const then = value(placeAt(fleet, never)!)
    const end = season.last === never ? 'after all projects' : `by ${season.name(season.last, true)}`
    out.push(
      say(
        fit(
          text(`the projects bring ${what} from ${now} to ${then} ${end}. The target is ${goal}`),
          text(`the projects bring ${plain ? usual : what} from ${now} to ${then} ${end}`),
          text(`the projects bring ${what} from ${now} to ${then}`),
        ),
        boats.filter((b) => b.parts.some((p) => p.legs.length)).map((b) => b.node),
        `Each row is a capability of the picture, the longest way first. The target is the mean of all targets.${rule}${combined}`,
        columns,
        boatRows(never),
      ),
    )
  }

  // Those with a project that is over have their own sentence. They are not without a project.
  const alone = gaps.filter((p) => !p.legs.length && !p.over.length)
  const after = gaps.some((p) => !p.legs.length && p.over.length)
  if (season.planned && gaps.length && (alone.length || !after)) {
    const weight = t.maybe('importance')?.measure
    const need = (p: Sailor) => p.gap * (weight ? (atlas.full.number(weight, p.node) ?? 0) : 1)
    const n = alone.length
    const share = shareOf(sum(alone.map((p) => p.gap)), sum(gaps.map((p) => p.gap)))
    const heads = ['Gap', unitOf(maturity), unitOf(target)]
    const base = `${n < gaps.length ? partOf(n, gaps.length, lowest) : part(n, n, lowest)} with a ${known}gap ${one(n, 'has', 'have')} no project`
    out.push(
      n
        ? say(
            fit(
              ...(n < gaps.length ? [text(`${base}: ${share} of the full ${known}gap`)] : []),
              text(base),
            ),
            seen(alone),
            `The rows are the ${capabilities(n)} with a gap and without a project${weight ? ', the most important gap first' : ', the largest gap first'}.${rule}`,
            heads,
            [...alone]
              .sort((a, b) => need(b) - need(a))
              .map((p) => rowOf(atlas, p.node, round(p.gap), p.now, p.goal)),
          )
        : say(
            text(`each capability with a ${known}gap has a project that moves it`),
            seen(gaps),
            `The rows are the ${capabilities(gaps.length)} with a gap.${rule}`,
            [...heads, 'Projects'],
            [...gaps]
              .sort((a, b) => b.gap - a.gap)
              .map((p) => rowOf(atlas, p.node, round(p.gap), p.now, p.goal, p.legs.length)),
          ),
    )
  }

  if (season.history) {
    const change = (p: Sailor) => p.now! - p.before!
    const old = parts.filter((p) => p.now !== undefined && p.before !== undefined)
    const up = old.filter((p) => change(p) > 1e-9),
      down = old.filter((p) => change(p) < -1e-9)
    const moved = [...down, ...up].sort((a, b) => change(a) - change(b))
    out.push(
      say(
        moved.length
          ? fit(
              text(
                `since the earlier version, ${up.length ? capabilities(up.length) : 'no capability'} went forward, and ${down.length ? decimal(down.length) : 'none'} went back`,
              ),
              text(
                `since the earlier version, ${decimal(up.length)} capabilities went forward and ${decimal(down.length)} back`,
              ),
            )
          : text(`since the earlier version, no capability moved`),
        seen(moved),
        `The rows have another ${label} than before. Those that went back come first.`,
        ['Before', 'Now'],
        moved.map((p) => rowOf(atlas, p.node, p.before, p.now)),
      ),
    )
  }
  const left = parts.filter((p) => p.over.length && p.gap > 0 && !p.legs.length)
  if (!step && left.length)
    out.push(
      say(
        fit(
          text(
            `${capabilities(left.length)} ${one(left.length, 'is', 'are')} still below target after ${one(left.length, 'its', 'their')} last project ended`,
            true,
          ),
        ),
        seen(left),
        `The rows have a gap. All projects for them ended before the date of the model, and no other one follows.${rule}`,
        ['Gap', 'Projects that ended'],
        [...left]
          .sort((a, b) => b.gap - a.gap)
          .map((p) => rowOf(atlas, p.node, round(p.gap), p.over.map((i) => i.name).join('; '))),
      ),
    )
  // The view finds the domains in which nothing moves, and the finding has their capabilities.
  const calm = t.scene.findings.find((f) => /^No project closes a gap in /.test(f.text))
  if (calm) {
    const still = new Set(calm.nodes)
    const own = atlas.domains.filter((d) => d.leaves.some((l) => still.has(l.id)))
    const top = topNoun(atlas)
    out.push(
      say(
        fit(
          ...(own.length < 4
            ? [text(`no project closes a ${known}gap in ${listed(namesOf(atlas, own))}`)]
            : []),
          text(
            `no project closes a ${known}gap in ${decimal(own.length)} of the ${counting(top)(atlas.domains.length)}`,
          ),
        ),
        own,
        `The rows are the ${counting(top)(own.length)} with a gap and without a project for it.${rule}`,
        ['Gaps'],
        own.map((d) =>
          rowOf(
            atlas,
            d,
            boats
              .filter((b) => b.node.domain === d)
              .flatMap((b) => b.parts)
              .filter((p) => p.gap > 0).length,
          ),
        ),
      ),
    )
  }
  // The longest way of one capability in the picture.
  const gain = (b: Boat) =>
    b.now === undefined ? 0 : (season.last === undefined ? (b.goal ?? b.now) : placeAt(b, never)!) - b.now
  const far = tops(boats, gain)
  if (!step && gaps.length && far.most > 1e-9 && far.all.length === 1) {
    const [b] = far.all
    const end = b.now! + gain(b)
    const fine = digitsFor(b.now!, end)
    out.push(
      say(
        text(
          `${nameOf(atlas, b.node)} has the longest ${known}way: from ${write(b.now!, fine)} to ${target.text(end).replace(decimal(end), write(end, fine))}`,
          true,
        ),
        [b.node],
        `Each row is a capability of the picture, the longest way first.${season.last === undefined ? ' The way goes to the target.' : ' The way goes as far as the projects bring it.'}${rule}${combined}`,
        columns,
        boatRows(never),
      ),
    )
  }
  return out
}

/** The headlines of the views that came later: chains and freight (connection), and regatta (change). */
export const newer = ready({ chains, freight, regatta })
