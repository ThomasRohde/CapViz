import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { Fail, exits, run } from './kit.js'

/** The places where Chrome, Edge or Chromium can be. */
function* places(): Generator<string | undefined> {
  const { env, platform } = process
  yield env.CHROME_PATH
  yield env.PUPPETEER_EXECUTABLE_PATH
  const windows = platform === 'win32'
  if (windows)
    for (const root of [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA])
      if (root) {
        yield join(root, 'Google/Chrome/Application/chrome.exe')
        yield join(root, 'Microsoft/Edge/Application/msedge.exe')
      }
  if (platform === 'darwin')
    for (const name of ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'])
      for (const root of ['/Applications', join(homedir(), 'Applications')])
        yield join(root, `${name}.app/Contents/MacOS/${name}`)
  const names = 'google-chrome google-chrome-stable chromium chromium-browser chrome microsoft-edge msedge'
  for (const folder of (env.PATH ?? '').split(windows ? ';' : ':'))
    if (folder) for (const name of names.split(' ')) yield join(folder, windows ? name + '.exe' : name)
  // Playwright and Puppeteer keep their own browsers, with the version in the name of the folder.
  const caches = [
    env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache/ms-playwright'),
    join(homedir(), 'Library/Caches/ms-playwright'),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'ms-playwright'),
  ]
  for (const cache of caches)
    if (cache && existsSync(cache))
      for (const folder of readdirSync(cache).sort().reverse())
        if (folder.startsWith('chromium-'))
          for (const path of [
            'chrome-linux/chrome',
            'chrome-linux64/chrome',
            'chrome-win/chrome.exe',
            'chrome-win64/chrome.exe',
            'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
            'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
          ])
            yield join(cache, folder, path)
}
export function browser(): string | undefined {
  const own = process.env.CAPVIZ_BROWSER
  if (own) return existsSync(own) ? own : undefined
  for (const place of places()) if (place && existsSync(place)) return place
  return undefined
}

interface Message {
  id?: number
  result?: Record<string, unknown>
  error?: { message: string }
}

/** Make PNG pictures from SVG texts. The browser of the computer does it, because Node.js cannot. */
export async function pictures(
  svgs: readonly { svg: string; width: number; height: number }[],
  scale: number,
): Promise<Uint8Array[]> {
  const file = browser()
  if (!file)
    throw new Fail(
      'no-browser',
      (process.env.CAPVIZ_BROWSER
        ? 'CAPVIZ_BROWSER has the path of a file that does not exist. Correct it'
        : 'A PNG needs Chrome, Edge or Chromium, and this computer has none in the usual places. Set CAPVIZ_BROWSER to its path') +
        ', or give --out a name that ends in .svg or .html.',
      [run('help', 'draw')],
      exits.data,
    )
  const profile = mkdtempSync(join(tmpdir(), 'capviz-browser-'))
  const child = spawn(
    file,
    [
      '--headless=new',
      '--remote-debugging-pipe',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      // The pictures need no network, and the names in them are private.
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-domain-reliability',
      '--disable-sync',
      '--no-pings',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      // A proxy finds names itself, so the rule above does not stop it.
      '--no-proxy-server',
      '--hide-scrollbars',
      // Chromium does not start for the root user with its sandbox. Containers often have only this user.
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  )
  const waiting = new Map<number, { done: (r: Record<string, unknown>) => void; no: (e: Error) => void }>()
  let ended: Error | undefined
  const end = (why: string) => {
    ended ??= new Fail('no-picture', `The browser ${file} made no picture: ${why}`, [], exits.data)
    for (const w of waiting.values()) w.no(ended)
    waiting.clear()
  }
  const gone = new Promise<void>((done) =>
    child.on('exit', () => {
      end('it stopped')
      done()
    }),
  )
  child.on('error', (error) => end(error.message))
  const [, , , to, from] = child.stdio
  to!.on('error', (error) => end(error.message))
  let text = ''
  const decoder = new TextDecoder()
  from!.on('data', (part) => {
    text += decoder.decode(part, { stream: true })
    const messages = text.split('\0')
    text = messages.pop()!
    for (const m of messages.map((m) => JSON.parse(m) as Message)) {
      const w = waiting.get(m.id ?? 0)
      if (!w) continue
      waiting.delete(m.id!)
      if (m.error) w.no(new Error(m.error.message))
      else w.done(m.result!)
    }
  })
  let last = 0
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<Record<string, unknown>>((done, no) => {
      if (ended) return no(ended)
      waiting.set(++last, { done, no })
      to!.write(JSON.stringify({ id: last, method, params, sessionId }) + '\0')
    })
  const late = setTimeout(() => end('it did not answer in time'), 30_000 + 5_000 * svgs.length)
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = (await send('Target.attachToTarget', { targetId, flatten: true })) as {
      sessionId: string
    }
    const tree = await send('Page.getFrameTree', {}, sessionId)
    const frameId = (tree.frameTree as { frame: { id: string } }).frame.id
    const out: Uint8Array[] = []
    for (const { svg, width, height } of svgs) {
      const screen = { width, height, deviceScaleFactor: scale, mobile: false }
      await send('Emulation.setDeviceMetricsOverride', screen, sessionId)
      const html = `<!doctype html><style>body{margin:0}svg{display:block}</style>${svg}`
      await send('Page.setDocumentContent', { frameId, html }, sessionId)
      const expression = 'document.body.offsetWidth, document.fonts.ready.then(() => 1)'
      await send('Runtime.evaluate', { expression, awaitPromise: true }, sessionId)
      const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId)
      out.push(Uint8Array.from(atob(String(data)), (c) => c.charCodeAt(0)))
    }
    return out
  } finally {
    clearTimeout(late)
    // A browser that stops by itself also stops its helpers. After a kill, they can write in the folder again.
    const slow = setTimeout(() => child.kill(), 2000)
    send('Browser.close').catch(() => child.kill())
    await gone
    clearTimeout(slow)
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
    } catch {
      // Windows can keep a file of the browser open for a short time. The folder is a temporary one.
    }
  }
}
