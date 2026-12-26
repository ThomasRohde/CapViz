import type { Node } from '../model/types.js'
import { allOf, sentence } from '../model/count.js'
import { mean } from '../scene/geometry.js'
import { allLowest, article, canBeRight, complete, isWhole, missing, percent } from './jigsaw-facts.js'
import type { Fact, Kinds } from './jigsaw-facts.js'
import { lower } from './parts.js'
import { count, decimal, list } from './view.js'
import type { Context } from './view.js'

/** The sentences below the puzzle: how large the holes are, where they are, and which one to fill first. */

const capabilities = (n: number) => count(n, 'capability', 'capabilities')
/** "1 of 4 has", "3 of 4 have". */
const have = (n: number) => (n === 1 ? 'has' : 'have')
/** Values of the scale from which a capability is important: three quarters of the way up. */
const important = 0.75

/** The first names in a sentence. A name that is in the model more than one time is in it only once. */
function named(nodes: readonly Node[], max = 3) {
  const names = [...new Set(nodes.map((n) => n.name))].slice(0, max)
  const rest = nodes.length - names.length
  return rest > 0 ? names.join(', ') + ' and ' + rest + ' more' : list(names, max)
}

/** The best that a reader can do with a sentence: the capabilities of the picture that hold these ones. */
const shown = (c: Context, nodes: readonly Node[]) => [
  ...new Set(nodes.map((l) => c.atlas.visible(l.id)!).filter(Boolean)),
]

/** The groups in which no capability has a fact, the highest group of each branch. */
function empty(c: Context, fact: Fact): Node[] {
  const { full } = c.atlas
  const out: Node[] = []
  const visit = (n: Node) => {
    if (!n.children.length) return
    if (n.leaves.every((l) => !fact.known.has(l))) out.push(n)
    else n.children.forEach(visit)
  }
  for (const d of c.atlas.domains) visit(full.find(d.id)!)
  return out
}

/** The kind with the most holes. A few capabilities have their names in the sentence. */
const hole = (fact: Fact, lost: readonly Node[], total: number) =>
  (total === 1
    ? lost[0].name + ' has no ' + fact.noun
    : lost.length > 3
      ? 'The largest hole: ' + decimal(lost.length) + ' have no ' + fact.noun
      : (lost.length === 1 ? 'This one has no ' : 'These have no ') +
        fact.noun +
        ': ' +
        list(lost.map((l) => l.name))) +
  '.' +
  (canBeRight(fact)
    ? lost.length > 3
      ? ' For some of them, that can be right.'
      : ' That can be right.'
    : '')

/** One owner for a full group gives many facts, so this is the first thing to do. The result is these groups. */
function groups(c: Context, facts: readonly Fact[], weight: (n: Node) => number): Node[] {
  const size = (list: readonly Node[]) => list.reduce((a, n) => a + n.leaves.length, 0)
  const all = facts
    .filter((f) => f.id !== 'links')
    .map((fact) => ({ fact, nodes: empty(c, fact).filter((n) => n.leaves.length > 1) }))
    // Some empty groups with a few holes each say little about a kind with hundreds of holes.
    .filter((q) => size(q.nodes) > missing(c, q.fact).length / 4)
  const best =
    all.find((q) => q.fact.icon === 'owner' && !q.fact.measure) ??
    all.sort((a, b) => size(b.nodes) - size(a.nodes))[0]
  if (!best) return []
  const { fact, nodes } = best
  nodes.sort((a, b) => weight(b) * b.leaves.length - weight(a) * a.leaves.length)
  const who = fact.icon === 'owner' && !fact.measure
  const [first] = nodes
  c.find(
    (who ? 'Nobody owns ' : 'No ' + fact.noun + ' at all in ') +
      (nodes.length > 1 ? count(nodes.length, 'group') + ': ' : '') +
      named(nodes) +
      '.' +
      // The capabilities in a group get its items, but not its values.
      (fact.measure
        ? ''
        : ' One ' +
          fact.noun +
          ' for ' +
          first.name +
          ' adds ' +
          count(first.leaves.length, 'missing fact') +
          '.'),
    shown(c, nodes),
  )
  return nodes
}

