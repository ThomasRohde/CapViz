import { attrText } from '../scene/node.js'
import type { Mark } from '../scene/node.js'

const space = 'http://www.w3.org/2000/svg'

/** Make real SVG elements from marks. All text goes in as text, never as markup. */
export function create(mark: Mark | string): globalThis.Node {
  if (typeof mark === 'string') return document.createTextNode(mark)
  const el = document.createElementNS(space, mark.tag)
  for (const k in mark.attrs) {
    const v = mark.attrs[k]
    if (k !== 'xmlns' && v !== undefined && v !== null && v !== false) el.setAttribute(k, attrText(v))
  }
  for (const c of mark.children) el.append(create(c))
  return el
}

/**
 * Change the elements of one drawing into the next one. Only what is different changes, so a
 * parameter can move at the speed of a slider, and a colour can fade in CSS.
 */
export function patch(el: Element, from: Mark, to: Mark) {
  for (const k in from.attrs) if (to.attrs[k] == null || to.attrs[k] === false) el.removeAttribute(k)
  for (const k in to.attrs) {
    const v = to.attrs[k]
    if (k !== 'xmlns' && v !== undefined && v !== null && v !== false && v !== from.attrs[k])
      el.setAttribute(k, attrText(v))
  }
  const a = from.children,
    b = to.children
  for (let i = 0; i < b.length; i++) {
    const old = a[i],
      next = b[i]
    const node = el.childNodes[i]
    if (old === undefined) el.append(create(next))
    else if (typeof old === 'string' && typeof next === 'string') {
      if (old !== next) node.textContent = next
    } else if (
      typeof old !== 'string' &&
      typeof next !== 'string' &&
      old.tag === next.tag &&
      same(old, next)
    )
      patch(node as Element, old, next)
    else node.replaceWith(create(next))
  }
  for (let i = a.length - 1; i >= b.length; i--) el.childNodes[i].remove()
}
/** Two groups for different capabilities are not the same element. */
const same = (a: Mark, b: Mark) => a.attrs['data-cap'] === b.attrs['data-cap']
