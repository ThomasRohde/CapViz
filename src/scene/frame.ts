import type { Atlas } from '../model/atlas.js'
import { levelsOf, shownCount } from '../model/count.js'
import { ModelError } from '../model/types.js'
import { Context, Data, support } from '../views/view.js'
import type { Bands, Encoding, Finding, Legend, Param, ParamValues, Support, View } from '../views/view.js'
import { detailed, stoppedAt } from './detail.js'
import type { Detail } from './detail.js'
import type { Box } from './geometry.js'
import { circle, g, h, line, markup, n, rect } from './node.js'
import type { Mark } from './node.js'
import { makeTheme } from './theme.js'
import type { Theme, ThemeInput } from './theme.js'
import type { Fonts } from './text.js'
import { clamp, random } from './geometry.js'
import { withoutNames } from './names.js'

export interface DrawOptions {
  /** The full picture, in CSS pixels. The default is 1440 by 960, or 1440 by 810 without the poster parts. */
  width?: number
  height?: number
  /** `poster` adds the title, the question, the guide and the source. `figure` gives the view alone. */
  frame?: 'figure' | 'poster'
  /**
   * Say below the figure which part and which level of the model it shows, when that is not the complete model:
   * `90 capabilities at level 2 of 5`. For a file, because nobody sees there what the page around it said. A poster
   * always says it.
   */
  level?: boolean
  /** The title of a poster, in place of the name of the view. */
  title?: string
  legend?: boolean
  encode?: Encoding
  params?: ParamValues
  /**
   * Limits for the colours of a measure, only for this drawing: `{ maturity: [2, 3.5] }` gives red, amber and
   * green. They are stronger than the `bands` in the model.
   */
  bands?: Bands
  theme?: ThemeInput
  fonts?: Fonts | 'atlas' | 'system'
  /**
   * How deep the drawing goes. `auto` is the default: a model with more capabilities than the view can
   * show with readable names is drawn at a higher level. `all` draws each capability. A number is a level.
   */
  detail?: Detail
  /** Draw only what is inside one capability. */
  focus?: string | null
  /** `full` names where they fit, `short` names only, or `none`. The default is `full`. */
  names?: 'full' | 'short' | 'none'
  /**
   * The visible part of a view that shows more when a reader zooms in, such as the deep map. The numbers
   * are places in `scene.figure`, from its corner. It must have the same shape as the figure.
   */
  window?: Box
  /** The smallest name in pixels. A name with no room at this size is cut or left out. */
  minText?: number
  /**
   * The smallest number in the shape of a capability, in pixels. Without it, `minText`. People read a number in a
   * smaller size than a name, and without the number, an empty badge stays.
   */
  minNumber?: number
  /** Your own marks on top of the view. They are part of the drawing, also in a file. */
  over?: (scene: Scene) => readonly Mark[]
  /** A prefix for ids in the SVG. */
  uid?: string
}

/** A finished drawing. It is plain data: make SVG from it, or read the places and findings. */
export interface Scene {
  view: View
  /** The part and the level of the model that the drawing shows. */
  atlas: Atlas
  width: number
  height: number
  ground: string
  ink: string
  /** True when the theme is dark. */
  dark: boolean
  font: string
  marks: Mark[]
  defs: Mark[]
  /** The place of the view in the picture, without the title and the legend. */
  figure: Box
  /** The place of each capability in the picture. */
  places: ReadonlyMap<string, Box>
  /** Values that the view computes for a capability, as pairs of a label and a text. */
  notes: ReadonlyMap<string, readonly [string, string][]>
  findings: Finding[]
  description: string
  /** The question that the picture answers. It is the one of the view, or a better one for this data. */
  question: string
  support: Support
  params: Param[]
  /** The value of each parameter after defaults and limits. */
  values: Record<string, string | number>
  /** The own limits for red, amber and green that the host gave for this drawing. */
  bands?: Bands
}

