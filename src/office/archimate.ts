import { clean, readUnits, values, withLists } from '../model/table.js'
import type { Row } from '../model/table.js'
import { ModelError } from '../model/types.js'
import type {
  CapabilityInput,
  Issue,
  ItemInput,
  LinkInput,
  ModelInput,
  SetInput,
  StepInput,
} from '../model/types.js'
import { childOf, childrenOf, parseXml, prefixed, xmlText } from './xml.js'
import type { XmlNode } from './xml.js'
import { isZip, readZip } from './zip.js'
import type { ZipOptions } from './zip.js'

export interface ArchimateOptions extends ZipOptions {
  /** The name of the model. Without it, CapViz takes the name in the file. */
  name?: string
  /** The language of the names, such as `en`, for a file with more than one. */
  language?: string
  /** The types that become capabilities. The default is `Capability`, and `BusinessFunction` when there is none. */
  types?: readonly string[]
}

interface Concept {
  id: string
  type: string
  name: string
  about: string
  properties: [string, string][]
}
interface Relation {
  type: string
  from: string
  to: string
  properties: [string, string][]
}
/** Something in a view or in a folder: an element, or a box with a name. */
interface Place {
  element?: string
  name: string
  children: Place[]
}
interface Source {
  name: string
  about: string
  concepts: Map<string, Concept>
  relations: Relation[]
  views: Place[]
  folders: Place[]
}

/** One name for each type. The two formats and their earlier versions write them differently. */
function typeOf(node: XmlNode) {
  const type = (prefixed(node.attrs, 'type') ?? '').replace(/^.*:/, '').replace(/(?<=.)Relationship$/, '')
  const old: Readonly<Record<string, string>> = {
    UsedBy: 'Serving',
    Realisation: 'Realization',
    Specialisation: 'Specialization',
    AndJunction: 'Junction',
    OrJunction: 'Junction',
  }
  return Object.hasOwn(old, type) ? old[type] : type
}
const tidy = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

/** The ArchiMate Model Exchange File Format of The Open Group, versions 2.1 to 3.2. */
function readExchange(root: XmlNode, language: string | undefined): Source {
  const lang = (n: XmlNode) => prefixed(n.attrs, 'lang')?.toLowerCase()
  const wish = language?.toLowerCase()
  const said = (node: XmlNode | undefined, name: string) => {
    const all = childrenOf(node, name)
    return (wish && all.find((n) => lang(n)?.startsWith(wish))) || all[0]
  }
  const ref = ({ attrs }: XmlNode, name: string) => attrs[name] ?? attrs[name.toLowerCase()]
  const keys = new Map(
    [...childrenOf(root, 'propertyDefinitions'), ...childrenOf(root, 'propertydefs')]
      .flatMap((d) => d.children)
      .map((d) => [d.attrs.identifier, tidy(said(d, 'name')?.text ?? d.attrs.name)]),
  )
  const properties = (node: XmlNode) =>
    childrenOf(childOf(node, 'properties'), 'property').flatMap((p): [string, string][] => {
      const key = keys.get(ref(p, 'propertyDefinitionRef') ?? p.attrs.identifierref)
      return key ? [[key, (said(p, 'value')?.text ?? '').trim()]] : []
    })
  const concepts = new Map<string, Concept>()
  for (const e of childrenOf(childOf(root, 'elements'), 'element')) {
    const name = tidy((said(e, 'name') ?? said(e, 'label'))?.text)
    const about = (said(e, 'documentation')?.text ?? '').trim()
    if (!e.attrs.identifier) continue
    concepts.set(e.attrs.identifier, {
      id: e.attrs.identifier,
      type: typeOf(e),
      name,
      about,
      properties: properties(e),
    })
  }
  const relations = childrenOf(childOf(root, 'relationships'), 'relationship').map((r) => ({
    type: typeOf(r),
    from: r.attrs.source,
    to: r.attrs.target,
    properties: properties(r),
  }))
  const node = (n: XmlNode): Place => ({
    element: ref(n, 'elementRef'),
    name: tidy(said(n, 'label')?.text),
    children: childrenOf(n, 'node').map(node),
  })
  const item = (n: XmlNode): Place => ({
    element: ref(n, 'identifierRef'),
    name: tidy(said(n, 'label')?.text),
    children: childrenOf(n, 'item').map(item),
  })
  const views = childOf(root, 'views')
  return {
    name: tidy(said(root, 'name')?.text),
    about: (said(root, 'documentation')?.text ?? '').trim(),
    concepts,
    relations,
    views: [...childrenOf(childOf(views, 'diagrams'), 'view'), ...childrenOf(views, 'view')].map((v) => ({
      ...node(v),
      name: tidy(said(v, 'name')?.text),
    })),
    folders: [...childrenOf(root, 'organizations'), ...childrenOf(root, 'organization')]
      .flatMap((o) => childrenOf(o, 'item'))
      .map(item),
  }
}

