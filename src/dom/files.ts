import { toSvg } from '../scene/frame.js'
import type { Scene } from '../scene/frame.js'

/**
 * Read a style sheet with `@font-face` rules and put the font files into it. An SVG file with this
 * CSS looks the same on each computer.
 */
export async function embedFonts(url: string | URL): Promise<string> {
  const base = new URL(url, document.baseURI)
  const read = async (u: URL) => {
    const r = await fetch(u)
    if (!r.ok) throw new Error('Could not read ' + u.href + ' (' + r.status + ')')
    return r
  }
  let css = await (await read(base)).text()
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

export interface PngOptions {
  /** Pixels for each unit of the drawing. The default is 2. */
  scale?: number
  ground?: boolean
  css?: string
}

/** Make a PNG file from a drawing. The work is in the browser, so no data leaves it. */
export async function toPng(scene: Scene, options: PngOptions = {}): Promise<Blob> {
  const scale = options.scale ?? 2
  const url = URL.createObjectURL(new Blob([toSvg(scene, options)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(scene.width * scale)
    canvas.height = Math.round(scene.height * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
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
