import type { AtlasOptions, Detail, Encoding, ModelInput } from '@trohde/capviz'
import type { Asked, Found, Suggestion } from '@trohde/capviz/answers'

type Base = typeof import('@trohde/capviz')
type Library = typeof import('@trohde/capviz/answers')

/** A question of the page. A new one ends the work on the one before it. Without a question, it wants ideas. */
export interface Wish {
  turn: number
  question?: string
  /** The size of the picture on the screen, so that an answer has the same level as the view that it opens. */
  size: { width: number; height: number }
  dark: boolean
}
/** What a filter finds, without its long list. */
export type Short = Pick<Found, 'filter' | 'of' | 'unknown' | 'help'> & { count: number }
/** The parts of a reply. They come one after the other, because each picture takes some time. */
export type Reply = { turn: number } &
  /** `deck`: the person wants a deck, and this is its question. */
  (| { kind: 'asked'; asked: Asked; list?: Short; deck?: string }
    | { kind: 'idea'; at: number; idea: Suggestion }
    | { kind: 'headline'; at: number; text: string }
    | { kind: 'picture'; at: number; svg: string; ground: string }
    | { kind: 'done' }
  )
export type Message = { model: ModelInput; options?: AtlasOptions } | Wish

interface Setting {
  view: string
  params?: Readonly<Record<string, string | number>>
  encode?: Encoding
  focus?: string
  detail?: Detail
  where?: string
}

/** How many questions a person gets who did not ask one yet. */
export const ideas = 6

/**
 * Finds the views for a question, and draws them. It works in small steps. In a worker, the page stays quick while
 * it draws a large model.
 */
export class Thinker {
  private atlas: ReturnType<Base['createAtlas']> | undefined
  private model: ModelInput | undefined
  private options: AtlasOptions | undefined
  private work: Iterator<unknown> | undefined
  private busy = false
  /** The ideas for this model. A person comes back to them many times. */
  private known: Suggestion[] = []
  private more: Iterator<Suggestion> | undefined

  constructor(
    private readonly base: Base,
    private readonly library: Library,
    private readonly say: (reply: Reply) => void,
  ) {}

  hear(message: Message) {
    if ('model' in message) {
      this.model = message.model
      this.options = message.options
      this.atlas = undefined
      this.known = []
      this.more = undefined
      this.work = undefined
      return
    }
    this.work = message.question ? this.answers(message, message.question) : this.offers(message)
    if (!this.busy) this.next()
  }

  private next() {
    this.busy = true
    setTimeout(() => {
      const { work } = this
      let done: boolean | undefined
      try {
        done = !work || work.next().done
      } catch (error) {
        // One bad question must not end all the next ones.
        console.error(error)
        done = true
      }
      // A new question can come between two steps.
      if (done && work === this.work) this.busy = false
      else this.next()
    })
  }

  private get all() {
    return (this.atlas ??= this.base.createAtlas(this.model!, this.options))
  }

  private *answers({ turn, size, dark }: Wish, question: string): Generator {
    const atlas = this.all
    const { ask, filterOf, find, questionIn } = this.library
    const asked = ask(question, atlas)
    let list: Short | undefined
    if (asked.where) {
      const { filter, of, unknown, help, ids } = find(filterOf(asked.where, atlas), atlas)
      list = { filter, of, unknown, help, count: ids.length }
    }
    const deck = /\b(decks?|slides|presentations?|powerpoint)\b/i.test(question) ? questionIn(question) : ''
    this.say({ turn, kind: 'asked', asked, list, ...(deck && deck !== question && { deck }) })
    yield
    for (const [at, answer] of asked.answers.entries())
      if (answer.ready) {
        this.picture(turn, at, answer, size, dark, true)
        yield
      }
    this.say({ turn, kind: 'done' })
  }

  private *offers({ turn, size, dark }: Wish): Generator {
    const atlas = this.all
    this.more ??= this.library.suggest(atlas)
    for (let at = 0; at < ideas; at++) {
      if (!this.known[at]) {
        const { value, done } = this.more.next()
        if (done) break
        this.known.push(value)
      }
      this.say({ turn, kind: 'idea', at, idea: this.known[at] })
      yield
    }
    this.say({ turn, kind: 'done' })
    for (const [at, idea] of this.known.entries()) {
      this.picture(turn, at, idea, size, dark, false)
      yield
    }
  }

  private picture(
    turn: number,
    at: number,
    { view, params, encode, focus, detail, where }: Setting,
    size: Wish['size'],
    dark: boolean,
    headline: boolean,
  ) {
    const { headlines, marksFor } = this.library
    const atlas = this.all
    try {
      const scene = this.base.draw(atlas, this.base.viewOf(view), {
        ...size,
        theme: dark ? 'dark' : 'light',
        fonts: 'atlas',
        params,
        encode,
        focus,
        detail,
        over: marksFor({ where }, atlas),
      })
      if (headline) this.say({ turn, kind: 'headline', at, text: headlines(scene)[0]?.text ?? '' })
      this.say({ turn, kind: 'picture', at, svg: this.base.toSvg(scene), ground: scene.ground })
    } catch {
      // Without its picture, an answer still has the question of its view.
      if (headline) this.say({ turn, kind: 'headline', at, text: '' })
    }
  }
}

/** The library of this page. A worker does not know the short names of an import map. */
export async function load(): Promise<[Base, Library]> {
  const at = (file: string) => new URL('../lib/' + file, import.meta.url).href
  return [(await import(at('capviz.js'))) as Base, (await import(at('answers.js'))) as Library]
}

if (!('document' in globalThis)) {
  const waiting: Message[] = []
  let thinker: Thinker | undefined
  addEventListener('message', ({ data }: MessageEvent<Message>) => {
    if (thinker) thinker.hear(data)
    else waiting.push(data)
  })
  void load().then(([base, library]) => {
    thinker = new Thinker(base, library, (reply) => postMessage(reply))
    // The page can write a question before the library is here. Only the last one counts.
    for (const m of waiting) thinker.hear(m)
  })
}
