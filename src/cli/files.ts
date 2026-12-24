import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import {
  createAtlas,
  fromTable,
  fromWorkbook,
  measureRoles,
  openFile,
  parseTable,
  setRoles,
  views,
} from '../capviz.js'
import type {
  Atlas,
  CapabilityNode,
  Measure,
  MeasureInput,
  ModelInput,
  Opened,
  SetInput,
} from '../capviz.js'
import type { Input } from './args.js'
import { reading } from './args.js'
import { Fail, exits, host, listed, many, meant, near, plain, run, some } from './kit.js'

/** A model from a file, and what a person must know about how it was read. */
export interface Source {
  atlas: Atlas
  /** The words that open the same model again: the file and its options for reading. */
  words: string[]
  /** The name of the file without its folder and its ending. */
  title: string
  kind: Opened['kind']
  sheet?: string
  sheets: string[]
  /** Choices and faults, one sentence each. */
  notes: string[]
  /** Text of a workbook that is not in the model: the lines above the list, and a sheet with some sentences. */
  beside: string[]
}

/** The sentences in a workbook that a person wrote for the reader, such as `Status: draft`. */
function sentences({ sheets, sheet }: Opened): string[] {
  const lines = (rows: readonly (readonly string[])[]) => {
    const list = rows.findIndex((r) => r.filter((v) => v.trim()).length > 1)
    return {
      list,
      texts: (list < 0 ? rows : rows.slice(0, list)).flatMap((r) => r.filter((v) => v.trim())),
    }
  }
  return (sheets ?? []).flatMap((s) => {
    const { list, texts } = lines(s.rows)
    // A sheet with rows of its own is another list, and not a note for the reader.
    if (!texts.length || (s.name !== sheet && (list >= 0 || texts.length > 8))) return []
    const short = texts.slice(0, 4).map((t) => (t.length > 140 ? t.slice(0, 139) + '…' : t))
    return [`${s.name === sheet ? 'above the list' : `sheet ${s.name}`}: "${short.join('" "')}"`]
  })
}

/** The name that a person wrote above the list. Without it, the name of the file is the name of the model. */
function heading({ sheets, sheet }: Opened): string | undefined {
  const rows = sheets?.find((s) => s.name === sheet)?.rows ?? []
  const top = rows.map((r) => r.filter((v) => v.trim())).find((r) => r.length)
  const text =
    top?.length === 1 && rows.some((r) => r.filter((v) => v.trim()).length > 1) ? top[0].trim() : ''
  return text.length > 3 && text.length <= 60 && !/[:.!?]/.test(text) ? text : undefined
}

export const samples = () =>
  Object.keys(host().texts)
    .filter((p) => p.startsWith('models/'))
    .map((p) => basename(p, extname(p)))

/** The text of a sample. */
export function sampleOf(id: string): string {
  const path = Object.keys(host().texts).find(
    (p) => basename(p, extname(p)) === id && p.startsWith('models/'),
  )
  if (!path)
    throw new Fail('unknown-sample', `There is no sample ${id}.${meant(id, samples())}`, [run('sample')])
  return host().texts[path]
}

function bytesOf(file: string): Uint8Array {
  const [, sample] = /^sample:(.*)$/.exec(file) ?? []
  if (sample !== undefined) return new TextEncoder().encode(sampleOf(sample))
  if (file === '-') return readFileSync(0)
  if (!existsSync(file)) {
    const folder = dirname(file)
    const names = existsSync(folder) ? readdirSync(folder) : []
    const [close] = near(basename(file), names, 1)
    if (views.some((v) => v.id === file))
      throw new Fail(
        'no-file',
        `${file} is a view. This command needs a file before it.`,
        [run('help', file), run('sample')],
        exits.data,
      )
    throw new Fail(
      'no-file',
      `There is no file ${resolve(file)}.` +
        (close ? ` The folder has ${close}.` : '') +
        (samples().includes(basename(file, extname(file)))
          ? ` To use the sample, write sample:${basename(file, extname(file))}.`
          : ''),
      [run('sample')],
      exits.data,
    )
  }
  if (statSync(file).isDirectory()) {
    const names = readdirSync(file).filter((n) => /\.(xlsx|xlsm|json|csv|tsv|xml|archimate)$/i.test(n))
    throw new Fail(
      'no-file',
      `${file} is a folder. ${names.length ? `Files in it to try: ${some(names)}.` : 'It has no file that CapViz can read.'}`,
      names.length ? [run('inspect', join(file, names[0]))] : [run('sample')],
      exits.data,
    )
  }
  try {
    return readFileSync(file)
  } catch (error) {
    throw new Fail('no-file', `${file} does not open: ${(error as Error).message}`, [], exits.data)
  }
}

