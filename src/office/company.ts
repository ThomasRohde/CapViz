import { contrast } from '../scene/color.js'
import type { Theme } from '../scene/theme.js'
import { isWide, sectionsXml } from './design.js'
import type { Design, Page, Parts, Slides, TextPage, ViewPage } from './design.js'
import { cutAtWord, fitList, linesOf, sizeFor, sizesFrom, widthOf } from './measure.js'
import type { Print } from './measure.js'
import { addNotesMaster, addSettings } from './own.js'
import { endingOf, pathTo, relsOf } from './package.js'
import type { Relation } from './package.js'
import type { Cover } from './pptx.js'
import { declaration, fieldId, flush, holder, jump, office, packaged, paragraph, run } from './slide.js'
import type { Spot } from './slide.js'
import { areaOf, isText, isTitle, Template } from './template.js'
import type { Ground, Layout, Place } from './template.js'
import { slideSize } from './size.js'
import { themeFor } from './tones.js'
import { childOf, childrenOf, piecesOf, prefixed, xmlEscape } from './xml.js'
import type { XmlNode } from './xml.js'

/** What a drawing needs to suit the template of a company. */
export interface TemplateLook {
  /** The colours and the fonts of the template, for the option `theme` of a drawing. */
  theme: Theme
  /**
   * The size of a drawing that fills its place beside the findings. `wide` is the size over the full width, with the
   * findings below. A narrow slide has none. `whole` is the room of a slide without findings.
   */
  picture: {
    width: number
    height: number
    wide?: { width: number; height: number }
    whole?: { width: number; height: number }
  }
  /** The names of the layouts that the slides use. */
  layouts: { cover?: string; view: string; text: string }
  /** What a person should know about this template, in full sentences. */
  notes: readonly string[]
}

// The choice of the layouts -----------------------------------------------------------------------

/** Where the parts of a slide with a view go. */
interface Places {
  picture: Spot
  findings: Spot
  /** One line below the picture. */
  source: Spot
  /** The place of the last link. The others stand above it. */
  link: Spot
}
/**
 * The parts of the free room. `foot` keeps one line at the bottom for the label and the source. The links stand at the
 * right of this line or, beside a picture, below the sentences, so that the picture keeps its size.
 */
function placesIn(
  room: Spot,
  scale: number,
  findings: boolean,
  foot: boolean,
  links = 0,
  /** The picture has the full width. */
  wide = false,
): Places {
  const line = 0.24 * scale
  const gap = 0.25 * scale
  const width = room.width
  const beside = findings && !wide && width / (room.height - (foot ? 1.33 * line : 0)) >= 1.15
  const lines = Math.max(foot ? 1 : 0, beside ? 0 : links)
  const height = room.height - (lines ? lines * line + 0.08 * scale : 0)
  const y = room.y + room.height - line
  const source = { x: room.x, y, width: links ? width * 0.68 : width, height: line }
  const link = { x: room.x + width * 0.7, y, width: width * 0.3, height: line }
  const picture = { ...room, height }
  if (!findings) return { picture, findings: { ...room, width: 0, height: 0 }, source, link }
  // On a narrow slide, the sentences go below the picture.
  if (!beside) {
    const low = wide ? 0.5 * scale : Math.max(1.1 * scale, height * 0.24)
    const top = height - low - 0.12 * scale
    return {
      picture: { ...room, height: top },
      findings: { ...room, y: room.y + top + 0.12 * scale, height: low },
      source,
      link,
    }
  }
  const aside = Math.min(3.1 * scale, Math.max(1.9 * scale, width * 0.23))
  const x = room.x + width - aside
  const used = Math.max(foot ? 1 : 0, links)
  return {
    picture: { ...picture, width: width - aside - gap },
    findings: { x, y: room.y, width: aside, height: room.height - (used ? used * line + 0.08 * scale : 0) },
    source: { ...source, width: links ? width - aside - gap : width },
    link: { x, y, width: aside, height: line },
  }
}

/** Without a place for a title, the title takes the top of the free room. */
const titleHeight = 0.55
const belowTitle = (room: Spot, scale: number): Spot => ({
  ...room,
  y: room.y + (titleHeight + 0.1) * scale,
  height: room.height - (titleHeight + 0.1) * scale,
})

interface Choice {
  view: Layout
  cover?: Layout
  text: Layout
  /** The free place on the slide with a view. */
  room: Spot
}

const visible = (page: Spot, s: Spot | undefined) =>
  !!s &&
  s.width > 0.5 &&
  s.x > -0.1 &&
  s.y > -0.1 &&
  s.x + s.width < page.width + 0.2 &&
  s.y + s.height < page.height + 0.2
const titleOf = (t: Template, l: Layout) => l.places.find((p) => isTitle(p) && visible(t.page, p.spot))
/** The place for the sentences: the largest one with text. */
const bodyOf = (t: Template, l: Layout) =>
  l.places
    .filter((p) => isText(p) && p.type !== 'subTitle' && visible(t.page, p.spot))
    .sort((a, b) => areaOf(b.spot!) - areaOf(a.spot!))[0] as Place | undefined

/** True for "Retail Bank Reference Model" and the name "Retail bank". A part of a word is not enough. */
const beginsWith = (text: string, name: string) =>
  text.trim().toLowerCase().startsWith(name.toLowerCase()) &&
  !/^\p{L}/u.test(text.trim().slice(name.length))

