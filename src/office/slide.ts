import { xmlEscape } from './xml.js'

// The small parts of PresentationML that the slides, the layouts and the masters have in common.

export const inch = 914400
/** Inches as EMU, the unit of a file. */
export const I = (v: number) => Math.round(v * inch)
/** A place on a slide, in inches. */
export type Spot = { x: number; y: number; width: number; height: number }

export const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
export const spaces =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
export const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
export const packaged = 'http://schemas.openxmlformats.org/package/2006/'

export const frameXml = (s: Spot, tag = 'a:xfrm') =>
  `<${tag}><a:off x="${I(s.x)}" y="${I(s.y)}"/><a:ext cx="${I(s.width)}" cy="${I(s.height)}"/></${tag}>`

export const relations = (list: readonly (readonly [string, string])[]) =>
  declaration +
  `<Relationships xmlns="${packaged}relationships">` +
  list
    .map(([type, target], i) => {
      const full = type.startsWith('http') ? type : office + type
      return `<Relationship Id="rId${i + 1}" Type="${full}" Target="${xmlEscape(target)}"/>`
    })
    .join('') +
  '</Relationships>'

export const tree = (inside: string) =>
  '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
  inside +
  '</p:spTree>'

/** A click in a slide show goes to the slide with this relation. */
export const jump = (rel: string, inside = '') =>
  `<a:hlinkClick r:id="${rel}" action="ppaction://hlinksldjump"${inside ? `>${inside}</a:hlinkClick>` : '/>'}`

export interface Holder {
  id: number
  name: string
  /**
   * The attributes of the placeholder, such as `type="body" idx="11"`. An empty text is also a placeholder, and
   * without `ph` it is a text box.
   */
  ph?: string
  /** The fill of a text box. The default is none. */
  fill?: string
  spot?: Spot
  body?: string
  /** The paragraphs. */
  text: string
  style?: string
  /** The relation to a slide. A click on the text goes there. */
  link?: string
}
/** A text in a placeholder. On a slide it has no place and no format, so the layout controls them. */
export const holder = (h: Holder) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${h.id}" name="${xmlEscape(h.name)}"${h.link ? `>${jump(h.link)}</p:cNvPr>` : '/>'}` +
  (h.ph !== undefined
    ? `<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph${h.ph && ' ' + h.ph}/></p:nvPr>`
    : '<p:cNvSpPr txBox="1"/><p:nvPr/>') +
  `</p:nvSpPr><p:spPr>${h.spot ? frameXml(h.spot) : ''}${
    h.ph !== undefined ? '' : `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${h.fill ?? '<a:noFill/>'}`
  }</p:spPr><p:txBody>${h.body ?? '<a:bodyPr/>'}<a:lstStyle>${h.style ?? ''}</a:lstStyle>${h.text}</p:txBody></p:sp>`

/** A piece of text. `look` has the attributes, and `inside` has the elements of its format. */
export const run = (text: string, look = '', inside = '') =>
  `<a:r><a:rPr lang="en-GB"${look} dirty="0"${inside ? `>${inside}</a:rPr>` : '/>'}<a:t>${xmlEscape(text)}</a:t></a:r>`
export const paragraph = (text: string, format = '', look = '', inside = '') =>
  `<a:p>${format}${text ? run(text, look, inside) : '<a:endParaRPr lang="en-GB"/>'}</a:p>`
export const paragraphs = (texts: readonly string[], format = '', look = '') =>
  texts.map((t) => paragraph(t, format, look)).join('')

export const fieldId = '{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}'
export const inherit = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'
export const flush = (anchor: string, inset = 0) =>
  `<a:bodyPr vert="horz" lIns="${I(inset)}" tIns="${I(inset)}" rIns="${I(inset)}" bIns="${I(inset)}" rtlCol="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr>`
