import { duration, simulate } from '../../model/simulate.js'
import type { Simulation } from '../../model/simulate.js'
import { severity } from '../../model/roles.js'
import type { Item, Link, Node } from '../../model/types.js'
import { wave } from '../../scene/wave.js'
import { waiting, waits } from '../../views/clockwork-loops.js'
import { firstSplit, splitsOf } from '../../views/division-split.js'
import { stepsBelow, supportOf, suppliersOf } from '../../views/iceberg-ice.js'
import { lower } from '../../views/parts.js'
import { follow, teamsBy, tiesOf } from '../../views/pinball-table.js'
import type { Run, Team } from '../../views/pinball-table.js'
import { lines } from '../../views/transit.js'
import { count, decimal } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import { say } from '../tell.js'
import type { Teller, Telling } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'
import {
  combinedNote,
  counting,
  countingOthers,
  dependency,
  fit,
  less,
  meanOf,
  percentOf,
  ready,
  rowOf,
  shareOf,
  told,
  tops,
  valueNote,
} from './help-b.js'
import {
  all as every,
  capital,
  groupNoun,
  itemNames,
  itemNoun,
  leafNoun,
  join,
  listed,
  nameOf,
  namesOf,
  none,
  one,
  openedOf,
  part,
  plain,
  rowName,
  topNoun,
} from './words.js'