/** The name of the view and the source share one line, when the layout has no place for one of them. */
function needsLine(t: Template, l: Layout) {
  const { sub, foot } = t.lines(l, titleOf(t, l)?.spot)
  return !sub || !foot
}

/** A drawing on this ground can be read, and has colours that a person can tell apart. */
const calm = (g: Ground) =>
  !g.photo && Math.max(contrast(g.color, '#FFFFFF'), contrast(g.color, '#000000')) >= 7.5

function choose(t: Template): Choice {
  const { page, scale } = t
  const best = <T>(list: readonly T[], score: (x: T) => number): T | undefined => {
    let top = 0,
      found: T | undefined
    // A layout that comes first is the normal one, so another must be clearly better.
    for (const x of list) {
      const s = score(x)
      if (s > top * 1.03) [top, found] = [s, x]
    }
    return found
  }
  // The old slides tell which master the company uses. A template without slides starts with the normal one.
  const uses = (part: string) =>
    t.layouts.filter((l) => l.master.part === part).reduce((sum, l) => sum + l.used, 0)
  const order = [...t.masters].sort((a, b) => uses(b.part) - uses(a.part))
  const rooms = new Map<Layout, Spot>()
  const roomOf = (l: Layout) => {
    let room = rooms.get(l)
    if (!room) rooms.set(l, (room = t.room(l, titleOf(t, l)?.spot)))
    return room
  }
  const forView = (l: Layout) => {
    const title = titleOf(t, l)
    if (!title || /^vert|^title$|^secHead$/.test(l.type) || t.writing(l, title).vertical) return 0
    const kind =
      l.type === 'titleOnly' || t.empty(l) ? 1.6 : ({ obj: 1.15, tx: 1.15, cust: 1 }[l.type] ?? 0.7)
    const { picture } = placesIn(roomOf(l), scale, true, needsLine(t, l))
    const size = Math.min(picture.width / 1000, picture.height / 592)
    return (
      Math.max(0, size) ** 2 *
      kind *
      (calm(t.groundAt(l, picture)) ? 1 : 0.75) *
      (l.special ? 0.5 : 1) *
      (l.used ? 1.25 : 1)
    )
  }
  const inMaster = (part: string) => t.layouts.filter((l) => l.master.part === part)
  let view: Layout | undefined
  for (const m of order) view ??= best(inMaster(m.part), forView)
  // No layout has a title that suits. Then the title is a text of its own on the emptiest layout.
  view ??= best(t.layouts, (l) => areaOf(roomOf(l)) + 0.01) ?? t.layouts[0]
  const near = [view.master, ...order.filter((m) => m !== view.master)]

  const forText = (l: Layout) => {
    const body = bodyOf(t, l)
    if (!body?.spot || !titleOf(t, l) || t.writing(l, body).vertical) return 0
    const { sub, foot } = t.lines(l, titleOf(t, l)!.spot)
    const many = l.places.filter(
      (p) => !isTitle(p) && !/^(dt|ftr|sldNum)$/.test(p.type) && p !== sub && p !== foot,
    ).length
    // The sentences can take all the free room, when the place of the company is small.
    const part = Math.max(areaOf(body.spot), 0.8 * areaOf(roomOf(l))) / areaOf(page)
    const usual = { obj: 2, tx: 2, cust: 1 }[l.type] ?? 0.3
    return (
      Math.min(0.5, part) *
      usual *
      (many > 1 ? 0.4 : 1) *
      (calm(t.groundAt(l, body.spot)) ? 1 : 0.6) *
      (l.used ? 1.25 : 1)
    )
  }
  const text = best(inMaster(view.master.part), forText) ?? view
  const forCover = (l: Layout) => {
    const title = titleOf(t, l)
    if (!title) return 0
    const { color } = t.writing(l, title)
    const ground = t.groundAt(l, title.spot!)
    const clear = ground.photo || contrast(color, ground.color) >= 2 ? 1 : 0.6
    const kind =
      l.type === 'title'
        ? 4
        : title.type === 'ctrTitle'
          ? 3
          : l.places.some((p) => p.type === 'subTitle')
            ? 2
            : l.type === 'secHead'
              ? 1
              : 0
    return kind * clear * (l.used ? 1.1 : 1)
  }
  let cover: Layout | undefined
  for (const m of near) cover ??= best(inMaster(m.part), forCover)
  return { view, ...(cover && { cover }), text, room: roomOf(view) }
}

// The look of a drawing ---------------------------------------------------------------------------

/** The place of the picture on a slide with sentences. */
function pictureIn(t: Template, c: Choice, wide = false, findings = true) {
  const room = titleOf(t, c.view) ? c.room : belowTitle(c.room, t.scale)
  // Each slide of a deck has a link back to the answer, and it can take a line from the picture.
  return placesIn(room, t.scale, findings, needsLine(t, c.view), 1, wide).picture
}

/** The ground of the picture: the slide itself, or a white card where a drawing does not suit the slide. */
function groundFor(t: Template, c: Choice) {
  const picture = pictureIn(t, c)
  const ground = t.groundAt(c.view, picture)
  const paper = calm(ground)
  return { color: paper ? ground.color : '#FFFFFF', shaded: paper && !ground.plain }
}

