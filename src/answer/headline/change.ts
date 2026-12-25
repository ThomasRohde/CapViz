import { toMonths } from '../../model/atlas.js'
import type { Atlas } from '../../model/atlas.js'
import { compare, compareValues } from '../../model/compare.js'
import type { Difference } from '../../model/compare.js'
import { verdict } from '../../model/roles.js'
import type { Item, ItemSet, Node, Step } from '../../model/types.js'
import { plan } from '../../views/ascent-plan.js'
import type { Plan } from '../../views/ascent-plan.js'
import { readForecast, stormsIn } from '../../views/forecast-air.js'
import type { Known } from '../../views/forecast-air.js'
import { lower, month } from '../../views/parts.js'
import { count, decimal } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import type { Teller, Telling } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'
import {
  combinedNote,
  every,
  fit,
  groupNoun,
  itemNoun,
  listed,
  nameOf,
  namesOf,
  one,
  openedOf,
  part,
  ready,
  rowOf,
  say,
  seenAs,
  told,
  tops,
} from './help-b.js'

const capabilities = (n: number) => count(n, 'capability')
/** The level of a capability in the full model. */
const depthOf = ({ atlas }: Telling, node: Node) =>
  atlas.full.find(node.implicit ? node.domain.id : node.id)?.depth ?? node.depth
const withUnit = (m: Bound) => m.label + (m.unit ? ` (${m.unit})` : '')
const upper = (s: string) => s[0].toUpperCase() + s.slice(1)
const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** When the groups have too much work, and when they have room for a change. */
const pulse: Teller = (t) => {
  const { atlas } = t
  const load = t.measure('load')
  const m = load.measure
  const loads = (a: Atlas) =>
    a.groups.flatMap((group) => {
      const v = a.value(m, group)
      return Array.isArray(v) && v.length > 1 ? [{ group, v: v as number[] }] : []
    })
  // The picture takes the times from the groups themselves, because the mean of a domain hides a busy group.
  const data = loads(atlas)
  const all = atlas.options.level ? loads(atlas.with({ level: undefined })) : data
  const inside = all.length > data.length ? all : data
  if (!inside.length) return []
  const steps = Math.max(2, ...inside.map((r) => r.v.length))
  const noun = groupNoun(
    t,
    inside.map((r) => r.group),
  )
  const unit =
    ({ 52: 'week', 53: 'week', 12: 'month', 4: 'quarter', 24: 'hour' } as Record<number, string>)[steps] ??
    'step'
  const labels = m.labels ?? []
  const calendar =
    steps === 12 && labels.length === 12 && labels.every((s, i) => monthNames[i].startsWith(s.slice(0, 3)))
  /** The name of a time, or of times that follow each other. */
  const time = (a: number, b = a) =>
    calendar
      ? a === b
        ? monthNames[a]
        : `${monthNames[a]} ${b === a + 1 ? 'and' : 'to'} ${monthNames[b]}`
      : a === b
        ? `${unit} ${a + 1}`
        : `${unit}s ${a + 1} ${b === a + 1 ? 'and' : 'to'} ${b + 1}`
  const times = (list: readonly number[]) =>
    list[list.length - 1] - list[0] === list.length - 1
      ? time(list[0], list[list.length - 1])
      : (calendar ? '' : `${unit}s `) + listed(list.map((i) => (calendar ? monthNames[i] : String(i + 1))))
  const text = (words: string, named = false) => told(t, words, { named, level: false })
  const without = atlas.groups.length - data.length
  const note =
    (inside !== data ? ` The groups are the capabilities at level ${depthOf(t, inside[0].group)}.` : '') +
    (without ? ` ${count(without, groupNoun(t))} ${one(without, 'has', 'have')} no load in the model.` : '')
  const number = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 10) / 10)
  const nodes = (list: readonly { group: Node }[]) =>
    seenAs(
      t,
      list.map((r) => r.group),
    )
  const limit = m.limit
  const out: Headline[] = []

  if (limit === undefined) {
    const highest = tops(inside, (r) => Math.max(...r.v))
    if (highest.all.length === inside.length && inside.length > 1) return []
    const list = [...inside].sort((a, b) => Math.max(...b.v) - Math.max(...a.v))
    const [top] = highest.all
    return [
      say(
        highest.all.length === 1
          ? fit(
              text(
                `the highest ${lower(load.label)} is ${load.text(number(highest.most))}, in ${nameOf(atlas, top.group)} in ${times(top.v.flatMap((v, i) => (v === highest.most ? [i] : [])))}`,
              ),
              text(
                `the highest ${lower(load.label)} is ${load.text(number(highest.most))}, in ${nameOf(atlas, top.group)}`,
              ),
            )
          : text(
              `the highest ${lower(load.label)} is ${load.text(number(highest.most))}, in ${count(highest.all.length, noun)}`,
            ),
        nodes(highest.all),
        `Each row is a ${noun} with its highest value. The model has no limit for ${lower(load.label)}.${note}`,
        [`Highest ${lower(load.label)}${load.unit ? ` (${load.unit})` : ''}`],
        list.map((r) => rowOf(r.group, number(Math.max(...r.v)))),
      ),
    ]
  }

  const above = Array.from({ length: steps }, (_, i) => inside.filter((r) => (r.v[i] ?? 0) > limit))
  const rule = ` The limit is ${load.text(limit)}.${note}`
  const often = inside
    .map((r) => ({ ...r, k: r.v.filter((v) => v > limit).length }))
    .filter((r) => r.k)
    .sort((a, b) => b.k - a.k)
  const ever = often.length
  if (!ever)
    return [
      say(
        text(`no ${noun} is above the limit of ${load.text(limit)}, at any time`),
        [],
        `Each row is a ${noun} with its highest value.${rule}`,
        [`Highest ${withUnit(load)}`],
        [...inside]
          .sort((a, b) => Math.max(...b.v) - Math.max(...a.v))
          .map((r) => rowOf(r.group, number(Math.max(...r.v)))),
      ),
    ]
  const peak = tops(
    above.map((r, i) => ({ i, k: r.length })),
    (r) => r.k,
  )
  const when = peak.all.map((r) => r.i)
  const who = part(peak.most, inside.length, noun)
  const busy = above[when[0]]
  if (inside.length > 1)
    out.push(
      say(
        when.length === 1
          ? fit(
              text(
                `the busiest time is ${times(when)}, when ${who} ${one(peak.most, 'is', 'are')} above the limit`,
              ),
              text(
                `${who} ${one(peak.most, 'is', 'are')} above the limit in ${times(when)}, the busiest time`,
              ),
            )
          : when.length < 4
            ? fit(
                text(
                  `the busiest times are ${times(when)}, with ${who} above the limit in each`.replace(
                    / in each$/,
                    when.length === 2 ? ' in both' : ' in each',
                  ),
                ),
                text(`in ${times(when)}, ${who} ${one(peak.most, 'is', 'are')} above the limit`),
              )
            : text(
                peak.most === inside.length
                  ? `${who} are above the limit at the same time, in ${part(when.length, steps, unit)}`
                  : `never more than ${who} ${one(peak.most, 'is', 'are')} above the limit at the same time`,
              ),
        nodes(busy),
        when.length === 1
          ? `The rows are the ${count(peak.most, noun)} with a value above the limit in ${times(when)}.${rule}`
          : `The rows are the ${count(peak.most, noun)} with a value above the limit in ${time(when[0])}. ${upper(count(when.length, unit))} have as many.${rule}`,
        [`${load.label} in ${time(when[0])}${load.unit ? ` (${load.unit})` : ''}`],
        [...busy]
          .sort((a, b) => b.v[when[0]] - a.v[when[0]])
          .map((r) => rowOf(r.group, number(r.v[when[0]]))),
      ),
    )
  // The calm times of the picture: the time before and the time after are calm too.
  const runs: [number, number][] = []
  for (let i = 0, from = -1; i <= steps; i++) {
    const calm = i < steps && !above[i].length && !above[i - 1]?.length && !above[i + 1]?.length
    if (calm && from < 0) from = i
    if (!calm && from >= 0) {
      runs.push([from, i - 1])
      from = -1
    }
  }
  if (runs.length) {
    const { all: best } = tops(runs, ([a, b]) => b - a)
    const [[a, b]] = best
    out.push(
      say(
        fit(
          text(
            `no ${noun} is above the limit in ${time(a, b)}, ${best.length === 1 ? 'the best time' : 'a good time'} for a large change`,
          ),
          text(`no ${noun} is above the limit in ${time(a, b)}`),
        ),
        [],
        `Each row is one ${unit}, with the highest value of all ${noun}s in it. ${
          runs.length > 1
            ? `The picture shows the longest calm times, and this is ${best.length === 1 ? 'the longest one' : 'one of the longest'}.`
            : 'It is the only calm time in the picture.'
        }${rule}`,
        [`Number of ${count(2, noun).slice(2)} above the limit`, `Highest ${withUnit(load)}`],
        above
          .map((r, i) => ({
            name: upper(time(i)),
            values: [r.length, number(Math.max(...inside.map((x) => x.v[i] ?? -Infinity)))],
          }))
          .slice(a, b + 1),
      ),
    )
  } else {
    const least = tops(
      above.map((r, i) => ({ i, k: r.length })),
      (r) => -r.k,
    )
    if (least.most < 0 && least.most > -peak.most) {
      const low = -least.most
      const at = least.all.map((r) => r.i)
      out.push(
        say(
          fit(
            text(
              `no ${unit} is free: ${times(at)} ${at.length > 1 && !(calendar && at.length < 2) ? 'have' : 'has'} the fewest, with ${count(low, noun)} above the limit`,
            ),
            text(
              `no ${unit} is free: ${count(low, noun)} or more ${one(low, 'is', 'are')} above the limit`,
            ),
          ),
          nodes(above[at[0]]),
          `Each row is one ${unit}, the calmest one first.${rule}`,
          [`Number of ${count(2, noun).slice(2)} above the limit`],
          above
            .map((r, i) => ({ name: upper(time(i)), values: [r.length] }))
            .sort((a, b) => a.values[0] - b.values[0]),
        ),
      )
    }
  }
  const worst = tops(often, (r) => r.k)
  const share = `${worst.most} of ${steps} ${unit}s`
  if (worst.all.length < 4 && often.length > 1)
    out.push(
      say(
        worst.all.length === 1
          ? fit(
              text(
                `${nameOf(atlas, worst.all[0].group)} is above the limit in ${share}, more than any other ${noun}`,
                true,
              ),
              text(
                `${nameOf(atlas, worst.all[0].group)} is above the limit in ${share}, the most of all`,
                true,
              ),
            )
          : fit(
              text(
                `${listed(
                  namesOf(
                    atlas,
                    worst.all.map((r) => r.group),
                  ),
                )} are each above the limit in ${share}, the most of all`,
                true,
              ),
              text(
                `${count(worst.all.length, noun)} are each above the limit in ${share}, the most of all`,
                true,
              ),
            ),
        nodes(worst.all),
        `Each row is a ${noun}, with the number of ${unit}s in which its value is above the limit.${rule}`,
        [`Number of ${unit}s above the limit`],
        often.map((r) => rowOf(r.group, r.k)),
      ),
    )
  out.push(
    say(
      text(
        ever < inside.length
          ? `${ever} of ${count(inside.length, noun)} ${one(ever, 'is', 'are')} above the limit in one ${unit} or more`
          : inside.length === 1
            ? `${nameOf(atlas, inside[0].group)} is above the limit in ${share}`
            : `${every(ever, count(ever, noun))} are above the limit in one ${unit} or more`,
        inside.length === 1,
      ),
      nodes(often),
      `The rows are the ${count(ever, noun)}, with the number of ${unit}s and the highest value.${rule}`,
      [`Number of ${unit}s above the limit`, `Highest ${withUnit(load)}`],
      often.map((r) => rowOf(r.group, r.k, number(Math.max(...r.v)))),
    ),
  )
  return out
}

