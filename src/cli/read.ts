import { basename } from 'node:path'
import { overview } from '../capviz.js'
import { insideText, isDeep, levelName, modelCount, shareOf, shownCount } from '../model/count.js'
import type { Atlas, CapabilityNode, Measure } from '../capviz.js'
import type { Input } from './args.js'
import { capability, columnsOf, measureOf, nearest, open, setOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, line, listed, many, meant, number, percent, plain, run, some } from './kit.js'
import type { Result } from './kit.js'
import { contents, levelOption, readAs } from './shape.js'

const tick = (id: string) => '`' + id + '`'
/** A line at the end of a list that is not complete, with the way to the rest. */
const rest = (left: number, how: string) => (left > 0 ? [`… and ${number(left)} more. ${how}`] : [])

/** Is this column a level that CapViz did not see? Then each domain has one value, and some domains share it. */
function isAbove(atlas: Atlas, id: string) {
  const { domains } = atlas
  const own = domains.map((d) => new Set(d.leaves.map((l) => atlas.value(id, l))))
  const all = new Set(own.map(([v]) => v))
  return own.every((s) => s.size === 1) && all.size > 1 && all.size < domains.length
}

export async function inspect(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, kind, sheet, sheets, notes, words, beside } = source
  const { levels, domains, leaves } = atlas
  const columns = contents(atlas)
  const all = overview(atlas)
  const ready = all.filter((s) => s.ready)
  const flat = levels.length < 2 && domains.length > 5 && !atlas.root
  const what = {
    workbook: 'Excel workbook',
    archimate: 'ArchiMate file',
    json: 'JSON',
    table: 'text with rows',
  }
  const text = [
    `# ${line(atlas.name)}`,
    `${what[kind]}${sheet ? `, sheet ${sheet}` : ''}. ${modelCount(atlas)}` +
      (levels.length > 1 && !isDeep(atlas)
        ? `, so ${many(atlas.total, 'name')} on ${many(levels.length, 'level')}`
        : '') +
      '.' +
      (levels.length > 1 ? ` Visible at level 1, 2 …: ${levels.map(number).join(', ')}.` : ''),
    `${atlas.topLevel === 'part' ? 'Parts' : 'Domains'}: ${some(domains.map((d) => line(d.name)))}.`,
    ...(atlas.root
      ? [
          `All of them are below ${line(atlas.root.name)}, the one capability at the top. CapViz shows what is inside it.`,
        ]
      : []),
    ...(flat
      ? ['Look out: each name is a domain. CapViz found no tree. Give the columns with --tree.']
      : []),
    ...(sheets.length > 1 ? [`Other sheets: ${listed(sheets.filter((s) => s !== sheet))}.`] : []),
    ...(atlas.source && ![atlas.name, words[0], basename(words[0])].includes(atlas.source)
      ? [`Source: ${line(atlas.source)}`]
      : []),
    ...(beside.length ? [line(`Text in the workbook: ${beside.join('; ')}.`)] : []),
    '',
    `## What the model has: ${columns.length || 'only names'}`,
    ...columns.map((c) => '- ' + line(c.text)),
    '',
    notes.length ? `## Faults and choices: ${notes.length}` : 'No faults in the data.',
    ...notes.slice(0, input.number('limit') ?? 10).map((n) => '- ' + line(n)),
    ...rest(notes.length - (input.number('limit') ?? 10), 'Use --limit to see them.'),
    '',
    `${ready.length} of ${all.length} views have their data.`,
  ]
  const above = columns.filter((c) => c.kind === 'category' && !c.role && isAbove(atlas, c.id))
  const free = columns.filter(
    (c) => ['number', 'category'].includes(c.kind) && !c.role && !above.includes(c),
  )
  text.push(
    ...above.map(
      (c) =>
        `Look out: all capabilities of one domain have the same ${line(c.label)}. If it is the level above the domains, ` +
        'give all levels with --tree, from the top down.',
    ),
    ...(free.length
      ? [
          `No role: ${some(free.map((c) => c.label))}. If one is a cost, a maturity, an owner or a system, tell it with ` +
            '--role, such as --role units=Team.',
        ]
      : []),
  )
  return {
    text: text.join('\n'),
    data: {
      name: atlas.name,
      kind,
      sheet,
      sheets,
      names: atlas.total,
      capabilities: leaves.length,
      levels,
      domains: domains.map((d) => ({ id: d.id, name: d.name, inside: atlas.size(d) })),
      columns: columns.map(({ text: _, ...c }) => c),
      notes,
      views: ready.map((s) => s.view),
    },
    next: [
      run('views', ...words),
      run('views', ...words, '--ask', 'the question of the user'),
      ...(free.length ? [run('help', 'roles')] : []),
    ],
    exit: input.on('strict') && notes.length ? exits.no : exits.done,
  }
}