/** The file of the Archi tool. It keeps elements, relations and views in folders. */
function readArchi(root: XmlNode): Source {
  const special = new Map(childrenOf(root, 'profile').map((p) => [p.attrs.id, tidy(p.attrs.name)]))
  const properties = (node: XmlNode): [string, string][] => [
    ...childrenOf(node, 'property').map((p): [string, string] => [
      tidy(p.attrs.key),
      (p.attrs.value ?? '').trim(),
    ]),
    ...(node.attrs.profiles ?? '')
      .split(/\s+/)
      .flatMap((id): [string, string][] => (special.get(id) ? [['Specialization', special.get(id)!]] : [])),
  ]
  const concepts = new Map<string, Concept>()
  const relations: Relation[] = []
  const views: Place[] = []
  const box = (n: XmlNode): Place => ({
    element: n.attrs.archimateElement,
    name: tidy(n.attrs.name),
    children: childrenOf(n, 'child').map(box),
  })
  const visit = (folder: XmlNode): Place => {
    const children: Place[] = childrenOf(folder, 'folder').map(visit)
    for (const e of childrenOf(folder, 'element')) {
      const { id, name, source, target } = e.attrs
      const type = typeOf(e)
      if (/DiagramModel$|^SketchModel$|^CanvasModel$/.test(type)) views.push(box(e))
      else if (source !== undefined && target !== undefined)
        relations.push({ type, from: source, to: target, properties: properties(e) })
      else if (id) {
        const about = (childOf(e, 'documentation')?.text ?? '').trim()
        concepts.set(id, { id, type, name: tidy(name), about, properties: properties(e) })
        children.push({ element: id, name: '', children: [] })
      }
    }
    return { name: tidy(folder.attrs.name), children }
  }
  const folders = childrenOf(root, 'folder').map(visit)
  const about = (childOf(root, 'purpose') ?? childOf(root, 'documentation'))?.text ?? ''
  return { name: tidy(root.attrs.name), about: about.trim(), concepts, relations, views, folders }
}

/** A junction joins relations. Replace it with one relation from each start to each end. */
function throughJunctions(relations: readonly Relation[], concepts: ReadonlyMap<string, Concept>) {
  const joins = (id: string) => concepts.get(id)?.type === 'Junction'
  const out = new Map<string, Relation[]>()
  for (const r of relations) if (joins(r.from)) out.set(r.from, [...(out.get(r.from) ?? []), r])
  if (!out.size) return relations
  const all: Relation[] = []
  for (const r of relations) {
    if (joins(r.from)) continue
    if (!joins(r.to)) {
      all.push(r)
      continue
    }
    const seen = new Set<string>()
    const queue = [r.to]
    // A file with thousands of joined relations stops here, and not in the browser.
    for (let id = queue.pop(); id !== undefined && all.length < 200000; id = queue.pop()) {
      if (seen.has(id)) continue
      seen.add(id)
      for (const next of out.get(id) ?? [])
        if (joins(next.to)) queue.push(next.to)
        else if (next.type === r.type) all.push({ ...r, to: next.to })
    }
  }
  return all
}

/** Give each member one parent at most, without a loop. The first pair that is possible wins. */
class Forest {
  readonly parent = new Map<string, string>()
  add(parent: string, child: string): 'new' | 'same' | 'second' | 'loop' {
    const had = this.parent.get(child)
    if (had !== undefined) return had === parent ? 'same' : 'second'
    if (this.within(parent, child)) return 'loop'
    this.parent.set(child, parent)
    return 'new'
  }
  /** True when `id` is `top` or is below it. */
  within(id: string, top: string) {
    let steps = 0
    for (let p: string | undefined = id; p !== undefined; p = this.parent.get(p))
      // No tree of a person is so deep. The limit keeps the work small for a file that is made to be slow.
      if (p === top || ++steps > 500) return true
    return false
  }
}

const parts = ['Composition', 'Aggregation']
const support = ['Serving', 'Realization', 'Assignment']
const flows = ['Flow', 'Triggering']
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

