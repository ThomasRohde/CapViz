import { contrast, mix } from '../scene/color.js'
import { ModelError } from '../model/types.js'
import { notPowerPoint, OfficePackage } from './package.js'
import type { Relation } from './package.js'
import { inch } from './slide.js'
import type { Spot } from './slide.js'
import { colorIn, gradientIn } from './tones.js'
import type { Tones } from './tones.js'
import { childOf, childrenOf, prefixed } from './xml.js'
import type { XmlNode } from './xml.js'

/** What is behind a text or a picture. */
export interface Ground {
  color: string
  /** False for a photo, a pattern or a gradient. There, a colour is only a guess. */
  plain: boolean
  photo: boolean
  /** How much of the part below it can be seen, from 1 for nothing to 0 for all. */
  alpha?: number
}

/** A placeholder of a layout. */
export interface Place {
  /** `title`, `body`, `pic`, `sldNum` and so on. A place for any content has the type `obj`. */
  type: string
  idx?: string
  /** The attributes that a slide repeats to belong to this place. */
  ph: string
  /** Without a place of its own or of its master, it is not on the slide. */
  spot?: Spot
  node: XmlNode
  /** The same placeholder of the master. */
  parent?: XmlNode
}

/** A part of the design that is not a placeholder: a logo, a line, a band. */
interface Mark {
  spot: Spot
  fill?: Ground
  /** Only an edge, with nothing inside. */
  hollow: boolean
  master: boolean
}

export interface Layout {
  part: string
  name: string
  type: string
  master: Master
  tones: Tones
  /** The own colour map of the layout. A slide must repeat it. */
  override?: XmlNode
  places: Place[]
  marks: Mark[]
  ground: Ground
  /** How many of the old slides use it. */
  used: number
  /** The header and footer that the company switched off. */
  off: ReadonlySet<string>
  /** The colours of this layout are different from its master. */
  special: boolean
}

interface Theming {
  scheme: Readonly<Record<string, string>>
  major: string
  minor: string
  fills: readonly XmlNode[]
  grounds: readonly XmlNode[]
}
export interface Master {
  part: string
  xml: XmlNode
  theme: Theming
  tones: Tones
  layouts: string[]
}

const footers = new Set(['dt', 'ftr', 'sldNum'])
export const isTitle = (p: Place) => p.type === 'title' || p.type === 'ctrTitle'
/** A place where a company puts its content. */
const isContent = (p: Place) =>
  !isTitle(p) && !footers.has(p.type) && p.type !== 'hdr' && p.type !== 'sldImg'
export const isText = (p: Place) => p.type === 'body' || p.type === 'obj' || p.type === 'subTitle'

const right = (s: Spot) => s.x + s.width
const bottom = (s: Spot) => s.y + s.height
export const areaOf = (s: Spot) => Math.max(0, s.width) * Math.max(0, s.height)
const common = (a: Spot, b: Spot): Spot => {
  const x = Math.max(a.x, b.x),
    y = Math.max(a.y, b.y)
  return { x, y, width: Math.min(right(a), right(b)) - x, height: Math.min(bottom(a), bottom(b)) - y }
}
const shared = (a: Spot, b: Spot) => {
  const c = common(a, b)
  return c.width > 0 && c.height > 0 ? c.width * c.height : 0
}
const around = (list: readonly Spot[]): Spot => {
  const x = Math.min(...list.map((s) => s.x)),
    y = Math.min(...list.map((s) => s.y))
  return { x, y, width: Math.max(...list.map(right)) - x, height: Math.max(...list.map(bottom)) - y }
}

/** A change of units for the shapes in a group. */
type Move = (s: Spot) => Spot
const inches = (v: string | undefined) => (Number(v) || 0) / inch
function boxIn(node: XmlNode | undefined, move: Move = (s) => s): Spot | undefined {
  const off = childOf(node, 'off')?.attrs,
    ext = childOf(node, 'ext')?.attrs
  if (!off || !ext) return undefined
  const s = { x: inches(off.x), y: inches(off.y), width: inches(ext.cx), height: inches(ext.cy) }
  const turn = (((Number(node!.attrs.rot) || 0) / 60000) * Math.PI) / 180
  // A turned shape needs the place around all its corners.
  const [c, d] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))]
  const width = s.width * c + s.height * d,
    height = s.width * d + s.height * c
  return move({ x: s.x + (s.width - width) / 2, y: s.y + (s.height - height) / 2, width, height })
}