export async function tree(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const most = input.number('limit') ?? 80
  const fits = atlas.levels.filter(
    (_, i) => atlas.with({ ...atlas.options, level: i + 1 }).nodes.length <= most,
  )
  const depth = Math.min(input.number('depth') ?? Math.max(1, fits.length), atlas.levels.length)
  const part = atlas.with({ ...atlas.options, level: depth })
  const shown = part.nodes.slice(0, most)
  const lines = shown.map((n) => {
    const below = part.below(n)
    return `${'  '.repeat(n.depth - 1)}- ${line(n.name)} ${tick(n.id)}${below ? ` (${number(below)} inside)` : ''}`
  })
  const hidden = shown.find((n) => part.below(n))
  return {
    text: [
      `${line(atlas.name)}: ${many(shown.length, 'name')} of ${number(atlas.total)}, level ${depth} of ${atlas.levels.length}.`,
      ...lines,
      ...rest(part.nodes.length - shown.length, 'Use --limit, or --focus with an id.'),
    ].join('\n'),
    data: {
      name: atlas.name,
      total: atlas.total,
      depth,
      levels: atlas.levels,
      nodes: shown.map((n) => ({
        id: n.id,
        name: n.name,
        level: n.depth,
        parent: n.parent?.id,
        inside: atlas.size(n),
      })),
    },
    next: hidden ? [run('tree', ...withoutFocus(words), '--focus', hidden.id)] : [],
  }
}

/** The words that open the full model, for a command with another focus. */
const withoutFocus = (words: readonly string[]) =>
  words.includes('--focus') ? words.slice(0, words.indexOf('--focus')) : words

export async function find(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const text = input.args.slice(1).join(' ')
  const most = input.number('limit') ?? 15
  const hits = atlas.search(text, Infinity)
  const shown = hits.slice(0, most)
  // A person can also mean a system or an owner.
  const word = plain(text)
  const items = word
    ? [...atlas.sets.values()].flatMap((s) =>
        s.items
          .filter((i) => plain(i.name).includes(word) && i.nodes.length)
          .map((i) => ({
            list: s.role || s.id,
            label: s.label,
            name: i.name,
            capabilities: i.nodes.length,
          })),
      )
    : []
  const close = hits.length || items.length ? [] : nearest(atlas, text, 8)
  const inLists = items
    .slice(0, most)
    .map((i) => `- ${line(i.name)}, in ${line(i.label)}: ${shownCount(atlas, i.capabilities)}`)
  return {
    text:
      items.length && !hits.length
        ? [`"${text}" is not a capability. It is in the lists of the model:`, ...inLists].join('\n')
        : hits.length
          ? [
              `${many(hits.length, 'name')} for "${text}".`,
              ...shown.map(
                (h) =>
                  `- ${line(h.name)} ${tick(h.id)}, level ${h.level}${h.path.length ? ' in ' + h.path.map(line).join(' > ') : ''}`,
              ),
              ...rest(hits.length - shown.length, 'Use --limit, or more words.'),
              ...(items.length ? ['Also in the lists of the model:', ...inLists] : []),
            ].join('\n')
          : close.length
            ? [
                `0 names have all words of "${text}". The nearest ones:`,
                ...close.map((n) => `- ${line(n.name)} ${tick(n.id)}`),
              ].join('\n')
            : `0 names for "${text}". The search looks at names and ids, at all levels.`,
    data: {
      total: hits.length,
      ...(close.length && { nearest: close.map(({ id, name }) => ({ id, name })) }),
      hits: shown.map(({ id, name, level, path }) => ({ id, name, level, path })),
      ...(items.length && { lists: items }),
    },
    next:
      items.length && !hits.length
        ? [run('query', ...words, '--where', `${items[0].list}=${items[0].name}`)]
        : shown.length
          ? [run('show', ...insert(words, shown[0].id))]
          : close.length
            ? []
            : [run('tree', ...words)],
  }
}
/** Put a word after the name of the file, before the options. */
export const insert = (words: readonly string[], ...more: string[]) => [
  words[0],
  ...more,
  ...words.slice(1),
]

