import { duration, simulate } from '../../model/simulate.js'
import { severity } from '../../model/roles.js'
import { damage, failedThings, rivals } from '../../model/worst.js'
import type { Simulation } from '../../model/simulate.js'
import { chainOf } from '../../model/chain.js'
import { allLevels, levelName, lowestIn } from '../../model/count.js'
import { endsSoon, isDecided, soonMonths, supportOf } from '../../model/support.js'
import type { Item, Link, Node } from '../../model/types.js'
import { loopsOf, waitsAt, waitingAt, worksOf } from '../../views/clockwork-net.js'
import { firstSplit, splitsOf } from '../../views/division-split.js'
import { carryOf, depthsOf, sightOf, supportFor } from '../../views/iceberg-depth.js'
import { standsFor } from '../../views/inside.js'
import { startOf } from '../../views/outage-words.js'
import { lower, month } from '../../views/parts.js'
import { follow, teamsBy, tiesOf } from '../../views/pinball-table.js'
import type { Run, Team } from '../../views/pinball-table.js'
import { realOf } from '../../views/real.js'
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
  aLink,
  link,
  links,
  hiddenNote,
  realNote,
  seenAs,
  sentence,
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
  lowestNoun,
  capabilitiesAt,
  join,
  listed,
  nameOf,
  namesOf,
  none,
  one,
  openedOf,
  part,
  partOf,
  plain,
  rowId,
  rowName,
  topNoun,
} from './words.js'