/** Who works at the same time in one journey. */
const score: Teller = (t) => {
  const { atlas } = t
  const set = t.set('journeys')!
  const items = set.items.filter(
    (i) => i.steps.filter((s) => s.start !== undefined && s.end !== undefined).length > 1,
  )
  const item = items.find((i) => i.id === t.setting('journey')) ?? items[0]
  const notes = (item?.steps ?? []).filter(
    (s): s is Step & { start: number; end: number } =>
      s.start !== undefined && s.end !== undefined && s.end >= s.start,
  )
  if (!notes.length) return []
  type Stage = { name: string; start: number; end: number }
  const stages = (item.data.stages as Stage[] | undefined) ?? []
  const unit = typeof item.data.unit === 'string' ? item.data.unit : 'step'
  const all = atlas.domains
  const kind = atlas.topLevel
  const Kind = upper(kind)
  const text = (words: string, named = true) => told(t, words, { named, level: false })
  const row = (s: (typeof notes)[number]) => rowOf(s.node, s.node.domain.name, round(s.start), round(s.end))
  const round = (v: number) => Math.round(v * 100) / 100
  const columns = [Kind, `Start (${unit}s)`, `End (${unit}s)`]
  const note = combinedNote(t, 'A step at a lower level stands at this level.')
  const out: Headline[] = []

  // Each part of the time in which the same steps are at work.
  const marks = [...new Set(notes.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b)
  const spans = marks.slice(1).map((b, i) => {
    const a = marks[i],
      mid = (a + b) / 2
    const on = notes.filter((s) => s.start <= mid && mid < s.end)
    return { a, b, on, size: new Set(on.map((s) => s.node.domain)).size }
  })
  const t0 = Math.min(marks[0], ...stages.map((s) => s.start)),
    t1 = Math.max(marks[marks.length - 1], ...stages.map((s) => s.end))
  const need = Math.max(3, Math.round(new Set(notes.map((s) => s.node.domain)).size * 0.62))
  // The picture has a yellow column for a time that is long enough to see, so the sentence looks there.
  const chords: { a: number; b: number; size: number }[] = []
  for (const s of spans) {
    if (s.size < need) continue
    const last = chords[chords.length - 1]
    if (last && last.b === s.a) {
      last.b = s.b
      last.size = Math.max(last.size, s.size)
    } else chords.push({ a: s.a, b: s.b, size: s.size })
  }
  const wide = chords.filter((c) => c.b - c.a > (t1 - t0) * 0.03)
  const size = Math.max(0, ...(wide.length ? wide : spans).map((s) => s.size))
  const found = spans.filter(
    (s) => s.size === size && (!wide.length || wide.some((c) => c.a <= s.a && s.b <= c.b)),
  )
  if (size > 1) {
    const [first] = found
    const names = new Set(
      found.map((s) => stages.find((g) => g.start <= (s.a + s.b) / 2 && (s.a + s.b) / 2 < g.end)?.name),
    )
    const [stage] = names
    const [from, to] = [Math.floor(first.a) + 1, Math.ceil(first.b)]
    const place =
      names.size === 1 && stage
        ? ` in the stage "${stage}"`
        : found.length === 1
          ? from >= to
            ? ` in ${unit} ${from}`
            : ` from ${unit} ${from} to ${to}`
          : ''
    out.push(
      say(
        fit(
          text(
            `${item.name} needs ${part(size, all.length, kind)} at the same time${place && ','}${place}`,
          ),
          text(`${item.name} needs ${part(size, all.length, kind)} at the same time`),
        ),
        first.on.map((s) => s.node),
        `The rows are the steps between ${unit} ${round(first.a)} and ${unit} ${round(first.b)}. They are in ${count(size, kind)}.${found.length > 1 ? ` There are ${found.length} such times.` : ''}${note}`,
        columns,
        [...first.on].sort((a, b) => a.node.index - b.node.index).map(row),
      ),
    )
  }
  const own = all
    .map((d) => ({ d, own: notes.filter((s) => s.node.domain === d) }))
    .filter((x) => x.own.length)
    .sort((a, b) => b.own.length - a.own.length)
  const shares: Headline[] = []
  if (own.length === 1)
    shares.push(
      say(
        text(`${item.name} stays in one ${kind}: ${nameOf(atlas, own[0].d)}`),
        [own[0].d],
        `Each row is one step of ${item.name}.${note}`,
        columns,
        notes.map(row),
      ),
    )
  else {
    const most = tops(own, (x) => x.own.length)
    if (most.all.length < 3) {
      const names = listed(
        namesOf(
          atlas,
          most.all.map((x) => x.d),
        ),
      )
      const steps = `${most.most} of the ${count(notes.length, 'step')}`
      shares.push(
        say(
          most.all.length === 1
            ? fit(
                text(`${names} does ${steps} of ${item.name}, more than any other ${kind}`),
                text(`${names} does ${steps} of ${item.name}`),
              )
            : fit(
                text(`${names} each do ${steps} of ${item.name}, the most of all`),
                text(`${names} each do ${steps} of ${item.name}`),
              ),
          most.all.map((x) => x.d),
          `Each row is a ${kind}, with the number of its steps in ${item.name}. Their sum is ${notes.length}.${note}`,
          ['Steps'],
          own.map((x) => rowOf(x.d, x.own.length)),
        ),
      )
    }
  }
  // Without two that work at the same time, the picture answers first who does the work.
  if (size > 1) out.push(...shares)
  else
    out.push(
      ...shares,
      say(
        text(`${item.name} never needs two ${kind}s at the same time`),
        notes.map((s) => s.node),
        `Each row is one step, in the order of the start.${note}`,
        columns,
        [...notes].sort((a, b) => a.start - b.start).map(row),
      ),
    )
  const long = tops(notes, (s) => s.end - s.start)
  // Without a unit, a time says nothing in a sentence.
  if (long.all.length === 1 && notes.length > 2 && long.most > 0 && unit !== 'step')
    out.push(
      say(
        text(
          `the longest step of ${item.name} is ${nameOf(atlas, long.all[0].node)}: ${decimal(round(long.most))} of ${count(round(t1 - t0), unit)}`,
          false,
        ),
        [long.all[0].node],
        `Each row is one step, the longest one first. ${item.name} goes from ${unit} ${round(t0)} to ${unit} ${round(t1)}.${note}`,
        [...columns, `Time (${unit}s)`],
        [...notes]
          .sort((a, b) => b.end - b.start - (a.end - a.start))
          .map((s) => ({ ...row(s), values: [...row(s).values, round(s.end - s.start)] })),
      ),
    )
  const silent = all.filter((d) => !own.some((x) => x.d === d))
  if (silent.length)
    out.push(
      say(
        fit(
          ...(silent.length < 4
            ? [
                text(
                  `${listed(namesOf(atlas, silent))} ${one(silent.length, 'has', 'have')} no step in ${item.name}`,
                ),
              ]
            : []),
          text(
            `${silent.length} of ${count(all.length, kind)} ${one(silent.length, 'has', 'have')} no step in ${item.name}`,
          ),
        ),
        silent,
        `The rows are the ${kind}s without a step in ${item.name}.${note}`,
        [],
        silent.map((d) => rowOf(d)),
      ),
    )
  return out
}

/** The name of a period that starts at a month and lasts some months, as in the picture. */
const slotName = (at: number, long: number) => {
  const y = Math.floor(at / 12),
    m = at % 12
  return long === 12
    ? String(y)
    : long === 6
      ? `H${m / 6 + 1} ${y}`
      : long === 3
        ? `Q${m / 3 + 1} ${y}`
        : `${monthNames[m]} ${y}`
}
/** The name of a moment in a set of programmes: a month, a period of the set, or a number. */
const momentOf = (set: ItemSet, time: number) =>
  set.dated
    ? month(time)
    : (set.periods[Math.min(set.periods.length, Math.ceil(time)) - 1] ?? decimal(time))
const spanOf = (set: ItemSet, i: Item) => [
  i.start === undefined ? undefined : set.dated ? month(i.start) : i.start,
  i.end === undefined ? undefined : set.dated ? month(i.end) : i.end,
]

/** Where too many programmes change the same group in one period. */
const loom: Teller = (t) => {
  const { atlas } = t
  const set = t.set('programmes')!
  const items = set.items.filter((i) => i.nodes.length)
  if (!items.length) return []
  const timed = items.filter((i) => i.start !== undefined && i.end !== undefined)
  const first = Math.min(...timed.map((i) => i.start!)),
    last = Math.max(...timed.map((i) => i.end!))
  const months = last - first
  // The periods of the picture: the longer the plan, the longer one period.
  const long = !set.dated ? 1 : months > 96 ? 12 : months > 48 ? 6 : months > 8 ? 3 : 1
  const unit = set.dated ? { 12: 'year', 6: 'half year', 3: 'quarter', 1: 'month' }[long]! : 'period'
  const start = timed.length ? Math.floor(first / long) * long : 0
  const slots = timed.length ? Math.floor(last / long + 1e-9) - Math.floor(first / long) + 1 : 1
  const many = atlas.groups.length > 44
  const columns = many ? atlas.domains : atlas.groups
  const noun = many ? atlas.topLevel : groupNoun(t)
  const touches = (i: Item, c: Node) => i.nodes.some((l) => (many ? l.domain : l.group) === c)
  const runs = (i: Item, a: number, b: number) =>
    i.start === undefined ||
    i.end === undefined ||
    (set.dated ? i.start < b && i.end >= a : i.start <= a && i.end >= a)
  const periods = Array.from({ length: slots }, (_, k) => {
    const a = start + k * long
    return {
      name: set.dated ? slotName(a, long) : (set.periods[a] ?? String(a + 1)),
      a,
      here: items.filter((i) => runs(i, a, a + long)),
    }
  })
  const text = (words: string, named = false) => told(t, words, { named, level: false })
  const word = itemNoun(set, 'programme')
  const programmes = (n: number) => count(n, word)
  const how = (rule: string) =>
    `${rule} One period of the picture is one ${unit}.${timed.length < items.length ? ` ${count(items.length - timed.length, word)} without a start or an end ${one(items.length - timed.length, 'counts', 'count')} at all times.` : ''}`
  const out: Headline[] = []
  const load = columns
    .map((c) => {
      const each = periods.map((p) => ({ ...p, own: p.here.filter((i) => touches(i, c)) }))
      const { most, all } = tops(each, (p) => p.own.length)
      return { c, most, at: all }
    })
    .filter((x) => x.most > 0)
    .sort((a, b) => b.most - a.most)
  const top = tops(load, (x) => x.most)
  const names = `${upper(word)}s in it`
  const full = load.map((x) =>
    rowOf(
      x.c,
      x.most,
      x.at.map((p) => p.name).join('; '),
      [...new Set(x.at.flatMap((p) => p.own.map((i) => i.name)))].join('; '),
    ),
  )
  const heads = [`Most ${word}s in one ${unit}`, upper(unit), names]
  if (top.most > 1 && top.all.length === 1) {
    const [x] = top.all
    // A programme can end before another one starts in the same quarter, and then they are not at the same time.
    const together = x.at.filter((p) =>
      Array.from({ length: long }, (_, k) => p.a + k).some(
        (m) => x.at[0].own.length === p.own.filter((i) => runs(i, m, m + 1)).length,
      ),
    )
    const same = together.length ? together : x.at
    const when = same.length < 3 ? ` in ${listed(same.map((p) => p.name))}` : ''
    const name = nameOf(atlas, x.c)
    out.push(
      say(
        fit(
          text(
            together.length
              ? `${programmes(x.most)} change ${name} at the same time${when && ','}${when}`
              : `${programmes(x.most)} change ${name} in one ${unit}${when.replace(' in', ':')}`,
            true,
          ),
          text(
            `${programmes(x.most)} change ${name} ${together.length ? 'at the same time' : `in one ${unit}`}`,
            true,
          ),
        ),
        [x.c],
        how(
          `The rows are the ${programmes(x.most)} that change ${name} in ${same[0].name}. No other ${noun} has as many in one ${unit}.`,
        ),
        ['Start', 'End'],
        same[0].own.map((i) => ({ name: i.name, values: spanOf(set, i) })),
      ),
    )
  } else if (top.most > 1) {
    const list = listed(
      namesOf(
        atlas,
        top.all.map((x) => x.c),
      ),
    )
    out.push(
      say(
        fit(
          ...(top.all.length < 4
            ? [text(`${programmes(top.most)} change each of ${list} in the same ${unit}`, true)]
            : []),
          text(
            `${count(top.all.length, noun)} each have ${programmes(top.most)} in the same ${unit}, the most of all`,
            true,
          ),
        ),
        top.all.map((x) => x.c),
        how(`Each row is a ${noun}, with the most ${word}s that change it in one ${unit}.`),
        heads,
        full,
      ),
    )
  } else if (top.most === 1 && items.length > 1)
    out.push(
      say(
        text(`no two ${word}s change the same ${noun} in the same ${unit}`),
        [],
        how(`Each row is a ${noun}, with the most ${word}s that change it in one ${unit}.`),
        heads,
        full,
      ),
    )
  const crowded = load.filter((x) => x.most > 2)
  if (crowded.length > 1)
    out.push(
      say(
        text(
          `${part(crowded.length, columns.length, noun)} have three ${word}s or more in the same ${unit}`,
          true,
        ),
        crowded.map((x) => x.c),
        how(
          `The rows are the ${count(crowded.length, noun)}, with the most ${word}s that change each one in one ${unit}.`,
        ),
        heads,
        full.slice(0, crowded.length),
      ),
    )
  const busy = tops(periods, (p) => p.here.length)
  if (busy.most > 1 && busy.all.length < 3 && periods.length > 2) {
    const when = listed(busy.all.map((p) => p.name))
    out.push(
      say(
        text(
          `${when} ${one(busy.all.length, `is the busiest ${unit}`, `are the busiest ${unit}s`)}, with ${part(busy.most, items.length, word)}${busy.all.length > 1 ? ' in each' : ''}`,
          true,
        ),
        [],
        how(`Each row is one ${unit}, with the number of ${word}s that run in it.`),
        [`Number of ${word}s`],
        periods.map((p) => ({ name: p.name, values: [p.here.length] })),
      ),
    )
  }
  const calm = columns.filter((c) => !items.some((i) => touches(i, c)))
  if (calm.length)
    out.push(
      say(
        fit(
          ...(calm.length < 4 ? [text(`no ${word} changes ${listed(namesOf(atlas, calm))}`)] : []),
          text(`no ${word} changes ${calm.length} of the ${count(columns.length, noun)}`),
        ),
        calm,
        `The rows are the ${count(calm.length, noun)} without a ${word}.`,
        [],
        calm.map((c) => rowOf(c)),
      ),
    )
  return out
}

const kinds = [
  ['added', 'new'],
  ['removed', 'gone'],
  ['renamed', 'renamed'],
  ['moved', 'moved'],
] as const

/** What is not the same as in the earlier version. It counts the changes at all levels. */
const redline: Teller = (t) => {
  const { atlas } = t
  const { baseline, full } = atlas
  if (!baseline) return []
  const { focus } = atlas.options
  const [before, after] = focus
    ? [baseline.full.with({ focus: baseline.full.find(focus) ? focus : undefined }), full.with({ focus })]
    : [baseline.full, full]
  // The picture compares these two versions also, when it shows a higher level.
  const changes: Difference[] = focus
    ? atlas.memo('headline changes', () => compare(before, after))
    : full.memo('changes', () => compare(before, after))
  const values = atlas.memo('headline values', () =>
    compareValues(before, after).filter((v) => v.steps.length),
  )
  const text = (words: string, named = false) => told(t, words, { named, level: false })
  const levels = t.combined ? ' The rows are from all levels of the model.' : ''
  const see = (ids: readonly string[]) => [...new Set(ids.flatMap((id) => atlas.visible(id) ?? []))]
  const out: Headline[] = []
  const changed = new Set(values.flatMap((v) => v.steps.map((s) => s.id)))
  const parts = kinds.flatMap(([kind, word]) => {
    const n = changes.filter((c) => c.kind === kind).length
    return n ? [`${decimal(n)} ${word}`] : []
  })
  const where = (c: Difference) =>
    c.kind === 'renamed'
      ? `was ${c.before}`
      : c.kind === 'moved'
        ? `from ${c.from ?? 'the top level'} to ${c.to ?? 'the top level'}`
        : c.kind === 'removed'
          ? `was in ${c.from ?? 'the top level'}`
          : undefined
  const changeRows = (list: readonly Difference[]): ProofRow[] =>
    list.map((c) => ({
      id: c.id,
      name: c.name,
      values: [kinds.find(([k]) => k === c.kind)![1], where(c)],
    }))
  const columns = ['Change', 'Detail']
  const only = changes.length === 1 ? changes[0] : undefined
  if (changes.length)
    out.push(
      say(
        only
          ? fit(
              text(
                `one change since the earlier version: ${only.name} is ${kinds.find(([k]) => k === only.kind)![1]}`,
              ),
              text(`one change since the earlier version: ${parts[0]}`),
            )
          : fit(
              text(
                `${count(changes.length, 'change')} since the earlier version: ${listed(parts, 4)}`,
                true,
              ),
              text(`${count(changes.length, 'change')}: ${listed(parts, 4)}`, true),
            ),
        see(changes.map((c) => c.id)),
        `Each row is one change to the tree of capabilities. One capability can have two changes.${levels}${changed.size ? ` ${capabilities(changed.size)} also ${one(changed.size, 'has', 'have')} a new value.` : ''}`,
        columns,
        changeRows(changes),
      ),
    )
  else {
    const list = values.map((v) => v.label)
    out.push(
      say(
        changed.size
          ? fit(
              text(
                `no capability is new, gone, renamed or moved, but ${decimal(changed.size)} ${one(changed.size, 'has', 'have')} a new value`,
              ),
            )
          : text('the capabilities are the same as in the earlier version'),
        see([...changed]),
        changed.size
          ? `Each row is one attribute, with the number of capabilities that have another value than before. One capability can have more than one.${levels}`
          : 'All ids, names, places and values are the same in both versions.',
        changed.size ? ['Capabilities with a new value'] : [],
        list.map((name, i) => ({ name, values: [values[i].steps.length] })),
      ),
    )
  }
  const sums = values.filter(
    (v) =>
      v.how &&
      v.status === 'changed' &&
      v.before !== undefined &&
      v.after !== undefined &&
      v.before !== v.after,
  )
  const amount = sums.find((v) => v.how === 'sum') ?? sums[0]
  if (amount) {
    const m = after.measures.get(amount.column)!
    const label = lower(amount.label)
    const [a, b] = [amount.before!, amount.after!]
    const unit = m.unit ? (m.unit === '%' ? '%' : ' ' + m.unit) : ''
    const number = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 })
    const was = [...before.measures.values()].find((x) => x.id === m.id || x.label === m.label)!
    const old = new Map(before.leaves.map((l) => [l.id, { l, v: before.number(was, l) }]))
    const now = new Map(after.leaves.map((l) => [l.id, { l, v: after.number(m, l) }]))
    const rows = [...new Set([...now.keys(), ...old.keys()])]
      .map((id) => ({
        id,
        name: (now.get(id) ?? old.get(id))!.l.name,
        values: [old.get(id)?.v, now.get(id)?.v],
      }))
      .filter((r) => r.values[0] !== r.values[1])
    const size = (r: (typeof rows)[number]) => Math.abs((r.values[1] ?? 0) - (r.values[0] ?? 0))
    const mean = amount.how === 'mean'
    out.push(
      say(
        fit(
          text(
            `the ${mean ? 'mean ' : ''}${label} goes ${b > a ? 'up' : 'down'} from ${number(a)} to ${number(b)}${unit}`,
          ),
          text(`${label} goes ${b > a ? 'up' : 'down'} from ${number(a)} to ${number(b)}${unit}`),
        ),
        see(rows.map((r) => r.id)),
        mean
          ? `This is the mean of all capabilities at the last level with a value: ${[...old.values()].filter((x) => x.v !== undefined).length} before, and ${[...now.values()].filter((x) => x.v !== undefined).length} now. The rows have another value than before.`
          : `This is the sum of all capabilities at the last level. The rows have another value than before, also those that are new or gone, and the sum of their differences is ${number(b - a)}.`,
        [`Before${m.unit ? ` (${m.unit})` : ''}`, `Now${m.unit ? ` (${m.unit})` : ''}`],
        rows.sort((x, y) => size(y) - size(x)),
      ),
    )
  }
  if (changes.length > 2) {
    const domains = new Map<string, { name: string; node?: Node; list: Difference[] }>()
    for (const c of changes) {
      const node = after.find(c.id) ?? before.find(c.id)!
      const top = node.domain
      const old = domains.get(top.id) ?? { name: top.name, node: after.find(top.id), list: [] }
      old.list.push(c)
      domains.set(top.id, old)
    }
    const { most, all } = tops([...domains.values()], (d) => d.list.length)
    if (all.length === 1 && most > 1 && domains.size > 1)
      out.push(
        say(
          fit(
            text(
              `${decimal(most)} of the ${count(changes.length, 'change')} are in ${all[0].name}, more than in any other ${after.topLevel}`,
              true,
            ),
            text(`${decimal(most)} of the ${count(changes.length, 'change')} are in ${all[0].name}`, true),
          ),
          see(all[0].list.map((c) => c.id)),
          `Each row is a ${after.topLevel}, with its number of changes. A capability that is gone counts where it was.${levels}`,
          ['Changes'],
          [...domains]
            .sort((a, b) => b[1].list.length - a[1].list.length)
            .map(([id, d]) => ({ id, name: d.name, values: [d.list.length] })),
        ),
      )
  }
  for (const [kind, word] of kinds.slice(0, 2)) {
    const list = changes.filter((c) => c.kind === kind)
    if (list.length && list.length < 4 && changes.length > 1)
      out.push(
        say(
          text(`${listed(list.map((c) => c.name))} ${one(list.length, 'is', 'are')} ${word}`, true),
          see(list.map((c) => c.id)),
          `The rows are the ${capabilities(list.length)} that ${one(list.length, 'is', 'are')} ${word} since the earlier version.${levels}`,
          columns,
          changeRows(list),
        ),
      )
  }
  return out
}