/** Months since the year 0 as a date, for the mean of some dates. */
const month = (v: number) => `${Math.floor(v / 12)}-${String((Math.floor(v) % 12) + 1).padStart(2, '0')}`

/** A value as a person reads it, without its unit. */
function valueOf(atlas: Atlas, m: Measure, node: CapabilityNode): unknown {
  const v = atlas.value(m, node)
  if (v === undefined || v === null) return undefined
  if (m.type === 'date') return typeof v === 'number' ? month(v) : String(v)
  if (typeof v === 'number') return Math.round(v * 100) / 100
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x))
  if (m.type === 'category') return m.categories.find((c) => c.value === String(v))?.label ?? String(v)
  return v
}
/** The word that the file has for a number, such as `High` for 3. */
function wordOf(m: Measure, v: unknown): unknown {
  return (
    (typeof v === 'number' &&
      m.type === 'number' &&
      m.categories.find((c) => c.value === String(v))?.label) ||
    v
  )
}
const cell = (v: unknown) =>
  v === undefined
    ? ''
    : typeof v === 'number'
      ? number2(v)
      : !Array.isArray(v)
        ? line(v)
        : v.length > 8 && v.every((x) => typeof x === 'number')
          ? `${v.length} numbers from ${number2(Math.min(...v))} to ${number2(Math.max(...v))}, the last one is ${number2(v.at(-1)!)}`
          : v.join('; ')
const number2 = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 })

interface End {
  node: CapabilityNode
  hours?: number
}
/** The other ends of the links, each one time and with its shortest delay. Many ends below level 3 become their group. */
function joined(list: readonly End[]): End[] {
  let ends = new Map<CapabilityNode, number | undefined>()
  const add = (to: typeof ends, node: CapabilityNode, hours?: number) => {
    const known = to.get(node)
    to.set(node, known === undefined || hours === undefined ? (hours ?? known) : Math.min(known, hours))
  }
  for (const { node, hours } of list) add(ends, node, hours)
  for (;;) {
    const deepest = Math.max(...[...ends.keys()].map((n) => n.depth))
    if (ends.size <= 12 || deepest <= 3) break
    const next: typeof ends = new Map()
    for (const [node, hours] of ends) add(next, node.depth === deepest ? node.parent! : node, hours)
    ends = next
  }
  return [...ends].map(([node, hours]) => ({ node, hours }))
}

/** The sum or the mean of a column, as the column asks for. */
const mean = (f: Field, nodes: readonly CapabilityNode[]) => {
  const v = nodes.map((n) => f.of(n)).filter((x) => typeof x === 'number')
  if (!v.length) return undefined
  const sum = v.reduce((a, b) => a + b, 0)
  return Math.round((f.add!.aggregate === 'sum' ? sum : sum / v.length) * 100) / 100
}

/** The owners of a part that also own capabilities in other domains, so that `our part` is not a guess. */
function elsewhere(atlas: Atlas, node: CapabilityNode): string[] {
  const inside = new Set(node.leaves)
  const units = [...atlas.sets.values()].find((s) => s.role === 'units')
  return (units?.items ?? []).flatMap((unit) => {
    const own = unit.nodes.flatMap((n) => (n.children.length ? n.leaves : [n]))
    const others = own.filter((n) => !inside.has(n))
    if (own.length === others.length || own.length - others.length < inside.size / 2 || !others.length)
      return []
    const domains = [...new Set(others.map((n) => n.domain.name))]
    return [
      `${line(unit.name)} also owns ${shownCount(atlas, others.length)} outside this part: ${some(domains.map(line), 5)}.`,
    ]
  })
}

