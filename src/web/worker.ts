import { calculate } from './study.js'
import type { Request } from './study.js'
self.onmessage = (event: MessageEvent<Request>) => {
  try {
    self.postMessage({ runs: calculate(event.data) })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
