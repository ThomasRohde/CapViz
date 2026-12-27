import {
  compare as compareTrees,
  compareValues,
  rank as rankAll,
  simulate as simulateFailure,
} from '../capviz.js'
import type {
  Atlas,
  CapabilityNode,
  Failure,
  Measure,
  RankOptions,
  SimulateOptions,
  ValueChange,
  ValueStep,
} from '../capviz.js'
import { isDeep } from '../model/count.js'
import { failedThings, failing, usualFailure } from '../model/worst.js'
import type { Input } from './args.js'
import { drawFrom } from './draw.js'
import { capability, open, setOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, line, many, near, number, listed, plain, run, some } from './kit.js'
import { readAs } from './shape.js'
import type { Result } from './kit.js'

const h = (v: number) => `${number(v)} h`

/** The lines of `draw` about its files. */
const made = (drawn: Result) =>
  drawn.text.split('\n').filter((l) => /^(Wrote|The page |Each slide)/.test(l))

/** One value that is not the same in two versions, such as `Warehouse from 21.3 to 23.9`. */
function stepText({ name, from, to }: ValueStep): string {
  const names = (v: unknown) => (v === undefined ? [] : Array.isArray(v) ? v.map(String) : undefined)
  const [was, now] = [names(from), names(to)]
  // A long list, such as the systems, tells only what came and what went.
  if (was && now && was.some((x) => now.includes(x))) {
    const came = now.filter((x) => !was.includes(x))
    const gone = was.filter((x) => !now.includes(x))
    return [
      line(name),
      ...(came.length ? [`with ${line(listed(came))}`] : []),
      ...(gone.length ? [`without ${line(listed(gone))}`] : []),
    ].join(' ')
  }
  const text = (v: unknown) =>
    v === undefined
      ? 'nothing'
      : typeof v === 'number'
        ? number(v)
        : line(Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return `${line(name)} from ${text(from)} to ${text(to)}`
}
/** All changes of one column in one line. */
function valueLine({ label, how, before, after, steps }: ValueChange): string {
  const sum =
    before === undefined || after === undefined
      ? ''
      : number(before) === number(after)
        ? ` The ${how} is still ${number(after)}.`
        : ` The ${how} goes from ${number(before)} to ${number(after)}.`
  const most = 5
  return (
    `${line(label)}: ${many(steps.length, 'change')}.${sum} ` +
    (steps.length > most ? `The ${how ? 'largest' : 'first'} ${most}: ` : '') +
    steps.slice(0, most).map(stepText).join('; ')
  )
}
/** A sentence about the failure with times of day: `after 4 hours` becomes `at 13:00`. */
const withClock = (text: string, start: number) =>
  text.replace(/,? after ([\d.]+) (minute|hour)s?\b/g, (_, v: string, unit: string) => {
    return ' at ' + clock(start, unit === 'hour' ? Number(v) : Number(v) / 60)
  })

/** A time of day such as `9` or `09:30`, in hours. */
function timeOfDay(input: Input): number | undefined {
  const text = input.text('at')
  if (text === undefined) return undefined
  const [, hour, minute = '0'] = /^(\d{1,2})(?::(\d\d))?$/.exec(text) ?? []
  const time = Number(hour) + Number(minute) / 60
  if (hour === undefined || time >= 24 || Number(minute) > 59)
    throw new Fail('wrong-value', `--at needs a time of day, such as 09:00 or 14:30, and not ${text}`, [
      run('help', 'simulate'),
    ])
  return time
}
/** Hours after the start as a time of day, with the day when it is not the first one. */
function clock(start: number, hours: number): string {
  const minutes = Math.round((start + hours) * 60)
  const two = (v: number) => String(v).padStart(2, '0')
  const day = Math.floor(minutes / 1440) + 1
  return `${two(Math.floor((minutes % 1440) / 60))}:${two(minutes % 60)}${day > 1 ? ` on day ${day}` : ''}`
}

/** A capability, or an item of a set such as a system. */
function target(source: Source, word: string): { id: string; name: string; item: boolean } {
  const { atlas, words } = source
  const all = atlas.full
  const own = all.find(word)
  if (own) return { id: own.id, name: own.name, item: false }
  const items = [...all.sets.values()].flatMap((s) =>
    s.items.map((i) => ({ id: `${s.id}/${i.id}`, name: i.name, item: true })),
  )
  const p = plain(word)
  const same = items.filter((i) => i.id === word || plain(i.name) === p || plain(i.id.split('/')[1]) === p)
  if (same.length === 1) return same[0]
  if (same.length)
    throw new Fail(
      'two-items',
      `Some lists have ${word}. Use one of these ids: ${some(same.map((i) => i.id))}`,
      [],
      exits.data,
    )
  try {
    const n = capability(all, word, words)
    return { id: n.id, name: n.name, item: false }
  } catch (error) {
    const close = near(
      word,
      items.map((i) => i.name),
    ).map((n) => items.find((i) => i.name === n)!.id)
    if (error instanceof Fail && close.length)
      throw new Fail(
        error.code,
        `Nothing has the id or the name ${word}. Did you mean ${listed(close, 'or')}?`,
        error.next,
        error.exit,
      )
    throw error
  }
}

/** A time or the name of an attribute, for `--restart` and `--tolerance`. */
const timeOf = (text: string | undefined) =>
  text === undefined ? undefined : Number.isFinite(Number(text)) ? Number(text) : text

/** The hours until people start a loop by hand. The view of the outage has the same default. */
function coldStart(input: Input): number | undefined {
  const text = input.text('cold-start') ?? '4'
  if (/^(never|no|off)$/i.test(text)) return undefined
  const hours = Number(text)
  if (text && hours >= 0) return hours
  throw new Fail('wrong-value', `--cold-start needs hours or never, and not ${text}`, [
    run('help', 'simulate'),
  ])
}

/** The options that a simulation and a ranking have in common. */
const setup = (input: Input): Omit<SimulateOptions, 'fail'> => ({
  until: input.number('until'),
  coldStart: coldStart(input),
  delay: input.number('delay'),
  restart: timeOf(input.text('restart')),
  tolerance: timeOf(input.text('tolerance')),
})

/** What the model does not say, so that nobody takes a guess for a fact. */
function guesses(atlas: Atlas, input: Input): string[] {
  const links = atlas.full.written
  const untimed = links.filter((l) => l.delay === undefined).length
  // A time from the user is not a guess of CapViz.
  const has = (role: string) =>
    input.on(role) || [...atlas.measures.values()].some((m) => m.role === role && m.coverage > 0)
  return [
    ...(untimed && !input.on('delay')
      ? [`${number(untimed)} of ${many(links.length, 'link')} have no delay, so the hours are a guess`]
      : []),
    ...(has('restart') ? [] : ['the model has no restart times, so each capability starts at once']),
    ...(has('tolerance') ? [] : ['the model has no tolerance, so nothing is down for too long']),
  ]
}

const noLinks = (source: Source) =>
  new Fail(
    'missing-data',
    'The model has no links, so a failure stops nothing else. Add a column Needs, or links in JSON',
    [run('help', 'links'), run('inspect', ...source.words)],
    exits.data,
  )

export async function simulate(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  if (!input.list('fail').length)
    throw new Fail('missing-failure', 'Give --fail with the id of a capability or of a system', [
      run('rank', ...words),
      run('find', ...words, 'WORDS'),
    ])
  if (!atlas.full.written.length) throw noLinks(source)
  const hours = input.number('hours')
  const start = timeOfDay(input)
  /** A moment, as a time of day or as hours after the start. */
  const when = (v: number) => (start === undefined ? h(v) : clock(start, v))
  const targets = input.list('fail').map((w) => target(source, w))
  const result = simulateFailure(atlas, {
    ...setup(input),
    fail: targets.map((t): Failure => ({ id: t.id, hours })),
    manual: input.list('manual').map((m) => {
      const [, id, hour] = /^(.*?)(?:@(\d+(?:\.\d+)?))?$/.exec(m)!
      return { id: target(source, id).id, ...(hour && { at: Number(hour) }) }
    }),
  })
  const most = input.number('limit') ?? 15
  const own = new Set(result.faults.flatMap((f) => f.capabilities))
  const others = result.outages.filter((o) => !own.has(o.id))
  const late = new Set(result.breaches.map((b) => b.id))
  const guess = guesses(atlas, input)
  const text = [
    ...result.faults.map(
      (f) =>
        `# ${line(f.name)} stops ${start === undefined ? '' : `at ${when(0)} `}` +
        (f.at + f.hours >= result.until
          ? 'and does not come back'
          : `for ${h(f.hours)}${start === undefined ? '' : `, until ${when(f.hours)}`}`),
    ),
    ...result.faults
      .filter((f) => f.capabilities.length > 1)
      .map((f) => {
        const names = f.capabilities.map((id) => line(atlas.find(id)?.name ?? id))
        const most = Math.max(names.length > 8 ? 5 : 8, input.number('limit') ?? 0)
        return `- ${many(names.length, 'capability uses it and stops', 'capabilities use it and stop')} at once: ${some(names, most)}.`
      }),
    ...result.findings.map((f) => '- ' + line(start === undefined ? f.text : withClock(f.text, start))),
    ...(guess.length ? [`- Doubt: ${guess.join('; ')}.`] : []),
  ]
  if (others.length)
    text.push(
      '',
      `Stops too (${number(others.length)}): id | name | ${start === undefined ? 'stops after | works again after' : 'stops at | works again at'} | hours down | tolerance | because of`,
      ...others.slice(0, most).map((o) => {
        const [first] = o.stops
        const back = o.stops[o.stops.length - 1].to
        const limit =
          o.tolerance === undefined ? '' : h(o.tolerance) + (late.has(o.id) ? ' (too long)' : '')
        return [
          o.id,
          line(o.name),
          when(first.from),
          back === undefined ? 'no' : when(back),
          h(o.hours),
          limit,
          line(first.cause.name),
        ].join(' | ')
      }),
      ...(others.length > most ? [`… and ${number(others.length - most)} more. Use --limit.`] : []),
    )
  if (result.saved.length)
    text.push(
      `Saved by a buffer: ${some(
        result.saved.map(
          (s) => `${s.name} (${s.left ? `${h(s.left)} left` : '0 h left, so just in time'})`,
        ),
        8,
      )}.`,
    )
  const loops = result.deadlocks.length > 0
  const cold = coldStart(input)
  if (loops)
    text.push(
      cold === undefined
        ? 'Nobody helps the loops here. With --cold-start 4, people start them by hand after 4 hours.'
        : `People start the loops by hand after ${h(cold)}. For another time, add --cold-start HOURS. With --cold-start never, nobody helps, and they stay down.`,
    )
  text.push(...readAs(source))
  const same = [
    'simulate',
    ...words,
    ...targets.flatMap((t) => ['--fail', t.id]),
    ...(hours === undefined ? [] : ['--hours', String(hours)]),
    ...(start === undefined ? [] : ['--at', input.text('at')!]),
  ]
  const out = input.text('out')
  const rows = result.outages.length + Math.min(8, result.saved.length) / 2
  const drawing =
    out === undefined ? undefined : await picture(source, input, targets[0], start, loops, rows)
  if (drawing) text.push(...drawing.lines)
  else
    text.push('For a picture with these settings, add --out outage.png (or .html, .pptx) to this command.')
  const { at: _, path: __, ...data } = result
  return {
    text: text.join('\n'),
    data: {
      ...data,
      ...(start !== undefined && { startsAt: clock(start, 0) }),
      outages: result.outages.slice(0, Math.max(most, own.size)),
      events: undefined,
      stops: result.outages.length,
      guesses: guess,
      ...(drawing && { files: drawing.files }),
    },
    next: [
      ...(result.deadlocks.some((d) => d.broken === undefined) && cold === undefined
        ? [run(...same, '--cold-start', '4')]
        : []),
      ...(out === undefined && targets.length === 1
        ? [
            run(
              ...same,
              ...(input.on('cold-start') ? ['--cold-start', input.text('cold-start')!] : []),
              '--out',
              'outage.html',
            ),
          ]
        : []),
    ],
  }
}

/** The view of the outage with the same settings as the text, and what the view cannot show. */
async function picture(
  source: Source,
  input: Input,
  first: ReturnType<typeof target>,
  start: number | undefined,
  loops: boolean,
  rows: number,
) {
  const [hours, cold] = [input.number('hours'), coldStart(input)]
  if (loops && cold !== undefined && ![2, 4, 8, 24].includes(cold))
    throw new Fail('wrong-value', 'The picture can show --cold-start 2, 4, 8, 24 or never', [
      run('help', 'outage'),
    ])
  const whole = start !== undefined && Number.isInteger(start)
  const set = [
    first.item ? `system=${first.id}` : `capability=${first.id}`,
    `hours=${Math.min(48, hours ?? 48)}`,
    // The picture must have the same answer as the text.
    ...(loops ? [`help=${cold ?? ''}`] : []),
    ...(whole ? [`start=${start}`] : []),
  ]
  const lists: Record<string, string[]> = { view: ['outage'], set }
  // A failure that stops few others needs a lower picture.
  const height = 320 + 44 * rows
  const drawn = await drawFrom(source, {
    ...input,
    list: (key) => lists[key] ?? input.list(key),
    number: (key) => (key === 'height' && height < 900 ? height : input.number(key)),
  })
  const files = drawn.data.files as { path: string }[]
  const unknown = ['until', 'delay', 'restart', 'tolerance', 'manual'].filter((k) => input.on(k))
  const lost = [
    ...(input.list('fail').length > 1 ? [`it shows only ${line(first.name)}`] : []),
    ...((hours ?? 49) > 48 ? ['its repair is after 48 hours, which is the most that it can show'] : []),
    ...(start !== undefined && !whole ? ['it counts hours, because --at is not a full hour'] : []),
    ...(unknown.length ? [`it does not use ${unknown.map((k) => '--' + k).join(', ')}`] : []),
  ]
  return {
    files,
    lines: [
      ...(lost.length ? [`Look out: the picture is not the same as this text: ${lost.join('; ')}.`] : []),
      ...made(drawn),
    ],
  }
}

/** The hours of the second list, for a reader who thinks of a long failure. */
const longer = 24

/** The atlas at the level that fails in turn. Without a level, it is the one of the picture and of an answer. */
function levelToFail(source: Source, input: Input): Atlas {
  const { atlas } = source
  const text = input.text('level')
  if (text === undefined) return failing(atlas)
  if (/^all$/i.test(text)) return atlas
  const level = Number(text)
  if (Number.isInteger(level) && level >= 1)
    return level < atlas.levels.length ? atlas.with({ level }) : atlas
  throw new Fail('wrong-value', `--level needs a number or all, and not ${text}`, [run('help', 'rank')])
}

export async function rank(input: Input): Promise<Result> {
  const source = await open(input)
  const { words } = source
  if (!source.atlas.full.written.length) throw noLinks(source)
  const atlas = levelToFail(source, input)
  const of = input.text('of')
  const set = of === undefined || of === 'capabilities' ? undefined : setOf(atlas, of)
  if (of !== undefined && of !== 'capabilities' && !set)
    throw new Fail(
      'unknown-set',
      `The model has no list ${of}. It has: ${listed(['capabilities', ...atlas.sets.keys()])}.`,
      [run('inspect', ...words)],
      exits.data,
    )
  const hours = input.number('hours') ?? usualFailure.hours
  const by = (input.text('by') ?? 'hours') as RankOptions['by']
  const all = rankAll(atlas, { ...setup(input), hours, by, ...(set && { of: set.id }) })
  const shown = all.slice(0, input.number('limit') ?? 10)
  const alone = all.filter((r) => !r.others)
  /** Those whose links stand at a capability above them. Nobody knows what such a part does alone. */
  const parts = set
    ? 0
    : alone.filter((r) => {
        const node = atlas.find(r.id)
        const supplier = node && atlas.supplier(node)
        return supplier && supplier !== node
      }).length
  const harmless = alone.length - parts
  // A group with links of its own fails as one too.
  const what = set ? `${number(all.length)} ${set.label.toLowerCase()}` : failedThings(atlas, all)
  const stuck = shown.some((r) => r.deadlock)
  const cold = coldStart(input)
  const guess = guesses(atlas, input)
  // The first question after the list: is it another one for a full day? A large model needs too much time for it.
  const first = (list: typeof all) => list.slice(0, 3).map((r) => r.id)
  const brief =
    input.on('hours') || atlas.leaves.length > 400 || shown.length < 3
      ? undefined
      : first(rankAll(atlas, { ...setup(input), hours: longer, by, ...(set && { of: set.id }) }))
  const names = (ids: string[]) => listed(ids.map((id) => line(all.find((r) => r.id === id)!.name)))
  const again =
    brief &&
    (first(all).every((id) => brief.includes(id))
      ? `With ${longer} hours in place of ${number(hours)}, the worst three are the same capabilities.`
      : `With ${longer} hours in place of ${number(hours)}, the worst three are ${names(brief)}. Use --hours for another time.`)
  // What the worst failure does, so that nobody has to ask for it.
  const failures = shown.slice(0, 3).map(({ id }) =>
    simulateFailure(atlas, {
      ...setup(input),
      fail: { id: set ? `${set.id}/${id.replace(`${set.id}/`, '')}` : id, hours },
    }),
  )
  const worst = failures[0]?.findings.slice(0, 3) ?? []
  const loops = failures.some((f) => f.deadlocks.length)
  return {
    text: [
      `Each of ${what} stops for ${h(hours)}. The worst by ${by === 'hours' ? 'the hours down in all' : by === 'loss' ? 'loss (hours down times importance)' : by === 'others' ? 'the number that stops too' : 'the number that is down too long'}:`,
      `id | name | others that stop | down too long | hours down in all${stuck ? ' | in a loop' : ''}`,
      ...shown.map((r) =>
        [
          r.id,
          line(r.name),
          r.others,
          r.breaches,
          number(r.hours),
          ...(stuck ? [r.deadlock ? 'yes' : ''] : []),
        ].join(' | '),
      ),
      `${number(harmless)} of ${number(all.length)} stop nothing else.` +
        (parts ? ` The links of ${number(parts)} more stand above them.` : ''),
      ...(again ? [again] : []),
      ...(loops
        ? [
            cold === undefined
              ? 'Nobody helps a loop here (capabilities that need each other), so it cannot start again.'
              : `People start a loop by hand after ${h(cold)}: --cold-start HOURS, or never.`,
          ]
        : []),
      ...(worst.length ? ['The first one in words:', ...worst.map((f) => '- ' + line(f.text))] : []),
      ...(guess.length ? [`Doubt: ${guess.join('; ')}.`] : []),
      ...readAs(source),
    ].join('\n'),
    data: {
      hours,
      by,
      of: set?.id ?? 'capabilities',
      total: all.length,
      harmless,
      worst: shown,
      guesses: guess,
    },
    next: shown.length
      ? [
          run(
            'simulate',
            ...words,
            '--fail',
            set ? `${set.id}/${shown[0].id.replace(`${set.id}/`, '')}` : shown[0].id,
            '--hours',
            String(hours),
          ),
        ]
      : [],
  }
}

export async function compare(input: Input): Promise<Result> {
  const [before, after] = input.args
  const [old, now] = await Promise.all([before, after].map((file) => open({ ...input, args: [file] })))
  const changes = compareTrees(old.atlas.full, now.atlas.full)
  const kinds = ['added', 'removed', 'moved', 'renamed'] as const
  const most = input.number('limit') ?? 15
  // The cost, the maturity and the owner of a capability that came or went.
  const facts = ({ atlas }: Source, id: string) => {
    const n = atlas.find(id)
    if (!n) return ''
    const values = [...atlas.measures.values()].flatMap((m) => {
      const v = ['cost', 'maturity'].includes(m.role ?? '') ? atlas.number(m, n) : undefined
      return v === undefined ? [] : [`${line(m.label)} ${number(v)}`]
    })
    const owners = [...atlas.sets.values()]
      .filter((s) => s.role === 'units')
      .flatMap((s) => {
        const names = s.items.filter((i) => i.nodes.includes(n)).map((i) => i.name)
        return names.length ? [`${line(s.label)} ${line(names.join(', '))}`] : []
      })
    const all = [...values, ...owners]
    return all.length ? ` (${all.join(', ')})` : ''
  }
  const describe = (c: (typeof changes)[number]) =>
    `${line(c.name)} \`${c.id}\`` +
    (c.kind === 'added' ? facts(now, c.id) : c.kind === 'removed' ? facts(old, c.id) : '') +
    (c.kind === 'renamed'
      ? `, before: ${line(c.before!)}`
      : c.kind === 'moved'
        ? ` from ${line(c.from ?? 'the top level')} to ${line(c.to ?? 'the top level')}`
        : '')
  const values = compareValues(old.atlas.full, now.atlas.full)
  const changed = values.filter((v) => v.status === 'changed')
  // The picture of the changes, as `draw` makes it.
  const newer = input.on('out')
    ? await open({
        ...input,
        args: [after],
        text: (key) => (key === 'baseline' ? before : input.text(key)),
      })
    : undefined
  const picture = newer && {
    ...(await drawFrom(newer, {
      ...input,
      list: (key) => (key === 'view' ? ['redline'] : key === 'set' || key === 'by' ? [] : input.list(key)),
    })),
  }
  const alike =
    now.atlas.nodes.filter((n) => old.atlas.find(n.id)).length /
    Math.max(1, Math.min(old.atlas.nodes.length, now.atlas.nodes.length))
  return {
    text: [
      (isDeep(now.atlas)
        ? `${many(old.atlas.total, 'capability', 'capabilities')} before, ${number(now.atlas.total)} now, on all levels. `
        : `${many(old.atlas.leaves.length, 'capability', 'capabilities')} before, ${number(now.atlas.leaves.length)} now` +
          `${old.atlas.total > old.atlas.leaves.length ? ` (${number(old.atlas.total)} and ${number(now.atlas.total)} names with the domains and groups)` : ''}. `) +
        `${changes.length ? kinds.map((k) => `${number(changes.filter((c) => c.kind === k).length)} ${k}`).join(', ') : `No changes in the tree${values.length ? '' : ' or in the values'}`}.`,
      ...(alike < 0.5
        ? [
            'Look out: less than half of the ids are the same. Without the same ids, a capability looks removed and added.',
          ]
        : []),
      ...kinds.flatMap((k) => {
        const list = changes.filter((c) => c.kind === k)
        return list.length
          ? [
              '',
              `## ${k[0].toUpperCase() + k.slice(1)}: ${number(list.length)}`,
              ...list.slice(0, most).map((c) => '- ' + describe(c)),
              ...(list.length > most ? [`… and ${number(list.length - most)} more. Use --limit.`] : []),
            ]
          : []
      }),
      ...(values.length
        ? [
            '',
            '## Values',
            ...changed.map((v) => '- ' + valueLine(v)),
            ...(['new', 'gone'] as const).flatMap((status) => {
              const list = values.filter((v) => v.status === status).map((v) => v.label)
              return list.length ? [`- ${status === 'new' ? 'New' : 'Gone'}: ${some(list, 12)}`] : []
            }),
          ]
        : []),
      ...(picture ? ['', ...made(picture)] : []),
    ].join('\n'),
    data: {
      before: old.atlas.total,
      after: now.atlas.total,
      changes: changes.slice(0, most * kinds.length),
      total: changes.length,
      values: values.map(({ steps, ...v }) => ({
        ...v,
        ...(steps.length && {
          changed: steps.length,
          ids: steps.slice(0, most).map((s) => s.id),
          steps: steps.slice(0, most),
        }),
      })),
      ...(picture && { files: picture.data.files }),
    },
    next:
      !picture && (changes.length || changed.length)
        ? [run('compare', before, ...now.words, '--out', 'changes.html')]
        : [],
    exit: input.on('strict') && (changes.length || values.length) ? exits.no : exits.done,
  }
}