/** A domain or a group in short: its parts with their numbers, and the capabilities that are far from the target. */
function brief(source: Source, node: CapabilityNode) {
  const { atlas } = source
  const { leaves } = node
  const has = (role: string) => measureOf(atlas, role)?.type === 'number'
  const gaps = has('maturity') && has('target')
  const fields = [
    ...['maturity', 'target'].filter(has),
    ...(gaps ? ['gap'] : []),
    ...['cost', 'people'].filter((role) => measureOf(atlas, role)?.role === role),
  ].map((word) => fieldOf(source, word))
  const parts = node.children.map((c) => ({
    id: c.id,
    name: c.name,
    capabilities: c.leaves.length || 1,
    ...Object.fromEntries(fields.map((f) => [f.key, mean(f, c.leaves.length ? c.leaves : [c])])),
  }))
  const gap = gaps ? fieldOf(source, 'gap') : undefined
  const important = has('importance') ? fieldOf(source, 'importance') : undefined
  const below = leaves
    .map((n) => ({
      id: n.id,
      name: n.name,
      gap: Number(gap?.of(n) ?? 0),
      maturity: gap && fieldOf(source, 'maturity').of(n),
      target: gap && fieldOf(source, 'target').of(n),
      ...(important && { importance: important.of(n) }),
    }))
    .filter((r) => r.gap > 0)
    .sort((a, b) => b.gap - a.gap || Number(b.importance ?? 0) - Number(a.importance ?? 0))
  const plans = [...atlas.sets.values()].find((s) => s.role === 'programmes')
  const planned = new Set(plans?.items.flatMap((i) => i.nodes.map((n) => n.id)))
  const open = plans ? below.filter((r) => !planned.has(r.id)).length : 0
  const far = below.filter((r) => r.gap >= 1).length
  const shown = parts.slice(0, 20)
  return {
    parts,
    below: below.slice(0, 8),
    text: [
      `The parts, with the values of the ${shownCount(atlas, leaves.length)} in them:`,
      [
        'id',
        'name',
        ['capabilities', levelName(atlas)].filter(Boolean).join(' '),
        ...fields.map((f) => f.title),
      ].join(' | '),
      ...shown.map((r) => Object.values(r).map(cell).join(' | ')),
      ...rest(parts.length - shown.length, 'Use tree.'),
      ...(below.length
        ? [
            `Below the target: ${number(below.length)} of ${number(leaves.length)}, and ${number(far)} by 1 or more${plans ? `. ${open === below.length ? 'None of them is in a programme' : `${number(open)} of them ${open === 1 ? 'is' : 'are'} in no programme`}` : ''}. The largest gaps:`,
            ...below
              .slice(0, 8)
              .map(
                (r) =>
                  `- ${line(r.name)} ${tick(r.id)}: ${cell(r.maturity)}, target ${cell(r.target)}${r.importance === undefined ? '' : `, importance ${cell(r.importance)}`}`,
              ),
          ]
        : []),
    ],
  }
}

