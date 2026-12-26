import { levelLabel } from '../model/count.js'
import { stillGuide } from '../scene/frame.js'
import type { Scene } from '../scene/frame.js'
import type { Box } from '../scene/geometry.js'
import { makeTheme } from '../scene/theme.js'
import type { ThemeInput } from '../scene/theme.js'
import { companyDesign } from './company.js'
import { describe, Parts } from './design.js'
import type { Page } from './design.js'
import { mostPoints, notesXml, ownDesign } from './own.js'
import { pathTo } from './package.js'
import { toPlainSvg, toShapes } from './picture.js'
import { declaration, frameXml, I, inch, inherit, jump, relations, spaces, tree } from './slide.js'
import type { Spot } from './slide.js'
import { xmlEscape } from './xml.js'
import { writeZip } from './zip.js'

/** One slide with a view. Each part has a value from the scene when you leave it out. */
export interface SlideInput {
  scene: Scene
  /** The title. The default is the question of the view. */
  title?: string
  /** The small line above the title. The default is the name of the view. */
  label?: string
  /** The sentences beside the picture. The default is the findings. An empty list gives the picture all the room. */
  findings?: readonly string[]
  /** One line below the picture, about the data. */
  source?: string
  /** The speaker notes. The default tells how to read the view. */
  notes?: string
  /** The section of the deck, for the overview in PowerPoint. */
  section?: string
  /** The names of the capabilities by their id, for the list of shapes. */
  names?: ReadonlyMap<string, string>
  /** A name for this slide, for the links of the other slides. */
  id?: string
  /** The places that a person can click in a slide show, to go to another slide. */
  links?: readonly SlideLink[]
}

export interface SlideLink {
  /** The `id` of the other slide. A link to a slide that is not in the file is left out. */
  to: string
  label: string
  /** The place in the drawing. Without it, the label is a small text at the top right of the slide. */
  box?: Box
}

/** A slide with sentences and no picture, such as the answer on one page. */
export interface TextSlide {
  title: string
  /** The small line above the title. */
  label?: string
  /** One sentence above the others, in larger letters: the answer that the others give reasons for. */
  lead?: {
    text: string
    /** The `id` of the slide that shows it, when one slide does. */
    to?: string
  }
  /** 3 to 8 sentences look best. More than 8 go on to a second slide. */
  points: readonly {
    text: string
    /** A smaller line below it. */
    more?: string
    /**
     * The `id` of the slide that tells more. In a slide show, a click on the sentence goes there. In a
     * template, where all sentences are one text, an arrow after the sentence goes there.
     */
    to?: string
  }[]
  source?: string
  notes?: string
  section?: string
  id?: string
}

export interface Cover {
  title: string
  subtitle?: string
  /** One line at the bottom, for example the source of the data. */
  note?: string
  /** One entry for each domain. The slide shows each capability as a small square. */
  blocks?: readonly { name: string; color: string; count: number }[]
  /** What one entry is. The default is `domain`. */
  block?: string
}

export interface PptxOptions {
  /** The first slide. Without it, the file has only the views. */
  cover?: Cover
  /**
   * A presentation or a template of a company (.pptx or .potx). The slides then go on its layouts, with its
   * fonts, colours, logo and slide size, and without its old slides and macros. Draw with the theme and the
   * size that `templateLook` gives.
   */
  template?: Uint8Array
  /** The colours of the file. A template has its own. The default is `light`, or `dark` when all scenes are dark. */
  theme?: ThemeInput
  /**
   * `svg` gives one sharp picture for each view. In PowerPoint, "Convert to shape" changes it into shapes.
   * `shapes` gives shapes and texts that a person can edit at once, and needs no PNG. The default is `svg`,
   * and `shapes` where there is no way to make a PNG, such as in Node without `png`.
   */
  picture?: 'svg' | 'shapes'
  /**
   * Make a PNG from an SVG text. Old versions of PowerPoint and other programs show this picture. In a
   * browser, CapViz makes it. In Node, give a function, for example with `sharp`.
   */
  png?: (svg: string, width: number, height: number) => Promise<Uint8Array> | Uint8Array
  /** The name in the properties of the file. */
  author?: string
  /** The date in the properties of the file. The same date and input always give the same bytes. */
  date?: Date
  onProgress?: (done: number, total: number, title: string) => void
}

export const pptxType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

const guideOf = (scene: Scene, findings: readonly string[]) => {
  const set = scene.params.map((p) => {
    const v = scene.values[p.key]
    const named = p.type === 'choice' ? (p.options.find((o) => o.value === v)?.label ?? v) : v
    return p.label + ': ' + named + (p.type === 'range' && p.unit ? ' ' + p.unit : '')
  })
  return [
    'How to read it: ' + stillGuide(scene.view.guide),
    ...(findings.length
      ? ['What it says: ' + findings.map((f) => (/[.!?…]$/.test(f.trim()) ? f : f + '.')).join(' ')]
      : []),
    ...(set.length ? ['Settings: ' + set.join(', ') + '.'] : []),
  ].join('\n')
}

