import { ModelError } from '../model/types.js'
import { childrenOf, parseXml, xmlText } from './xml.js'
import type { XmlNode } from './xml.js'
import { isOldOffice, isZip, readZip } from './zip.js'
import type { ZipEntry } from './zip.js'

/** A link from one part of a file to another part, or to an address outside the file. */
export interface Relation {
  id: string
  /** The last word of its type, such as `slideLayout`. */
  type: string
  full: string
  target: string
  outside: boolean
  /** The name of the part, when it is in the file. */
  part?: string
}

const known: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
  xml: 'application/xml',
}
export const endingOf = (name: string) => /\.([^./]+)$/.exec(name)?.[1].toLowerCase() ?? ''
const folderOf = (name: string) => name.slice(0, name.lastIndexOf('/') + 1)
export const relsOf = (name: string) =>
  folderOf(name) + '_rels/' + name.slice(name.lastIndexOf('/') + 1) + '.rels'

/** The way from one part to another part, as Office writes it. */
export function pathTo(from: string, to: string) {
  const a = folderOf(from).split('/').filter(Boolean)
  const b = to.split('/')
  let same = 0
  while (same < a.length && same < b.length - 1 && a[same] === b[same]) same++
  return '../'.repeat(a.length - same) + b.slice(same).join('/')
}

/** A file of Office: its parts, their types and the links between them. */
export class OfficePackage {
  private readonly names = new Map<string, string>()
  private readonly ready = new Map<string, Promise<Uint8Array>>()
  private readonly links = new Map<string, Promise<Relation[]>>()
  private constructor(
    private readonly entries: ReadonlyMap<string, ZipEntry>,
    private types: { part: Map<string, string>; ending: Map<string, string> },
  ) {
    // The names of parts do not depend on large and small letters.
    for (const name of entries.keys()) this.names.set(name.toLowerCase(), name)
  }

  static async open(bytes: Uint8Array): Promise<OfficePackage> {
    if (isOldOffice(bytes))
      throw new ModelError(
        'locked-template',
        'The template has a password or a protection, or it is an old PowerPoint file (.ppt). Save it as .pptx or .potx, without a password',
      )
    if (!isZip(bytes)) throw notPowerPoint()
    const zip = readZip(bytes)
    const types = { part: new Map<string, string>(), ending: new Map<string, string>() }
    const own = new OfficePackage(zip, types)
    if (!own.has('[Content_Types].xml')) throw notPowerPoint()
    for (const t of (await own.xml('[Content_Types].xml')).children) {
      const type = t.attrs.ContentType ?? ''
      if (t.name === 'Override') types.part.set((t.attrs.PartName ?? '').slice(1).toLowerCase(), type)
      if (t.name === 'Default') types.ending.set((t.attrs.Extension ?? '').toLowerCase(), type)
    }
    return own
  }

  /** The name as the file writes it. */
  private entry(name: string): ZipEntry | undefined {
    let found = this.names.get(name.toLowerCase())
    if (!found && name.includes('%'))
      try {
        found = this.names.get(decodeURIComponent(name).toLowerCase())
      } catch {
        // The sign % is a part of the name.
      }
    return found === undefined ? undefined : this.entries.get(found)
  }
  has(name: string) {
    return this.entry(name) !== undefined
  }
  bytes(name: string): Promise<Uint8Array> {
    const entry = this.entry(name)
    if (!entry) throw new ModelError('broken-zip', 'The file is damaged. ' + name + ' is not in it')
    let data = this.ready.get(entry.name)
    if (!data) this.ready.set(entry.name, (data = entry.read()))
    return data
  }
  async text(name: string) {
    return xmlText(await this.bytes(name))
  }
  async xml(name: string): Promise<XmlNode> {
    return parseXml(await this.text(name))
  }
  /** The type of a part, and whether it has a line of its own in the list of types. */
  typeOf(name: string): { type: string; own: boolean } {
    const own = this.types.part.get(name.toLowerCase())
    const ending = endingOf(name)
    return own
      ? { type: own, own: true }
      : { type: this.types.ending.get(ending) ?? known[ending] ?? 'application/octet-stream', own: false }
  }

  /** The links of a part. An empty name gives the links of the file itself. */
  relations(name: string): Promise<Relation[]> {
    let list = this.links.get(name)
    if (!list) this.links.set(name, (list = this.readRelations(name)))
    return list
  }
  private async readRelations(name: string): Promise<Relation[]> {
    const rels = relsOf(name)
    if (!this.has(rels)) return []
    return childrenOf(await this.xml(rels), 'Relationship').map((r) => {
      const { Id: id = '', Type: full = '', Target: target = '' } = r.attrs
      const outside = r.attrs.TargetMode === 'External'
      const type = full.slice(full.lastIndexOf('/') + 1)
      let part: string | undefined
      if (!outside)
        try {
          part = new URL(target, 'http://x/' + name).pathname.slice(1)
        } catch {
          // An address that is not correct has no part. PowerPoint writes `NULL` for a lost picture.
        }
      const entry = part === undefined ? undefined : this.entry(part)
      return { id, type, full, target, outside, ...(entry && { part: entry.name }) }
    })
  }
}

export const notPowerPoint = () =>
  new ModelError('not-powerpoint', 'The template is not a PowerPoint file. Give a .pptx or a .potx file')