function lookOf(t: Template, c: Choice) {
  const { scheme, map } = c.view.tones
  const ground = groundFor(t, c)
  const text = scheme[map.tx1 ?? 'dk1'] ?? '#000000'
  const dark = scheme[map.bg1 ?? 'lt1'] ?? '#FFFFFF'
  const theme = themeFor({
    ground: ground.color,
    ink: contrast(text, ground.color) >= contrast(dark, ground.color) ? text : dark,
    accents: [1, 2, 3, 4, 5, 6].flatMap((i) => scheme[map['accent' + i] ?? 'accent' + i] ?? []),
    font: c.view.master.theme.minor,
  })
  return { theme, ...ground }
}

/** The units of a drawing in one inch of a normal slide. A drawing of 800 units is 9.3 inches wide. */
const units = slideSize.width / 9.3

/**
 * Read the template of a company, and get the theme and the size for the drawings. Draw with them, and give
 * the same template to `toPptx`: the pictures then have the colours, the fonts and the ground of its slides.
 */
export async function templateLook(bytes: Uint8Array): Promise<TemplateLook> {
  const t = await Template.open(bytes)
  const c = choose(t)
  const picture = pictureIn(t, c)
  const wide = pictureIn(t, c, true)
  const whole = pictureIn(t, c, false, false)
  // Letters have the same size in points on a small slide, so its picture has fewer of them, and not smaller ones.
  const size = (v: number, least: number) => Math.max(least, Math.round((v / Math.max(1, t.scale)) * units))
  const { major, minor } = c.view.master.theme
  const notes: string[] = []
  const strange = [...new Set([minor, major])].filter((f) => widthOf(f) === undefined)
  if (strange.length)
    notes.push(
      'CapViz does not know how wide the letters of ' +
        strange.join(' and ') +
        ' are. It keeps some room, but look at the long texts.',
    )
  if (!titleOf(t, c.view))
    notes.push('No layout of the template has a title that suits. The title is a text box.')
  if (await labelled(t))
    notes.push(
      'The new presentation keeps the sensitivity label of the template. Make sure that it is correct.',
    )
  return {
    theme: lookOf(t, c).theme,
    picture: {
      width: size(picture.width, 200),
      height: size(picture.height, 150),
      ...(wide.width > picture.width * 1.15 && {
        wide: { width: size(wide.width, 200), height: size(wide.height, 150) },
      }),
      whole: { width: size(whole.width, 200), height: size(whole.height, 150) },
    },
    layouts: { ...(c.cover && { cover: c.cover.name }), view: c.view.name, text: c.text.name },
    notes,
  }
}

const labelType = 'classificationlabels'
async function labelled(t: Template) {
  const links = await t.file.relations('')
  if (links.some((r) => r.type === labelType && r.part)) return true
  const own = links.find((r) => r.type === 'custom-properties')?.part
  return own !== undefined && /MSIP_Label_/.test(await t.file.text(own))
}

/** The smallest text on a slide in points. */
const least = 10

// The slides --------------------------------------------------------------------------------------

/** The text of a footer in a layout, with the number of this slide in place of its field. */
function footText(node: XmlNode | undefined, number: number | undefined): string {
  let any = false
  let said = ''
  const text = childrenOf(childOf(node, 'txBody'), 'p')
    .map((p) => {
      const inside = p.children
        .map((c) => {
          const words = childOf(c, 't')?.text ?? ''
          if (c.name === 'fld' && c.attrs.type === 'slidenum') {
            if (number === undefined) return ''
            any = true
            return `<a:fld id="${fieldId}" type="slidenum"><a:rPr lang="en-GB" dirty="0"/><a:t>${number}</a:t></a:fld>`
          }
          if ((c.name !== 'r' && c.name !== 'fld') || !words) return ''
          any ||= number === undefined && words.trim() !== ''
          said += words
          return run(words)
        })
        .join('')
      return `<a:p>${inside || '<a:endParaRPr lang="en-GB"/>'}</a:p>`
    })
    .join('')
  // Some programs write what the place is for, such as `<footer>`.
  if (any && !/^\s*(<.*>|footer|footer text)\s*$/i.test(said)) return text
  return number === undefined
    ? ''
    : `<a:p><a:fld id="${fieldId}" type="slidenum"><a:rPr lang="en-GB" dirty="0"/><a:t>${number}</a:t></a:fld><a:endParaRPr lang="en-GB"/></a:p>`
}

const sized = (size: number, usual?: number) => (size === usual ? '' : ` sz="${Math.round(size * 100)}"`)
const paperFill = '<a:solidFill><a:srgbClr val="FFFFFF"><a:alpha val="88000"/></a:srgbClr></a:solidFill>'
const shrink = '<a:bodyPr><a:normAutofit/></a:bodyPr>'
/** A template can go from the right to the left. There, English text needs its own direction. */
const latin = (text: string) => !/^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFEFC]/u.test(text)
const direction = (back: boolean, text: string) => (back && latin(text) ? '<a:pPr rtl="0"/>' : '')
const textInk = '<a:solidFill><a:schemeClr val="tx1"/></a:solidFill>'
/** The new versions of PowerPoint keep the colour of the text for a link with this mark. */
const sameColor =
  '<a:extLst><a:ext uri="{A12FA001-AC4F-418D-AE19-62706E023703}"><ahyp:hlinkClr xmlns:ahyp="http://schemas.microsoft.com/office/drawing/2018/hyperlinkcolor" val="tx"/></a:ext></a:extLst>'

