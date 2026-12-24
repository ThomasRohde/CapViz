import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import type { Input } from './args.js'
import { alone, host } from './kit.js'
import type { Result } from './kit.js'

// A view tells what it says only after it is drawn, and 35 drawings of a large model take some seconds. So other
// copies of this program, with the same words, make a part of them at the same time. This variable tells a copy
// which part is its own: `1/4` is the second of four.
const sign = 'CAPVIZ_PART'

/** Can a second program read this file again? A pipe gives its data only one time. */
const again = (file: string | undefined) => {
  if (file === undefined || file.startsWith('sample:')) return true
  try {
    return statSync(file).isFile()
  } catch {
    return false
  }
}

function copyFor(part: string): Promise<unknown[] | undefined> {
  return new Promise((done) => {
    const words = process.argv.slice(2)
    const child = spawn(process.execPath, alone() ? words : [host().file, ...words], {
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, [sign]: part },
      windowsHide: true,
      timeout: 60_000,
    })
    const bytes: Uint8Array[] = []
    child.stdio[1]!.on('data', (b) => void bytes.push(b))
    child.on('error', () => done(undefined))
    child.on('close', () => {
      try {
        const text = new TextDecoder()
        done(JSON.parse(bytes.map((b) => text.decode(b, { stream: true })).join('')).part)
      } catch {
        done(undefined)
      }
    })
  })
}

/** This program is one of the copies. It gives its part only. */
export function partOf<T>(list: readonly T[], make: (item: T) => unknown): Result | undefined {
  const own = /^(\d+)\/(\d+)$/.exec(process.env[sign] ?? '')
  if (!own) return undefined
  const part = list.filter((_, i) => i % Number(own[2]) === Number(own[1])).map(make)
  return { text: JSON.stringify({ part }), data: { part } }
}

/** Make something from each item, in some programs at the same time. When a copy fails, this one does its part. */
export async function together<T, R>(input: Input, list: readonly T[], make: (item: T) => R): Promise<R[]> {
  const files = [input.args[0], input.text('values'), input.text('baseline')]
  const many = files.every(again) ? Math.min(4, availableParallelism()) : 1
  const copies = Array.from({ length: many - 1 }, (_, i) => copyFor(`${i + 1}/${many}`))
  const own = list.map((item, i) => (i % many ? undefined : make(item)))
  const parts = await Promise.all(copies)
  return list.map((item, i) => {
    const part = parts[(i % many) - 1] as R[] | undefined
    return own[i] ?? part?.[Math.floor(i / many)] ?? make(item)
  })
}
