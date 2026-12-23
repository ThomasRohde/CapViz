import type { Scene } from './frame.js'
import type { Mark } from './node.js'

const geometry = ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'd']

/**
 * The shape of a capability in a drawing, without a colour. Use it for your own marks:
 * `over: (scene) => [outline(scene, 'pricing', { fill: 'none', stroke: 'red' })!]`.
 */
export function outline(scene: Scene, id: string, attrs: Mark['attrs'] = {}): Mark | undefined {
  const visit = (mark: Mark, moves: string[], inside: boolean): Mark | undefined => {
    const own = mark.attrs.transform ? [...moves, String(mark.attrs.transform)] : moves
    const here = inside || mark.attrs['data-cap'] === id
    if (here && mark.attrs['data-mark'] !== undefined) {
      const shape = Object.fromEntries(
        geometry.filter((key) => mark.attrs[key] !== undefined).map((key) => [key, mark.attrs[key]]),
      )
      return {
        tag: mark.tag,
        attrs: { ...shape, ...(own.length ? { transform: own.join(' ') } : {}), ...attrs },
        children: [],
      }
    }
    for (const child of mark.children) {
      const found = typeof child === 'string' ? undefined : visit(child, own, here)
      if (found) return found
    }
    return undefined
  }
  for (const mark of scene.marks) {
    const found = visit(mark, [], false)
    if (found) return found
  }
  return undefined
}