class CompanyDesign implements Design {
  readonly media: string
  readonly notesMaster: string
  readonly format: string
  constructor(
    private readonly t: Template,
    private readonly choice: Choice,
    private readonly kept: Kept,
    readonly company: string | undefined,
  ) {
    const ratio = t.page.width / t.page.height
    this.format =
      Math.abs(ratio - 16 / 9) < 0.02
        ? 'Widescreen'
        : Math.abs(ratio - 4 / 3) < 0.02
          ? 'On-screen Show (4:3)'
          : 'Custom'
    // A picture of the template can have any name.
    const names = [...kept.parts].map((p) => p.toLowerCase())
    let media = 'ppt/media/view'
    while (names.some((n) => n.startsWith(media))) media += '-'
    this.media = media
    this.notesMaster = kept.notes ?? free(names, 'ppt/notesMasters/notesMaster', '.xml')
    const look = lookOf(t, choice)
    // A gradient has more than one colour, so the drawing must be clear there.
    this.open = (ground) => look.shaded && ground.toUpperCase() === look.color.toUpperCase()
  }
  open: (ground: string) => boolean

  private page(layout: Layout, shapes: string): Page {
    const map = layout.override
    return {
      shapes,
      layout: layout.part,
      ...(this.full && { full: this.full }),
      ...(map && {
        map: `<p:clrMapOvr><a:overrideClrMapping${Object.entries(map.attrs)
          .filter(([k]) => !k.includes(':'))
          .map(([k, v]) => ` ${k}="${xmlEscape(v)}"`)
          .join('')}/></p:clrMapOvr>`,
      }),
    }
  }

  /**
   * A text that the template has a place for. It gets smaller before it goes out of its place. A line can be
   * smaller than the others: `part` is its size next to theirs.
   */
  /** The complete title of the last slide, when the slide has only its first words. */
  private full?: string
  private filled(
    layout: Layout,
    place: Place,
    id: number,
    name: string,
    given: readonly { text: string; part?: number }[],
    /** Another place than the one of the layout. */
    spot?: Spot,
  ): string {
    let lines = given
    const { t } = this
    const w = t.writing(layout, spot ? { ...place, spot } : place)
    const look: Print = { font: w.font, bold: w.bold, caps: w.caps }
    const of = (size: number, part = 1) => (part === 1 ? size : Math.max(10, Math.round(size * part)))
    const counts = (s: number) => lines.map((l) => linesOf(l.text, of(s, l.part), w.width * 0.98, look))
    // The place of the company can be for a very small text, and a board cannot read that.
    const usual = Math.max(w.size, least)
    const sizes = sizesFrom(usual, Math.min(usual, Math.max(name === 'Title' ? 12 : least, w.size * 0.4)))
    const fits = (s: number) => {
      const used = counts(s)
      // The company says that one line of the usual size fits here.
      if (lines.length === 1 && used[0] === 1 && s === usual) return true
      const high = lines.reduce((sum, l, i) => sum + used[i] * of(s, l.part) * w.leading, 0)
      return high + (lines.length - 1) * w.before * (s / w.size) <= w.height * 1.01
    }
    // One word alone on the second line looks bad, so a text that is a little smaller is better.
    const size =
      sizes.find((s) => s >= w.size * 0.8 && lines.length === 1 && counts(s)[0] === 1 && fits(s)) ??
      sizeFor(sizes, fits)
    if (given.length === 1) {
      const [{ text, part }] = given
      const short = cutAtWord(text, (cut) => {
        lines = [{ text: cut, part }]
        return fits(size) || counts(size)[0] === 1
      })
      lines = [{ text: short, part }]
      if (short !== text && name === 'Title') this.full = text
    }
    const color = this.colorFor(layout, place)
    return holder({
      id,
      name,
      ph: place.ph,
      ...(spot && { spot }),
      body: shrink,
      text: lines
        .map((l) =>
          paragraph(
            l.text,
            direction(w.back, l.text),
            sized(of(size, l.part), w.known ? w.size : undefined),
            color,
          ),
        )
        .join(''),
    })
  }

  /** A colour for a text that nobody can read, for example white text for a photo that is not there. */
  private colorFor(layout: Layout, place: Place) {
    const { t } = this
    const { color, tinted } = t.writing(layout, place)
    const ground = t.groundAt(layout, place.spot!)
    if (!ground.photo && contrast(color, ground.color) < 2)
      return `<a:solidFill>${t.inkOn(layout, ground).xml}</a:solidFill>`
    return tinted ? '' : `<a:solidFill><a:srgbClr val="${color.slice(1)}"/></a:solidFill>`
  }

  private title(layout: Layout, text: string, room: Spot) {
    this.full = undefined
    const place = titleOf(this.t, layout)
    if (place) {
      const w = this.t.writing(layout, place)
      const look = { font: w.font, bold: w.bold, caps: w.caps }
      const free = w.vertical ? undefined : this.t.clear(layout, place.spot!)
      // A short title does not come near a logo or a line, so it stays where the company wants it.
      const short = !free || linesOf(text, w.size, Math.min(w.width, free.width * 72) * 0.95, look) === 1
      return { xml: this.filled(layout, place, 2, 'Title', [{ text }], short ? undefined : free), room }
    }
    const { scale } = this.t
    const height = titleHeight * scale
    const font = layout.master.theme.major
    const size = sizeFor(
      sizesFrom(Math.round(26 * scale), 12),
      (s) => linesOf(text, s, room.width * 72 * 0.97, { font, bold: true }) === 1,
    )
    const rows = Math.max(1, Math.floor((height * 72) / (size * 1.2)))
    const short = cutAtWord(
      text,
      (cut) => linesOf(cut, size, room.width * 72 * 0.97, { font, bold: true }) <= rows,
    )
    if (short !== text) this.full = text
    const spot = { ...room, height }
    const { xml } = this.t.inkOn(layout, this.t.groundAt(layout, spot))
    return {
      xml: holder({
        id: 2,
        name: 'Title',
        spot,
        body: flush('t'),
        text: paragraph(
          short,
          '',
          sized(size) + ' b="1"',
          `<a:solidFill>${xml}</a:solidFill><a:latin typeface="+mj-lt"/>`,
        ),
      }),
      room: belowTitle(room, scale),
    }
  }