/** What a view says when it cannot draw: the model needs more data, or its data is about other parts. */
export const lacks = ({ missing }: Support) =>
  missing.every((m) => m.elsewhere) ? ' has nothing to show here' : ' needs more data'

export class MissingDataError extends ModelError {
  constructor(
    public support: Support,
    title: string,
  ) {
    super('missing-data', title + lacks(support) + '. ' + support.missing.map((m) => m.hint).join(' '))
    this.name = 'MissingDataError'
  }
}

function values(atlas: Atlas, params: Param[], given: ParamValues): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const p of params) {
    const v = given[p.key]
    if (p.type === 'range') {
      const x = v === undefined ? p.default : Number(v)
      out[p.key] = Number.isFinite(x) ? Math.max(p.min, Math.min(p.max, x)) : p.default
    } else if (p.type === 'choice')
      out[p.key] = p.options.some((o) => o.value === v) ? (v as string) : p.default
    else {
      const node = typeof v === 'string' ? (atlas.find(v) ?? atlas.visible(v)) : undefined
      out[p.key] = node ? node.id : p.default
    }
  }
  return out
}

interface Row {
  marks: Mark[]
  height: number
}

function legendRow(c: Context, legends: readonly Legend[], x0: number, y0: number, width: number): Row {
  const marks: Mark[] = []
  const size = 13
  let x = x0,
    y = y0,
    tall = 24
  let any = false
  /** Text that takes more than one line when it is wider than the drawing. It gives the width that it uses. */
  const text = (tx: number, s: string, weight = 500, base = y + 16) => {
    const lines = c.text.wrap(s, size, x0 + width - tx, weight)
    marks.push(c.lines(tx, base, lines, size, 16, { 'font-weight': weight, fill: c.ink }))
    tall = Math.max(tall, 24 + (lines.length - 1) * 16)
    return Math.max(...lines.map((v) => c.text.width(v, size, weight)))
  }
  const room = (need: number) => {
    if (any && x + need > x0 + width) {
      x = x0
      y += tall + 4
      tall = 24
    }
    any = true
  }
  for (const l of legends) {
    if (l.type === 'ramp') {
      const w1 = c.text.width(l.label, size, 600),
        wf = c.text.width(l.from, size),
        wt = c.text.width(l.to, size)
      const rest = wf + 14 + wt
      const cell = clamp((width - rest) / l.colors.length, 8, 24)
      const need = w1 + 10 + rest + cell * l.colors.length
      room(need)
      x += text(x, l.label, 600) + 10
      // In a narrow drawing, the scale stands below its name.
      if (need > width) {
        x = x0
        y += tall
        tall = 24
      }
      x += text(x, l.from) + 7
      l.colors.forEach((color, i) =>
        marks.push(rect(x + i * cell, y + 5, cell - 2, 13, { rx: 2, fill: color })),
      )
      x += cell * l.colors.length + 5
      x += text(x, l.to) + 28
    } else if (l.type === 'items') {
      if (l.label) {
        room(c.text.width(l.label, size, 600))
        x += text(x, l.label, 600) + 12
      }
      for (const it of l.items) {
        room(18 + c.text.width(it.label, size))
        const s = it.shape ?? 'square'
        if (s === 'square')
          marks.push(rect(x, y + 5.5, 12, 12, { rx: 2.5, fill: it.color, stroke: c.rim(it.color) }))
        else if (s === 'dot')
          marks.push(circle(x + 6, y + 11.5, 5.5, { fill: it.color, stroke: c.rim(it.color) }))
        else if (s === 'ring')
          marks.push(circle(x + 6, y + 11.5, 4.6, { fill: 'none', stroke: it.color, 'stroke-width': 2 }))
        else
          marks.push(
            line(x - 1, y + 11.5, x + 13, y + 11.5, {
              stroke: it.color,
              'stroke-width': 3,
              'stroke-linecap': s === 'dash' ? 'butt' : 'round',
              'stroke-dasharray': s === 'dash' ? '4 3' : null,
            }),
          )
        x += 18 + text(x + 18, it.label) + 16
      }
      x += 14
    } else {
      room(l.width + 10 + c.text.width(l.label, size))
      marks.push(g({ transform: 'translate(' + n(x) + ' ' + n(y) + ')' }, ...l.marks))
      tall = Math.max(tall, l.height)
      x += l.width + 8
      x += text(x, l.label, 500, y + Math.min(l.height, 24) / 2 + 4.5) + 28
    }
  }
  return { marks, height: any ? y - y0 + tall : 0 }
}

