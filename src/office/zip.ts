import { ModelError } from '../model/types.js'

/** One file in a ZIP file. It opens only when you read it. */
export interface ZipEntry {
  name: string
  /** The size after it is open, as the ZIP file declares it. */
  size: number
  read: () => Promise<Uint8Array>
}

export interface ZipOptions {
  /** The most bytes that all entries together can have when they are open. The default is 256 MB. */
  limit?: number
}

const table = /* @__PURE__ */ (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c
  }
  return t
})()

/** The check number that ZIP and PNG use. */
export function crc32(...parts: readonly Uint8Array[]): number {
  let c = 0xffffffff
  for (const bytes of parts)
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Send bytes through a stream, and stop when the result is larger than `most`. */
export async function pump(
  bytes: Uint8Array,
  through: CompressionStream | DecompressionStream,
  most = Infinity,
): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(through).getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > most) {
      void reader.cancel().catch(() => {})
      throw new RangeError('too large')
    }
    parts.push(value)
  }
  return join(parts, size)
}

export function join(parts: readonly Uint8Array[], size = parts.reduce((a, p) => a + p.length, 0)) {
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** The first bytes tell what a file is. The name of a file can be wrong. */
export const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5)
/** The old binary form of Office. An Excel file with a password also has this form. */
export const isOldOffice = (b: Uint8Array) =>
  b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0

const broken = (detail: string) => new ModelError('broken-zip', 'The file is damaged. ' + detail)

/**
 * Read the list of files in a ZIP file. The list is at the end of the file (the central directory), so the
 * sizes are correct also when a program wrote them after the data.
 */
export function readZip(bytes: Uint8Array, options: ZipOptions = {}): Map<string, ZipEntry> {
  const limit = options.limit ?? 256 * 1024 * 1024
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const big = (at: number) => Number(view.getBigUint64(at, true))
  let end = bytes.length - 22
  const last = Math.max(0, end - 65535)
  while (end >= last && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < last || end < 0)
    throw isZip(bytes)
      ? broken('Its last part is missing')
      : new ModelError('not-a-zip', 'This is not a ZIP file')
  let count = view.getUint16(end + 10, true)
  let start = view.getUint32(end + 16, true)
  if (view.getUint16(end + 4, true) !== view.getUint16(end + 6, true))
    throw new ModelError('split-zip', 'The ZIP file has more than one part. CapViz reads only one')
  let used = 0
  const entries = new Map<string, ZipEntry>()
  try {
    // A large file, or a file from a stream, has the long form of the list.
    if (
      (count === 0xffff || start === 0xffffffff) &&
      end >= 20 &&
      view.getUint32(end - 20, true) === 0x07064b50
    ) {
      const long = big(end - 12)
      count = big(long + 32)
      start = big(long + 48)
    }
    for (let i = 0, at = start; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw broken('Its list of files is not correct')
      const flags = view.getUint16(at + 8, true)
      const method = view.getUint16(at + 10, true)
      const check = view.getUint32(at + 16, true)
      let packed = view.getUint32(at + 20, true)
      let size = view.getUint32(at + 24, true)
      const nameSize = view.getUint16(at + 28, true)
      const extraSize = view.getUint16(at + 30, true)
      let local = view.getUint32(at + 42, true)
      const raw = bytes.subarray(at + 46, at + 46 + nameSize)
      const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'latin1').decode(raw).replaceAll('\\', '/')
      for (let x = at + 46 + nameSize, stop = x + extraSize; x + 4 <= stop; ) {
        const id = view.getUint16(x, true)
        const n = view.getUint16(x + 2, true)
        if (id === 1) {
          let p = x + 4
          if (size === 0xffffffff) [size, p] = [big(p), p + 8]
          if (packed === 0xffffffff) [packed, p] = [big(p), p + 8]
          if (local === 0xffffffff) local = big(p)
        }
        x += 4 + n
      }
      at += 46 + nameSize + extraSize + view.getUint16(at + 32, true)
      if (name.endsWith('/')) continue
      const read = async () => {
        if (flags & 1)
          throw new ModelError('locked-zip', 'The file has a password. Save a copy without a password')
        if (method !== 0 && method !== 8)
          throw new ModelError('unknown-zip', 'The file uses a compression that CapViz does not know')
        if (used + size > limit) throw tooLarge(limit)
        if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50)
          throw broken(name + ' is not in its place')
        const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
        if (from + packed > bytes.length) throw broken(name + ' is not complete')
        const data = bytes.subarray(from, from + packed)
        let out: Uint8Array
        try {
          // The declared size can be a lie, so the limit also applies to the bytes that come out.
          out = method ? await pump(data, new DecompressionStream('deflate-raw'), limit - used) : data
        } catch (error) {
          throw error instanceof RangeError ? tooLarge(limit) : broken('CapViz cannot open ' + name)
        }
        used += out.length
        if (out.length !== size || crc32(out) !== check) throw broken(name + ' has changed')
        return out
      }
      entries.set(name, { name, size, read })
    }
  } catch (error) {
    // A position outside the file.
    throw error instanceof RangeError ? broken('Its list of files is not correct') : error
  }
  return entries
}

const tooLarge = (limit: number) =>
  new ModelError(
    'too-large',
    'The file is too large. When it is open, it has more than ' + Math.round(limit / 1048576) + ' MB',
  )

export interface ZipFile {
  name: string
  data: Uint8Array | string
  /** Pictures that are already small, such as PNG, need no compression. */
  store?: boolean
}

/** Make a ZIP file. The same files always give the same bytes, because the date is fixed. */
export async function writeZip(files: readonly ZipFile[]): Promise<Uint8Array> {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  const list: Uint8Array[] = []
  let at = 0
  for (const f of files) {
    const name = encoder.encode(f.name)
    const data = typeof f.data === 'string' ? encoder.encode(f.data) : f.data
    const small = f.store ? data : await pump(data, new CompressionStream('deflate-raw'))
    const stored = f.store || small.length >= data.length
    const body = stored ? data : small
    // The fields that the two headers have in common, from the version to the size of the extra part.
    const common = new DataView(new ArrayBuffer(26))
    common.setUint16(0, 20, true)
    common.setUint16(2, 0x800, true)
    common.setUint16(4, stored ? 0 : 8, true)
    common.setUint16(8, 0x21, true) // 1 January 1980
    common.setUint32(10, crc32(data), true)
    common.setUint32(14, body.length, true)
    common.setUint32(18, data.length, true)
    common.setUint16(22, name.length, true)
    const fields = new Uint8Array(common.buffer)
    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), fields, name, body)
    const tail = new DataView(new ArrayBuffer(14))
    tail.setUint32(10, at, true)
    list.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), fields, new Uint8Array(tail.buffer), name)
    at += 30 + name.length + body.length
  }
  const size = list.reduce((a, p) => a + p.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, at, true)
  return join([...parts, ...list, new Uint8Array(end.buffer)])
}
