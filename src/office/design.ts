import type { Cover, TextSlide } from './pptx.js'
import { declaration, office, packaged } from './slide.js'
import type { Spot } from './slide.js'
import { xmlEscape } from './xml.js'
import type { ZipFile } from './zip.js'

/** The shapes of one slide, and the layout that they belong to. */
export interface Page {
  shapes: string
  /** The name of the layout in the file. */
  layout: string
  /** The complete title, when the slide has only its first words. */
  full?: string
  /** The colour map of the slide. Without it, the slide has the one of its master. */
  map?: string
}
/** True when the picture is much larger over the full width of the slide, with its sentences below it. */
export const isWide = (shape: number, beside: Spot, below: Spot) => {
  const across = (s: Spot) => Math.min(s.width, s.height * shape)
  return across(below) > across(beside) * 1.15
}
export interface ViewPage {
  title: string
  label: string
  findings: readonly string[]
  source?: string
  /** The number of the slide in the file. */
  number: number
  /** The width of the picture for each unit of its height. */
  shape: number
  /** The picture in its place. */
  picture: (spot: Spot) => string
  /** Small links beside the picture, with their relation. */
  links: readonly { label: string; rel: string }[]
}
export interface TextPage extends TextSlide {
  number: number
  /** The relation to the slide of a point, or `undefined` when that slide is not in the file. */
  rels: readonly (string | undefined)[]
  /** The same for the sentence above the points. */
  leadRel?: string
}

/** What the end of a file needs to know about its slides. */
export interface Slides {
  /** The names of the slides in the file. */
  list: readonly string[]
  sections: readonly { name: string; ids: readonly number[] }[]
  notes: number
}

/** Where the slides go, and how they look: the design of CapViz, or the template of a company. */
export interface Design {
  /** The name of the notes master, and of the first picture in the file without its number. */
  notesMaster: string
  media: string
  /** The name of the shape of the slides, for the properties of the file. */
  format: string
  /** The name of the company in the properties of its template. */
  company?: string
  /** True when the slide itself is the ground of a drawing with this colour. */
  open: (ground: string) => boolean
  cover: (cover: Cover) => Page
  view: (page: ViewPage) => Page
  text: (page: TextPage) => Page
  /** Add the masters, the layouts, the themes and the main part. */
  finish: (parts: Parts, slides: Slides) => Promise<void> | void
}

/** The parts of a file while it is made. */
export class Parts {
  private readonly files: ZipFile[] = []
  private readonly types: [string, string][] = []
  private readonly endings = new Map([
    ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
    ['xml', 'application/xml'],
    ['png', 'image/png'],
    ['svg', 'image/svg+xml'],
  ])
  /** The links of the file itself. */
  readonly root: [string, string][] = [['officeDocument', 'ppt/presentation.xml']]

  add(name: string, data: string | Uint8Array, store = false) {
    this.files.push({ name, data, store })
  }
  /** A part with a type of its own. A short type is one of Office. */
  part(name: string, type: string, data: string | Uint8Array, store = false) {
    const full = type.includes('/')
      ? type
      : 'application/vnd.openxmlformats-officedocument.' + type + '+xml'
    this.types.push(['/' + name, full])
    this.add(name, data, store)
  }
  /** A part whose type follows from the ending of its name, such as a picture. */
  typed(name: string, type: string, data: Uint8Array, store: boolean) {
    const ending = /\.([^./]+)$/.exec(name)?.[1].toLowerCase()
    const now = ending && this.endings.get(ending)
    if (ending && !now) this.endings.set(ending, type)
    if (ending && (!now || now === type)) this.add(name, data, store)
    else this.part(name, type, data, store)
  }

  all(): ZipFile[] {
    const links = this.root
      .map(
        ([type, target], i) =>
          `<Relationship Id="rId${i + 1}" Type="${type.startsWith('http') ? type : office + type}" Target="${xmlEscape(target)}"/>`,
      )
      .join('')
    return [
      {
        name: '[Content_Types].xml',
        data:
          declaration +
          `<Types xmlns="${packaged}content-types">` +
          [...this.endings]
            .map(([e, t]) => `<Default Extension="${xmlEscape(e)}" ContentType="${xmlEscape(t)}"/>`)
            .join('') +
          this.types
            .map(([p, t]) => `<Override PartName="${xmlEscape(p)}" ContentType="${xmlEscape(t)}"/>`)
            .join('') +
          '</Types>',
      },
      {
        name: '_rels/.rels',
        data: declaration + `<Relationships xmlns="${packaged}relationships">${links}</Relationships>`,
      },
      ...this.files,
    ]
  }
}

const properties = 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties'
/** The properties of the file. */
export function describe(
  parts: Parts,
  o: {
    title: string
    author: string
    date: Date
    slides: number
    notes: number
    format: string
    company?: string
  },
) {
  parts.part(
    'docProps/app.xml',
    'extended-properties',
    declaration +
      `<Properties xmlns="${properties}"><Application>CapViz</Application><PresentationFormat>${o.format}</PresentationFormat><Slides>${o.slides}</Slides><Notes>${o.notes}</Notes>${
        o.company ? `<Company>${xmlEscape(o.company)}</Company>` : ''
      }</Properties>`,
  )
  const when = o.date.toISOString().replace(/\.\d+Z$/, 'Z')
  const stamp = (tag: string) => `<dcterms:${tag} xsi:type="dcterms:W3CDTF">${when}</dcterms:${tag}>`
  parts.part(
    'docProps/core.xml',
    'application/vnd.openxmlformats-package.core-properties+xml',
    declaration +
      `<cp:coreProperties xmlns:cp="${packaged}metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEscape(o.title)}</dc:title><dc:creator>${xmlEscape(o.author)}</dc:creator>${stamp('created')}${stamp('modified')}</cp:coreProperties>`,
  )
  parts.root.push([packaged + 'relationships/metadata/core-properties', 'docProps/core.xml'])
  parts.root.push(['extended-properties', 'docProps/app.xml'])
}

// An identity in the form that PowerPoint needs, but the same for the same deck.
const key = (i: number) => '{CA9A7102-0000-4000-8000-' + String(i + 1).padStart(12, '0') + '}'
/** The sections of a deck, as an extension of the main part. One section has no use. */
export const sectionsXml = (sections: Slides['sections']) =>
  sections.length > 1
    ? '<p:ext xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' +
      sections
        .map(
          (s, i) =>
            `<p14:section name="${xmlEscape(s.name)}" id="${key(i)}"><p14:sldIdLst>${s.ids.map((id) => `<p14:sldId id="${id}"/>`).join('')}</p14:sldIdLst></p14:section>`,
        )
        .join('') +
      '</p14:sectionLst></p:ext>'
    : ''
