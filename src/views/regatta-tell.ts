import type { Item, Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import { lower } from './parts.js'
import { covered, digitsFor, endOf, never, openPart, placeAt, readyAt, write } from './regatta-course.js'
import type { Boat, Part, Season } from './regatta-course.js'
import type { Stage } from './regatta-plan.js'
import { count, decimal, list } from './view.js'
import type { Context } from './view.js'

/*
 * The sentences about the regatta. They count the lowest level of the full model, because the mean of a boat
 * hides the parts that nobody works on.
 */

const names = (parts: readonly Part[], max = 3) =>
  list(
    parts.map((p) => p.node.short),
    max,
  )
/** The way between two values in words. */
const way = (a: number, b: number, unit = '') => {
  const digits = digitsFor(a, b)
  return `from ${write(a, digits)} to ${write(b, digits)}${unit}`
}
/** The visible boats that hold some parts. */
function holders(season: Season, parts: readonly Part[]): Node[] {
  const own = new Set(parts)
  return season.boats.filter((b) => b.parts.some((p) => own.has(p))).map((b) => b.node)
}
/** A small model shows its lowest level. In a large one, the sentence says which level it counts. */
const levelOf = (season: Season) =>
  season.parts.length > season.boats.length ? ' at the lowest level' : ''

export function tell(stage: Stage) {
  const { c, season, step } = stage
  const { fleet, parts } = season
  const gaps = parts.filter((p) => p.gap > 0)
  if (fleet.now === undefined) {
    const what = lower(c.measure('maturity').label)
    c.find(`No capability has a ${what} and a target, so no boat has a course.`)
    return
  }
  if (stage.chosen) project(c, season, gaps, stage.chosen)
  if (step > 0) later(stage)
  else if (!gaps.length) arrived(c, season)
  else if (season.last === undefined) without(c, season)
  else ahead(c, season, season.last)

  if (season.planned && gaps.length) alone(c, season, gaps)
  if (c.findings.length < 4) history(c, season)
  if (step === 0 && c.findings.length < 4) ended(c, season)
  if (step === 0 && c.findings.length < 4) becalmed(c, season)
  if (c.findings.length < 4) unknown(c, season)
}

/** What one project does. */
function project(c: Context, season: Season, gaps: readonly Part[], item: Item) {
  const own = gaps.filter((p) => p.legs.some((l) => l.item === item))
  const part = sum(own.map((p) => p.gap / p.legs.length)) / sum(gaps.map((p) => p.gap))
  const when = item.end === undefined ? 'has no date' : `ends in ${season.name(item.end, true)}`
  const share = part < 0.01 ? 'less than 1%' : Math.round(part * 100) + '%'
  c.find(
    `${item.name} ${when}. It moves ${count(own.length, 'capability', 'capabilities')}${levelOf(season)} and closes ` +
      `${share} of the full gap.`,
    holders(season, own),
  )
}

/** The mean of all capabilities, and the mean target. */
function means(c: Context, season: Season) {
  const { fleet, digits, parts } = season
  const m = c.measure('maturity'),
    t = c.measure('target')
  const text = (v: number) => t.text(v).replace(decimal(v), write(v, digits))
  const both = parts.filter((p) => p.now !== undefined && p.goal !== undefined).length
  // The mean of all known values is another number, so the sentence says of how many this one is.
  const of =
    both < parts.length ? ` of the ${count(both, 'capability')}${levelOf(season)} with both values` : ''
  return { what: 'the mean ' + lower(m.label) + of, now: text(fleet.now!), goal: text(fleet.goal!), text }
}

/** The boats with the longest way in one sentence. Some boats can have the same one. */
function longest(boats: readonly Boat[], end: (b: Boat) => number | undefined) {
  const gain = (b: Boat) => (b.now === undefined ? 0 : (end(b) ?? b.now) - b.now)
  const most = Math.max(...boats.map(gain))
  if (!(most > 1e-9)) return { text: '', nodes: [] }
  const far = boats.filter((b) => gain(b) > most - 1e-9)
  const [one] = far
  return {
    text:
      far.length === 1
        ? ` ${one.node.short} has the longest way, ${way(one.now!, end(one)!)}.`
        : ` ${list(far.map((b) => b.node.short))} have the longest way.`,
    nodes: far.map((b) => b.node),
  }
}

/** Today: where the projects bring the mean, and how far that is from the target. */
function ahead(c: Context, season: Season, last: number) {
  const { what, goal } = means(c, season)
  const { fleet, boats } = season
  const when =
    last === never ? 'After all projects' : `By the end of the last project, in ${season.name(last, true)}`
  const { text } = longest(boats, (b) => placeAt(b, never))
  const { unit } = c.measure('target')
  const then = way(fleet.now!, placeAt(fleet, never)!, unit === '%' ? unit : '')
  const open = openPart(fleet.parts)
  const rest = open ? ` ${open}% of the gap stays open.` : ''
  c.find(
    `${when}, ${what} goes ${then}. The mean target is ${goal}.${rest}${text}`,
    boats.filter((b) => b.parts.some((p) => p.legs.length)).map((b) => b.node),
  )
}

/** No project is known, or none of them is on the way to a target. */
function without(c: Context, season: Season) {
  const { what, now, goal } = means(c, season)
  const { text, nodes } = longest(season.boats, (b) => b.goal)
  const why = !season.planned
    ? 'No project is known, so this shows only the gaps.'
    : season.idle || 'No project is on the way to a target.'
  c.find(`${why} T${what.slice(1)} is ${now}, and the mean target is ${goal}.${text}`, nodes)
}

function arrived(c: Context, season: Season) {
  const { what, now } = means(c, season)
  const past = season.parts.some((p) => p.now !== undefined && p.goal !== undefined && p.now > p.goal)
  c.find(
    `Each capability with known values is at its target now${past ? ', or past it' : ''}. T${what.slice(1)} is ${now}.`,
    season.boats.map((b) => b.node),
  )
}

/** A later month: where the boats are then, and which projects are still at work. */
function later({ c, season, step, time }: Stage) {
  const { what, now, goal, text } = means(c, season)
  const { fleet, live, moments, parts } = season
  const then = text(placeAt(fleet, time)!)
  const { label } = moments[step]
  const today = then === now ? ', the same as now' : `. Now, it is ${now}`
  c.find(
    `${/^After/.test(label) ? label : 'In ' + label}, ${what} is ${then}${today}. The mean target is ${goal}.`,
  )

  const over = live.filter((i) => endOf(i) <= time).length,
    left = live.length - over
  const reached = parts.filter((p) => p.legs.length && p.legs[p.legs.length - 1].to <= time)
  const more = season.over ? 'more ' : ''
  const done = over
    ? count(over, more + 'project has', more + 'projects have') + ' ended by then'
    : `No ${more}project has ended by then`
  const there = reached.length
    ? `, and ${count(reached.length, 'capability', 'capabilities')}${levelOf(season)} came to the target`
    : ''
  const rest = left
    ? count(left, 'project still works or starts later', 'projects still work or start later')
    : 'No project is left'
  // The boats go on day by day, so the mean is higher than the one of the projects that are ready.
  const ready = text(readyAt(fleet, time)!)
  const part =
    ready === then
      ? ''
      : ` The mean counts the part of their work that is done. Without it, the mean is ${ready}.`
  c.find(`${done}${there}. ${rest}.${part}`, holders(season, reached))
}

/** The gaps that no project closes, and the ones to look at first. */
function alone(c: Context, season: Season, gaps: readonly Part[]) {
  // A gap whose last project is over has its own sentence.
  const own = gaps.filter((p) => !p.legs.length && !p.over.length)
  const after = gaps.some((p) => !p.legs.length && p.over.length)
  const nodes = holders(season, own)
  const unknown = season.parts.some((p) => p.now === undefined || p.goal === undefined)
  if (!own.length && after) return
  if (!own.length)
    c.find(`Each capability with a ${unknown ? 'known ' : ''}gap has a project that moves it.`)
  else if (own.length === 1)
    c.find(
      `No project moves ${own[0].node.short}, which has a gap.${after ? '' : ' It is the only one.'}`,
      nodes,
    )
  else {
    const weight = c.maybe('importance')?.measure
    const need = new Map(
      own.map((p) => [p, p.gap * (weight ? (c.atlas.full.number(weight, p.node) ?? 0) : 1)]),
    )
    const top = [...own].sort((a, b) => need.get(b)! - need.get(a)!).slice(0, 3)
    const level = levelOf(season) ? 'At the lowest level, ' : ''
    const all =
      own.length === gaps.length
        ? `${level ? 'none' : 'None'} of the ${decimal(gaps.length)} capabilities with ${unknown ? 'a known' : 'a'} gap has a project.`
        : `${decimal(own.length)} of the ${decimal(gaps.length)} capabilities with ${unknown ? 'a known' : 'a'} gap ${own.length === 1 ? 'has' : 'have'} no project.`
    c.find(`${level}${all} Look first at ${names(top)}.`, nodes)
  }
}

/** What changed since the earlier version. */
function history(c: Context, season: Season) {
  if (!season.history) return
  const change = (p: Part) => p.now! - p.before!
  const both = season.parts.filter((p) => p.now !== undefined && p.before !== undefined)
  const up = both.filter((p) => change(p) > 1e-9),
    down = both.filter((p) => change(p) < -1e-9).sort((a, b) => change(a) - change(b))
  if (!up.length && !down.length) {
    c.find('Since the earlier version, no capability moved.')
    return
  }
  const forward = up.length
    ? count(up.length, 'capability', 'capabilities') + levelOf(season)
    : 'no capability'
  const [worst, next] = down
  const most = worst && (!next || change(next) > change(worst) + 1e-9)
  c.find(
    `Since the earlier version, ${forward} went forward and ${down.length ? decimal(down.length) : 'none'} went back` +
      (most
        ? `. ${worst.node.short} went back the most, ${way(worst.before!, worst.now!)}.`
        : worst
          ? `, such as ${names(down.slice(0, 2))}.`
          : '.'),
    holders(season, down.length ? down : up),
  )
}

/** Projects that are over, but did not bring all their capabilities to the target. */
function ended(c: Context, season: Season) {
  const left = season.parts.filter((p) => p.over.length && p.gap > 0 && !p.legs.length)
  if (!left.length) return
  const over = new Set<Item>(left.flatMap((p) => p.over)).size
  const parts = count(left.length, 'capability', 'capabilities') + levelOf(season)
  c.find(
    over < season.over
      ? `${count(season.over, 'project')} are over. ${over === 1 ? 'One' : decimal(over)} of them left ${parts} below the target, and no other project follows there.`
      : `${count(over, 'project is', 'projects are')} over, but ${parts} that ${over === 1 ? 'it' : 'they'} changed ` +
          `${left.length === 1 ? 'is' : 'are'} still below the target, and no other project follows.`,
    holders(season, left),
  )
}

/** The domains with gaps and without any project. */
function becalmed(c: Context, season: Season) {
  const { domains } = c.atlas
  if (!season.items.length || domains.length < 2) return
  const calm = domains.filter((d) => {
    const parts = season.boats.filter((b) => b.node.domain === d && b.node !== d).flatMap((b) => b.parts)
    return parts.some((p) => p.gap > 0) && covered(parts) === 0
  })
  // A gap that is the only one has its sentence already.
  if (!calm.length || season.parts.filter((p) => p.gap > 0 && !p.legs.length).length < 2) return
  const text = list(
    calm.map((d) => d.short),
    calm.length === 4 ? 4 : 3,
  )
  const lost = season.parts.some((p) => p.now === undefined || p.goal === undefined)
  c.find(
    `No project closes a ${lost ? 'known ' : ''}gap in ${text}. All boats with a ${lost ? 'known ' : ''}gap stand still there.`,
    calm.flatMap((d) => d.leaves),
  )
}

/** The capabilities without a course, because a value is missing. */
function unknown(c: Context, season: Season) {
  const open = season.parts.filter((p) => p.now === undefined || p.goal === undefined)
  if (!open.length) return
  const what = lower(c.measure('maturity').label)
  const one = open.length === 1
  const who = one
    ? open[0].node.short + ' has'
    : `${decimal(open.length)} capabilities${levelOf(season)} have`
  c.find(
    `${who} no ${what} or no target, so the means are without ${one ? 'it' : 'them'}.`,
    holders(season, open),
  )
}

/** What the tooltip adds to the values of the model, except for what changes with the time. */
function factsOf(season: Season, { stops, now, before, parts }: Boat): [string, string][] {
  if (now === undefined) return []
  const out: [string, string][] = []
  const last = stops[stops.length - 1]
  if (last) {
    const when = last.time === never ? '' : ' in ' + season.name(last.time)
    out.push(['Way', way(now, last.place) + when])
  }
  const gaps = parts.filter((p) => p.gap > 0)
  const own = gaps.filter((p) => !p.legs.length).length
  if (season.planned && own)
    out.push([
      'No project',
      parts.length === 1 ? 'for this gap' : `for ${own} of ${count(gaps.length, 'gap')}`,
    ])
  if (before !== undefined && Math.abs(before - now) > 0.005) out.push(['Earlier version', decimal(before)])
  return out
}
export function notes({ c, season, time }: Stage) {
  // A number takes a long time to write, so the texts stay for the next drawing.
  const facts = c.keep('facts', () => season.boats.map((b) => factsOf(season, b)))
  season.boats.forEach((boat, i) => {
    for (const [label, value] of facts[i]) c.note(boat.node, label, value)
    const last = boat.stops[boat.stops.length - 1]
    if (last && time > season.today && time < last.time)
      c.note(boat.node, 'Then', decimal(placeAt(boat, time)!))
  })
}
