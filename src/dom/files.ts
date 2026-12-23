import { toSvg } from '../scene/frame.js'
import type { Scene } from '../scene/frame.js'

/**
 * Read a style sheet with `@font-face` rules and put the font files into it. An SVG file with this
 * CSS looks the same on each computer.
 */
export async function embedFonts(url: string | URL): Promise<string> {
  const base = new URL(url, document.baseURI)
  const css = await (await read(base)).text()
  // A server can answer with a page when it does not have the file.
  if (/^\s*</.test(css)) throw new Error(base.href + ' is a page, not a style sheet')
  return withFiles(css, base)
}

async function read(u: URL) {
  const r = await fetch(u)
  if (!r.ok) throw new Error('Could not read ' + u.href + ' (' + r.status + ')')
  return r
}

/** Put the font files of a style sheet inside it. */
async function withFiles(css: string, base: URL) {
  const files = [
    ...new Set([...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1])),
  ].filter((f) => !f.startsWith('data:'))
  for (const f of files) {
    const bytes = new Uint8Array(await (await read(new URL(f, base))).arrayBuffer())
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    css = css.replaceAll(f, 'data:font/woff2;base64,' + btoa(s))
  }
  return css
}

const own = new Map<string, Promise<string>>()
/**
 * The fonts of a drawing, from the style sheets of the page. A picture that a browser makes from an SVG file
 * cannot use the fonts of the page, so they must be inside the file.
 */
function pageFonts(svg: string): Promise<string> {
  const faces = [...document.styleSheets].flatMap((sheet) => {
    try {
      return [...sheet.cssRules]
        .filter((r): r is CSSFontFaceRule => r instanceof CSSFontFaceRule)
        .filter((r) => svg.includes(r.style.getPropertyValue('font-family').replace(/["']/g, '').trim()))
        .map((r) => ({ css: r.cssText, base: sheet.href ?? document.baseURI }))
    } catch {
      // The browser does not show the rules of a style sheet from another site.
      return []
    }
  })
  const key = JSON.stringify(faces)
  const old = own.get(key)
  if (old) return old
  const made = Promise.all(faces.map((f) => withFiles(f.css, new URL(f.base)).catch(() => ''))).then(
    (all) => all.join('\n'),
  )
  own.set(key, made)
  return made
}
export interface PngOptions {
  /** Pixels for each unit of the drawing. The default is 2. */
  scale?: number
  ground?: boolean
  /** Style rules for the picture. Without them, the picture gets the fonts of the page that it uses. */
  css?: string
}

/** Make a PNG file from a drawing. The work is in the browser, so no data leaves it. */
export async function toPng(scene: Scene, options: PngOptions = {}): Promise<Blob> {
  const scale = options.scale ?? 2
  const css = options.css ?? (await pageFonts(toSvg(scene)))
  const url = URL.createObjectURL(new Blob([toSvg(scene, { ...options, css })], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(scene.width * scale)
    canvas.height = Math.round(scene.height * scale)
    // The picture goes to a file and not to the screen. Safari gives no file from a canvas in the graphics
    // processor when that processor is busy or not there, so this one is in the normal memory.
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    pen.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('The browser could not make the PNG file'))),
        'image/png',
      ),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}