  /** The number and the footer, where the layout has a place for them. */
  private feet(layout: Layout, number: number | undefined) {
    const { firstSlideNum, showSpecialPlsOnTitleSld } = this.t.presentation.attrs
    const start = Number(firstSlideNum ?? 1)
    // The company can say that its first slide has no footer.
    if (number === undefined && /^(0|false)$/.test(showSpecialPlsOnTitleSld ?? '')) return ''
    return layout.places
      .map((p, i) => {
        if (layout.off.has(p.type) || !p.spot || (p.type !== 'sldNum' && p.type !== 'ftr')) return ''
        if (p.type === 'sldNum' && number === undefined) return ''
        const n = p.type === 'sldNum' ? number! + start - 1 : undefined
        const text = footText(p.node, n) || footText(p.parent, n)
        const name = p.type === 'sldNum' ? 'Slide number' : 'Footer'
        return text && holder({ id: 3e6 + i, name, ph: p.ph, text })
      })
      .join('')
  }

  /** A text of our own beside the parts of the company, in its font and in a colour that can be read. */
  private note(
    layout: Layout,
    o: {
      id: number
      name: string
      spot: Spot
      size: number
      lines: readonly string[]
      quiet?: boolean
      align?: string
      anchor?: string
      before?: number
      link?: string
    },
  ) {
    const { t } = this
    const behind = t.groundAt(layout, o.spot)
    // Nobody can read a text on a photo, so it gets a light card, like the picture.
    const card = behind.photo
    const ground = card ? { ...behind, color: '#FFFFFF' } : behind
    const ink = t.inkOn(layout, ground)
    const weak =
      o.quiet && contrast(ink.color, ground.color) >= 9
        ? ink.xml.replace(/^<(a:\w+)([^]*)\/>$/, '<$1$2><a:alpha val="72000"/></$1>')
        : ink.xml
    const look = `<a:solidFill>${weak}</a:solidFill><a:latin typeface="+mn-lt"/>`
    const format = (text: string, i: number) =>
      `<a:pPr marL="0" indent="0" algn="${o.align ?? 'l'}"${latin(text) ? ' rtl="0"' : ''}><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="${i ? Math.round((o.before ?? 0) * 100) : 0}"/></a:spcBef><a:buNone/></a:pPr>`
    return holder({
      id: o.id,
      name: o.name,
      spot: o.spot,
      ...(card && {
        fill: paperFill,
      }),
      body: flush(o.anchor ?? 't', card ? 0.05 * t.scale : 0),
      text: o.lines.map((l, i) => paragraph(l, format(l, i), sized(o.size), look)).join(''),
      ...(o.link && { link: o.link }),
    })
  }

  /**
   * What the slide is, and where the data comes from. They go in the small places of the company, and what has
   * no place there goes in one line at the bottom of the free room.
   */
  private small(layout: Layout, spot: Spot, label: string | undefined, source: string | undefined) {
    // The label often has the name of the model, and one time is enough.
    if (source && label?.includes(source.trim())) source = undefined
    if (source)
      label = label
        ?.split(/(?<=[.?!]) /)
        .filter((part) => !beginsWith(source!, part.replace(/\.$/, '')))
        .map((part) => {
          // "Iceberg, Insurer." keeps the name of the view.
          const at = part.lastIndexOf(', ')
          return at > 0 && beginsWith(source!, part.slice(at + 2).replace(/\.$/, ''))
            ? part.slice(0, at) + '.'
            : part
        })
        .join(' ')
    const { t } = this
    const { sub, foot } = t.lines(layout, titleOf(t, layout)?.spot)
    let xml = ''
    const rest: string[] = []
    if (label && sub) xml += this.filled(layout, sub, 7, 'Label', [{ text: label }])
    else if (label) rest.push(label)
    if (source && foot) xml += this.filled(layout, foot, 6, 'Source', [{ text: source }])
    else if (source) rest.push(source)
    if (!rest.length) return { xml, line: false }
    const all = rest
      .map((s) => s.trim())
      .join('. ')
      .replace(/([.!?…])\. /g, '$1 ')
    const look = { font: layout.master.theme.minor }
    const fits = (size: number) => (s: string) => linesOf(s, size, spot.width * 72 * 0.96, look) === 1
    const size = sizeFor(
      sizesFrom(Math.max(least, Math.round(10 * t.scale)), Math.max(least, Math.round(9 * t.scale))),
      (s) => fits(s)(all),
    )
    const text = cutAtWord(all, fits(size))
    const o = { id: 8, name: rest.length > 1 ? 'Label and source' : label ? 'Label' : 'Source', spot, size }
    return { xml: xml + this.note(layout, { ...o, lines: [text], quiet: true, anchor: 'b' }), line: true }
  }