interface Kind {
  id: string
  role: string
  label: string
  types: Readonly<Record<string, string>>
  /** The most relations between the element and the capability. */
  steps: number
}
/** The elements that become sets. For the systems, each type has a layer. */
const kinds: readonly Kind[] = [
  {
    id: 'systems',
    role: 'systems',
    label: 'Systems',
    types: {
      ApplicationService: 'Application services',
      ApplicationComponent: 'Applications',
      SystemSoftware: 'Platforms',
      Node: 'Infrastructure',
    },
    steps: 2,
  },
  {
    id: 'units',
    role: 'units',
    label: 'Organisation',
    types: { BusinessActor: '', BusinessRole: '' },
    steps: 1,
  },
  { id: 'products', role: 'products', label: 'Products', types: { Product: '' }, steps: 1 },
  { id: 'programmes', role: 'programmes', label: 'Programmes', types: { WorkPackage: '' }, steps: 2 },
  { id: 'goals', role: 'goals', label: 'Goals', types: { Goal: '', Outcome: '' }, steps: 0 },
  { id: 'issues', role: 'issues', label: 'Assessments', types: { Assessment: '' }, steps: 0 },
  {
    id: 'policies',
    role: 'policies',
    label: 'Principles and requirements',
    types: { Principle: '', Requirement: '', Constraint: '' },
    steps: 0,
  },
]
/** The reasons for a capability. The capability realizes them, so their arrows go the other way. */
const reasons = kinds.filter((k) => !k.steps).flatMap((k) => Object.keys(k.types))
const states = ['state', 'status', 'lifecycle', 'lifecyclestatus', 'lifecyclestate', 'time', 'disposition']
const starts = ['start', 'startdate', 'begin', 'from']
const ends = ['end', 'enddate', 'finish', 'to', 'until']

/** Put things in the order of the arrows between them. Without arrows, the order of the file stays. */
function inOrder(ids: readonly string[], arrows: readonly Relation[]) {
  if (ids.length > 200) return ids
  const own = new Set(ids)
  const inner = arrows.filter((r) => own.has(r.from) && own.has(r.to) && r.from !== r.to)
  const out: string[] = []
  const left = new Set(ids)
  while (left.size) {
    const free = [...left].find((id) => !inner.some((r) => r.to === id && left.has(r.from)))
    // In a circle, the first one of the file starts.
    const next: string = free ?? [...left][0]
    left.delete(next)
    out.push(next)
  }
  return out
}

/** The steps of a journey: a capability plays from its first stage until the last one in a row. */
function stepsOf(stages: readonly (readonly string[])[]): StepInput[] {
  const steps: (StepInput & { start: number; end: number })[] = []
  stages.forEach((list, i) => {
    for (const capability of new Set(list)) {
      const open = steps.find((s) => s.capability === capability && s.end === i)
      if (open) open.end = i + 1
      else steps.push({ capability, start: i, end: i + 1 })
    }
  })
  return steps
}