/** What each organisation brings, and what is still open. */
const zipper: Teller = (t) => {
  const ours = t.measure('ours'),
    theirs = t.measure('theirs')
  const id = t.encoding.decision
  const decision = typeof id === 'string' ? t.atlas.measures.get(id) : undefined
  // At a higher level, a domain would hide the decisions of its groups, so the sentence counts the groups.
  const deep = t.combined && t.atlas.groups.every((g) => g.implicit)
  const atlas = deep ? t.atlas.with({ level: undefined }) : t.atlas
  const rows = atlas.groups.flatMap((group) => {
    const a = atlas.number(ours.measure, group),
      b = atlas.number(theirs.measure, group)
    return a === undefined || b === undefined
      ? []
      : [{ group, a, b, v: decision ? verdict(atlas.value(decision, group)) : ('open' as const) }]
  })
  if (!rows.length) return []
  const noun = groupNoun(
    t,
    rows.map((r) => r.group),
  )
  const open = openedOf(t)
  const level = t.combined ? depthOf(t, rows[0].group) : 0
  const place = [
    ...(open ? ['In ' + open] : []),
    ...(level ? [`${open ? 'at' : 'At'} level ${level}`] : []),
  ]
  const text = (words: string, named = false) =>
    place.length ? `${place.join(', ')}, ${words}` : named ? words : upper(words)
  const nodes = (list: readonly { group: Node }[]) =>
    seenAs(
      t,
      list.map((r) => r.group),
    )
  const value = (m: Bound, v: number) => Math.round(v * 10) / 10 + (m.unit === '%' ? '%' : '')
  const words = { ours: 'keep ours', theirs: 'use theirs', new: 'build new', open: 'open' }
  const row = (r: (typeof rows)[number]) =>
    rowOf(
      r.group,
      ...(decision ? [words[r.v]] : []),
      Math.round(r.a * 100) / 100,
      Math.round(r.b * 100) / 100,
    )
  const columns = [...(decision ? ['Decision'] : []), withUnit(ours), withUnit(theirs)]
  const note =
    (noun === 'capability'
      ? ''
      : ` The value of a ${noun} is the mean of its capabilities${decision ? ', and its decision is the one that most of them have' : ''}.`) +
    (deep ? ' The picture shows one line for each domain, and this counts the level below it.' : '')
  const of = (v: 'ours' | 'theirs' | 'new' | 'open') => rows.filter((r) => r.v === v)
  const things = count(rows.length, noun)
  const out: Headline[] = []
  if (decision) {
    const [keep, use, build, left] = [
      of('ours').length,
      of('theirs').length,
      of('new').length,
      of('open').length,
    ]
    const done = rows.length - left
    const all =
      keep === rows.length
        ? `we keep ours in ${part(keep, keep, noun)}`
        : use === rows.length
          ? `we use theirs in ${part(use, use, noun)}`
          : undefined
    const parts = [
      ...(keep ? [`keep ours in ${keep}`] : []),
      ...(use ? [`use theirs in ${use}`] : []),
      ...(build ? [`build new in ${build}`] : []),
    ]
    out.push(
      say(
        !done
          ? text(`none of the ${things} has a decision`)
          : all
            ? text(all)
            : fit(
                text(
                  `of ${things}, we ${listed(parts)}${left ? `, and ${left} ${one(left, 'is', 'are')} open` : ''}`,
                ),
                text(
                  `${done} of ${things} ${one(done, 'has', 'have')} a decision: ${listed([
                    ...(keep ? [`${keep} ours`] : []),
                    ...(use ? [`${use} theirs`] : []),
                    ...(build ? [`${build} new`] : []),
                  ])}`,
                  true,
                ),
              ),
        nodes(rows.filter((r) => r.v !== 'open')),
        `Each row is a ${noun} with its decision. The ones without a decision come first. "Theirs" is ${theirs.label}.${note}`,
        columns,
        [...of('open'), ...of('theirs'), ...of('new'), ...of('ours')].map(row),
      ),
    )
    const weak = rows.filter((r) => (r.v === 'ours' && r.b > r.a) || (r.v === 'theirs' && r.a > r.b))
    if (weak.length)
      out.push(
        say(
          fit(
            ...(weak.length < 4
              ? [
                  text(
                    `${listed(
                      namesOf(
                        atlas,
                        weak.map((r) => r.group),
                      ),
                    )} ${one(weak.length, 'has a decision', 'have a decision')} for the weaker side`,
                    true,
                  ),
                ]
              : []),
            text(
              `the decision is for the weaker side in ${weak.length} of the ${done} ${count(2, noun).slice(2)} that have one`,
            ),
          ),
          nodes(weak),
          `The rows are the ${count(weak.length, noun)} for which the other side has the higher ${lower(ours.label)}.${note}`,
          columns,
          [...weak].sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b)).map(row),
        ),
      )
    const wide = of('open').filter((r) => r.a !== r.b)
    const next = tops(wide, (r) => Math.abs(r.a - r.b))
    if (wide.length > 1 && next.all.length === 1) {
      const [r] = next.all
      out.push(
        say(
          fit(
            text(
              `the easiest open decision is ${nameOf(atlas, r.group)}: ours has ${value(ours, r.a)} and theirs ${value(theirs, r.b)}`,
            ),
            text(`the easiest open decision is ${nameOf(atlas, r.group)}`),
          ),
          nodes([r]),
          `The rows are the ${count(left, noun)} without a decision, the largest difference first.${note}`,
          columns,
          [...of('open')].sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b)).map(row),
        ),
      )
    }
  }
  const better = rows.filter((r) => r.a > r.b),
    worse = rows.filter((r) => r.b > r.a),
    equal = rows.length - better.length - worse.length
  if (better.length || worse.length)
    out.push(
      say(
        better.length === rows.length
          ? text(`ours is the stronger side in ${part(rows.length, rows.length, noun)}`)
          : worse.length === rows.length
            ? text(`theirs is the stronger side in ${part(rows.length, rows.length, noun)}`)
            : better.length && worse.length
              ? fit(
                  text(
                    `ours is stronger in ${better.length} of ${things}, and theirs in ${worse.length}${equal ? `, with ${equal} equal` : ''}`,
                  ),
                  text(`ours is stronger in ${better.length} of ${things}, and theirs in ${worse.length}`),
                )
              : text(
                  `${better.length ? 'ours' : 'theirs'} is stronger in ${rows.length - equal} of ${things}, and ${equal === 1 ? 'the other one is' : `the other ${equal} are`} equal`,
                ),
        nodes(rows),
        `Each row is a ${noun} with ${lower(ours.label)} on both sides, the largest difference first. "Theirs" is ${theirs.label}.${note}`,
        columns,
        [...rows].sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b)).map(row),
      ),
    )
  else
    out.push(
      say(
        text(`both sides are equally strong in ${part(rows.length, rows.length, noun)}`),
        nodes(rows),
        `Each row is a ${noun} with ${lower(ours.label)} on both sides.${note}`,
        columns,
        rows.map(row),
      ),
    )
  return out
}

