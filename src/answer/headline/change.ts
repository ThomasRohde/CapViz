import type { Atlas } from '../../model/atlas.js'
import { compare, compareValues } from '../../model/compare.js'
import type { Difference } from '../../model/compare.js'
import { verdict } from '../../model/roles.js'
import type { Verdict } from '../../model/roles.js'
import type { Item, ItemSet, Node, Step } from '../../model/types.js'
import { climbersOf, gapOf, planFor, unknownGaps } from '../../views/ascent-parts.js'
import type { Plan } from '../../views/ascent-plan.js'
import { readForecast, stormsIn } from '../../views/forecast-air.js'
import type { Known } from '../../views/forecast-air.js'
import { lower, month } from '../../views/parts.js'
import { runAtOnce, splitOf } from '../../views/work.js'
import { count, Data, decimal } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import { say } from '../tell.js'
import type { Teller, Telling } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'
import {
  combinedNote,
  counting,
  countingOthers,
  fit,
  hiddenNote,
  inside,
  less,
  meanOf,
  ready,
  rowOf,
  seenAs,
  told,
  tops,
  valueNote,
} from './help-b.js'
import {
  all as every,
  capital,
  groupNoun,
  isCombined,
  itemNames,
  itemNoun,
  join,
  leafNoun,
  listed,
  lowestNoun,
  nameOf,
  namesOf,
  none,
  one,
  openedOf,
  part,
  partOf,
  plain,
  rowName,
  topNoun,
  whole,
  capabilitiesAt,
} from './words.js'
import type { Noun } from './words.js'