const often = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${decimal(n)} times`)
const total = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
/** The head of a column, with the unit. */
const head = (m: Bound) => m.label + (m.unit ? ` (${m.unit})` : '')
const aDependency = 'A dependency is a link in the model: one capability needs another one.'
/** What a link is in a picture of a higher level. */
const joined = ([one]: readonly [string, string]) =>
  `Between two of them, all links in one direction count as one dependency, because one ${one} needs the other.`

/** Which capabilities more than one journey uses. The map has the journeys in order, and not those with times. */
const transit: Teller = (t) => {
  const { atlas } = t
  const set = t.set('journeys')!
  const items = lines(t)
  if (!items.length) return []
  const noun = itemNoun(set, 'journeys')
  const journeys = counting(noun)
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf)
  const domain = topNoun(atlas),
    domains = counting(domain)
  const value = t.maybe('value')
  const uses = new Map<Node, Item[]>()
  for (const i of items) for (const n of i.nodes) uses.set(n, [...(uses.get(n) ?? []), i])
  // Some journeys can be absent from the map, so a sentence cannot speak about all journeys.
  const absent = set.items.filter((i) => i.nodes.length).length - items.length
  const all = `${journeys(items.length)}${absent ? ' on this map' : ''}`
  const how =
    `Each row is a ${leaf[0]}, with the ${noun[1]} that use it.` +
    (absent ? ` ${journeys(absent)} ${one(absent, 'is', 'are')} not on this map.` : '')
  const columns = [`Number of ${noun[1]}`, capital(noun[1]), ...(value ? [head(value)] : [])]
  const row = (n: Node) =>
    rowOf(
      atlas,
      n,
      uses.get(n)!.length,
      uses
        .get(n)!
        .map((i) => i.name)
        .join('; '),
      ...(value ? [value.of(n)] : []),
    )
  const out: Headline[] = []

  const picked = items.find((i) => i.id === t.setting('journey'))
  const weakest = value && value.low + (value.high - value.low) / 4
  const weak = (n: Node) => value !== undefined && (value.of(n) ?? Infinity) <= weakest!
  const inside = (i: Item) => new Set(i.nodes.map((n) => n.domain)).size
  const goes = (i: Item, ...mores: string[]) => {
    // In a list without domains, each capability would be its own domain.
    const where = domain[0] === 'capability' ? '' : ` in ${domains(inside(i))}`
    return say(
      fit(
        ...[...mores, ''].map((more) =>
          told(t, `${plain(i.name)} goes through ${capabilities(i.nodes.length)}${where}${more}`, true),
        ),
      ),
      i.nodes,
      `Each row is one ${leaf[0]} of ${i.name}, and it counts once.${where && ` The rows are${where}.`}${valueNote(t, value)}`,
      [capital(domain[0]), ...(value ? [head(value)] : [])],
      i.nodes.map((n) => rowOf(atlas, n, rowName(atlas, n.domain), ...(value ? [value.of(n)] : []))),
    )
  }
  if (picked) out.push(goes(picked))
  else if (items.length === 1) out.push(goes(items[0]))

  const shared = [...uses].filter(([, u]) => u.length > 1).map(([n]) => n)
  if (items.length > 1) {
    const { most, all: top } = tops([...uses.keys()], (n) => uses.get(n)!.length)
    const names = namesOf(atlas, top)
    const on = most === items.length ? `on ${every(items.length, noun)}` : `on ${most} of the ${all}`
    if (most < 2)
      out.push(
        say(
          told(t, `no ${leaf[0]} is on more than one of the ${all}`),
          [],
          how + combinedNote(t),
          columns,
          [...uses.keys()].map(row),
        ),
      )
    else
      out.push(
        say(
          top.length === 1
            ? fit(
                told(t, `${names[0]} is ${on}, more than any other ${leaf[0]}`, true),
                told(t, `${names[0]} is ${on}, more than any other`, true),
              )
            : top.length < 4
              ? fit(
                  told(t, `${listed(names)} are each ${on}, more than any other ${leaf[0]}`, true),
                  told(t, `${listed(names)} are each ${on}, more than any other`, true),
                  told(t, `${listed(names)} are each ${on}, the most of all`, true),
                  told(t, `${listed(names)} are each ${on}`, true),
                  told(t, `${capabilities(top.length)} are each ${on}, and no other one is on more`, true),
                )
              : told(t, `${capabilities(top.length)} are each ${on}, and no other one is on more`, true),
          top,
          how + valueNote(t, value),
          columns,
          [
            ...top,
            ...[...uses.keys()]
              .filter((n) => !top.includes(n))
              .sort((a, b) => uses.get(b)!.length - uses.get(a)!.length),
          ].map(row),
        ),
      )
  }
  const risk = shared.filter(weak).sort((a, b) => uses.get(b)!.length - uses.get(a)!.length)
  if (value && risk.length) {
    const [first] = risk
    const n = uses.get(first)!.length
    out.push(
      say(
        risk.length === 1
          ? told(
              t,
              `${nameOf(atlas, first)} is on ${journeys(n)}, but its ${meanOf(t, value)} is only ${value.text(value.of(first))}`,
              true,
            )
          : fit(
              told(
                t,
                `${listed(namesOf(atlas, risk))} are weak, and each is on two ${noun[1]} or more`,
                true,
              ),
              told(t, `${capabilities(risk.length)} are weak, and each is on two ${noun[1]} or more`, true),
            ),
        risk,
        `Each row is on two ${noun[1]} or more, and its ${meanOf(t, value)} is ${value.text(weakest)} or less, in the lowest quarter of the scale.${valueNote(t, value)}`,
        columns,
        risk.map(row),
      ),
    )
  }
  if (!picked && items.length > 1) {
    const { most, all: top } = tops(items, (i) => i.nodes.length)
    if (top.length === 1)
      out.push(
        goes(
          top[0],
          `, the longest of the ${all}`,
          `, the longest ${noun[0]}${absent ? ' on this map' : ''}`,
        ),
      )
    else if (most > 1 && !shared.length) out.push(goes(top[0]))
  }
  return out
}

/** The links between two parts, in both directions. */
const between = (links: readonly Link[], a: Node, b: Node, by: 'domain' | 'group') =>
  links.filter((l) => (l.from[by] === a && l.to[by] === b) || (l.from[by] === b && l.to[by] === a))

/** Where few links cross a border between two domains. The view finds the seam, and the headline counts the links. */
const contact: Teller = (t) => {
  const { atlas, links } = t
  const { domains, groups } = atlas
  const domain = topNoun(atlas),
    leaf = leafNoun(atlas)
  const Border = capital(domain[0])
  const out: Headline[] = []
  const columns = [`${Border} that needs it`, `${Border} that supplies it`, 'Delay (hours)']
  const rows = (list: readonly Link[]): ProofRow[] =>
    list.map((l) => ({
      id: l.to.id,
      name: `${rowName(atlas, l.to)} needs ${rowName(atlas, l.from)}`,
      values: [rowName(atlas, l.to.domain), rowName(atlas, l.from.domain), l.delay],
    }))
  const link = dependency(t),
    dependencies = counting(link)
  const note = ` ${aDependency}` + (t.combined ? ` ${joined(leaf)}` : '') + combinedNote(t)
  const seam = (start: string) => {
    const ids = t.scene.findings.find((f) => f.text.startsWith(start))?.nodes ?? []
    const [a, b] = ids.map((id) => domains.find((d) => d.id === id))
    return a && b && { a, b, links: between(links, a, b, 'domain') }
  }
  const next = domains.slice(1).map((d, i) => between(links, domains[i], d, 'domain').length)
  const best = seam('The best seam'),
    worst = seam('The weakest seam')
  const pair = (s: { a: Node; b: Node }) => join(namesOf(atlas, [s.a, s.b]))
  if (best) {
    const n = best.links.length
    const only = n === Math.min(...next)
    out.push(
      say(
        !n
          ? fit(
              told(t, `${pair(best)} are easy to split: no ${link[0]} joins them`, true),
              told(t, `no ${link[0]} joins ${pair(best)}`),
            )
          : only
            ? fit(
                told(
                  t,
                  `${pair(best)} are easy to split: only ${dependencies(n)} ${one(n, 'joins', 'join')} them`,
                  true,
                ),
                told(
                  t,
                  `${pair(best)} are easy to split: ${n ? 'only ' + dependencies(n) : 'no ' + link[0]}`,
                  true,
                ),
              )
            : fit(
                told(
                  t,
                  `a good place to split is between ${pair(best)}: ${dependencies(n)} ${one(n, 'joins', 'join')} them`,
                ),
                told(t, `a good place to split is between ${pair(best)}: ${dependencies(n)}`),
              ),
        [best.a, best.b],
        `Each row is a dependency between the two. The picture compares each two ${domain[1]} that stand side by side: how closely the ${leaf[1]} near their border are linked. That is the lowest here.${note}`,
        columns,
        rows(best.links),
      ),
    )
  }
  // One or two links are no reason to keep two parts together.
  if (worst && best && worst.links.length > Math.max(2, best.links.length)) {
    const n = worst.links.length
    out.push(
      say(
        fit(
          told(
            t,
            `do not split ${pair(worst)} without a plan: ${dependencies(n)} ${one(n, 'joins', 'join')} them`,
          ),
          told(t, `do not split ${pair(worst)}: ${dependencies(n)} ${one(n, 'joins', 'join')} them`),
          told(t, `do not split ${pair(worst)}: ${dependencies(n)}`),
        ),
        [worst.a, worst.b],
        `Each row is a dependency between the two. The picture compares each two ${domain[1]} that stand side by side: how closely the ${leaf[1]} near their border are linked. That is the highest here.${note}`,
        columns,
        rows(worst.links),
      ),
    )
  }
  if (domains.length > 1) {
    const pairs = new Map<string, { a: Node; b: Node; links: Link[] }>()
    for (const l of links) {
      if (l.from.domain === l.to.domain) continue
      const [a, b] =
        l.from.group.index < l.to.group.index ? [l.from.group, l.to.group] : [l.to.group, l.from.group]
      const key = a.id + '\n' + b.id
      const old = pairs.get(key) ?? { a, b, links: [] }
      old.links.push(l)
      pairs.set(key, old)
    }
    const { all } = tops([...pairs.values()], (p) => p.links.length)
    const crossing = total([...pairs.values()].map((p) => p.links.length))
    if (all.length && all[0].links.length > 1 && groups.length > 2) {
      const [top] = all
      const n = top.links.length
      out.push(
        say(
          all.length > 1
            ? fit(
                told(
                  t,
                  `${pair(top)} have ${dependencies(n)} across a ${domain[0]} border, and no pair has more`,
                  true,
                ),
                told(t, `no pair across a ${domain[0]} border has more ${link[1]} than ${pair(top)}: ${n}`),
              )
            : told(t, `${pair(top)} have the most ${link[1]} across a ${domain[0]} border: ${n}`, true),
          [top.a, top.b],
          `Each row is a dependency between the two. No other pair of ${groupNoun(atlas)[1]} in two ${domain[1]} has more.${note}`,
          columns,
          rows(top.links),
        ),
      )
    }
    if (crossing) {
      const sums = new Map<string, { pair: string; n: number }>()
      for (const l of links)
        if (l.from.domain !== l.to.domain) {
          const two =
            l.from.domain.tone < l.to.domain.tone
              ? [l.from.domain, l.to.domain]
              : [l.to.domain, l.from.domain]
          const key = two.map((d) => d.id).join('\n')
          const old = sums.get(key) ?? { pair: join(two.map((d) => rowName(atlas, d))), n: 0 }
          old.n++
          sums.set(key, old)
        }
      out.push(
        say(
          told(
            t,
            crossing < links.length
              ? `${decimal(crossing)} of the ${dependencies(links.length)} ${one(crossing, 'goes', 'go')} from one ${domain[0]} to another`
              : `${part(crossing, crossing, link)} ${one(crossing, 'goes', 'go')} from one ${domain[0]} to another`,
          ),
          [],
          `The rows count the dependencies between each pair of ${domain[1]}, in both directions. Their sum is ${decimal(crossing)}, and ${dependencies(links.length - crossing)} ${one(links.length - crossing, 'stays', 'stay')} inside one ${domain[0]}.${note}`,
          ['Dependencies'],
          [...sums.values()].sort((a, b) => b.n - a.n).map(({ pair, n }) => ({ name: pair, values: [n] })),
        ),
      )
    }
  }
  return out
}

/** `6 hours`, `1 day`, or `1 week`. */
const longTime = (h: number) =>
  h && h % 168 === 0 ? count(h / 168, 'week') : h && h % 24 === 0 ? count(h / 24, 'day') : count(h, 'hour')

/** Who feels a failure, and how soon. It uses the same wave as the picture. */
const shockwave: Teller = (t) => {
  const { atlas } = t
  const { leaves } = atlas
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf),
    others = countingOthers(leaf)
  const domain = topNoun(atlas)
  const timed = t.links.some((l) => l.delay !== undefined)
  const from = atlas.find(String(t.setting('capability')))?.leaves[0] ?? leaves[0]
  const name = nameOf(atlas, from)
  const end = timed ? 168 : 6
  const now = Number(t.setting('hours') ?? end)
  const { time } = wave(t.links, from, timed)
  const hit = leaves
    .filter((l) => l !== from && (time.get(l) ?? Infinity) <= end)
    .sort((a, b) => time.get(a)! - time.get(b)!)
  const within = (h: number) => hit.filter((l) => time.get(l)! <= h)
  // Inside an opened part, a way through another part is not visible, so the numbers are the least ones.
  const open = openedOf(atlas)
  const least = open && !t.combined ? 'at least ' : ''
  // Not each part of a group feels what stops one part of another group.
  const stop = (n: number) => (t.combined ? 'can feel it' : one(n, 'stops', 'stop'))
  const lead = (s: string) => (s.startsWith(less('')) ? less(told(t, s.slice(1))) : told(t, s))
  const say2 = (...texts: string[]) => fit(...texts.map(lead))
  const how = (rule: string) =>
    `${rule} ${timed ? `The time is the sum of the delays along the fastest way of links from ${name}.` : `The links have no delays, so the picture counts the links on the shortest way from ${name}.`}` +
    (timed && t.links.some((l) => l.delay === undefined)
      ? ' A link without a delay counts as 24 hours.'
      : '') +
    ` Here, ${name} does not start again. In the view Outage it starts again after some hours, so fewer others stop there.` +
    (open ? ` The count follows only links inside ${nameOf(atlas, open)}.` : '') +
    combinedNote(
      t,
      `Not all parts of a ${leaf[0]} feel each dependency, so this is the most that can happen.`,
    )
  const rows = (list: readonly Node[]) =>
    list.map((l) => rowOf(atlas, l, time.get(l), rowName(atlas, l.domain)))
  const columns = [timed ? 'Time until it stops (hours)' : 'Links from the failure', capital(domain[0])]
  const out: Headline[] = []
  const make = (text: string, list: readonly Node[], rule: string) =>
    out.push(say(text, [from, ...list], how(rule), columns, rows(list)))

  if (leaves.length < 2) return []
  const late = Math.min(...leaves.flatMap((l) => (l === from ? [] : (time.get(l) ?? []))), Infinity)
  if (!hit.length)
    return [
      say(
        told(
          t,
          `if ${name} stays down, no other ${leaf[0]} stops${late < Infinity ? ` within ${timed ? longTime(end) : count(end, 'step')}` : ''}`,
        ),
        [from],
        how(
          late < Infinity
            ? `The first other one stops after ${timed ? longTime(late) : count(late, 'step')}.`
            : 'No link leads from it to another one.',
        ),
      ),
    ]
  if (now < end) {
    const list = within(now)
    const when = timed
      ? now
        ? `within ${longTime(now)}`
        : 'at once'
      : now
        ? `within ${count(now, 'step')}`
        : 'before the first step'
    const rest = leaves.length - 1
    make(
      list.length
        ? say2(
            `if ${name} stays down, ${list.length < rest ? least : ''}${part(list.length, rest, ['other ' + leaf[0], 'other ' + leaf[1]])} ${stop(list.length)} ${when}`,
            `if ${name} stays down, ${least}${others(list.length)} ${stop(list.length)} ${when}`,
          )
        : say2(`if ${name} stays down, no other ${leaf[0]} stops ${when}`),
      list,
      list.length
        ? `The rows are the ${capabilities(list.length)} with a time of ${timed ? longTime(now) : count(now, 'link')} or less.`
        : `No other one has a time of ${timed ? longTime(now) : count(now, 'link')} or less.`,
    )
  } else {
    const soon = within(1),
      later = within(timed ? 24 : 4)
    const [first, second] = timed ? ['within 1 hour', 'within 1 day'] : ['directly', 'within 4 steps']
    if (soon.length && later.length > soon.length)
      make(
        say2(
          `if ${name} stays down, ${least}${others(soon.length)} ${stop(soon.length)} ${first} and ${later.length} ${second}`,
          `if ${name} stays down, ${least}${capabilities(soon.length)} ${stop(soon.length)} ${first} and ${later.length} ${second}`,
          less(
            `if ${name} stays down, ${least}${capabilities(later.length)} ${stop(later.length)} ${second}`,
          ),
        ),
        later,
        `The rows are the ${capabilities(later.length)} with a time of ${timed ? '24 hours' : '4 links'} or less, and ${soon.length} of them ${one(soon.length, 'has', 'have')} ${timed ? '1 hour or less' : '1 link'}.`,
      )
    else if (later.length)
      make(
        say2(
          `if ${name} stays down, ${least}${others(later.length)} ${stop(later.length)} ${soon.length ? first : second}`,
          `if ${name} stays down, ${least}${count(later.length, 'other')} ${stop(later.length)} ${soon.length ? first : second}`,
        ),
        later,
        `The rows are the ${capabilities(later.length)} with a time of ${timed ? `${soon.length ? 1 : 24} hours`.replace(/^1 hours/, '1 hour') : `${soon.length ? '1 link' : '4 links'}`} or less.`,
      )
    else
      make(
        say2(
          `if ${name} stays down, ${least}${others(hit.length)} ${stop(hit.length)} within ${timed ? '1 week' : '6 steps'}${timed ? ', but none on the first day' : ''}`,
          `if ${name} stays down, ${least}${others(hit.length)} ${stop(hit.length)} within ${timed ? '1 week' : '6 steps'}`,
          `if ${name} stays down, ${least}${count(hit.length, 'other')} ${stop(hit.length)} within ${timed ? '1 week' : '6 steps'}`,
        ),
        hit,
        `The rows are the ${capabilities(hit.length)} with a time of ${timed ? '168 hours' : '6 links'} or less.`,
      )
  }
  const { domains } = atlas
  const day = within(timed ? 24 : 4)
  const touched = new Set(day.map((l) => l.domain))
  touched.delete(from.domain)
  if (domains.length > 2 && touched.size > 1 && !t.combined && !open && domain[0] !== 'capability') {
    const firsts = [...touched].map((d) => day.find((l) => l.domain === d)!)
    const more = ['other ' + domain[0], 'other ' + domain[1]] as const
    out.push(
      say(
        say2(
          `if ${name} stays down, it reaches ${touched.size === domains.length - 1 ? part(touched.size, touched.size, more) : `${touched.size} of the ${domains.length - 1} ${more[1]}`} within ${timed ? '1 day' : '4 steps'}`,
        ),
        firsts,
        how(`Each row is the first capability of another ${domain[0]} that feels it.`),
        columns,
        rows(firsts),
      ),
    )
  }
  const quickest = hit.filter((l) => time.get(l) === time.get(hit[0]))
  const after = timed ? `after ${duration(time.get(hit[0])!)}` : 'directly'
  if (!t.combined && !open && time.get(hit[0])! > 0 && quickest.length < hit.length)
    make(
      quickest.length < 4
        ? say2(
            `if ${name} stops, ${listed(namesOf(atlas, quickest))} ${one(quickest.length, 'is', 'are')} the first to stop too, ${after}`,
            less(
              `if ${name} stops, ${capabilities(quickest.length)} ${one(quickest.length, 'is', 'are')} the first to stop too, ${after}`,
            ),
          )
        : say2(`if ${name} stops, ${capabilities(quickest.length)} are the first to stop too, ${after}`),
      quickest,
      `The rows have the shortest time of all.`,
    )
  return out
}

/** The simulation that the picture shows. The atlas keeps it, so it takes no time here. */
function failureOf(t: Telling): Simulation {
  const o = {
    tolerance: t.maybe('limit')?.id ?? Infinity,
    restart: t.maybe('restart')?.id ?? 0,
    measure: t.maybe('weight')?.id ?? (false as const),
  }
  const id = String(t.setting('system') || t.setting('capability'))
  const hours = Number(t.setting('hours'))
  const help = String(t.setting('help') ?? 4)
  const coldStart = help ? Number(help) : undefined
  const key = ['outage', id, hours, coldStart, ...Object.values(o)].join('|')
  return t.atlas.memo(key, () => simulate(t.atlas, { ...o, fail: { id, hours }, coldStart }))
}
const clock = (hour: number) => String(hour).padStart(2, '0') + ':00'

/** What stops, for how long, and who else. The simulation counts the last level of the full model. */
const outage: Teller = (t) => {
  const s = failureOf(t)
  const { full } = t.atlas
  const [fault] = s.faults
  if (!fault || !s.outages.length) return []
  const system = !!t.setting('system')
  const failed = full.find(fault.id)
  const name = failed ? nameOf(full, failed) : fault.name
  // The simulation counts the last level of the full model, also when the picture shows groups.
  const capabilities = counting(['capability', 'capabilities'])
  const others = countingOthers(['capability', 'capabilities'])
  const own = new Set(fault.capabilities)
  const hit = s.outages.filter((o) => !own.has(o.id))
  const back = (o: (typeof s.outages)[number]) => o.stops[o.stops.length - 1].to
  const time = duration(fault.hours)
  const at =
    t.setting('start') === undefined || t.setting('start') === ''
      ? ''
      : ` at ${clock(Number(t.setting('start')))}`
  const stop = `if ${name} stops${at} for ${time}`
  const nodes = (list: readonly { id: string }[]) => list.flatMap((o) => t.atlas.visible(o.id) ?? [])
  const nameRow = (o: { id: string; name: string }) => {
    const node = full.find(o.id)
    return node ? rowName(full, node) : o.name
  }
  const id = (o: { id: string; name: string }, ...values: ProofRow['values']): ProofRow => ({
    id: o.id,
    name: nameRow(o),
    values,
  })
  const limit = t.maybe('limit')
  const how = (rule: string) =>
    `${rule} CapViz lets ${name} stop for ${time}, and follows the links from hour to hour. A capability stops when its supplier is down for the full delay of the link. It works again when all its suppliers work and its restart time is over.` +
    (t.combined
      ? ' The rows are capabilities at the last level of each branch, and the picture shows a higher one.'
      : '')
  const upper = capital
  const out: Headline[] = []

  // The hour that the reader looks at, when it is before the end.
  const now = Number(t.setting('now'))
  const last = Math.max(...s.outages.map((o) => back(o) ?? s.until))
  const most = t.scene.params.find((p) => p.key === 'now')
  if (most?.type === 'range' && now < most.max && now < last) {
    const ids = new Set(s.at(now).down)
    // The capability that fails is in the sentence, so only a system counts all that is down.
    const list = s.outages.filter((o) => ids.has(o.id) && (system || !own.has(o.id)))
    const n = list.length
    const are = one(Math.max(1, n), 'is', 'are')
    const what = system ? capabilities(n) : n ? others(n) : 'no other capability'
    out.push(
      say(
        now
          ? `${upper(duration(now))} after ${name} stops, ${what} ${are} down`
          : `When ${name} stops, ${what} ${are} down at once`,
        nodes(list.length ? list : [{ id: fault.id }]),
        how(
          n
            ? `The rows are the ${system ? capabilities(n) : others(n)} that ${are} down at this hour.`
            : `No other one is down at this hour.`,
        ),
        ['Stops after (hours)', 'Hours down'],
        list.map((o) => id(o, o.stops[0].from, o.hours)),
      ),
    )
  }

  const rest = full.leaves.length - own.size
  const columns = ['Stops after (hours)', 'Hours down', 'What stops it']
  const rows = hit.map((o) => id(o, o.stops[0].from, o.hours, o.stops[0].cause.name))
  if (system)
    out.push(
      say(
        hit.length
          ? upper(
              `${stop}, ${capabilities(own.size)} ${one(own.size, 'stops', 'stop')} with it and ${decimal(hit.length)} more ${one(hit.length, 'follows', 'follow')}`,
            )
          : upper(
              `${stop}, ${one(own.size, 'the one capability', `the ${capabilities(own.size)}`)} on it ${one(own.size, 'stops', 'stop')}, and no other one`,
            ),
        nodes(s.outages),
        how(
          `${capabilities(own.size)} ${one(own.size, 'stands', 'stand')} on ${name}. The rows are the ${decimal(hit.length)} that follow.`,
        ),
        columns,
        hit.length ? rows : s.outages.map((o) => id(o, o.stops[0].from, o.hours, o.stops[0].cause.name)),
      ),
    )
  else
    out.push(
      say(
        !hit.length
          ? upper(`${stop}, no other capability stops`)
          : fit(
              upper(
                `${stop}, ${part(hit.length, rest, ['other capability', 'other capabilities'])} ${one(hit.length, 'stops', 'stop')} too`,
              ),
              upper(`${stop}, ${others(hit.length)} ${one(hit.length, 'stops', 'stop')} too`),
              `${upper(time)} without ${name} stops ${others(hit.length)}`,
            ),
        nodes(s.outages),
        how(
          hit.length
            ? `The rows are the ${others(hit.length)}.`
            : 'No other capability is down at any hour.',
        ),
        columns,
        rows,
      ),
    )

  const late = new Map(s.breaches.map((b) => [b.id, b]))
  if (limit && late.size) {
    out.push(
      say(
        fit(
          upper(
            `${stop}, ${capabilities(late.size)} ${one(late.size, 'is', 'are')} down longer than ${one(late.size, 'its', 'their')} tolerance`,
          ),
          upper(`${stop}, ${capabilities(late.size)} ${one(late.size, 'is', 'are')} down too long`),
        ),
        nodes([...late.values()]),
        how(
          `The rows are the ${capabilities(late.size)} that ${one(late.size, 'is', 'are')} down for more hours than their ${lower(limit.label)} permits.`,
        ),
        ['Hours down in one stop', `${limit.label} (hours)`],
        [...late.values()].map((b) => id(b, b.hours, b.tolerance)),
      ),
    )
  } else if (limit && s.outages.some((o) => o.tolerance !== undefined))
    out.push(
      say(
        s.outages.every((o) => o.tolerance !== undefined)
          ? upper(`${stop}, no capability is down longer than its tolerance`)
          : upper(`${stop}, no capability with a known tolerance is down for longer than it`),
        nodes(s.outages),
        how(`Each row is down for fewer hours than ${lower(limit.label)} permits, or for the same.`),
        ['Hours down', `${limit.label} (hours)`],
        s.outages.map((o) => id(o, o.hours, o.tolerance)),
      ),
    )

  const down = s.outages.filter((o) => back(o) === undefined)
  if (down.length)
    out.push(
      say(
        `${upper(duration(s.until))} after ${name} stops for ${time}, ${capabilities(down.length)} ${one(down.length, 'is', 'are')} still down`,
        nodes(down),
        how('The rows do not work again before the end of the simulation.'),
        ['Stops after (hours)', 'Hours down'],
        down.map((o) => id(o, o.stops[0].from, o.hours)),
      ),
    )
  else if (last - fault.hours >= 0.1 * fault.hours)
    out.push(
      say(
        fit(
          `The repair of ${name} takes ${time}, but all capabilities work again only after ${duration(last)}`,
          `The repair of ${name} takes ${time}, but all work again only after ${duration(last)}`,
        ),
        nodes(s.outages.filter((o) => back(o) === last)),
        how('The first row is the last capability that works again.'),
        ['Works again after (hours)', 'Restart time (hours)'],
        [...s.outages].sort((a, b) => back(b)! - back(a)!).map((o) => id(o, back(o), o.restart)),
      ),
    )
  const worst = t.scene.findings.find((f) => /^It is the worst of [\d,]+ failures/.test(f.text))
  if (worst && !system) {
    const n = /[\d,]+/.exec(worst.text)![0]
    const label = s.loss.measure ? full.measures.get(s.loss.measure)!.label : undefined
    const weight = (o: (typeof s.outages)[number]) => (o.hours ? o.loss / o.hours : undefined)
    const [, many] = leafNoun(t.atlas)
    if (n !== '1')
      out.push(
        say(
          fit(
            told(t, `of ${n} ${many}, none does more harm than ${name} when it stops for ${time}`),
            told(t, `no stop of ${time} does more harm than a stop of ${name}`),
            told(t, `no stop of ${time} does more harm than ${name}`),
          ),
          nodes([{ id: fault.id }]),
          `CapViz lets each of the ${n} ${many} stop in turn for ${time}. The harm is the sum of the hours down of all capabilities${label ? `, each one multiplied by its ${lower(label)}` : ''}. It is ${decimal(s.loss.total)} for ${name}, the sum of the rows, and no other one has more.`,
          ['Harm', 'Hours down', ...(label ? [label] : [])],
          [...s.outages]
            .sort((a, b) => b.loss - a.loss)
            .map((o) => id(o, o.loss, o.hours, ...(label ? [weight(o)] : []))),
        ),
      )
  }
  return out
}

/** The systems at the end of their support, and what stands on them. */
const bedrock: Teller = (t) => {
  const { atlas } = t
  const set = t.set('systems')!
  const items = set.items.filter((i) => i.nodes.length)
  if (!items.length) return []
  // With many groups, the domains stand on the surface.
  const many = atlas.groups.length > 44
  const columns = many ? atlas.domains : atlas.groups
  const place = many ? topNoun(atlas) : groupNoun(atlas)
  const [noun, nouns] = place
  const things = counting(place)
  const share = (n: number) => part(n, columns.length, place)
  const kind = itemNoun(set, 'systems')
  const [system, systems] = kind
  const allSystems = counting(kind)
  const on = new Map(
    items.map((i) => {
      const own = new Set(i.nodes.map((l) => (many ? l.domain : l.group)))
      return [i, columns.filter((c) => own.has(c))]
    }),
  )
  const below = (c: Node, list: readonly Item[]) => list.filter((i) => on.get(i)!.includes(c))
  const stands =
    noun === 'capability'
      ? ''
      : ` A ${noun} stands on a ${system} that carries one or more of its capabilities.`
  const how = (rule: string) => rule + stands + doubt + combinedNote(t)
  const itemRow = (i: Item): ProofRow => ({ name: i.name, values: [on.get(i)!.length, i.state] })
  const itemColumns = [`Number of ${nouns}`, 'State']
  const text = (words: string) => told(t, words, true)
  const out: Headline[] = []
  const stated = items.some((i) => i.state)
  // CapViz does not know each word for a state, and then nobody can say that the support goes on.
  const strange = items.filter((i) => i.state && !severity(i.state) && !fine.test(i.state))
  const words = [...new Set(strange.map((i) => plain(i.state!)))]
  const doubt = strange.length
    ? ` CapViz does not know the state of ${counting(kind)(strange.length)}: ${listed(words, 6)}.`
    : ''
  const ends = items.filter((i) => severity(i.state) === 2)
  const old = items.filter((i) => severity(i.state) === 1)

  const group = (list: readonly Item[], state: string) => {
    const above = columns.filter((c) => below(c, list).length)
    return {
      above,
      rows: above.map((c) =>
        rowOf(
          atlas,
          c,
          below(c, list)
            .map((i) => i.name)
            .join('; '),
        ),
      ),
      columns: [`${capital(systems)} ${state}`],
    }
  }
  if (ends.length) {
    const { most, all: top } = tops(ends, (i) => on.get(i)!.length)
    const { above, rows, columns: names1 } = group(ends, 'at the end of support')
    if (ends.length > 1)
      out.push(
        say(
          text(
            `${part(ends.length, items.length, kind)} are at the end of support, and ${share(above.length)} ${one(above.length, 'stands', 'stand')} on them`,
          ),
          above,
          how(
            `The rows are the ${things(above.length)}. The ${ends.length} ${systems} are ${itemNames(ends, 8)}.`,
          ),
          names1,
          rows,
        ),
      )
    const stand = `${share(most)} ${one(most, 'stands', 'stand')} on`
    out.push(
      say(
        top.length === 1
          ? text(`${plain(top[0].name)} is at the end of its support, and ${stand} it`)
          : fit(
              text(`${itemNames(top)} are at the end of their support, and ${stand} each`),
              text(`${itemNames(top)} are at the end of support, and carry ${things(most)} each`),
              text(`${top.length} ${systems} at the end of their support carry ${things(most)} each`),
            ),
        columns.filter((c) => below(c, top).length),
        how(
          top.length === 1
            ? `The rows are the ${things(most)}. No other ${system} at the end of its support carries more.`
            : `The rows are the ${systems} at the end of their support, with the number of ${nouns} that stand on each.`,
        ),
        top.length === 1 ? [`${capital(systems)} at the end of support`] : itemColumns,
        top.length === 1
          ? on.get(top[0])!.map((c) =>
              rowOf(
                atlas,
                c,
                below(c, ends)
                  .map((i) => i.name)
                  .join('; '),
              ),
            )
          : [...ends].sort((a, b) => on.get(b)!.length - on.get(a)!.length).map(itemRow),
      ),
    )
    const worst = tops(columns, (c) => below(c, ends).length)
    if (worst.most > 1 && worst.all.length < 4)
      out.push(
        say(
          worst.all.length === 1
            ? text(
                `${nameOf(atlas, worst.all[0])} stands on ${worst.most} ${systems} at the end of their support, more than any other ${noun}`,
              )
            : fit(
                text(
                  `${listed(namesOf(atlas, worst.all))} each stand on ${worst.most} ${systems} at the end of their support`,
                ),
                text(
                  `${things(worst.all.length)} each stand on ${worst.most} ${systems} at the end of their support`,
                ),
              ),
          worst.all,
          how(`Each row is a ${noun}, with the number of these ${systems} that it stands on.`),
          [`Number of ${systems} at the end of support`, 'Names'],
          columns
            .filter((c) => below(c, ends).length)
            .sort((a, b) => below(b, ends).length - below(a, ends).length)
            .map((c) =>
              rowOf(
                atlas,
                c,
                below(c, ends).length,
                below(c, ends)
                  .map((i) => i.name)
                  .join('; '),
              ),
            ),
        ),
      )
  } else if (stated && (old.length || !strange.length)) {
    const { above, rows, columns: names1 } = group(old, 'that are ageing')
    out.push(
      say(
        old.length
          ? fit(
              ...(strange.length || items.length < 2
                ? []
                : [
                    told(
                      t,
                      `no ${system} is at the end of its support, but ${old.length < items.length ? `${old.length} of ${items.length}` : 'all'} ${one(old.length, 'is', 'are')} ageing, below ${share(above.length)}`,
                    ),
                  ]),
              told(
                t,
                `${part(old.length, items.length, kind)} ${one(old.length, 'is', 'are')} ageing, and ${share(above.length)} ${one(above.length, 'stands', 'stand')} on ${one(old.length, 'it', 'them')}`,
              ),
            )
          : told(
              t,
              items.length < 2
                ? `the only ${system} is not at the end of its support`
                : `${none(items.length, kind)} is at the end of its support`,
            ),
        above,
        how(
          old.length
            ? `The rows are the ${things(above.length)} above an ageing ${system}.`
            : `The rows are the ${systems} with their state.`,
        ),
        old.length ? names1 : itemColumns,
        old.length ? rows : items.map(itemRow),
      ),
    )
  }
  const { most, all: wide } = tops(items, (i) => on.get(i)!.length)
  if (items.length > 1 && most > 1 && wide.length < 4)
    out.push(
      say(
        fit(
          text(
            `${itemNames(wide)} ${one(wide.length, 'carries', 'carry')} ${share(most)}${wide.length > 1 ? ' each' : ''}, more than any other ${system}`,
          ),
          text(`${wide.length} ${systems} carry ${share(most)} each, more than any other ${system}`),
        ),
        columns.filter((c) => below(c, wide).length),
        how(`Each row is a ${system}.`),
        itemColumns,
        [...items].sort((a, b) => on.get(b)!.length - on.get(a)!.length).map(itemRow),
      ),
    )
  const bare = columns.filter((c) => !below(c, items).length)
  if (bare.length)
    out.push(
      say(
        text(`${share(bare.length)} ${one(bare.length, 'has', 'have')} no ${system} in the model`),
        bare,
        how(`No ${system} of the model names a capability in these rows.`),
        [],
        bare.map((c) => rowOf(atlas, c)),
      ),
    )
  return out
}

/** One capability, and what touches it directly. */
const compass: Teller = (t) => {
  const { atlas, links } = t
  const me = atlas.find(String(t.setting('capability')))?.leaves[0] ?? atlas.leaves[0]
  const name = nameOf(atlas, me)
  const west = links.filter((l) => l.to === me),
    east = links.filter((l) => l.from === me)
  const text = (words: string, named = true) => told(t, words, named)
  const leaf = leafNoun(atlas),
    others = countingOthers(leaf)
  const note = (t.combined ? ` ${joined(leaf)}` : '') + combinedNote(t)
  const open = openedOf(atlas)
  const how = (rule: string) =>
    rule + (open ? ` The picture shows only links inside ${nameOf(atlas.full, open)}.` : '') + note
  const out: Headline[] = []
  const rows = [
    ...east.map((l) => rowOf(atlas, l.to, `needs ${name}`, l.delay)),
    ...west.map((l) => rowOf(atlas, l.from, `${name} needs it`, l.delay)),
  ]
  const columns = ['Direction', 'Delay (hours)']
  const nodes = [me, ...east.map((l) => l.to), ...west.map((l) => l.from)]
  const need = (n: number) => one(n, 'needs', 'need')
  if (atlas.leaves.length < 2) return []
  if (!west.length && !east.length)
    out.push(
      say(
        text(`${name} needs no other ${leaf[0]}, and no other one needs it`),
        [me],
        how('It has no link in the model.'),
      ),
    )
  else
    out.push(
      say(
        !east.length
          ? text(`no other ${leaf[0]} needs ${name}, but it needs ${others(west.length)}`, false)
          : !west.length
            ? text(`${others(east.length)} ${need(east.length)} ${name}, and it needs no other one`)
            : fit(
                text(`${others(east.length)} ${need(east.length)} ${name}, and it needs ${west.length}`),
                text(`${others(east.length)} ${need(east.length)} ${name}`),
              ),
        nodes,
        how(
          `Each row is one direct link of the model. In ${count(east.length, 'row')}, another ${leaf[0]} needs ${name}, and in ${west.length}, ${name} needs another one.`,
        ),
        columns,
        rows,
      ),
    )
  const fast = east.filter((l) => l.delay !== undefined && l.delay <= 4).sort((a, b) => a.delay! - b.delay!)
  if (fast.length)
    out.push(
      say(
        fit(
          text(
            `${others(fast.length)} ${one(fast.length, 'feels', 'feel')} a stop of ${name} directly, within 4 hours`,
          ),
          text(
            `${count(fast.length, leaf[0], leaf[1])} ${one(fast.length, 'feels', 'feel')} a stop of ${name} directly, within 4 hours`,
          ),
          text(
            `${count(fast.length, leaf[0], leaf[1])} ${one(fast.length, 'needs', 'need')} ${name} again within 4 hours`,
          ),
        ),
        [me, ...fast.map((l) => l.to)],
        how(`The rows are the links from ${name} with a delay of 4 hours or less.`),
        ['Delay (hours)'],
        fast.map((l) => rowOf(atlas, l.to, l.delay)),
      ),
    )
  const south = t.set('south'),
    north = t.set('north')
  const below = south?.items.filter((i) => i.nodes.includes(me)) ?? []
  const poor = below.filter((i) => severity(i.state) === 2)
  if (poor.length)
    out.push(
      say(
        fit(
          text(
            `${name} stands on ${itemNames(poor)}, which ${one(poor.length, 'is', 'are')} at the end of ${one(poor.length, 'its', 'their')} support`,
          ),
          text(
            `${name} stands on ${counting(itemNoun(south, 'systems'))(poor.length)} at the end of ${one(poor.length, 'its', 'their')} support`,
          ),
        ),
        [me],
        `The rows are the ${itemNoun(south, 'systems')[1]} below ${name}, with their state.${note}`,
        ['State'],
        below.map((i) => ({ name: i.name, values: [i.state] })),
      ),
    )
  const uses = north?.items.filter((i) => i.nodes.includes(me)) ?? []
  // One product that uses it, of one, says nothing.
  if (north && uses.length && north.items.filter((i) => i.nodes.length).length > 1) {
    const noun = itemNoun(north, 'products'),
      products = counting(noun)
    const all = open ? north.items : north.items.filter((i) => i.nodes.length)
    out.push(
      say(
        uses.length === all.length && all.length > 1
          ? text(`${every(all.length, noun)} use ${name}`, false)
          : fit(
              ...(uses.length < 4
                ? [
                    text(
                      `${uses.length} of the ${products(all.length)} ${one(uses.length, 'uses', 'use')} ${name}: ${itemNames(uses)}`,
                    ),
                  ]
                : []),
              text(
                `${uses.length} of the ${products(all.length)} ${one(uses.length, 'uses', 'use')} ${name}`,
              ),
            ),
        [me],
        `The rows are the ${products(uses.length)}.${note}`,
        [],
        uses.map((i) => ({ name: i.name, values: [] })),
      ),
    )
  }
  return out
}

/** The work that nobody outside sees. The view decides what is below the water, and its findings tell it. */
const iceberg: Teller = (t) => {
  const { atlas } = t
  const { leaves } = atlas
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf)
  const said = (test: RegExp) => t.scene.findings.find((f) => test.test(f.text))
  const hidden = said(/ does not see /) ?? said(/ does not see: /)
  const open = said(/^The work is visible: /)
  const who = /(?:work that |visible: )(the \w+)|^(The \w+) does not see/i.exec(
    (hidden ?? open)?.text ?? '',
  )
  const viewer = (who?.[1] ?? who?.[2] ?? '').toLowerCase()
  if (!viewer) return []
  // Without an amount above zero, there is no share to tell.
  const amounts = t.maybe('size')
  const size = amounts && leaves.some((l) => (amounts.of(l) ?? 0) > 0) ? amounts : undefined
  const worth = (l: Node) => (size ? Math.max(0, size.of(l) ?? 0) : 1)
  const text = (words: string, named = false) => told(t, words, named)
  const all = total(leaves.map(worth))
  const share = (nodes: readonly Node[]) => shareOf(total(nodes.map(worth)), all)
  const what = size ? `the ${lower(size.label)}` : `the ${leaf[1]}`
  const seenBy = t.maybe('seen')
  const columns = [...(size ? [head(size)] : []), ...(seenBy ? [head(seenBy)] : [])]
  const row = (l: Node) => rowOf(atlas, l, ...(size ? [size.of(l)] : []), ...(seenBy ? [seenBy.of(l)] : []))
  const heavy = (list: readonly Node[]) => [...list].sort((a, b) => worth(b) - worth(a))
  const under = (hidden?.nodes ?? []).map((id) => atlas.find(id)!)
  const dry = new Set(under)
  const seen = leaves.filter((l) => !dry.has(l))
  const suppliers = suppliersOf(t.links)
  const rule =
    seenBy && seen.every((l) => (seenBy.part(l) ?? 0) >= 0.5)
      ? `A ${leaf[0]} is out of sight when “${seenBy.label}” is below ${seenBy.text((seenBy.low + seenBy.high) / 2)}, or not known.`
      : t.set('journeys')?.items.some((i) => i.steps.length)
        ? 'Only the first step of each journey is in sight.'
        : `Only a ${leaf[0]} that no other one needs is in sight.`
  const note = valueNote(t, size, seenBy)
  if (!hidden)
    return [
      say(
        text(`${viewer} sees each of the ${capabilities(leaves.length)}`),
        leaves,
        `${rule} That is each row.${note}`,
        columns,
        leaves.map(row),
      ),
    ]
  const out: Headline[] = []

  const top = atlas.find(String(t.setting('top')))
  if (top) {
    const chain = [...stepsBelow(suppliers, [top]).keys()].filter((l) => dry.has(l))
    out.push(
      say(
        chain.length
          ? fit(
              text(
                `${nameOf(atlas, top)} needs ${capabilities(chain.length)} that ${viewer} does not see${size ? `, with ${share(chain)} of ${what}` : ''}`,
                true,
              ),
              text(
                `${nameOf(atlas, top)} needs ${capabilities(chain.length)} that ${viewer} does not see`,
                true,
              ),
            )
          : text(`${nameOf(atlas, top)} needs no other ${leaf[0]} that ${viewer} does not see`, true),
        [top, ...chain],
        `The rows are all that ${nameOf(atlas, top)} needs, directly or through others. ${rule}${note}`,
        columns,
        heavy(chain).map(row),
      ),
    )
  }
  out.push(
    say(
      size
        ? fit(
            text(
              `${share(under)} of ${what} is in work that ${viewer} does not see: ${under.length} of ${capabilities(leaves.length)}`,
              true,
            ),
            text(`${share(under)} of ${what} is in work that ${viewer} does not see`, true),
          )
        : text(`${viewer} does not see ${under.length} of the ${capabilities(leaves.length)}`),
      under,
      size
        ? `The sum of the ${under.length > 1 ? under.length + ' rows' : 'one row'} is ${size.text(total(under.map(worth)))} of ${size.text(all)}. ${rule}${note}`
        : `The rows are the ${capabilities(under.length)}. ${rule}${note}`,
      columns,
      heavy(under).map(row),
    ),
  )
  const { above } = supportOf(suppliers, seen)
  const { most, all: key } = tops([...above.keys()], (l) => above.get(l)!)
  if (key.length && most > 1 && seen.length > 1) {
    const names = namesOf(atlas, key)
    const both = most === seen.length
    const need = both
      ? `${every(seen.length, leaf)} that ${viewer} sees`
      : `${most} of the ${capabilities(seen.length)} that ${viewer} sees`
    out.push(
      say(
        fit(
          ...(key.length < 3
            ? [text(`${need} need ${listed(names)}, which ${viewer} does not see`, !both)]
            : []),
          ...(key.length < 3 ? [text(`${need} need ${listed(names)}`, !both)] : []),
          less(text(`${need} need the same ${capabilities(key.length)} behind them`, !both)),
          less(text(`${need} need the same ${key.length} behind them`, !both)),
        ),
        key,
        `Each row is out of sight, with the number of ${leaf[1]} in sight that need it, directly or through others. ${rule}${note}`,
        [capital(leaf[1]) + ' in sight that need it', ...columns],
        [...above.keys()]
          .sort((a, b) => above.get(b)! - above.get(a)! || worth(b) - worth(a))
          .map((l) => rowOf(atlas, l, above.get(l), ...row(l).values)),
      ),
    )
  }
  if (size && !top) {
    const large = tops(under, worth)
    if (large.all.length === 1 && large.most > 0 && under.length > 1)
      out.push(
        say(
          fit(
            text(
              `${nameOf(atlas, large.all[0])} has the largest ${lower(size.label)} that ${viewer} does not see: ${size.text(large.most)}`,
              true,
            ),
            text(`${viewer} does not see ${nameOf(atlas, large.all[0])}, with ${size.text(large.most)}`),
          ),
          large.all,
          `The first row has the largest value of all ${under.length} that are out of sight. ${rule}${note}`,
          columns,
          heavy(under).map(row),
        ),
      )
  }
  const loose = said(/ no path to /)?.nodes.map((id) => atlas.find(id)!) ?? []
  if (loose.length && (loose.length > 1 || !size) && !openedOf(atlas))
    out.push(
      say(
        text(
          `${capabilities(loose.length)} ${one(loose.length, 'has', 'have')} no link to work that ${viewer} sees${size ? `, and ${one(loose.length, 'takes', 'take')} ${share(loose)} of ${what}` : ''}`,
          true,
        ),
        loose,
        `No way of links leads from these rows to one in sight. ${rule}${note}`,
        columns,
        heavy(loose).map(row),
      ),
    )
  return out
}

/** The loops of links, and the cuts that open them. */
const clockwork: Teller = (t) => {
  const { atlas, links } = t
  const { leaves } = atlas
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf)
  const link = dependency(t),
    dependencies = counting(link)
  // The view keeps this result in the atlas, because it takes time.
  const w = atlas.memo('clockwork', () => waits(leaves, links))
  const { loops, cuts, trains } = w
  const note =
    ` ${aDependency}` +
    (t.combined ? ` ${joined(leaf)} So a loop there is not always a loop between their parts.` : '') +
    combinedNote(t)
  const text = (words: string, named = true) => told(t, words, named)
  const cutRow = (l: Link): ProofRow => ({
    id: l.to.id,
    name: `${rowName(atlas, l.to)} needs ${rowName(atlas, l.from)}`,
    values: [l.delay],
  })
  const wait = (n: number) => one(n, 'waits', 'wait')
  if (!loops.length) {
    const out = links.length
      ? [
          say(
            told(
              t,
              `no ${leaf[0]} waits for itself: the ${dependencies(links.length)} ${one(links.length, 'makes', 'make')} no loop`,
            ),
            [],
            `CapViz follows each dependency from the one that supplies to the one that needs it. No way comes back to its start.${note}`,
            ['Delay (hours)'],
            links.map(cutRow),
          ),
        ]
      : []
    const [chain] = trains
    if (chain && chain.length > 2)
      out.push(
        say(
          fit(
            text(
              `the longest chain of needs has ${capabilities(chain.length)}, up to ${nameOf(atlas, chain[chain.length - 1])}`,
              false,
            ),
            text(`the longest chain of needs has ${capabilities(chain.length)}`, false),
          ),
          chain,
          `Each row supplies the next one. Another chain can have the same length.${note}`,
          ['Place in the chain'],
          chain.map((l, i) => rowOf(atlas, l, i + 1)),
        ),
      )
    return out
  }
  const inside = loops.flatMap((l) => l.nodes)
  const all = cuts.left[0]
  const out: Headline[] = []
  const loopOf = new Map(loops.flatMap((l, i) => l.nodes.map((n) => [n, i + 1] as const)))
  const rows = [
    ...inside.map((l) => rowOf(atlas, l, `in loop ${loopOf.get(l)}`)),
    ...w.behind.map((l) => rowOf(atlas, l, 'behind a loop')),
  ]
  const done = Number(t.setting('cuts') ?? 0)
  if (done) {
    const gone = new Set(cuts.list.slice(0, done))
    const now = waiting(
      leaves,
      links.filter((l) => !gone.has(l)),
    )
    const left = now.inside.size + now.behind.size
    const still = leaves.filter((l) => now.inside.has(l) || now.behind.has(l))
    out.push(
      say(
        left
          ? text(
              `without the first ${done > 1 ? dependencies(done) : link[0]}, ${left} of ${capabilities(leaves.length)} still ${wait(left)} for a loop, and now it is ${all}`,
              false,
            )
          : text(
              `without the first ${done > 1 ? dependencies(done) : link[0]}, no ${leaf[0]} waits for a loop, and now it is ${all}`,
              false,
            ),
        left ? still : [...gone].flatMap((l) => [l.from, l.to]),
        `${left ? `The rows are the ${capabilities(left)}.` : 'The rows are the dependencies to remove.'} These are gone: ${[...gone].map((l) => cutRow(l).name).join('; ')}.${note}`,
        left ? ['Place'] : ['Delay (hours)'],
        left
          ? still.map((l) => rowOf(atlas, l, now.inside.has(l) ? 'in a loop' : 'behind a loop'))
          : [...gone].map(cutRow),
      ),
    )
  }
  const behind = w.behind.length
  const where = loops.length === 1 ? 'in one loop' : `in ${loops.length} loops`
  out.push(
    say(
      behind
        ? fit(
            text(
              `${capabilities(inside.length)} wait for each other ${where}, and ${behind} more ${wait(behind)} behind ${one(loops.length, 'it', 'them')}`,
            ),
            text(`${capabilities(inside.length)} wait ${where}, and ${behind} more ${wait(behind)} behind`),
          )
        : inside.length < leaves.length
          ? text(`${inside.length} of ${capabilities(leaves.length)} wait for each other ${where}`)
          : text(`${every(inside.length, leaf)} wait for each other ${where}`, false),
      [...inside, ...w.behind],
      `In a loop, each one needs another one in the same loop, so none can start first. The rows are the ${inside.length} in a loop${behind ? ` and the ${behind} that need one of them` : ''}.${note}`,
      ['Place'],
      rows,
    ),
  )
  const n = cuts.list.length
  const these = n < links.length ? `${n} of ${dependencies(links.length)}` : every(n, link)
  out.push(
    say(
      fit(
        text(`remove ${these}, and no ${leaf[0]} waits for itself any more`, false),
        text(`remove ${these}, and no ${leaf[0]} waits for itself`, false),
      ),
      cuts.list.flatMap((l) => [l.from, l.to]),
      `The rows are the dependencies to remove, the best one first. When they are gone, the others make no loop.${note}`,
      ['Delay (hours)'],
      cuts.list.map(cutRow),
    ),
  )
  if (!done && cuts.list.length > 1) {
    const together = cuts.until[0]
    const free = all - cuts.left[together]
    const [first] = cuts.list
    // One capability that can start is no reason for a sentence when many still wait.
    if (together === 1 && free > 1) {
      const now = waiting(
        leaves,
        links.filter((l) => l !== first),
      )
      const start = [...inside, ...w.behind].filter((l) => !now.inside.has(l) && !now.behind.has(l))
      out.push(
        say(
          fit(
            text(
              `when ${nameOf(atlas, first.to)} no longer needs ${nameOf(atlas, first.from)}, ${capabilities(free)} can start`,
              false,
            ),
            less(
              text(
                `when ${nameOf(atlas, first.to)} no longer needs ${nameOf(atlas, first.from)}, ${free} can start`,
                false,
              ),
            ),
          ),
          start,
          `Without this dependency, the rows wait for no loop. ${capabilities(all)} ${wait(all)} now, and ${cuts.left[1]} without it.${note}`,
          [],
          start.map((l) => rowOf(atlas, l)),
        ),
      )
    }
  }
  if (behind && all < leaves.length)
    out.push(
      say(
        text(
          `${all} of ${capabilities(leaves.length)} are in a loop or wait for one: ${shareOf(all, leaves.length)} of the ${openedOf(atlas) ? 'part' : 'model'}`,
        ),
        [...inside, ...w.behind],
        `The rows are the ${inside.length} in a loop and the ${behind} behind one.${note}`,
        ['Place'],
        rows,
      ),
    )
  return out
}

/** What a part takes with it, and what both sides need. */
const division: Teller = (t) => {
  const { atlas } = t
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf)
  const link = dependency(t),
    dependencies = counting(link)
  const splits = splitsOf(t)
  const s = splits.find((x) => x.value === t.setting('part')) ?? firstSplit(splits, atlas.leaves.length)
  // When all leaves, nothing stays that could need a copy.
  if (s.part.length === atlas.leaves.length && !s.common.length) return []
  const size = t.maybe('size')
  const worth = (nodes: readonly Node[]) => total(nodes.map((l) => size?.of(l) ?? 0))
  const node = s.kind === 'domain' || s.kind === 'part' ? atlas.find(s.value) : undefined
  const name = node ? nameOf(atlas, node) : plain(s.name)
  // A part of the model is a domain, or a group in an opened part.
  const kind = s.kind === 'domain' || s.kind === 'part' ? topNoun(atlas)[0] : s.kind
  const text = (words: string, named = true) => told(t, words, named)
  const note = ` ${aDependency}` + (t.combined ? ` ${joined(leaf)}` : '') + combinedNote(t)
  const n = s.copies.length
  const out: Headline[] = []
  const columns = ['The copy is for', 'Dependencies to cut']
  const copyRow = (x: (typeof s.copies)[number]) =>
    rowOf(atlas, x.node, x.leaves ? 'the rest' : name, x.ends.length)
  const copies = [...s.copies].sort((a, b) => b.ends.length - a.ends.length)
  out.push(
    n
      ? say(
          fit(
            text(
              `if ${name} leaves, ${capabilities(n)} ${one(n, 'needs', 'need')} a copy and ${s.cuts ? dependencies(s.cuts) : 'no ' + link[0]} must be cut`,
              false,
            ),
            text(
              `without ${name}, ${capabilities(n)} ${one(n, 'needs', 'need')} a copy and ${s.cuts ? dependencies(s.cuts) : 'no ' + link[0]} must be cut`,
              false,
            ),
            text(
              `${name} can leave only with ${count(n, 'copy', 'copies')} and ${s.cuts ? dependencies(s.cuts) : 'no ' + link[0]} to cut`,
            ),
          ),
          s.copies.map((x) => x.node),
          `The rows are the ${capabilities(n)} that both sides need. The sum of the last column is ${s.cuts}.${note}`,
          columns,
          copies.map(copyRow),
        )
      : say(
          text(`${name} can leave without a copy: no dependency joins it to the rest`),
          s.own,
          `The rows are the ${capabilities(s.own.length)} that ${one(s.own.length, 'leaves', 'leave')}. None of them needs one that stays, and none that stays needs one of them.${note}`,
          [],
          s.own.map((l) => rowOf(atlas, l)),
        ),
  )
  const same = splits.filter((x) => x.kind === s.kind)
  const easy = tops(same, (x) => -x.copies.length)
  if (same.length > 2 && easy.all.length === 1 && n) {
    const [x] = easy.all
    const k = x.copies.length
    out.push(
      say(
        fit(
          text(
            `${plain(x.name)} is the easiest ${kind} to separate: ${k ? `${count(k, 'copy', 'copies')} and ${x.cuts ? dependencies(x.cuts) : 'no ' + link[0]} to cut` : 'it needs no copy'}`,
          ),
          text(
            `${plain(x.name)} is the easiest ${kind} to separate, with ${k ? count(k, 'copy', 'copies') : 'no copy'}`,
          ),
        ),
        x.own.length ? x.own : x.common,
        `Each row is one ${s.kind} that leaves alone. The first one needs the fewest copies.${note}`,
        ['Copies', 'Dependencies to cut'],
        [...same]
          .sort((a, b) => a.copies.length - b.copies.length)
          .map((y) =>
            y.kind === 'domain' || y.kind === 'part'
              ? rowOf(atlas, atlas.find(y.value)!, y.copies.length, y.cuts)
              : { name: y.name, values: [y.copies.length, y.cuts] },
          ),
      ),
    )
  }
  const lent = s.copies.filter((x) => !x.leaves).map((x) => x.node)
  if (size?.unit && worth(s.own) > 0 && worth(lent) > worth(s.own))
    out.push(
      say(
        fit(
          text(
            `${name} takes ${size.text(worth(s.own))} with it, but also needs work of ${size.text(worth(lent))} that stays`,
          ),
          text(
            `${name} takes ${size.text(worth(s.own))} with it, but needs ${size.text(worth(lent))} that stays`,
          ),
          text(`${name} takes ${size.text(worth(s.own))}, but needs ${size.text(worth(lent))} that stays`),
        ),
        [...s.own, ...lent],
        `The numbers are sums of ${lower(size.label)}. ${capabilities(s.own.length)} ${one(s.own.length, 'leaves', 'leave')}, and ${lent.length} ${one(lent.length, 'stays', 'stay')} but ${one(lent.length, 'needs', 'need')} a copy.${valueNote(t, size)}`,
        ['Leaves or stays', `${size.label} (${size.unit})`],
        [
          ...[...lent]
            .sort((a, b) => (size.of(b) ?? 0) - (size.of(a) ?? 0))
            .map((l) => rowOf(atlas, l, 'stays', size.of(l))),
          ...[...s.own]
            .sort((a, b) => (size.of(b) ?? 0) - (size.of(a) ?? 0))
            .map((l) => rowOf(atlas, l, 'leaves', size.of(l))),
        ],
      ),
    )
  const strong = tops(s.copies, (x) => x.ends.length)
  if (strong.most > 1 && strong.all.length < 3) {
    const names = namesOf(
      atlas,
      strong.all.map((x) => x.node),
    )
    out.push(
      say(
        fit(
          text(
            `${listed(names)} ${one(names.length, 'is', 'are')} the hardest to divide: ${capabilities(strong.most)} on the other side need ${one(names.length, 'it', 'each')}`,
          ),
          text(
            `${listed(names)} ${one(names.length, 'is', 'are')} the hardest to divide: ${strong.most} on the other side need ${one(names.length, 'it', 'each')}`,
          ),
        ),
        strong.all.flatMap((x) => [x.node, ...x.ends]),
        `Each row is a capability that both sides need when ${name} leaves, with the capabilities on the other side that need it.${note}`,
        columns,
        copies.map(copyRow),
      ),
    )
  }
  if (s.common.length)
    out.push(
      say(
        s.own.length
          ? text(
              `only ${s.own.length} of the ${capabilities(s.part.length)} of ${name} ${one(s.own.length, 'works', 'work')} for no other ${kind}`,
              false,
            )
          : text(`${name} has no ${leaf[0]} of its own: another ${kind} uses each one`),
        s.part,
        `The rows are the ${capabilities(s.part.length)} of ${name}.${note}`,
        ['Who uses it'],
        [
          ...s.own.map((l) => rowOf(atlas, l, `only ${name}`)),
          ...s.common.map((l) => rowOf(atlas, l, `another ${kind} too`)),
        ],
      ),
    )
  return out
}

/** Each change of hands in a journey, between domains or between units. */
const pinball: Teller = (t) => {
  const { atlas } = t
  const set = t.set('journeys')!
  const items = set.items.filter((i) => i.nodes.length)
  if (!items.length) return []
  const noun = itemNoun(set, 'journeys')
  const byUnit = t.setting('by') === 'units'
  const none = () => ''
  const domains = atlas.domains.map(
    (d): Team => ({ id: d.id, name: nameOf(atlas, d), color: '', node: d, leaves: d.leaves }),
  )
  const { of } = teamsBy(domains, byUnit ? t.set('units') : undefined, none)
  const runs = items.map((i) => follow(i, of))
  const run = runs.find((r) => r.item.id === t.setting('journey')) ?? runs[0]
  const noun2 = run.teams[0].node ? topNoun(atlas) : itemNoun(t.set('units'), 'units')
  const [kind, kinds] = noun2
  const teams = counting(noun2)
  const title = capital(kind)
  const team = (x: Team) => (x.node ? x.name : plain(x.name))
  const text = (words: string, named = true) => told(t, words, named)
  const least = byUnit ? 'at least ' : ''
  const times = (r: Run) => often(r.changes)
  const order = run.overlaps
    ? ' Some steps start before an earlier step ends, so the count is for the order in which they start.'
    : ''
  const units = byUnit
    ? ' When more than one unit can do a step, the count takes the units with the fewest changes.'
    : ''
  const how = (rule: string) => rule + order + units + combinedNote(t)
  const steps = (r: Run) =>
    r.visits.flatMap((v, i) =>
      v.stops.map((s, k) => rowOf(atlas, s.node, s.number, v.team.name, i && !k ? 'yes' : '')),
    )
  const columns = ['Step', title, 'Changes hands before it']
  const nodes = (r: Run) => r.item.nodes
  const out: Headline[] = []
  out.push(
    say(
      run.changes
        ? fit(
            text(
              `${plain(run.item.name)} changes hands ${least}${times(run)} in ${count(run.steps, 'step')}, between ${teams(run.teams.length)}`,
            ),
            text(
              `${plain(run.item.name)} changes hands ${least}${times(run)} in ${count(run.steps, 'step')}`,
            ),
          )
        : text(
            `${plain(run.item.name)} stays in one ${kind} for ${one(run.steps, 'its one step', every(run.steps, ['step', 'steps']))}`,
          ),
      nodes(run),
      how(
        `The rows are the steps in their order. ${run.changes ? `The ${kind} changes ${times(run)}.` : `The ${kind} never changes.`}`,
      ),
      columns,
      steps(run),
    ),
  )
  // Journeys with steps at the same time have another kind of count, so they do not compare with the others.
  const single = runs.filter((r) => !r.overlaps && r.steps > 1)
  if (single.length > 1 && !run.overlaps) {
    const { most, all } = tops(single, (r) => r.changes / (r.steps - 1))
    if (all.length === 1 && all[0] !== run && most > 0)
      out.push(
        say(
          fit(
            text(
              `${plain(all[0].item.name)} changes hands most often for its length: ${times(all[0])} in ${count(all[0].steps, 'step')}`,
            ),
            text(
              `${plain(all[0].item.name)} changes hands most often: ${times(all[0])} in ${count(all[0].steps, 'step')}`,
            ),
          ),
          nodes(all[0]),
          how(
            `Each row is a ${noun[0]}. The changes are divided by the number of steps after the first one.`,
          ),
          ['Changes of hands', 'Steps', 'Changes for each next step'],
          [...single]
            .sort((a, b) => b.changes / (b.steps - 1) - a.changes / (a.steps - 1))
            .map((r) => ({
              name: r.item.name,
              values: [r.changes, r.steps, Math.round((r.changes / (r.steps - 1)) * 100) / 100],
            })),
        ),
      )
  }
  const back = run.back.filter(Boolean).length
  if (back) {
    const late = run.visits.slice(1).filter((_, i) => run.back[i])
    const names = listed([...new Set(late.map((v) => v.team))].map(team))
    out.push(
      say(
        fit(
          text(
            `${plain(run.item.name)} goes back ${often(back)} to a ${kind} that had it before: ${names}`,
          ),
          text(`${plain(run.item.name)} goes back ${often(back)} to an earlier ${kind}`),
        ),
        late.flatMap((v) => v.stops.map((s) => s.node)),
        how(`Each row is a return of the work to a ${kind} that had it before.`),
        ['Step', title],
        late.map((v) => rowOf(atlas, v.stops[0].node, v.stops[0].number, v.team.name)),
      ),
    )
  }
  const some = runs.filter((r) => !r.overlaps)
  const compared = some.length > 1 ? some : runs
  const ties = tiesOf(compared.map((r) => r.visits))
  if (runs.length > 1 && ties.length > 1 && ties[0].times > ties[1].times) {
    const [{ a, b, times: n }] = ties
    out.push(
      say(
        fit(
          text(
            `the work changes hands most often between ${join([team(a), team(b)])}: ${often(n)} in ${counting(noun)(compared.length)}`,
            false,
          ),
          text(`the work changes hands most often between ${join([team(a), team(b)])}: ${often(n)}`, false),
        ),
        [a, b].flatMap((x) => (x.node ? [x.node] : [])),
        how(`Each row is a pair of ${kinds}, with the changes between them in both directions.`),
        ['Changes of hands'],
        ties.map((x) => ({ name: join([x.a.name, x.b.name]), values: [x.times] })),
      ),
    )
  }
  return out
}

/** The words for a system in good order. Another word that CapViz does not know can also be a bad one. */
const fine = /^(ok|supported|active|strategic|invest|green|live|current|tolerate|good)$/i

/** The headlines of the views of the family `connection`, by the id of the view. */
export const connection = ready({
  transit,
  contact,
  shockwave,
  outage,
  bedrock,
  compass,
  iceberg,
  clockwork,
  division,
  pinball,
})
