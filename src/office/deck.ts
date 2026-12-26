import { Atlas, createAtlas } from '../model/atlas.js'
import type { AtlasInput, Node } from '../model/types.js'
import { drawView } from '../scene/frame.js'
import type { DrawOptions, Scene } from '../scene/frame.js'
import { makeTheme, pick } from '../scene/theme.js'
import { viewOf, views } from '../views/index.js'
import type { ViewId } from '../views/index.js'
import { count, families, support } from '../views/view.js'
import type { View } from '../views/view.js'
import { templateLook } from './company.js'
import { breathe, pptxType, toPptxBytes } from './pptx.js'
import type { Cover, PptxOptions, SlideInput, SlideLink } from './pptx.js'
import { slideAtlas, slideScene } from './fit.js'
import { slideSize } from './size.js'

export interface DeckOptions extends Omit<PptxOptions, 'cover'> {
  /** The views in their order. The default is each view that has all its data. */
  views?: readonly (ViewId | View)[]
  /** The first slide, the parts of it that you want to change, or `false` for no first slide. */
  cover?: false | Partial<Cover>
  /**
   * One more slide for each domain, with what is inside it. `true` uses the capability map, and you can give
   * a different view. Without this option, a model gets them when it has more capabilities than one map can
   * show with readable names.
   */
  parts?: boolean | ViewId | View
  /** The headline of the slide for a view. Without it, the headline is the question of the view. */
  title?: (view: View) => string | undefined
  /** Your own sentences at the side of the slide for a view, in place of what the data says. */
  findings?: (view: View) => readonly string[] | undefined
  /** Options for one view, such as its parameters or its data. */
  draw?: (view: View) => DrawOptions | undefined
}

const levelOf = (atlas: Atlas) => Math.min(atlas.options.level ?? Infinity, atlas.levels.length)

/**
 * The slides of a model, ready for `toPptx`: one for each view, with the source, the names and the links. With
 * a template, the drawings have its colours, its fonts and the size of its slides.
 */