/** Two parts with `=` between them. A name of a column can have the sign too, so only the first one counts. */
function pair(text: string, option: string): [string, string] {
  const at = text.indexOf('=')
  if (at < 1 || at === text.length - 1)
    throw new Fail('wrong-value', `--${option} needs a name, = and a second name. It is ${text}`, [
      run('help', 'files'),
    ])
  return [text.slice(0, at).trim(), text.slice(at + 1).trim()]
}

// A column with one of these names holds a list of names, and not one value.
const lists: Readonly<Record<string, string>> = {
  units: 'Owner',
  systems: 'Systems',
  products: 'Products',
  journeys: 'Journeys',
  programmes: 'Projects',
  needs: 'Needs',
}

/** The role that a word means: `owner` and `owners` are `units`, and `spend` is `cost`. */
function roleWord(word: string): string | undefined {
  if (Object.hasOwn(lists, word) || Object.hasOwn(measureRoles, word) || word === 'aspect') return word
  const p = plain(word)
  return Object.entries({ ...measureRoles, ...setRoles }).find(
    ([, names]) => names.includes(p) || names.includes(p + 's'),
  )?.[0]
}

/** A role and its column. The order is easy to forget, so the other order works too. */
function roleOf(text: string): [string, string] {
  const [a, b] = pair(text, 'role')
  const [first, second] = [roleWord(a), roleWord(b)]
  return first === undefined && second !== undefined ? [second, a] : [first ?? a, b]
}

/** Read the file, and give columns with lists the name that CapViz knows. */
async function read(file: string, input: Input, lists: ReadonlyMap<string, string>) {
  const notes: string[] = []
  const bytes = bytesOf(file)
  const tree = input.list('tree')
  const own = tree.some((c) => c.includes('='))
  const columns = Object.fromEntries(own ? tree.map((c) => pair(c, 'tree')) : [])
  const wrong = Object.keys(columns).find((k) => !['id', 'name', 'parent', 'level'].includes(k))
  if (wrong)
    throw new Fail('wrong-value', `--tree knows id, name, parent and level, and not ${wrong}`, [
      run('help', 'files'),
    ])
  const table = {
    name: input.text('name') ?? (file === '-' ? 'Capability map' : basename(file, extname(file))),
    ...(tree.length && !own && { levels: tree }),
    ...(columns.id && { id: columns.id }),
    ...(columns.name && { label: columns.name }),
    ...(columns.parent && { parent: columns.parent }),
    ...(columns.level && { outline: columns.level }),
    note: (text: string) => void notes.push(text),
  }
  const sheet = input.text('sheet')
  let opened: Opened
  try {
    opened = await openFile(bytes, { ...table, ...(sheet && { sheet }) })
    if (lists.size && opened.kind === 'workbook') {
      const known = (cell: string) => lists.get(cell.trim()) ?? cell
      const sheets = opened.sheets!.map((s) => ({ ...s, rows: s.rows.map((r) => r.map(known)) }))
      notes.length = 0
      opened = { ...opened, model: await fromWorkbook(sheets, { ...table, sheet: opened.sheet }) }
    } else if (lists.size && opened.kind === 'table') {
      notes.length = 0
      const rows = parseTable(new TextDecoder().decode(bytes), table).map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [lists.get(k) ?? k, v])),
      )
      opened = { ...opened, model: fromTable(rows, table) }
    }
  } catch (error) {
    throw explained(error, file)
  }
  return { ...opened, notes }
}

