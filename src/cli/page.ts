import type { DrawOptions, Scene, View } from '../capviz.js'
import { compose, viewsPage } from '../answer/page.js'
import type { Page, PageOptions } from '../answer/page.js'
import type { Source } from './files.js'
import { host } from './kit.js'

export interface Shown {
  view: View
  options: Pick<DrawOptions, 'params' | 'encode' | 'detail'>
  doubts: readonly string[]
  /** The words of the user for this view, in place of its question. */
  title?: string
  /** Sentences of the user for this view. */
  texts?: readonly string[]
  scene?: Scene
}

/**
 * One HTML file with live views, the model, the library and the fonts. It needs no server and no network. When the
 * user opened a part of the model, the file has nothing of the rest.
 */
export function page(
  source: Source,
  shown: readonly Shown[],
  options: DrawOptions,
  title?: string,
  texts: readonly string[] = [],
  share: PageOptions['share'] = 'all',
): Page {
  const { atlas } = source
  const several = shown.length > 1
  const shots = shown.map(({ view, options: look, title, texts, scene }) => ({
    id: view.id,
    view,
    look,
    headline: (several && title) || view.question,
    texts: several ? texts : [],
    scene,
  }))
  const { width, height, theme } = options
  const words = { kind: 'views' as const, title, texts, source: atlas.source }
  const made = compose(atlas, shots, { width, height }, { share, theme, part: true }, words)
  return { html: viewsPage(host(), made), holds: made.holds, left: made.left }
}