function fillIn(node: XmlNode | undefined, tones: Tones, own?: string): Ground | 'none' | undefined {
  for (const f of node?.children ?? []) {
    if (f.name === 'noFill') return 'none'
    if (f.name === 'solidFill') {
      const c = colorIn(f, tones, own)
      return c && c.alpha > 0.1
        ? { color: c.color, plain: c.alpha > 0.95, photo: false, alpha: c.alpha }
        : 'none'
    }
    if (f.name === 'gradFill') {
      const c = gradientIn(f, tones, own)
      return { color: c?.color ?? own ?? '#FFFFFF', plain: false, photo: false, alpha: c?.alpha ?? 1 }
    }
    if (f.name === 'pattFill') {
      const c = colorIn(childOf(f, 'bgClr'), tones, own)
      return { color: c?.color ?? '#FFFFFF', plain: false, photo: false }
    }
    if (f.name === 'blipFill') return { color: own ?? '#808080', plain: false, photo: true }
  }
  return undefined
}

/** The ground of a master or a layout. A layout without one has the ground of its master. */
function groundOf(cSld: XmlNode | undefined, theme: Theming, tones: Tones): Ground | undefined {
  const bg = childOf(cSld, 'bg')
  const direct = fillIn(childOf(bg, 'bgPr'), tones)
  if (direct && direct !== 'none') return direct
  const ref = childOf(bg, 'bgRef')
  if (!ref) return undefined
  const color = colorIn(ref, tones)?.color ?? '#FFFFFF'
  const idx = Number(ref.attrs.idx) || 0
  const style = idx > 1000 ? theme.grounds[idx - 1001] : theme.fills[idx - 1]
  const made = style && fillIn({ name: '', attrs: {}, children: [style], text: '' }, tones, color)
  return made && made !== 'none' ? made : { color, plain: true, photo: false }
}

const textIn = (node: XmlNode): string => node.text + node.children.map(textIn).join('')

/** The shapes of a layout or a master: the placeholders, and the other parts of the design. */
function shapesOf(root: XmlNode, page: Spot, theme: Theming, tones: Tones, master: boolean) {
  const places: { type: string; node: XmlNode; spot?: Spot; attrs: Readonly<Record<string, string>> }[] = []
  const marks: Mark[] = []
  const walk = (nodes: readonly XmlNode[], move: Move) => {
    for (const node of nodes) {
      if (node.name === 'AlternateContent') {
        walk((childOf(node, 'Fallback') ?? childOf(node, 'Choice'))?.children ?? [], move)
        continue
      }
      const head = node.children.find((c) => /^nv\w*Pr$/.test(c.name))
      if (!head || childOf(head, 'cNvPr')?.attrs.hidden === '1') continue
      if (node.name === 'grpSp') {
        const frame = childOf(childOf(node, 'grpSpPr'), 'xfrm')
        const outer = boxIn(frame)
        const off = childOf(frame, 'chOff')?.attrs,
          ext = childOf(frame, 'chExt')?.attrs
        const [w, h] = [inches(ext?.cx), inches(ext?.cy)]
        const inner: Move =
          outer && w && h
            ? (s) =>
                move({
                  x: outer.x + ((s.x - inches(off?.x)) * outer.width) / w,
                  y: outer.y + ((s.y - inches(off?.y)) * outer.height) / h,
                  width: (s.width * outer.width) / w,
                  height: (s.height * outer.height) / h,
                })
            : move
        walk(node.children, inner)
        continue
      }
      const look = childOf(node, 'spPr')
      const spot = boxIn(childOf(look, 'xfrm') ?? childOf(node, 'xfrm'), move)
      const ph = childOf(childOf(head, 'nvPr'), 'ph')
      if (ph) {
        places.push({ type: ph.attrs.type ?? 'obj', node, spot, attrs: ph.attrs })
        continue
      }
      if (!spot) continue
      const style = childOf(node, 'style')
      const ref = childOf(style, 'fillRef')
      const own = fillIn(look, tones)
      const styled =
        own === undefined && Number(ref?.attrs.idx) > 0 ? colorIn(ref, tones)?.color : undefined
      const fill: Ground | undefined =
        node.name === 'pic' || node.name === 'graphicFrame'
          ? { color: '#808080', plain: false, photo: true }
          : own === 'none'
            ? undefined
            : (own ?? (styled ? { color: styled, plain: true, photo: false } : undefined))
      const line = childOf(look, 'ln')
      const edge = line
        ? !childOf(line, 'noFill') && (line.children.length > 0 || Number(line.attrs.w) > 0)
        : Number(childOf(style, 'lnRef')?.attrs.idx) > 0
      const words = textIn(
        childOf(node, 'txBody') ?? { name: '', attrs: {}, children: [], text: '' },
      ).trim()
      if (!fill && !edge && !words) continue
      // Tools such as think-cell keep an object of one point in each layout. It is not visible.
      if (spot.width < 0.05 && spot.height < 0.05) continue
      const thin = 0.02
      const seen = common(
        {
          x: spot.x - (spot.width < thin ? thin / 2 : 0),
          y: spot.y - (spot.height < thin ? thin / 2 : 0),
          width: Math.max(thin, spot.width),
          height: Math.max(thin, spot.height),
        },
        page,
      )
      if (seen.width <= 0 || seen.height <= 0) continue
      marks.push({ spot: seen, fill, hollow: !fill && !words, master })
    }
  }
  walk(childOf(childOf(root, 'cSld'), 'spTree')?.children ?? [], (s) => s)
  return { places, marks }
}