const often = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${decimal(n)} times`)
const total = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
/** The head of a column, with the unit. */
const head = (m: Bound) => m.label + (m.unit ? ` (${m.unit})` : '')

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
const between = (links: readonly Link[], home: (n: Node) => Node, a: Node, b: Node) =>
  links.filter((l) => {
    const [x, y] = [home(l.from), home(l.to)]
    return (x === a && y === b) || (x === b && y === a)
  })

/** Where few links cross a border between two domains, and where many do. It counts the links as the view does. */
const contact: Teller = (t) => {
  const { atlas } = t
  const { domains } = atlas
  // The links stand at their own level, and the picture can show a higher one. An end can be a group.
  const all = allLevels(atlas).written
  const home = (n: Node) => atlas.visible(n.id)!
  const domainOf = (n: Node) => home(n).domain
  const domain = topNoun(atlas)
  const Border = capital(domain[0])
  const out: Headline[] = []
  const columns = [`${Border} that needs it`, `${Border} that supplies it`, 'Delay (hours)']
  const rows = (list: readonly Link[]): ProofRow[] =>
    list.map((l) => ({
      id: rowId(l.to),
      name: `${rowName(atlas, l.to)} needs ${rowName(atlas, l.from)}`,
      values: [rowName(atlas, domainOf(l.to)), rowName(atlas, domainOf(l.from)), l.delay],
    }))
  const higher = all.some(
    (l) => home(l.from) !== atlas.find(l.from.id) || home(l.to) !== atlas.find(l.to.id),
  )
  const note = ` ${aLink}${higher ? ' The rows have the links at the level where the model has them.' : combinedNote(t)}`
  const pair = (two: readonly Node[]) => join(namesOf(atlas, two))

  const seams = domains
    .slice(1)
    .map((b, i) => ({ two: [domains[i], b], links: between(all, domainOf, domains[i], b) }))
  const crossed = seams.map((s) => s.links.length)
  const [least, most] = [Math.min(...crossed), Math.max(...crossed)]
  // Between two domains with the same number of links as others, no single place is the best or the worst one.
  const only = (n: number) => {
    const some = seams.filter((s) => s.links.length === n)
    return least < most && some.length === 1 ? some[0] : undefined
  }
  const near = `The picture compares only the ${domain[1]} that stand side by side: how many links cross their border.`
  const best = only(least),
    worst = only(most)
  if (best)
    out.push(
      say(
        least
          ? fit(
              told(
                t,
                `${pair(best.two)} are easy to split: only ${links(least)} ${one(least, 'joins', 'join')} them`,
                true,
              ),
              told(t, `${pair(best.two)} are easy to split: only ${links(least)}`, true),
            )
          : fit(
              told(t, `${pair(best.two)} are easy to split: no link joins them`, true),
              told(t, `no link joins ${pair(best.two)}`),
            ),
        best.two,
        `Each row is a link between the two. ${near} Here it is the lowest number.${note}`,
        columns,
        rows(best.links),
      ),
    )
  // One or two links are no reason to keep two parts together.
  if (worst && most > 2)
    out.push(
      say(
        fit(
          told(t, `do not split ${pair(worst.two)} without a plan: ${links(most)} join them`),
          told(t, `do not split ${pair(worst.two)}: ${links(most)} join them`),
          told(t, `do not split ${pair(worst.two)}: ${links(most)}`),
        ),
        worst.two,
        `Each row is a link between the two. ${near} Here it is the highest number.${note}`,
        columns,
        rows(worst.links),
      ),
    )
  // A domain without groups stands for itself, and a link of a domain is not a link of one of its groups.
  const groupOf = (n: Node) => {
    const own = home(n)
    return own.group !== own || own.depth > 1
      ? own.group
      : atlas.groups.find((g) => g.implicit && g.domain === own)
  }
  const pairs = new Map<string, { two: Node[]; links: Link[] }>()
  for (const l of all) {
    const two = [groupOf(l.from), groupOf(l.to)].sort((p, q) => (p?.index ?? 0) - (q?.index ?? 0))
    const [a, b] = two
    if (!a || !b || a.domain === b.domain) continue
    const key = a.index + ' ' + b.index
    const old = pairs.get(key) ?? { two: [a, b].map(standsFor), links: [] }
    old.links.push(l)
    pairs.set(key, old)
  }
  if (pairs.size) {
    const { most: n, all: top } = tops([...pairs.values()], (p) => p.links.length)
    const whole = top.every((p) => p.two.every((x) => x.depth === 1))
    const nodes = [...new Set(top.flatMap((p) => p.two))]
    const how = `Each row is a link between ${top.length === 1 ? 'the two' : 'two of these'}.${note}`
    if (n > 1)
      out.push(
        say(
          top.length === 1
            ? fit(
                told(t, `${pair(nodes)} have the most links across a ${domain[0]} border: ${n}`, true),
                told(t, `${pair(nodes)} have the most links across a border: ${n}`, true),
              )
            : told(
                t,
                `${top.length} pairs of ${whole ? domain[1] : `${groupNoun(atlas)[1]} in different ${domain[1]}`} have the most links: ${n} each`,
              ),
          nodes,
          how,
          columns,
          rows(top.flatMap((p) => p.links)),
        ),
      )
  }
  if (domains.length > 1) {
    const crossing = all.filter((l) => domainOf(l.from) !== domainOf(l.to))
    const n = crossing.length
    if (n) {
      const sums = new Map<string, { pair: string; n: number }>()
      for (const l of crossing) {
        const two = [domainOf(l.from), domainOf(l.to)].sort((p, q) => p.tone - q.tone)
        const key = two.map((d) => d.id).join('\n')
        const old = sums.get(key) ?? { pair: join(two.map((d) => rowName(atlas, d))), n: 0 }
        old.n++
        sums.set(key, old)
      }
      out.push(
        say(
          told(
            t,
            n < all.length
              ? `${decimal(n)} of the ${links(all.length)} ${one(n, 'goes', 'go')} from one ${domain[0]} to another`
              : `${part(n, n, link)} ${one(n, 'goes', 'go')} from one ${domain[0]} to another`,
          ),
          [],
          `The rows count the links between each pair of ${domain[1]}, in both directions. Their sum is ${decimal(n)}, and ${links(all.length - n)} ${one(all.length - n, 'stays', 'stay')} inside one ${domain[0]}.${note}`,
          ['Links'],
          [...sums.values()].sort((p, q) => q.n - p.n).map(({ pair, n }) => ({ name: pair, values: [n] })),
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
  const { leaves, domains } = atlas
  const { timed, reach } = chainOf(atlas)
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf),
    others = countingOthers(leaf)
  const domain = topNoun(atlas)
  // When a reader chooses a group, all of it stops, as in the picture.
  const found = atlas.find(String(t.setting('capability')))
  const single = found ?? leaves[0]
  // When the links stand at a capability above the chosen one, the picture stops that one.
  const above = found && startOf(atlas, found)
  const { start: from, why } = above?.why ? above : startOf(atlas, single)
  const own = new Set(
    leaves.filter((l) => atlas.full.path(atlas.full.find(l.id) ?? l).some((n) => n.id === from.id)),
  )
  if (leaves.length <= own.size) return []
  const name = nameOf(atlas, from)
  const end = timed ? 168 : 6
  const now = Number(t.setting('hours') ?? end)
  const wave = atlas.memo('wave ' + from.id, () => reach(from))
  const time = new Map(leaves.flatMap((l) => (wave.at(l) === undefined ? [] : [[l, wave.at(l)!] as const])))
  const hit = leaves
    .filter((l) => !own.has(l) && (time.get(l) ?? Infinity) <= end)
    .sort((a, b) => time.get(a)! - time.get(b)!)
  const within = (h: number) => hit.filter((l) => time.get(l)! <= h)
  const open = openedOf(atlas)
  const feel = (n: number) => one(n, 'feels it', 'feel it')
  const lead = (s: string) => (s.startsWith(less('')) ? less(told(t, s.slice(1))) : told(t, s))
  const say2 = (...texts: string[]) => fit(...texts.map(lead))
  const lowest = counting(lowestNoun(atlas))
  /** How many capabilities at the lowest level feel it until a time, in some visible ones. */
  const inside = (list: readonly Node[], h: number) => total(list.map((l) => wave.parts(l, h)))
  const all = total(leaves.map((l) => lowestIn(atlas, l)))
  const how = (rule: string) =>
    `${rule} ${timed ? `The time is the sum of the delays along the fastest way of links from ${name}.` : `The links have no delays, so the picture counts the links on the shortest way from ${name}.`}` +
    (timed &&
    (Array.isArray(atlas.input.links) ? atlas.input.links : []).some((l) => l?.delay === undefined)
      ? ' A link without a delay counts as 24 hours.'
      : '') +
    ` Here, ${name} does not start again. In the view Outage it starts again after some hours, so fewer others stop there.` +
    (open ? ` The way of a link can go through other parts of the model.` : '') +
    (why ? ' ' + why : '') +
    combinedNote(
      t,
      'One of them feels it when its first part feels it. The columns tell how many of its parts do.',
    )
  const rows = (list: readonly Node[], until: number) =>
    list.map((l) =>
      rowOf(
        atlas,
        l,
        time.get(l),
        rowName(atlas, l.domain),
        ...(t.combined ? [wave.parts(l, until), lowestIn(atlas, l)] : []),
      ),
    )
  const columns = [
    timed ? 'Time until it feels it (hours)' : 'Links from the failure',
    capital(domain[0]),
    ...(t.combined ? ['Capabilities inside that feel it', 'Capabilities inside'] : []),
  ]
  const out: Headline[] = []
  const make = (text: string, list: readonly Node[], rule: string, until = end) =>
    out.push(say(text, [from, ...list], how(rule), columns, rows(list, until)))

  const late = Math.min(...leaves.flatMap((l) => (own.has(l) ? [] : (time.get(l) ?? []))), Infinity)
  if (!hit.length)
    return [
      say(
        told(
          t,
          `if ${name} stays down, no other ${leaf[0]} feels it${late < Infinity ? ` within ${timed ? longTime(end) : count(end, 'step')}` : ''}`,
        ),
        [from],
        how(
          late < Infinity
            ? `The first other one feels it after ${timed ? longTime(late) : count(late, 'step')}.`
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
    const rest = leaves.length - own.size
    make(
      list.length
        ? say2(
            `if ${name} stays down, ${part(list.length, rest, ['other ' + leaf[0], 'other ' + leaf[1]])} ${feel(list.length)} ${when}`,
            `if ${name} stays down, ${others(list.length)} ${feel(list.length)} ${when}`,
            `if ${name} stays down, ${capabilities(list.length)} ${feel(list.length)} ${when}`,
          )
        : say2(`if ${name} stays down, no other ${leaf[0]} feels it ${when}`),
      list,
      list.length
        ? `The rows are the ${capabilities(list.length)} with a time of ${timed ? longTime(now) : count(now, 'link')} or less.`
        : `No other one has a time of ${timed ? longTime(now) : count(now, 'link')} or less.`,
      now,
    )
  } else {
    const day = timed ? 24 : 4
    const soon = within(1),
      later = within(day)
    const [first, second] = timed ? ['within 1 hour', 'within 1 day'] : ['directly', 'within 4 steps']
    if (soon.length && later.length > soon.length)
      make(
        say2(
          `if ${name} stays down, ${others(soon.length)} ${feel(soon.length)} ${first} and ${later.length} ${second}`,
          `if ${name} stays down, ${capabilities(soon.length)} ${feel(soon.length)} ${first} and ${later.length} ${second}`,
          `if ${name} stops, ${capabilities(soon.length)} ${feel(soon.length)} ${first} and ${later.length} ${second}`,
          less(`if ${name} stays down, ${capabilities(later.length)} ${feel(later.length)} ${second}`),
        ),
        later,
        `The rows are the ${capabilities(later.length)} with a time of ${timed ? '24 hours' : '4 links'} or less, and ${soon.length} of them ${one(soon.length, 'has', 'have')} ${timed ? '1 hour or less' : '1 link'}.`,
        day,
      )
    else if (later.length)
      make(
        say2(
          `if ${name} stays down, ${others(later.length)} ${feel(later.length)} ${soon.length ? first : second}`,
          `if ${name} stays down, ${count(later.length, 'other')} ${feel(later.length)} ${soon.length ? first : second}`,
        ),
        later,
        `The rows are the ${capabilities(later.length)} with a time of ${timed ? (soon.length ? '1 hour' : '24 hours') : soon.length ? '1 link' : '4 links'} or less.`,
        soon.length ? 1 : day,
      )
    else
      make(
        say2(
          `if ${name} stays down, ${others(hit.length)} ${feel(hit.length)} within ${timed ? '1 week' : '6 steps'}${timed ? ', but none on the first day' : ''}`,
          `if ${name} stays down, ${others(hit.length)} ${feel(hit.length)} within ${timed ? '1 week' : '6 steps'}`,
          `if ${name} stays down, ${count(hit.length, 'other')} ${feel(hit.length)} within ${timed ? '1 week' : '6 steps'}`,
        ),
        hit,
        `The rows are the ${capabilities(hit.length)} with a time of ${timed ? '168 hours' : '6 links'} or less.`,
      )
    // One part that feels it is enough for a visible capability, so the lowest level has the number that is fair.
    if (t.combined && later.length) {
      const n = inside(hit, day)
      make(
        say2(
          `if ${name} stays down, ${part(n, all, lowestNoun(atlas))} ${feel(n)} ${second}`,
          `if ${name} stays down, ${lowest(n)} ${feel(n)} ${second}`,
          `if ${name} stops, ${lowest(n)} ${feel(n)} ${second}`,
        ),
        later,
        `The sum of the capabilities that feel it in the rows is ${decimal(n)}.`,
        day,
      )
    }
  }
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
        rows(firsts, end),
      ),
    )
  }
  const quickest = hit.filter((l) => time.get(l) === time.get(hit[0]))
  const after = timed ? `after ${duration(time.get(hit[0])!)}` : 'directly'
  if (!t.combined && !open && time.get(hit[0])! > 0 && quickest.length < hit.length)
    make(
      quickest.length < 4
        ? say2(
            `if ${name} stops, ${listed(namesOf(atlas, quickest))} ${one(quickest.length, 'is', 'are')} the first to feel it, ${after}`,
            less(
              `if ${name} stops, ${capabilities(quickest.length)} ${one(quickest.length, 'is', 'are')} the first to feel it, ${after}`,
            ),
          )
        : say2(`if ${name} stops, ${capabilities(quickest.length)} are the first to feel it, ${after}`),
      quickest,
      'The rows have the shortest time of all.',
    )
  return out
}

/** What stops in the picture: the chosen capability, or the one above it when only that one has links. */
function stoppedOf(t: Telling) {
  const chosen = t.setting('system') ? undefined : t.atlas.find(String(t.setting('capability')))
  return chosen && startOf(t.atlas, chosen)
}

/** The simulation that the picture shows. The atlas keeps it, so it takes no time here. */
function failureOf(t: Telling): Simulation {
  const o = {
    tolerance: t.maybe('limit')?.id ?? Infinity,
    restart: t.maybe('restart')?.id ?? 0,
    measure: t.maybe('weight')?.id ?? (false as const),
  }
  const chosen = String(t.setting('capability'))
  const id = String(t.setting('system') || (stoppedOf(t)?.start.id ?? chosen))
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
  const why = stoppedOf(t)?.why
  const failed = full.find(fault.id)
  const name = failed ? nameOf(full, failed) : fault.name
  // The simulation counts the last level of the full model, also when the picture shows a higher one.
  const lowest = lowestNoun(full)
  const capabilities = counting(lowest)
  const others = countingOthers(lowest)
  /** The same without the level, for a long name. The proof tells the level. */
  const brief = counting(['capability', 'capabilities'])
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
    (why ? ' ' + why : '') +
    (t.combined
      ? ' The rows are capabilities at the lowest level of the model, and the picture shows a higher one.'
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
    const short = system ? brief(n) : n ? `${brief(n).replace(' ', ' other ')}` : what
    out.push(
      say(
        fit(
          ...[what, short].map((w) =>
            now
              ? `${upper(duration(now))} after ${name} stops, ${w} ${are} down`
              : `When ${name} stops, ${w} ${are} down at once`,
          ),
        ),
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
          ? fit(
              ...[capabilities, brief].map((some) =>
                upper(
                  `${stop}, ${some(own.size)} ${one(own.size, 'stops', 'stop')} with it and ${decimal(hit.length)} more ${one(hit.length, 'follows', 'follow')}`,
                ),
              ),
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
                `${stop}, ${part(hit.length, rest, ['other ' + lowest[0], 'other ' + lowest[1]])} ${one(hit.length, 'stops', 'stop')} too`,
              ),
              upper(`${stop}, ${others(hit.length)} ${one(hit.length, 'stops', 'stop')} too`),
              upper(`${stop}, ${counting(lowest)(hit.length)} ${one(hit.length, 'stops', 'stop')} too`),
              upper(
                `${stop}, ${countingOthers(['capability', 'capabilities'])(hit.length)} ${one(hit.length, 'stops', 'stop')} too`,
              ),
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
    // One without a tolerance can be down too long as well.
    const open = s.outages.filter((o) => o.tolerance === undefined).length
    const least = open ? 'at least ' : ''
    out.push(
      say(
        fit(
          ...[capabilities, brief].flatMap((some) => [
            upper(
              `${stop}, ${least}${some(late.size)} ${one(late.size, 'is', 'are')} down longer than ${one(late.size, 'its', 'their')} tolerance`,
            ),
            upper(`${stop}, ${least}${some(late.size)} ${one(late.size, 'is', 'are')} down too long`),
          ]),
        ),
        nodes([...late.values()]),
        how(
          `The rows are the ${capabilities(late.size)} that ${one(late.size, 'is', 'are')} down for more hours than their ${lower(limit.label)} permits.${open ? ` ${open} of the ${s.outages.length} that stop ${one(open, 'has', 'have')} no ${lower(limit.label)}.` : ''}`,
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
        fit(
          ...[capabilities, brief].map(
            (some) =>
              `${upper(duration(s.until))} after ${name} stops for ${time}, ${some(down.length)} ${one(down.length, 'is', 'are')} still down`,
          ),
        ),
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
  // The picture says when no other failure stops as many. The rows are all of them, so a reader can compare.
  if (!system && t.scene.findings.some((f) => /, it is the worst of [\d,]+ failures/.test(f.text))) {
    const { atlas: at, all } = rivals(t.atlas, fault.id, {
      tolerance: limit?.id ?? Infinity,
      restart: t.maybe('restart')?.id ?? 0,
      measure: t.maybe('weight')?.id ?? (false as const),
    })
    const things = failedThings(at, all)
    const hours = damage(all[0])
    if (all.length > 1)
      out.push(
        say(
          fit(
            told(t, `of the ${things}, none does more damage than ${name}: ${hours} down`),
            told(t, `of the ${things}, none does more damage than ${name}`),
            told(t, `no other stop of ${time} does more damage than one of ${name}`),
          ),
          nodes([{ id: fault.id }]),
          `CapViz lets each of the ${things} stop in turn for ${time}, with all that is inside it. The damage is the hours down of all capabilities together. It is ${hours} for ${name}, and less for each other one. The rows are all of them, the worst one first.`,
          ['Hours down in all', 'Others that stop', 'Down too long'],
          all.map((r) => id(r, Number(r.hours.toFixed(1)), r.others, r.breaches)),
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
  // With many groups, the domains stand on the surface, as in the picture.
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
  // The view reads the word for the state and the date of the end. Nobody knows the support of the other systems.
  const state = (i: Item) => supportOf(atlas, set, i)
  const stated = set.items.some((i) => state(i) !== undefined)
  const dark = items.filter((i) => state(i) === undefined)
  const words = [...new Set(dark.flatMap((i) => (i.state ? [plain(i.state)] : [])))]
  const doubt =
    dark.length && stated
      ? ` The model does not say if ${counting(kind)(dark.length)} ${one(dark.length, 'has', 'have')} support.` +
        (words.length
          ? ` CapViz does not know ${one(words.length, 'this word', 'these words')} for a state: ${listed(words, 6)}.`
          : '')
      : ''
  const ends = items.filter((i) => state(i) === 2)
  const old = items.filter((i) => state(i) === 1)
  // `Eliminate` is a decision, and it does not say that the support has ended.
  const decided = ends.filter((i) => isDecided(atlas, set, i))
  const ending = (list: readonly Item[], own: string, more: string) => {
    const go = list.filter((i) => decided.includes(i)).length
    return !go ? own : go === list.length ? more : `${own} or ${more}`
  }
  const areAt = ending(ends, 'are at the end of support', 'must go')
  const thatAre = ending(ends, 'at the end of their support', 'that must go')
  // `Supported` with a date in the next months is not ageing.
  const soon = old.filter((i) => endsSoon(atlas, set, i) && !severity(i.state)).length
  const lose = `${one(old.length, 'loses', 'lose')} support within ${soonMonths} months`
  const areOld = !soon
    ? `${one(old.length, 'is', 'are')} ageing`
    : soon === old.length
      ? lose
      : `are ageing or ${lose}`
  // Work by hand, or a system that nobody supports, has no end of support.
  const without = items.filter((i) => state(i) === 3).length

  // The sentence counts the systems, so each one has its row, the one with the nearest end first.
  const group = (list: readonly Item[]) => {
    const ending = set.dated && list.some((i) => i.end !== undefined)
    const rows = [...list].sort(
      (a, b) => (a.end ?? Infinity) - (b.end ?? Infinity) || on.get(b)!.length - on.get(a)!.length,
    )
    return {
      above: columns.filter((c) => below(c, list).length),
      rows: rows.map((i): ProofRow => {
        const own = on.get(i)!
        const end = i.end === undefined ? '' : month(i.end)
        const names = own.map((c) => c.name).join('; ')
        return { name: i.name, values: [i.state, ...(ending ? [end] : []), own.length, names] }
      }),
      columns: ['State', ...(ending ? ['End'] : []), `Number of ${nouns}`, capital(nouns)],
    }
  }
  if (ends.length) {
    const { most, all: top } = tops(ends, (i) => on.get(i)!.length)
    const { above, rows, columns: names1 } = group(ends)
    if (ends.length > 1)
      out.push(
        say(
          text(
            `${part(ends.length, items.length, kind)} ${areAt}, and ${share(above.length)} ${one(above.length, 'stands', 'stand')} on them`,
          ),
          above,
          how(
            `The rows are the ${ends.length} ${systems} ${ending(ends, 'at the end of support', 'that must go')}, with the ${nouns} that stand on each.`,
          ),
          names1,
          rows,
        ),
      )
    const stand = `${share(most)} ${one(most, 'stands', 'stand')} on`
    out.push(
      say(
        top.length === 1
          ? text(
              `${plain(top[0].name)} ${ending(top, 'is at the end of its support', 'must go')}, and ${stand} it`,
            )
          : fit(
              text(
                `${itemNames(top)} ${ending(top, 'are at the end of their support', 'must go')}, and ${stand} each`,
              ),
              text(
                `${itemNames(top)} ${ending(top, 'are at the end of support', 'must go')}, and carry ${things(most)} each`,
              ),
              text(
                `${top.length} ${systems} ${ending(top, 'at the end of their support', 'that must go')} carry ${things(most)} each`,
              ),
            ),
        columns.filter((c) => below(c, top).length),
        how(
          top.length === 1
            ? `The rows are the ${things(most)}. No other ${system} ${ending(ends, 'at the end of its support', 'that must go')} carries more.`
            : `The rows are the ${systems} ${thatAre}, with the number of ${nouns} that stand on each.`,
        ),
        top.length === 1
          ? [`${capital(systems)} ${ending(ends, 'at the end of support', 'that must go')}`]
          : itemColumns,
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
                `${nameOf(atlas, worst.all[0])} stands on ${worst.most} ${systems} ${thatAre}, more than any other ${noun}`,
              )
            : fit(
                text(
                  `${listed(namesOf(atlas, worst.all))} each stand on ${worst.most} ${systems} ${thatAre}`,
                ),
                text(`${things(worst.all.length)} each stand on ${worst.most} ${systems} ${thatAre}`),
              ),
          worst.all,
          how(`Each row is a ${noun}, with the number of these ${systems} that it stands on.`),
          [`Number of ${systems} ${ending(ends, 'at the end of support', 'that must go')}`, 'Names'],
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
  } else if (stated && (old.length || !dark.length)) {
    const { above, rows, columns: names1 } = group(old)
    out.push(
      say(
        old.length
          ? fit(
              ...(dark.length || items.length < 2
                ? []
                : [
                    told(
                      t,
                      `no ${system} is at the end of its support, but ${old.length < items.length ? `${old.length} of ${items.length}` : 'all'} ${areOld}, below ${share(above.length)}`,
                    ),
                  ]),
              told(
                t,
                `${part(old.length, items.length, kind)} ${areOld}, and ${share(above.length)} ${one(above.length, 'stands', 'stand')} on ${one(old.length, 'it', 'them')}`,
              ),
              ...(soon ? [told(t, `${part(old.length, items.length, kind)} ${areOld}`)] : []),
            )
          : told(
              t,
              items.length < 2
                ? `the only ${system} is not at the end of its support`
                : `${none(items.length, kind)} is at the end of its support${without ? `, but ${without} ${one(without, 'has', 'have')} no support` : ''}`,
            ),
        above,
        how(
          old.length
            ? `The ${one(old.length, 'row is', 'rows are')} the ${counting(kind)(old.length)} that ${areOld}, with the ${nouns} that stand on ${one(old.length, 'it', 'each')}.`
            : `The rows are the ${systems} with their state.`,
        ),
        old.length ? names1 : itemColumns,
        old.length ? rows : items.map(itemRow),
      ),
    )
  }
  if (dark.length) {
    const who = one(items.length, `the only ${system}`, `${dark.length} of the ${allSystems(items.length)}`)
    const known = items.filter((i) => !dark.includes(i))
    out.push(
      say(
        !stated
          ? fit(
              told(
                t,
                `the model does not say which ${systems} have support, so nobody can see the old ones`,
              ),
              told(t, `the model does not say which ${systems} have support`),
            )
          : ends.length || old.length
            ? told(t, `the model does not say if ${who} ${one(dark.length, 'has', 'have')} support`)
            : fit(
                told(
                  t,
                  `${known.length ? `no ${system} with a known state is at the end of its support, but ` : ''}${who} ${one(dark.length, 'has', 'have')} no known state`,
                ),
                told(t, `the model does not say if ${who} ${one(dark.length, 'has', 'have')} support`),
              ),
        [],
        `The rows are the ${systems} without a state that CapViz knows. Add a state or a date for the end of support to each one.${doubt}${stands}${combinedNote(t)}`,
        itemColumns,
        dark.map(itemRow),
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
          wide.length > 1
            ? text(`${wide.length} ${systems} carry ${share(most)} each, more than any other ${system}`)
            : text(`${itemNames(wide)} carries ${share(most)}, more than all others`),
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

/** One capability, and what touches it directly, also from outside an opened part. */
const compass: Teller = (t) => {
  const { atlas } = t
  const { wide } = atlas
  const me = wide.find(String(t.setting('capability') ?? atlas.leaves[0].id))?.leaves[0] ?? wide.leaves[0]
  const name = nameOf(atlas, me)
  const west = wide.links.filter((l) => l.to === me),
    east = wide.links.filter((l) => l.from === me)
  // The compass also points out of an opened part, so its sentences are about the full model.
  const text = (words: string, named = true) => sentence(words, named)
  const leaf = leafNoun(atlas),
    others = countingOthers(leaf)
  const note = combinedNote(
    t,
    `One of them needs another one when a part of it does. Each two of them count as one link in each direction.`,
  )
  const open = openedOf(atlas)
  const isOut = (n: Node) => !atlas.find(n.id)
  const away = [...west.map((l) => l.from), ...east.map((l) => l.to)].filter(isOut).length
  const how = (rule: string) =>
    rule +
    (open && away
      ? ` ${count(away, 'row')} ${one(away, 'is', 'are')} outside ${nameOf(atlas.full, open)}.`
      : '') +
    note
  const out: Headline[] = []
  const rows = [
    ...east.map((l) => rowOf(atlas, l.to, `needs ${name}`, l.delay)),
    ...west.map((l) => rowOf(atlas, l.from, `${name} needs it`, l.delay)),
  ]
  const columns = ['Direction', 'Delay (hours)']
  const nodes = [me, ...east.map((l) => l.to), ...west.map((l) => l.from)]
  const need = (n: number) => one(n, 'needs', 'need')
  if (wide.leaves.length < 2) return []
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
          `Each row is one direct link. In ${count(east.length, 'row')}, another ${leaf[0]} needs ${name}, and in ${west.length}, ${name} needs another one.`,
        ),
        columns,
        rows,
      ),
    )
  // A supplier can be a group, and one part of it is not enough to stop its customers.
  const wave = wide.memo('wave ' + me.id, () => chainOf(wide).reach(me))
  const soon = (l: Node) => (wave.at(l) ?? Infinity) <= 4
  const fast = east
    .filter((l) => l.delay !== undefined && l.delay <= 4 && soon(l.to))
    .sort((a, b) => a.delay! - b.delay!)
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
            `${count(fast.length, leaf[0], leaf[1])} ${one(fast.length, 'feels', 'feel')} a stop of ${name} within 4 hours`,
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
  const poor = south ? below.filter((i) => supportOf(atlas, south, i) === 2) : []
  const gone = poor.some((i) => isDecided(atlas, south!, i))
  if (poor.length)
    out.push(
      say(
        fit(
          text(
            `${name} stands on ${itemNames(poor)}, which ${gone ? 'must go' : `${one(poor.length, 'is', 'are')} at the end of ${one(poor.length, 'its', 'their')} support`}`,
          ),
          text(
            `${name} stands on ${counting(itemNoun(south, 'systems'))(poor.length)} ${gone ? 'that must go' : `at the end of ${one(poor.length, 'its', 'their')} support`}`,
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

/** The work that nobody outside sees. The view decides what is below the water, and how deep. */
const iceberg: Teller = (t) => {
  const { atlas } = t
  const { parts, dry, home, level, rule: how, steps, unknown } = depthsOf(t)
  const leaf = capabilitiesAt(level),
    capabilities = counting(leaf)
  const sight = sightOf(t)
  // Without an amount above zero, there is no share to tell.
  const amounts = t.maybe('size')
  const size = amounts && parts.some((l) => (amounts.of(l) ?? 0) > 0) ? amounts : undefined
  const worth = (l: Node) => (size ? Math.max(0, size.of(l) ?? 0) : 1)
  const text = (words: string, named = false) => told(t, words, named)
  const all = total(parts.map(worth))
  const share = (nodes: readonly Node[]) => shareOf(total(nodes.map(worth)), all)
  // Without all amounts, a percentage is a part of the amounts that the model has.
  const blank = size ? parts.filter((l) => size.of(l) === undefined).length : 0
  const what = size ? `the ${blank ? 'known ' : ''}${lower(size.label)}` : `the ${leaf[1]}`
  /** True when the model has an amount for one of them. Without one, their share is not known. */
  const paid = (nodes: readonly Node[]) => !!size && nodes.some((l) => size.of(l) !== undefined)
  const seenBy = t.maybe('seen')
  const columns = [...(size ? [head(size)] : []), ...(seenBy ? [head(seenBy)] : [])]
  const row = (l: Node) => rowOf(atlas, l, ...(size ? [size.of(l)] : []), ...(seenBy ? [seenBy.of(l)] : []))
  const heavy = (list: readonly Node[]) => [...list].sort((a, b) => worth(b) - worth(a))
  const above = new Set(dry)
  // A capability without a value is not out of sight: nobody knows it.
  const dark = parts.filter((l) => unknown.has(l))
  const under = parts.filter((l) => !above.has(l) && !unknown.has(l))
  const rule = /^Visib/.test(how)
    ? `A capability is in sight when “${seenBy!.label}” is ${seenBy!.text((seenBy!.low + seenBy!.high) / 2)} or more.`
    : /^The first step/.test(how)
      ? 'The model does not say what the customer sees. Only the first step of each journey is above the water.'
      : 'The model does not say what the customer sees. A capability that no other one needs is above the water.'
  const absent = blank
    ? ` ${capabilities(blank)} ${one(blank, 'has', 'have')} no ${lower(size!.label)}.`
    : ''
  const note =
    absent + valueNote(t, ...(t.combined && !realOf(t).hidden ? [size, seenBy] : [])) + hiddenNote(t)
  if (!under.length && !dark.length)
    return [
      say(
        text(sight.above(`${sight.seen ? 'each of the ' : ''}${capabilities(parts.length)}`, parts.length)),
        seenAs(t, parts),
        `${rule} That is each row.${note}`,
        columns,
        parts.map(row),
      ),
    ]
  const out: Headline[] = []

  const top = atlas.find(String(t.setting('top')))
  if (top) {
    const chain = [
      ...supportFor(
        t,
        dry.filter((l) => home(l) === top),
      ),
    ]
    const open = chain.some((l) => unknown.has(l))
    // Without data about the customer, all that it needs is below the water.
    const behind = sight.seen ? ' ' + sight.behind : ''
    out.push(
      say(
        open
          ? text(
              `${nameOf(atlas, top)} needs ${capabilities(chain.length)}, directly or through others`,
              true,
            )
          : chain.length
            ? fit(
                text(
                  `${nameOf(atlas, top)} needs ${capabilities(chain.length)}${behind}${size ? `, with ${share(chain)} of ${what}` : ''}`,
                  true,
                ),
                text(`${nameOf(atlas, top)} needs ${capabilities(chain.length)}${behind}`, true),
              )
            : text(`${nameOf(atlas, top)} needs no other ${leaf[0]}${behind}`, true),
        [top, ...seenAs(t, chain)],
        `The rows are all that ${nameOf(atlas, top)} needs, directly or through others. ${rule}${note}`,
        columns,
        heavy(chain).map(row),
      ),
    )
  }
  const seenOrNot = dry.length + under.length
  const hidden = dark.length
    ? `${partOf(under.length, seenOrNot, leaf)} with a value`
    : part(under.length, parts.length, leaf)
  // The view rounds the part above the water, so the other part is the rest of 100%.
  const rest = 100 - Math.round((100 * total(dry.map(worth))) / (all || 1))
  const below = dark.length || rest <= 0 || rest >= 100 ? share(under) : rest + '%'
  if (under.length)
    out.push(
      say(
        paid(under)
          ? fit(
              ...(dark.length
                ? // The ones that nobody knows can also be out of sight.
                  [text(`at least ${below} of ${what} is ${sight.inWork}`)]
                : [
                    text(`${below} of ${what} is ${sight.inWork}: ${hidden}`, true),
                    ...(sight.seen
                      ? [
                          text(
                            `${below} of ${what} is in ${hidden}, which ${sight.goal} does not see`,
                            true,
                          ),
                        ]
                      : []),
                  ]),
              text(`${below} of ${what} is ${sight.inWork}`, true),
            )
          : text(sight.under(hidden, under.length)),
        seenAs(t, under),
        paid(under)
          ? `The sum of the ${under.length > 1 ? decimal(under.length) + ' rows' : 'one row'} is ${size!.text(total(under.map(worth)))} of ${size!.text(all)}. ${rule}${note}`
          : `The rows are the ${capabilities(under.length)}. ${rule}${note}`,
        columns,
        heavy(under).map(row),
      ),
    )
  else if (dry.length && dark.length)
    out.push(
      say(
        text(sight.above(`${part(dry.length, dry.length, leaf)} with a value`, dry.length)),
        seenAs(t, dry),
        `${rule} That is each row.${note}`,
        columns,
        dry.map(row),
      ),
    )
  if (dark.length)
    out.push(
      say(
        text(
          sight.seen
            ? `it is not known if ${sight.goal} sees ${dark.length < parts.length ? partOf(dark.length, parts.length, leaf) : `any of the ${capabilities(parts.length)}`}`
            : `other capabilities need each of the ${capabilities(parts.length)}`,
        ),
        seenAs(t, dark),
        (seenBy
          ? `The rows have no value for “${seenBy.label}”.`
          : 'The model does not say what is in sight.') +
          (paid(dark) ? ` They take ${share(dark)} of ${what}.` : '') +
          note,
        columns,
        heavy(dark).map(row),
      ),
    )
  const carried = new Map([...carryOf(t).above].filter(([l]) => !unknown.has(l)))
  const { most, all: key } = tops([...carried.keys()], (l) => carried.get(l)!)
  if (key.length && most > 1 && dry.length > 1) {
    const names = namesOf(atlas, key)
    const need = `${partOf(most, dry.length, leaf)} ${sight.top}`
    out.push(
      say(
        fit(
          ...(key.length > 2
            ? []
            : sight.seen
              ? [
                  text(`${need} need ${listed(names)}, which ${sight.goal} does not see`),
                  text(`${need} need ${listed(names)}`),
                ]
              : [text(`${listed(names)} ${one(key.length, 'supports', 'support')} ${need}`)]),
          ...(sight.seen
            ? [
                less(text(`${need} need the same ${capabilities(key.length)} behind them`)),
                less(text(`${need} need the same ${key.length} behind them`)),
              ]
            : [
                less(
                  text(
                    `${capabilities(key.length)} ${one(key.length, 'supports', 'each support')} ${need}`,
                  ),
                ),
              ]),
        ),
        seenAs(t, key),
        `Each row is below the water, with the number of capabilities above it that need the row, directly or through others. ${rule}${note}`,
        [`${capital(leaf[1])} above the water that need it`, ...columns],
        [...carried.keys()]
          .sort((a, b) => carried.get(b)! - carried.get(a)! || worth(b) - worth(a))
          .map((l) => rowOf(atlas, l, carried.get(l), ...row(l).values)),
      ),
    )
  }
  // One of the capabilities without a value can have a larger amount below the water.
  if (size && !top && !dark.length) {
    const large = tops(under, worth)
    if (large.all.length === 1 && large.most > 0 && under.length > 1)
      out.push(
        say(
          fit(
            ...(sight.seen
              ? [
                  text(
                    `${nameOf(atlas, large.all[0])} has the largest ${blank ? 'known ' : ''}${lower(size.label)} ${sight.behind}: ${size.text(large.most)}`,
                    true,
                  ),
                  text(
                    `${sight.goal} does not see ${nameOf(atlas, large.all[0])}, with ${size.text(large.most)} of ${lower(size.label)}`,
                  ),
                  text(
                    `${sight.goal} does not see ${nameOf(atlas, large.all[0])}, with ${size.text(large.most)}`,
                  ),
                ]
              : [
                  ...[`: ${size.text(large.most)}`, ''].map((end) =>
                    text(
                      `${nameOf(atlas, large.all[0])} has the largest ${blank ? 'known ' : ''}${lower(size.label)} of the ones ${sight.behind}${end}`,
                      true,
                    ),
                  ),
                ]),
          ),
          seenAs(t, large.all),
          `The first row has the largest value of all ${decimal(under.length)} below the water. ${rule}${note}`,
          columns,
          heavy(under).map(row),
        ),
      )
  }
  const loose = under.filter((l) => !steps.has(l))
  if (loose.length)
    out.push(
      say(
        fit(
          ...[capabilities(loose.length), decimal(loose.length)].map((some) =>
            text(
              `${some} ${one(loose.length, 'has', 'have')} no ${dark.length ? 'known ' : ''}path to ${sight.goal}${paid(loose) ? `, and ${one(loose.length, 'takes', 'take')} ${share(loose)} of ${what}` : ''}`,
              true,
            ),
          ),
        ),
        seenAs(t, loose),
        `No way of links leads from these rows to one that is ${dark.length ? 'known to be ' : ''}above the water. ${rule}${note}`,
        columns,
        heavy(loose).map(row),
      ),
    )
  return out
}

/** The loops of links, and the cuts that open them. */
const clockwork: Teller = (t) => {
  const { atlas } = t
  const { net, units, mine, level, size } = worksOf(t)
  const leaf = capabilitiesAt(level),
    capabilities = counting(leaf)
  // An opened part can wait for a loop that goes on outside it. Then only its own capabilities count.
  const open = mine.size < net.nodes.length
  const own = (nodes: Iterable<Node>) => [...nodes].filter((x) => mine.has(x) && !net.groups.has(x))
  // The view keeps this result in the atlas, because it takes time.
  const w = loopsOf(t)
  const { loops, cuts, trains } = w
  const written = net.links.filter((l) => !l.part)
  const note = ` ${aLink}${hiddenNote(t) || combinedNote(t)}`
  const text = (words: string, named = true) => told(t, words, named)
  const cutRow = (l: Link): ProofRow => ({
    id: l.to.id,
    name: `${rowName(atlas, l.to)} needs ${rowName(atlas, l.from)}`,
    values: [l.delay],
  })
  const wait = (n: number) => one(n, 'waits', 'wait')
  if (!loops.length) {
    const out = size
      ? [
          say(
            open
              ? told(t, `no ${leaf[0]} waits for a loop`)
              : told(
                  t,
                  `no ${leaf[0]} waits for itself: the ${links(size)} ${one(size, 'makes', 'make')} no loop`,
                ),
            [],
            `CapViz follows each link from the one that supplies to the one that needs it. No way comes back to its start.${note}`,
            ['Delay (hours)'],
            written.map(cutRow),
          ),
        ]
      : []
    const chain = own(trains[0] ?? [])
    if (chain.length > 2)
      out.push(
        say(
          fit(
            text(
              `the longest chain has ${capabilities(chain.length)}, from ${nameOf(atlas, chain[0])} to ${nameOf(atlas, chain[chain.length - 1])}`,
              false,
            ),
            text(
              `the longest chain has ${capabilities(chain.length)}, up to ${nameOf(atlas, chain[chain.length - 1])}`,
              false,
            ),
            text(`the longest chain has ${capabilities(chain.length)}`, false),
          ),
          seenAs(t, chain),
          `Each row supplies the next one. Another chain can have the same length.${note}`,
          ['Place in the chain'],
          chain.map((l, i) => rowOf(atlas, l, i + 1)),
        ),
      )
    return out
  }
  const inside = own(loops.flatMap((l) => l.nodes))
  const behind = own(w.behind)
  const places = own(units)
  const now = waitsAt(t, 0)
  const all = now.length
  const out: Headline[] = []
  const loopOf = new Map(loops.flatMap((l, i) => l.nodes.map((n) => [n, i + 1] as const)))
  const rows = [
    ...inside.map((l) => rowOf(atlas, l, `in loop ${loopOf.get(l)}`)),
    ...behind.map((l) => rowOf(atlas, l, 'behind a loop')),
  ]
  const done = Number(t.setting('cuts') ?? 0)
  if (done) {
    const gone = cuts.list.slice(0, done)
    const still = waitsAt(t, done)
    const left = still.length
    const stuck = waitingAt(t, done).inside
    const without = done > 1 ? links(done) : link[0]
    out.push(
      say(
        left
          ? fit(
              ...[part(left, places.length, leaf), decimal(left)].map((some) =>
                text(
                  `without the first ${without}, ${some} still ${wait(left)} for a loop, and now it is ${decimal(all)}`,
                  false,
                ),
              ),
            )
          : text(
              `without the first ${without}, no ${leaf[0]} waits for a loop, and now it is ${decimal(all)}`,
              false,
            ),
        seenAs(t, left ? still : gone.flatMap((l) => [l.from, l.to])),
        `${left ? `The rows are the ${capabilities(left)}.` : 'The rows are the links to cut.'} These are gone: ${gone.map((l) => cutRow(l).name).join('; ')}.${note}`,
        left ? ['Place'] : ['Delay (hours)'],
        left
          ? still.map((l) => rowOf(atlas, l, stuck.has(l) ? 'in a loop' : 'behind a loop'))
          : gone.map(cutRow),
      ),
    )
  }
  // An open part can wait for a loop that has none of its capabilities.
  const near = open ? loops.filter((l) => l.nodes.some((x) => mine.has(x))) : loops
  const outside = near.some((l) => l.nodes.some((x) => open && !mine.has(x)))
  const goes = one(near.length, ' that goes on outside it', ' that go on outside it')
  const where = (near.length === 1 ? 'in one loop' : `in ${near.length} loops`) + (outside ? goes : '')
  const more = `${decimal(behind.length)} more ${wait(behind.length)}`
  const after = near.length < loops.length ? 'for a loop' : `behind ${one(near.length, 'it', 'them')}`
  const n = inside.length
  const some = one(n, 'is', 'wait for each other')
  out.push(
    say(
      !n
        ? text(`no loop goes through it, but ${capabilities(all)} ${wait(all)} for one outside it`)
        : behind.length
          ? fit(
              text(
                `${capabilities(n)} ${outside ? one(n, 'is', 'are') : some} ${where}, and ${more} ${after}`,
              ),
              text(
                `${capabilities(n)} ${one(n, 'is', 'are')} ${where.replace(goes, '')}, and ${more} ${after.replace(/ (it|them)$/, '')}`,
              ),
            )
          : text(
              `${part(n, places.length, leaf)} ${outside ? one(n, 'is', 'are') : some} ${where}`,
              n < places.length,
            ),
      seenAs(t, now),
      `In a loop, each one needs another one in the same loop, so none can start first. ${n ? `The rows are the ${decimal(n)} in a loop${behind.length ? ` and the ${decimal(behind.length)} that need one of them` : ''}.` : 'The rows wait for a loop outside the part.'}${note}`,
      ['Place'],
      rows,
    ),
  )
  const c = cuts.list.length
  const these = c < size ? `${decimal(c)} of ${links(size)}` : every(c, link)
  out.push(
    say(
      open
        ? text(`cut ${these}, and nothing in this part waits for a loop`, false)
        : text(`cut ${these} between ${leaf[1]}, and no loop is left`, false),
      seenAs(
        t,
        cuts.list.flatMap((l) => [l.from, l.to]),
      ),
      `The rows are the links to cut, the best one first. When they are gone, the others make no loop.${open ? ' The count has the links that this part waits for, also those outside it.' : ''}${note}`,
      ['Delay (hours)'],
      cuts.list.map(cutRow),
    ),
  )
  if (!done && c > 1 && cuts.until[0] === 1) {
    const [first] = cuts.list
    const still = new Set(waitsAt(t, 1))
    const start = now.filter((l) => !still.has(l))
    const free = start.length
    // One capability that can start is no reason for a sentence when many still wait.
    if (free > 1) {
      const names = [nameOf(atlas, first.to), nameOf(atlas, first.from)]
      const cut = `when ${names[0]} no longer needs ${names[1]}`
      out.push(
        say(
          fit(
            text(`${cut}, ${capabilities(free)} can start`, false),
            text(`${cut}, ${decimal(free)} capabilities can start`, false),
            less(text(`${cut}, ${decimal(free)} can start`, false)),
          ),
          seenAs(t, start),
          `Without this link, the rows wait for no loop. ${capabilities(all)} ${wait(all)} now, and ${decimal(all - free)} without it.${note}`,
          [],
          start.map((l) => rowOf(atlas, l)),
        ),
      )
    }
  }
  if (n && behind.length && all < places.length)
    out.push(
      say(
        fit(
          text(
            `${part(all, places.length, leaf)} are in a loop or wait for one: ${shareOf(all, places.length)} of ${openedOf(atlas) ? 'it' : 'the model'}`,
          ),
          text(`${part(all, places.length, leaf)} are in a loop or wait for one`),
        ),
        seenAs(t, now),
        `The rows are the ${decimal(n)} in a loop and the ${decimal(behind.length)} behind one.${note}`,
        ['Place'],
        rows,
      ),
    )
  return out
}

/** What a part takes with it, and what both sides need. */
const division: Teller = (t) => {
  const { atlas } = t
  const { parts, level } = realOf(t)
  const leaf = capabilitiesAt(level),
    capabilities = counting(leaf)
  const splits = splitsOf(t)
  const s = splits.find((x) => x.value === t.setting('part')) ?? firstSplit(splits, parts.length)
  // When all leaves, nothing stays that could need a copy.
  if (s.part.length === parts.length && !s.common.length) return []
  const size = t.maybe('size')
  const worth = (nodes: readonly Node[]) => total(nodes.map((l) => size?.of(l) ?? 0))
  const node = s.kind === 'domain' || s.kind === 'part' ? atlas.find(s.value) : undefined
  const name = node ? nameOf(atlas, node) : plain(s.name)
  // A part of the model is a domain, or a group in an opened part.
  const kind = s.kind === 'domain' || s.kind === 'part' ? topNoun(atlas)[0] : s.kind
  const text = (words: string, named = true) => told(t, words, named)
  const note = ` ${aLink}${realNote(t)}`
  const n = s.copies.length
  const out: Headline[] = []
  const columns = ['The copy is for', 'Links to cut']
  const copyRow = (x: (typeof s.copies)[number]) =>
    rowOf(atlas, x.node, x.leaves ? 'the rest' : name, x.ends.length)
  const copies = [...s.copies].sort((a, b) => b.ends.length - a.ends.length)
  out.push(
    n
      ? say(
          fit(
            text(
              `if ${name} leaves, ${capabilities(n)} ${one(n, 'needs', 'need')} a copy and ${s.cuts ? links(s.cuts) : 'no ' + link[0]} must be cut`,
              false,
            ),
            text(
              `without ${name}, ${capabilities(n)} ${one(n, 'needs', 'need')} a copy and ${s.cuts ? links(s.cuts) : 'no ' + link[0]} must be cut`,
              false,
            ),
            text(
              `if ${name} leaves, ${decimal(n)} capabilities ${one(n, 'needs', 'need')} a copy and ${s.cuts ? links(s.cuts) : 'no ' + link[0]} must be cut`,
              false,
            ),
            text(
              `${name} can leave only with ${count(n, 'copy', 'copies')} and ${s.cuts ? links(s.cuts) : 'no ' + link[0]} to cut`,
            ),
          ),
          seenAs(
            t,
            s.copies.map((x) => x.node),
          ),
          `The rows are the ${capabilities(n)} that both sides need. The sum of the last column is ${s.cuts}.${note}`,
          columns,
          copies.map(copyRow),
        )
      : say(
          text(`${name} can leave without a copy: no link joins it to the rest`),
          seenAs(t, s.own),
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
            `${plain(x.name)} is the easiest ${kind} to separate: ${k ? `${count(k, 'copy', 'copies')} and ${x.cuts ? links(x.cuts) : 'no ' + link[0]} to cut` : 'it needs no copy'}`,
          ),
          text(
            `${plain(x.name)} is the easiest ${kind} to separate, with ${k ? count(k, 'copy', 'copies') : 'no copy'}`,
          ),
        ),
        seenAs(t, x.own.length ? x.own : x.common),
        `Each row is one ${s.kind} that leaves alone. The first one needs the fewest copies.${note}`,
        ['Copies', 'Links to cut'],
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
  const open = (nodes: readonly Node[]) => nodes.some((l) => size?.of(l) === undefined)
  // The part can take more with it when one of its own amounts is not known.
  if (size?.unit && worth(s.own) > 0 && !open(s.own) && worth(lent) > worth(s.own)) {
    const stays = `${open(lent) ? 'at least ' : ''}${size.text(worth(lent))} that stays`
    out.push(
      say(
        fit(
          text(`${name} takes ${size.text(worth(s.own))} with it, but also needs work of ${stays}`),
          text(`${name} takes ${size.text(worth(s.own))} with it, but needs ${stays}`),
          text(`${name} takes ${size.text(worth(s.own))}, but needs ${stays}`),
        ),
        seenAs(t, [...s.own, ...lent]),
        `The numbers are sums of ${lower(size.label)}. ${capabilities(s.own.length)} ${one(s.own.length, 'leaves', 'leave')}, and ${lent.length} ${one(lent.length, 'stays', 'stay')} but ${one(lent.length, 'needs', 'need')} a copy.${realOf(t).hidden ? hiddenNote(t) : valueNote(t, size)}`,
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
  }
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
        seenAs(
          t,
          strong.all.flatMap((x) => [x.node, ...x.ends]),
        ),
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
          ? fit(
              ...[capabilities(s.part.length), decimal(s.part.length)].map((some) =>
                text(
                  `only ${s.own.length} of the ${some} of ${name} ${one(s.own.length, 'works', 'work')} for no other ${kind}`,
                  false,
                ),
              ),
            )
          : text(`${name} has no ${leaf[0]} of its own: another ${kind} uses each one`),
        seenAs(t, s.part),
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
