import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

/**
 * A small client for the WebDriver protocol. Playwright gives the tests Chromium. This gives them the
 * other engines that are on the computer: Firefox, WebKitGTK on Linux, and Safari on a Mac.
 */
const find = (name, folders = []) =>
  [...folders, ...(process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')]
    .filter(Boolean)
    .map((f) => join(f, process.platform === 'win32' ? name + '.exe' : name))
    .find((f) => existsSync(f))
const miniBrowser = ['x86_64', 'aarch64']
  .flatMap((cpu) => ['4.1', '6.0'].map((v) => `/usr/lib/${cpu}-linux-gnu/webkit2gtk-${v}/MiniBrowser`))
  .find((f) => existsSync(f))

const engines = {
  firefox: () => {
    const driver = find('geckodriver', [process.env.GECKOWEBDRIVER])
    const binary = process.env.CAPVIZ_FIREFOX ?? find('firefox')
    return (
      driver && {
        command: (port) => [driver, '--port', port, ...(binary ? ['--binary', binary] : [])],
        wants: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'] } },
      }
    )
  },
  webkit: () => {
    const driver = find('WebKitWebDriver')
    const screen = process.env.DISPLAY
      ? []
      : [find('xvfb-run') ?? 'xvfb-run', '-a', '-s', '-screen 0 1600x1300x24']
    return (
      driver &&
      miniBrowser && {
        command: (port) => [...screen, driver, '--port=' + port],
        wants: {
          browserName: 'MiniBrowser',
          'webkitgtk:browserOptions': { binary: miniBrowser, args: ['--automation'] },
        },
      }
    )
  },
  safari: () => {
    const driver = process.platform === 'darwin' && find('safaridriver')
    return driver && { command: (port) => [driver, '-p', port], wants: { browserName: 'safari' } }
  },
}
export const engineNames = Object.keys(engines)
export const hasEngine = (name) => Boolean(engines[name]?.())

// fetch refuses some ports, such as 5060 and 5061: https://fetch.spec.whatwg.org/#port-blocking
let next = 4500 + (process.pid % 500)

/** Start a browser. `run` calls a function in the page, and waits for its promise. */
export async function engine(name) {
  const { command, wants } = engines[name]()
  const port = String(next++)
  const [file, ...args] = command(port)
  const child = spawn(file, args, { stdio: 'ignore', detached: process.platform !== 'win32' })
  const failed = new Promise((_, reject) => child.once('error', reject))
  failed.catch(() => {})
  const end = () => {
    try {
      if (process.platform === 'win32') child.kill()
      else process.kill(-child.pid)
    } catch {
      // It stopped by itself.
    }
  }
  const call = async (method, path, body) => {
    const r = await fetch('http://127.0.0.1:' + port + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    const { value } = await r.json()
    if (value?.error)
      throw new Error([name, path.split('/').pop(), value.error, value.message].filter(Boolean).join(', '))
    return value
  }
  let session
  try {
    for (let i = 0; ; i++)
      try {
        await Promise.race([call('GET', '/status'), failed])
        break
      } catch (error) {
        if (i === 100) throw error
        await pause(100)
      }
    // On a new computer the first start of Safari can take longer than its driver waits. The next one is fast.
    for (let left = 2; !session; left--)
      try {
        session = await call('POST', '/session', { capabilities: { alwaysMatch: wants } })
      } catch (error) {
        if (!left || !error.message.includes('session not created')) throw error
        await pause(1000)
      }
  } catch (error) {
    end()
    throw error
  }
  const at = '/session/' + session.sessionId
  await call('POST', at + '/timeouts', { script: 30000, pageLoad: 30000, implicit: 0 })
  const actions = (list) => call('POST', at + '/actions', { actions: list })
  const mouse = (x, y, more = []) =>
    actions([
      {
        type: 'pointer',
        id: 'mouse',
        parameters: { pointerType: 'mouse' },
        actions: [{ type: 'pointerMove', duration: 30, x: Math.round(x), y: Math.round(y) }, ...more],
      },
    ])
  const self = {
    version: session.capabilities.browserName + ' ' + session.capabilities.browserVersion,
    go: (url) => call('POST', at + '/url', { url }),
    async run(fn, ...values) {
      const r = await call('POST', at + '/execute/async', {
        script: `const a = [...arguments], done = a.pop()
          Promise.resolve().then(() => (${fn})(...a)).then((value) => done({ value }), (e) => done({ error: e + ' ' + (e.stack ?? '') }))`,
        args: values,
      })
      if (r.error) throw new Error(name + ': ' + r.error)
      return r.value
    },
    async wait(fn, ...values) {
      for (let i = 0; i < 100; i++) {
        const value = await self.run(fn, ...values)
        if (value) return value
        await pause(100)
      }
      throw new Error(name + ' waited 10 seconds for ' + fn)
    },
    /** Set the size of the page, not of the window. */
    async size(width, height) {
      await call('POST', at + '/window/rect', { width, height })
      // The page can tell its old size for a moment. It is right when only the frame of the window is missing.
      const right = (is, asked) => is <= asked && is > asked - 300
      let w, h
      for (let left = 20; left; left--) {
        ;[w, h] = await self.run(() => [innerWidth, innerHeight])
        if (right(w, width) && right(h, height)) break
        await pause(100)
      }
      await call('POST', at + '/window/rect', { width: 2 * width - w, height: 2 * height - h })
    },
    screenshot: async () => Buffer.from(await call('GET', at + '/screenshot'), 'base64'),
    move: (x, y) => mouse(x, y),
    /** The left button is 0, and the right button is 2. */
    click: (x, y, button = 0) =>
      mouse(x, y, [
        { type: 'pointerDown', button },
        { type: 'pause', duration: button ? 100 : 0 },
        { type: 'pointerUp', button },
      ]),
    keys: (...list) =>
      actions([
        {
          type: 'key',
          id: 'keys',
          actions: list.flatMap((value) => [
            { type: 'keyDown', value },
            { type: 'keyUp', value },
          ]),
        },
      ]),
    wheel: (x, y, deltaY) =>
      actions([
        {
          type: 'wheel',
          id: 'wheel',
          actions: [
            { type: 'scroll', duration: 50, x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY },
          ],
        },
      ]),
    async close() {
      await call('DELETE', at).catch(() => {})
      end()
    },
  }
  return self
}
