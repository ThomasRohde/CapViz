import { nice } from '../model/atlas.js'
import { mix } from '../scene/color.js'
import { stillGuide } from '../scene/frame.js'
import type { Scene } from '../scene/frame.js'
import type { Box } from '../scene/geometry.js'
import { systemFonts } from '../scene/text.js'
import { makeTheme, pick } from '../scene/theme.js'
import type { Theme, ThemeInput } from '../scene/theme.js'
import { count } from '../views/view.js'
import { toPlainSvg, toShapes } from './picture.js'
import { inkOf } from './paint.js'
import { xmlEscape } from './xml.js'
import { writeZip } from './zip.js'
import type { ZipFile } from './zip.js'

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
  points: readonly {
    text: string
    /** A smaller line below it. */
    more?: string
    /** The `id` of the slide that tells more. In a slide show, a click on the sentence goes there. */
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
  /** The colours of the file. The default is `light`, or `dark` when all scenes are dark. */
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

const inch = 914400
const page = { width: 12192000, height: 6858000 }
const I = (v: number) => Math.round(v * inch)
/** The places on a slide with a view, in inches. */
const spots = {
  label: { x: 0.5, y: 0.36, width: 8.6, height: 0.28 },
  title: { x: 0.5, y: 0.69, width: 12.33, height: 0.62 },
  picture: { x: 0.5, y: 1.36, width: 9.3, height: 5.5 },
  findings: { x: 10.05, y: 1.36, width: 2.78, height: 5.5 },
  source: { x: 0.5, y: 6.96, width: 10.5, height: 0.28 },
  link: { x: 9.33, y: 0.36, width: 3.5, height: 0.28 },
  number: { x: 11.83, y: 6.96, width: 1, height: 0.28 },
}
const front = {
  title: { x: 0.8, y: 1.55, width: 5.7, height: 2.35 },
  subtitle: { x: 0.8, y: 4.1, width: 5.7, height: 1.3 },
  note: { x: 0.8, y: 6.7, width: 5.7, height: 0.3 },
  blocks: { x: 7.3, y: 0.95, width: 5.2, height: 5.3 },
  key: { x: 7.3, y: 6.7, width: 5.2, height: 0.3 },
}
type Spot = { x: number; y: number; width: number; height: number }

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const spaces =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
const packaged = 'http://schemas.openxmlformats.org/package/2006/'
const hex = (color: string) => inkOf(color)?.color ?? '000000'

const frameXml = (s: Spot, tag = 'a:xfrm') =>
  `<${tag}><a:off x="${I(s.x)}" y="${I(s.y)}"/><a:ext cx="${I(s.width)}" cy="${I(s.height)}"/></${tag}>`
const relations = (list: readonly (readonly [string, string])[]) =>
  declaration +
  `<Relationships xmlns="${packaged}relationships">` +
  list
    .map(([type, target], i) => {
      const full = type.startsWith('http') ? type : office + type
      return `<Relationship Id="rId${i + 1}" Type="${full}" Target="${target}"/>`
    })
    .join('') +
  '</Relationships>'

const tree = (inside: string) =>
  '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
  inside +
  '</p:spTree>'

interface Holder {
  id: number
  name: string
  /** The attributes of the placeholder, such as `type="body" idx="11"`. */
  ph: string
  spot?: Spot
  body?: string
  /** The paragraphs. */
  text: string
  style?: string
}
/** A text in a placeholder. On a slide it has no place and no format, so the layout controls them. */
const holder = (h: Holder) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${h.id}" name="${h.name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${h.ph}/></p:nvPr></p:nvSpPr><p:spPr>${
    h.spot ? frameXml(h.spot) : ''
  }</p:spPr><p:txBody>${h.body ?? '<a:bodyPr/>'}<a:lstStyle>${h.style ?? ''}</a:lstStyle>${h.text}</p:txBody></p:sp>`

const paragraph = (text: string, format = '', run = '') =>
  `<a:p>${format}${text ? `<a:r><a:rPr lang="en-GB"${run} dirty="0"/><a:t>${xmlEscape(text)}</a:t></a:r>` : '<a:endParaRPr lang="en-GB"/>'}</a:p>`
const paragraphs = (texts: readonly string[], format = '', run = '') =>
  texts.map((t) => paragraph(t, format, run)).join('')
const numberField =
  '<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-GB" sz="1000"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mn-lt"/></a:rPr><a:t>‹#›</a:t></a:fld><a:endParaRPr lang="en-GB"/></a:p>'

const level = (size: number, color: string, more = '', inside = '') =>
  `<a:lvl1pPr marL="0" indent="0"${more}>${inside}<a:buNone/><a:defRPr sz="${size * 100}"><a:solidFill><a:schemeClr val="${color}"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr>`
const flush = (anchor: string, more = '<a:normAutofit/>') =>
  `<a:bodyPr vert="horz" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="${anchor}">${more}</a:bodyPr>`

function themeXml(theme: Theme, name: string) {
  const { dark } = theme
  const day = dark ? theme.ink : theme.ground,
    night = dark ? theme.ground : theme.ink
  const colors: [string, string][] = [
    ['dk1', night],
    ['lt1', day],
    ['dk2', dark ? theme.surface : theme.quiet],
    ['lt2', dark ? theme.quiet : mix(theme.ground, theme.quiet, 0.1)],
    ...Array.from({ length: 6 }, (_, i): [string, string] => [
      'accent' + (i + 1),
      pick(theme.domains, i, theme.ink),
    ]),
    ['hlink', theme.accent],
    ['folHlink', theme.quiet],
  ]
  // The first name of the list is the font. The others are only for a browser.
  const face = (family: string) =>
    xmlEscape(
      family
        .split(',')[0]
        .trim()
        .replace(/^['"]|['"]$/g, ''),
    )
  const font = (tag: string) =>
    `<a:${tag}><a:latin typeface="${face(theme.fonts.body.family)}"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  const line = (w: number) =>
    `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr">${solid}<a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>`
  const plain = '<a:effectStyle><a:effectLst/></a:effectStyle>'
  return (
    declaration +
    `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements><a:clrScheme name="${name}">` +
    colors.map(([k, v]) => `<a:${k}><a:srgbClr val="${hex(v)}"/></a:${k}>`).join('') +
    `</a:clrScheme><a:fontScheme name="${name}">${font('majorFont')}${font('minorFont')}</a:fontScheme><a:fmtScheme name="${name}">` +
    `<a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line(6350)}${line(12700)}${line(19050)}</a:lnStyleLst>` +
    `<a:effectStyleLst>${plain.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`
  )
}

const mapping = (dark: boolean) =>
  `<p:clrMap ${dark ? 'bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"' : 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"'} accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`
const ground =
  '<p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>'
const inherit = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'

function masterXml(dark: boolean) {
  const levels = Array.from({ length: 9 }, (_, i) => {
    const size = i === 0 ? 1400 : 1200
    return `<a:lvl${i + 1}pPr marL="${i * 228600}" indent="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="800"/></a:spcBef><a:buNone/><a:defRPr sz="${size}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl${i + 1}pPr>`
  }).join('')
  return (
    declaration +
    `<p:sldMaster ${spaces}><p:cSld>${ground}` +
    tree(
      holder({
        id: 2,
        name: 'Title',
        ph: 'type="title"',
        spot: spots.title,
        body: flush('t'),
        text: paragraph('Click to edit the title'),
      }) +
        holder({
          id: 3,
          name: 'Text',
          ph: 'type="body" idx="1"',
          spot: { ...spots.picture, width: 12.33 },
          body: flush('t'),
          text: paragraph('Click to edit the text'),
        }) +
        holder({
          id: 5,
          name: 'Slide number',
          ph: 'type="sldNum" sz="quarter" idx="4"',
          spot: spots.number,
          body: flush('ctr'),
          style: level(10, 'tx2', ' algn="r"'),
          text: numberField,
        }),
    ) +
    `</p:cSld>${mapping(dark)}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst>` +
    `<p:txStyles><p:titleStyle><a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="95000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/><a:defRPr sz="2800" b="1" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${levels}</p:bodyStyle><p:otherStyle>${levels.replaceAll('<a:spcBef><a:spcPts val="800"/></a:spcBef>', '')}</p:otherStyle></p:txStyles></p:sldMaster>`
  )
}

const coverLayout = () =>
  declaration +
  // The first slide is always dark, so its colours do not follow the light or the dark ground.
  `<p:sldLayout ${spaces} type="title" preserve="1"><p:cSld name="Title"><p:bg><p:bgPr><a:solidFill><a:schemeClr val="dk1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
  tree(
    holder({
      id: 2,
      name: 'Title',
      ph: 'type="ctrTitle"',
      spot: front.title,
      body: flush('b'),
      style:
        '<a:lvl1pPr algn="l"><a:defRPr sz="4400" b="1"><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></a:defRPr></a:lvl1pPr>',
      text: paragraph('Click to edit the title'),
    }) +
      holder({
        id: 3,
        name: 'Subtitle',
        ph: 'type="subTitle" idx="1"',
        spot: front.subtitle,
        body: flush('t'),
        style: level(18, 'lt1', ' algn="l"'),
        text: paragraph('Click to edit the subtitle'),
      }) +
      holder({
        id: 4,
        name: 'Source',
        ph: 'type="body" sz="quarter" idx="13"',
        spot: front.note,
        body: flush('b'),
        style: level(11, 'lt1', ' algn="l"'),
        text: paragraph('Source of the data'),
      }) +
      holder({
        id: 5,
        name: 'Key',
        ph: 'type="body" sz="quarter" idx="14"',
        spot: front.key,
        body: flush('b'),
        style: level(11, 'lt1', ' algn="l"'),
        text: paragraph('Key'),
      }),
  ) +
  `</p:cSld>${inherit}</p:sldLayout>`

const viewLayout = () =>
  declaration +
  `<p:sldLayout ${spaces} preserve="1" userDrawn="1"><p:cSld name="View">` +
  tree(
    holder({
      id: 2,
      name: 'Title',
      ph: 'type="title"',
      text: paragraph('Click to edit the question'),
    }) +
      `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Picture"/><p:cNvSpPr><a:spLocks noGrp="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="pic" idx="10"/></p:nvPr></p:nvSpPr><p:spPr>${frameXml(spots.picture)}</p:spPr><p:txBody>${flush('ctr')}<a:lstStyle>${level(12, 'tx2', ' algn="ctr"')}</a:lstStyle>${paragraph('Click to add a picture')}</p:txBody></p:sp>` +
      holder({
        id: 4,
        name: 'Findings',
        ph: 'type="body" sz="quarter" idx="11"',
        spot: spots.findings,
        body: flush('t'),
        style: level(14, 'tx1', '', '<a:spcBef><a:spcPts val="900"/></a:spcBef>'),
        text: paragraph('Click to edit the findings'),
      }) +
      holder({
        id: 5,
        name: 'Name of the view',
        ph: 'type="body" sz="quarter" idx="12"',
        spot: spots.label,
        body: flush('b'),
        style: level(12, 'tx2', '', '<a:spcBef><a:spcPts val="0"/></a:spcBef>'),
        text: paragraph('Name of the view'),
      }) +
      holder({
        id: 6,
        name: 'Source',
        ph: 'type="body" sz="quarter" idx="13"',
        spot: spots.source,
        body: flush('ctr'),
        style: level(10, 'tx2', '', '<a:spcBef><a:spcPts val="0"/></a:spcBef>'),
        text: paragraph('Source of the data'),
      }) +
      holder({ id: 7, name: 'Slide number', ph: 'type="sldNum" sz="quarter" idx="4"', text: numberField }),
  ) +
  `</p:cSld>${inherit}</p:sldLayout>`

const notesMaster = () =>
  declaration +
  `<p:notesMaster ${spaces}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
  tree(
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>` +
      holder({
        id: 3,
        name: 'Notes',
        ph: 'type="body" sz="quarter" idx="3"',
        spot: { x: 0.75, y: 4.8125, width: 6, height: 3.9375 },
        body: '<a:bodyPr/>',
        text: paragraph('Click to edit the notes'),
      }),
  ) +
  `</p:cSld>${mapping(false)}<p:notesStyle><a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:spcBef><a:spcPts val="400"/></a:spcBef><a:defRPr sz="1200" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`

const notesXml = (text: string) =>
  declaration +
  `<p:notes ${spaces}><p:cSld>` +
  tree(
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>` +
      holder({
        id: 3,
        name: 'Notes',
        ph: 'type="body" idx="1"',
        text: paragraphs(text.split('\n').filter(Boolean)),
      }),
  ) +
  `</p:cSld>${inherit}</p:notes>`

/** The size for a title that goes on one line, with 28 points as the largest. */
function fitTitle(title: string) {
  const width = spots.title.width * 72 * 0.97
  const sizes = [28, 26, 24, 22, 20, 18]
  return sizes.find((size) => systemFonts.body.width(title, size, 700) <= width) ?? 18
}

/** The largest text that fits beside the picture, and the sentences that have room. */
function fitFindings(texts: readonly string[]) {
  const face = systemFonts.body
  const width = spots.findings.width * 72 * 0.96
  const tall = (list: readonly string[], size: number) =>
    list.reduce((sum, t) => {
      let lines = 1,
        used = 0
      for (const word of t.split(/\s+/)) {
        const w = face.width(word + ' ', size, 400)
        if (used && used + w > width) {
          lines++
          used = 0
        }
        used += w
      }
      return sum + lines * size * 1.2 + 9
    }, 0)
  const room = spots.findings.height * 72
  const shown = [...texts]
  for (;;) {
    for (const size of [16, 15, 14, 13, 12]) if (tall(shown, size) <= room) return { size, shown }
    if (shown.length < 2) return { size: 12, shown }
    shown.pop()
  }
}

/** The capabilities as squares in the colours of the domains, in a place of the first slide. */
function squares(blocks: NonNullable<Cover['blocks']>, kind: string, startId: number) {
  const area = front.blocks
  const all = blocks.reduce((a, b) => a + b.count, 0)
  // With thousands of capabilities, one square stands for more than one.
  const each = all <= 400 ? 1 : nice(all / 300)
  const counts = blocks.map((b) => Math.ceil(b.count / each))
  const most = Math.max(1, ...counts)
  let best = { size: 0, across: 1 }
  for (let across = 1; across <= most; across++) {
    const wide = area.width / (blocks.length * across + (blocks.length - 1) * 0.7)
    const size = Math.min(wide, area.height / Math.ceil(most / across), 0.55)
    if (size > best.size) best = { size, across }
  }
  const { size, across } = best
  const total = size * (blocks.length * across + (blocks.length - 1) * 0.7)
  let id = startId
  let x = area.x + area.width - total
  const xml = blocks.map((b, i) => {
    const rows = Math.ceil(counts[i] / across)
    const head = `id="${id++}" name="${xmlEscape(b.name + ', ' + count(b.count, 'capability'))}"`
    const cells = Array.from({ length: counts[i] }, (_, k) => {
      const spot = {
        x: x + (k % across) * size,
        y: area.y + area.height - (Math.floor(k / across) + 1) * size,
        width: size * 0.86,
        height: size * 0.86,
      }
      return `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${xmlEscape(b.name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frameXml(spot)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex(b.color)}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`
    }).join('')
    const wide = size * Math.min(across, counts[i]),
      high = size * rows
    const [gx, gy, gw, gh] = [x, area.y + area.height - high, wide, high].map(I)
    x += size * (across + 0.7)
    return counts[i]
      ? `<p:grpSp><p:nvGrpSpPr><p:cNvPr ${head}/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${gx}" y="${gy}"/><a:ext cx="${gw}" cy="${gh}"/><a:chOff x="${gx}" y="${gy}"/><a:chExt cx="${gw}" cy="${gh}"/></a:xfrm></p:grpSpPr>${cells}</p:grpSp>`
      : ''
  })
  const key =
    'Each square is ' +
    (each === 1 ? 'one capability' : count(each, 'capability')) +
    '. Each colour is a ' +
    kind +
    '.'
  return { xml: xml.join(''), key }
}

function coverXml(cover: Cover) {
  const art = cover.blocks?.length ? squares(cover.blocks, cover.block ?? 'domain', 10) : undefined
  const text = (id: number, name: string, ph: string, value: string | undefined) =>
    value ? holder({ id, name, ph, text: paragraphs(value.split('\n')) }) : ''
  return (
    declaration +
    `<p:sld ${spaces}><p:cSld>` +
    tree(
      text(2, 'Title', 'type="ctrTitle"', cover.title) +
        text(3, 'Subtitle', 'type="subTitle" idx="1"', cover.subtitle) +
        text(4, 'Source', 'type="body" sz="quarter" idx="13"', cover.note) +
        text(5, 'Key', 'type="body" sz="quarter" idx="14"', art?.key) +
        (art?.xml ?? ''),
    ) +
    `</p:cSld>${inherit}</p:sld>`
  )
}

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

/** A place to click in a slide show. It is a clear rectangle over the picture, or a small text. */
function linkXml(link: SlideLink, id: number, rel: string, place: (box: Box) => Spot) {
  const go = `<a:hlinkClick r:id="${rel}" action="ppaction://hlinksldjump"/>`
  const start = `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xmlEscape('Link: ' + link.label)}">${go}</p:cNvPr>`
  if (link.box)
    return (
      start +
      `<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frameXml(place(link.box))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
      // PowerPoint ignores a click on a shape with no fill at all.
      '<a:solidFill><a:schemeClr val="bg1"><a:alpha val="0"/></a:schemeClr></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>'
    )
  return (
    start +
    `<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${frameXml(spots.link)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
    `<p:txBody>${flush('b')}<a:lstStyle/><a:p><a:pPr algn="r"/><a:r><a:rPr lang="en-GB" sz="1200" dirty="0"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill></a:rPr><a:t>${xmlEscape(link.label)}</a:t></a:r></a:p></p:txBody></p:sp>`
  )
}

/** Let the page show its progress between two slides. */
export const breathe = () => new Promise<void>((done) => setTimeout(done))

async function build(input: readonly (Scene | SlideInput)[], options: PptxOptions): Promise<Uint8Array> {
  const slides = input.map((s): SlideInput => ('scene' in s ? s : { scene: s }))
  const { cover } = options
  if (!slides.length && !cover) throw new RangeError('A presentation needs one slide or more')
  const dark = slides.length > 0 && slides.every((s) => s.scene.dark)
  const theme = makeTheme(options.theme ?? (dark ? 'dark' : 'light'))
  const png = options.png ?? (typeof document === 'undefined' ? undefined : browserPng)
  const native = options.picture === 'shapes' || (!options.picture && !png)
  if (!native && !png)
    throw new Error(
      "A picture needs a PNG for older programs. Give the option `png`, or use `picture: 'shapes'`",
    )

  const files: ZipFile[] = []
  const add = (name: string, data: string | Uint8Array, store = false) => files.push({ name, data, store })
  const types: [string, string][] = []
  const part = (name: string, type: string, data: string) => {
    types.push(['/' + name, 'application/vnd.openxmlformats-officedocument.' + type + '+xml'])
    add(name, data)
  }
  const sections: { name: string; ids: number[] }[] = []
  const list: string[] = []
  const total = slides.length + (cover ? 1 : 0)
  const register = (
    section: string | undefined,
    xml: string,
    links: [string, string][],
    notes?: string,
  ) => {
    const n = list.length + 1
    list.push('slides/slide' + n + '.xml')
    const name = section ?? sections[sections.length - 1]?.name ?? 'Views'
    if (sections[sections.length - 1]?.name !== name) sections.push({ name, ids: [] })
    sections[sections.length - 1].ids.push(255 + n)
    part('ppt/slides/slide' + n + '.xml', 'presentationml.slide', xml)
    if (notes) {
      links = [...links, ['notesSlide', '../notesSlides/notesSlide' + n + '.xml']]
      part('ppt/notesSlides/notesSlide' + n + '.xml', 'presentationml.notesSlide', notesXml(notes))
      add(
        'ppt/notesSlides/_rels/notesSlide' + n + '.xml.rels',
        relations([
          ['notesMaster', '../notesMasters/notesMaster1.xml'],
          ['slide', '../slides/slide' + n + '.xml'],
        ]),
      )
    }
    add('ppt/slides/_rels/slide' + n + '.xml.rels', relations(links))
  }

  const first = cover ? 2 : 1
  const numberOf = new Map(slides.flatMap((s, i): [string, number][] => (s.id ? [[s.id, i + first]] : [])))
  if (cover) register('Start', coverXml(cover), [['slideLayout', '../slideLayouts/slideLayout1.xml']])
  for (const [i, s] of slides.entries()) {
    const { scene } = s
    const { view } = scene
    const findings = s.findings ?? scene.findings.map((f) => f.text)
    const title = s.title ?? view.question
    options.onProgress?.(i, slides.length, view.title)
    const { size, shown } = fitFindings(findings)
    const large = fitTitle(title)
    // The picture keeps its shape inside its place.
    const area = shown.length ? spots.picture : { ...spots.picture, width: 12.33 }
    const k = Math.min(area.width / scene.width, area.height / scene.height)
    const spot = {
      x: area.x + (shown.length ? 0 : (area.width - k * scene.width) / 2),
      y: area.y,
      width: k * scene.width,
      height: k * scene.height,
    }
    const links: [string, string][] = [['slideLayout', '../slideLayouts/slideLayout2.xml']]
    let picture: string
    if (native)
      picture = toShapes(scene, {
        x: I(spot.x),
        y: I(spot.y),
        scale: k * inch,
        id: 10,
        names: s.names ?? new Map(),
        title: view.title,
        description: scene.description,
      }).xml
    else {
      const svg = toPlainSvg(scene)
      const wide = Math.round(Math.min(2400, scene.width * 1.7))
      const pixels = await png!(svg, wide, Math.round((wide * scene.height) / scene.width))
      const file = 'image' + (i + 1)
      add('ppt/media/' + file + '.png', pixels, true)
      add('ppt/media/' + file + '.svg', svg)
      links.push(['image', '../media/' + file + '.png'], ['image', '../media/' + file + '.svg'])
      picture =
        `<p:pic><p:nvPicPr><p:cNvPr id="4" name="${xmlEscape(view.title)}" descr="${xmlEscape(scene.description)}"/><p:cNvPicPr><a:picLocks noGrp="1" noChangeAspect="1"/></p:cNvPicPr><p:nvPr><p:ph type="pic" idx="10"/></p:nvPr></p:nvPicPr>` +
        '<p:blipFill><a:blip r:embed="rId2"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="rId3"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
        `<p:spPr>${frameXml(spot)}</p:spPr></p:pic>`
    }
    const overlay = (s.links ?? []).flatMap((link, j) => {
      const target = numberOf.get(link.to)
      if (!target || target === i + first) return []
      links.push(['slide', 'slide' + target + '.xml'])
      const place = (b: Box) => ({
        x: spot.x + b.x * k,
        y: spot.y + b.y * k,
        width: b.width * k,
        height: b.height * k,
      })
      return [linkXml(link, 1e6 + j, 'rId' + links.length, place)]
    })
    const plain = { ph: 'type="body" sz="quarter" idx="11"', id: 5, name: 'Findings' }
    const body =
      holder({
        id: 2,
        name: 'Title',
        ph: 'type="title"',
        text: paragraph(title, '', large === 28 ? '' : ` sz="${large * 100}"`),
      }) +
      holder({
        id: 3,
        name: 'Name of the view',
        ph: 'type="body" sz="quarter" idx="12"',
        text: paragraph(s.label ?? view.title),
      }) +
      picture +
      overlay.join('') +
      (shown.length
        ? holder({ ...plain, text: paragraphs(shown, '', size === 14 ? '' : ` sz="${size * 100}"`) })
        : '') +
      (s.source
        ? holder({
            id: 6,
            name: 'Source',
            ph: 'type="body" sz="quarter" idx="13"',
            text: paragraph(s.source),
          })
        : '') +
      holder({
        id: 7,
        name: 'Slide number',
        ph: 'type="sldNum" sz="quarter" idx="4"',
        text: numberField.replace('‹#›', String(list.length + 1)),
      })
    register(
      s.section,
      declaration + `<p:sld ${spaces}><p:cSld>${tree(body)}</p:cSld>${inherit}</p:sld>`,
      links,
      s.notes ?? guideOf(scene, findings),
    )
    await breathe()
  }
  options.onProgress?.(slides.length, slides.length, 'File')

  const name = xmlEscape(cover?.title ?? slides[0].title ?? slides[0].scene.view.title)
  part('ppt/theme/theme1.xml', 'theme', themeXml(theme, 'CapViz'))
  part('ppt/theme/theme2.xml', 'theme', themeXml(makeTheme('light'), 'CapViz notes'))
  part('ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster', masterXml(theme.dark))
  add(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    relations([
      ['slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['slideLayout', '../slideLayouts/slideLayout2.xml'],
      ['theme', '../theme/theme1.xml'],
    ]),
  )
  for (const [n, xml] of [coverLayout(), viewLayout()].entries()) {
    part('ppt/slideLayouts/slideLayout' + (n + 1) + '.xml', 'presentationml.slideLayout', xml)
    add(
      'ppt/slideLayouts/_rels/slideLayout' + (n + 1) + '.xml.rels',
      relations([['slideMaster', '../slideMasters/slideMaster1.xml']]),
    )
  }
  part('ppt/notesMasters/notesMaster1.xml', 'presentationml.notesMaster', notesMaster())
  add('ppt/notesMasters/_rels/notesMaster1.xml.rels', relations([['theme', '../theme/theme2.xml']]))
  const slideRef = (i: number) => 'rId' + (i + 3)
  // An identity in the form that PowerPoint needs, but the same for the same deck.
  const key = (i: number) => '{CA9A7102-0000-4000-8000-' + String(i + 1).padStart(12, '0') + '}'
  part(
    'ppt/presentation.xml',
    'presentationml.presentation.main',
    declaration +
      `<p:presentation ${spaces} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>` +
      list.map((_, i) => `<p:sldId id="${256 + i}" r:id="${slideRef(i)}"/>`).join('') +
      `</p:sldIdLst><p:sldSz cx="${page.width}" cy="${page.height}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-GB"/></a:defPPr></p:defaultTextStyle>` +
      (sections.length > 1
        ? '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' +
          sections
            .map(
              (s, i) =>
                `<p14:section name="${xmlEscape(s.name)}" id="${key(i)}"><p14:sldIdLst>${s.ids.map((id) => `<p14:sldId id="${id}"/>`).join('')}</p14:sldIdLst></p14:section>`,
            )
            .join('') +
          '</p14:sectionLst></p:ext></p:extLst>'
        : '') +
      '</p:presentation>',
  )
  part('ppt/presProps.xml', 'presentationml.presProps', declaration + `<p:presentationPr ${spaces}/>`)
  part('ppt/viewProps.xml', 'presentationml.viewProps', declaration + `<p:viewPr ${spaces}/>`)
  part(
    'ppt/tableStyles.xml',
    'presentationml.tableStyles',
    declaration +
      '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>',
  )
  add(
    'ppt/_rels/presentation.xml.rels',
    relations([
      ['slideMaster', 'slideMasters/slideMaster1.xml'],
      ['notesMaster', 'notesMasters/notesMaster1.xml'],
      ...list.map((target): [string, string] => ['slide', target]),
      ['presProps', 'presProps.xml'],
      ['viewProps', 'viewProps.xml'],
      ['theme', 'theme/theme1.xml'],
      ['tableStyles', 'tableStyles.xml'],
    ]),
  )
  part(
    'docProps/app.xml',
    'extended-properties',
    declaration +
      `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>CapViz</Application><PresentationFormat>Widescreen</PresentationFormat><Slides>${total}</Slides><Notes>${slides.length}</Notes></Properties>`,
  )
  const when = (options.date ?? new Date()).toISOString().replace(/\.\d+Z$/, 'Z')
  const stamp = (tag: string) => `<dcterms:${tag} xsi:type="dcterms:W3CDTF">${when}</dcterms:${tag}>`
  types.push(['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'])
  add(
    'docProps/core.xml',
    declaration +
      `<cp:coreProperties xmlns:cp="${packaged}metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${name}</dc:title><dc:creator>${xmlEscape(options.author ?? 'CapViz')}</dc:creator>${stamp('created')}${stamp('modified')}</cp:coreProperties>`,
  )
  const start: ZipFile[] = [
    {
      name: '[Content_Types].xml',
      data:
        declaration +
        `<Types xmlns="${packaged}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/>` +
        types.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      data: relations([
        ['officeDocument', 'ppt/presentation.xml'],
        [packaged + 'relationships/metadata/core-properties', 'docProps/core.xml'],
        ['extended-properties', 'docProps/app.xml'],
      ]),
    },
  ]
  return writeZip([...start, ...files])
}

/**
 * Make a PowerPoint file with one slide for each drawing. The title, the findings and the notes are text that
 * a person can edit. Draw with `slideSize`, so that the picture fills its place.
 */
export async function toPptx(
  slides: Scene | SlideInput | readonly (Scene | SlideInput)[],
  options: PptxOptions = {},
): Promise<Blob> {
  return new Blob([(await toPptxBytes(slides, options)) as BlobPart], { type: pptxType })
}

/** The same as `toPptx`, but the result is bytes. Use it in Node to write a file. */
export async function toPptxBytes(
  slides: Scene | SlideInput | readonly (Scene | SlideInput)[],
  options: PptxOptions = {},
): Promise<Uint8Array> {
  return build(Array.isArray(slides) ? (slides as (Scene | SlideInput)[]) : [slides as Scene], options)
}
