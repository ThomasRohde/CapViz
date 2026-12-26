import { ModelError } from '../model/types.js'

/** The attributes of an element. The keys have their prefix, such as `xsi:type`. */
export type XmlAttrs = Readonly<Record<string, string>>

/** One element. `name` has no prefix, because each program writes a different one. */
export interface XmlNode {
  name: string
  attrs: XmlAttrs
  children: XmlNode[]
  /** The text of this element, without the text of its children. */
  text: string
}

export interface XmlEvents {
  /** `at` is the place of the first letter of the element. */
  open?: (name: string, attrs: XmlAttrs, at: number) => void
  /** `end` is the place after the last letter of the element. */
  close?: (name: string, end: number) => void
  text?: (text: string) => void
}

/** Office files and ArchiMate files stay far below this. A deeper file is an attack or a fault. */
const deepest = 256

const fail = (message: string): never => {
  throw new ModelError('invalid-xml', 'The XML is not correct. ' + message)
}

const entities: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
function decode(text: string) {
  if (!text.includes('&')) return text
  return text.replace(/&([^;&]{0,12})(;?)/g, (_, name: string, end: string) => {
    if (!end) return fail('A character & has no name after it')
    if (Object.hasOwn(entities, name)) return entities[name]
    const code = /^#(?:x([0-9a-f]+)|(\d+))$/i.exec(name)
    const value = code ? parseInt(code[1] ?? code[2], code[1] ? 16 : 10) : NaN
    // Without a document type, a file can use only the five standard names and numbers.
    if (!(value > 0 && value <= 0x10ffff)) return fail('The name &' + name + '; is not known')
    return String.fromCodePoint(value)
  })
}