export async function show(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const node = capability(atlas, input.args.slice(1).join(' '), words)
  const inside = new Set(node.leaves)
  const values = [...atlas.measures.values()].flatMap((m) => {
    const v = valueOf(atlas, m, node)
    return v === undefined
      ? []
      : [{ id: m.id, label: m.label, role: m.role || undefined, value: wordOf(m, v), unit: m.unit }]
  })
  const ends = (from: 'from' | 'to', to: 'from' | 'to') =>
    atlas.links
      .filter((l) => inside.has(l[to]) && !inside.has(l[from]))
      .map((l) => ({ node: l[from], hours: l.delay }))
  const needs = ends('from', 'to')
  const feeds = ends('to', 'from')
  const sets = [...atlas.sets.values()].flatMap((s) => {
    const items = s.items.filter((i) => i.nodes.some((n) => inside.has(n)))
    return items.length ? [{ id: s.id, label: s.label, items: items.map((i) => i.name) }] : []
  })
  const short = (list: typeof needs) =>
    joined(list).map(({ node, hours }) => ({ id: node.id, name: node.name, hours }))
  const links = (title: string, list: typeof needs) => {
    const count = new Set(list.map((l) => l.node)).size
    const ends = short(list)
    return count
      ? [
          `${title} ${number(count)}${ends.length < count ? `, which are inside these ${ends.length}` : ''}: ${some(
            ends.map(
              (l) =>
                `${line(l.name)} ${tick(l.id)}${l.hours === undefined ? '' : ` (${number(l.hours)} h)`}`,
            ),
          )}`,
        ]
      : []
  }
  const inner = node.children.length ? brief(source, node) : undefined
  const path: string[] = []
  for (let p = node.parent; p; p = p.parent) path.unshift(p.name)
  return {
    text: [
      `# ${line(node.name)} ${tick(node.id)}`,
      `Level ${node.depth}${path.length ? ' in ' + path.map(line).join(' > ') : ''}.` +
        (node.children.length ? ` It has ${insideText(atlas, node)}. The values are combined.` : ''),
      ...(node.description ? [line(node.description)] : []),
      ...(inner?.text ?? []),
      ...(inner ? ['All values:'] : []),
      ...values.map(
        (v) =>
          `- ${v.label}: ${cell(v.value)}${v.unit ? (v.unit === '%' ? '%' : ' ' + (v.value === 1 ? v.unit.replace(/^(hour|day|point|week|month|year)s$/, '$1') : v.unit)) : ''}`,
      ),
      ...links('Needs', needs),
      ...links('Supplies', feeds),
      ...sets.map((s) => `${s.label}: ${some(s.items)}`),
      ...(inner && node.depth === 1 ? elsewhere(atlas, node) : []),
    ].join('\n'),
    data: {
      id: node.id,
      name: node.name,
      description: node.description,
      level: node.depth,
      path,
      children: node.children.map((c) => ({ id: c.id, name: c.name })),
      ...(inner && { parts: inner.parts, below: inner.below }),
      values,
      needs: short(needs),
      supplies: short(feeds),
      sets,
    },
    next: [
      ...(inner?.below.length
        ? [
            run('query', ...words, '--focus', node.id, '--where', 'gap>0', '--sort', '-gap'),
            run('draw', ...words, '--focus', node.id, '--view', 'iris', '--level', 'all'),
          ]
        : []),
      ...(feeds.length ? [run('simulate', ...insertOption(words, '--fail', node.id), '--hours', '8')] : []),
      ...(atlas.links.length && !inner
        ? [run('draw', ...words, '--view', 'compass', '--set', `capability=${node.leaves[0].id}`)]
        : []),
    ],
  }
}
export const insertOption = (words: readonly string[], key: string, value: string) => [...words, key, value]

interface Field {
  key: string
  title: string
  /** `sum` and `mean` give a line below the rows, and a value for each group. */
  add?: Pick<Measure, 'label' | 'aggregate'>
  of: (node: CapabilityNode) => unknown
  /** The value as the file has it, when a number stands for a word. */
  said?: (v: unknown) => unknown
  /** The number of a word. */
  read?: (word: string) => number | undefined
  /** The words with their numbers. */
  steps?: readonly { value: string; label: string }[]
}

