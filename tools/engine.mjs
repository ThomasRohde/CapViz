// The browser of the site tests: Chromium, or CAPVIZ_ENGINE=firefox or webkit.
import { firefox, webkit } from 'playwright'
import { browser as chromium } from './browser.mjs'

export const engine = process.env.CAPVIZ_ENGINE || 'chromium'

export function browser() {
  if (engine === 'webkit') return webkit.launch()
  if (engine !== 'firefox') return chromium()
  // CAPVIZ_FIREFOX is a normal Firefox. Without it, Playwright takes its own.
  const own = process.env.CAPVIZ_FIREFOX
  return firefox.launch(own ? { channel: 'moz-firefox', executablePath: own } : {})
}