/** An error of the library, with the place in the help that explains it. */
function explained(error: unknown, file: string): unknown {
  const { code, message } = error as { code?: unknown; message: string }
  if (error instanceof Fail || typeof code !== 'string') return error
  const next = code === 'unknown-sheet' ? [run('inspect', file)] : []
  return new Fail(code, message, [...next, run('help', 'errors')], exits.data)
}

/** The attribute with this name, label or role. */
export function measureOf(atlas: Atlas, word: string): Measure | undefined {
  const all = [...atlas.measures.values()]
  // CapViz takes the unit out of a name such as `Cost (million euro)`.
  const p = plain(word.replace(/\s*[([][^()[\]]+[)\]]$/, ''))
  return (
    atlas.measures.get(word) ??
    all.find((m) => plain(m.id) === p || plain(m.label) === p) ??
    all.find((m) => m.role && m.role === roleWord(word))
  )
}
export function setOf(atlas: Atlas, word: string) {
  const all = [...atlas.sets.values()]
  const p = plain(word)
  return (
    atlas.sets.get(word) ??
    all.find((s) => plain(s.id) === p || plain(s.label) === p) ??
    all.find((s) => s.role && s.role === roleWord(word))
  )
}
export const columnsOf = (atlas: Atlas) => [
  ...[...atlas.measures.values()].map((m) => m.label),
  ...[...atlas.sets.values()].map((s) => s.label),
]
const noColumn = (atlas: Atlas, word: string, words: string[]) =>
  new Fail(
    'unknown-column',
    `The model has no column ${word}.${meant(word, columnsOf(atlas))}`,
    [run('inspect', ...words)],
    exits.data,
  )

/** Words that a person uses for the same work. A model often has another one of them. */
const alike = [
  'check verify verification assessment screening control identification',
  'customer client guest patient member consumer',
  'staff employee people personnel workforce',
  'buy buying purchase purchasing procurement sourcing',
  'bill billing invoice invoicing',
  'sell selling sales',
  'deliver delivery shipping transport logistics distribution',
  'stock inventory warehouse',
  'computer it technology system platform',
  'complaint dispute claim',
  'hire hiring recruitment',
  'money finance financial accounting',
].map((row) => row.split(' '))

/**
 * The capabilities that a person can have meant: with all words, with one of them or a word for the same work, or with
 * nearly the same letters.
 */
export function nearest(atlas: Atlas, text: string, most = 5): { id: string; name: string }[] {
  const all = atlas.search(text, most)
  if (all.length) return all
  const words = text.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)
  const hits = new Map<string, { id: string; name: string; score: number }>()
  for (const w of words) {
    const others = alike.find((row) => row.includes(w.toLowerCase()))?.filter((x) => x !== w.toLowerCase())
    const mine = new Map<string, { id: string; name: string; score: number }>()
    for (const [word, weight] of [[w, 1], ...(others ?? []).map((x) => [x, 0.9])] as [string, number][]) {
      const found = atlas.search(word, 200)
      // A word that few names have says more.
      const rare = weight / Math.sqrt(1 + Math.log2(1 + found.length))
      found.forEach((h, i) => {
        // `it` is also a part of `quality`.
        if (
          word.length < 4 &&
          !h.name
            .toLowerCase()
            .split(/[^\p{L}\p{N}]+/u)
            .includes(word)
        )
          return
        const score = 1 + rare + 0.1 / (i + 2)
        if (score > (mine.get(h.id)?.score ?? 0)) mine.set(h.id, { id: h.id, name: h.name, score })
      })
    }
    for (const [id, h] of mine) hits.set(id, { ...h, score: h.score + (hits.get(id)?.score ?? 0) })
  }
  if (hits.size) return [...hits.values()].sort((a, b) => b.score - a.score).slice(0, most)
  const names = atlas.nodes.flatMap((n) => [n.id, n.name])
  return near(text, names, most).map((w) => atlas.nodes.find((n) => n.id === w || n.name === w)!)
}