  cover(cover: Cover): Page {
    const { t, choice } = this
    const layout = choice.cover ?? choice.view
    const head = titleOf(t, layout)
    // Without a layout for a first slide, the texts stand a little above the middle.
    const { y, height } = choice.room
    const free = head ? choice.room : { ...choice.room, y: y + height * 0.3, height: height * 0.7 }
    const { xml, room } = this.title(layout, cover.title.replaceAll('\n', ' '), free)
    const said = [
      ...(cover.subtitle?.split('\n') ?? []).map((text) => ({ text })),
      ...(cover.note ? [{ text: cover.note, part: 0.65 }] : []),
    ].filter((l) => l.text.trim())
    // Other places on a first slide are for a name or a date, and nobody knows which one.
    const place =
      layout.places.find((p) => p.type === 'subTitle' && visible(t.page, p.spot)) ??
      (choice.cover ? bodyOf(t, layout) : undefined)
    let more = ''
    if (said.length && place) more = this.filled(layout, place, 3, 'Subtitle', said)
    else if (said.length) {
      const spot = head && choice.cover ? t.room(layout, head.spot) : room
      const size = Math.round(18 * t.scale)
      const lines = said.map((l) => l.text)
      more = this.note(layout, { id: 3, name: 'Subtitle', spot, size, lines, before: size / 2 })
    }
    return this.page(layout, xml + more + this.feet(layout, undefined))
  }

  view(p: ViewPage): Page {
    const { t, choice } = this
    const { scale } = t
    const layout = choice.view
    const { xml, room } = this.title(layout, p.title, choice.room)
    const places = (wide: boolean) =>
      placesIn(room, scale, p.findings.length > 0, needsLine(t, layout), p.links.length, wide)
    const wide = p.findings.length > 0 && isWide(p.shape, places(false).picture, places(true).picture)
    const at = places(wide)
    const sizes = (wide ? [14, 13, 12] : [16, 15, 14, 13, 12, 11, 10]).map((s) =>
      Math.max(least, Math.round(s * scale * 2) / 2),
    )
    const gap = (wide ? 3 : 9) * scale
    const { size, shown } = fitList(p.findings, at.findings, sizes, layout.master.theme.minor, gap)
    const beside = { id: 5, name: 'Findings', spot: at.findings, size, lines: shown, before: gap }
    const link = (l: ViewPage['links'][number], i: number) =>
      this.note(layout, {
        id: 2e6 + i,
        name: 'Link: ' + l.label,
        spot: { ...at.link, y: at.link.y - (p.links.length - 1 - i) * at.link.height },
        size: Math.max(least, Math.round(11 * scale)),
        lines: [l.label],
        align: 'r',
        anchor: 'b',
        link: l.rel,
      })
    return this.page(
      layout,
      xml +
        p.picture(at.picture) +
        (shown.length ? this.note(layout, beside) : '') +
        this.small(layout, at.source, p.label, p.source).xml +
        p.links.map(link).join('') +
        this.feet(layout, p.number),
    )
  }