/** The guide of a view for a picture that does not move. Nobody can select a name on a slide or on paper. */
export const stillGuide = (guide: string) =>
  guide
    .split(/(?<=\.)\s+/)
    .filter((sentence) => !/^(Select|Point at|Move|Zoom)\b/.test(sentence))
    .join(' ')

/** The part and the level of a picture in words, or nothing for a picture of the complete model. */
function shownText(atlas: Atlas): string | undefined {
  const { shown, last } = levelsOf(atlas)
  const part = atlas.trail.map((n) => n.name).join(' / ')
  if (!part && shown === last) return undefined
  const count = shownCount(atlas) + (shown < last ? ` of ${last}` : '')
  return part ? `${part}: ${count}` : count
}

/** Draw one view of a model. This is a pure function: it needs no browser. */
export function drawView(model: Atlas, view: View, options: DrawOptions = {}): Scene {
  const theme: Theme = makeTheme(options.theme, options.fonts)
  const poster = options.frame === 'poster'
  const width = Math.round(options.width ?? 1440)
  const height = Math.round(options.height ?? (poster ? width / 1.5 : width / (view.aspect ?? 1.75)))
  if (!(width >= 200 && height >= 150 && width <= 20000 && height <= 20000))
    throw new RangeError('The size must be from 200 by 150 to 20000 by 20000')
  const part = options.focus ? model.with({ focus: options.focus }) : model
  const atlas = detailed(part, view, width, height, options.detail, options.encode)
  const stopped = stoppedAt(part, atlas, view, options.detail)
  const s = support(atlas, view, options.encode)
  if (!s.ready) throw new MissingDataError(s, view.title)
  for (const [id, bands] of Object.entries(options.bands ?? {}))
    if (bands && !atlas.measures.has(id))
      throw new ModelError('unknown-measure', 'The model has no attribute with the name ' + id, id)
  const data = new Data(atlas, view, s.encoding, options.bands)
  const params = view.params?.(data) ?? []
  const v = values(atlas, params, options.params ?? {})
  const ground = view.ground?.(theme) ?? theme.ground
  const uid = options.uid ?? 'c' + Math.floor(random(atlas.id + view.id)() * 1e6).toString(36)
  const make = (w: number, ht: number, scale = 1) =>
    new Context(data, w, ht, theme, ground, v, uid, options, (options.minText ?? 0) * scale)

  // A sheet for a wall has larger titles and a larger legend, and not a very wide margin.
  const page = Math.max(1, Math.sqrt(width * height) / 2200)
  const pad = poster ? Math.round(Math.min(width * 0.044, 96)) : 12
  const probe = make(width - 2 * pad, height)
  let top = poster ? 0 : pad
  const header: Mark[] = []
  if (poster) {
    const right = width * 0.36
    const large = Math.round(Math.min(46, width * 0.032 + 4) * page)
    const title = options.title ?? view.title
    // A headline is long. It gets smaller letters or a second line before it loses its end.
    const room = width - 2 * pad - right - 64 * page
    const wide = probe.body.width(title, large, 700)
    const alone = (large * room) / wide >= large * 0.72
    let big = Math.floor(alone ? Math.min(large, (large * room) / wide) : large * 0.72)
    let lines = alone ? [title] : probe.body.wrap(title, big, room, 700)
    for (; lines.length > 2 && big > large * 0.45; big--) lines = probe.body.wrap(title, big - 1, room, 700)
    if (lines.length > 2) lines = [lines[0], lines.slice(1).join(' ')]
    const y = Math.round(Math.min(width * 0.03, 72))
    const q = Math.round(large * 0.44)
    const last = y + big * 0.8 + (lines.length - 1) * big * 1.14
    const small = 14.5 * page
    // The table with the widths of the letters is a little too narrow for large text.
    const guide = probe.body.wrap(stillGuide(view.guide), small, page > 1 ? right * 0.92 : right, 400)
    header.push(
      ...lines.map((l, i) =>
        probe.label(pad, y + big * 0.8 + i * big * 1.14, probe.body.cut(l, big, room, 700), big, {
          'font-weight': 700,
          'letter-spacing': '-0.02em',
          'font-family': theme.fonts.body.family,
        }),
      ),
      probe.label(pad, last + q * 1.75, view.question, q, {
        'font-family': theme.fonts.body.family,
      }),
      probe.lines(width - pad - right, y + 13 * page, guide, small, 20.5 * page, {
        'font-family': theme.fonts.body.family,
        'font-weight': 400,
        fill: probe.quiet,
      }),
    )
    top = Math.max(last + q * 1.75 + 14 * page, y + guide.length * 20.5 * page) + 14 * page
  }
  const says = poster || options.level ? shownText(atlas) : undefined
  const foot = poster ? 30 * page : says ? 20 : 0
  const inner = width - 2 * pad
  /** The view, and the size of its picture. In a very small space, the view draws in a larger one. */
  const draw = (h1: number) => {
    const high = Math.max(120, h1)
    let scale = Math.max(1, (view.least ?? 0) / Math.sqrt(inner * high))
    let c = make(inner * scale, high * scale, scale)
    view.draw(c)
    for (let i = 0; i < 3 && c.enlarge > 1.001; i++) {
      scale *= c.enlarge
      c = make(inner * scale, high * scale, scale)
      view.draw(c)
    }
    c.noteGaps()
    if (view.inner) c.findCrossing()
    if (view.channels.some((ch) => ch.kind === 'links' && !ch.optional)) c.findBroad(stopped)
    return { c, scale, height: high }
  }
  // The legend depends on the drawing, so the first pass assumes one row.
  const space = height - top - foot - (poster ? 10 : pad)
  const withLegend = options.legend !== false
  // The legend of a slide is not larger than necessary, because a long one takes the room of the picture.
  const sized = page === 1 && options.minText ? Math.min(1, (options.minText * 1.04) / 13) : page
  const rowOf = (c: Context) => {
    const row = legendRow(c, withLegend ? c.legends : [], pad / sized, 0, inner / sized)
    return { ...row, height: row.height * sized }
  }
  const need = (row: Row) => (row.height ? row.height + 10 : 0)
  // Most changes keep the legend, so its last height saves one of the two passes. It is kept only when both
  // passes agree. Then the drawing is the same as without it.
  const kept = atlas.memo(
    [
      ...['legend', view.id, width, height, theme.fonts.label.family],
      ...[JSON.stringify(s.encoding), JSON.stringify(options.bands), poster],
    ].join('|'),
    () => ({ height: NaN }),
  )
  let picture: ReturnType<typeof draw> | undefined, row: Row | undefined
  if (withLegend && kept.height) {
    picture = draw(space - kept.height)
    row = rowOf(picture.c)
    if (need(row) !== kept.height) picture = row = undefined
  }
  if (!picture || !row) {
    const first = withLegend ? 24 * page + 10 : 0
    picture = draw(space - first)
    row = rowOf(picture.c)
    let fits = need(row)
    if (Math.abs(fits - first) > 0.5) {
      picture = draw(space - fits)
      row = rowOf(picture.c)
    }
    if (withLegend) kept.height = need(row) === fits ? fits : NaN
    // In a lower drawing, some views need more words in the legend.
    for (let i = 0; i < 2 && need(row) > fits + 0.5; i++) {
      fits = need(row)
      picture = draw(space - fits)
      row = rowOf(picture.c)
    }
  }
  const { c, scale } = picture
  // The title is on top, because a sea or a cloud can go past the edge of its view.
  const marks: Mark[] = [
    g(
      {
        transform:
          'translate(' +
          n(pad) +
          ' ' +
          n(top) +
          ')' +
          (scale > 1 ? ' scale(' + (1 / scale).toFixed(5) + ')' : ''),
        class: 'cv-figure',
      },
      ...c.marks,
    ),
    ...header,
  ]
  if (row.height)
    marks.push(
      g(
        {
          transform:
            'translate(0 ' +
            n(top + picture.height + 10) +
            ')' +
            (sized !== 1 ? ' scale(' + sized.toFixed(4) + ')' : ''),
          class: 'cv-legend',
        },
        ...row.marks,
      ),
    )
  const quiet = { fill: probe.quiet, 'font-family': theme.fonts.body.family }
  const [base, size] = poster ? [height - 16 * page, 12 * page] : [height - 10, 12]
  const wide = says ? probe.body.width(says, size) + 24 * page : 0
  if (poster && atlas.source) {
    // The level is a part of each number in the picture, so the source gives way to it.
    const source = wide ? probe.body.cut(atlas.source, size, inner - wide) : atlas.source
    marks.push(probe.label(pad, base, source, size, quiet))
  }
  if (says) marks.push(probe.label(width - pad, base, says, size, { ...quiet, 'text-anchor': 'end' }))
  if (options.names === 'none') marks[0] = withoutNames(marks[0], atlas, Infinity)
  else if (options.minText) marks[0] = withoutNames(marks[0], atlas, options.minText, options.minNumber)
  const places = new Map<string, Box>()
  for (const [id, b] of c.places)
    places.set(id, {
      ...b,
      x: b.x / scale + pad,
      y: b.y / scale + top,
      width: b.width / scale,
      height: b.height / scale,
    })
  const scene: Scene = {
    view,
    atlas,
    width,
    height,
    ground,
    ink: c.ink,
    dark: theme.dark,
    font: theme.fonts.label.family,
    marks,
    defs: c.defs,
    figure: { x: pad, y: top, width: inner, height: picture.height },
    places,
    notes: c.notes,
    findings: c.findings,
    description: c.description || view.question,
    question: c.question || view.question,
    support: s,
    params,
    values: v,
    ...(options.bands && { bands: options.bands }),
  }
  const over = options.over?.(scene)
  if (over?.length) marks.push(g({ class: 'cv-over', 'pointer-events': 'none' }, ...over))
  return scene
}

export interface SvgOptions {
  /** Add the ground as a rectangle. The default is true. */
  ground?: boolean
  /** CSS for the picture, for example `@font-face` rules. */
  css?: string
}

/** The root element of a scene. */
export function sceneMark(scene: Scene, options: SvgOptions = {}): Mark {
  const { width, height } = scene
  return h(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      role: 'img',
      'aria-label': scene.view.title + '. ' + scene.description,
      width,
      height,
      viewBox: '0 0 ' + width + ' ' + height,
      'font-family': scene.font,
      'font-size': 13,
      'font-weight': 500,
      fill: scene.ink,
      class: 'capviz',
    },
    options.css && h('style', {}, options.css),
    scene.defs.length > 0 && h('defs', {}, ...scene.defs),
    options.ground !== false && rect(0, 0, width, height, { fill: scene.ground, class: 'cv-ground' }),
    ...scene.marks,
  )
}
export const toSvg = (scene: Scene, options?: SvgOptions) => markup(sceneMark(scene, options))