/** The value streams with their stages. Stages are parts of a stream, or streams with arrows between them. */
function journeysOf(
  source: Source,
  relations: readonly Relation[],
  known: ReadonlySet<string>,
): ItemInput[] {
  const { concepts } = source
  const streams = [...concepts.values()].filter((c) => c.type === 'ValueStream').map((c) => c.id)
  if (!streams.length) return []
  const own = new Set(streams)
  const below = new Forest()
  for (const type of parts)
    for (const r of relations)
      if (r.type === type && own.has(r.from) && own.has(r.to) && r.from !== r.to) below.add(r.from, r.to)
  const play = new Map<string, string[]>(streams.map((id) => [id, []]))
  for (const r of relations) {
    const direct = support.includes(r.type) && known.has(r.from) && own.has(r.to)
    const loose = r.type === 'Association' && known.has(r.to) && own.has(r.from)
    if (direct || (r.type === 'Association' && known.has(r.from) && own.has(r.to)))
      play.get(r.to)!.push(r.from)
    else if (loose) play.get(r.from)!.push(r.to)
  }
  const under = new Map<string, string[]>()
  for (const [child, parent] of below.parent) under.set(parent, [...(under.get(parent) ?? []), child])
  const all = (id: string): string[] => [...play.get(id)!, ...(under.get(id) ?? []).flatMap(all)]
  const arrows = relations.filter((r) => flows.includes(r.type))
  const nameOf = (id: string) => concepts.get(id)!.name || 'Stage'
  const item = (id: string, name: string, stages: readonly string[]): ItemInput => ({
    id,
    name,
    capabilities: stepsOf(stages.map(all)),
    stages: stages.map((s, i) => ({ name: nameOf(s), start: i, end: i + 1 })),
  })
  const items: ItemInput[] = []
  const tops = streams.filter((id) => !below.parent.has(id))
  const single = tops.filter((id) => !under.has(id))
  // Streams with arrows between them are the stages of one longer stream.
  const group = new Map(single.map((id) => [id, id]))
  const head = (id: string): string => {
    let at = id
    while (group.get(at) !== at) at = group.get(at)!
    return at
  }
  for (const r of arrows) if (group.has(r.from) && group.has(r.to)) group.set(head(r.to), head(r.from))
  const chains = new Map<string, string[]>()
  for (const id of single) chains.set(head(id), [...(chains.get(head(id)) ?? []), id])
  const first = new Map([...chains.values()].map((c) => [c[0], c]))
  for (const id of tops) {
    const stages = under.get(id)
    const chain = first.get(id)
    if (stages) items.push(item(id, nameOf(id), inOrder(stages, arrows)))
    else if (chain && chain.length > 1) {
      const order = inOrder(chain, arrows)
      items.push(item(id, nameOf(order[0]) + ' to ' + nameOf(order[order.length - 1]), order))
    } else if (chain) items.push({ id, name: nameOf(id), capabilities: [...new Set(all(id))] })
  }
  return items.filter((i) => i.capabilities?.length)
}

/**
 * Make a model from an ArchiMate file: the Model Exchange File Format, or the `.archimate` file of Archi.
 * Give the text or the bytes of the file.
 *
 * Composition and aggregation make the tree. Serving, flow and triggering become links. Applications,
 * technology, actors, roles, work packages and value streams become sets. A fault in the file never stops
 * the work: CapViz makes a choice, and tells it in `issues`.
 */
export async function fromArchimate(
  input: string | Uint8Array,
  options: ArchimateOptions = {},
): Promise<ModelInput> {
  let text: string
  if (typeof input === 'string') text = input
  else if (isZip(input)) {
    // Archi makes a ZIP file when the model has pictures.
    const entry = readZip(input, options).get('model.xml')
    if (!entry) throw new ModelError('not-archimate', 'This file has no ArchiMate model')
    text = xmlText(await entry.read())
  } else text = xmlText(input)
  const root = parseXml(text)
  const exchange = !!childOf(root, 'elements')
  if (root.name !== 'model' || (!exchange && !childOf(root, 'folder')))
    throw new ModelError('not-archimate', 'This XML file is not an ArchiMate model')
  return toModel(exchange ? readExchange(root, options.language) : readArchi(root), options)
}