const withUnit = (m: Bound) => m.label + (m.unit ? ` (${m.unit})` : '')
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
  const shown = inside === data ? atlas : atlas.with({ level: undefined })
  const groups = groupNoun(shown)
  const [noun, nouns] = groups
  const things = counting(groups)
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
      : (calendar ? '' : `${unit}s `) +
        listed(
          list.map((i) => (calendar ? monthNames[i] : String(i + 1))),
          6,
        )
  const text = (words: string, named = false) => told(t, words, named)
  // Nobody knows when a capability without a value is busy, so the others are not "all", and a time is not surely calm.
  const without = shown.groups.length - inside.length
  const { leaves } = atlas.with({ level: undefined })
  const dark = leaves.filter((l) => !Array.isArray(atlas.full.value(m, l))).length
  const sure = dark ? ` with a known ${lower(load.label)}` : ''
  const share = (n: number) => (without ? things(n) : part(n, inside.length, groups))
  const note =
    (without
      ? ` ${things(without)} ${one(without, 'has', 'have')} no ${lower(load.label)} in the model.`
      : '') +
    (dark
      ? ` ${counting(lowestNoun(atlas))(dark)} ${one(dark, 'has', 'have')} no ${lower(load.label)}, so nobody knows when ${one(dark, 'it is', 'they are')} busy.`
      : '')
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
              `the highest ${lower(load.label)} is ${load.text(number(highest.most))}, in ${things(highest.all.length)}`,
            ),
        nodes(highest.all),
        `Each row is a ${noun} with its highest value. The model has no limit for ${lower(load.label)}.${note}`,
        [`Highest ${lower(load.label)}${load.unit ? ` (${load.unit})` : ''}`],
        list.map((r) => rowOf(atlas, r.group, number(Math.max(...r.v)))),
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
        text(`no ${noun}${sure} has more work than its limit at any time`),
        [],
        `Each row is a ${noun} with its highest value.${rule}`,
        [`Highest ${lower(withUnit(load))}`],
        [...inside]
          .sort((a, b) => Math.max(...b.v) - Math.max(...a.v))
          .map((r) => rowOf(atlas, r.group, number(Math.max(...r.v)))),
      ),
    ]
  const peak = tops(
    above.map((r, i) => ({ i, k: r.length })),
    (r) => r.k,
  )
  const when = peak.all.map((r) => r.i)
  const who = share(peak.most)
  const over = (n: number) => `${one(n, 'has', 'have')} more work than ${one(n, 'its', 'their')} limit`
  const busy = above[when[0]]
  if (inside.length > 1)
    out.push(
      say(
        when.length === 1
          ? fit(
              text(`the busiest time is ${times(when)}, when ${who} ${over(peak.most)}`),
              text(`${times(when)} is the busiest: ${who} ${over(peak.most)}`),
              text(`${who} ${over(peak.most)} in ${times(when)}, the busiest time`),
              text(`${who} ${over(peak.most)} in ${times(when)}`),
            )
          : when.length < 4
            ? fit(
                text(
                  `the busiest times are ${times(when)}: ${who} ${over(peak.most)} in ${when.length === 2 ? 'both' : 'each'}`,
                ),
                text(`in ${times(when)}, ${who} ${over(peak.most)}`),
              )
            : text(
                without
                  ? `${peak.most === 1 ? `one ${noun} at a time ${over(1)}` : `${who} ${over(peak.most)} at the same time`}, in ${part(when.length, steps, [unit, unit + 's'])}`
                  : peak.most === inside.length
                    ? `${who} have more work than their limit at the same time, in ${part(when.length, steps, [unit, unit + 's'])}`
                    : `never more than ${who} ${over(peak.most)} at the same time`,
              ),
        nodes(busy),
        when.length === 1
          ? `The rows are the ${things(peak.most)} with a value above the limit in ${times(when)}.${rule}`
          : `The rows are the ${things(peak.most)} with a value above the limit in ${time(when[0])}. ${capital(count(when.length, unit))} have as many.${rule}`,
        [`${load.label} in ${time(when[0])}${load.unit ? ` (${load.unit})` : ''}`],
        [...busy]
          .sort((a, b) => b.v[when[0]] - a.v[when[0]])
          .map((r) => rowOf(atlas, r.group, number(r.v[when[0]]))),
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
            `no ${noun}${sure} has more work than its limit in ${time(a, b)}, ${best.length === 1 ? 'the best time' : 'a good time'} for a large change`,
          ),
          text(`no ${noun}${sure} has more work than its limit in ${time(a, b)}`),
        ),
        [],
        `Each row is one ${unit}, with the highest value of all ${nouns} in it. ${
          runs.length > 1
            ? `The picture shows the longest calm times, and this is ${best.length === 1 ? 'the longest one' : 'one of the longest'}.`
            : 'It is the only calm time in the picture.'
        }${rule}`,
        [`Number of ${nouns} above the limit`, `Highest ${lower(withUnit(load))}`],
        above
          .map((r, i) => ({
            name: capital(time(i)),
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
              `no ${unit} is free: ${times(at)} ${at.length > 1 && !(calendar && at.length < 2) ? 'have' : 'has'} the fewest, with ${things(low)} above ${one(low, 'its', 'their')} limit`,
            ),
            text(`in each ${unit}, ${things(low)} or more have more work than their limit`),
          ),
          nodes(above[at[0]]),
          `Each row is one ${unit}, the calmest one first.${rule}`,
          [`Number of ${nouns} above the limit`],
          above
            .map((r, i) => ({ name: capital(time(i)), values: [r.length] }))
            .sort((a, b) => a.values[0] - b.values[0]),
        ),
      )
    }
  }
  const worst = tops(often, (r) => r.k)
  const span =
    worst.most === steps ? every(steps, [unit, unit + 's']) : `${worst.most} of ${steps} ${unit}s`
  // One without a value can be busy more often.
  const most = dark ? ['', ''] : [`, more than any other ${noun}`, ', the most of all']
  if (worst.all.length < 4 && often.length > 1)
    out.push(
      say(
        worst.all.length === 1
          ? fit(
              text(
                `${nameOf(atlas, worst.all[0].group)} has more work than its limit in ${span}${most[0]}`,
                true,
              ),
              text(
                `${nameOf(atlas, worst.all[0].group)} has more work than its limit in ${span}${most[1]}`,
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
                )} each have more work than their limit in ${span}${most[1]}`,
                true,
              ),
              text(
                `${things(worst.all.length)} each have more work than their limit in ${span}${most[1]}`,
                true,
              ),
            ),
        nodes(worst.all),
        `Each row is a ${noun}, with the number of ${unit}s in which its value is above the limit.${rule}`,
        [`Number of ${unit}s above the limit`],
        often.map((r) => rowOf(atlas, r.group, r.k)),
      ),
    )
  out.push(
    say(
      text(
        without || ever < inside.length
          ? `${share(ever)} ${over(ever)} in one ${unit} or more`
          : inside.length === 1
            ? `${nameOf(atlas, inside[0].group)} has more work than its limit in ${span}`
            : `${every(ever, groups)} have more work than their limit in one ${unit} or more`,
        inside.length === 1,
      ),
      nodes(often),
      `The rows are the ${things(ever)}, with the number of ${unit}s and the highest value.${rule}`,
      [`Number of ${unit}s above the limit`, `Highest ${lower(withUnit(load))}`],
      often.map((r) => rowOf(atlas, r.group, r.k, number(Math.max(...r.v)))),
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
  const top = topNoun(atlas)
  const [kind, kinds] = top
  const domains = counting(top)
  const Kind = capital(kind)
  const text = (words: string, named = true) => told(t, words, named)
  const row = (s: (typeof notes)[number]) =>
    rowOf(atlas, s.node, rowName(atlas, s.node.domain), round(s.start), round(s.end))
  const round = (v: number) => Math.round(v * 100) / 100
  const columns = [Kind, `Start (${unit}s)`, `End (${unit}s)`]
  const note = combinedNote(t)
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
        ? ` in the stage “${stage}”`
        : found.length === 1
          ? from >= to
            ? ` in ${unit} ${from}`
            : ` from ${unit} ${from} to ${to}`
          : ''
    out.push(
      say(
        fit(
          text(
            `${plain(item.name)} needs ${part(size, all.length, top)} at the same time${place && ','}${place}`,
          ),
          text(`${plain(item.name)} needs ${part(size, all.length, top)} at the same time`),
        ),
        first.on.map((s) => s.node),
        `The rows are the tasks between ${unit} ${round(first.a)} and ${unit} ${round(first.b)}. They are in ${domains(size)}.${found.length > 1 ? ` There are ${found.length} such times.` : ''}${note}`,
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
        text(`${plain(item.name)} stays in one ${kind}: ${nameOf(atlas, own[0].d)}`),
        [own[0].d],
        `Each row is one task of ${plain(item.name)}: the work of one capability, and a note in the picture.${note}`,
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
      const tasks = `${most.most} of the ${count(notes.length, 'task')}`
      shares.push(
        say(
          most.all.length === 1
            ? fit(
                text(`${names} does ${tasks} of ${plain(item.name)}, more than any other ${kind}`),
                text(`${names} does ${tasks} of ${plain(item.name)}`),
              )
            : fit(
                text(`${names} each do ${tasks} of ${plain(item.name)}, the most of all`),
                text(`${names} each do ${tasks} of ${plain(item.name)}`),
              ),
          most.all.map((x) => x.d),
          `Each row is a ${kind}, with the number of its tasks in ${plain(item.name)}. A task is the work of one capability, and a note in the picture. Their sum is ${notes.length}.${note}`,
          ['Tasks'],
          own.map((x) => rowOf(atlas, x.d, x.own.length)),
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
        text(`${plain(item.name)} never needs two ${kinds} at the same time`),
        notes.map((s) => s.node),
        `Each row is one task, in the order of the start.${note}`,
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
          `the longest task of ${plain(item.name)} is ${nameOf(atlas, long.all[0].node)}: ${decimal(round(long.most))} of ${count(round(t1 - t0), unit)}`,
          false,
        ),
        [long.all[0].node],
        `Each row is one task, the longest one first. ${plain(item.name)} goes from ${unit} ${round(t0)} to ${unit} ${round(t1)}.${note}`,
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
                  `${listed(namesOf(atlas, silent))} ${one(silent.length, 'has', 'have')} no task in ${plain(item.name)}`,
                ),
              ]
            : []),
          text(
            `${silent.length} of ${domains(all.length)} ${one(silent.length, 'has', 'have')} no task in ${plain(item.name)}`,
          ),
        ),
        silent,
        `The rows are the ${kinds} without a task in ${plain(item.name)}.${note}`,
        [],
        silent.map((d) => rowOf(atlas, d)),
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
  const place = many ? topNoun(atlas) : groupNoun(atlas)
  const [noun, nouns] = place
  const things = counting(place)
  const touches = (i: Item, c: Node) => i.nodes.some((l) => (many ? l.domain : l.group) === c)
  const runs = (i: Item, a: number, b: number) =>
    set.dated ? i.start! < b && i.end! >= a : i.start! <= a && i.end! >= a
  const periods = Array.from({ length: slots }, (_, k) => {
    const a = start + k * long
    return {
      name: set.dated ? slotName(a, long) : (set.periods[a] ?? String(a + 1)),
      a,
      here: timed.filter((i) => runs(i, a, a + long)),
    }
  })
  const text = (s: string, named = false) => told(t, s, named)
  const [word, words] = itemNoun(set, 'programmes')
  const programmes = (n: number) => decimal(n) + ' ' + (n === 1 ? word : words)
  const lost = items.filter((i) => !timed.includes(i))
  const how = (rule: string) =>
    `${rule} One period of the picture is one ${unit}.${lost.length ? ` ${programmes(lost.length)} without a start or an end ${one(lost.length, 'does', 'do')} not count.` : ''}`
  const out: Headline[] = []
  if (lost.length === items.length)
    out.push(
      say(
        fit(
          text(`no ${word} has a start and an end, so nobody knows which ones come at the same time`),
          text(`no ${word} has a start and an end in the model`),
        ),
        [],
        `The rows are the ${words} of the model. Give each one a start and an end.`,
        ['Start', 'End'],
        lost.map((i) => ({ name: i.name, values: spanOf(set, i) })),
      ),
    )
  const load = columns
    .map((c) => {
      const each = periods.map((p) => ({ ...p, own: p.here.filter((i) => touches(i, c)) }))
      const { most, all } = tops(each, (p) => p.own.length)
      return { c, most, at: all }
    })
    .filter((x) => x.most > 0)
    .sort((a, b) => b.most - a.most)
  const top = tops(load, (x) => x.most)
  const names = `${capital(words)} in it`
  const full = load.map((x) =>
    rowOf(
      atlas,
      x.c,
      x.most,
      x.at.map((p) => p.name).join('; '),
      [...new Set(x.at.flatMap((p) => p.own.map((i) => i.name)))].join('; '),
    ),
  )
  const heads = [`Most ${words} in one ${unit}`, capital(unit), names]
  if (top.most > 1 && top.all.length === 1) {
    const [x] = top.all
    // A programme can end before another one starts in the same quarter, and then they are not at the same time.
    const together = x.at.filter((p) => runAtOnce(p.own))
    const same = together.length ? together : x.at
    const when = same.length < 3 ? ` in ${itemNames(same)}` : ''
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
            ? [
                text(
                  `${list} each have ${programmes(top.most)} in the same ${unit}, the most of all`,
                  true,
                ),
                text(`${list} each have ${programmes(top.most)} in the same ${unit}`, true),
              ]
            : []),
          less(
            text(
              `${things(top.all.length)} each have ${programmes(top.most)} in the same ${unit}, the most of all`,
              true,
            ),
          ),
        ),
        top.all.map((x) => x.c),
        how(`Each row is a ${noun}, with the most ${words} that change it in one ${unit}.`),
        heads,
        full,
      ),
    )
  } else if (top.most === 1 && timed.length > 1)
    out.push(
      say(
        text(
          `no two ${words}${lost.length ? ' with a start and an end' : ''} change the same ${noun} in the same ${unit}`,
        ),
        [],
        how(`Each row is a ${noun}, with the most ${words} that change it in one ${unit}.`),
        heads,
        full,
      ),
    )
  const crowded = load.filter((x) => x.most > 2)
  if (crowded.length > 1)
    out.push(
      say(
        text(
          `${part(crowded.length, columns.length, place)} have three ${words} or more in the same ${unit}`,
          true,
        ),
        crowded.map((x) => x.c),
        how(
          `The rows are the ${things(crowded.length)}, with the most ${words} that change each one in one ${unit}.`,
        ),
        heads,
        full.slice(0, crowded.length),
      ),
    )
  const busy = tops(periods, (p) => p.here.length)
  if (busy.most > 1 && busy.all.length < 3 && periods.length > 2) {
    const when = itemNames(busy.all)
    out.push(
      say(
        text(
          `${when} ${one(busy.all.length, `is the busiest ${unit}`, `are the busiest ${unit}s`)}, with ${part(busy.most, items.length, [word, words])}${busy.all.length > 1 ? ' in each' : ''}`,
          true,
        ),
        [],
        how(`Each row is one ${unit}, with the number of ${words} that run in it.`),
        [`Number of ${words}`],
        periods.map((p) => ({ name: p.name, values: [p.here.length] })),
      ),
    )
  }
  if (lost.length && lost.length < items.length)
    out.push(
      say(
        fit(
          text(
            `${part(lost.length, items.length, [word, words])} ${one(lost.length, 'has', 'have')} no start or no end, so nobody knows when ${one(lost.length, 'it runs', 'they run')}`,
            true,
          ),
          text(
            `${part(lost.length, items.length, [word, words])} ${one(lost.length, 'has', 'have')} no start or no end`,
            true,
          ),
        ),
        [],
        `The rows are the ${words} without a start or an end. They do not count in a ${unit}.`,
        ['Start', 'End'],
        lost.map((i) => ({ name: i.name, values: spanOf(set, i) })),
      ),
    )
  const calm = columns.filter((c) => !items.some((i) => touches(i, c)))
  if (calm.length)
    out.push(
      say(
        fit(
          ...(calm.length < 4 ? [text(`no ${word} changes ${listed(namesOf(atlas, calm))}`)] : []),
          text(
            `no ${word} changes ${calm.length < columns.length ? `${calm.length} of the ${things(columns.length)}` : `any of the ${things(columns.length)}`}`,
          ),
        ),
        calm,
        `The rows are the ${things(calm.length)} without a ${word}.`,
        [],
        calm.map((c) => rowOf(atlas, c)),
      ),
    )
  return out
}

const changeKinds = [
  ['added', 'added'],
  ['removed', 'removed'],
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
  const text = (words: string, named = false) => told(t, words, named)
  const capabilities = counting(['capability', 'capabilities'])
  const top = topNoun(after)[0] === 'capability' ? topNoun(before) : topNoun(after)
  const levels = t.combined ? ' The rows are from all levels of the model.' : ''
  const see = (ids: readonly string[]) => [...new Set(ids.flatMap((id) => atlas.visible(id) ?? []))]
  const out: Headline[] = []
  const changed = new Set(values.flatMap((v) => v.steps.map((s) => s.id)))
  const parts = changeKinds.flatMap(([kind, word]) => {
    const n = changes.filter((c) => c.kind === kind).length
    return n ? [`${decimal(n)} ${word}`] : []
  })
  const where = (c: Difference) =>
    c.kind === 'renamed'
      ? `was ${c.before}`
      : c.kind === 'moved'
        ? `from ${c.from ?? 'the top level'} to ${c.to ?? 'the top level'}`
        : c.kind === 'removed'
          ? c.from
            ? `was in ${c.from}`
            : 'was at the top level'
          : undefined
  const changeRows = (list: readonly Difference[]): ProofRow[] =>
    list.map((c) => ({
      id: c.id,
      name: c.name,
      values: [changeKinds.find(([k]) => k === c.kind)![1], where(c)],
    }))
  const columns = ['Change', 'Detail']
  const only = changes.length === 1 ? changes[0] : undefined
  if (changes.length)
    out.push(
      say(
        only
          ? fit(
              text(
                `one change since the earlier version: ${plain(only.name)} is ${changeKinds.find(([k]) => k === only.kind)![1]}`,
              ),
              text(`one change since the earlier version: ${parts[0]}`),
            )
          : fit(
              text(`${count(changes.length, 'change')} since the earlier version: ${join(parts)}`, true),
              text(`${count(changes.length, 'change')}: ${join(parts)}`, true),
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
                `no capability is added, removed, renamed or moved, but ${decimal(changed.size)} ${one(changed.size, 'has', 'have')} a new value`,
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
          ? `This is the mean of all capabilities at the lowest level with a value: ${[...old.values()].filter((x) => x.v !== undefined).length} before, and ${[...now.values()].filter((x) => x.v !== undefined).length} now. The rows have another value than before.`
          : `This is the sum of all capabilities at the lowest level. The rows have another value than before, also those that are added or removed, and the sum of their differences is ${number(b - a)}.`,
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
              `${decimal(most)} of the ${count(changes.length, 'change')} are in ${all[0].node ? nameOf(after, all[0].node) : plain(all[0].name)}, more than in any other ${top[0]}`,
              true,
            ),
            text(
              `${decimal(most)} of the ${count(changes.length, 'change')} are in ${all[0].node ? nameOf(after, all[0].node) : plain(all[0].name)}`,
              true,
            ),
          ),
          see(all[0].list.map((c) => c.id)),
          `Each row is a ${top[0]}, with its number of changes. A removed capability counts where it was.${levels}`,
          ['Changes'],
          [...domains]
            .sort((a, b) => b[1].list.length - a[1].list.length)
            .map(([id, d]) => ({ id, name: d.name, values: [d.list.length] })),
        ),
      )
  }
  for (const [kind, word] of changeKinds.slice(0, 2)) {
    const list = changes.filter((c) => c.kind === kind)
    if (list.length && list.length < 4 && changes.length > 1)
      out.push(
        say(
          text(`${itemNames(list)} ${one(list.length, 'is', 'are')} ${word}`, true),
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
  type Row = { group: Node; a: number | undefined; b: number | undefined; v: Verdict }
  const read = (d: Data, nodes: readonly Node[]): Row[] => {
    const say = decision && d.atlas.measures.get(decision.id)
    const [a, b] = [d.measure('ours'), d.measure('theirs')]
    return nodes.map((group) => ({
      group,
      a: a.of(group),
      b: b.of(group),
      v: say ? verdict(d.atlas.value(say, group)) : 'open',
    }))
  }
  // A line of the picture can hide more than one decision. Then the picture counts them where people made them.
  const lowest = t.atlas.with({ level: undefined })
  const made = decision && t.atlas.with({ level: lowest.deepest({ measure: decision.id }) })
  const single = made ? read(new Data(made, t.view, t.encoding), made.leaves) : []
  const kindsIn = new Map<Node, Set<Verdict>>()
  for (const r of single) {
    const { group } = t.atlas.visible(r.group.id) ?? r.group
    kindsIn.set(group, (kindsIn.get(group) ?? new Set()).add(r.v))
  }
  const mixed = [...kindsIn.values()].some((x) => x.size > 1)
  const deep = made && (mixed || single.length !== t.atlas.groups.length)
  const atlas = deep ? made : t.atlas
  const rows = deep ? single : read(t, atlas.groups)
  if (!decision && !rows.some((r) => r.a !== undefined && r.b !== undefined)) return []
  const groups = deep ? leafNoun(atlas) : groupNoun(atlas)
  const [noun, nouns] = groups
  const text = (words: string, named = false) => told(t, words, named)
  const nodes = (list: readonly { group: Node }[]) =>
    seenAs(
      t,
      list.map((r) => r.group),
    )
  const value = (m: Bound, v: number) => Math.round(v * 10) / 10 + (m.unit === '%' ? '%' : '')
  const hundredth = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 100) / 100)
  const words = { ours: 'keep ours', theirs: 'use theirs', new: 'build new', open: 'open' }
  const row = (r: (typeof rows)[number]) =>
    rowOf(atlas, r.group, ...(decision ? [words[r.v]] : []), hundredth(r.a), hundredth(r.b))
  const columns = [...(decision ? ['Decision'] : []), withUnit(ours), withUnit(theirs)]
  const note =
    (/^capability/.test(noun)
      ? ''
      : ` The value of a ${noun} is the mean of its capabilities${decision ? ', and its decision is the one that most of them have' : ''}.`) +
    (deep && !t.atlas.groups.every((g) => g.leaves.length < 2)
      ? ` A line of the picture stands for more than one decision, and this counts the ${nouns} in it.`
      : '')
  const of = (v: 'ours' | 'theirs' | 'new' | 'open') => rows.filter((r) => r.v === v)
  const things = whole(rows.length, groups)
  /** How much ours is above theirs. It is 0 also when nobody knows one of the two. */
  const by = (r: Row) => (r.a === undefined || r.b === undefined ? 0 : r.a - r.b)
  const both = rows.filter((r) => r.a !== undefined && r.b !== undefined)
  const pairs = whole(both.length, groups) + (both.length < rows.length ? ' with both values' : '')
  // The label is the name of the other organisation, such as "Partner bank", or only the name of a score.
  const partner = /maturity|score|level|rating|theirs/i.test(theirs.label) ? '' : plain(theirs.label)
  const them = partner || 'theirs'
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
        ? `we keep ours in ${part(keep, keep, groups)}`
        : use === rows.length
          ? `we use theirs in ${part(use, use, groups)}`
          : build === rows.length
            ? `we build new in ${part(build, build, groups)}`
            : undefined
    const parts = [
      ...(keep ? [`keep ours in ${keep}`] : []),
      ...(use ? [`use theirs in ${use}`] : []),
      ...(build ? [`build new in ${build}`] : []),
    ]
    out.push(
      say(
        !done
          ? text(
              rows.length < 2
                ? `the only ${noun} has no decision`
                : `${none(rows.length, groups)} has a decision`,
            )
          : all
            ? text(all)
            : fit(
                ...(partner
                  ? [
                      text(
                        `with ${partner}, we ${join(
                          parts.map((s, i) => (i ? s : `${s} of ${things}`)),
                        )}${left ? `, and ${left} ${one(left, 'is', 'are')} open` : ''}`,
                      ),
                    ]
                  : []),
                ...(partner
                  ? [
                      text(
                        `of ${things}, we ${join([
                          ...(keep ? [`keep ours in ${keep}`] : []),
                          ...(use ? [`use ${partner} in ${use}`] : []),
                          ...(build ? [`build ${build} new`] : []),
                        ])}${left ? `, and ${left} ${one(left, 'is', 'are')} open` : ''}`,
                      ),
                    ]
                  : []),
                text(
                  `of ${things}, we ${join(parts)}${left ? `, and ${left} ${one(left, 'is', 'are')} open` : ''}`,
                ),
                text(
                  `${part(done, rows.length, groups)} ${one(done, 'has', 'have')} a decision: ${join([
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
    const weak = rows.filter((r) => (r.v === 'ours' && by(r) < 0) || (r.v === 'theirs' && by(r) > 0))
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
              `the decision is for the weaker side in ${weak.length < done ? `${weak.length} of the ${done}` : done === 2 ? 'both' : `all ${done}`} ${nouns} that have one`,
            ),
            text(
              `${part(weak.length, done, ['decision', 'decisions'])} ${one(weak.length, 'is', 'are')} for the weaker side`,
            ),
          ),
          nodes(weak),
          `The rows are the ${counting(groups)(weak.length)} for which the other side has the higher ${lower(ours.label)}.${note}`,
          columns,
          [...weak].sort((p, q) => Math.abs(by(q)) - Math.abs(by(p))).map(row),
        ),
      )
    const wide = of('open').filter((r) => by(r) !== 0)
    const next = tops(wide, (r) => Math.abs(by(r)))
    if (wide.length > 1 && next.all.length === 1) {
      const [r] = next.all
      out.push(
        say(
          fit(
            text(
              `the easiest open decision is ${nameOf(atlas, r.group)}: ours is at ${value(ours, r.a!)}, and ${them} at ${value(theirs, r.b!)}`,
            ),
            text(`the easiest open decision is ${nameOf(atlas, r.group)}`),
          ),
          nodes([r]),
          `The rows are the ${counting(groups)(left)} without a decision, the largest difference first.${note}`,
          columns,
          [...of('open')].sort((p, q) => Math.abs(by(q)) - Math.abs(by(p))).map(row),
        ),
      )
    }
  }
  const better = rows.filter((r) => by(r) > 0),
    worse = rows.filter((r) => by(r) < 0),
    equal = both.length - better.length - worse.length
  if (better.length || worse.length)
    out.push(
      say(
        better.length === both.length
          ? text(`ours is the stronger side in ${part(both.length, both.length, groups)}`)
          : worse.length === both.length
            ? text(
                `${partner || 'theirs'} is the stronger side in ${part(both.length, both.length, groups)}`,
              )
            : better.length && worse.length
              ? fit(
                  text(
                    `ours is stronger in ${better.length} of ${pairs}, and ${them} in ${worse.length}${equal ? `, with ${equal} equal` : ''}`,
                  ),
                  text(`ours is stronger in ${better.length} of ${pairs}, and ${them} in ${worse.length}`),
                )
              : text(
                  `${better.length ? 'ours' : them} is stronger in ${both.length - equal} of ${pairs}, and ${equal === 1 ? 'the other one is' : `the other ${equal} are`} equal`,
                ),
        nodes(both),
        `Each row is a ${noun} with ${lower(ours.label)} on both sides, the largest difference first. "Theirs" is ${theirs.label}.${note}`,
        columns,
        [...both].sort((p, q) => Math.abs(by(q)) - Math.abs(by(p))).map(row),
      ),
    )
  else if (both.length)
    out.push(
      say(
        text(`both sides are equally strong in ${part(both.length, both.length, groups)}`),
        nodes(both),
        `Each row is a ${noun} with ${lower(ours.label)} on both sides.${note}`,
        columns,
        both.map(row),
      ),
    )
  return out
}