/** Which placeholder of the master a placeholder of a layout belongs to. */
const familyOf = (type: string) =>
  type === 'title' || type === 'ctrTitle' ? 'title' : footers.has(type) || type === 'hdr' ? type : 'body'

const styleOf = (type: string) => (familyOf(type) === 'title' ? 'titleStyle' : 'bodyStyle')

/** How the text of a placeholder looks, from the layout, the master and the theme. The sizes are points. */
export interface Writing {
  font: string
  size: number
  /** False when the template says nothing, and each program takes its own size. */
  known: boolean
  bold: boolean
  caps: boolean
  color: string
  /** True when each new text has this colour. Some programs give it only to the text of the layout itself. */
  tinted: boolean
  /** The room for the text, in points. */
  width: number
  height: number
  /** The height of a line, as a part of the size. */
  leading: number
  /** The space before a paragraph. */
  before: number
  vertical: boolean
  /** The space at the left inside the place, in inches. */
  inset: number
  /** The space at the left of the first level, in points. */
  margin: number
  /** The text goes from the right to the left. */
  back: boolean
}

export class Template {
  readonly page: Spot
  readonly masters: Master[] = []
  readonly layouts: Layout[] = []
  private constructor(
    readonly file: OfficePackage,
    /** The name of the main part. */
    readonly main: string,
    readonly presentation: XmlNode,
  ) {
    const size = childOf(presentation, 'sldSz')?.attrs
    this.page = { x: 0, y: 0, width: inches(size?.cx) || 10, height: inches(size?.cy) || 7.5 }
  }
  /** The size of the slide next to a slide of 13.33 by 7.5 inches. */
  get scale() {
    return Math.sqrt((this.page.width * this.page.height) / 100)
  }

  static async open(bytes: Uint8Array): Promise<Template> {
    const file = await OfficePackage.open(bytes)
    const root = (await file.relations('')).find((r) => r.type === 'officeDocument')
    if (!root?.part || !/presentationml|ms-powerpoint/.test(file.typeOf(root.part).type))
      throw notPowerPoint()
    const links = await file.relations(root.part)
    if (/macroEnabled/i.test(file.typeOf(root.part).type) || links.some((r) => r.type === 'vbaProject'))
      throw new ModelError(
        'macro-template',
        'The template has macros. In PowerPoint, save it as .potx or .pptx, which have no macros, and give that file',
      )
    const presentation = await file.xml(root.part)
    if (presentation.name !== 'presentation') throw notPowerPoint()
    if (root.full.startsWith('http://purl.oclc.org') || presentation.attrs.conformance === 'strict')
      throw new ModelError(
        'strict-template',
        'The template has the strict form of Office. Save it as a normal PowerPoint presentation (.pptx)',
      )
    const template = new Template(file, root.part, presentation)
    await template.read()
    return template
  }