/** The gaps to the target, and the ones that no programme changes. */
const eyes: Teller = (t) => {
  const { atlas } = t
  const set = t.set('programmes')!
  const now = t.measure('maturity'),
    goal = t.measure('target'),
    importance = t.maybe('importance')
  const items = set.items.filter((i) => i.nodes.length)
  const who = atlas.leaves.map((node) => {
    const a = now.of(node),
      b = goal.of(node)
    const gap = a === undefined || b === undefined ? undefined : Math.max(0, b - a)
    return {
      node,
      own: items.filter((i) => i.nodes.includes(node)),
      gap,
      need: (gap ?? 0) * (importance ? (importance.of(node) ?? 0) : 1),
    }
  })
  type Who = (typeof who)[number]
  const word = itemNoun(set, 'programme')
  const text = (words: string, named = false) => told(t, words, { named })
  const note = combinedNote(t)
  const nodes = (list: readonly Who[]) => list.map((w) => w.node)
  const columns = [withUnit(now), withUnit(goal), ...(importance ? [importance.label] : [])]
  const row = (w: Who, ...more: ProofRow['values']) =>
    rowOf(w.node, ...more, now.of(w.node), goal.of(w.node), ...(importance ? [importance.of(w.node)] : []))
  const heavy = (list: readonly Who[]) =>
    [...list].sort((a, b) => b.need - a.need || a.node.index - b.node.index)
  const gaps = who.filter((w) => w.gap)
  const known = who.filter((w) => w.gap !== undefined).length
  if (!known) return []
  if (!gaps.length)
    return [
      say(
        text(
          known === who.length
            ? 'no capability has a gap to its target'
            : `none of the ${capabilities(known)} with a known gap is below its target`,
        ),
        [],
        `The gap is ${lower(goal.label)} minus ${lower(now.label)}.${note}`,
        columns,
        who.filter((w) => w.gap !== undefined).map((w) => row(w)),
      ),
    ]
  const missing = who.length - known
  const rule = ` A gap is ${lower(goal.label)} above ${lower(now.label)}.${missing ? ` ${capabilities(missing)} without one of these values ${one(missing, 'does', 'do')} not count.` : ''}${note}`
  const dark = heavy(gaps.filter((w) => !w.own.length))
  const all = count(gaps.length, 'gap')
  const out: Headline[] = []

  const timed = items.filter((i) => i.start !== undefined && i.end !== undefined)
  const step = Number(t.setting('month') ?? 0)
  if (set.dated && timed.length && step > 0) {
    const at = Math.floor(Math.min(...timed.map((i) => i.start!))) + step - 1
    const cold = (i: Item) => i.start !== undefined && i.end !== undefined && i.start >= at + 1
    const out1 = (i: Item) => i.start !== undefined && i.end !== undefined && !cold(i) && i.end < at
    const burns = gaps.filter((w) => w.own.some((i) => !cold(i) && !out1(i)))
    const waits = gaps.filter((w) => w.own.some(cold) && !burns.includes(w))
    const work = heavy(burns)
    out.push(
      say(
        fit(
          text(
            `in ${month(at)}, a ${word} works on ${burns.length} of the ${all}, and ${waits.length} ${one(waits.length, 'waits', 'wait')} for a later one`,
          ),
          text(`in ${month(at)}, a ${word} works on ${burns.length} of the ${all}`),
        ),
        nodes([...work, ...waits]),
        `The rows are the gaps with a ${word} that runs in ${month(at)}, and after them the ${waits.length} that only a later one changes.${rule}`,
        ['State', ...columns],
        [...work.map((w) => row(w, 'in work')), ...heavy(waits).map((w) => row(w, 'waits'))],
      ),
    )
  }
  out.push(
    say(
      !dark.length
        ? gaps.length === 1
          ? text(`a ${word} works on the only gap to the target: ${nameOf(atlas, gaps[0].node)}`)
          : text(`a ${word} works on each of the ${all} to the target`)
        : gaps.length === 1
          ? text(`nobody works on the only gap to the target: ${nameOf(atlas, dark[0].node)}`)
          : dark.length === gaps.length
            ? text(`nobody works on any of the ${all} to the target`)
            : text(`nobody works on ${dark.length} of the ${all} to the target`),
      nodes(dark.length ? dark : gaps),
      dark.length
        ? `The rows are the ${count(dark.length, 'gap')} that no ${word} changes.${rule}`
        : `Each row is a gap, with the number of ${word}s that change it.${rule}`,
      dark.length ? columns : [`${upper(word)}s`, ...columns],
      dark.length ? dark.map((w) => row(w)) : heavy(gaps).map((w) => row(w, w.own.length)),
    ),
  )
  if (dark.length > 1) {
    const top = tops(dark, (w) => w.need)
    const kind = importance ? 'most important' : 'largest'
    const [w] = top.all
    if (top.all.length < 4 && top.most > 0)
      out.push(
        say(
          top.all.length === 1
            ? fit(
                text(
                  `the ${kind} gap that nobody works on is ${nameOf(atlas, w.node)}: from ${now.text(now.of(w.node))} to ${goal.text(goal.of(w.node))}`,
                ),
                text(`the ${kind} gap that nobody works on is ${nameOf(atlas, w.node)}`),
              )
            : text(`the ${kind} gaps that nobody works on are ${listed(namesOf(atlas, nodes(top.all)))}`),
          nodes(top.all),
          `The rows are in the order of the gap${importance ? `, multiplied by ${lower(importance.label)}` : ''}.${rule}`,
          columns,
          dark.map((x) => row(x)),
        ),
      )
  }
  const done = who.filter((w) => w.gap === 0 && w.own.length)
  if (done.length)
    out.push(
      say(
        text(
          `${capabilities(done.length)} at the target ${one(done.length, 'has', 'have')} a ${word}, and ${dark.length ? `${count(dark.length, 'gap')} ${one(dark.length, 'has', 'have')} none` : 'each gap has one too'}`,
          true,
        ),
        nodes(done),
        `The rows are the ${capabilities(done.length)} at the target that a ${word} changes.${rule}`,
        [`${upper(word)}s`, ...columns],
        done.map((w) => row(w, w.own.map((i) => i.name).join('; '))),
      ),
    )
  const byDomain = atlas.domains.map((d) => ({ d, own: dark.filter((w) => w.node.domain === d) }))
  const most = tops(byDomain, (x) => x.own.length)
  if (dark.length > 3 && most.all.length === 1 && byDomain.length > 1)
    out.push(
      say(
        fit(
          ...(most.most < dark.length
            ? [
                text(
                  `${most.most} of the ${dark.length} gaps that nobody works on are in ${nameOf(atlas, most.all[0].d)}, the most of all`,
                  true,
                ),
              ]
            : []),
          text(
            `${most.most < dark.length ? `${most.most} of the ${dark.length}` : `all ${dark.length}`} gaps that nobody works on are in ${nameOf(atlas, most.all[0].d)}`,
            most.most < dark.length,
          ),
        ),
        nodes(most.all[0].own),
        `Each row is a ${atlas.topLevel}, with the number of gaps that no ${word} changes.${rule}`,
        ['Gaps'],
        byDomain
          .filter((x) => x.own.length)
          .sort((a, b) => b.own.length - a.own.length)
          .map((x) => rowOf(x.d, x.own.length)),
      ),
    )
  return out
}