/** The capability with this id or this name. A name that two capabilities have is an error. */
export function capability(atlas: Atlas, word: string, words: readonly string[]): CapabilityNode {
  const own = atlas.find(word)
  if (own && !own.implicit) return own
  const p = plain(word)
  const same = atlas.nodes.filter((n) => plain(n.name) === p || plain(n.id) === p || plain(n.short) === p)
  if (same.length === 1) return same[0]
  if (same.length)
    throw new Fail(
      'two-capabilities',
      `${many(same.length, 'capability', 'capabilities')} have the name ${word}. Use an id: ` +
        some(same.map((n) => `${n.id} (in ${n.parent?.name ?? 'the top level'})`)),
      [],
      exits.data,
    )
  const names = nearest(atlas, word, 10).map((n) =>
    plain(n.id) === plain(n.name) ? n.id : `${n.id} (${n.name})`,
  )
  throw new Fail(
    'unknown-capability',
    `No capability has the id or the name ${word}.` +
      (names.length ? ` Did you mean ${listed(names, 'or')}?` : ''),
    names.length ? [] : [run('tree', ...words)],
    exits.data,
  )
}

/** Give the attributes and the sets of a model the roles and the units that the user tells. */
function withRoles(model: ModelInput, atlas: Atlas, input: Input, words: string[]): ModelInput {
  const measures: Record<string, MeasureInput> = { ...model.measures }
  const sets: Record<string, SetInput> = { ...model.sets }
  for (const [role, column] of input.list('role').map(roleOf)) {
    if (Object.hasOwn(lists, role)) {
      // A column of a sheet already has its new name.
      const set = setOf(atlas, column) ?? setOf(atlas, role)
      if (set) sets[set.id] = { ...sets[set.id], role, label: column }
      else if (role !== 'needs') throw noColumn(atlas, column, words)
      continue
    }
    if (!Object.hasOwn(measureRoles, role) && role !== 'aspect')
      throw new Fail(
        'unknown-role',
        `There is no role ${role}. The roles are ${[...Object.keys(measureRoles), 'aspect', ...Object.keys(setRoles), 'needs'].join(', ')}.`,
        [run('help', 'roles')],
      )
    const m = measureOf(atlas, column)
    if (!m) throw noColumn(atlas, column, words)
    // Another column can have the role from its name. The choice of the user wins.
    if (role !== 'aspect')
      for (const other of atlas.measures.values())
        if (other.role === role && other !== m) measures[other.id] = { ...measures[other.id], role: '' }
    measures[m.id] = { ...measures[m.id], role }
  }
  for (const [column, unit] of input.list('unit').map((u) => pair(u, 'unit'))) {
    const m = measureOf(atlas, column)
    if (!m) throw noColumn(atlas, column, words)
    measures[m.id] = { ...measures[m.id], unit }
  }
  return { ...model, measures, ...(Object.keys(sets).length && { sets }) }
}

