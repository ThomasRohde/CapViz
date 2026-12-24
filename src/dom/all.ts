import { viewOf } from '../views/index.js'
import type { ViewId } from '../views/index.js'
import type { View } from '../views/view.js'
import { Mounted as Base, target } from './mount.js'
import type { MountOptions } from './mount.js'

/** A view in a page that knows each built-in view by its id. */
export class Mounted extends Base {
  protected override find(view: ViewId | View): View {
    return viewOf(view)
  }
}

/** Show a view in an element of a page. */
export function mount(element: HTMLElement | string, options: MountOptions): Mounted {
  return new Mounted(target(element), options)
}