/** Where load, programmes and a low maturity come together. The view measures the pressure. */
const forecast: Teller = (t) => {
  const { calendar, stations } = readForecast(t)
  const { periods, kind } = calendar
  const known = stations.filter((s): s is Known => !!s.air)
  if (!known.length) return []
  const isGroup = known.some((s) => s.node.implicit || s.node.children.length)
  const noun = isGroup
    ? groupNoun(
        t,
        known.map((s) => s.node),
      )
    : 'capability'
  const unit = kind === 'time' ? 'period' : kind
  const limit = t.measure('load').measure.limit
  const text = (words: string, named = false) => told(t, words, { named })
  const maturity = t.maybe('maturity')
  const set = t.set('programmes')
  const rule =
    ` A storm starts when the load, in percent of the ${limit === undefined ? 'highest load' : 'limit'}, is above 100 together with ${
      [
        ...(set ? [`5 for each ${itemNoun(set, 'programme')}`] : []),
        ...(maturity ? [`up to 10 for a low ${lower(maturity.label)}`] : []),
      ].join(' and ') || 'nothing else'
    }.` + combinedNote(t)
  const share = (n: number) => part(n, known.length, noun)
  const nodes = (list: readonly Known[]) => list.map((s) => s.node)
  const columns = ['Load (% of the limit)', `${upper(itemNoun(set, 'programme'))}s`, 'Low maturity', 'Sum']
  if (limit === undefined) columns[0] = 'Load (% of the highest)'
  const round = (v: number) => Math.round(v * 10) / 10
  const row = (s: Known, p: number, ...more: ProofRow['values']) => {
    const a = s.air[p]
    return rowOf(
      s.node,
      ...more,
      round(a.load),
      a.programmes.length,
      round(a.weak),
      round(1100 - a.pressure),
    )
  }
  const strong = (list: readonly Known[], p: number) =>
    [...list].sort((a, b) => a.air[p].pressure - b.air[p].pressure)
  const storms = periods.map((_, p) => stormsIn(known, p) as Known[])
  const total = storms.reduce((a, s) => a + s.length, 0)
  const have = (n: number) => one(n, 'has', 'have')
  const out: Headline[] = []

  const picked = Number(t.setting('month') ?? 0) - 1
  const usual = t.scene.params.find((p) => p.key === 'month')?.default
  if (periods[picked] && Number(usual) !== picked + 1) {
    const here = strong(storms[picked], picked)
    out.push(
      say(
        here.length && here.length < 4
          ? fit(
              text(
                `${periods[picked].when}, ${share(here.length)} ${have(here.length)} a storm: ${listed(namesOf(t.atlas, nodes(here)))}`,
              ),
              text(`${periods[picked].when}, ${share(here.length)} ${have(here.length)} a storm`),
            )
          : text(
              `${periods[picked].when}, ${share(here.length)} ${have(Math.max(1, here.length))} a storm`,
            ),
        nodes(here),
        `${here.length ? `The rows are the ${count(here.length, noun)} with a storm.` : `Each row is a ${noun}.`}${rule}`,
        columns,
        (here.length ? here : strong(known, picked)).map((s) => row(s, picked)),
      ),
    )
  }
  const worst = tops(
    periods.map((p, i) => ({ ...p, i })),
    (p) => storms[p.i].length,
  )
  if (worst.most > 0) {
    const [first] = worst.all
    const words = listed(worst.all.map((p) => p.words))
    const all = strong(storms[first.i], first.i)
    out.push(
      say(
        worst.all.length === 1
          ? fit(
              text(`${words} is the worst ${unit}, with a storm in ${share(worst.most)}`),
              text(`the worst ${unit} is ${words}, with ${count(worst.most, 'storm')}`),
            )
          : worst.all.length < 4
            ? fit(
                text(`${words} are the worst ${unit}s, with a storm in ${share(worst.most)} each`),
                text(`${words} are the worst ${unit}s, with ${count(worst.most, 'storm')} each`),
              )
            : text(
                `${share(worst.most)} ${have(worst.most)} a storm in ${worst.all.length === periods.length ? every(periods.length, count(periods.length, unit)) : `each of the ${worst.all.length} worst ${unit}s`}`,
              ),
        nodes(all),
        `The rows are the ${count(worst.most, noun)} with a storm ${first.when}.${rule}`,
        columns,
        all.map((s) => row(s, first.i)),
      ),
    )
  } else
    out.push(
      say(
        text(`no ${noun} has a storm in any of the ${count(periods.length, unit)}`),
        [],
        `Each row is a ${noun} in its worst ${unit}.${rule}`,
        columns,
        known
          .map((s) => {
            const p = s.air.reduce((a, x, i) => (x.pressure < s.air[a].pressure ? i : a), 0)
            return { r: row(s, p), v: s.air[p].pressure }
          })
          .sort((a, b) => a.v - b.v)
          .map((x) => x.r),
      ),
    )
  if (total > 1) {
    const list = storms.flatMap((all, p) => all.map((s) => ({ s, p, air: s.air[p] })))
    const top = tops(list, (x) => -x.air.pressure)
    if (top.all.length === 1) {
      const [{ s, p, air }] = top.all
      const n = air.programmes.length
      const base = `the strongest storm is in ${nameOf(t.atlas, s.node)}${kind === 'time' ? ', ' : ' '}${periods[p].when}`
      const load = `load at ${Math.round(air.load)}% of the ${limit === undefined ? 'highest one' : 'limit'}`
      out.push(
        say(
          fit(
            text(`${base}: ${load}${n ? ` and ${count(n, itemNoun(set, 'programme'))}` : ''}`),
            text(base),
          ),
          nodes([s]),
          `The rows are the storms, the strongest one first.${rule}`,
          [upper(unit), ...columns],
          [...list]
            .sort((a, b) => a.air.pressure - b.air.pressure)
            .map((x) => row(x.s, x.p, periods[x.p].words)),
        ),
      )
    }
    const own = list.filter((x) => x.air.load < 100)
    if (own.length && limit !== undefined) {
      const change = own.some((x) => x.air.programmes.length)
      const cause = change
        ? own.some((x) => x.air.weak > 0)
          ? 'change and low maturity'
          : 'change'
        : 'low maturity'
      out.push(
        say(
          fit(
            text(
              own.length === total
                ? `all ${total} storms come with a load below the limit: ${cause} ${cause.includes(' and ') ? 'make' : 'makes'} them`
                : `${own.length} of the ${total} storms come with a load below the limit: ${cause} ${cause.includes(' and ') ? 'make' : 'makes'} them`,
              own.length < total,
            ),
            text(`${own.length} of the ${total} storms come with a load below the limit`, true),
          ),
          nodes([...new Set(own.map((x) => x.s))]),
          `The rows are the ${count(own.length, 'storm')} with a load below 100% of the limit.${rule}`,
          [upper(unit), ...columns],
          [...own]
            .sort((a, b) => a.air.pressure - b.air.pressure)
            .map((x) => row(x.s, x.p, periods[x.p].words)),
        ),
      )
    }
  }
  const always = known.filter((s) => s.air.every((a) => a.weather > 1))
  // It says nothing new when the same places have a storm all the time.
  const same = worst.all.length === periods.length && worst.most === always.length
  if (always.length && periods.length > 1 && !same)
    out.push(
      say(
        fit(
          ...(always.length < 4
            ? [
                text(
                  `${listed(namesOf(t.atlas, nodes(always)))} ${have(always.length)} rain or a storm in ${every(periods.length, count(periods.length, unit))}`,
                  true,
                ),
              ]
            : []),
          text(
            `${share(always.length)} ${have(always.length)} rain or a storm in ${every(periods.length, count(periods.length, unit))}`,
          ),
        ),
        nodes(always),
        `The rows are the ${count(always.length, noun)}, with the number of storms. It rains when the same sum is above 85.${rule}`,
        ['Storms'],
        always
          .map((s) => rowOf(s.node, s.air.filter((a) => a.weather === 3).length))
          .sort((a, b) => Number(b.values[0]) - Number(a.values[0])),
      ),
    )
  return out
}