/** Add the values of a second file. The id connects two capabilities, or a name that is in both files one time. */
function withColumns(model: ModelInput, atlas: Atlas, more: Atlas, notes: string[]): ModelInput {
  const byName = new Map<string, CapabilityNode | null>()
  for (const n of atlas.nodes) byName.set(plain(n.name), byName.has(plain(n.name)) ? null : n)
  const found = new Map<string, Record<string, unknown>>()
  const lost: string[] = []
  const unclear: string[] = []
  const twice: string[] = []
  const keys = [...more.measures.keys()]
  for (const n of more.nodes) {
    const own = keys.filter((k) => n.data[k] !== undefined && n.data[k] !== null && n.data[k] !== '')
    if (!own.length) continue
    const to = atlas.find(n.id) ?? byName.get(plain(n.name))
    if (to) {
      if (found.has(to.id)) twice.push(n.name)
      found.set(to.id, { ...found.get(to.id), ...Object.fromEntries(own.map((k) => [k, n.data[k]])) })
    } else if (to === null) unclear.push(n.name)
    else lost.push(n.name)
  }
  if (!found.size)
    throw new Fail(
      'no-match',
      unclear.length
        ? 'More than one capability has each name in --values. Add a column with the IDs of the model'
        : 'No row of the file in --values has an ID or a name from the model',
      [run('help', 'files')],
      exits.data,
    )
  if (lost.length)
    notes.push(
      `${many(lost.length, 'row')} of --values ${lost.length === 1 ? 'is' : 'are'} not in the model: ${some(lost, 5)}`,
    )
  if (unclear.length)
    notes.push(
      `${many(unclear.length, 'row')} of --values ${unclear.length === 1 ? 'has a name' : 'have names'} that more than one capability has, ` +
        `so CapViz leaves ${unclear.length === 1 ? 'it' : 'them'} out: ${some(unclear, 5)}. Use the IDs`,
    )
  if (twice.length)
    notes.push(
      `The file in --values has more than one row for ${some([...new Set(twice)], 5)}. The last value stays`,
    )
  return {
    ...model,
    roots: filled(model, found),
    measures: { ...more.input.measures, ...model.measures },
  }
}

type Raw = NonNullable<ModelInput['roots']>[number]
/** The tree of a model with more values, by the id of a capability. */
function filled(model: ModelInput, values: ReadonlyMap<string, Record<string, unknown>>): Raw[] {
  // The nodes come in the order of the tree, and one without an id gets its place as its id.
  const visit = (n: Raw, path: string): Raw => {
    const id = n.id ?? path
    return {
      ...n,
      ...values.get(String(id)),
      ...(values.has(String(id)) && { id }),
      ...(n.children && { children: n.children.map((c, i) => visit(c, `${path}.${i + 1}`)) }),
    }
  }
  return model.roots!.map((r, i) => visit(r, String(i + 1)))
}

/**
 * A model with the gap as a column of its own, for a picture. It is the maturity minus the target, so that the
 * largest gap is the lowest value, and a scale from red to green has red for it.
 */
export function withGap(source: Source): Source {
  const { atlas } = source
  const [now, target] = [measureOf(atlas, 'maturity'), measureOf(atlas, 'target')]
  if (!now || !target || measureOf(atlas, 'gap')) return source
  const values = new Map<string, Record<string, unknown>>()
  for (const n of atlas.full.leaves) {
    const [a, b] = [atlas.number(now, n), atlas.number(target, n)]
    if (a !== undefined && b !== undefined) values.set(n.id, { gap: Math.round((a - b) * 100) / 100 })
  }
  const all = [...values.values()].map((v) => Number(v.gap))
  const { input, options } = atlas.full
  return {
    ...source,
    atlas: createAtlas(
      {
        ...input,
        roots: filled(input, values),
        measures: {
          ...input.measures,
          gap: {
            label: `${now.label} minus ${target.label.toLowerCase()}`,
            type: 'number',
            aggregate: 'mean',
            domain: [Math.floor(Math.min(-1, ...all)), Math.max(0, Math.ceil(Math.max(...all)))],
          },
        },
      },
      options,
    ).with(atlas.options),
  }
}