const local = (name: string) => name.slice(name.indexOf(':') + 1)
const word = /^[^\s<>&"'=/]+$/
const pair = /\s*([^\s<>&"'=/]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y

function attributes(source: string, tag: string): XmlAttrs {
  const out: Record<string, string> = Object.create(null) as Record<string, string>
  let at = 0
  while (at < source.length) {
    pair.lastIndex = at
    const m = pair.exec(source)
    if (!m) {
      if (source.slice(at).trim()) fail('The element ' + tag + ' has an attribute that is not complete')
      break
    }
    if (m[1] in out) fail('The element ' + tag + ' has the attribute ' + m[1] + ' two times')
    out[m[1]] = decode(m[2] ?? m[3])
    at = pair.lastIndex
  }
  return out
}

/** The position of the `>` that closes a tag. An attribute can hold a `>` too. */
function endOf(xml: string, from: number) {
  for (let i = from; i < xml.length; i++) {
    const c = xml.charCodeAt(i)
    if (c === 62) return i
    if (c === 34 || c === 39) {
      i = xml.indexOf(xml[i], i + 1)
      if (i < 0) break
    }
  }
  return fail('A tag has no end')
}

/**
 * Read XML from the start to the end, and send each part to `on`. A large sheet needs no tree in memory.
 * There is no document type and there are no external entities, so a file cannot reach other files.
 */
export function scanXml(xml: string, on: XmlEvents): void {
  const open: string[] = []
  let at = xml.charCodeAt(0) === 0xfeff ? 1 : 0
  let roots = 0
  const text = (raw: string, plain: boolean) => {
    if (open.length) on.text?.(plain ? raw : decode(raw))
    else if (raw.trim()) fail('There is text outside the first element')
  }
  while (at < xml.length) {
    const next = xml.indexOf('<', at)
    if (next < 0) {
      text(xml.slice(at), false)
      break
    }
    if (next > at) text(xml.slice(at, next), false)
    if (xml.startsWith('<!--', next)) {
      const end = xml.indexOf('-->', next + 4)
      if (end < 0) fail('A comment has no end')
      at = end + 3
    } else if (xml.startsWith('<![CDATA[', next)) {
      const end = xml.indexOf(']]>', next + 9)
      if (end < 0) fail('A CDATA part has no end')
      text(xml.slice(next + 9, end), true)
      at = end + 3
    } else if (xml.startsWith('<?', next)) {
      const end = xml.indexOf('?>', next + 2)
      if (end < 0) fail('An instruction has no end')
      at = end + 2
    } else if (xml.startsWith('<!', next)) {
      fail('CapViz does not read a file with a document type')
    } else if (xml[next + 1] === '/') {
      const end = endOf(xml, next + 2)
      const name = xml.slice(next + 2, end).trim()
      const last = open.pop()
      if (last !== name) fail('The element ' + (last ?? name) + ' does not close correctly')
      on.close?.(local(name), end + 1)
      at = end + 1
    } else {
      const end = endOf(xml, next + 1)
      const single = xml[end - 1] === '/'
      const body = xml.slice(next + 1, single ? end - 1 : end)
      const space = body.search(/\s/)
      const name = space < 0 ? body : body.slice(0, space)
      if (!word.test(name)) fail('An element has no correct name')
      if (!open.length && roots++) fail('There is more than one first element')
      on.open?.(local(name), attributes(space < 0 ? '' : body.slice(space), name), next)
      if (single) on.close?.(local(name), end + 1)
      else if (open.push(name) > deepest) fail('The elements are too deep')
      at = end + 1
    }
  }
  if (open.length) fail('The element ' + open[open.length - 1] + ' does not close')
  if (!roots) fail('There is no element')
}

/** Read XML as a tree. */
export function parseXml(xml: string): XmlNode {
  const top: XmlNode = { name: '', attrs: {}, children: [], text: '' }
  const path = [top]
  scanXml(xml, {
    open(name, attrs) {
      const node: XmlNode = { name, attrs, children: [], text: '' }
      path[path.length - 1].children.push(node)
      path.push(node)
    },
    close: () => void path.pop(),
    text: (text) => void (path[path.length - 1].text += text),
  })
  return top.children[0]
}

/** A part of an XML text, letter by letter as it was. */
export interface XmlPiece {
  name: string
  attrs: XmlAttrs
  raw: string
}

/** Cut an element into its first tag and its children, so that a change of one child keeps all the others. */
export function piecesOf(xml: string): { open: string; children: XmlPiece[]; close: string } {
  const children: XmlPiece[] = []
  let depth = 0,
    first = 0,
    start = 0,
    full = ''
  let inside: number | undefined
  let now: { name: string; attrs: XmlAttrs } | undefined
  scanXml(xml, {
    open(name, attrs, at) {
      if (depth === 0) first = at
      if (depth === 1) {
        start = at
        inside ??= at - first
        now = { name, attrs }
      }
      depth++
    },
    close(name, at) {
      depth--
      if (depth === 1 && now) children.push({ ...now, raw: xml.slice(start, at) })
      if (depth === 0) full = xml.slice(first, at)
    },
  })
  const tag = /^<([^\s/>]+)/.exec(full)![1]
  const open = inside ? full.slice(0, inside).trimEnd() : full.replace(/\s*\/?>[^]*$/, '>')
  return { open, children, close: '</' + tag + '>' }
}

/** An attribute that must have a prefix, such as `r:id` or `xsi:type`. The prefix itself can differ. */
export function prefixed(attrs: XmlAttrs, name: string): string | undefined {
  for (const key in attrs) if (key.endsWith(':' + name)) return attrs[key]
  return undefined
}

export const childrenOf = (node: XmlNode | undefined, name: string): XmlNode[] =>
  node?.children.filter((c) => c.name === name) ?? []
export const childOf = (node: XmlNode | undefined, name: string): XmlNode | undefined =>
  node?.children.find((c) => c.name === name)

/** Change the bytes of an XML file into text. Some tools write UTF-16 or a Windows character set. */
export function xmlText(bytes: Uint8Array): string {
  const [a, b] = bytes
  let label = 'utf-8'
  if (a === 0xff && b === 0xfe) label = 'utf-16le'
  else if (a === 0xfe && b === 0xff) label = 'utf-16be'
  else if (!(a === 0xef && b === 0xbb)) {
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200))
    label = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/.exec(head)?.[1] ?? label
  }
  // Excel on Windows can save a text in an older character set, and the file does not say so.
  if (label === 'utf-8')
    try {
      return new TextDecoder(label, { fatal: true }).decode(bytes)
    } catch {
      label = 'windows-1252'
    }
  try {
    return new TextDecoder(label).decode(bytes)
  } catch {
    return fail('CapViz does not know the character set ' + label)
  }
}

/** Text for XML. A character that XML does not permit goes away. */
export const xmlEscape = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
