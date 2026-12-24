import { chromium, firefox, webkit } from 'playwright'
import { existsSync } from 'node:fs'

/** The engine of the tests: chromium, or CAPVIZ_ENGINE=firefox or webkit. */
export const engine = process.env.CAPVIZ_ENGINE || 'chromium'

export function browser() {
  if (engine === 'webkit') return webkit.launch()
  // CAPVIZ_FIREFOX is a normal Firefox. Without it, Playwright takes its own.
  const own = process.env.CAPVIZ_FIREFOX
  if (engine === 'firefox')
    return firefox.launch(own ? { channel: 'moz-firefox', executablePath: own } : {})
  if (process.env.CAPVIZ_BROWSER)
    return chromium.launch({ executablePath: process.env.CAPVIZ_BROWSER, headless: true })
  const candidates = [
    chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ]
  return chromium.launch({ executablePath: candidates.find((path) => existsSync(path)), headless: true })
}