/** The model of an atlas. With a focus, it has only what is inside, so that a file does not hold the rest. */
export function partOf(atlas: Atlas): ModelInput {
  const { focus } = atlas.options
  if (focus === undefined) return atlas.input
  const cut = (model: ModelInput): ModelInput | undefined => {
    const all = createAtlas(model, { root: true })
    const top = all.find(focus)
    if (!top) return undefined
    const inside = new Set<string>()
    const walk = (n: CapabilityNode) => {
      inside.add(n.id)
      n.children.forEach(walk)
    }
    walk(top)
    const sets = Object.entries(model.sets ?? {}).map(([id, s]) => {
      const items = s.items.map((it) => ({
        ...it,
        capabilities: it.capabilities?.filter((c) => inside.has(typeof c === 'string' ? c : c.capability)),
      }))
      return [id, { ...s, items: items.filter((it) => it.capabilities?.length) }] as const
    })
    const { links, baseline, sets: _, ...rest } = model
    const old = baseline && cut(createAtlas(baseline).input)
    return {
      ...rest,
      name: top.name,
      // One root keeps the values that stand on it. CapViz shows its children as the domains.
      roots: [top.data as NonNullable<ModelInput['roots']>[number]],
      ...(links && { links: links.filter((l) => inside.has(l.from) && inside.has(l.to)) }),
      ...(sets.length && { sets: Object.fromEntries(sets.filter(([, s]) => s.items.length)) }),
      ...(old && { baseline: old }),
    }
  }
  return cut(atlas.input)!
}

/** Open the model that a command is about, with all options for reading. */
export async function open(input: Input): Promise<Source> {
  const [file] = input.args
  const words = [file]
  for (const { key, value, many } of reading)
    if (value && key !== 'focus')
      for (const v of many ? input.list(key) : [input.text(key)])
        if (v !== undefined) words.push('--' + key, v)
  const columns = new Map(
    input
      .list('role')
      .map(roleOf)
      .flatMap(([role, column]) => (Object.hasOwn(lists, role) ? [[column, lists[role]] as const] : [])),
  )
  const opened = await read(file, input, columns)
  const { model: raw, kind, sheet, sheets, notes } = opened
  try {
    // The atlas gives the list of capabilities its usual place, also when the file calls it `capabilities`.
    let atlas = createAtlas(raw, { root: true })
    const change = (next: ModelInput) => void (atlas = createAtlas(next, { root: true }))
    const values = input.text('values')
    if (values) {
      const more = await read(values, { ...input, list: () => [], text: () => undefined }, new Map())
      change(withColumns(atlas.input, atlas, createAtlas(more.model, { root: true }), notes))
    }
    if (input.on('role') || input.on('unit')) change(withRoles(atlas.input, atlas, input, words))
    const before = input.text('baseline')
    if (before) {
      const old = await read(before, { ...input, text: () => undefined }, columns)
      change({ ...atlas.input, baseline: createAtlas(old.model).input })
    }
    if (input.text('name')) change({ ...atlas.input, name: input.text('name') })
    else {
      const name = heading(opened)
      if (name && file !== '-') change({ ...atlas.input, name, source: basename(file) })
    }
    const all = createAtlas(atlas.input)
    const wish = input.text('focus')
    const focus = wish === undefined ? undefined : capability(atlas, wish, words).id
    if (focus !== undefined) words.push('--focus', focus)
    return {
      atlas: focus === undefined ? all : all.with({ focus }),
      words,
      title: file === '-' ? 'capabilities' : basename(file.replace(/^sample:/, ''), extname(file)),
      kind,
      sheet,
      sheets: sheets?.map((s) => s.name) ?? [],
      beside: sentences(opened),
      notes: [...new Set([...notes, ...all.issues.map((i) => i.message)])],
    }
  } catch (error) {
    throw explained(error, file)
  }
}

/** Write a file, and tell where it is and how large it is. It never replaces the file that the model came from. */
export function save(path: string, data: string | Uint8Array, source?: Source) {
  const full = resolve(path)
  if (source && source.words.some((w) => resolve(w) === full))
    throw new Fail('same-file', `${path} is a file that this command reads. Give --out another name`)
  try {
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, data)
  } catch (error) {
    throw new Fail('no-write', `${path} cannot be written: ${(error as Error).message}`, [], exits.data)
  }
  const size = typeof data === 'string' ? new TextEncoder().encode(data).length : data.length
  return { path: full, bytes: size }
}
export const sizeOf = (bytes: number) =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`