  private async read() {
    const { file, main, presentation } = this
    const links = await file.relations(main)
    const used = new Map<string, number>()
    for (const { part } of links.filter((r) => r.type === 'slide'))
      for (const r of part ? await file.relations(part) : [])
        if (r.type === 'slideLayout' && r.part) used.set(r.part, (used.get(r.part) ?? 0) + 1)
    for (const id of childrenOf(childOf(presentation, 'sldMasterIdLst'), 'sldMasterId')) {
      const part = links.find((r) => r.id === prefixed(id.attrs, 'id'))?.part
      if (!part) continue
      const xml = await file.xml(part)
      const own = await file.relations(part)
      const theme = await this.theme(own)
      const tones = { scheme: theme.scheme, map: childOf(xml, 'clrMap')?.attrs ?? {} }
      const master: Master = { part, xml, theme, tones, layouts: [] }
      this.masters.push(master)
      for (const l of childrenOf(childOf(xml, 'sldLayoutIdLst'), 'sldLayoutId')) {
        const layout = own.find((r) => r.id === prefixed(l.attrs, 'id'))?.part
        if (!layout) continue
        master.layouts.push(layout)
        this.layouts.push(await this.layout(master, layout, used.get(layout) ?? 0))
      }
    }
    if (!this.layouts.length)
      throw new ModelError(
        'empty-template',
        'The template has no slide layout. Open it in PowerPoint, and save it again',
      )
  }

  private async theme(links: readonly Relation[]): Promise<Theming> {
    const part = links.find((r) => r.type === 'theme')?.part
    const elements = part ? childOf(await this.file.xml(part), 'themeElements') : undefined
    const none: Tones = { scheme: {}, map: {} }
    const scheme: Record<string, string> = {}
    for (const c of childOf(elements, 'clrScheme')?.children ?? []) {
      const color = colorIn(c, none)?.color
      if (color) scheme[c.name] = color
    }
    const fonts = childOf(elements, 'fontScheme')
    const face = (name: string) => childOf(childOf(fonts, name), 'latin')?.attrs.typeface || 'Arial'
    const format = childOf(elements, 'fmtScheme')
    return {
      scheme: { dk1: '#000000', lt1: '#FFFFFF', ...scheme },
      major: face('majorFont'),
      minor: face('minorFont'),
      fills: childOf(format, 'fillStyleLst')?.children ?? [],
      grounds: childOf(format, 'bgFillStyleLst')?.children ?? [],
    }
  }

  private async layout(master: Master, part: string, used: number): Promise<Layout> {
    const { page } = this
    const xml = await this.file.xml(part)
    const override = childOf(childOf(xml, 'clrMapOvr'), 'overrideClrMapping')
    const tones = override ? { ...master.tones, map: override.attrs } : master.tones
    const above = shapesOf(master.xml, page, master.theme, tones, true)
    const own = shapesOf(xml, page, master.theme, tones, false)
    const places = own.places.map((p): Place => {
      const parent = above.places.find((q) => familyOf(q.type) === familyOf(p.type))
      const { type, idx, sz, orient } = p.attrs
      const ph = Object.entries({ type, orient, sz, idx }).flatMap(([k, v]) => (v ? `${k}="${v}"` : []))
      return {
        type: p.type,
        ...(idx !== undefined && { idx }),
        ph: ph.join(' '),
        spot: p.spot ?? parent?.spot,
        node: p.node,
        ...(parent && { parent: parent.node }),
      }
    })
    const hf = childOf(xml, 'hf') ?? childOf(master.xml, 'hf')
    const cSld = childOf(xml, 'cSld')
    return {
      part,
      name: cSld?.attrs.name ?? '',
      type: xml.attrs.type ?? 'cust',
      master,
      tones,
      ...(override && { override }),
      places,
      marks: [...(xml.attrs.showMasterSp === '0' ? [] : above.marks), ...own.marks],
      ground: groundOf(cSld, master.theme, tones) ??
        groundOf(childOf(master.xml, 'cSld'), master.theme, tones) ?? {
          color: '#FFFFFF',
          plain: true,
          photo: false,
        },
      used,
      off: new Set([...footers].filter((k) => hf?.attrs[k] === '0')),
      special: (await this.file.relations(part)).some((r) => r.type === 'themeOverride'),
    }
  }

