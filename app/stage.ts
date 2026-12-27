import type { Atlas, Scene } from '@trohde/capviz'
import type { Look } from '@trohde/capviz/answers'
import type { Work } from './work.js'

type Library = typeof import('@trohde/capviz/answers')
let library: Promise<Library> | undefined
let loaded: Library | undefined
/** The part of the library with the questions, the headlines and the decks. It loads when a person needs it. */
export const answers = (): Promise<Library> =>
  (library ??= import('@trohde/capviz/answers').then((l) => (loaded = l)))
/** The same part of the library, when it is there already. */
export const answersNow = (): Library | undefined => loaded

/** What one part of the page can order from another part. The deck gives `deck`: make a deck about these words. */
export const orders: { deck?: (about: string) => void } = {}

/** The page has one large thing at a time. */
export type Room = 'view' | 'editor' | 'deck'

/** What the question, the headline and the deck can see and do. `main.ts` makes the only one. */
export interface Stage {
  /** The model with its edits, its store and its undo. */
  readonly work: Work
  /** All of the model, also when a part of it is open. */
  readonly atlas: Atlas
  /** The drawing on the screen. It is null when the view needs more data. */
  readonly scene: Scene | null
  readonly dark: boolean
  /** The ids of the views that have their data. */
  readonly ready: readonly string[]
  /**
   * All of the picture on the screen: the view, its settings, the opened part, the marks, the level that is really
   * drawn, and the capability that the view follows. A slide, a file and a page from this look show the same thing.
   */
  readonly look: Look
  /** The level that the person chose. `null`: the view takes the level that fits. */
  readonly level: number | null
  /** Open a picture. It is a step for the Back button. */
  show(look: Look): void
  /** Mark the capabilities that a filter finds, or none. The other parts of the picture stay. */
  mark(where: string | null): void
  /** The map with only the capabilities of the filter, or the complete map with marks. */
  alone(on: boolean): void
  highlight(ids: string[] | null): void
  select(id: string | null): void
  /** Before one part of the page opens, all others close. */
  enter(room: Room): void
  /** Hear which part opens. Each other part closes itself. */
  entered(f: (room: Room) => void): void
  /** Hear another filter, before the picture has its marks. Its line above the picture takes a part of the height. */
  marked(f: () => void): void
  /** Hear each drawing. It comes often, for example during a movement of a slider. */
  on(f: () => void): void
}

/**
 * A look with all that its picture chose by itself: the level, and the capability of a view that follows the selection.
 * Without these two, another size of the picture shows another level, and a slide is about another capability.
 */
export function completed(look: Look, { atlas, view, values }: Scene): Look {
  const subject = view.follows && values[view.follows]
  return {
    ...look,
    ...(subject && { params: { ...look.params, [view.follows!]: subject } }),
    detail: atlas.options.level ?? 'all',
  }
}