export async function deckSlides(
  model: Atlas | AtlasInput,
  options: DeckOptions = {},
): Promise<{ slides: SlideInput[]; cover?: Cover }> {
  const atlas = model instanceof Atlas ? model : createAtlas(model)
  // The pictures have the colours and the size of the template. A theme of the caller is stronger.
  const look = options.template && (await templateLook(options.template))
  const given = options.theme ?? look?.theme
  const theme = makeTheme(given)
  const size = look?.picture ?? slideSize
  /** The atlas that a view shows on a slide, at the level that has readable names there. */
  const fitted = (a: Atlas, view: View, o?: DrawOptions) => slideAtlas(a, view, size, o)
  const names = new Map(atlas.nodes.map((n) => [n.id, n.name]))
  const depth = atlas.levels.length
  const list = (options.views?.map(viewOf) ?? views).filter((v) => {
    const own = options.draw?.(v)
    // A view that the caller asks for by name gives its own error when it has no data.
    return options.views || support(fitted(atlas, v, own), v, own?.encode).ready
  })
  const plan = viewOf('map')
  const partView =
    typeof options.parts === 'object' || typeof options.parts === 'string' ? viewOf(options.parts) : plan
  const wanted = options.parts ?? levelOf(fitted(atlas, plan)) < depth
  const parts = wanted ? atlas.domains.filter((d) => d.children.length) : []
  const total = list.length + parts.length
  let done = 0
  const step = async (title: string) => {
    options.onProgress?.(done++, 2 * total, title)
    await breathe()
  }
  // A picture with a size of its own is the wish of the caller, so it stays as it is.
  const draw = (a: Atlas, v: View) => {
    const own = options.draw?.(v)
    return own?.width || own?.height
      ? drawView(a, v, { ...size, theme: given, ...own })
      : slideScene(a, v, size, { theme: given, ...own })
  }
  const place = (v: View, name: string, level: number) =>
    v.title + ', ' + name + (level < depth ? '. Level ' + level + ' of ' + depth : '')

  const slides: SlideInput[] = []
  for (const v of list) {
    await step(v.title)
    const scene = draw(atlas, v)
    const level = levelOf(scene.atlas)
    const links = parts.flatMap((d): SlideLink[] => {
      const box = scene.places.get(d.id)
      return box ? [{ to: 'part ' + d.id, label: d.name, box }] : []
    })
    const title = options.title?.(v)
    const findings = options.findings?.(v)
    slides.push({
      scene,
      id: 'view ' + v.id,
      ...(title && { title }),
      ...(findings && { findings }),
      // The headline of the caller replaces the question, so the name of the view says nothing there.
      label: title ? place(v, atlas.name, level).slice(v.title.length + 2) : place(v, atlas.name, level),
      source: atlas.source,
      section: families[v.family],
      names,
      links,
    })
  }

  // The parts come after the first slide that has a place to click for each of them, or at the end.
  const overview = Math.max(
    0,
    slides.findIndex((s) => s.links!.length === parts.length),
  )
  const inside: SlideInput[] = []
  for (const d of parts) {
    await step(d.name)
    const a = atlas.with({ focus: d.id })
    const own = options.draw?.(partView)
    if (!support(fitted(a, partView, own), partView, own?.encode).ready) continue
    const scene = draw(a, partView)
    const level = levelOf(scene.atlas)
    const said = scene.findings.map((f) => f.text)
    // The map tells the size of the part itself.
    if (partView !== plan)
      said.unshift(
        d.name +
          ' has ' +
          count(atlas.size(d), 'capability') +
          ' in ' +
          count(d.children.length, 'part') +
          '.',
      )
    inside.push({
      scene,
      id: 'part ' + d.id,
      title: 'What is inside ' + d.name + '?',
      label: place(partView, atlas.name, level + d.depth),
      findings: said,
      source: atlas.source,
      section: 'Domain by domain',
      names,
      links: slides[overview] ? [{ to: slides[overview].id!, label: 'Back to the overview' }] : [],
    })
  }
  if (inside.length && slides[overview])
    slides[overview] = { ...slides[overview], section: inside[0].section }
  slides.splice(overview + 1, 0, ...inside)
  if (options.cover === false) return { slides }

  const many = parts.length > 0 && atlas.total > 200
  const countOf = (d: Node) => (many ? atlas.size(d) + 1 : d.leaves.length)
  const all = atlas.domains.reduce((sum, d) => sum + countOf(d), 0)
  const cover: Cover = {
    title: atlas.name,
    subtitle: [
      count(all, 'capability') + ' in ' + count(atlas.domains.length, atlas.topLevel),
      many ? count(depth, 'level') : 'seen in ' + count(list.length, 'way'),
    ].join(many ? ' and ' : ', '),
    ...(atlas.source && atlas.source !== atlas.name ? { note: atlas.source } : {}),
    blocks: atlas.domains.map((d) => ({
      name: d.name,
      color: d.color ?? pick(theme.domains, d.tone, theme.ink),
      count: countOf(d),
    })),
    block: atlas.topLevel,
    ...options.cover,
  }
  return { slides, cover }
}

/**
 * Make a PowerPoint file from a model: a first slide, and one slide for each view that has all its data. A
 * large model goes by level: each view shows the deepest level that a person can read, and each domain has a
 * slide of its own.
 */
export async function toDeck(model: Atlas | AtlasInput, options: DeckOptions = {}): Promise<Blob> {
  return new Blob([(await toDeckBytes(model, options)) as BlobPart], { type: pptxType })
}

/** The same as `toDeck`, but the result is bytes. Use it in Node to write a file. */
export async function toDeckBytes(
  model: Atlas | AtlasInput,
  options: DeckOptions = {},
): Promise<Uint8Array> {
  const { slides, cover } = await deckSlides(model, options)
  const { onProgress } = options
  return toPptxBytes(slides, {
    ...options,
    cover,
    onProgress: onProgress && ((done, total, title) => onProgress(total + done, 2 * total, title)),
  })
}
