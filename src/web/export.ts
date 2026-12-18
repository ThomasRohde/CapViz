import type { Run } from './study.js'
import { renderSvg } from '../index.js'

export function download(data: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 8000)
}
export function json(value: unknown) {
  return new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' })
}
export function vector(r: Run) {
  return new Blob([renderSvg(r.map)], { type: 'image/svg+xml;charset=utf-8' })
}
/** Keep the largest image below 40 megapixels and the longest side
 * below 12,000 px, including the enterprise poster. */
export function rasterSize({ map: { width, height } }: Run) {
  const scale = Math.min(2, 12000 / Math.max(width, height), Math.sqrt(40e6 / (width * height)))
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) }
}
export async function raster(r: Run) {
  const canvas = document.createElement('canvas')
  const size = rasterSize(r)
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('PNG rendering unavailable. Export SVG instead.')
  const img = new Image()
  const url = URL.createObjectURL(vector(r))
  try {
    img.src = url
    await img.decode()
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(img, 0, 0, size.width, size.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (data) => (data ? resolve(data) : reject(Error('Could not encode PNG. Try SVG.'))),
        'image/png',
      ),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}