  /** The place where the master has its content, or its title. */
  private body(layout: Layout, type: 'body' | 'title' = 'body'): Spot | undefined {
    const { places } = shapesOf(layout.master.xml, this.page, layout.master.theme, layout.tones, true)
    return places.find((p) => p.type === type)?.spot
  }

  /** The colour behind a place: the ground, or the last shape that covers the place. */
  groundAt(layout: Layout, spot: Spot): Ground {
    let ground = layout.ground
    for (const m of layout.marks)
      // A photo behind a part of a text is enough to make it hard to read.
      if (m.fill && shared(m.spot, spot) > (m.fill.photo ? 0.2 : 0.6) * areaOf(spot))
        ground = { ...m.fill, color: mix(ground.color, m.fill.color, m.fill.alpha ?? 1) }
    return ground
  }

  /**
   * The part of a place where a long text can stand. A logo or a line of the company can be inside the place of the
   * title: a short title does not touch it, and a title of two lines does. Without such a part, there is no result.
   */
  clear(layout: Layout, spot: Spot): Spot | undefined {
    const near = layout.marks.filter((m) => {
      const inside = shared(m.spot, spot)
      // What is behind the whole text is its ground, and a frame around it is not in the way.
      return (
        inside > 0 && inside < 0.6 * areaOf(spot) && !(m.fill && areaOf(m.spot) > 0.3 * areaOf(this.page))
      )
    })
    if (!near.length) return undefined
    const gap = 0.05 * this.scale
    const free = largest(
      spot,
      near.map(({ spot: s }) => ({
        x: s.x - gap,
        y: s.y - gap,
        width: s.width + 2 * gap,
        height: s.height + 2 * gap,
      })),
    )
    return free && free.height > 0.3 * this.scale && free.width > 0.4 * spot.width ? free : undefined
  }

  /** A text colour of the theme that is easy to read on a ground. */
  inkOn(layout: Layout, ground: Ground): { color: string; xml: string } {
    const { scheme, map } = layout.tones
    for (const name of ['tx1', 'bg1', 'tx2', 'bg2']) {
      const color = scheme[map[name] ?? '']
      if (color && contrast(color, ground.color) >= 4.5)
        return { color, xml: `<a:schemeClr val="${name}"/>` }
    }
    const color =
      contrast('#FFFFFF', ground.color) > contrast('#000000', ground.color) ? 'FFFFFF' : '000000'
    return { color: '#' + color, xml: `<a:srgbClr val="${color}"/>` }
  }