/** A fact that is missing in one domain much more than in the others. `told` has its own sentence already. */
function domain(c: Context, facts: readonly Fact[], told: readonly Node[]) {
  const domains = c.atlas.domains
    .map((d) => ({ d, inside: c.atlas.full.find(d.id)!.leaves }))
    .filter(({ d }) => !told.some((n) => n.id === d.id))
  if (c.atlas.domains.length < 2) return
  const total = allLowest(c).length
  let best: { score: number; d: Node; fact: Fact; lost: Node[]; all: number } | undefined
  for (const fact of facts) {
    const everywhere = missing(c, fact).length
    for (const { d, inside } of domains) {
      const lost = inside.filter((l) => !fact.known.has(l))
      const others = (everywhere - lost.length) / Math.max(1, total - inside.length)
      const own = lost.length / inside.length
      if (lost.length < 3 || own < 0.25 || own < others * 2) continue
      const score = lost.length - others * inside.length
      if (!best || score > best.score) best = { score, d, fact, lost, all: inside.length }
    }
  }
  if (!best) return
  const { d, fact, lost, all } = best
  c.find(
    d.name +
      ' has no ' +
      fact.noun +
      ' for ' +
      (lost.length === all ? 'any' : decimal(lost.length)) +
      ' of its ' +
      capabilities(all) +
      (fact.measure ? ', so a view of ' + fact.noun + ' leaves them out.' : '.'),
    [d, ...shown(c, lost)],
  )
}

/** The important capabilities with holes. */
function start(c: Context, facts: readonly Fact[], wanting: readonly Node[]) {
  const m = c.maybe('importance')
  const holes = (l: Node) => facts.filter((f) => !f.known.has(l))
  const full = c.atlas.full
  if (!m) return
  const value = (l: Node) => full.number(m.measure, l) ?? -Infinity
  const border = m.low + (m.high - m.low) * important
  const top = allLowest(c).filter((l) => value(l) >= border)
  const open = wanting
    .filter((l) => value(l) >= border)
    .sort((a, b) => value(b) - value(a) || holes(b).length - holes(a).length)
  if (!open.length) return
  const [first] = open
  const holder = c.atlas.visible(first.id)!
  const nouns = holes(first).map((f) => 'no ' + f.noun)
  const which = lower(m.label) + ' ' + decimal(border) + ' or more '
  const only = facts.length === 1 ? facts[0].noun : undefined
  const units = c.set('units')
  const owners = units ? full.sets.get(units.id)!.items.filter((i) => i.nodes.includes(first)) : []
  c.find(
    (open.length === top.length
      ? 'No capability with ' + which + (only ? 'has ' + article(only) : 'is complete')
      : decimal(open.length) +
        ' of the ' +
        capabilities(top.length) +
        ' with ' +
        which +
        (only ? have(open.length) + ' no ' + only : (open.length === 1 ? 'is' : 'are') + ' not complete')) +
      '. Start with ' +
      first.name +
      (holder.id === first.id ? '' : ', in ' + holder.name) +
      (only ? '' : ': it has ' + list(nouns)) +
      '.' +
      (owners.length === 1 ? ' Its owner is ' + owners[0].name + '.' : ''),
    shown(c, open),
  )
}

/** The names that are in more than one place, and the groups with only one part. No opinion is necessary. */
const faultsOf = (c: Context) =>
  c.atlas.memo('jigsaw faults', () => {
    const names = new Map<string, Node[]>()
    const single: Node[] = []
    const visit = (n: Node) => {
      const key = n.name.toLowerCase().replace(/\s+/g, ' ')
      const list = names.get(key)
      if (list) list.push(n)
      else names.set(key, [n])
      if (n.children.length === 1) single.push(n)
      n.children.forEach(visit)
    }
    for (const d of c.atlas.domains) visit(c.atlas.full.find(d.id)!)
    const same = [...names.values()].filter((v) => v.length > 1).sort((p, q) => q.length - p.length)
    return { same, single }
  })

function faults(c: Context): boolean {
  const { same, single } = faultsOf(c)
  if (same.length) {
    const [first] = same
    const places = first.map((n) => n.parent?.name ?? 'the top level')
    c.find(
      (same.length === 1 ? 'One name is' : decimal(same.length) + ' names are') +
        ' in more than one place. ' +
        first[0].name +
        ' is ' +
        (new Set(places).size > 1
          ? 'in ' + list([...new Set(places)])
          : decimal(first.length) +
            ' times ' +
            (first[0].parent ? 'in ' + places[0] : 'at the top level')) +
        '.',
      shown(c, first),
    )
    return true
  }
  if (single.length)
    c.find(
      count(single.length, 'group') +
        ' ' +
        have(single.length) +
        ' only one part: ' +
        named(single) +
        '. One of the two levels says nothing new.',
      shown(c, single),
    )
  return !!single.length
}