/** What the programmes do with the gaps to the target, at one level of the model. */
function gapsOf(t: Telling, s: Data, [value, target]: readonly [string, string]) {
  const { atlas } = s
  const now = s.measure(value),
    goal = s.measure(target),
    importance = s.maybe('importance')
  const items = atlas.sets.get(t.set('programmes')!.id)!.items.filter((i) => i.nodes.length)
  // A programme that ended before the date of the model works on nothing now.
  const gone = new Set(splitOf(atlas, atlas.sets.get(t.set('programmes')!.id)).over)
  const works = new Map<Node, Item[]>()
  for (const i of items) for (const n of i.nodes) works.set(n, [...(works.get(n) ?? []), i])
  const who = atlas.leaves.map((node) => {
    const a = now.of(node),
      b = goal.of(node)
    // The computer makes 4.2 - 4.2 a very small number sometimes.
    const gap = a === undefined || b === undefined ? undefined : Math.max(0, round9(b - a))
    return {
      node,
      own: (works.get(node) ?? []).filter((i) => !gone.has(i)),
      over: (works.get(node) ?? []).filter((i) => gone.has(i)),
      gap,
      need: (gap ?? 0) * (importance ? (importance.of(node) ?? 0) : 1),
    }
  })
  const heavy = (list: readonly (typeof who)[number][]) =>
    [...list].sort((a, b) => b.need - a.need || a.node.index - b.node.index)
  const gaps = who.filter((w) => w.gap)
  const known = who.filter((w) => w.gap !== undefined)
  const noun = leafNoun(atlas),
    combined = isCombined(atlas)
  const things = counting(noun)
  const missing = who.length - known.length
  const lost = missing
    ? ` ${things(missing)} without one of these values ${one(missing, 'does', 'do')} not count.`
    : ''
  return {
    ...{ atlas, now, goal, importance, items, who, gaps, known, heavy, noun, things, combined, missing },
    dark: heavy(gaps.filter((w) => !w.own.length && !w.over.length)),
    /** Those whose last programme has ended. They have none any more, and that is another thing. */
    left: heavy(gaps.filter((w) => !w.own.length && w.over.length)),
    /** `below their target`. A value of many capabilities is a mean, and the sentence says so. */
    below: (n: number) =>
      `${combined ? 'with a mean ' : ''}${missing ? 'known to be ' : ''}below ${one(n, 'its', 'their')} target`,
    /** A gap can be there also when one of its values is missing. */
    sure: missing ? 'known ' : '',
    rule:
      ` A gap is ${lower(goal.label)} minus ${lower(now.label)}, when it is above 0.${lost}` +
      (atlas === t.atlas ? valueNote(t, now, goal) : countedBelow(t, noun)),
    columns: [withUnit(now), withUnit(goal), 'Gap', ...(importance ? [importance.label] : [])],
    row: (w: (typeof who)[number], ...first: ProofRow['values']) =>
      rowOf(
        atlas,
        w.node,
        ...first,
        now.of(w.node),
        goal.of(w.node),
        w.gap,
        ...(importance ? [importance.of(w.node)] : []),
      ),
  }
}
const round9 = (v: number) => Math.round(v * 1e9) / 1e9
/** What to say when a sentence counts a deeper level than the picture. */
const countedBelow = (t: Telling, [, many]: Noun) =>
  ` This counts the ${many}, and the picture combines them into ${counting(leafNoun(t.atlas))(t.atlas.leaves.length)}.`

