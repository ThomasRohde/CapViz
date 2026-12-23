import { Atlas, createAtlas } from '../model/atlas.js'
import type { AtlasInput, Node } from '../model/types.js'
import { drawView } from '../scene/frame.js'
import type { DrawOptions, Scene } from '../scene/frame.js'
import { makeTheme, pick } from '../scene/theme.js'
import { viewOf, views } from '../views/index.js'
import { count, families, support } from '../views/view.js'
import type { View } from '../views/view.js'
import { breathe, pptxType, toPptxBytes } from './pptx.js'
import type { Cover, PptxOptions, SlideInput, SlideLink } from './pptx.js'
import { slideSize } from './size.js'

export interface DeckOptions extends Omit<PptxOptions, 'cover'> {
  /** The views in their order. The default is each view that has all its data. */
  views?: readonly (string | View)[]
  /** The first slide, the parts of it that you want to change, or `false` for no first slide. */
  cover?: false | Partial<Cover>
  /**
   * One more slide for each domain, with what is inside it. `true` uses the capability map, and you can give
   * a different view. Without this option, a model gets them when it has more capabilities than one map can
   * show with readable names.
   */
  parts?: boolean | string | View
  /** Options for one view, such as its parameters or its data. */
  draw?: (view: View) => DrawOptions | undefined
}

/** How much smaller a picture on a slide is than the 1200 by 800 pixels that the limit of a view is for. */
const share = (slideSize.width * slideSize.height) / (1200 * 800)
/** A map of one domain has larger names, because there is a slide for each of them. */
const partShare = 0.7
const limitOf = (view: View) => Math.floor(((view as { limit?: number }).limit ?? 200) * share)

/** The number of capabilities that a drawing shows, for each level from 1. */
function shownAt(atlas: Atlas): number[] {
  const depth = Math.max(...atlas.nodes.map((n) => n.depth))
  const out = Array.from({ length: depth }, () => 0)
  for (const n of atlas.nodes)
    for (let l = n.depth; l <= (n.children.length ? n.depth : depth); l++) out[l - 1]++
  return out
}

/** The same model at different levels. A level is made one time only. */
function levelsOf(atlas: Atlas) {
  const sizes = shownAt(atlas)
  const made = new Map<number, Atlas>([[sizes.length, atlas]])
  return {
    depth: sizes.length,
    /**
     * The deepest level that has room for the names. When that level is almost empty, a little too much is
     * better: 130 names on a slide say more than 12.
     */
    fit(limit: number) {
      let level = sizes.length
      while (level > 1 && sizes[level - 1] > limit) level--
      if (sizes[level] <= 1.4 * limit && sizes[level - 1] < 0.2 * limit) level++
      if (!made.has(level)) made.set(level, atlas.with({ level }))
      return { atlas: made.get(level)!, level }
    },
  }
}

const below = (n: Node): number => n.children.reduce((sum, c) => sum + 1 + below(c), 0)

/** What a view says, without the size of the model. That sentence counts only the visible capabilities. */
const others = (scene: Scene) =>
  scene.findings.map((f) => f.text).filter((t) => !/^The (model|map) has [\d,]+ /.test(t))
const shown = (atlas: Atlas, level: number, hidden: number) =>
  `This slide shows ${count(atlas.leaves.length, 'capability')} at level ${level}. ` +
  (hidden === 1
    ? '1 more capability is below them.'
    : count(hidden, 'more capability', 'more capabilities') + ' are below them.')

/** The slides of a model, ready for `toPptx`: one for each view, with the source, the names and the links. */
export async function deckSlides(
  model: Atlas | AtlasInput,
  options: DeckOptions = {},
): Promise<{ slides: SlideInput[]; cover?: Cover }> {
  const atlas = model instanceof Atlas ? model : createAtlas(model)
  const theme = makeTheme(options.theme)
  const names = new Map(atlas.nodes.map((n) => [n.id, n.name]))
  const levels = levelsOf(atlas)
  const at = new Map<View, ReturnType<typeof levels.fit>>()
  const list = (options.views?.map(viewOf) ?? views).filter((v) => {
    const fitted = levels.fit(limitOf(v))
    at.set(v, fitted)
    // A view that the caller asks for by name gives its own error when it has no data.
    return options.views || support(fitted.atlas, v, options.draw?.(v)?.encode).ready
  })
  const plan = viewOf('map')
  const partView =
    typeof options.parts === 'object' || typeof options.parts === 'string' ? viewOf(options.parts) : plan
  const wanted = options.parts ?? levels.fit(limitOf(plan)).level < levels.depth
  const parts = wanted ? atlas.domains.filter((d) => d.children.length) : []
  const total = list.length + parts.length
  let done = 0
  const step = async (title: string) => {
    options.onProgress?.(done++, 2 * total, title)
    await breathe()
  }
  const draw = (a: Atlas, v: View) =>
    drawView(a, v, { ...slideSize, theme: options.theme, ...options.draw?.(v) })
  const place = (v: View, name: string, level: number) =>
    v.title + ', ' + name + (level < levels.depth ? '. Level ' + level + ' of ' + levels.depth : '')

  const slides: SlideInput[] = []
  for (const v of list) {
    await step(v.title)
    const { atlas: a, level } = at.get(v)!
    const scene = draw(a, v)
    const links = parts.flatMap((d): SlideLink[] => {
      const box = scene.places.get(d.id)
      return box ? [{ to: 'part ' + d.id, label: d.name, box }] : []
    })
    const hidden = atlas.nodes.length - a.nodes.length
    const said = others(scene)
    slides.push({
      scene,
      id: 'view ' + v.id,
      ...(hidden && said.length < scene.findings.length
        ? { findings: [shown(a, level, hidden), ...said] }
        : {}),
      label: place(v, atlas.name, level),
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
    const part = levelsOf(atlas.with({ focus: d.id }))
    const { atlas: a, level } = part.fit(limitOf(partView) * partShare)
    if (!support(a, partView, options.draw?.(partView)?.encode).ready) continue
    const scene = draw(a, partView)
    const hidden = below(d) - a.nodes.length
    inside.push({
      scene,
      id: 'part ' + d.id,
      title: 'What is inside ' + d.name + '?',
      label: place(partView, atlas.name, level + d.depth),
      findings: [
        d.name + ' has ' + count(below(d), 'capability') + ' in ' + count(d.children.length, 'group') + '.',
        ...(hidden ? [shown(a, level + d.depth, hidden)] : []),
        ...others(scene),
      ],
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

  const many = parts.length > 0
  const size = (d: Node) => (many ? below(d) + 1 : d.leaves.length)
  const all = atlas.domains.reduce((sum, d) => sum + size(d), 0)
  const cover: Cover = {
    title: atlas.name,
    subtitle: [
      count(all, 'capability') + ' in ' + count(atlas.domains.length, 'domain'),
      many ? count(levels.depth, 'level') : 'seen in ' + count(list.length, 'way'),
    ].join(many ? ' and ' : ', '),
    ...(atlas.source && atlas.source !== atlas.name ? { note: atlas.source } : {}),
    blocks: atlas.domains.map((d) => ({
      name: d.name,
      color: pick(theme.domains, d.index, theme.ink),
      count: size(d),
    })),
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
