import { overview } from '../capviz.js'
import type { Atlas, CapabilityNode, Measure } from '../capviz.js'
import type { Input } from './args.js'
import { capability, columnsOf, measureOf, open, setOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, line, listed, many, meant, number, percent, plain, run, some } from './kit.js'
import type { Result } from './kit.js'
import { contents } from './shape.js'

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
  const { atlas, kind, sheet, sheets, notes, words } = source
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
    `${what[kind]}${sheet ? `, sheet ${sheet}` : ''}. ${many(atlas.total, 'name')} in ${many(domains.length, atlas.topLevel)} ` +
      `and ${many(levels.length, 'level')}. ${number(leaves.length)} are capabilities at the end of a branch.` +
      (levels.length > 1 ? ` Visible with 1, 2 … levels: ${levels.map(number).join(', ')}.` : ''),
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
    next: [run('views', ...words), run('tree', ...words), ...(free.length ? [run('help', 'roles')] : [])],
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
  return {
    text: hits.length
      ? [
          `${many(hits.length, 'capability', 'capabilities')} for "${text}".`,
          ...shown.map(
            (h) =>
              `- ${line(h.name)} ${tick(h.id)}, level ${h.level}${h.path.length ? ' in ' + h.path.map(line).join(' > ') : ''}`,
          ),
          ...rest(hits.length - shown.length, 'Use --limit, or more words.'),
        ].join('\n')
      : `0 capabilities for "${text}". The search looks at names and ids, at all levels.`,
    data: {
      total: hits.length,
      hits: shown.map(({ id, name, level, path }) => ({ id, name, level, path })),
    },
    next: shown.length ? [run('show', ...insert(words, shown[0].id))] : [run('tree', ...words)],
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

export async function show(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const node = capability(atlas, input.args.slice(1).join(' '), words)
  const inside = new Set(node.leaves)
  const values = [...atlas.measures.values()].flatMap((m) => {
    const v = valueOf(atlas, m, node)
    return v === undefined
      ? []
      : [{ id: m.id, label: m.label, role: m.role || undefined, value: v, unit: m.unit }]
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
  const links = (title: string, list: typeof needs) =>
    list.length
      ? [
          `${title} ${new Set(list.map((l) => l.node)).size}: ${some(
            short(list).map(
              (l) =>
                `${line(l.name)} ${tick(l.id)}${l.hours === undefined ? '' : ` (${number(l.hours)} h)`}`,
            ),
          )}`,
        ]
      : []
  const path: string[] = []
  for (let p = node.parent; p; p = p.parent) path.unshift(p.name)
  return {
    text: [
      `# ${line(node.name)} ${tick(node.id)}`,
      `Level ${node.depth}${path.length ? ' in ' + path.map(line).join(' > ') : ''}.` +
        (node.children.length
          ? ` Inside: ${some(node.children.map((c) => `${line(c.name)} ${tick(c.id)}`))}. The values are combined.`
          : ''),
      ...(node.description ? [line(node.description)] : []),
      ...values.map(
        (v) => `- ${v.label}: ${cell(v.value)}${v.unit ? (v.unit === '%' ? '%' : ' ' + v.unit) : ''}`,
      ),
      ...links('Needs', needs),
      ...links('Supplies', feeds),
      ...sets.map((s) => `${s.label}: ${some(s.items)}`),
    ].join('\n'),
    data: {
      id: node.id,
      name: node.name,
      description: node.description,
      level: node.depth,
      path,
      children: node.children.map((c) => ({ id: c.id, name: c.name })),
      values,
      needs: short(needs),
      supplies: short(feeds),
      sets,
    },
    next: atlas.links.length
      ? [
          ...(feeds.length
            ? [run('simulate', ...insertOption(words, '--fail', node.id), '--hours', '8')]
            : []),
          run('draw', ...words, '--view', 'compass', '--set', `capability=${node.leaves[0].id}`),
        ]
      : [],
  }
}
export const insertOption = (words: readonly string[], key: string, value: string) => [...words, key, value]

interface Field {
  key: string
  title: string
  /** `sum` and `mean` give a line below the rows. */
  add?: Measure
  of: (node: CapabilityNode) => unknown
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
  if (word === 'gap' && now && target)
    return {
      key: 'gap',
      title: `gap (${target.label} - ${now.label})`,
      of: (n) => {
        const [a, b] = [atlas.number(now, n), atlas.number(target, n)]
        return a === undefined || b === undefined ? undefined : Math.round((b - a) * 100) / 100
      },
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
  const [, name, sign, wish] = /^(.+?)\s*(<=|>=|!=|=|<|>|~)\s*(.*)$/.exec(text) ?? []
  if (!name)
    throw new Fail(
      'wrong-value',
      `--where needs a column, a sign and a value, such as "maturity<3". The signs are = != < <= > >= ~. It is ${text}`,
      [run('help', 'query')],
    )
  const field = fieldOf(source, name)
  const w = plain(wish)
  if (sign === '=' || sign === '!=' || sign === '~') {
    const same = (v: unknown) =>
      typeof v === 'number' && wish.trim() !== '' && Number.isFinite(Number(wish))
        ? v === Number(wish)
        : sign === '~'
          ? plain(String(v)).includes(w)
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
  const fits = (n: CapabilityNode) => {
    const v = field.of(n)
    if (typeof v !== type) return false
    // The first of June is not after 2026-06, so only the same number of letters counts.
    const [a, b] = date ? [(v as string).slice(0, wish.length), wish] : [v as number, Number(wish)]
    return sign === '<' ? a < b : sign === '<=' ? a <= b : sign === '>' ? a > b : a >= b
  }
  return { field, fits }
}

export async function query(input: Input): Promise<Result> {
  const whole = await open(input)
  const level = input.number('level')
  const source: Source = {
    ...whole,
    atlas: level === undefined ? whole.atlas : whole.atlas.with({ ...whole.atlas.options, level }),
  }
  const { atlas, words } = source
  const tests = input.list('where').map((w) => testOf(source, w))
  const found = atlas.leaves.filter((n) => tests.every((t) => t.fits(n)))
  const most = input.number('limit') ?? 25
  const sort = input.text('sort')
  const down = sort?.startsWith('-')
  const by = input.text('by')
  const wanted = input.list('select')
  const usual = ['cost', 'maturity', 'target'].filter((r) => measureOf(atlas, r))
  const wish = sort?.replace(/^-/, '')
  const names = wanted.length ? wanted : usual
  // Rows of a group have no other values, so the sort needs its column there.
  if (by && wish && !['name', 'capabilities', ...names].includes(wish)) names.push(wish)
  const fields = names.map((c) => fieldOf(source, c))

  interface Row {
    [key: string]: unknown
  }
  let heads: string[]
  let rows: Row[]
  const mean = (m: Measure, nodes: readonly CapabilityNode[]) => {
    const v = nodes.map((n) => atlas.number(m, n)).filter((x) => x !== undefined)
    if (!v.length) return undefined
    const sum = v.reduce((a, b) => a + b, 0)
    return Math.round((m.aggregate === 'sum' ? sum : sum / v.length) * 100) / 100
  }
  if (by) {
    const group = fieldOf(source, by)
    const groups = new Map<string, CapabilityNode[]>()
    for (const n of found)
      for (const v of [group.of(n) ?? '(none)'].flat())
        groups.set(cell(v), [...(groups.get(cell(v)) ?? []), n])
    const add = fields.filter((f) => f.add)
    heads = [
      group.title,
      'capabilities',
      ...add.map((f) => f.title + (f.add!.aggregate === 'sum' ? '' : ', mean')),
    ]
    rows = [...groups].map(([name, nodes]) => ({
      name,
      capabilities: nodes.length,
      ...Object.fromEntries(add.map((f) => [f.key, mean(f.add!, nodes)])),
    }))
  } else {
    const own = fields.filter((f) => f.key !== 'id' && f.key !== 'name')
    heads = ['id', 'name', ...own.map((f) => f.title)]
    const order = wish ? [...own, fieldOf(source, wish)] : own
    rows = found.map((n) => ({
      id: n.id,
      name: n.name,
      ...Object.fromEntries(order.map((f) => [f.key, f.of(n)])),
    }))
  }
  const width = heads.length
  if (wish) {
    const key = by && ['name', 'capabilities'].includes(wish) ? wish : fieldOf(source, wish).key
    const rank = (r: Row) => (Array.isArray(r[key]) ? String(r[key]) : r[key])
    // A row without a value comes last in both directions.
    rows.sort((x, y) => {
      const [a, b] = [rank(x), rank(y)]
      if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1
      const less =
        typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'en')
      return down ? -less : less
    })
  }
  const shown = rows.slice(0, most)
  const sums = fields.flatMap((f) => {
    if (!f.add) return []
    const [own, all] = [mean(f.add, found), mean(f.add, atlas.leaves)]
    if (own === undefined || all === undefined) return []
    const sum = f.add.aggregate === 'sum'
    return [{ column: f.key, label: f.add.label, how: sum ? 'sum' : 'mean', found: own, all }]
  })
  const visible = level === undefined || level >= whole.atlas.levels.length ? '' : ` at level ${level}`
  return {
    text: [
      `${number(found.length)} of ${many(atlas.leaves.length, 'capability', 'capabilities')}${visible}` +
        (by ? `, in ${many(rows.length, 'group')}` : '') +
        '.',
      ...(rows.length
        ? [heads.join(' | '), ...shown.map((r) => Object.values(r).slice(0, width).map(cell).join(' | '))]
        : []),
      ...rest(rows.length - shown.length, 'Use --limit.'),
      ...(found.length
        ? sums.map((s) =>
            s.how === 'sum'
              ? `${s.label}: ${number2(s.found)} of ${number2(s.all)} in total (${percent(s.all ? s.found / s.all : 0)})`
              : `${s.label}: ${number2(s.found)} is the mean here, and ${number2(s.all)} of all`,
          )
        : tests.map((t) => `${t.field.title} has: ${valuesOf(atlas, t.field)}`)),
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
