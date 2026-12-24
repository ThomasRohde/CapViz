import { realpathSync } from 'node:fs'
import { join, relative } from 'node:path'

/** What the finished file brings with it. `tools/cli.mjs` makes it. */
export interface Host {
  version: string
  /** The path of the finished file. */
  file: string
  /** The guides, the skills, the samples and the schema, by their path in the repository. */
  texts: Readonly<Record<string, string>>
  /** The style sheet with the fonts inside it. */
  fonts: string
  /** Each module of the library as a function, and the names of the modules that it loads. */
  modules: Readonly<Record<string, (...args: never[]) => void>>
  needs: Readonly<Record<string, readonly string[]>>
  /** The function that starts a module. A page uses the same one. */
  open: (...args: never[]) => unknown
}
let current: Host
export const host = () => current
export const useHost = (h: Host) => void (current = h)

/** What a program can do with the result: 1 is an answer, 2 is a wrong command, 3 is a problem with the data. */
export const exits = { done: 0, no: 1, command: 2, data: 3, fault: 4 } as const

/** A command that cannot go on. `next` holds the commands that help. */
export class Fail extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly next: readonly string[] = [],
    readonly exit: number = exits.command,
  ) {
    super(message)
  }
}

/** What a command gives back. Main prints the text, or the data with `--json`. */
export interface Result {
  text: string
  data: Readonly<Record<string, unknown>>
  /** Complete commands for the next step. */
  next?: readonly string[]
  exit?: number
}

export const number = (v: number) =>
  v.toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) < 1 ? 2 : 1 })
export const percent = (part: number) => Math.round(part * 100) + '%'
export const many = (n: number, one: string, more = one + 's') => `${number(n)} ${n === 1 ? one : more}`
export const listed = (names: readonly string[], word = 'and') =>
  names.length < 2
    ? (names[0] ?? '')
    : names.slice(0, -1).join(', ') + ` ${word} ` + names[names.length - 1]
const short = (text: string) => (text.length > 100 ? text.slice(0, 99) + '…' : text)
/** The first names of a long list. */
export const some = (names: readonly string[], most = 12) =>
  names.length > most
    ? `${names.slice(0, most).map(short).join(', ')} and ${number(names.length - most)} more`
    : listed(names.map(short))
/** One line of text, for a name or a value from a file. */
export const line = (v: unknown) => String(v).replace(/\s+/g, ' ').trim()

/** Letters and digits only, so that `Yearly spend` and `yearly_spend` are the same. */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** The number of letters to change between two words. Two letters in the wrong order count as one. */
function distance(a: string, b: string) {
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], before[j - 2] + 1)
    }
    before = row
    row = next
  }
  return row[b.length]
}
/** The words of a list that a person can have meant, the best one first. */
export function near(word: string, list: readonly string[], most = 3): string[] {
  const w = plain(word)
  return [...new Set(list)]
    .map((s) => {
      const p = plain(s)
      const inside = w.length > 2 && p.length > 2 && (p.includes(w) || w.includes(p))
      return { s, cost: inside ? 1 : distance(w, p) }
    })
    .filter(({ s, cost }) => cost <= Math.max(1, Math.floor(Math.min(w.length, plain(s).length) / 3)))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, most)
    .map(({ s }) => s)
}
/** The end of an error message: the nearest names, or all names when there are only some. */
export function meant(word: string, list: readonly string[], all = 20): string {
  const close = near(word, list)
  if (close.length) return ` Did you mean ${listed(close, 'or')}?`
  return list.length && list.length <= all ? ` There is: ${list.join(', ')}.` : ''
}

/** An argument that a shell reads as one word. */
export function quote(word: string) {
  // The short names of Windows have a ~ in them. Only at the start does a shell change it.
  if (/^[\w./:=,@%+-][\w./:=,@%+~-]*$/.test(word)) return word
  if (process.platform !== 'win32' && /["$`!\\]/.test(word)) return `'${word.replaceAll("'", `'\\''`)}'`
  return `"${word}"`
}

const slashes = (path: string) => path.replaceAll('\\', '/')
/** Is this the program with Node.js inside it, and not the file that Node.js starts? */
export function alone(): boolean {
  const same = (path: string) => (process.platform === 'win32' ? slashes(path).toLowerCase() : path)
  return same(host().file) === same(process.execPath)
}
/** Can a person start this program with its name only? Its folder, or a folder with a link to it, is in the PATH. */
export function inPath(): boolean {
  const windows = process.platform === 'win32'
  // This form also gives the same letters for a path on Windows, where Users and users are one folder.
  const real = realpathSync.native
  const file = real(host().file)
  const folders = (process.env.PATH ?? process.env.Path ?? '').split(windows ? ';' : ':')
  return folders.filter(Boolean).some((folder) => {
    try {
      return real(join(folder, windows ? 'capviz.exe' : 'capviz')) === file
    } catch {
      return false
    }
  })
}

/**
 * The command for a program with Node.js in it. PowerShell and Bash look in the current folder only with `./`. The
 * old command window of Windows does not know these signs. Only that window sets PROMPT. Bash sets MSYSTEM or
 * SHELL, also when a person starts it from there.
 */
function command(path: string): string {
  const { PROMPT, MSYSTEM, SHELL } = process.env
  if (process.platform !== 'win32' || !PROMPT || MSYSTEM || SHELL) return quote(path)
  const own = path.replaceAll('/', '\\')
  return /[^\w.:\\~-]/.test(own) ? `"${own}"` : own
}

let name: string | undefined
/** How this program was started, so that an assistant can copy the next command. */
export function self(): string {
  if (name) return name
  const { file } = host()
  const at = slashes(file)
  const started = slashes(process.argv[1] ?? '')
  if (at.includes('/_npx/')) return (name = 'npx -y @trohde/capviz@latest')
  if (at.includes('/node_modules/')) {
    const project = slashes(realpathSync(process.cwd()))
    return (name = at.startsWith(project + '/node_modules/') ? 'npx capviz' : 'capviz')
  }
  if (/\/bin\/capviz$/.test(started)) return (name = 'capviz')
  const near = relative(process.cwd(), file)
  const path = near.startsWith('..') ? at : slashes(near)
  if (!alone()) return (name = 'node ' + quote(path))
  if (inPath()) return (name = 'capviz')
  return (name = command(path === at ? at : './' + path))
}
/** A complete command. */
export const run = (...words: string[]) => [self(), ...words.map(quote)].join(' ')