/** Whole kinds of facts that are not in the model. No hole shows them, so a sentence must do it. */
function kinds(c: Context, absent: readonly string[]) {
  if (absent.length)
    c.find(
      'No capability has ' +
        absent
          .map(article)
          .join(', ')
          .replace(/, ([^,]*)$/, ' or $1') +
        '. The puzzle leaves ' +
        (absent.length === 1 ? 'this kind of fact' : 'these kinds of facts') +
        ' out.',
      c.atlas.domains,
    )
}

export function say(c: Context, all: Kinds, chosen: Fact | undefined) {
  sentences(c, all, chosen)
  c.findings.splice(4)
}

function sentences(c: Context, { facts, bare, texts, absent }: Kinds, chosen: Fact | undefined) {
  const only = chosen ?? (facts.length === 1 ? facts[0] : undefined)
  const all = allLowest(c)
  const total = all.length
  const where = isWhole(c) ? '' : ' at the lowest level'
  const part = c.atlas.options.focus === undefined ? 'The model' : 'This part'
  const every = (facts.length === 2 ? 'both' : 'all ' + facts.length) + ' kinds of facts'
  const m = c.maybe('importance')
  // A capability without an importance counts as one in the middle.
  const weight = (n: Node) => (m ? (m.part(n) ?? 0.5) + 0.1 : 1)
  if (bare) {
    c.find(
      part +
        (texts ? ' has only names and texts for its ' : ' has only the names of its ') +
        capabilities(total) +
        '. Give each one an owner and a maturity first: most views need them.',
      c.atlas.domains,
    )
    faults(c)
    return
  }
  const wanted = only ? [only] : facts
  const good = complete(c, wanted)
  const wanting = all.filter((l) => !good.has(l))
  if (!wanting.length) {
    c.find(
      (absent.length && !chosen ? '' : 'Nothing is missing. ') +
        (total < 3
          ? sentence(allOf(total, 'capability', 'capabilities')) + where + ' ' + have(total) + ' '
          : 'Each of the ' + capabilities(total) + where + ' has ') +
        (only ? article(only.noun) : every) +
        (absent.length && !chosen ? ' that the model uses.' : '.'),
      c.atlas.domains,
    )
    if (!chosen) {
      kinds(c, absent)
      faults(c)
    }
    return
  }
  if (only) {
    c.find(
      good.size
        ? decimal(wanting.length) +
            ' of ' +
            capabilities(total) +
            where +
            ' ' +
            have(wanting.length) +
            ' no ' +
            only.noun +
            '. That is ' +
            percent(wanting.length / total) +
            '.' +
            (canBeRight(only) ? ' For some of them, that can be right.' : '')
        : (total === 1
            ? 'The only capability has no '
            : (total === 2 ? 'Neither capability' : 'None of the ' + capabilities(total)) +
              where +
              ' has ') +
            (total === 1 ? only.noun : article(only.noun)) +
            '.',
      shown(c, wanting),
    )
    if (!chosen) kinds(c, absent)
    if (good.size) domain(c, [only], groups(c, [only], weight))
    if (!chosen) faults(c)
    if (only.id !== m?.id) start(c, [only], wanting)
    return
  }
  const lost = facts.map((f) => missing(c, f).length)
  const worst = lost.indexOf(Math.max(...lost))
  const parts = 1 - mean(lost) / total
  c.find(
    part +
      ' knows ' +
      percent(parts) +
      ' of its facts' +
      // One capability is not complete, because its facts have a hole.
      (total === 1
        ? ''
        : ', ' +
          (good.size
            ? (good.size < total * 0.75 ? 'but only ' : 'and ') +
              decimal(good.size) +
              ' of ' +
              capabilities(total)
            : total === 2
              ? 'but neither capability'
              : 'but none of the ' + capabilities(total)) +
          where +
          ' ' +
          have(good.size || 1) +
          ' ' +
          every) +
      '. ' +
      hole(facts[worst], missing(c, facts[worst]), total),
    shown(c, wanting),
  )
  kinds(c, absent)
  const told = groups(c, facts, weight)
  const bad = faults(c)
  if (!bad) domain(c, facts, told)
  start(c, facts, wanting)
}