/** When each capability reaches its target. The view tells which arrival waits for another one. */
const arrivals: Teller = (t) => {
  const { atlas } = t
  const set = t.set('programmes')!
  const now = t.measure('value'),
    goal = t.measure('target')
  const gate = atlas.domains.find((d) => d.id === t.setting('gate'))
  const { asOf } = atlas.input
  const date =
    set.dated && typeof asOf === 'string' && /^\d{4}-\d{2}/.test(asOf)
      ? Math.floor(toMonths(asOf))
      : undefined
  const leaves = atlas.leaves.filter((l) => !gate || l.domain === gate)
  const known = leaves.filter((l) => now.of(l) !== undefined && goal.of(l) !== undefined)
  const rows = known
    .filter((l) => goal.of(l)! - now.of(l)! > 1e-9)
    .map((node) => {
      const own = set.items.filter((i) => i.nodes.includes(node))
      const ends = own.map((i) => i.end ?? -Infinity)
      const end = Math.max(...ends)
      const status = t.scene.notes.get(node.id)?.find(([label]) => label === 'Status')?.[1] ?? ''
      return {
        node,
        own,
        end: own.length && Number.isFinite(end) ? end : undefined,
        waits: status.startsWith('Waits for ') ? status.slice(10) : undefined,
      }
    })
  type Row = (typeof rows)[number]
  if (!known.length) return []
  const word = itemNoun(set, 'programme')
  const place = gate ? nameOf(atlas, gate) : undefined
  const text = (words: string, named = false) =>
    place ? told(t, `in ${place}, ${words}`) : told(t, words, { named })
  const note = combinedNote(t)
  const missing = leaves.length - known.length
  const rule = ` A gap is ${lower(goal.label)} above ${lower(now.label)}, and it closes when the last ${word} for it ends.${missing ? ` ${capabilities(missing)} without a value ${one(missing, 'does', 'do')} not count.` : ''}${note}`
  const nodes = (list: readonly Row[]) => list.map((r) => r.node)
  if (!rows.length)
    return [
      say(
        text(`each of the ${capabilities(known.length)} is at its target`),
        [],
        `No row has a gap.${missing ? ` ${capabilities(missing)} without a value ${one(missing, 'does', 'do')} not count.` : ''}${note}`,
        [withUnit(now), withUnit(goal)],
        known.map((l) => rowOf(l, now.of(l), goal.of(l))),
      ),
    ]
  const when = (r: Row) => (r.end === undefined ? 'No date' : momentOf(set, r.end))
  const flying = rows.filter((r) => r.own.length)
  const late = flying.filter((r) => date !== undefined && r.end !== undefined && Math.floor(r.end) < date)
  const closes = flying.filter((r) => !late.includes(r))
  const nobody = rows.length - flying.length
  const all = count(rows.length, 'gap')
  const slots = new Map<string, Row[]>()
  for (const r of [...closes].sort((a, b) => (a.end ?? Infinity) - (b.end ?? Infinity)))
    slots.set(when(r), [...(slots.get(when(r)) ?? []), r])
  const slotRows: ProofRow[] = [
    ...[...slots].map(([name, list]) => ({ name, values: [list.length] })),
    ...(late.length ? [{ name: `Late: the last ${word} has ended`, values: [late.length] }] : []),
    ...(nobody ? [{ name: `No ${word}`, values: [nobody] }] : []),
  ]
  const ends = closes.flatMap((r) => (r.end === undefined ? [] : [r.end]))
  const by = ends.length === closes.length && ends.length ? ` by ${momentOf(set, Math.max(...ends))}` : ''
  const what =
    closes.length === rows.length
      ? rows.length === 1
        ? 'the only gap'
        : every(rows.length, all)
      : closes.length
        ? `${closes.length} of ${all}`
        : `none of the ${all}`
  const rest = [
    ...(late.length ? [`${late.length} ${one(late.length, 'is', 'are')} late`] : []),
    ...(nobody
      ? [
          late.length
            ? `${nobody} ${one(nobody, 'has', 'have')} no ${word}`
            : closes.length + nobody === rows.length && closes.length
              ? `nobody works on the other ${nobody === 1 ? 'one' : nobody}`
              : 'nobody works on them',
        ]
      : []),
  ]
  const out: Headline[] = []
  out.push(
    say(
      closes.length
        ? fit(
            text(
              `the plan closes ${what}${by}${rest.length ? `, and ${listed(rest)}`.replace(', and', rest.length > 1 ? ':' : ', and') : ''}`,
            ),
            text(`the plan closes ${what}${by}`),
          )
        : late.length
          ? text(`the plan closes ${what}: ${listed(rest)}`)
          : text(
              `no ${word} works on ${rows.length === 1 ? 'the only gap' : `any of the ${all}`} to the target`,
            ),
      nodes(closes.length ? closes : rows),
      `Each row is a time, with the number of gaps that close then. The sum is ${rows.length}.${rule}`,
      ['Gaps'],
      slotRows,
    ),
  )
  const waits = closes.filter((r) => r.waits)
  const cause = rows.find((r) => t.scene.notes.get(r.node.id)?.some(([label]) => label === 'Wait for it'))
  const held = cause ? waits.filter((r) => r.waits === cause.node.short) : []
  const waitRows = (list: readonly Row[]) => list.map((r) => rowOf(r.node, when(r), r.waits))
  const waitColumns = ['Arrives', 'Waits for']
  if (cause && held.length) {
    const name = nameOf(atlas, cause.node)
    out.push(
      say(
        fit(
          text(
            `${held.length} of the ${closes.length} wait for ${name}, ${cause.own.length ? 'which comes later' : `which no ${word} changes`}`.replace(
              ' wait for',
              ' arrivals wait for',
            ),
            true,
          ),
          text(`${count(held.length, 'arrival')} wait for ${name}`, true),
        ),
        [cause.node, ...nodes(held)],
        `The rows need ${name}, and reach their target before it does. This looks one link back only.${rule}`,
        waitColumns,
        waitRows(held),
      ),
    )
  } else if (waits.length)
    out.push(
      say(
        fit(
          text(
            `${waits.length} of the ${count(closes.length, 'arrival')} ${one(waits.length, 'waits', 'wait')} for a capability that comes later or never`,
            true,
          ),
        ),
        nodes(waits),
        `Each row needs a capability that reaches its target later, or that no ${word} changes. This looks one link back only.${rule}`,
        waitColumns,
        waitRows(waits),
      ),
    )
  if (late.length)
    out.push(
      say(
        text(
          `${count(late.length, 'gap')} ${one(late.length, 'is', 'are')} still open after the last ${word} for ${one(late.length, 'it', 'them')} has ended`,
          true,
        ),
        nodes(late),
        `The rows had their last ${word} before ${month(date!)}, the date of the model.${rule}`,
        [`Last ${word} ended`],
        late.map((r) => rowOf(r.node, when(r))),
      ),
    )
  const same = tops([...slots], ([, list]) => list.length)
  if (slots.size > 1 && same.all.length === 1 && same.most > 2 && same.all[0][0] !== 'No date')
    out.push(
      say(
        text(
          `${same.most} of the ${count(closes.length, 'arrival')} come ${set.dated ? 'in the same month' : 'at the same time'}: ${same.all[0][0]}`,
          true,
        ),
        nodes(same.all[0][1]),
        `Each row is a time, with the number of gaps that close then.${rule}`,
        ['Gaps'],
        slotRows.slice(0, slots.size),
      ),
    )
  const [next] = [...slots]
  if (next && slots.size > 1 && next[0] !== 'No date')
    out.push(
      say(
        fit(
          ...(next[1].length < 4
            ? [
                text(
                  `the next ${one(next[1].length, 'arrival is', 'arrivals are')} ${listed(namesOf(atlas, nodes(next[1])))} in ${next[0]}`,
                ),
              ]
            : []),
          text(`the next arrivals come in ${next[0]}: ${next[1].length} of the ${closes.length}`),
        ),
        nodes(next[1]),
        `The rows are the gaps that close first.${rule}`,
        [withUnit(now), withUnit(goal), upper(word)],
        next[1].map((r) =>
          rowOf(
            r.node,
            now.of(r.node),
            goal.of(r.node),
            r.own
              .filter((i) => i.end === r.end)
              .map((i) => i.name)
              .join('; '),
          ),
        ),
      ),
    )
  return out
}

