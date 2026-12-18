import type { Capability, Model } from '../core/types.js'
import { LayoutError } from '../core/types.js'
import { asModel } from '../core/model.js'

type Destination = { parentId: string | null; index?: number }
type Edit =
  | ({ type: 'add'; node: Capability } & Destination)
  | ({ type: 'move'; nodeId: string } & Destination)
  | { type: 'remove'; nodeId: string }
  | { type: 'rename'; nodeId: string; name: string }
export interface Sequence {
  id: string
  name: string
  steps: { name: string; id: string; operations: Edit[] }[]
}
export type Dataset = Model & { editSequences?: Sequence[] }
type Mutable = { id: string; name: string; children?: Mutable[]; collapsed?: boolean }
function copy(n: Capability): Mutable {
  return { id: n.id, name: n.name, children: n.children?.map(copy), collapsed: n.collapsed }
}
function locate(nodes: Mutable[], target: string): { n: Mutable; list: Mutable[] } {
  const queue = [nodes]
  while (queue.length) {
    const list = queue.pop()!
    for (const n of list) {
      if (n.id === target) return { n, list }
      if (n.children) queue.push(n.children)
    }
  }
  throw new LayoutError('edit-target', 'Cannot find ' + target)
}
export function edit(input: Model, operations: Edit[]): Model {
  const roots = asModel(input).roots.map(copy)
  for (const op of operations) {
    let node: Mutable
    if (op.type === 'add') node = copy(op.node)
    else {
      const { n, list } = locate(roots, op.nodeId)
      if (op.type === 'rename') {
        n.name = op.name
        continue
      }
      list.splice(list.indexOf(n), 1)
      if (op.type === 'remove') continue
      node = n
    }
    const dest = op.parentId === null ? roots : (locate(roots, op.parentId).n.children ??= [])
    dest.splice(op.index ?? dest.length, 0, node)
  }
  return asModel({ name: input.name, roots })
}
export function steps(model: Model, seq: Sequence) {
  const results = [asModel(model)]
  for (const step of seq.steps) results.push(edit(results.at(-1)!, step.operations))
  return results
}