/** One column of a query: a fact about the tree, an attribute, a set or the gap to the target. */
function fieldOf(source: Source, word: string): Field {
  const { atlas, words } = source
  const facts: Record<string, Field['of']> = {
    id: (n) => n.id,
    name: (n) => n.name,
    level: (n) => n.depth,
    domain: (n) => n.domain.name,
    parent: (n) => n.parent?.name,
    needs: (n) => atlas.links.filter((l) => l.to === n).length,
    supplies: (n) => atlas.links.filter((l) => l.from === n).length,
  }
  if (Object.hasOwn(facts, word)) return { key: word, title: word, of: facts[word] }
  const m = measureOf(atlas, word)
  if (m)
    return {
      key: m.id,
      title: m.label + (m.unit ? ` (${m.unit})` : ''),
      ...(m.type === 'number' && { add: m }),
      ...(m.type === 'number' &&
        m.categories.length && {
          steps: m.categories,
          said: (v: unknown) => wordOf(m, v),
          read: (w: string) => {
            const found = m.categories.find((c) => plain(c.label) === plain(w))
            return found && Number(found.value)
          },
        }),
      of: (n) => valueOf(atlas, m, n),
    }
  const s = setOf(atlas, word)
  if (s)
    return {
      key: s.id,
      title: s.label,
      of: (n) => {
        const items = s.items.filter((i) => i.nodes.includes(n)).map((i) => i.name)
        return items.length ? items : undefined
      },
    }
  const [now, target] = [measureOf(atlas, 'maturity'), measureOf(atlas, 'target')]
  if (/^(gap|target\s*-\s*maturity)$/i.test(word)) {
    if (!now || !target)
      throw new Fail(
        'unknown-column',
        `gap is the target minus the maturity, and the model has no ${now ? 'target' : 'maturity'}. If a column holds it, name it with --role "${now ? 'target' : 'maturity'}=NAME OF THE COLUMN"`,
        [run('inspect', ...words)],
        exits.data,
      )
    return {
      key: 'gap',
      title: `gap (${target.label} - ${now.label})`,
      add: { label: 'Gap', aggregate: 'mean' },
      of: (n) => {
        const [a, b] = [atlas.number(now, n), atlas.number(target, n)]
        return a === undefined || b === undefined ? undefined : Math.round((b - a) * 100) / 100
      },
    }
  }
  throw new Fail(
    'unknown-column',
    `There is no column ${word}.${meant(word, [...Object.keys(facts), 'gap', ...columnsOf(atlas)], 40)}`,
    [run('inspect', ...words)],
    exits.data,
  )
}

/** The values of a column in some words, for a person who asked for a value that is not there. */
function valuesOf(atlas: Atlas, field: Field): string {
  const all = atlas.leaves.flatMap((n) => [field.of(n)].flat()).filter((v) => v !== undefined)
  const numbers = all.filter((v) => typeof v === 'number')
  if (!all.length) return 'no values'
  if (field.said)
    return some(
      [...new Set(all)].sort().map((v) => line(field.said!(v))),
      10,
    )
  if (numbers.length === all.length)
    return `${number2(Math.min(...numbers))} to ${number2(Math.max(...numbers))}`
  return some([...new Set(all.map((v) => line(v)))].sort(), 10)
}

