import type { Atlas } from '../model/atlas.js'
import type { PptxOptions } from '../office/pptx.js'
import type { Purpose, SavedDeck, SlideReview } from './types.js'

/** The reasons to make a deck. Each one has its own order of slides. */
export const purposes: readonly Purpose[] = []

export interface PlanOptions {
  /** The id of a purpose, or a question in the words of a person. */
  about: string
  /** The most slides with a view. The default is 6. */
  slides?: number
  /** Only one part of the model. */
  focus?: string
}

/** Make a deck: the views that answer the question in a good order, each with a true headline. */
export function planDeck(atlas: Atlas, _options: PlanOptions): SavedDeck {
  return { version: 1, title: atlas.name, slides: [] }
}

/** Look at a deck again after the data changed. */
export function reviewDeck(_deck: SavedDeck, _atlas: Atlas): SlideReview[] {
  return []
}

export interface AnswerDeckOptions extends Omit<PptxOptions, 'cover'> {
  cover?: boolean
  /** One slide after the cover with all headlines. The default is true for three slides or more. */
  summary?: boolean
}

/** The deck as a PowerPoint file. */
export async function deckBytes(
  _deck: SavedDeck,
  _atlas: Atlas,
  _options: AnswerDeckOptions = {},
): Promise<Uint8Array> {
  throw new Error('Not made yet')
}
