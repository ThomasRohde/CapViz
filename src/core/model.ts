import { LayoutError } from './types.js'
import type { Capability, Input, Model, Options, Settings } from './types.js'

export const frames = {
  '16:9': { width: 1600, height: 900 },
  '4:3': { width: 1200, height: 900 },
  '1:1': { width: 1000, height: 1000 },
  A4: { width: 1400, height: 990 },
}
export const defaults: Settings = {
  algorithm: 'capviz',
  frame: frames['16:9'],
  leafWidth: 176,
  leafHeight: 64,
  padding: 10,
  gap: 8,
  titleHeight: 40,
  fontSize: 14,
  depth: 0,
  collapsed: [],
  frontier: 24,
  budget: 800000,
  revision: 'flush',
  neighbourRetention: true,
  locks: [],
}
const invalidXml = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/u
export function settings(input: Options = {}): Settings {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new LayoutError('invalid-option', 'Expected an options object')
  for (const key of Object.keys(input))
    if (!Object.hasOwn(defaults, key) && key !== 'maxWidth' && key !== 'previous')
      throw new LayoutError('unsupported-option', 'Unsupported option ' + key)
  const result = { ...defaults }
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    if (input[key] !== undefined) Object.assign(result, { [key]: input[key] })
  }
  if (input.maxWidth !== undefined) result.maxWidth = input.maxWidth
  const check = (name: string, value: number, min = 1, max = 1e7) => {
    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new LayoutError('invalid-option', 'Expected ' + name + ' from ' + min + ' to ' + max)
  }
  if (!['balanced', 'ordered', 'matched', 'capviz'].includes(result.algorithm))
    throw new LayoutError('invalid-algorithm', 'Unknown algorithm')
  if (
    ![
      'initial',
      'cohesion',
      'guidesTrial',
      'guides',
      'hierarchy',
      'stable',
      'flush',
      'adaptive',
      'auto',
    ].includes(result.revision) ||
    typeof result.neighbourRetention !== 'boolean'
  )
    throw new LayoutError('invalid-option', 'Unknown search configuration')
  if (result.revision === 'auto' && result.algorithm !== 'capviz')
    throw new LayoutError('invalid-option', 'Auto requires the capviz algorithm')
  if (!Array.isArray(result.locks) || result.locks.length)
    throw new LayoutError(
      'unsupported-constraint',
      'Hard placement locks are not supported. Use previous for soft placement preferences.',
    )
  check('frame width', result.frame?.width)
  check('frame height', result.frame?.height)
  for (const key of ['leafWidth', 'leafHeight', 'titleHeight'] as const) check(key, result[key])
  for (const key of ['gap', 'padding', 'depth'] as const) check(key, result[key], 0)
  check('fontSize', result.fontSize, 6, 128)
  check('frontier', result.frontier, 4, 64)
  check('budget', result.budget, 0, 5000000)
  if (result.maxWidth !== undefined) check('maxWidth', result.maxWidth)
  if (!Array.isArray(result.collapsed) || result.collapsed.some((id) => typeof id !== 'string'))
    throw new LayoutError('invalid-option', 'collapsed must contain IDs')
  return {
    ...result,
    frame: { width: result.frame.width, height: result.frame.height },
    collapsed: [...result.collapsed],
    locks: [],
  }
}

export function asModel(input: Input): Model {
  if (!input || typeof input !== 'object')
    throw new LayoutError('invalid-model', 'Expected a model, tree or array of roots')
  const roots = Array.isArray(input)
    ? input
    : 'roots' in input
      ? input.roots
      : 'tree' in input
        ? [input.tree]
        : [input as Capability]
  if (!Array.isArray(roots) || !roots.length)
    throw new LayoutError('invalid-model', 'At least one root is required')
  const seen = new Set<string>()
  const stack: Capability[] = [...roots]
  while (stack.length) {
    const n = stack.pop()!
    if (!n || typeof n.id !== 'string' || !n.id.trim() || typeof n.name !== 'string' || !n.name.trim())
      throw new LayoutError('invalid-node', 'Each capability needs a non-empty string id and name')
    if (invalidXml.test(n.name) || invalidXml.test(n.id))
      throw new LayoutError('invalid-text', 'Invalid XML character in capability id or name', n.id)
    if (seen.has(n.id))
      throw new LayoutError('duplicate-id', 'Duplicate or cyclic capability ' + n.id, n.id)
    seen.add(n.id)
    if (n.collapsed !== undefined && typeof n.collapsed !== 'boolean')
      throw new LayoutError('invalid-node', 'Expected a boolean collapsed flag', n.id)
    if (n.children !== undefined) {
      if (!Array.isArray(n.children))
        throw new LayoutError('invalid-children', 'Expected an array of children', n.id)
      for (const c of n.children) stack.push(c)
    }
  }
  const name = 'name' in input && typeof input.name === 'string' ? input.name : 'Capability model'
  if (invalidXml.test(name)) throw new LayoutError('invalid-text', 'Invalid XML character in model name')
  return { name, ...('id' in input && typeof input.id === 'string' ? { id: input.id } : {}), roots }
}
export interface Branch {
  id: string
  name: string
  depth: number
  parentId: string | null
  children: Branch[]
  collapsed: boolean
}
export function hierarchy(input: Input, o: Settings) {
  const model = asModel(input),
    collapsed = new Set(o.collapsed)
  const root: Branch = {
    id: '',
    name: model.name || 'Capability model',
    depth: 0,
    parentId: null,
    children: [],
    collapsed: false,
  }
  const branches = [root]
  const pending = model.roots.map((c) => ({ c, parent: root })).reverse()
  while (pending.length) {
    const { c, parent } = pending.pop()!
    const depth = parent.depth + 1
    const hidden =
      !!c.children?.length && (!!c.collapsed || collapsed.has(c.id) || (!!o.depth && depth >= o.depth))
    const n: Branch = {
      id: c.id,
      name: c.name,
      depth,
      parentId: parent.id || null,
      children: [],
      collapsed: hidden,
    }
    branches.push(n)
    parent.children.push(n)
    if (!hidden && c.children)
      for (let i = c.children.length - 1; i >= 0; i--) pending.push({ c: c.children[i], parent: n })
  }
  return { root, branches }
}