  /** How the first level of a placeholder writes. */
  writing(layout: Layout, place: Place): Writing {
    const { master, tones } = layout
    const nodes = [place.node, ...(place.parent ? [place.parent] : [])]
    const bodies = nodes.map((n) => childOf(n, 'txBody'))
    const levels = [
      ...bodies.map((b) => childOf(childOf(b, 'lstStyle'), 'lvl1pPr')),
      childOf(childOf(childOf(master.xml, 'txStyles'), styleOf(place.type)), 'lvl1pPr'),
    ].filter((n) => n !== undefined)
    const first = <T>(list: readonly (XmlNode | undefined)[], get: (n: XmlNode) => T | undefined) => {
      for (const n of list) {
        const v = n && get(n)
        if (v !== undefined) return v
      }
      return undefined
    }
    const looks = levels.map((l) => childOf(l, 'defRPr'))
    const frame = bodies.map((b) => childOf(b, 'bodyPr'))
    const inset = (key: string, normal: number) =>
      Number(first(frame, (n) => n.attrs[key]) ?? normal * inch) / inch
    const [left, top, end, base] = [
      inset('lIns', 0.1),
      inset('tIns', 0.05),
      inset('rIns', 0.1),
      inset('bIns', 0.05),
    ]
    const face = first(looks, (n) => childOf(n, 'latin')?.attrs.typeface) ?? ''
    const title = familyOf(place.type) === 'title'
    const { major, minor } = master.theme
    const font = face.startsWith('+mj')
      ? major
      : face.startsWith('+mn')
        ? minor
        : face || (title ? major : minor)
    // LibreOffice writes the format in the text of the layout, and not in its styles.
    const line = childOf(bodies[0], 'p')
    const sample = [childOf(childOf(line, 'r'), 'rPr'), childOf(line, 'endParaRPr')]
    const colorOf = (n: XmlNode) => colorIn(childOf(n, 'solidFill'), tones)?.color
    const given = first(looks, (n) => n.attrs.sz)
    const size = Number(given ?? first(sample, (n) => n.attrs.sz) ?? 1800) / 100
    const color = first(looks, colorOf)
    const space = (name: string) =>
      first(levels, (n) => {
        const s = childOf(n, name)
        const points = childOf(s, 'spcPts')?.attrs.val,
          part = childOf(s, 'spcPct')?.attrs.val
        if (points !== undefined) return Number(points) / 100
        return part === undefined ? undefined : -(parseFloat(part) / (part.endsWith('%') ? 100 : 100000))
      })
    const leading = space('lnSpc') ?? -1
    const before = space('spcBef') ?? 0
    const vert = first(frame, (n) => n.attrs.vert) ?? 'horz'
    const spot = place.spot ?? this.page
    // In a text that stands on its side, the width and the height change places.
    const vertical = vert !== 'horz' || place.ph.includes('orient="vert"')
    const width = (spot.width - left - end) * 72,
      height = (spot.height - top - base) * 72
    return {
      font,
      size,
      known: given !== undefined,
      bold: /^(1|true)$/.test(first(looks, (n) => n.attrs.b) ?? '0'),
      caps: first(looks, (n) => n.attrs.cap) === 'all',
      color: color ?? first(sample, colorOf) ?? tones.scheme[tones.map.tx1 ?? 'dk1'] ?? '#000000',
      tinted: color !== undefined,
      width: vertical ? height : width,
      height: vertical ? width : height,
      leading: leading < 0 ? -leading * 1.2 : leading / size,
      before: before < 0 ? -before * size : before,
      vertical,
      inset: left,
      margin: Number(first(levels, (n) => n.attrs.marL) ?? 0) / 12700,
      back: /^(1|true)$/.test(first(levels, (n) => n.attrs.rtl) ?? '0'),
    }
  }

  /**
   * The small places that many companies have: one line next to the title, and one line at the bottom for the
   * source.
   */
  lines(layout: Layout, title: Spot | undefined): { sub?: Place; foot?: Place } {
    const { page, scale } = this
    const small = layout.places.filter((p) => isText(p) && p.spot && p.spot.height < 0.9 * scale)
    const near = (p: Place) => {
      const s = p.spot!
      if (!title || s.width < 0.5 * title.width || Math.abs(s.x - title.x) > 0.5 * scale) return false
      return Math.abs(s.y - bottom(title)) < 0.3 * scale || Math.abs(bottom(s) - title.y) < 0.2 * scale
    }
    // Two of them side by side are the headings of two columns.
    const subs = small.filter(near)
    const foot = small.find(
      (p) => p.spot!.y > 0.8 * page.height && p.spot!.width > 0.35 * page.width && !subs.includes(p),
    )
    return { ...(subs.length === 1 && { sub: subs[0] }), ...(foot && { foot }) }
  }

  /** A layout that has only a title, and perhaps small lines. */
  empty(layout: Layout) {
    return !layout.places.some((p) => isContent(p) && p.spot && areaOf(p.spot) > 0.1 * areaOf(this.page))
  }

