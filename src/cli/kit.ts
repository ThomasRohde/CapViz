import { realpathSync } from 'node:fs'
import { join, relative } from 'node:path'
import { listed, number } from '../answer/say.js'

export { listed, many, number, percent } from '../answer/say.js'
export { meant, near, plain } from '../answer/filter-near.js'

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

const short = (text: string) => (text.length > 100 ? text.slice(0, 99) + '…' : text)
/** The first names of a long list. */
export const some = (names: readonly string[], most = 12) =>
  names.length > most
    ? `${names.slice(0, most).map(short).join(', ')} and ${number(names.length - most)} more`
    : listed(names.map(short))
/** One line of text, for a name or a value from a file. */
export const line = (v: unknown) => String(v).replace(/\s+/g, ' ').trim()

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