interface Test {
  field: Field
  fits: (node: CapabilityNode) => boolean
}
/** A test such as `maturity<3`, `owner=Finance` or `cost!=`. */
function testOf(source: Source, text: string): Test {
  const [, name, sign, said] = /^(.+?)\s*(<=|>=|!=|=|<|>|~)\s*(.*)$/.exec(text) ?? []
  // `owner='Finance'` and `owner=''` are the same as without the quotes, and `(none)` is how an answer writes no value.
  let wish = said?.replace(/^(['"])(.*)\1$/, '$2').replace(/^\(none\)$/, '')
  if (!name)
    throw new Fail(
      'wrong-value',
      `--where needs a column, a sign and a value, such as "maturity<3". The signs are = != < <= > >= ~. It is ${text}`,
      [run('help', 'query')],
    )
  const field = fieldOf(source, name)
  // `Risk=High` and `Risk=3` are the same, and so are `Risk>=Medium` and `Risk>=2`.
  wish = String((sign !== '~' && field.read?.(wish)) || wish)
  const w = plain(wish)
  if (sign === '=' || sign === '!=' || sign === '~') {
    const same = (v: unknown) =>
      typeof v === 'number' && wish.trim() !== '' && Number.isFinite(Number(wish))
        ? v === Number(wish)
        : sign === '~'
          ? plain(String(field.said?.(v) ?? v)).includes(w)
          : plain(String(v)) === w
    const fits = (n: CapabilityNode) => {
      const v = field.of(n)
      const yes = !wish ? v === undefined : v !== undefined && [v].flat().some(same)
      return sign === '!=' ? !yes : yes
    }
    return { field, fits }
  }
  const date = /^\d{4}(-\d\d){0,2}$/.test(wish) && !Number.isInteger(field.of(source.atlas.leaves[0]))
  if (!date && !(wish && Number.isFinite(Number(wish))))
    throw new Fail('wrong-value', `The sign ${sign} needs a number or a date, and not "${wish}"`, [
      run('help', 'query'),
    ])
  const type = date ? 'string' : 'number'
  // A column with words such as High and Low would give no capability, and that is not the answer.
  if (!source.atlas.leaves.some((n) => typeof field.of(n) === type))
    throw new Fail(
      'wrong-value',
      `${field.title} has no ${date ? 'dates' : 'numbers'}, so ${sign} does not work. It has: ${valuesOf(source.atlas, field)}. Use = or ~`,
      [run('help', 'query')],
      exits.data,
    )
  const fitsValue = (v: unknown) => {
    if (typeof v !== type) return false
    // The first of June is not after 2026-06, so only the same number of letters counts.
    const [a, b] = date ? [(v as string).slice(0, wish.length), wish] : [v as number, Number(wish)]
    return sign === '<' ? a < b : sign === '<=' ? a <= b : sign === '>' ? a > b : a >= b
  }
  if (field.steps && !field.steps.some((s) => fitsValue(Number(s.value))))
    throw new Fail(
      'wrong-value',
      `${field.title} has words, and CapViz reads them as numbers: ${listed(field.steps.map((s) => `${s.label} is ${s.value}`))}. No word is ${sign} ${wish}`,
      [run('help', 'query')],
      exits.data,
    )
  return { field, fits: (n) => fitsValue(field.of(n)) }
}

export async function query(input: Input): Promise<Result> {
  const whole = await open(input)
  const level = input.number('level')
  const source: Source = {
    ...whole,
    atlas: level === undefined ? whole.atlas : whole.atlas.with({ ...whole.atlas.options, level }),
  }
  const { atlas, words } = source
  const tests = input
    .list('where')
    .flatMap((w) => {
      // `gap>=1 and importance>=4` is two tests. A name can have the word too, such as `units=Risk and control`.
      const parts = w.split(/\s+(?:and|&&)\s+/i)
      return parts.every((p) => /[<>=~]/.test(p)) ? parts : [w]
    })
    .map((w) => testOf(source, w))
  const found = atlas.leaves.filter((n) => tests.every((t) => t.fits(n)))
  // A list that is a little longer than the limit is complete, so that nobody asks for the last rows.
  const usualLimit = (rows: number) => input.number('limit') ?? (rows <= 40 ? 40 : 25)
  const sorts = input.list('sort').map((w) => ({ down: w.startsWith('-'), wish: w.replace(/^-/, '') }))
  const by = input.text('by')
  const wanted = input.list('select')
  const usual = ['cost', 'maturity', 'target'].filter((r) => measureOf(atlas, r))
  const names = wanted.length ? wanted : usual
  // A row shows what it was chosen and sorted by.
  const same = (a: string, b: string) => fieldOf(source, a).key === fieldOf(source, b).key
  if (!wanted.length && !by)
    for (const w of [...tests.map((t) => t.field.key), ...sorts.map((s) => s.wish)])
      if (!['id', 'name'].includes(w) && !names.some((n) => same(n, w))) names.push(w)
  // Rows of a group have no other values, so the sort needs its column there.
  if (by)
    for (const { wish } of sorts)
      if (!['name', 'capabilities'].includes(wish) && !names.some((n) => same(n, wish))) names.push(wish)
  const fields = names.map((c) => fieldOf(source, c))

  interface Row {
    [key: string]: unknown
  }
  let heads: string[]
  let rows: Row[]
  let shared = 0
  if (by) {
    const group = fieldOf(source, by)
    const groups = new Map<string, CapabilityNode[]>()
    for (const n of found)
      for (const v of [group.of(n) ?? '(none)'].flat().map((v) => cell(group.said?.(v) ?? v)))
        groups.set(v, [...(groups.get(v) ?? []), n])
    shared = found.filter((n) => [group.of(n)].flat().length > 1).length
    const add = fields.filter((f) => f.add)
    heads = [
      group.title,
      'capabilities',
      ...add.map((f) => f.title + (f.add!.aggregate === 'sum' ? '' : ', mean')),
    ]
    rows = [...groups].map(([name, nodes]) => ({
      name,
      capabilities: nodes.length,
      ...Object.fromEntries(add.map((f) => [f.key, mean(f, nodes)])),
    }))
  } else {
    const own = fields.filter((f) => f.key !== 'id' && f.key !== 'name')
    heads = ['id', 'name', ...own.map((f) => f.title)]
    const order = [...own, ...sorts.map((s) => fieldOf(source, s.wish))]
    rows = found.map((n) => ({
      id: n.id,
      name: n.name,
      ...Object.fromEntries(order.map((f) => [f.key, f.of(n)])),
    }))
  }
  const width = heads.length
  const orders = sorts.map(({ wish, down }) => {
    const key = by && ['name', 'capabilities'].includes(wish) ? wish : fieldOf(source, wish).key
    const rank = (r: Row) => (Array.isArray(r[key]) ? String(r[key]) : r[key])
    return (x: Row, y: Row) => {
      const [a, b] = [rank(x), rank(y)]
      // A row without a value comes last in both directions.
      if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1
      const less =
        typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'en')
      return down ? -less : less
    }
  })
  rows.sort((x, y) => orders.reduce((found, order) => found || order(x, y), 0))
  // The sort needs the numbers, and a person reads the words.
  const worded = fields.filter((f) => f.said && !by)
  const shown = rows
    .slice(0, usualLimit(rows.length))
    .map((r) => ({ ...r, ...Object.fromEntries(worded.map((f) => [f.key, f.said!(r[f.key])])) }))
  const sums = fields.flatMap((f) => {
    if (!f.add) return []
    const [own, all] = [mean(f, found), mean(f, atlas.leaves)]
    if (own === undefined || all === undefined) return []
    const sum = f.add.aggregate === 'sum'
    return [{ column: f.key, label: f.add.label, how: sum ? 'sum' : 'mean', found: own, all }]
  })
  return {
    text: [
      shareOf(atlas, found.length) +
        levelOption(atlas) +
        (by ? `, in ${many(rows.length, 'group')}` : '') +
        '.',
      ...(rows.length
        ? [heads.join(' | '), ...shown.map((r) => Object.values(r).slice(0, width).map(cell).join(' | '))]
        : []),
      ...rest(rows.length - shown.length, 'Use --limit.'),
      ...(shared
        ? [
            `${many(shared, 'capability is', 'capabilities are')} in more than one group, and count in each of them. So the groups together are more than the total below.`,
          ]
        : []),
      ...(found.length
        ? sums.map((s) =>
            s.how === 'sum'
              ? `${s.label}: ${number2(s.found)} of ${number2(s.all)} in total (${percent(s.all ? s.found / s.all : 0)})`
              : `${s.label}: ${number2(s.found)} is the mean here, and ${number2(s.all)} of all ${number(atlas.leaves.length)}${atlas.options.focus === undefined ? '' : ` in ${line(atlas.name)}`}`,
          )
        : tests.map((t) => `${t.field.title} has: ${valuesOf(atlas, t.field)}`)),
      ...readAs(whole),
    ].join('\n'),
    data: {
      found: found.length,
      of: atlas.leaves.length,
      rows: shown,
      more: rows.length - shown.length,
      sums,
    },
    next: rows.length && !by ? [run('show', ...insert(words, String(rows[0].id)))] : [],
  }
}
