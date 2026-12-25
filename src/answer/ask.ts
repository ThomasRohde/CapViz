import type { Atlas } from '../model/atlas.js'
import { support } from '../views/view.js'
import type { Family } from '../views/view.js'
import { views } from '../views/index.js'
import { doubts } from './doubts.js'
import type { Asked, Suggestion } from './types.js'

export interface AskOptions {
  /** The most answers. The default is 5. */
  limit?: number
  family?: Family
}

/** Find the views that answer a question in the words of a person. Without a model, it looks at the words only. */
export function ask(question: string, atlas?: Atlas, options: AskOptions = {}): Asked {
  // For now: a simple comparison of words.
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u)
  const answers = views
    .filter((v) => !options.family || v.family === options.family)
    .map((v) => {
      const s = atlas && support(atlas, v)
      const own = `${v.question} ${v.title}`.toLowerCase().split(/[^\p{L}\p{N}]+/u)
      return {
        view: v.id,
        question: v.question,
        family: v.family,
        score: words.filter((w) => w.length > 3 && own.includes(w)).length,
        ready: s?.ready ?? true,
        missing: s?.missing ?? [],
        doubts: s?.ready ? doubts(atlas!, v, s) : [],
      }
    })
    .filter((a) => a.score > 0)
    .sort((a, b) => Number(b.ready) - Number(a.ready) || b.score - a.score)
  return { question, about: [], answers: answers.slice(0, options.limit ?? 5) }
}

/** Questions that this model can answer now, each with its answer. The most useful ones come first. */
export function* suggest(_atlas: Atlas): Generator<Suggestion> {}