/** The gaps to the target, and the ones that no programme changes. */
const eyes: Teller = (t) => {
  const set = t.set('programmes')!
  const [word, words] = itemNoun(set, 'programmes')
  const keys = ['maturity', 'target'] as const
  const g = gapsOf(t, t, keys)
  type Who = (typeof g.who)[number]
  const { atlas, now, goal, importance, items, gaps, known, dark, noun, things } = g
  const text = (s: string, named = false) => told(t, s, named)
  const nodes = (list: readonly Who[]) => list.map((w) => w.node)
  if (!known.length) return []
  const main = (x: typeof g): Headline => {
    const { gaps, dark, left, things, below, rule, columns, row } = x
    const n = gaps.length
    const seen = (list: readonly Who[]) => (x === g ? nodes(list) : seenAs(t, nodes(list)))
    if (!n)
      return say(
        x.missing
          ? text(`none of the ${things(x.known.length)} with both values is below its target`)
          : text(`no ${x.noun[0]} is below its target`),
        [],
        `Each row has both values, and no gap.${rule}`,
        columns,
        x.known.map((w) => row(w)),
      )
    if (left.length) {
      const some = dark.length || left.length
      const of = `${some === n ? things(n) : `${decimal(some)} of the ${things(n)}`} ${below(2).replace(' their', '')}`
      const ended = `the last ${word} for ${decimal(left.length)}`
      return say(
        dark.length
          ? fit(
              text(`${of} ${one(some, 'has', 'have')} no ${word}, and ${ended} more has ended`, true),
              text(`${of} ${one(some, 'has', 'have')} no ${word}`, true),
            )
          : text(`the last ${word} for ${of} has ended`),
        seen(dark.length ? dark : left),
        (dark.length
          ? `The rows are the ${things(dark.length)} with a gap and without a ${word}. For ${decimal(left.length)} more, the last ${word} has ended.`
          : `The rows are the ${things(left.length)} with a gap for which the last ${word} has ended.`) +
          rule,
        columns,
        (dark.length ? dark : left).map((w) => row(w)),
      )
    }
    return say(
      !dark.length
        ? n === 1
          ? text(`a ${word} works on the only ${x.noun[0]} ${below(1)}: ${nameOf(x.atlas, gaps[0].node)}`)
          : text(`a ${word} works on ${n === 2 ? 'both' : `each of the ${n}`} ${x.noun[1]} ${below(2)}`)
        : n === 1
          ? text(`no ${word} works on the only ${x.noun[0]} ${below(1)}: ${nameOf(x.atlas, dark[0].node)}`)
          : dark.length === n
            ? text(
                n === 2
                  ? `no ${word} works on the two ${x.noun[1]} ${below(2)}`
                  : `no ${word} works on any of the ${things(n)} ${below(2)}`,
              )
            : fit(
                text(`no ${word} works on ${decimal(dark.length)} of the ${things(n)} ${below(2)}`),
                text(
                  `${decimal(dark.length)} of the ${things(n)} ${below(2).replace(' their', '')} ${one(dark.length, 'has', 'have')} no ${word}`,
                  true,
                ),
              ),
      seen(dark.length ? dark : gaps),
      dark.length
        ? `The rows are the ${things(dark.length)} with a gap that no ${word} changes.${rule}`
        : `Each row has a gap, and the number of ${words} that change it.${rule}`,
      dark.length ? columns : [capital(words), ...columns],
      dark.length ? dark.map((w) => row(w)) : x.heavy(gaps).map((w) => row(w, w.own.length)),
    )
  }
  const hidden = inside(t, 'maturity', 'target', 'programmes')
  const deep = hidden && gapsOf(t, hidden.data, keys)
  if (!gaps.length) return deep?.gaps.length ? [main(deep), main(g)] : [main(g)]
  const out: Headline[] = []

  const timed = items.filter((i) => i.start !== undefined && i.end !== undefined)
  const step = Number(t.setting('month') ?? 0)
  if (set.dated && timed.length && step > 0) {
    const at = Math.floor(Math.min(...timed.map((i) => i.start!))) + step - 1
    const cold = (i: Item) => i.start !== undefined && i.end !== undefined && i.start >= at + 1
    const ended = (i: Item) => i.start !== undefined && i.end !== undefined && !cold(i) && i.end < at
    const burns = gaps.filter((w) => w.own.some((i) => !cold(i) && !ended(i)))
    const waits = gaps.filter((w) => w.own.some(cold) && !burns.includes(w))
    const all = gaps.length === 1 ? `the only ${noun[0]}` : `the ${things(gaps.length)}`
    const works = `in ${month(at)}, ${burns.length ? 'a' : 'no'} ${word} works on ${gaps.length === 1 ? all : `${burns.length || 'any'} of ${all}`} ${g.below(gaps.length)}`
    out.push(
      say(
        fit(
          text(
            `${works}, and ${waits.length || 'none'} ${one(Math.max(1, waits.length), 'waits', 'wait')} for a later one`,
          ),
          text(works),
        ),
        nodes([...g.heavy(burns), ...waits]),
        `The rows have a gap and a ${word} that runs in ${month(at)}. After them come the ${waits.length} that only a later one changes.${g.rule}`,
        ['State', ...g.columns],
        [
          ...g.heavy(burns).map((w) => g.row(w, 'in work')),
          ...g.heavy(waits).map((w) => g.row(w, 'waits')),
        ],
      ),
    )
  }
  if (deep?.gaps.length && !out.length) out.push(main(deep))
  out.push(main(g))
  if (dark.length > 1) {
    const top = tops(dark, (w) => w.need)
    // One without a value can be more important.
    const unsure = g.missing || dark.some((w) => importance && importance.of(w.node) === undefined)
    const kind = (importance ? 'most important ' : 'largest ') + (unsure ? 'known ' : '')
    const [w] = top.all
    const from = `from ${now.text(now.of(w.node))} to ${goal.text(goal.of(w.node))}`
    if (top.all.length < 4 && top.most > 0)
      out.push(
        say(
          top.all.length === 1
            ? fit(
                text(`the ${kind}gap without a ${word} is ${nameOf(atlas, w.node)}: ${from}`),
                text(`the ${kind}gap without a ${word} is ${nameOf(atlas, w.node)}`),
              )
            : text(`the ${kind}gaps without a ${word} are ${listed(namesOf(atlas, nodes(top.all)))}`),
          nodes(top.all),
          `The rows are in the order of the gap${importance ? `, multiplied by the ${lower(importance.label)}` : ''}.${g.rule}`,
          g.columns,
          dark.map((x) => g.row(x)),
        ),
      )
  }
  if (g.left.length)
    out.push(
      say(
        text(
          `${things(g.left.length)} ${one(g.left.length, 'is', 'are')} still below target after ${one(g.left.length, 'its', 'their')} last ${word} ended`,
          true,
        ),
        nodes(g.left),
        `The rows have a gap. All ${words} for them ended before the date of the model.${g.rule}`,
        [capital(words), ...g.columns],
        g.left.map((w) => g.row(w, w.over.map((i) => i.name).join('; '))),
      ),
    )
  const done = g.who.filter((w) => w.gap === 0 && w.own.length)
  if (done.length)
    out.push(
      say(
        fit(
          text(
            dark.length
              ? `${things(done.length)} at or above target ${one(done.length, 'has', 'have')} a ${word}, and ${decimal(dark.length)} ${g.missing ? 'known to be ' : ''}below it ${one(dark.length, 'has', 'have')} none`
              : `${things(done.length)} at or above target ${one(done.length, 'has', 'have')} a ${word}, and so has each one ${g.missing ? 'known to be ' : ''}below it`,
            true,
          ),
          text(
            `${things(done.length)} at or above target ${one(done.length, 'has', 'have')} a ${word}`,
            true,
          ),
        ),
        nodes(done),
        `The rows are the ${things(done.length)} at the target or above it that a ${word} changes.${g.rule}`,
        [capital(words), ...g.columns],
        done.map((w) => g.row(w, w.own.map((i) => i.name).join('; '))),
      ),
    )
  const top = topNoun(atlas)
  const byDomain = atlas.domains.map((d) => ({ d, own: dark.filter((w) => w.node.domain === d) }))
  const most = tops(byDomain, (x) => x.own.length)
  if (dark.length > 3 && most.all.length === 1 && byDomain.length > 1) {
    const [{ d, own }] = most.all
    out.push(
      say(
        own.length < dark.length
          ? fit(
              text(
                `${decimal(own.length)} of the ${decimal(dark.length)} ${g.sure}gaps without a ${word} are in ${nameOf(atlas, d)}, the most of all`,
                true,
              ),
              text(
                `${decimal(own.length)} of the ${decimal(dark.length)} ${g.sure}gaps without a ${word} are in ${nameOf(atlas, d)}`,
                true,
              ),
            )
          : text(`all ${decimal(dark.length)} ${g.sure}gaps without a ${word} are in ${nameOf(atlas, d)}`),
        nodes(own),
        `Each row is a ${top[0]}, with the number of its ${noun[1]} that have a gap and no ${word}.${g.rule}`,
        ['Gaps'],
        byDomain
          .filter((x) => x.own.length)
          .sort((a, b) => b.own.length - a.own.length)
          .map((x) => rowOf(atlas, x.d, x.own.length)),
      ),
    )
  }
  return out
}

