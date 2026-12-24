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

/** A role and its column. The order is easy to forget, so the other order works too. */
function roleOf(text: string): [string, string] {
  const [a, b] = pair(text, 'role')
  const known = (word: string) =>
    Object.hasOwn(lists, word) || Object.hasOwn(measureRoles, word) || word === 'aspect'
  return known(b) && !known(a) ? [b, a] : [a, b]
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
    all.find((m) => m.role === word)
  )
}
export function setOf(atlas: Atlas, word: string) {
  const all = [...atlas.sets.values()]
  const p = plain(word)
  return (
    atlas.sets.get(word) ??
    all.find((s) => plain(s.id) === p || plain(s.label) === p) ??
    all.find((s) => s.role === word)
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
  const close = atlas.search(word, 3)
  const names = close.length
    ? close.map((h) => h.id)
    : near(
        word,
        atlas.nodes.map((n) => n.id),
      )
  throw new Fail(
    'unknown-capability',
    `No capability has the id or the name ${word}.` +
      (names.length ? ` Did you mean ${listed(names, 'or')}?` : ''),
    [run('find', ...words, word.split(/[\s-]/)[0])],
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
  type Raw = NonNullable<ModelInput['roots']>[number]
  // The nodes come in the order of the tree, and one without an id gets its place as its id.
  const visit = (n: Raw, path: string): Raw => {
    const id = n.id ?? path
    return {
      ...n,
      ...found.get(String(id)),
      ...(found.has(String(id)) && { id }),
      ...(n.children && { children: n.children.map((c, i) => visit(c, `${path}.${i + 1}`)) }),
    }
  }
  return {
    ...model,
    roots: model.roots!.map((r, i) => visit(r, String(i + 1))),
    measures: { ...more.input.measures, ...model.measures },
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
  const { model: raw, kind, sheet, sheets, notes } = await read(file, input, columns)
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