  text(p: TextPage): Page {
    const { t } = this
    const { scale } = t
    const layout = this.choice.text
    const own = titleOf(t, layout)
    const free = layout === this.choice.view ? this.choice.room : t.room(layout, own?.spot)
    const { xml, room } = this.title(layout, p.title, free)
    const at = placesIn(room, scale, false, true)
    const small = this.small(layout, at.source, p.label, p.source)
    const place = bodyOf(t, layout)
    const w = place && t.writing(layout, place)
    const look = { font: w?.font ?? layout.master.theme.minor, caps: w?.caps ?? false }
    // The answer of a deck is the first sentence of the same text, with larger letters. The others are then its reasons.
    const { lead } = p
    const points: (TextPage['points'][number] & { first?: boolean })[] = [
      ...(lead ? [{ ...lead, first: true }] : []),
      ...p.points,
    ]
    const rels = [...(lead ? [p.leadRel] : []), ...p.rels]
    const larger = (s: number) => Math.round(s * 1.2 * 2) / 2
    const strong = !lead && p.points.some((q) => q.more)
    const boldAt = (i: number) => strong || !!w?.bold || !!points[i].first
    const leading = w?.leading ?? 1.2
    const good = 12 * scale
    // The space before the arrow does not break, so the arrow never stands alone on a line.
    const after = (i: number) => (rels[i] ? '\u00A0→' : '')
    const smaller = (s: number) => Math.max(least, Math.round(s * 0.7))

    /** The size and the space between the sentences in a place. */
    const fit = (spot: Spot) => {
      const inner =
        place?.spot && w
          ? { x: place.spot.width * 72 - w.width, y: place.spot.height * 72 - w.height }
          : { x: 0, y: 0 }
      const high = spot.height * 72 - inner.y
      const wide = (spot.width * 72 - inner.x - (w?.margin ?? 0)) * 0.97
      const tall = (s: number) =>
        points.reduce(
          (sum, q, i) =>
            sum +
            linesOf(q.text + after(i), q.first ? larger(s) : s, wide, { ...look, bold: boldAt(i) }) *
              (q.first ? larger(s) : s) *
              leading +
            (q.more ? linesOf(q.more, smaller(s), wide, look) * smaller(s) * leading : 0),
          0,
        )
      // A board must be able to read it, also when the company writes its own texts very small.
      const largest = Math.round(Math.min(24 * scale, Math.max(18 * scale, w?.size ?? 24 * scale)))
      const gaps = Math.max(1, points.length - 1)
      const fits = (s: number) => tall(s) + gaps * 0.4 * s <= high
      // A sentence on one line reads faster, so a size that is a little smaller can be better.
      const single = (s: number) =>
        points.every(
          (q, i) =>
            q.first || linesOf(q.text + after(i), s, wide * 0.95, { ...look, bold: boldAt(i) }) === 1,
        )
      const sizes = sizesFrom(largest, least)
      const size =
        sizes.find((s) => s >= Math.max(largest * 0.82, 14 * scale) && single(s) && fits(s)) ??
        sizeFor(sizes, fits)
      return { spot, size, before: Math.max(0, Math.min(size * 1.15, (high - tall(size)) / gaps)) }
    }
    // The sentences end above the line at the bottom, and start below a title that has no place of its own.
    const full = place?.spot ?? at.picture
    const top = own ? full.y : Math.max(full.y, room.y)
    const end = Math.min(full.y + full.height, small.line ? at.source.y - 0.04 * scale : Infinity)
    const clipped = { ...full, y: top, height: Math.max(0.3, end - top) }
    let best = fit(clipped)
    // Some places are only for a few words. Then the sentences take all the free room.
    if (best.size < good && areaOf(at.picture) > 1.2 * areaOf(clipped)) best = fit(at.picture)
    const { spot, size, before } = best
    const moved = !place || spot !== clipped || Math.abs(clipped.height - full.height) > 0.01

    const card = !place && t.groundAt(layout, spot).photo
    const ink = place
      ? this.colorFor(layout, place)
      : `<a:solidFill>${t.inkOn(layout, card ? { color: '#FFFFFF', plain: true, photo: false } : t.groundAt(layout, spot)).xml}</a:solidFill><a:latin typeface="+mn-lt"/>`
    const usual = w?.known ? w.size : undefined
    const head = sized(size, usual)
    const text = points
      .map((q, i) => {
        const rel = rels[i]
        const rich = (q.first ? sized(larger(size), usual) : head) + (boldAt(i) && !w?.bold ? ' b="1"' : '')
        const way = (w?.back ?? true) && latin(q.text) ? ' rtl="0"' : ''
        const space = `<a:spcBef><a:spcPts val="${i ? Math.floor(before * 100) : 0}"/></a:spcBef>`
        const format = place
          ? `<a:pPr${way}>${space}</a:pPr>`
          : `<a:pPr marL="0" indent="0"${way}>${space}<a:buNone/></a:pPr>`
        // A link changes the colour of a text and puts a line below it, so the sentence itself has none.
        const arrow = rel
          ? run('\u00A0', rich, ink) + run('→', rich, (ink || textInk) + jump(rel, sameColor))
          : ''
        const more = q.more
          ? `<a:br><a:rPr lang="en-GB"${head}/></a:br>` +
            run(q.more, sized(smaller(size), usual) + (w?.bold ? ' b="0"' : ''), ink)
          : ''
        return `<a:p>${format}${run(q.text, rich, ink)}${arrow}${more}</a:p>`
      })
      .join('')
    const body = holder({
      id: 3,
      name: 'Sentences',
      ...(place && { ph: place.ph }),
      ...(moved && { spot }),
      ...(card && {
        fill: paperFill,
      }),
      body: place ? shrink : flush('t', card ? 0.08 * scale : 0),
      text,
    })
    return this.page(layout, xml + (text && body) + small.xml + this.feet(layout, p.number))
  }

  async finish(parts: Parts, slides: Slides) {
    const { t, kept } = this
    for (const name of kept.parts) {
      const { type, own } = t.file.typeOf(name)
      const store = /^(png|jpe?g|gif|zip|fntdata|mp4|m4a|mp3)$/.test(endingOf(name))
      const data = await t.file.bytes(name)
      if (own) parts.part(name, type, data, store)
      else parts.typed(name, type, data, store)
      const links = kept.links.get(name)
      if (!links?.length) continue
      const target = pathTo(name, slides.list[0])
      parts.add(relsOf(name), relationsXml(links.map((r) => (r.type === 'slide' ? { ...r, target } : r))))
    }
    if (!kept.notes) {
      const names = [...kept.parts].map((p) => p.toLowerCase())
      const theme = free(names, 'ppt/theme/theme', '.xml')
      addNotesMaster(parts, this.notesMaster, theme, pathTo(this.notesMaster, theme))
    }
    addSettings(parts, !kept.tables)
    this.presentation(parts, slides)
    for (const [type, name] of kept.root) parts.root.push([type, name])
    if (kept.custom) {
      parts.part(
        'docProps/custom.xml',
        'application/vnd.openxmlformats-officedocument.custom-properties+xml',
        kept.custom,
      )
      parts.root.push(['custom-properties', 'docProps/custom.xml'])
    }
  }

