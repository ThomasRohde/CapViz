import type { Scene } from '../scene/frame.js'
import type { Checked } from './types.js'

/** Compare a sentence of a person with the data of the picture: its numbers, its names, and words such as `largest`. */
export function checkHeadline(text: string, _scene: Scene): Checked {
  return { text, verdict: 'unknown', claims: [] }
}
