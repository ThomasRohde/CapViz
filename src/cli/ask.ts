import { compare as compareTrees, rank as rankAll, simulate as simulateFailure } from '../capviz.js'
import type { Atlas, CapabilityNode, Failure, Measure, RankOptions, SimulateOptions } from '../capviz.js'
import type { Input } from './args.js'
import { capability, open, setOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, line, many, near, number, listed, plain, run, some } from './kit.js'
import type { Result } from './kit.js'

const h = (v: number) => `${number(v)} h`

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

/** The options that a simulation and a ranking have in common. */
const setup = (input: Input): Omit<SimulateOptions, 'fail'> => ({
  until: input.number('until'),
  coldStart: input.number('cold-start'),
  delay: input.number('delay'),
  restart: timeOf(input.text('restart')),
  tolerance: timeOf(input.text('tolerance')),
})

/** What the model does not say, so that nobody takes a guess for a fact. */
function guesses(atlas: Atlas, input: Input): string[] {
  const links = atlas.full.links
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
  if (!atlas.full.links.length) throw noLinks(source)
  const [at, hours] = [input.number('at'), input.number('hours')]
  const targets = input.list('fail').map((w) => target(source, w))
  const result = simulateFailure(atlas, {
    ...setup(input),
    fail: targets.map((t): Failure => ({ id: t.id, at, hours })),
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
        `# ${line(f.name)} stops ${f.at ? `at hour ${number(f.at)} ` : ''}` +
        (f.at + f.hours >= result.until ? 'and does not come back' : `for ${h(f.hours)}`),
    ),
    ...result.findings.map((f) => '- ' + line(f.text)),
    ...(guess.length ? [`- Doubt: ${guess.join('; ')}.`] : []),
  ]
  if (others.length)
    text.push(
      '',
      `Stops too (${number(others.length)}): id | name | from | works again | hours down | tolerance | because of`,
      ...others.slice(0, most).map((o) => {
        const [first] = o.stops
        const back = o.stops[o.stops.length - 1].to
        const limit =
          o.tolerance === undefined ? '' : h(o.tolerance) + (late.has(o.id) ? ' (too long)' : '')
        return [
          o.id,
          line(o.name),
          h(first.from),
          back === undefined ? 'no' : h(back),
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
        result.saved.map((s) => `${s.name} (${h(s.left)} left)`),
        8,
      )}.`,
    )
  const [first] = targets
  const cold = input.number('cold-start')
  const picture = [
    '--view',
    'outage',
    '--set',
    first.item ? `system=${first.id}` : `capability=${first.id}`,
    ...(hours === undefined ? [] : ['--set', `hours=${hours}`]),
    // The view helps a loop after 4 hours, if nothing else is said. The picture must have the same answer as the text.
    ...(result.deadlocks.length ? ['--set', `help=${cold ?? ''}`] : []),
  ]
  const { at: _, path: __, ...data } = result
  return {
    text: text.join('\n'),
    data: {
      ...data,
      outages: result.outages.slice(0, Math.max(most, own.size)),
      events: undefined,
      stops: result.outages.length,
      guesses: guess,
    },
    next: [
      ...(result.deadlocks.some((d) => d.broken === undefined) && cold === undefined
        ? [
            run(
              'simulate',
              ...words,
              ...targets.flatMap((t) => ['--fail', t.id]),
              ...(hours === undefined ? [] : ['--hours', String(hours)]),
              '--cold-start',
              '4',
            ),
          ]
        : []),
      ...(targets.length === 1 ? [run('draw', ...words, ...picture, '--out', 'outage.html')] : []),
    ],
  }
}

export async function rank(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  if (!atlas.full.links.length) throw noLinks(source)
  const of = input.text('of')
  const set = of === undefined || of === 'capabilities' ? undefined : setOf(atlas, of)
  if (of !== undefined && of !== 'capabilities' && !set)
    throw new Fail(
      'unknown-set',
      `The model has no list ${of}. It has: ${listed(['capabilities', ...atlas.sets.keys()])}.`,
      [run('inspect', ...words)],
      exits.data,
    )
  const hours = input.number('hours') ?? 24
  const by = (input.text('by') ?? 'loss') as RankOptions['by']
  const all = rankAll(atlas, { ...setup(input), hours, by, ...(set && { of: set.id }) })
  const shown = all.slice(0, input.number('limit') ?? 10)
  const harmless = all.filter((r) => !r.others).length
  const guess = guesses(atlas, input)
  return {
    text: [
      `Each of ${number(all.length)} ${set ? set.label.toLowerCase() : 'capabilities'} stops for ${h(hours)}. The worst by ${by === 'loss' ? 'loss (hours down times the importance)' : by === 'others' ? 'the number that stops too' : 'the number that is down too long'}:`,
      'id | name | others that stop | down too long | hours down, all together | a loop that cannot start',
      ...shown.map((r) =>
        [r.id, line(r.name), r.others, r.breaches, number(r.hours), r.deadlock ? 'yes' : ''].join(' | '),
      ),
      `${number(harmless)} of ${number(all.length)} stop nothing else.`,
      ...(guess.length ? [`Doubt: ${guess.join('; ')}.`] : []),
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
  const describe = (c: (typeof changes)[number]) =>
    `${line(c.name)} \`${c.id}\`` +
    (c.kind === 'renamed'
      ? `, before: ${line(c.before!)}`
      : c.kind === 'moved'
        ? ` from ${line(c.from ?? 'the top level')} to ${line(c.to ?? 'the top level')}`
        : '')
  // A value that both versions have, and that is not the same.
  const pairs = now.atlas.nodes.flatMap((n): [CapabilityNode, CapabilityNode][] => {
    const o = old.atlas.find(n.id)
    return o && !n.implicit ? [[o, n]] : []
  })
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  const total = (atlas: Atlas, m: Measure) => {
    const v = atlas.leaves.map((l) => atlas.number(m, l)).filter((x) => x !== undefined)
    const sum = v.reduce((a, b) => a + b, 0)
    return v.length ? Math.round((m.aggregate === 'sum' ? sum : sum / v.length) * 100) / 100 : undefined
  }
  interface Changed {
    column: string
    label: string
    status: 'new' | 'gone' | 'changed'
    changed?: number
    how?: 'sum' | 'mean'
    before?: number
    after?: number
    ids?: string[]
  }
  // A sheet has the label of a column where JSON has its key.
  const byLabel = new Map([...old.atlas.measures.values()].map((m) => [plain(m.label), m]))
  const earlier = (m: Measure) => old.atlas.measures.get(m.id) ?? byLabel.get(plain(m.label))
  const values = [...now.atlas.measures.values()].flatMap((m): Changed[] => {
    const was = earlier(m)
    if (!was) return [{ column: m.id, label: m.label, status: 'new' }]
    const changed = pairs.filter(([o, n]) => !same(o.data[was.id], n.data[m.id]))
    if (!changed.length) return []
    const number = m.type === 'number' && was.type === 'number'
    return [
      {
        column: m.id,
        label: m.label,
        status: 'changed',
        changed: changed.length,
        ...(number && {
          how: m.aggregate === 'sum' ? 'sum' : 'mean',
          before: total(old.atlas, was),
          after: total(now.atlas, m),
        }),
        ids: changed.slice(0, most).map(([, n]) => n.id),
      },
    ]
  })
  const kept = new Set([...now.atlas.measures.values()].map((m) => earlier(m)?.id))
  for (const m of old.atlas.measures.values())
    if (!kept.has(m.id)) values.push({ column: m.id, label: m.label, status: 'gone' })
  const alike = pairs.length / Math.max(1, Math.min(old.atlas.nodes.length, now.atlas.nodes.length))
  return {
    text: [
      `${number(old.atlas.total)} names before, ${number(now.atlas.total)} now. ` +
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
            ...values
              .filter((v) => v.status === 'changed')
              .map(
                (v) =>
                  `- ${v.label}: ${many(v.changed!, 'change')}` +
                  (v.before !== undefined && v.after !== undefined
                    ? `. The ${v.how} goes from ${number(v.before)} to ${number(v.after)}`
                    : ''),
              ),
            ...(['new', 'gone'] as const).flatMap((status) => {
              const list = values.filter((v) => v.status === status).map((v) => v.label)
              return list.length ? [`- ${status === 'new' ? 'New' : 'Gone'}: ${some(list, 12)}`] : []
            }),
          ]
        : []),
    ].join('\n'),
    data: {
      before: old.atlas.total,
      after: now.atlas.total,
      changes: changes.slice(0, most * kinds.length),
      total: changes.length,
      values,
    },
    next: changes.length
      ? [run('draw', ...now.words, '--baseline', before, '--view', 'redline', '--out', 'changes.html')]
      : [],
    exit: input.on('strict') && (changes.length || values.length) ? exits.no : exits.done,
  }
}