  /** The main part of the template with our slides in the place of its own slides. */
  private presentation(parts: Parts, { list, sections }: Slides) {
    const { kept } = this
    const main = 'ppt/presentation.xml'
    const links = kept.main.map((r) => ({ ...r, target: r.part ? pathTo(main, r.part) : r.target }))
    let next = Math.max(0, ...links.map((r) => Number(/^rId(\d{1,8})$/.exec(r.id)?.[1] ?? 0)))
    const link = (type: string, name: string) => {
      const id = 'rId' + ++next
      links.push({ id, type, full: office + type, target: pathTo(main, name), outside: false })
      return id
    }
    const names =
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    const ids = list.map((name, i) => `<p:sldId id="${256 + i}" r:id="${link('slide', name)}"/>`).join('')
    const ours = new Map([['sldIdLst', `<p:sldIdLst ${names}>${ids}</p:sldIdLst>`]])
    if (!kept.notes)
      ours.set(
        'notesMasterIdLst',
        `<p:notesMasterIdLst ${names}><p:notesMasterId r:id="${link('notesMaster', this.notesMaster)}"/></p:notesMasterIdLst>`,
      )
    link('presProps', 'ppt/presProps.xml')
    link('viewProps', 'ppt/viewProps.xml')
    if (!kept.tables) link('tableStyles', 'ppt/tableStyles.xml')
    const { open, children, close } = kept.text
    const old = (name: string) =>
      children
        .filter((c) => c.name === name)
        .map((c) => c.raw)
        .join('')
    const extension =
      sectionsXml(sections) &&
      `<p:extLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">${sectionsXml(sections)}</p:extLst>`
    // An extension list of the template keeps its other entries.
    const last = old('extLst')
    const extra = last ? piecesOf(last) : undefined
    const entries = extra?.children.filter((c) => c.attrs.uri !== sectionId).map((c) => c.raw) ?? []
    const end =
      extra && entries.length
        ? extra.open + entries.join('') + sectionsXml(sections) + extra.close
        : extension
    parts.part(
      main,
      'presentationml.presentation.main',
      declaration + open + order.map((name) => ours.get(name) ?? old(name)).join('') + end + close,
    )
    parts.add('ppt/_rels/presentation.xml.rels', relationsXml(links))
  }
}

const sectionId = '{521415D9-36F7-43E2-AB2F-B90AF26B5E84}'
/**
 * The children of the main part in the order of the schema, without those about the old slides. The data that a tool
 * keeps for one document, such as `custDataLst`, is not a part of the design, and it can have old texts in it.
 */
const order = [
  'sldMasterIdLst',
  'notesMasterIdLst',
  'handoutMasterIdLst',
  'sldIdLst',
  'sldSz',
  'notesSz',
  'embeddedFontLst',
  'kinsoku',
  'defaultTextStyle',
]

const relationsXml = (links: readonly Relation[]) =>
  declaration +
  `<Relationships xmlns="${packaged}relationships">` +
  links
    .map(
      (r) =>
        `<Relationship Id="${xmlEscape(r.id)}" Type="${xmlEscape(r.full)}" Target="${xmlEscape(r.target)}"${r.outside ? ' TargetMode="External"' : ''}/>`,
    )
    .join('') +
  '</Relationships>'

/** The first name with a number that no part has. */
function free(names: readonly string[], start: string, end: string) {
  let n = 1
  while (names.includes((start + n + end).toLowerCase())) n++
  return start + n + end
}

// The parts that stay -----------------------------------------------------------------------------

/** What the new file takes from the template. */
interface Kept {
  /** The names of the parts, without the main part. */
  parts: ReadonlySet<string>
  links: ReadonlyMap<string, readonly Relation[]>
  /** The links of the main part. */
  main: readonly Relation[]
  text: ReturnType<typeof piecesOf>
  /** The notes master, and whether there are table styles. */
  notes?: string
  tables: boolean
  root: readonly [string, string][]
  custom?: string
}

async function keep(t: Template): Promise<Kept> {
  const { file } = t
  const text = piecesOf(await file.text(t.main))
  const stays = text.children.filter((c) => order.includes(c.name) && c.name !== 'sldIdLst')
  const said = stays.map((c) => c.raw).join('')
  const all = await file.relations(t.main)
  const main = all.filter(
    (r) =>
      r.type === 'theme' ||
      r.type === 'tableStyles' ||
      said.includes('"' + r.id + '"') ||
      said.includes("'" + r.id + "'"),
  )
  const parts = new Set<string>()
  const links = new Map<string, readonly Relation[]>()
  const queue = main.flatMap((r) => r.part ?? [])
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    if (parts.has(name) || name === t.main) continue
    parts.add(name)
    const own = await file.relations(name)
    links.set(name, own)
    // A link to an old slide goes to the first new slide, so the old slide does not come with it.
    queue.push(...own.flatMap((r) => (r.part && r.type !== 'slide' ? r.part : [])))
  }
  const root: [string, string][] = []
  let custom: string | undefined
  for (const r of await file.relations('')) {
    if (!r.part) continue
    if (r.type === labelType) {
      root.push([r.full, r.part])
      parts.add(r.part)
    }
    if (r.type === 'custom-properties') {
      const all = piecesOf(await file.text(r.part))
      // With this mark, PowerPoint opens the file as final, and a person cannot edit it.
      const list = all.children.filter((c) => c.attrs.name !== '_MarkAsFinal')
      if (list.length) custom = declaration + all.open + list.map((c) => c.raw).join('') + all.close
    }
  }
  const id = childOf(childOf(t.presentation, 'notesMasterIdLst'), 'notesMasterId')
  const notes = id && main.find((r) => r.id === prefixed(id.attrs, 'id'))?.part
  return {
    parts,
    links,
    main,
    text,
    ...(notes && { notes }),
    tables: main.some((r) => r.type === 'tableStyles' && r.part),
    root,
    ...(custom && { custom }),
  }
}

/** The template of a company as a design. */
export async function companyDesign(bytes: Uint8Array): Promise<Design> {
  const t = await Template.open(bytes)
  const app = (await t.file.relations('')).find((r) => r.type === 'extended-properties')?.part
  const company = app && childOf(await t.file.xml(app), 'Company')?.text.trim()
  return new CompanyDesign(t, choose(t), await keep(t), company || undefined)
}