/** Who must talk about one programme, and who else feels it. */
const table: Teller = (t) => {
  const { atlas } = t
  const set = t.set('programmes')!
  const items = set.items.filter((i) => i.nodes.length)
  const item = items.find((i) => i.id === t.setting('programme')) ?? items[0]
  if (!item) return []
  const units = t.set('units')
  const all = units?.items.filter((i) => i.nodes.length) ?? []
  const owners = (l: Node) => all.filter((u) => u.nodes.includes(l))
  const inside = new Set(item.nodes)
  const linked = t.has('links')
  const outside = linked
    ? [...new Set(t.links.filter((l) => inside.has(l.from) && !inside.has(l.to)).map((l) => l.to))].sort(
        (a, b) => a.index - b.index,
      )
    : []
  const text = (words: string, named = true) => told(t, words, { named })
  const note =
    combinedNote(t, 'A link there stands for all links between two capabilities at this level.') +
    (openedOf(t) ? ` It counts only what is inside ${openedOf(t)}.` : '')
  const feel = `${outside.length} ${one(outside.length, 'capability', 'capabilities')} outside ${one(outside.length, 'feels', 'feel')} it`
  const out: Headline[] = []
  const seats = units
    ? all
        .map((u) => ({
          name: u.name,
          id: undefined as string | undefined,
          own: item.nodes.filter((l) => u.nodes.includes(l)),
        }))
        .filter((s) => s.own.length)
    : atlas.domains
        .map((d) => ({ name: nameOf(atlas, d), id: d.id, own: item.nodes.filter((l) => l.domain === d) }))
        .filter((s) => s.own.length)
  const kind = units ? itemNoun(units, 'unit') : atlas.topLevel
  const of = units ? all.length : atlas.domains.length
  const seatRows: ProofRow[] = [...seats]
    .sort((a, b) => b.own.length - a.own.length)
    .map((s) => ({ ...(s.id && { id: s.id }), name: s.name, values: ['at the table', s.own.length] }))
  const nobody = units ? item.nodes.filter((l) => !owners(l).length) : []
  const at = `${item.name} needs ${of > 1 ? part(seats.length, of, kind) : `one ${kind}`} at the table`
  if (seats.length)
    out.push(
      say(
        fit(
          ...(outside.length
            ? [
                text(`${at}, and ${feel}`),
                text(`${item.name} needs ${count(seats.length, kind)}, and ${feel}`),
              ]
            : []),
          text(at),
        ),
        [...item.nodes, ...outside],
        `The first ${count(seats.length, 'row')} ${one(seats.length, 'is the', 'are the')} ${kind}${one(seats.length, '', 's')} that ${units ? 'own' : 'have'}${one(seats.length, 's', '').replace('haves', 'has')} what ${item.name} changes.${outside.length ? ` The other rows are the ${capabilities(outside.length)} that need one of these ${item.nodes.length}, one link away.` : ''}${note}`.replace(
          ' haves ',
          ' has ',
        ),
        ['Role', 'Capabilities in the change'],
        [...seatRows, ...outside.map((l) => rowOf(l, 'feels it'))],
      ),
    )
  else if (outside.length)
    out.push(
      say(
        text(`${item.name} changes ${capabilities(item.nodes.length)}, and ${feel}`),
        [...item.nodes, ...outside],
        `The rows need one of the ${item.nodes.length}, one link away.${note}`,
        [],
        outside.map((l) => rowOf(l)),
      ),
    )
  const late = all
    .filter((u) => !u.nodes.some((l) => inside.has(l)))
    .map((u) => ({ u, feels: outside.filter((l) => u.nodes.includes(l)) }))
    .filter((x) => x.feels.length)
    .sort((a, b) => b.feels.length - a.feels.length)
  if (late.length) {
    const [first] = late
    out.push(
      say(
        late.length === 1
          ? fit(
              text(
                `${first.u.name} has no place at the table, but ${item.name} touches ${first.feels.length} of its capabilities`,
              ),
              text(`${first.u.name} feels ${item.name}, but has no place at the table`),
            )
          : fit(
              ...(late.length < 4
                ? [
                    text(
                      `${listed(late.map((x) => x.u.name))} feel ${item.name}, but have no place at the table`,
                    ),
                  ]
                : []),
              text(`${count(late.length, kind)} feel ${item.name}, but have no place at the table`),
            ),
        [...new Set(late.flatMap((x) => x.feels))],
        `Each row is a ${kind} that owns nothing in the change, with its capabilities that feel it.${note}`,
        ['Capabilities that feel it', 'Names'],
        late.map((x) => ({
          name: x.u.name,
          values: [x.feels.length, x.feels.map((l) => l.name).join('; ')],
        })),
      ),
    )
  }
  const joint = item.nodes.filter((l) => owners(l).length > 1)
  if (joint.length)
    out.push(
      say(
        text(
          `${part(joint.length, item.nodes.length, 'capability')} in ${item.name} ${one(joint.length, 'has', 'have')} more than one owner`,
          !!(joint.length < item.nodes.length || item.nodes.length < 2),
        ),
        joint,
        `The rows are the ${capabilities(joint.length)} that more than one ${kind} owns.${note}`,
        ['Owners'],
        joint.map((l) =>
          rowOf(
            l,
            owners(l)
              .map((u) => u.name)
              .join('; '),
          ),
        ),
      ),
    )
  if (nobody.length)
    out.push(
      say(
        nobody.length === item.nodes.length && nobody.length > 1
          ? text(`nobody owns any of the ${capabilities(nobody.length)} in ${item.name}`, false)
          : text(
              `nobody owns ${nobody.length} of the ${capabilities(item.nodes.length)} in ${item.name}`,
              false,
            ),
        nobody,
        `The rows are in no ${kind} of the model.${note}`,
        [],
        nobody.map((l) => rowOf(l)),
      ),
    )
  const groups = atlas.groups
    .map((g) => ({ g, own: outside.filter((l) => l.group === g) }))
    .filter((x) => x.own.length)
  const most = tops(groups, (x) => x.own.length)
  if (groups.length > 2 && most.all.length < 3 && most.most > 1)
    out.push(
      say(
        text(
          `outside ${item.name}, ${listed(
            namesOf(
              atlas,
              most.all.map((x) => x.g),
            ),
          )} ${one(most.all.length, 'feels', 'feel')} it most, with ${capabilities(most.most)}${most.all.length > 1 ? ' each' : ''}`,
          false,
        ),
        most.all.flatMap((x) => x.own),
        `Each row is a ${groupNoun(t)}, with the number of its capabilities that need one in the change.${note}`,
        ['Capabilities that feel it'],
        [...groups].sort((a, b) => b.own.length - a.own.length).map((x) => rowOf(x.g, x.own.length)),
      ),
    )
  return out
}

