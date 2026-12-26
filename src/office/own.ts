import { nice } from '../model/atlas.js'
import { mix } from '../scene/color.js'
import { systemFonts } from '../scene/text.js'
import { makeTheme, pick } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { count } from '../views/view.js'
import { isWide, sectionsXml } from './design.js'
import type { Design, Page, Parts, Slides, TextPage, ViewPage } from './design.js'
import { cutAtWord, fitList, linesOf, sizeFor } from './measure.js'
import { inkOf } from './paint.js'
import type { Cover } from './pptx.js'
import {
  declaration,
  fieldId,
  flush,
  frameXml,
  holder,
  I,
  inherit,
  paragraph,
  paragraphs,
  relations,
  run,
  spaces,
  tree,
} from './slide.js'
import type { Spot } from './slide.js'
import { xmlEscape } from './xml.js'

const page = { width: 12192000, height: 6858000 }
/** The places on a slide with a view, in inches. */
const spots = {
  label: { x: 0.5, y: 0.36, width: 8.6, height: 0.28 },
  title: { x: 0.5, y: 0.69, width: 12.33, height: 0.62 },
  picture: { x: 0.5, y: 1.36, width: 9.3, height: 5.5 },
  findings: { x: 10.05, y: 1.36, width: 2.78, height: 5.5 },
  wide: { x: 0.5, y: 1.36, width: 12.33, height: 5.02 },
  below: { x: 0.5, y: 6.42, width: 12.33, height: 0.5 },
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

const hex = (color: string) => inkOf(color)?.color ?? '000000'
const numberField = `<a:p><a:fld id="${fieldId}" type="slidenum"><a:rPr lang="en-GB" sz="1000"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mn-lt"/></a:rPr><a:t>‹#›</a:t></a:fld><a:endParaRPr lang="en-GB"/></a:p>`

const level = (size: number, color: string, more = '', inside = '') =>
  `<a:lvl1pPr marL="0" indent="0"${more}>${inside}<a:buNone/><a:defRPr sz="${size * 100}"><a:solidFill><a:schemeClr val="${color}"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr>`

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
    `</p:cSld>${mapping(dark)}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/><p:sldLayoutId id="2147483651" r:id="rId3"/></p:sldLayoutIdLst>` +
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

/** The most sentences on one slide with text. */
export const mostPoints = 8
/** The place for the sentences of a slide with text, in inches. */
const answers = { x: 0.5, y: 1.56, width: 12.33, height: 5.2 }
/** The sentence above them has the first part of this place, with a line at its left side. */
const above = { height: 1.1, bar: 0.05, inset: 0.18, gap: 0.24 }
const leadHolder = 'type="body" sz="quarter" idx="20"'
const pointHolder = (i: number) => `type="body" sz="quarter" idx="${21 + i}"`

const textLayout = () => {
  const text = (n: number, size: number, color: string, more: string, before: number) =>
    `<a:lvl${n}pPr marL="0" indent="0"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="${before}"/></a:spcBef><a:buNone/><a:defRPr sz="${size}"${more}><a:solidFill><a:schemeClr val="${color}"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl${n}pPr>`
  const top = answers.y + above.height + above.gap
  const high = (answers.y + answers.height - top) / mostPoints
  return (
    declaration +
    `<p:sldLayout ${spaces} preserve="1" userDrawn="1"><p:cSld name="Text">` +
    tree(
      holder({ id: 2, name: 'Title', ph: 'type="title"', text: paragraph('Click to edit the title') }) +
        holder({
          id: 3,
          name: 'Label',
          ph: 'type="body" sz="quarter" idx="12"',
          spot: spots.label,
          body: flush('b'),
          style: level(12, 'tx2', '', '<a:spcBef><a:spcPts val="0"/></a:spcBef>'),
          text: paragraph('Label'),
        }) +
        holder({
          id: 9,
          name: 'Answer',
          ph: leadHolder,
          spot: { ...answers, height: above.height },
          body: flush('ctr'),
          style: text(1, 2400, 'tx1', ' b="1"', 0),
          text: paragraph('Click to edit the answer'),
        }) +
        Array.from({ length: mostPoints }, (_, i) =>
          holder({
            id: 10 + i,
            name: 'Sentence ' + (i + 1),
            ph: pointHolder(i),
            spot: { ...answers, y: top + i * high, height: high },
            body: flush('ctr'),
            style: text(1, 2200, 'tx1', ' b="1"', 0) + text(2, 1400, 'tx2', ' b="0"', 300),
            text: paragraph('Click to edit sentence ' + (i + 1)),
          }),
        ).join('') +
        holder({
          id: 4,
          name: 'Source',
          ph: 'type="body" sz="quarter" idx="13"',
          spot: spots.source,
          body: flush('ctr'),
          style: level(10, 'tx2', '', '<a:spcBef><a:spcPts val="0"/></a:spcBef>'),
          text: paragraph('Source of the data'),
        }) +
        holder({
          id: 5,
          name: 'Slide number',
          ph: 'type="sldNum" sz="quarter" idx="4"',
          text: numberField,
        }),
    ) +
    `</p:cSld>${inherit}</p:sldLayout>`
  )
}
/** A page for the notes of the speaker. */
export const notesMaster = () =>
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

/** The notes of one slide. */
export const notesXml = (text: string) =>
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

/**
 * A title goes on one line, with 28 points as the largest size, or on two lines. A longer one loses its last words,
 * because the picture stands below it.
 */
function fitTitle(title: string): { text: string; size: number; full?: string } {
  const width = spots.title.width * 72 * 0.97
  const one = [28, 26, 24, 22, 20, 18].find((size) => systemFonts.body.width(title, size, 700) <= width)
  if (one) return { text: title, size: one }
  const fits = (size: number) => (text: string) =>
    linesOf(text, size, width, { font: 'Arial', bold: true }) <= 2
  const two = [18, 17, 16].find((size) => fits(size)(title))
  return two ? { text: title, size: two } : { text: cutAtWord(title, fits(16)), size: 16, full: title }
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

function coverShapes(cover: Cover) {
  const art = cover.blocks?.length ? squares(cover.blocks, cover.block ?? 'domain', 10) : undefined
  const text = (id: number, name: string, ph: string, value: string | undefined) =>
    value ? holder({ id, name, ph, text: paragraphs(value.split('\n')) }) : ''
  return (
    text(2, 'Title', 'type="ctrTitle"', cover.title) +
    text(3, 'Subtitle', 'type="subTitle" idx="1"', cover.subtitle) +
    text(4, 'Source', 'type="body" sz="quarter" idx="13"', cover.note) +
    text(5, 'Key', 'type="body" sz="quarter" idx="14"', art?.key) +
    (art?.xml ?? '')
  )
}

const sldNum = 'type="sldNum" sz="quarter" idx="4"'
const numbered = (id: number, n: number) =>
  holder({ id, name: 'Slide number', ph: sldNum, text: numberField.replace('‹#›', String(n)) })
/** The parts that a slide with a view and a slide with text have in common. */
const titled = (p: { title: string; label?: string; source?: string; number: number }) => {
  const { text, size } = fitTitle(p.title)
  const small = (id: number, name: string, idx: number, text: string | undefined, look = '') =>
    text
      ? holder({ id, name, ph: `type="body" sz="quarter" idx="${idx}"`, text: paragraph(text, '', look) })
      : ''
  // The label is one line above the title. A long name of a model takes smaller letters, and not a second line.
  const room = spots.label.width * 72 * 0.97
  const line = [12, 11, 10].find((s) => linesOf(p.label ?? '', s, room, { font: 'Arial' }) === 1) ?? 10
  return {
    title: holder({
      id: 2,
      name: 'Title',
      ph: 'type="title"',
      text: paragraph(text, '', size === 28 ? '' : ` sz="${size * 100}"`),
    }),
    label: small(3, 'Label', 12, p.label, line === 12 ? '' : ` sz="${line * 100}"`),
    source: small(6, 'Source', 13, p.source),
    number: numbered(7, p.number),
  }
}

/** A size for the sentences and the lines below them, with the height of each row. */
function fitPoints(points: TextPage['points'], width: number, height: number, largest = 24) {
  const smaller = (size: number) => Math.max(10, Math.round(size * 0.64))
  const tall = (size: number) =>
    points.map(
      (p) =>
        linesOf(p.text, size, width, { font: 'Arial', bold: true }) * size * 1.18 +
        (p.more ? linesOf(p.more, smaller(size), width, { font: 'Arial' }) * smaller(size) * 1.18 + 3 : 0),
    )
  const sum = (size: number) => tall(size).reduce((a, b) => a + b, 0)
  const fits = (s: number) => sum(s) + 2 * points.length * 0.36 * s <= height
  // A sentence on one line reads faster, so a size that is a little smaller can be better.
  const single = (s: number) =>
    points.every((p) => linesOf(p.text, s, width, { font: 'Arial', bold: true }) === 1)
  const size =
    [24, 22, 20, 19, 18].find((s) => s <= largest && single(s) && fits(s)) ??
    sizeFor(
      [24, 22, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8].filter((s) => s <= largest),
      fits,
    )
  // A few short sentences stay together at the top, and do not float over the slide.
  const pad = Math.max(0, Math.min(size * 0.85, (height - sum(size)) / (2 * Math.max(1, points.length))))
  return { size, small: smaller(size), rows: tall(size).map((h) => h + 2 * pad) }
}

/** The answer above the sentences: the largest letters that need three lines or less. */
function leadShapes(text: string, rel: string | undefined, own: (s: number, normal: number) => string) {
  const x = answers.x + above.inset
  const width = answers.width - above.inset
  const lines = (s: number) => linesOf(text, s, width * 72 * 0.97, { font: 'Arial', bold: true })
  const size =
    [24, 22].find((s) => lines(s) <= 2) ?? [22, 20, 18, 16, 14, 12].find((s) => lines(s) <= 3) ?? 12
  const height = (lines(size) * size * 1.2) / 72 + 0.08
  const bar = { x: answers.x, y: answers.y, width: above.bar, height }
  return {
    size,
    end: answers.y + height,
    xml:
      `<p:sp><p:nvSpPr><p:cNvPr id="8" name="Line at the answer"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frameXml(bar)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent1"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>` +
      holder({
        id: 9,
        name: 'Answer',
        ph: leadHolder,
        spot: { x, y: answers.y, width, height },
        text: paragraph(text, '', own(size, 24)),
        link: rel,
      }),
  }
}

function textShapes(p: TextPage) {
  const parts = titled(p)
  const arrow = p.rels.some((r) => r) ? 0.45 : 0
  const room = answers.width - arrow
  const own = (s: number, normal: number) => (s === normal ? '' : ` sz="${s * 100}"`)
  const lead = p.lead && leadShapes(p.lead.text, p.leadRel, own)
  let y = lead ? lead.end + above.gap : answers.y
  const { size, small, rows } = fitPoints(
    p.points,
    room * 72 * 0.97,
    (answers.y + answers.height - y) * 72,
    // The answer is the largest sentence of the page.
    lead && lead.size - 2,
  )
  const points = p.points.map((point, i) => {
    const height = rows[i] / 72
    const spot = { x: answers.x, y, width: room, height }
    const rel = p.rels[i]
    y += height
    return (
      `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${30 + i}" name="Line ${i + 1}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${frameXml({ ...spot, width: answers.width, height: 0 })}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="9525"><a:solidFill><a:schemeClr val="tx2"><a:alpha val="40000"/></a:schemeClr></a:solidFill></a:ln></p:spPr></p:cxnSp>` +
      holder({
        id: 10 + i,
        name: 'Sentence ' + (i + 1),
        ph: pointHolder(i),
        spot,
        text:
          paragraph(point.text, '', own(size, 22)) +
          (point.more ? paragraph(point.more, '<a:pPr lvl="1"/>', own(small, 14)) : ''),
        link: rel,
      }) +
      (rel
        ? holder({
            id: 50 + i,
            name: 'Go to the slide of sentence ' + (i + 1),
            spot: { x: answers.x + room, y: spot.y, width: arrow, height },
            body: flush('ctr'),
            text: `<a:p><a:pPr algn="r"/>${run('›', ' sz="2400"', '<a:solidFill><a:schemeClr val="tx2"/></a:solidFill>')}</a:p>`,
            link: rel,
          })
        : '')
    )
  })
  return parts.title + parts.label + (lead?.xml ?? '') + points.join('') + parts.source + parts.number
}

const linkText = (id: number, link: { label: string; rel: string }) =>
  holder({
    id,
    name: 'Link: ' + link.label,
    spot: spots.link,
    body: flush('b'),
    text: `<a:p><a:pPr algn="r"/>${run(link.label, ' sz="1200"', '<a:solidFill><a:schemeClr val="tx2"/></a:solidFill>')}</a:p>`,
    link: link.rel,
  })

function viewShapes(p: ViewPage) {
  const parts = titled(p)
  const wide = p.findings.length > 0 && isWide(p.shape, spots.picture, spots.wide)
  const { size, shown } = wide
    ? fitList(p.findings, spots.below, [14, 13, 12], undefined, 3)
    : fitList(p.findings, spots.findings, [16, 15, 14, 13, 12, 11, 10])
  const below = '<a:pPr><a:spcBef><a:spcPts val="300"/></a:spcBef></a:pPr>'
  return (
    parts.title +
    parts.label +
    p.picture(wide ? spots.wide : shown.length ? spots.picture : { ...spots.picture, width: 12.33 }) +
    p.links.map((link, i) => linkText(2e6 + i, link)).join('') +
    (shown.length
      ? holder({
          id: 5,
          name: 'Findings',
          ph: 'type="body" sz="quarter" idx="11"',
          ...(wide && { spot: spots.below }),
          text: paragraphs(shown, wide ? below : '', size === 14 ? '' : ` sz="${size * 100}"`),
        })
      : '') +
    parts.source +
    parts.number
  )
}

const layoutName = (n: number) => 'ppt/slideLayouts/slideLayout' + n + '.xml'
/** The notes master and its theme. A template that has none gets these. */
export function addNotesMaster(parts: Parts, name: string, theme: string, target: string) {
  parts.part(theme, 'theme', themeXml(makeTheme('light'), 'CapViz notes'))
  parts.part(name, 'presentationml.notesMaster', notesMaster())
  parts.add(name.replace(/([^/]+)$/, '_rels/$1.rels'), relations([['theme', target]]))
}
/** The small parts that each presentation has. A template keeps only its own table styles. */
export function addSettings(parts: Parts, tables: boolean) {
  parts.part('ppt/presProps.xml', 'presentationml.presProps', declaration + `<p:presentationPr ${spaces}/>`)
  parts.part('ppt/viewProps.xml', 'presentationml.viewProps', declaration + `<p:viewPr ${spaces}/>`)
  if (tables)
    parts.part(
      'ppt/tableStyles.xml',
      'presentationml.tableStyles',
      declaration +
        '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>',
    )
}

/** The design of CapViz: a dark first slide, and quiet slides with much room for the picture. */
export function ownDesign(theme: Theme): Design {
  const on =
    (n: number) =>
    (shapes: string): Page => ({ shapes, layout: layoutName(n) })
  return {
    notesMaster: 'ppt/notesMasters/notesMaster1.xml',
    media: 'ppt/media/image',
    format: 'Widescreen',
    open: () => false,
    cover: (cover) => on(1)(coverShapes(cover)),
    view: (p) => ({ ...on(2)(viewShapes(p)), full: fitTitle(p.title).full }),
    text: (p) => ({ ...on(3)(textShapes(p)), full: fitTitle(p.title).full }),
    finish(parts, slides) {
      parts.part('ppt/theme/theme1.xml', 'theme', themeXml(theme, 'CapViz'))
      parts.part('ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster', masterXml(theme.dark))
      const layouts = [coverLayout(), viewLayout(), textLayout()]
      parts.add(
        'ppt/slideMasters/_rels/slideMaster1.xml.rels',
        relations([
          ...layouts.map((_, i): [string, string] => [
            'slideLayout',
            '../slideLayouts/slideLayout' + (i + 1) + '.xml',
          ]),
          ['theme', '../theme/theme1.xml'],
        ]),
      )
      for (const [i, xml] of layouts.entries()) {
        parts.part(layoutName(i + 1), 'presentationml.slideLayout', xml)
        parts.add(
          layoutName(i + 1).replace(/([^/]+)$/, '_rels/$1.rels'),
          relations([['slideMaster', '../slideMasters/slideMaster1.xml']]),
        )
      }
      addNotesMaster(
        parts,
        'ppt/notesMasters/notesMaster1.xml',
        'ppt/theme/theme2.xml',
        '../theme/theme2.xml',
      )
      addSettings(parts, true)
      addPresentation(parts, slides)
    },
  }
}

function addPresentation(parts: Parts, { list, sections }: Slides) {
  const extension = sectionsXml(sections)
  parts.part(
    'ppt/presentation.xml',
    'presentationml.presentation.main',
    declaration +
      `<p:presentation ${spaces} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>` +
      list.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('') +
      `</p:sldIdLst><p:sldSz cx="${page.width}" cy="${page.height}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="en-GB"/></a:defPPr></p:defaultTextStyle>` +
      (extension && `<p:extLst>${extension}</p:extLst>`) +
      '</p:presentation>',
  )
  parts.add(
    'ppt/_rels/presentation.xml.rels',
    relations([
      ['slideMaster', 'slideMasters/slideMaster1.xml'],
      ['notesMaster', 'notesMasters/notesMaster1.xml'],
      ...list.map((target): [string, string] => ['slide', target.replace('ppt/', '')]),
      ['presProps', 'presProps.xml'],
      ['viewProps', 'viewProps.xml'],
      ['theme', 'theme/theme1.xml'],
      ['tableStyles', 'tableStyles.xml'],
    ]),
  )
}