  /**
   * The largest free rectangle of a layout: away from the title, the footers, the logo and the lines, and
   * inside the margins that the company uses.
   */
  room(layout: Layout, title: Spot | undefined): Spot {
    const { sub, foot } = this.lines(layout, title)
    const { page, scale } = this
    const gap = 0.12 * scale
    const content = layout.places.filter(
      (p) => isContent(p) && p.spot && p.type !== 'pic' && p !== sub && p !== foot,
    )
    const inner = content.map((p) => p.spot!)
    const main = this.body(layout)
    const usual = inner.length ? inner : main ? [main] : []
    const titled = layout.places.find(isTitle)
    // The left edge of the letters of the title, and not of its frame.
    const inset = titled ? this.writing(layout, titled).inset : 0.1
    // On a page without a title, its place on the master is free too.
    const above = title ?? this.body(layout, 'title')
    const guides = [...(above ? [above] : []), ...usual]
    const feet = layout.places
      .filter((p) => (footers.has(p.type) || p === sub || p === foot) && p.spot)
      .map((p) => p.spot!)
    const least = 0.3 * scale
    const frame = guides.length ? around(guides) : { ...page }
    const left = Math.max(least, frame.x + inset)
    let end = Math.min(page.width - least, right(frame) - inset)
    // A short title at the left says nothing about the margin at the right.
    if (!usual.length) end = Math.max(end, page.width - left)
    const covers = (m: Mark) =>
      shared(m.spot, page) > 0.9 * areaOf(page) || inner.some((s) => shared(m.spot, s) > 0.8 * areaOf(s))
    const behind = layout.ground.photo || layout.marks.some((m) => m.fill?.photo && covers(m))
    let start = guides.length ? Math.max(least, frame.y) : least,
      base = page.height - 0.35 * scale
    // A photo can have a logo or a band in it. Only the places of the company are safe there.
    const safe = around([...usual, ...(main ? [main] : [])].concat(usual.length || main ? [] : [page]))
    if (behind && safe.height > 0.45 * page.height) {
      start = Math.max(start, safe.y)
      base = Math.min(base, bottom(safe))
    }
    const region = { x: left, y: start, width: end - left, height: base - start }
    const wide = (s: Spot, by = gap): Spot => ({
      x: s.x - by,
      y: s.y - by,
      width: s.width + 2 * by,
      height: s.height + 2 * by,
    })
    const marks = layout.marks
      .filter((m) => !covers(m) && !(m.hollow && areaOf(m.spot) > 0.4 * areaOf(page)))
      .sort((a, b) => areaOf(b.spot) - areaOf(a.spot))
      .slice(0, 40)
    const fixed = [...(title ? [wide(title, 0.08 * scale)] : []), ...feet.map((s) => wide(s, 0.04 * scale))]
    const enough = (s: Spot | undefined) =>
      s && areaOf(s) > 0.3 * areaOf(page) && s.height > 0.3 * page.height
    const free = largest(region, [...fixed, ...marks.map((m) => wide(m.spot))])
    if (enough(free)) return free!
    // The design has shapes under the content of the company, so they are not in the way.
    const other = marks.filter((m) => !usual.some((s) => shared(m.spot, s) > 0.02 * areaOf(s)))
    const second = largest(region, [...fixed, ...other.map((m) => wide(m.spot))])
    if (enough(second)) return second!
    return [free, second].filter((s) => s !== undefined).sort((a, b) => areaOf(b) - areaOf(a))[0] ?? region
  }
}

/** The largest rectangle in `region` that touches none of the others. */
export function largest(region: Spot, others: readonly Spot[]): Spot | undefined {
  const near = others.filter((o) => shared(o, region) > 0)
  const edges = [
    ...new Set([
      region.x,
      right(region),
      ...near.flatMap((o) => [o.x, right(o)]).filter((x) => x > region.x && x < right(region)),
    ]),
  ].sort((a, b) => a - b)
  let best: Spot | undefined
  for (const [i, x] of edges.entries())
    for (const end of edges.slice(i + 1)) {
      const width = end - x
      if (width < 0.25 * region.width) continue
      const between = near.filter((o) => o.x < end - 1e-6 && right(o) > x + 1e-6).sort((a, b) => a.y - b.y)
      let y = region.y
      for (const next of [...between, { x, y: bottom(region), width, height: 0 }]) {
        const height = Math.min(next.y, bottom(region)) - y
        // With the same area, the one that comes first stays.
        if (height > 0 && width * height > (best ? areaOf(best) : 0) + 1e-6) best = { x, y, width, height }
        y = Math.max(y, bottom(next))
      }
    }
  return best
}
