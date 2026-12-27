import { checkHeadline } from '../answer/check.js'
import type { Checked } from '../answer/types.js'
import type { Scene } from '../capviz.js'
import { line } from './kit.js'

const end = (text: string) => (/[.!?…]$/.test(text) ? text : text + '.')

/** What is wrong in a sentence of the user, in one line. A sentence that is true needs no line. */
export function truthOf({ text, verdict, claims, corrected }: Checked, where: string): string[] {
  if (verdict === 'false')
    return [
      `Look out: ${where} is not true: "${line(text)}". ` +
        [...new Set(claims.filter((c) => c.verdict === 'false').map((c) => end(c.because)))].join(' ') +
        (corrected === undefined ? '' : ` Correct: "${line(corrected)}"`),
    ]
  // A number is where people make mistakes. Other words that CapViz cannot check are an opinion.
  const open = verdict === 'unknown' && /\d/.test(text.replace(/\b(?:19|20)\d\d\b/g, ''))
  return open ? [`Not checked: ${where}. Compare its numbers with the text here.`] : []
}

/** Check a sentence with the data of a picture. */
export const truthIn = (text: string, scene: Scene, where: string) =>
  truthOf(checkHeadline(text, scene), where)

/** Check a sentence that belongs to some pictures together. One picture that says the same is enough. */
export function checkedByAll(text: string, scenes: readonly Scene[], where: string): string[] {
  const all = scenes.map((s) => checkHeadline(text, s))
  if (all.some((c) => c.verdict === 'true')) return []
  const best = all.find((c) => c.verdict === 'false') ?? all[0]
  return best ? truthOf(best, where) : []
}