/** Make a PNG in a browser. */
async function browserPng(svg: string, width: number, height: number): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    // In the normal memory, because Safari can give no file from a canvas in the graphics processor.
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(image, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    if (!blob) throw new Error('The browser could not make the PNG file')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** A place to click over a picture. */
const linkShape = (label: string, id: number, rel: string, spot: Spot) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xmlEscape('Link: ' + label)}">${jump(rel)}</p:cNvPr>` +
  `<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frameXml(spot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
  // PowerPoint ignores a click on a shape with no fill at all.
  '<a:solidFill><a:schemeClr val="bg1"><a:alpha val="0"/></a:schemeClr></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>'

/** Let the page show its progress between two slides. */
export const breathe = () => new Promise<void>((done) => setTimeout(done))

type Slide = SlideInput | TextSlide
const isScene = (s: Scene | Slide): s is Scene => 'marks' in s

/** A slide has room for some sentences. The others go on to the next slide, with the same title. */
function onePage(slide: Slide): Slide[] {
  if (!('points' in slide) || slide.points.length <= mostPoints) return [slide]
  const { id, notes, points, title, lead, ...rest } = slide
  const pages = Math.ceil(points.length / mostPoints)
  const each = Math.ceil(points.length / pages)
  return Array.from({ length: pages }, (_, i) => ({
    ...rest,
    title: title + ' (' + (i + 1) + ' of ' + pages + ')',
    points: points.slice(i * each, (i + 1) * each),
    ...(!i && id !== undefined && { id }),
    ...(!i && lead && { lead }),
    ...(!i && notes !== undefined && { notes }),
  }))
}

async function build(input: readonly (Scene | Slide)[], options: PptxOptions): Promise<Uint8Array> {
  const slides = input.flatMap((s): Slide[] => (isScene(s) ? [{ scene: s }] : onePage(s)))
  const { cover } = options
  if (!slides.length && !cover) throw new RangeError('A presentation needs one slide or more')
  const scenes = slides.flatMap((s) => ('scene' in s ? [s.scene] : []))
  const dark = scenes.length > 0 && scenes.every((s) => s.dark)
  const png = options.png ?? (typeof document === 'undefined' ? undefined : browserPng)
  const native = options.picture === 'shapes' || (!options.picture && !png)
  if (!native && !png)
    throw new Error(
      "A picture needs a PNG for older programs. Give the option `png`, or use `picture: 'shapes'`",
    )
  const design = options.template
    ? await companyDesign(options.template)
    : ownDesign(makeTheme(options.theme ?? (dark ? 'dark' : 'light')))

  const parts = new Parts()
  const sections: { name: string; ids: number[] }[] = []
  const list: string[] = []
  let noted = 0
  const nameOf = (n: number) => 'ppt/slides/slide' + n + '.xml'
  /** Add a slide. The first link of `links` is free for its layout. */
  const register = (section: string | undefined, page: Page, links: [string, string][], notes?: string) => {
    const n = list.length + 1
    const file = nameOf(n)
    list.push(file)
    const name = section ?? sections[sections.length - 1]?.name ?? 'Views'
    if (sections[sections.length - 1]?.name !== name) sections.push({ name, ids: [] })
    sections[sections.length - 1].ids.push(255 + n)
    const all: [string, string][] = [['slideLayout', pathTo(file, page.layout)], ...links.slice(1)]
    parts.part(
      file,
      'presentationml.slide',
      declaration + `<p:sld ${spaces}><p:cSld>${tree(page.shapes)}</p:cSld>${page.map ?? inherit}</p:sld>`,
    )
    if (page.full) notes = [`The complete title: ${page.full}`, notes].filter(Boolean).join('\n')
    if (notes) {
      const own = 'ppt/notesSlides/notesSlide' + n + '.xml'
      all.push(['notesSlide', pathTo(file, own)])
      parts.part(own, 'presentationml.notesSlide', notesXml(notes))
      parts.add(
        'ppt/notesSlides/_rels/notesSlide' + n + '.xml.rels',
        relations([
          ['notesMaster', pathTo(own, design.notesMaster)],
          ['slide', pathTo(own, file)],
        ]),
      )
      noted++
    }
    parts.add('ppt/slides/_rels/slide' + n + '.xml.rels', relations(all))
  }

  const first = cover ? 2 : 1
  const numberOf = new Map(slides.flatMap((s, i): [string, number][] => (s.id ? [[s.id, i + first]] : [])))
  if (cover) register('Start', design.cover(cover), [['', '']])
  for (const [i, s] of slides.entries()) {
    const number = i + first
    const links: [string, string][] = [['', '']]
    const link = (type: string, target: string) => 'rId' + links.push([type, target])
    /** The relation to another slide of the file. */
    const go = (to: string | undefined) => {
      const target = to === undefined ? undefined : numberOf.get(to)
      return target && target !== number ? link('slide', 'slide' + target + '.xml') : undefined
    }
    if ('points' in s) {
      options.onProgress?.(i, slides.length, s.title)
      const rels = s.points.map((p) => go(p.to))
      const leadRel = go(s.lead?.to)
      register(s.section, design.text({ ...s, number, rels, ...(leadRel && { leadRel }) }), links, s.notes)
      await breathe()
      continue
    }
    const { scene } = s
    const { view } = scene
    const findings = s.findings ?? scene.findings.map((f) => f.text)
    options.onProgress?.(i, slides.length, view.title)
    const ground = !design.open(scene.ground)
    let image: string | undefined
    if (!native) {
      const svg = toPlainSvg(scene, { ground })
      // About 180 pixels for each inch of the slide, also when the drawing itself is small.
      const wide = Math.round(
        Math.min(2400, Math.max(scene.width * 1.7, (1000 * scene.width) / scene.height)),
      )
      const pixels = await png!(svg, wide, Math.round((wide * scene.height) / scene.width))
      const file = design.media + (i + 1)
      parts.add(file + '.png', pixels, true)
      parts.add(file + '.svg', svg)
      const [small, sharp] = ['.png', '.svg'].map((e) => link('image', pathTo(nameOf(number), file + e)))
      // The layout of CapViz has a place for a picture. A layout of a company does not need one.
      const place = options.template ? '<p:nvPr/>' : '<p:nvPr><p:ph type="pic" idx="10"/></p:nvPr>'
      image =
        `<p:pic><p:nvPicPr><p:cNvPr id="4" name="${xmlEscape(view.title)}" descr="${xmlEscape(scene.description)}"/><p:cNvPicPr><a:picLocks noGrp="1" noChangeAspect="1"/></p:cNvPicPr>${place}</p:nvPicPr>` +
        `<p:blipFill><a:blip r:embed="${small}"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${sharp}"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>`
    }
    const goes = (s.links ?? []).flatMap((l) => {
      const rel = go(l.to)
      return rel ? [{ ...l, rel }] : []
    })
    const picture = (area: Spot) => {
      // The picture keeps its shape inside its place.
      const k = Math.min(area.width / scene.width, area.height / scene.height)
      const spot = { x: area.x, y: area.y, width: k * scene.width, height: k * scene.height }
      // Without sentences beside it, it goes to the middle.
      if (!findings.length) spot.x += (area.width - spot.width) / 2
      const drawn = image
        ? image +
          `<p:spPr>${frameXml(spot)}${options.template ? '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' : ''}</p:spPr></p:pic>`
        : toShapes(scene, {
            x: I(spot.x),
            y: I(spot.y),
            scale: k * inch,
            id: 10,
            names: s.names ?? new Map(),
            title: view.title,
            description: scene.description,
            ground,
          }).xml
      return (
        drawn +
        goes
          .map(({ box, label, rel }, j) => {
            if (!box) return ''
            // The place of a capability can start a little outside the picture. A click there is a surprise.
            const [x, y] = [Math.max(0, box.x), Math.max(0, box.y)]
            return linkShape(label, 1e6 + j, rel, {
              x: spot.x + x * k,
              y: spot.y + y * k,
              width: (Math.min(scene.width, box.x + box.width) - x) * k,
              height: (Math.min(scene.height, box.y + box.height) - y) * k,
            })
          })
          .join('')
      )
    }
    const page = design.view({
      title: s.title ?? scene.question,
      label: s.label ?? [view.title, levelLabel(scene.atlas)].filter(Boolean).join('. '),
      findings,
      ...(s.source && { source: s.source }),
      number,
      shape: scene.width / scene.height,
      picture,
      links: goes.filter((l) => !l.box),
    })
    register(s.section, page, links, s.notes ?? guideOf(scene, findings))
    await breathe()
  }
  options.onProgress?.(slides.length, slides.length, 'File')

  await design.finish(parts, { list, sections, notes: noted })
  const [start] = slides
  describe(parts, {
    title: cover?.title ?? start.title ?? ('scene' in start ? start.scene.view.title : ''),
    author: options.author ?? 'CapViz',
    date: options.date ?? new Date(),
    slides: list.length,
    notes: noted,
    format: design.format,
    ...(design.company && { company: design.company }),
  })
  return writeZip(parts.all())
}

/**
 * Make a PowerPoint file with one slide for each drawing. The title, the findings and the notes are text that
 * a person can edit. Draw with `slideSize`, so that the picture fills its place. With a template, draw with the
 * theme and the size of `templateLook`.
 */
export async function toPptx(
  slides: Scene | Slide | readonly (Scene | Slide)[],
  options: PptxOptions = {},
): Promise<Blob> {
  return new Blob([(await toPptxBytes(slides, options)) as BlobPart], { type: pptxType })
}

/** The same as `toPptx`, but the result is bytes. Use it in Node to write a file. */
export async function toPptxBytes(
  slides: Scene | Slide | readonly (Scene | Slide)[],
  options: PptxOptions = {},
): Promise<Uint8Array> {
  return build(Array.isArray(slides) ? (slides as (Scene | Slide)[]) : [slides as Scene | Slide], options)
}