/** Where load, programmes and a low maturity come together. The view measures the pressure. */
const forecast: Teller = (t) => {
  const { atlas } = t
  const { calendar, stations } = readForecast(t)
  const { periods, kind } = calendar
  const known = stations.filter((s): s is Known => !!s.air)
  if (!known.length) return []
  const isGroup = known.some((s) => s.node.implicit || s.node.children.length)
  const place = isGroup ? groupNoun(atlas) : leafNoun(atlas)
  const [noun, nouns] = place
  const things = counting(place)
  const unit = kind === 'time' ? 'period' : kind
  const units: Noun = [unit, unit + 's']
  const limit = t.measure('load').measure.limit
  const text = (words: string, named = false) => told(t, words, named)
  const maturity = t.maybe('maturity')
  const set = t.set('programmes')
  const [word, words] = itemNoun(set, 'programmes')
  const causes = [
    ...(set ? [`5 for each ${word} at that time`] : []),
    ...(maturity
      ? [
          `up to 10 for a low ${lower(maturity.label)}: 10 at ${maturity.text(maturity.low)}, and 0 at ${maturity.text(maturity.high)}`,
        ]
      : []),
  ]
  const rule =
    (known.length < stations.length
      ? ` ${counting(place)(stations.length - known.length)} without a value for the load ${one(stations.length - known.length, 'does', 'do')} not count.`
      : '') +
    ` CapViz adds the load in percent of the ${limit === undefined ? 'highest load' : 'limit'}${causes.length ? ', ' : ''}${causes.join(', and ')}. A sum above 100 is too much, and the picture shows a storm.` +
    valueNote(t, t.measure('load'), maturity)
  // Nobody knows the load of the others, so the ones on the map are not "all".
  const absent = stations.length - known.length
  const sure = absent ? ` with a known ${lower(t.measure('load').label)}` : ''
  const share = (n: number) => (absent && n ? things(n) : part(n, known.length, place))
  const nodes = (list: readonly Known[]) => list.map((s) => s.node)
  const columns = [
    limit === undefined ? 'Load (% of the highest)' : 'Load (% of the limit)',
    capital(words),
    'Points for low maturity',
    'Sum',
  ]
  const round = (v: number) => Math.round(v * 10) / 10
  const row = (s: Known, p: number, ...more: ProofRow['values']) => {
    const a = s.air[p]
    return rowOf(
      atlas,
      s.node,
      ...more,
      round(a.load),
      a.programmes.length,
      round(a.weak),
      round(a.load + 5 * a.programmes.length + a.weak),
    )
  }
  const strong = (list: readonly Known[], p: number) =>
    [...list].sort((a, b) => a.air[p].pressure - b.air[p].pressure)
  const storms = periods.map((_, p) => stormsIn(known, p) as Known[])
  const total = storms.reduce((a, s) => a + s.length, 0)
  const have = (n: number) => one(n, 'has', 'have')
  const tooMuch = set ? 'too much load and change' : 'too much load'
  const out: Headline[] = []

  const picked = Number(t.setting('month') ?? 0) - 1
  const usual = t.scene.params.find((p) => p.key === 'month')?.default
  if (periods[picked] && Number(usual) !== picked + 1) {
    const here = strong(storms[picked], picked)
    const words = `${periods[picked].when}, ${share(here.length)} ${have(Math.max(1, here.length))} ${tooMuch}`
    out.push(
      say(
        here.length && here.length < 4
          ? fit(text(`${words}: ${listed(namesOf(atlas, nodes(here)))}`), text(words))
          : text(words),
        nodes(here),
        `${here.length ? `The rows are the ${things(here.length)} with a sum above 100.` : `Each row is a ${noun}.`}${rule}`,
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
    const all = strong(storms[first.i], first.i)
    const who = `${share(worst.most)} ${have(worst.most)} ${tooMuch}`
    const times = listed(worst.all.map((p) => p.words))
    out.push(
      say(
        worst.all.length === 1
          ? periods.length === 1
            ? text(who)
            : fit(
                text(`${first.when}, the worst ${unit}, ${who}`),
                text(`${first.words} is the worst: ${who}`),
                text(`${first.when}, ${who}`),
              )
          : worst.all.length < 4
            ? fit(
                text(
                  `${times} are the worst ${units[1]}: ${who} in ${worst.all.length === 2 ? 'both' : 'each'}`,
                ),
                text(
                  `the worst ${units[1]} are ${times}: ${share(worst.most)} ${have(worst.most)} ${tooMuch}`,
                ),
                text(
                  `${who} in ${worst.all.length === 2 ? 'both' : 'each'} of the worst ${units[1]}: ${times}`,
                ),
                text(`${who} in ${times}`),
                text(`${things(worst.most)} ${have(worst.most)} ${tooMuch} in ${times}`),
              )
            : text(
                `${who} in ${worst.all.length === periods.length ? every(periods.length, units) : `each of the ${worst.all.length} worst ${units[1]}`}`,
              ),
        nodes(all),
        `The rows are the ${things(worst.most)} with a sum above 100 ${first.when}.${rule}`,
        columns,
        all.map((s) => row(s, first.i)),
      ),
    )
  } else
    out.push(
      say(
        fit(
          ...(periods.length === 1
            ? ['']
            : [` in any of the ${counting(units)(periods.length)}`, ` in any ${unit}`]
          ).map((when) => text(`no ${noun}${sure} has ${tooMuch}${when}`)),
        ),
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
    const cases = [...list].sort((a, b) => a.air.pressure - b.air.pressure)
    const rows = (all: typeof list) => all.map((x) => row(x.s, x.p, periods[x.p].words))
    const each = `Each row is a ${noun} in one ${unit} with a sum above 100, the highest one first.`
    if (top.all.length === 1) {
      const [{ s, p, air }] = top.all
      const n = air.programmes.length
      // The sum also has the points for a low maturity, so another one can have a higher load.
      const base = `${nameOf(atlas, s.node)} ${absent ? 'has the highest known strain' : 'is under the most strain'} ${periods[p].when}`
      const load = `${Math.round(air.load)}% of the ${limit === undefined ? 'highest load' : 'limit'}`
      out.push(
        say(
          fit(
            text(`${base}: ${load}${n ? ` and ${n} ${n === 1 ? word : words}` : ''}`, true),
            less(text(`${base}: ${load}`, true)),
            less(text(base, true)),
          ),
          nodes([s]),
          `${each}${rule}`,
          [capital(unit), ...columns],
          rows(cases),
        ),
      )
    }
    const own = cases.filter((x) => x.air.load < 100)
    if (own.length && limit !== undefined)
      out.push(
        say(
          text(
            own.length === total
              ? `${every(total, ['case', 'cases'])} of ${tooMuch} come with a load below the limit`
              : `${own.length} of the ${total} cases of ${tooMuch} ${one(own.length, 'comes', 'come')} with a load below the limit`,
            own.length < total,
          ),
          nodes([...new Set(own.map((x) => x.s))]),
          `${each} The load alone is below 100% there.${rule}`,
          [capital(unit), ...columns],
          rows(own),
        ),
      )
  }
  const always = known.filter((s) => s.air.every((a) => a.weather > 1))
  // It says nothing new when the same places have a storm all the time.
  const same = worst.all.length === periods.length && worst.most === always.length
  if (always.length && periods.length > 1 && !same) {
    const near = (n: number) => `${have(n)} much or ${tooMuch} in ${every(periods.length, units)}`
    out.push(
      say(
        fit(
          ...(always.length < 4
            ? [text(`${listed(namesOf(atlas, nodes(always)))} ${near(always.length)}`, true)]
            : []),
          text(`${share(always.length)} ${near(always.length)}`),
        ),
        nodes(always),
        `The rows are the ${things(always.length)} with a sum above 85 in each ${unit}, with the number of ${units[1]} in which it is above 100. The picture shows rain above 85.${rule}`,
        [`${capital(units[1])} with a sum above 100`],
        always
          .map((s) => rowOf(atlas, s.node, s.air.filter((a) => a.weather === 3).length))
          .sort((a, b) => Number(b.values[0]) - Number(a.values[0])),
      ),
    )
  }
  return out
}

/** When each capability reaches its target. The view tells which arrival waits for another one. */
const arrivals: Teller = (t) => {
  const { atlas } = t
  const set = t.set('programmes')!
  const [word, words] = itemNoun(set, 'programmes')
  const gate = atlas.domains.find((d) => d.id === t.setting('gate'))
  const date = atlas.today()
  const read = (s: Data) => {
    const g = gapsOf(t, s, ['value', 'target'])
    const here = (n: Node) => !gate || n.domain.id === gate.id
    const known = g.known.filter((w) => here(w.node))
    const rows = known
      .filter((w) => w.gap)
      .map((w) => {
        const all = w.own.length ? w.own : w.over
        const end = Math.max(...all.map((i) => i.end ?? -Infinity))
        return { ...w, end: Number.isFinite(end) ? end : undefined }
      })
    const flying = rows.filter((r) => r.own.length)
    const late = rows.filter((r) => !r.own.length && r.over.length)
    const missing = g.who.filter((w) => here(w.node)).length - known.length
    const rule =
      ` A gap is ${lower(g.goal.label)} minus ${lower(g.now.label)}, when it is above 0. It closes when the last ${word} for it ends.${missing ? ` ${g.things(missing)} without a value ${one(missing, 'does', 'do')} not count.` : ''}` +
      (s.atlas === t.atlas ? valueNote(t, g.now, g.goal) : countedBelow(t, g.noun))
    return { ...g, known, rows, late, closes: flying, rule, missing }
  }
  const drawn = read(t)
  const { known, rows, closes, late, rule, things } = drawn
  type Row = (typeof rows)[number]
  if (!known.length) return []
  const place = gate ? nameOf(atlas, gate) : undefined
  const text = (words: string, named = false) =>
    place ? told(t, `in ${place}, ${words}`) : told(t, words, named)
  const nodes = (list: readonly Row[]) => list.map((r) => r.node)
  const when = (r: Row) => (r.end === undefined ? 'No date' : momentOf(set, r.end))
  const slotsOf = (list: readonly Row[]) => {
    const slots = new Map<string, Row[]>()
    for (const r of [...list].sort((a, b) => (a.end ?? Infinity) - (b.end ?? Infinity)))
      slots.set(when(r), [...(slots.get(when(r)) ?? []), r])
    return slots
  }
  const slots = slotsOf(closes)
  const slotRows = (x: typeof drawn): ProofRow[] =>
    [...slotsOf(x.closes)].map(([name, list]) => ({ name, values: [list.length] }))
  const main = (x: typeof drawn): Headline => {
    const { rows, closes, late } = x
    const n = rows.length
    const seen = (list: readonly Row[]) => (x === drawn ? nodes(list) : seenAs(t, nodes(list)))
    if (!n)
      return say(
        x.known.length === 1
          ? text(`the only ${x.noun[0]}${x.missing ? ' with both values' : ''} is at its target`)
          : text(
              `${every(x.known.length, x.noun)}${x.missing ? ' with both values' : ''} are at their target or above it`,
            ),
        [],
        `Each row has both values, and no gap.${x.rule}`,
        x.columns,
        x.known.map((w) => x.row(w)),
      )
    const nobody = n - closes.length - late.length
    // A mean of a group is no gap that a person can close, so the sentence is about the groups.
    const all = x.combined
      ? `the ${n === 1 ? 'only ' + x.noun[0] : x.things(n)} ${x.below(n)}`
      : n === 1
        ? `the only ${x.sure}gap to the target`
        : `the ${decimal(n)} ${x.sure}gaps ${/ at the lowest level$/.exec(x.noun[1])?.[0].trim() ?? 'to the target'}`
    const ends = closes.flatMap((r) => (r.end === undefined ? [] : [r.end]))
    const by = ends.length === closes.length && ends.length ? ` by ${momentOf(set, Math.max(...ends))}` : ''
    const what =
      closes.length === n
        ? n === 1
          ? all
          : n === 2
            ? all.replace('the 2 ', 'both ')
            : `all ${all.slice(4)}`
        : `${decimal(closes.length)} of ${all}`
    const rest = [
      ...(late.length ? [`${decimal(late.length)} ${one(late.length, 'is', 'are')} late`] : []),
      ...(nobody
        ? [`nobody works on ${late.length || !closes.length ? '' : 'the other '}${decimal(nobody)}`]
        : []),
    ]
    // A programme often changes one part of a capability, and then the other parts do not reach their target.
    const closing = x.combined ? `a ${word} works on ${what}` : `the plan closes ${what}${by}`
    // The rows are the things that the number counts, the first ones to close first.
    const counted = closes.length ? [...slotsOf(closes).values()].flat() : rows
    return say(
      closes.length
        ? fit(
            text(
              `${closing}${rest.length > 1 ? `: ${join(rest)}` : rest.length ? `, and ${rest[0]}` : ''}`,
              x.combined,
            ),
            ...(rest.length === 1
              ? [text(`${closing}, and ${rest[0].replace('the other ', '')}`, x.combined)]
              : []),
            text(closing, x.combined),
          )
        : late.length
          ? text(
              n === 1
                ? `the only ${x.sure}gap to the target is still open, and its last ${word} has ended`
                : `the plan closes none of ${all}: ${join(rest)}`,
            )
          : text(`no ${word} works on ${n === 1 ? '' : 'any of '}${all}`),
      seen(counted),
      (closes.length
        ? `The rows are the ${x.things(closes.length)} with a ${word} that did not end, the first ones first.` +
          (late.length ? ` For ${decimal(late.length)}, the last ${word} has ended.` : '') +
          (nobody ? ` ${decimal(nobody)} ${one(nobody, 'has', 'have')} no ${word}.` : '') +
          ` The sum is ${decimal(n)}.`
        : `The rows are the ${x.things(n)} with a gap.`) + x.rule,
      [...x.columns, x.combined ? `The last ${word} ends` : 'Its gap closes'],
      counted.map((r) => {
        const row = x.row(r)
        return { ...row, values: [...row.values, when(r)] }
      }),
    )
  }
  const hidden = inside(t, 'value', 'target', 'programmes')
  const deep = hidden && read(hidden.data)
  if (!rows.length) return deep?.rows.length ? [main(deep), main(drawn)] : [main(drawn)]
  const out: Headline[] = deep?.rows.length ? [main(deep), main(drawn)] : [main(drawn)]

  const noteOf = (n: Node, label: string) =>
    t.scene.notes.get(n.id)?.find(([key]) => key === label)?.[1] ?? ''
  const waitsFor = (r: Row) => {
    const status = noteOf(r.node, 'Status')
    return status.startsWith('Waits for ') ? status.slice(10) : undefined
  }
  const waits = closes.filter((r) => waitsFor(r))
  const cause = rows.find((r) => noteOf(r.node, 'Wait for it'))
  const held = cause ? waits.filter((r) => waitsFor(r) === cause.node.short) : []
  const waitRows = (list: readonly Row[]) => list.map((r) => rowOf(atlas, r.node, when(r), waitsFor(r)))
  const waitColumns = ['Its gap closes', 'It waits for']
  const gaps = (n: number) => `${decimal(n)} ${n === 1 ? 'gap' : 'gaps'}`
  const those = (n: number) =>
    n < closes.length ? `${decimal(n)} of the ${things(closes.length)}` : part(n, n, drawn.noun)
  if (cause && held.length) {
    const name = nameOf(atlas, cause.node)
    // Some of these also need another one that is late. The sentence says why the picture names this one.
    const later = cause.own.length
      ? 'which is ready later'
      : cause.over.length
        ? `and its last ${word} has ended`
        : `which has no ${word}`
    const wait = `${one(held.length, 'waits', 'wait')} for ${name}`
    out.push(
      say(
        fit(
          text(`${those(held.length)} in the plan ${wait}, ${later}`, true),
          text(`${things(held.length)} in the plan ${wait}, ${later}`, true),
          text(`${things(held.length)} ${wait}, ${later}`, true),
          text(`${things(held.length)} in the plan ${wait}`, true),
        ),
        [cause.node, ...nodes(held)],
        `The rows need ${name}, and reach their target before it does. ` +
          `When a row needs more than one, the picture names the one that is ready last. ` +
          (cause.own.length ? '' : `One that no ${word} changes now is never ready, so it comes first. `) +
          `This looks one link back only.${rule}`,
        waitColumns,
        waitRows(held),
      ),
    )
  } else if (waits.length)
    out.push(
      say(
        text(
          `${those(waits.length)} in the plan ${one(waits.length, 'waits', 'wait')} for one that is ready later or never`,
          true,
        ),
        nodes(waits),
        `Each row needs one that reaches its target later, or that no ${word} changes. This looks one link back only.${rule}`,
        waitColumns,
        waitRows(waits),
      ),
    )
  if (late.length)
    out.push(
      say(
        text(
          `${gaps(late.length)} ${one(late.length, 'is', 'are')} still open after the last ${word} for ${one(late.length, 'it', 'them')} has ended`,
          true,
        ),
        nodes(late),
        `The rows had their last ${word} before ${month(date)}, the date of the model.${rule}`,
        [`Last ${word} ended`],
        late.map((r) => rowOf(atlas, r.node, when(r))),
      ),
    )
  const same = tops([...slots], ([, list]) => list.length)
  if (slots.size > 1 && same.all.length === 1 && same.most > 2 && same.all[0][0] !== 'No date')
    out.push(
      say(
        text(
          `${those(same.most)} in the plan reach their target ${set.dated ? 'in the same month' : 'at the same time'}: ${same.all[0][0]}`,
          true,
        ),
        nodes(same.all[0][1]),
        `Each row is a time, with the number of gaps that close then.${rule}`,
        ['Gaps'],
        slotRows(drawn),
      ),
    )
  const [next] = [...slots]
  if (next && slots.size > 1 && next[0] !== 'No date') {
    const n = next[1].length
    out.push(
      say(
        fit(
          ...(n < 4
            ? [
                text(
                  `the next to reach ${one(n, 'its', 'their')} target ${one(n, 'is', 'are')} ${listed(namesOf(atlas, nodes(next[1])))}, in ${next[0]}`,
                ),
              ]
            : []),
          text(
            n === 1
              ? `the next ${drawn.noun[0]} reaches its target in ${next[0]}`
              : `the next ${things(n)} reach their target in ${next[0]}`,
          ),
        ),
        nodes(next[1]),
        `The rows are the gaps that close first.${rule}`,
        [...drawn.columns, capital(words)],
        next[1].map((r) => {
          const row = drawn.row(r)
          const ends = r.own.filter((i) => i.end === r.end).map((i) => i.name)
          return { ...row, values: [...row.values, ends.join('; ')] }
        }),
      ),
    )
  }
  return out
}

/** Who must talk about one programme, and who else feels it. */
const table: Teller = (t) => {
  const { atlas } = t
  const set = t.set('programmes')!
  const items = set.items.filter((i) => i.nodes.length)
  const item = items.find((i) => i.id === t.setting('programme')) ?? items[0]
  if (!item) return []
  const leaf = leafNoun(atlas),
    capabilities = counting(leaf),
    others = countingOthers(leaf)
  const units = t.set('units')
  const all = units?.items.filter((i) => i.nodes.length) ?? []
  const owners = (l: Node) => all.filter((u) => u.nodes.includes(l))
  const changed = new Set(item.nodes)
  // The view follows the links of the parts that the programme changes, and its finding has the result.
  const linked = t.has('links')
  const felt = t.scene.findings.find((f) => / outside the programme feels? the change/.test(f.text))
  const outside = (felt?.nodes ?? [])
    .flatMap((id) => atlas.find(id) ?? [])
    .sort((a, b) => a.index - b.index)
  const name = plain(item.name)
  const text = (words: string, named = true) => told(t, words, named)
  const open = openedOf(atlas)
  const note =
    (outside.length
      ? ' Another one feels it when it needs one of the parts that change, one link away.'
      : linked
        ? ''
        : ' The model has no links, so nobody can see who else feels it.') +
    combinedNote(t) +
    (open ? ` This counts only what is inside ${nameOf(atlas.full, open)}.` : '')
  const feel = `${others(outside.length)} ${one(outside.length, 'feels', 'feel')} it`
  const out: Headline[] = []
  const top = topNoun(atlas)
  const seats = (
    units
      ? all.map((u) => ({
          row: (...values: ProofRow['values']): ProofRow => ({ name: u.name, values }),
          own: item.nodes.filter((l) => u.nodes.includes(l)),
        }))
      : atlas.domains.map((d) => ({
          row: (...values: ProofRow['values']) => rowOf(atlas, d, ...values),
          own: item.nodes.filter((l) => l.domain === d),
        }))
  ).filter((s) => s.own.length)
  const kind = units ? itemNoun(units, 'units') : top
  const of = units ? all.length : atlas.domains.length
  const nobody = units ? item.nodes.filter((l) => !owners(l).length) : []
  const changes = `${name} ${/change/i.test(name) ? 'affects' : 'changes'} the work of ${of > 1 ? part(seats.length, of, kind) : `the only ${kind[0]}`}`
  // In a list without domains, the parts say nothing about who does the work.
  if (seats.length && kind[0] !== 'capability')
    out.push(
      say(
        fit(
          ...(outside.length
            ? [
                text(`${changes}, and ${feel}`),
                text(
                  `${changes}, and ${capabilities(outside.length)} ${one(outside.length, 'feels', 'feel')} it`,
                ),
              ]
            : []),
          text(changes),
        ),
        [...item.nodes, ...outside],
        `The first ${count(seats.length, 'row')} ${one(seats.length, 'is the', 'are the')} ${one(seats.length, kind[0], kind[1])} ${units ? `that ${one(seats.length, 'owns', 'own')}` : 'with'} what ${name} changes.${outside.length ? ` The other rows are the ${capabilities(outside.length)} that ${one(outside.length, 'feels', 'feel')} it.` : ''}${note}`,
        ['Role', capital(leaf[1]) + ' in the change'],
        [
          ...[...seats]
            .sort((a, b) => b.own.length - a.own.length)
            .map((s) => s.row('changes', s.own.length)),
          ...outside.map((l) => rowOf(atlas, l, 'feels it', undefined)),
        ],
      ),
    )
  else
    out.push(
      say(
        fit(
          ...(outside.length
            ? [text(`${name} changes ${capabilities(item.nodes.length)}, and ${feel}`)]
            : []),
          text(`${name} changes ${capabilities(item.nodes.length)}`),
        ),
        [...item.nodes, ...outside],
        `The first ${count(item.nodes.length, 'row')} ${one(item.nodes.length, 'is', 'are')} what ${name} changes.${outside.length ? ` The other rows are the ${capabilities(outside.length)} that ${one(outside.length, 'feels', 'feel')} it.` : ''}${note}`,
        ['Role'],
        [
          ...item.nodes.map((l) => rowOf(atlas, l, 'changes')),
          ...outside.map((l) => rowOf(atlas, l, 'feels it')),
        ],
      ),
    )
  const late = all
    .filter((u) => !u.nodes.some((l) => changed.has(l)))
    .map((u) => ({ u, feels: outside.filter((l) => u.nodes.includes(l)) }))
    .filter((x) => x.feels.length)
    .sort((a, b) => b.feels.length - a.feels.length)
  if (late.length)
    out.push(
      say(
        fit(
          ...(late.length < 4
            ? [
                text(
                  `${itemNames(late.map((x) => x.u))} ${one(late.length, 'feels', 'feel')} ${name}, but ${one(late.length, 'owns', 'own')} nothing in it`,
                ),
              ]
            : []),
          text(
            `${counting(kind)(late.length)} ${one(late.length, 'feels', 'feel')} ${name}, but ${one(late.length, 'owns', 'own')} nothing in it`,
          ),
        ),
        [...new Set(late.flatMap((x) => x.feels))],
        `Each row is a ${kind[0]} that owns nothing in the change, with its ${leaf[1]} that feel it.${note}`,
        [capital(leaf[1]) + ' that feel it', 'Names'],
        late.map((x) => ({
          name: x.u.name,
          values: [x.feels.length, x.feels.map((l) => rowName(atlas, l)).join('; ')],
        })),
      ),
    )
  const joint = item.nodes.filter((l) => owners(l).length > 1)
  if (joint.length)
    out.push(
      say(
        text(
          `${part(joint.length, item.nodes.length, leaf)} in ${name} ${one(joint.length, 'has', 'have')} more than one owner`,
        ),
        joint,
        `The rows are the ${capabilities(joint.length)} that more than one ${kind[0]} owns.${note}`,
        ['Owners'],
        joint.map((l) =>
          rowOf(
            atlas,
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
        text(
          nobody.length === item.nodes.length
            ? `nobody owns ${nobody.length === 1 ? `the only ${leaf[0]}` : nobody.length === 2 ? `the two ${leaf[1]}` : `any of the ${capabilities(nobody.length)}`} in ${name}`
            : `nobody owns ${nobody.length} of the ${capabilities(item.nodes.length)} in ${name}`,
          false,
        ),
        nobody,
        `The rows are in no ${kind[0]} of the model.${note}`,
        [],
        nobody.map((l) => rowOf(atlas, l)),
      ),
    )
  const groups = atlas.groups
    .map((g) => ({ g, own: outside.filter((l) => l.group === g) }))
    .filter((x) => x.own.length)
  const most = tops(groups, (x) => x.own.length)
  if (groups.length > 2 && most.all.length < 3 && most.most > 1) {
    const names = listed(
      namesOf(
        atlas,
        most.all.map((x) => x.g),
      ),
    )
    out.push(
      say(
        text(
          `outside ${name}, ${names} ${one(most.all.length, 'feels', 'feel')} it most, with ${capabilities(most.most)}${most.all.length > 1 ? ' each' : ''}`,
          false,
        ),
        most.all.flatMap((x) => x.own),
        `Each row is a ${groupNoun(atlas)[0]}, with the number of its ${leaf[1]} that feel the change.${note}`,
        [capital(leaf[1]) + ' that feel it'],
        [...groups].sort((a, b) => b.own.length - a.own.length).map((x) => rowOf(atlas, x.g, x.own.length)),
      ),
    )
  }
  return out
}

/** The order of the improvements: a capability waits for the ones that it needs. */
const ascent: Teller = (t) => {
  const { atlas } = t
  const now = t.measure('maturity'),
    goal = t.measure('target'),
    importance = t.maybe('importance')
  // The capabilities on the mountain are at the level of the links, and the picture can show a higher one.
  const { mine, home, level } = climbersOf(t)
  const leaf = capabilitiesAt(level),
    capabilities = counting(leaf),
    others = countingOthers(leaf)
  const least = Number(t.setting('gap'))
  const gap = gapOf(t)
  // The atlas keeps the plan that the picture shows. An opened part can wait for others outside it.
  const p: Plan = planFor(t, least)
  const nodes = [...p.team.keys()].filter((x) => mine.has(x)).sort((a, b) => a.index - b.index)
  const points = goal.unit && goal.unit !== '%' ? goal.text(least) : count(least, 'point')
  // A capability without a value can have a gap too, and then others can wait for it.
  const open = unknownGaps(t)
  const known = open.length ? 'known ' : ''
  const size = `a ${known}gap of ${points} or more`
  const low = 'with ' + size
  const see = (list: readonly Node[]) => [...new Set(list.flatMap((x) => home(x) ?? []))]
  const named = (l: Node) => nameOf(atlas, l) + (mine.has(l) ? '' : ' (outside it)')
  const note = hiddenNote(t) || valueNote(t, now, goal)
  const text = (words: string, named = false) => told(t, words, named)
  const rule = ` Only a gap of ${points} or more counts, from ${lower(now.label)} to ${lower(goal.label)}. A ${leaf[0]} waits for each one with such a gap that it needs, directly or through others.${open.length ? ` The gap of ${capabilities(open.length)} is not known.` : ''}${note}`
  const round = (v: number) => Math.round(v * 100) / 100
  const wait = (n: number) => one(n, 'waits', 'wait')
  if (!nodes.length)
    return [...mine].some((l) => now.of(l) !== undefined && goal.of(l) !== undefined)
      ? [
          say(
            text(`no ${leaf[0]} has ${size} to its target`),
            [],
            `The gap is ${lower(goal.label)} minus ${lower(now.label)}. The rows have a smaller gap.${open.length ? ` For ${capabilities(open.length)}, it is not known.` : ''}${note}`,
            ['Gap'],
            [...mine]
              .filter((l) => gap(l) > 0)
              .sort((a, b) => gap(b) - gap(a))
              .map((l) => rowOf(atlas, l, round(gap(l)))),
          ),
        ]
      : []
  if (nodes.length === 1)
    return [
      say(
        text(`only ${nameOf(atlas, nodes[0])} has ${size} to its target`),
        see(nodes),
        `The row is the only one.${rule}`,
        ['Gap'],
        [rowOf(atlas, nodes[0], round(gap(nodes[0])))],
      ),
    ]
  const base = p.camps[0].flatMap((x) => x.members)
  const first = base.filter((x) => mine.has(x))
  const steps = p.camps.length
  const after = (l: Node) => p.after.get(l)!.size
  const columns = ['Others that wait for it', 'Gap', ...(importance ? [importance.label] : [])]
  const row = (l: Node) =>
    rowOf(atlas, l, after(l), round(gap(l)), ...(importance ? [importance.of(l)] : []))
  const order = [...base].sort((a, b) => after(b) - after(a))
  const free = first.length && first.length * 4 <= nodes.length ? 'only ' : ''
  const out: Headline[] = []

  const usual = t.scene.params.find((x) => x.key === 'capability')?.default
  const found = atlas.full.find(String(t.setting('capability')))
  const wish = nodes.find((x) => x.id === found?.id) ?? nodes.find((x) => found && home(x)?.id === found.id)
  if (
    wish &&
    p.team.has(wish) &&
    usual !== undefined &&
    String(t.setting('capability')) !== String(usual)
  ) {
    const [b, a] = [p.before.get(wish)!, p.after.get(wish)!]
    const start = `${nameOf(atlas, wish)} ${b.size ? `must wait for ${others(b.size)}` : 'can start now'}`
    out.push(
      say(
        fit(
          text(
            `${start}, and ${a.size ? `${decimal(a.size)} ${b.size ? '' : `other ${one(a.size, leaf[0], leaf[1])} `}${wait(a.size)}` : 'no other one waits'} for it`,
            true,
          ),
          text(start, true),
        ),
        see([wish, ...b, ...a]),
        `The rows are the ${others(b.size)} that ${nameOf(atlas, wish)} needs, and the ${others(a.size)} that need it.${rule}`,
        ['Direction', 'Gap'],
        [
          ...[...b].map((l) => rowOf(atlas, l, 'must come first', round(gap(l)))),
          ...[...a].map((l) => rowOf(atlas, l, 'waits for it', round(gap(l)))),
        ],
      ),
    )
  }
  const loops = p.camps
    .flat()
    .filter((x) => x.members.length > 1)
    .sort((a, b) => b.members.length - a.members.length)
  if (steps > 1) {
    const key = tops(base, after)
    const team = p.team.get(key.all[0])!
    // A loop at the start is one step, so its members come together and wait for each other.
    const together = team.members.length > 1 && key.all.every((l) => p.team.get(l) === team)
    const rest = key.most - (together ? team.members.length - 1 : 0)
    // `Data governance and Vulnerability (outside it)` says it once, for all of them.
    const outside = key.all.every((l) => !mine.has(l))
    const names = outside ? `${listed(namesOf(atlas, key.all))} (outside it)` : listed(key.all.map(named))
    const it = together ? 'them' : key.all.length > 1 ? 'each' : 'it'
    const who = together
      ? team.members.length < 4
        ? `${listed(team.members.map(named))} together`
        : `${capabilities(team.members.length)} together`
      : key.all.length < 4
        ? names
        : undefined
    // The rows are the ones that wait, because the sentence counts them. The text says why no other one is first.
    const waiting = new Set(key.all.flatMap((l) => [...p.after.get(l)!]))
    if (together) for (const l of team.members) waiting.delete(l)
    const next = order.find((l) => !key.all.includes(l) && !(together && team.members.includes(l)))
    const why =
      `The rows are the ${capabilities(waiting.size)} that ${wait(waiting.size)} for ${key.all.length > 1 && !together ? 'one of these' : it}.` +
      (next
        ? ` No other ${leaf[0]} that can start now has more: the next one is ${named(next)}, with ${decimal(after(next))}.`
        : ` Nothing else can start now.`)
    if (who && rest)
      out.push(
        say(
          fit(
            text(`improve ${who} first: ${others(rest)} ${wait(rest)} for ${it}`),
            text(`improve ${who} first: ${count(rest, 'other')} ${wait(rest)} for ${it}`),
            text(`improve ${who} first: ${decimal(rest)} ${wait(rest)} for ${it}`),
          ),
          see(key.all),
          why + rule,
          ['Gap', ...(importance ? [importance.label] : [])],
          [...waiting]
            .sort((a, b) => gap(b) - gap(a) || a.index - b.index)
            .map((l) => rowOf(atlas, l, round(gap(l)), ...(importance ? [importance.of(l)] : []))),
        ),
      )
    const start = `${first.length ? `${free}${partOf(first.length, nodes.length, leaf)}` : `no ${leaf[0]}`} ${low} can start now`
    out.push(
      say(
        fit(
          text(`${start}, and ${decimal(nodes.length - first.length)} must wait`, !free && !!first.length),
          text(start, !free && !!first.length),
          text(
            `${first.length ? free + decimal(first.length) : 'none'} of the ${decimal(nodes.length)} ${low} can start now`,
            !free && !!first.length,
          ),
        ),
        see(first.length ? first : nodes),
        first.length
          ? `The rows are the ${capabilities(first.length)} that ${wait(first.length)} for no other one${base.length > p.camps[0].length ? ' outside their loop' : ''}. The other ${decimal(nodes.length - first.length)} must wait.${rule}`
          : `Each row waits for one outside this part.${rule}`,
        columns,
        [...(first.length ? first : nodes)].sort((a, b) => after(b) - after(a)).map(row),
      ),
    )
    const [low1, high] = [p.route[0], p.route[p.route.length - 1]]
    out.push(
      say(
        fit(
          text(
            `the longest ${known}chain to the target has ${steps} steps, from ${named(low1)} to ${named(high)}`,
          ),
          less(text(`the longest ${known}chain to the target has ${steps} steps`)),
        ),
        see(p.route),
        `The rows are one of the longest chains. The step before must be ready first.${rule}`,
        ['Step', 'Gap'],
        p.route.map((l) => rowOf(atlas, l, p.team.get(l)!.camp, round(gap(l)))),
      ),
    )
  } else if (!loops.length)
    out.push(
      say(
        text(
          nodes.length === 2
            ? `both ${leaf[1]} ${low} can start now`
            : `all ${capabilities(nodes.length)} ${low} can start now`,
        ),
        see(nodes),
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
            `${capabilities(members.length)} ${low} need each other, so they must improve together`,
            true,
          ),
          text(`${capabilities(members.length)} need each other, so they must improve together`, true),
          text(
            `${decimal(members.length)} capabilities need each other, so they must improve together`,
            true,
          ),
        ),
        see(members),
        `Each row needs all others in the list, directly or through others.${loops.length > 1 ? ` There ${one(loops.length - 1, 'is', 'are')} ${loops.length - 1} more of these teams, not larger than this one.` : ''}${rule}`,
        ['Gap'],
        members.map((l) => rowOf(atlas, l, round(gap(l)))),
      ),
    )
  }
  if (importance && steps > 1) {
    const top = tops(
      nodes.filter((l) => importance.of(l) !== undefined),
      (l) => importance.of(l)!,
    ).all
    const able = top.filter((l) => p.team.get(l)!.camp === 1)
    if (top.length > 2 && able.length * 2 <= top.length) {
      const who = `the ${decimal(top.length)} most important`
      // One without a value can be more important.
      const unsure = nodes.some((l) => importance.of(l) === undefined)
      const few = able.length ? `only ${able.length}` : 'none'
      out.push(
        say(
          fit(
            ...(unsure
              ? [
                  text(
                    `${few} of the ${decimal(top.length)} with the highest known importance and a ${known}gap can start now`,
                  ),
                ]
              : able.length === 1
                ? [
                    text(`of ${who} ${leaf[1]} ${low}, only ${nameOf(atlas, able[0])} can start now`),
                    text(`only ${nameOf(atlas, able[0])} can start now, of ${who} ${low}`),
                  ]
                : []),
            ...(unsure
              ? []
              : [
                  text(`${few} of ${who} ${leaf[1]} ${low} can start now`),
                  less(text(`${few} of ${who} ${low} can start now`)),
                ]),
          ),
          see(top),
          `The rows have the highest ${lower(importance.label)} of those with a gap: ${importance.text(importance.of(top[0]))}. The ones that can start now come first.${rule}`,
          ['Step', 'Gap'],
          [...top]
            .sort((a, b) => p.team.get(a)!.camp - p.team.get(b)!.camp)
            .map((l) => rowOf(atlas, l, p.team.get(l)!.camp, round(gap(l)))),
        ),
      )
    }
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