/** The order of the improvements: a capability waits for the ones that it needs. */
const ascent: Teller = (t) => {
  const { atlas } = t
  const now = t.measure('maturity'),
    goal = t.measure('target'),
    importance = t.maybe('importance')
  const least = Number(t.setting('gap'))
  const gap = (l: Node) => {
    const a = now.of(l),
      b = goal.of(l)
    return a === undefined || b === undefined ? 0 : Math.max(0, b - a)
  }
  // The atlas keeps the plan that the picture shows.
  const p: Plan = atlas.memo(['ascent', now.id, goal.id, importance?.id, least].join('|'), () =>
    plan(
      atlas.leaves.filter((l) => gap(l) > 0 && gap(l) >= least - 1e-9),
      t.links,
      (l) => gap(l) * (0.25 + (importance?.part(l) ?? 0.5)),
    ),
  )
  const nodes = [...p.team.keys()].sort((a, b) => a.index - b.index)
  const size = `${goal.unit === '%' ? count(least, 'point') : goal.text(least)} or more`
  const text = (words: string, named = false) => told(t, words, { named })
  const rule = ` Only a gap of ${size} counts, from ${lower(now.label)} to ${lower(goal.label)}. A capability waits for each one that it needs, directly or through others.${combinedNote(t)}`
  const round = (v: number) => Math.round(v * 100) / 100
  const wait = (n: number) => one(n, 'waits', 'wait')
  const more = (n: number) => count(n, 'other')
  if (!nodes.length)
    return atlas.leaves.some((l) => now.of(l) !== undefined && goal.of(l) !== undefined)
      ? [
          say(
            text(`no capability has a gap of ${size} to its target`),
            [],
            `The gap is ${lower(goal.label)} minus ${lower(now.label)}.${combinedNote(t)}`,
            ['Gap'],
            atlas.leaves
              .filter((l) => gap(l) > 0)
              .sort((a, b) => gap(b) - gap(a))
              .map((l) => rowOf(l, round(gap(l)))),
          ),
        ]
      : []
  if (nodes.length === 1)
    return [
      say(
        text(`only ${nameOf(atlas, nodes[0])} has a gap of ${size} to its target`),
        nodes,
        `The row is the only one.${rule}`,
        ['Gap'],
        [rowOf(nodes[0], round(gap(nodes[0])))],
      ),
    ]
  const first = p.camps[0].flatMap((x) => x.members)
  const steps = p.camps.length
  const after = (l: Node) => p.after.get(l)!.size
  const columns = ['Others that wait for it', 'Gap', ...(importance ? [importance.label] : [])]
  const row = (l: Node) => rowOf(l, after(l), round(gap(l)), ...(importance ? [importance.of(l)] : []))
  const order = [...first].sort((a, b) => after(b) - after(a))
  const free = first.length * 4 <= nodes.length ? 'only ' : ''
  const out: Headline[] = []

  const usual = t.scene.params.find((x) => x.key === 'capability')?.default
  const wish = atlas.find(String(t.setting('capability')))?.leaves[0]
  if (
    wish &&
    p.team.has(wish) &&
    usual !== undefined &&
    String(t.setting('capability')) !== String(usual)
  ) {
    const [b, a] = [p.before.get(wish)!, p.after.get(wish)!]
    out.push(
      say(
        fit(
          text(
            `${nameOf(atlas, wish)} ${b.size ? `waits for ${more(b.size)}` : 'can start now'}, and ${a.size ? `${more(a.size)} ${wait(a.size)}` : 'no other one waits'} for it`,
            true,
          ),
          text(`${nameOf(atlas, wish)} ${b.size ? `waits for ${more(b.size)}` : 'can start now'}`, true),
        ),
        [wish, ...b, ...a],
        `The rows are the ${more(b.size)} that ${nameOf(atlas, wish)} needs, and the ${more(a.size)} that need it.${rule}`,
        ['Direction', 'Gap'],
        [
          ...[...b].map((l) => rowOf(l, 'must come first', round(gap(l)))),
          ...[...a].map((l) => rowOf(l, 'waits for it', round(gap(l)))),
        ],
      ),
    )
  }
  const loops = p.camps
    .flat()
    .filter((x) => x.members.length > 1)
    .sort((a, b) => b.members.length - a.members.length)
  if (steps > 1) {
    const key = tops(first, after)
    const team = p.team.get(key.all[0])!
    // A loop at the start is one step, so its members come together and wait for each other.
    const together = team.members.length > 1 && key.all.every((l) => p.team.get(l) === team)
    const others = key.most - (together ? team.members.length - 1 : 0)
    const names = namesOf(atlas, key.all)
    const waits = `${more(others)} with a gap of ${size} ${wait(others)} for ${together ? 'them' : key.all.length > 1 ? 'each' : 'it'}`
    const brief = `${more(others)} ${wait(others)} for ${together ? 'them' : key.all.length > 1 ? 'each' : 'it'}`
    const who = together
      ? team.members.length < 4
        ? `${listed(namesOf(atlas, team.members))} together`
        : `${capabilities(team.members.length)} together`
      : key.all.length < 4
        ? names.length > 1
          ? listed(names).replace(/( and )(?=[^,;]*$)/, ' or ')
          : names[0]
        : undefined
    if (who)
      out.push(
        say(
          fit(
            text(`improve ${who} first: ${waits}`),
            text(`improve ${who} first: ${brief}`),
            text(`improve ${key.all.length} capabilities first: ${brief}`),
          ),
          key.all,
          `The rows can start now, because they wait for no other capability${together ? ' outside their loop' : ''}.${rule}`,
          columns,
          order.map(row),
        ),
      )
    out.push(
      say(
        fit(
          text(
            `${free}${first.length} of the ${capabilities(nodes.length)} with a gap of ${size} can start now, and ${nodes.length - first.length} must wait`,
            !free,
          ),
          text(
            `${free}${first.length} of ${capabilities(nodes.length)} with a gap of ${size} can start now`,
            !free,
          ),
        ),
        first,
        `The rows are the ${capabilities(first.length)} that ${wait(first.length)} for no other one${first.length > p.camps[0].length ? ' outside their loop' : ''}.${rule}`,
        columns,
        order.map(row),
      ),
    )
    const [low, high] = [p.route[0], p.route[p.route.length - 1]]
    out.push(
      say(
        fit(
          text(
            `the longest way to the target has ${steps} steps, from ${nameOf(atlas, low)} to ${nameOf(atlas, high)}`,
          ),
          text(`the longest way to the target has ${steps} steps`),
        ),
        p.route,
        `The rows are one of the longest ways. The step before must be ready first.${rule}`,
        ['Step', 'Gap'],
        p.route.map((l) => rowOf(l, p.team.get(l)!.camp, round(gap(l)))),
      ),
    )
  } else if (!loops.length)
    out.push(
      say(
        text(
          nodes.length === 2
            ? `both capabilities with a gap of ${size} can start now: neither waits for the other`
            : `all ${capabilities(nodes.length)} with a gap of ${size} can start now: none waits for another one`,
        ),
        nodes,
        `Each row has a gap, and needs no other one with a gap.${rule}`,
        columns,
        [...nodes].sort((a, b) => gap(b) - gap(a)).map(row),
      ),
    )
  if (loops.length) {
    const [{ members }] = loops
    out.push(
      say(
        fit(
          text(
            `${part(members.length, nodes.length, 'capability')} with a gap of ${size} need each other, so they must improve together`,
            members.length < nodes.length,
          ),
          text(`${capabilities(members.length)} need each other, so they must improve together`, true),
        ),
        members,
        `Each row needs all others in the list, directly or through others.${loops.length > 1 ? ` There ${one(loops.length - 1, 'is', 'are')} ${loops.length - 1} more of these teams, not larger than this one.` : ''}${rule}`,
        ['Gap'],
        members.map((l) => rowOf(l, round(gap(l)))),
      ),
    )
  }
  if (importance && steps > 1) {
    const top = tops(
      nodes.filter((l) => importance.of(l) !== undefined),
      (l) => importance.of(l)!,
    ).all
    const ready = top.filter((l) => p.team.get(l)!.camp === 1)
    const large = `${capabilities(top.length)} of the highest importance have a gap of ${size}`
    if (top.length > 2 && ready.length * 2 <= top.length)
      out.push(
        say(
          fit(
            ...(ready.length === 1
              ? [text(`${large}, and only ${nameOf(atlas, ready[0])} can start now`, true)]
              : []),
            text(`${large}, and ${ready.length ? `only ${ready.length}` : 'none'} can start now`, true),
          ),
          top,
          `The rows have the highest ${lower(importance.label)}: ${importance.text(importance.of(top[0]))}. The ones that can start now come first.${rule}`,
          ['Step', 'Gap'],
          [...top]
            .sort((a, b) => p.team.get(a)!.camp - p.team.get(b)!.camp)
            .map((l) => rowOf(l, p.team.get(l)!.camp, round(gap(l)))),
        ),
      )
  }
  return out
}

/** The headlines of the views of the family `change`, by the id of the view. */
export const change = ready({
  pulse,
  score,
  loom,
  redline,
  zipper,
  eyes,
  forecast,
  arrivals,
  table,
  ascent,
})