function toModel(source: Source, options: ArchimateOptions): ModelInput {
  const { concepts } = source
  const issues: Issue[] = []
  const note = (code: string, message: string, id?: string) =>
    issues.push({ code, severity: 'warning', message, ...(id ? { id } : {}) })
  const some = (n: number) => n + (n === 1 ? ' capability' : ' capabilities')
  const ofType = (types: readonly string[]) => [...concepts.values()].filter((c) => types.includes(c.type))

  let capabilities = ofType(options.types ?? ['Capability'])
  if (!capabilities.length && !options.types) {
    capabilities = ofType(['BusinessFunction'])
    if (capabilities.length)
      note('functions', 'The file has no capabilities. CapViz uses its business functions as capabilities')
  }
  if (!capabilities.length)
    throw new ModelError(
      'no-capabilities',
      'This ArchiMate model has no capabilities and no business functions',
    )
  const known = new Set(capabilities.map((c) => c.id))
  const nameless = capabilities.filter((c) => !c.name).length
  if (nameless) note('no-name', some(nameless) + (nameless === 1 ? ' has' : ' have') + ' no name')

  const relations = throughJunctions(
    source.relations.filter((r) => concepts.has(r.from) && concepts.has(r.to)),
    concepts,
  )
  const nameOf = (id: string) => concepts.get(id)?.name || '(no name)'

  // The tree. A capability is a better parent than a group, and a composition is stronger than an aggregation.
  const groups = new Set(ofType(['Grouping']).map((c) => c.id))
  const forest = new Forest()
  const extra = new Map<string, string>()
  for (const parents of [known, groups])
    for (const type of parts)
      for (const { type: t, from, to } of relations) {
        if (t !== type || !parents.has(from) || !(known.has(to) || groups.has(to)) || from === to) continue
        const result = forest.add(from, to)
        if (result === 'second' && parents === known)
          note(
            'two-parents',
            nameOf(to) +
              ' has more than one parent. CapViz uses ' +
              nameOf(forest.parent.get(to)!) +
              ', not ' +
              nameOf(from),
            to,
          )
        if (result === 'loop')
          note(
            'parent-loop',
            nameOf(from) +
              ' and ' +
              nameOf(to) +
              ' contain each other. CapViz uses ' +
              nameOf(to) +
              ' as the parent',
            from,
          )
      }

  // Without a relation, a box inside another box in a view also shows the parent.
  let placed = 0
  const nest = (p: Place, inside: string | undefined) => {
    const own = p.element !== undefined && known.has(p.element) ? p.element : undefined
    if (own && inside && own !== inside && !forest.parent.has(own) && forest.add(inside, own) === 'new')
      placed++
    for (const c of p.children) nest(c, own ?? inside)
  }
  for (const v of source.views) nest(v, undefined)
  if (placed)
    note('tree-from-view', some(placed) + ' got a parent from a view, because no relation gives one')

  // Still a flat list: the boxes with a name in one view, or else the folders, become the domains.
  if (!forest.parent.size) {
    const inside = (p: Place, path: readonly Place[], found: Map<string, readonly Place[]>) => {
      if (p.element !== undefined && known.has(p.element)) {
        if (!found.has(p.element)) found.set(p.element, path)
      } else for (const c of p.children) inside(c, [...path, p], found)
      return found
    }
    const boxed = source.views
      .map((v) => {
        const found = new Map<string, readonly Place[]>()
        for (const c of v.children) inside(c, [], found)
        return new Map([...found].filter(([, path]) => path.length))
      })
      .sort((a, b) => b.size - a.size)[0]
    const filed = new Map<string, readonly Place[]>()
    for (const f of source.folders) inside(f, [], filed)
    const paths = [...filed.values()]
    // All capabilities are in the same first folders, such as Strategy. These tell nothing.
    let shared = 0
    while (paths.length && paths.every((p) => p.length > shared && p[shared] === paths[0][shared])) shared++
    const inFolders = new Map(
      [...filed].flatMap(([id, p]) => (p.length > shared ? [[id, p.slice(shared)]] : [])),
    )
    const fromView = (boxed?.size ?? 0) >= capabilities.length / 2
    const found = fromView ? boxed! : inFolders
    const made = new Map<Place, string>()
    for (const [id, path] of found) {
      let above: string | undefined
      for (const p of path) {
        const key = made.get(p) ?? 'group-' + (made.size + 1)
        if (!made.has(p)) {
          made.set(p, key)
          extra.set(key, p.name || nameOf(p.element ?? ''))
          if (above) forest.add(above, key)
        }
        above = key
      }
      if (above) forest.add(above, id)
    }
    if (made.size)
      note(
        fromView ? 'tree-from-view' : 'tree-from-folder',
        'No relation gives a tree. CapViz uses the ' +
          (fromView ? 'boxes in a view' : 'folders') +
          ' as the levels',
      )
  }

  // The properties become attributes, in the same way as the columns of a sheet.
  const members = [...extra.keys(), ...groups, ...known]
  const keys = [...new Set(members.flatMap((id) => concepts.get(id)?.properties.map(([k]) => k) ?? []))]
  const columns = keys.filter(Boolean).map((key) => {
    const cells = members.map((id) =>
      (concepts.get(id)?.properties ?? [])
        .filter(([k, v]) => k === key && v)
        .map(([, v]) => v)
        .join('; '),
    )
    return [key, values(key, cells)] as const
  })
  const table: Row[] = members.map((_, y) => Object.fromEntries(columns.map(([k, list]) => [k, list[y]])))
  const { rows, measures } = readUnits(table)
  const rowOf = new Map(members.map((id, i) => [id, rows[i]]))

  type Draft = CapabilityInput & { id: string; children?: Draft[] }
  const drafts = new Map<string, Draft>()
  for (const id of members) {
    const about = concepts.get(id)?.about
    drafts.set(id, {
      ...clean(rowOf.get(id)!),
      ...(about ? { description: about } : {}),
      id,
      name: extra.get(id) ?? nameOf(id),
    })
  }
  // Only the groups that hold a capability are in the tree.
  const useful = new Set<string>()
  for (const id of known)
    for (let p: string | undefined = id; p !== undefined && !useful.has(p); p = forest.parent.get(p))
      useful.add(p)
  const roots: Draft[] = []
  for (const id of members) {
    if (!useful.has(id)) continue
    const parent = forest.parent.get(id)
    if (parent === undefined) roots.push(drafts.get(id)!)
    else (drafts.get(parent)!.children ??= []).push(drafts.get(id)!)
  }

  const links: LinkInput[] = []
  for (const r of relations) {
    if (!useful.has(r.from) || !useful.has(r.to)) continue
    if (r.type !== 'Serving' && !flows.includes(r.type)) continue
    // A link to its own parent says nothing in a map.
    if (forest.within(r.from, r.to) || forest.within(r.to, r.from)) continue
    const delay = Number(r.properties.find(([k]) => plain(k) === 'delay')?.[1] || NaN)
    links.push({
      from: r.from,
      to: r.to,
      kind: r.type.toLowerCase(),
      ...(Number.isFinite(delay) ? { delay } : {}),
    })
  }

  const sets: Record<string, SetInput> = {}
  const next = new Map<string, string[]>()
  const near = new Map<string, Set<string>>()
  const touch = (id: string, capability: string) =>
    near.set(id, (near.get(id) ?? new Set()).add(capability))
  for (const r of relations) {
    if (support.includes(r.type)) next.set(r.from, [...(next.get(r.from) ?? []), r.to])
    if (r.type === 'Association' || parts.includes(r.type)) {
      if (known.has(r.to)) touch(r.from, r.to)
      if (known.has(r.from) && r.type === 'Association') touch(r.to, r.from)
    }
    if (r.type === 'Realization' || r.type === 'Influence') {
      if (known.has(r.from) && reasons.includes(concepts.get(r.to)?.type ?? '')) touch(r.to, r.from)
      if (known.has(r.to) && reasons.includes(concepts.get(r.from)?.type ?? '')) touch(r.from, r.to)
    }
  }
  for (const kind of kinds) {
    const items: ItemInput[] = []
    for (const c of ofType(Object.keys(kind.types))) {
      const found = new Set(near.get(c.id))
      let edge = [c.id]
      for (let step = 0; step < kind.steps; step++) {
        const to = new Set(edge.flatMap((id) => next.get(id) ?? []))
        for (const id of to) if (known.has(id)) found.add(id)
        edge = [...to].filter((id) => !known.has(id))
      }
      if (!found.size) continue
      const own = Object.fromEntries(c.properties.filter(([k]) => k && k !== '__proto__'))
      const pick = (words: readonly string[]) =>
        c.properties.find(([k, v]) => v && words.includes(plain(k)))?.[1]
      const layer = kind.types[c.type]
      const time = (words: readonly string[]) => /^\d{4}-\d{2}(-\d{2})?/.exec(pick(words) ?? '')?.[0]
      const [state, start, end] = [layer ? pick(states) : undefined, time(starts), time(ends)]
      items.push({
        ...own,
        ...(c.about ? { description: c.about } : {}),
        id: c.id,
        name: nameOf(c.id),
        capabilities: capabilities.filter((x) => found.has(x.id)).map((x) => x.id),
        ...(layer ? { layer } : {}),
        ...(state ? { state } : {}),
        ...(start ? { start } : {}),
        ...(end ? { end } : {}),
      } as ItemInput)
    }
    if (!items.length) continue
    const layers = Object.values(kind.types).filter((l) => l && items.some((i) => i.layer === l))
    sets[kind.id] = {
      label: kind.label,
      role: kind.role,
      ...(layers.length ? { layers } : {}),
      items,
    }
  }
  const journeys = journeysOf(source, relations, known)
  if (journeys.length) sets.journeys = { label: 'Value streams', role: 'journeys', items: journeys }

  const about = {
    name: options.name ?? (source.name || undefined),
    ...(source.about ? { description: source.about } : {}),
    ...(Object.keys(measures).length ? { measures } : {}),
  }
  const lists = withLists({ ...about, roots })
  // An element says more than a name in a property, so it is first.
  const allSets = { ...sets, ...lists.sets, ...sets }
  const allLinks = [...(lists.links ?? []), ...links]
  const told = [...issues, ...(lists.issues ?? [])]
  return {
    ...lists,
    ...(Object.keys(allSets).length ? { sets: allSets } : {}),
    ...(allLinks.length ? { links: allLinks } : {}),
    ...(told.length ? { issues: told } : {}),
  }
}
