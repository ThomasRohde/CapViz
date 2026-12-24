// The parts of Node.js that the command line uses. The project has no package with these types, because its lock
// file cannot change (see CONTRIBUTING.md).
declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function readFileSync(path: string | number): Uint8Array<ArrayBuffer>
  export function readFileSync(path: string | number, encoding: 'utf8'): string
  export function writeFileSync(path: string, data: string | Uint8Array): void
  export function mkdirSync(path: string, options: { recursive: true }): void
  export function mkdtempSync(prefix: string): string
  export function rmSync(
    path: string,
    options: { recursive?: boolean; force?: boolean; maxRetries?: number; retryDelay?: number },
  ): void
  export function readdirSync(path: string): string[]
  export const realpathSync: { (path: string): string; native(path: string): string }
  export function statSync(path: string): { isDirectory(): boolean; isFile(): boolean }
}
declare module 'node:path' {
  export function basename(path: string, end?: string): string
  export function dirname(path: string): string
  export function extname(path: string): string
  export function join(...parts: string[]): string
  export function relative(from: string, to: string): string
  export function resolve(...parts: string[]): string
}
declare module 'node:os' {
  export function availableParallelism(): number
  export function homedir(): string
  export function tmpdir(): string
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string
  export function pathToFileURL(path: string): URL
}
declare module 'node:child_process' {
  interface Pipe {
    write(text: string): void
    on(event: 'data', listener: (part: Uint8Array) => void): void
    on(event: 'error', listener: (error: Error) => void): void
  }
  interface Child {
    readonly stdio: readonly (Pipe | null)[]
    kill(): void
    on(event: 'error', listener: (error: Error) => void): void
    on(event: 'exit' | 'close', listener: (code: number | null) => void): void
  }
  export function spawn(
    file: string,
    args: readonly string[],
    options: {
      stdio: readonly string[]
      env?: Readonly<Record<string, string | undefined>>
      windowsHide?: boolean
      timeout?: number
    },
  ): Child
  export function spawnSync(
    file: string,
    args: readonly string[],
    options: { stdio: 'inherit' },
  ): { status: number | null; error?: Error }
}

declare const process: {
  readonly argv: readonly string[]
  readonly env: Readonly<Record<string, string | undefined>>
  readonly execPath: string
  readonly platform: string
  exitCode: number | undefined
  cwd(): string
  getuid?(): number
  readonly stdout: {
    write(data: string, done?: () => void): boolean
    on(event: 'error', listener: (error: Error & { code?: string }) => void): void
  }
  readonly stderr: { write(data: string): boolean }
}
