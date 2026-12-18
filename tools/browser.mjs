import { chromium } from 'playwright'
import { existsSync } from 'node:fs'

export function browser() {
  if (process.env.CAPVIZ_BROWSER)
    return chromium.launch({ executablePath: process.env.CAPVIZ_BROWSER, headless: true })
  const candidates = [
    chromium.executablePath(),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ]
  return chromium.launch({ executablePath: candidates.find((path) => existsSync(path)), headless: true })
}
