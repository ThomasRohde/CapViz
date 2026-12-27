import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { careOf, pictureOf } from '../answer/deck-scene.js'
import type { Drawn } from '../answer/deck-scene.js'
import { named } from '../answer/deck-plan.js'
import { ask, questionIn } from '../answer/ask.js'
import {
  deckAnswer,
  deckBytes,
  planDeck,
  purposes,
  purposesFor,
  refreshDeck,
  reviewDeckSteps,
} from '../answer/deck.js'
import { difference, modelOf, otherModel } from '../answer/deck-same.js'
import { deckPage } from '../answer/page.js'
import type { DeckSlide, Headline, SavedDeck, SlideReview } from '../answer/types.js'
import { views as allViews } from '../capviz.js'
import type { Atlas } from '../capviz.js'
import { lostName } from './answer.js'
import type { Input } from './args.js'
import { kindOf } from './draw.js'
import { free, open, save, sizeOf } from './files.js'
import { Fail, exits, host, line, listed, many, number, run } from './kit.js'
import type { Result } from './kit.js'
import { readAs } from './shape.js'
import { styleOf } from './style.js'
import type { Style } from './style.js'
import { truthOf } from './truth.js'

/** The reasons to make a deck, when the user gives none. With a model, only those that its data can answer. */
function reasons(words: readonly string[], atlas?: Atlas): Result {
  const list = atlas ? purposesFor(atlas) : purposes
  const file = words.length ? words : ['FILE']
  return {
    text: [
      'A deck needs a question: --about "Where should we invest?" It can be any question, or the id of one of these:',
      ...list.map((p) => `- ${p.id}: ${p.title} ${p.about}`),
    ].join('\n'),
    data: { purposes: list },
    next: [run('deck', ...file, '--about', list[0].id, '--out', 'board.pptx')],
  }
}

/** The file of `--save`. The line below the title has the name of the model, and new data can have another name. */
type DeckFile = SavedDeck & { model?: string; names?: readonly string[] }

const deckFile = (deck: SavedDeck, atlas: Atlas): DeckFile => {
  const { name: model, names } = modelOf(atlas)
  return { ...deck, model, names }
}

/** A deck from an earlier `--save`, and what the user must know when the data is of another organisation. */
function saved(path: string, atlas: Atlas, style: Style): { deck: SavedDeck; notes: string[] } {
  const { name } = atlas.full
  const wrong = (why: string) =>
    new Fail('wrong-deck', `${path} is not a deck of CapViz: ${why}. Make one with --save`, [], exits.data)
  let deck: DeckFile
  try {
    deck = JSON.parse(readFileSync(path, 'utf8')) as DeckFile
  } catch (error) {
    throw wrong((error as Error).message)
  }
  if (deck?.version !== 1 || !Array.isArray(deck.slides)) throw wrong('it has no version 1 and no slides')
  for (const [i, s] of deck.slides.entries()) {
    if (!allViews.some((v) => v.id === s?.view)) throw wrong(`slide ${i + 1} has no view that exists`)
    if (typeof s.headline !== 'string') throw wrong(`slide ${i + 1} has no headline`)
  }
  const { version, subtitle, model, names } = deck
  const renamed = (text: string) => (model ? text.replace(model, () => name) : text)
  const [, about] = subtitle && model ? subtitle.split(model + ': ') : []
  const old: SavedDeck = {
    version,
    title: renamed(String(deck.title ?? '')),
    ...(subtitle && { subtitle: about ? named(name, about) : renamed(subtitle) }),
    ...(typeof deck.about === 'string' && { about: deck.about }),
    slides: deck.slides.map((s) => ({ ...s, id: s.id || s.view })),
  }
  const known = Array.isArray(names) ? { name: model ?? '', names: names.map(String) } : undefined
  const gone = known && otherModel(known, atlas)
  if (!gone) return { deck: old, notes: [] }
  const { slides, left } = withoutClaims(old, atlas, style)
  return {
    deck: { ...old, slides },
    notes: [
      `this deck was made for a different model${model ? `, ${line(model)}` : ''}. ` +
        `${number(gone)} of its ${many(known.names.length, 'capability', 'capabilities')} at the first two levels ` +
        `${gone === 1 ? 'is' : 'are'} not in ${line(name)}`,
      ...(left.length
        ? [
            `the deck does not have these words of a person, because CapViz cannot prove them with this data: ` +
              left.map((l) => `${l.id} "${line(l.text)}"`).join('; '),
          ]
        : []),
    ],
  }
}

/** The slides without the words of a person that this data does not prove. A speaker note is about the old data too. */
function withoutClaims(deck: SavedDeck, atlas: Atlas, style: Style) {
  const steps = reviewDeckSteps(deck, atlas, style)
  const left: { id: string; text: string }[] = []
  const slides = deck.slides.map(({ notes: _, ...slide }): DeckSlide => {
    const { checked, texts } = steps.next().value as SlideReview
    const { own, said, texts: mine, ...rest } = slide
    const good = mine?.filter((_, i) => texts?.[i]?.verdict === 'true')
    mine?.forEach((text) => good!.includes(text) || left.push({ id: slide.id, text }))
    const kept = { ...rest, ...(good?.length && { texts: good }) }
    if (!own) return kept
    if (checked.verdict === 'true') return { ...kept, own }
    left.push({ id: slide.id, text: slide.headline })
    return { ...kept, headline: said ?? slide.headline }
  })
  return { slides, left }
}

/** The words of the user for some slides, such as `--headline relief="Weak work costs us a third"`. */
function wordsFor(input: Input, option: string, slides: readonly DeckSlide[]) {
  const out = new Map<string, string[]>()
  for (const text of input.list(option)) {
    const [, id = '', words] = /^([\w-]+)\s*=\s*(.*)$/s.exec(text) ?? []
    const slide = slides.find((s) => s.id === id.toLowerCase())
    if (!slide)
      throw new Fail(
        'wrong-value',
        `--${option} needs a slide, such as --${option} ${slides[0].id}="SENTENCE". ` +
          (id ? `The deck has no slide ${id}. ` : '') +
          `Its slides: ${slides.map((s) => s.id).join(', ')}.`,
        [run('help', 'deck')],
      )
    out.set(slide.id, [...(out.get(slide.id) ?? []), words])
  }
  return out
}

/** The deck with the title, the headlines and the sentences of the user. */
function withWords(deck: SavedDeck, input: Input): SavedDeck {
  const headlines = wordsFor(input, 'headline', deck.slides)
  const texts = wordsFor(input, 'text', deck.slides)
  return {
    ...deck,
    title: input.text('title') ?? deck.title,
    slides: deck.slides.map((slide) => {
      const headline = headlines.get(slide.id)?.at(-1)
      const own = texts.get(slide.id)
      const { nth: _, said: __, names: ___, ...rest } = slide
      return {
        ...(headline === undefined ? slide : { ...rest, headline, own: true }),
        ...(own && { texts: own }),
      }
    }),
  }
}

/** The proof of a headline in one line: how CapViz made it, and the first rows. */
function proofLine({ how, columns, rows, more = 0 }: Headline['proof']): string {
  const shown = rows.slice(0, 3).map((r) => {
    const values = r.values.slice(0, 2).flatMap((v) => (v === undefined || v === '' ? [] : [v]))
    const said = values.map((v) => (typeof v === 'number' ? number(v) : line(v)))
    return line(r.name) + (said.length ? ` (${said.join(', ')})` : '')
  })
  const left = rows.length - shown.length + more
  const names = columns.slice(0, 2).map(line).join(', ')
  return (
    line(how) +
    (shown.length
      ? ` First rows${names ? ` (${names})` : ''}: ${shown.join('; ')}${left ? `, and ${number(left)} more` : ''}.`
      : '')
  )
}

interface Shown {
  slide: DeckSlide
  review: SlideReview
  /** What the headline says now, and what it said before. For words of the user, what CapViz said before. */
  headline: string
  was?: string
  changed?: string
  drawn?: Drawn
}
/** One slide in words, so that nobody has to look at the picture to know what it says. */
function slideLines({ slide, review, headline, was, changed, drawn }: Shown, at: number): string[] {
  const view = `${slide.id}${slide.id === slide.view ? '' : `, view ${slide.view}`}`
  if (review.state === 'gone')
    return [
      `-. ${view}: NOT IN THE DECK. ${line(review.because ?? '')}`,
      `   - Before: ${line(slide.headline)}`,
    ]
  const from = drawn!.headlines.find((h) => h.text === headline) ?? review.now
  return [
    `${at}. ${view}: ${line(headline)}${slide.own ? ' (your words)' : ''}`,
    ...(was === undefined
      ? []
      : [`   - Before${slide.own ? ', with your words, CapViz said' : ''}: ${line(was)}`]),
    ...(changed ? [`   - Changed: ${line(changed)}`] : []),
    ...(from
      ? [`   - Proof${from.text === headline ? '' : ` of "${line(from.text)}"`}: ${proofLine(from.proof)}`]
      : []),
    ...(slide.own ? truthOf(review.checked, 'your headline') : []).map((l) => '   - ' + l),
    ...(review.texts ?? []).flatMap((c) => truthOf(c, 'your sentence')).map((l) => '   - ' + l),
    ...(slide.notes?.startsWith('Look at this picture with care')
      ? [`   - Doubt: ${line(slide.notes)}`]
      : []),
  ]
}

/** Look at each slide with the data of now, with the size and the colours that the file will have. */
function reviewed(
  deck: SavedDeck,
  atlas: Atlas,
  style: Style,
  old: boolean,
): { deck: SavedDeck; shown: Shown[] } {
  const steps = reviewDeckSteps(deck, atlas, style)
  const reviews = deck.slides.map(() => steps.next().value as SlideReview)
  const now = refreshDeck(deck, atlas, reviews)
  return {
    deck: now,
    shown: now.slides.map((slide, i) => {
      const { headline } = slide
      const review = reviews[i]
      const drawn = review.state === 'gone' ? undefined : pictureOf(atlas, slide, style)
      const before = deck.slides[i]
      const was = before.own ? before.said : before.headline
      const is = before.own ? review.now?.text : headline
      const moved = old && drawn !== undefined && was !== undefined && is !== undefined && was !== is
      return {
        slide,
        review,
        headline,
        ...(moved && {
          was,
          changed: before.own ? difference(was, is, drawn.scene.atlas) : review.because,
        }),
        // The headline is the same, and other names stand behind it.
        ...(old && review.state === 'same' && review.because && { changed: review.because }),
        ...(drawn && { drawn }),
      }
    }),
  }
}

async function make(
  deck: SavedDeck,
  atlas: Atlas,
  { theme, template }: Style,
  kind: string,
): Promise<{ data: string | Uint8Array; about: string[] }> {
  if (kind === 'html') {
    const { html, holds, left } = deckPage(host(), atlas, deck, { theme })
    return {
      data: html,
      about: [
        ...left.map((l) => `Look out: the page does not have ${l.id}. ${l.because}`),
        holds.says,
        'The page works without a network. Send it only to people who can see the data.',
      ],
    }
  }
  return {
    data: await deckBytes(deck, atlas, { theme, template }),
    about: [
      `It has a cover${deck.slides.length > 2 ? ', the answer on one page' : ''} and the slides above. Each one has its headline, the picture with parts that you can edit, sentences at the side, and speaker notes with the proof.`,
    ],
  }
}

export async function deck(input: Input): Promise<Result> {
  const [file, ...rest] = input.args
  const from = input.text('from')
  const about = questionIn(input.text('about') ?? rest.join(' ')) || undefined
  if (file === undefined) return reasons([])
  if (about === undefined && from === undefined) return reasons([file], (await open(input)).atlas)
  if (about !== undefined && from !== undefined)
    throw new Fail(
      'wrong-value',
      'Give --about for a new deck, or --from for a deck that you have, not both',
    )
  if (from !== undefined && input.on('slides'))
    throw new Fail('wrong-value', '--slides is for a new deck. A deck from a file keeps its slides')
  const { kind, out } = kindOf(input, 'deck', ['pptx', 'html'])
  const keep = input.text('save')
  if (keep !== undefined && extname(keep).toLowerCase() !== '.json')
    throw new Fail('wrong-value', `--save needs a file name that ends in .json, and not ${keep}`)
  const source = await open(input)
  const { atlas, words } = source
  const reads = [...words, ...[input.text('template') ?? [], input.text('theme') ?? []].flat()]
  if (out !== undefined) free(out, reads)
  if (keep !== undefined) free(keep, reads, '--save')
  const style = await styleOf(input, kind)
  const { focus } = atlas.options
  const lost = about === undefined ? undefined : lostName(ask(about, atlas), source)
  if (lost) throw lost
  const last = from === undefined ? undefined : saved(from, atlas, style)
  const old = last?.deck
  const plan: SavedDeck = old
    ? { ...old, slides: old.slides.map((s) => ({ ...s, ...(focus !== undefined && { focus }) })) }
    : planDeck(atlas, {
        about: about!,
        slides: input.number('slides'),
        focus,
        ...(style.template && { paper: style }),
      })
  const { deck: made, shown } = reviewed(withWords(plan, input), atlas, style, old !== undefined)
  const left = shown.filter((s) => s.review.state !== 'gone')
  if (!left.length)
    throw new Fail(
      'empty-deck',
      `This model has the data for no slide of the deck. ${shown[0]?.review.because ?? 'The deck has no slides.'}`,
      [run('views', ...words)],
      exits.data,
    )
  const files: { path: string; bytes: number }[] = []
  const done: string[] = []
  if (out !== undefined && kind !== undefined) {
    const { data, about } = await make(made, atlas, style, kind)
    const file = save(out, data, source)
    files.push(file)
    done.push(`Wrote ${file.path} (${sizeOf(file.bytes)}).`, ...about)
  }
  if (keep !== undefined) {
    const file = save(keep, JSON.stringify(deckFile(made, atlas), null, 2) + '\n', source)
    files.push(file)
    done.push(
      `Wrote ${file.path}. With new data: ${run('deck', 'NEWFILE', '--from', keep, '--out', out ?? 'board.pptx')}`,
    )
  }
  let at = 0
  const count = (state: SlideReview['state']) => shown.filter((s) => s.review.state === state).length
  const changed = shown.filter((s) => s.was !== undefined)
  const wrong = shown
    .flatMap(({ slide, review }) => [...(slide.own ? [review.checked] : []), ...(review.texts ?? [])])
    .filter((c) => c.verdict === 'false').length
  /** The slides whose own words can have the numbers of last month. */
  const look = changed.filter((s) => s.slide.own || s.review.old).length
  const [first] = left
  const answer = deckAnswer(made, atlas, style)
  return {
    text: [
      `# ${line(made.title)}`,
      ...(made.subtitle ? [line(made.subtitle)] : []),
      ...(answer ? [`The answer: ${line(answer)}`] : []),
      ...readAs(source),
      ...(last?.notes ?? []).map((n) => `Look out: ${n}.`),
      ...(old
        ? [
            `With the new data, ${listed([
              `${many(changed.length, 'headline')} changed` +
                (look
                  ? ` (${look} of them with your own words: look at ${look === 1 ? 'it' : 'them'})`
                  : ''),
              ...(wrong
                ? [`${many(wrong, 'sentence')} of a person ${wrong === 1 ? 'is' : 'are'} not true now`]
                : []),
              ...(count('gone')
                ? [`${many(count('gone'), 'slide')} ${count('gone') === 1 ? 'has' : 'have'} no data`]
                : []),
            ])}.`,
          ]
        : []),
      'The slides, in their order:',
      ...shown.flatMap((s) => slideLines(s, s.review.state === 'gone' ? 0 : ++at)),
      ...style.notes.map((n) => `Look out: ${n}`),
      // CapViz chose the level of a new deck for these slides. A deck from a file can have another template.
      ...(old && kind === 'pptx'
        ? left.flatMap(
            ({ slide }) => careOf(atlas, slide, style)?.says.replace(/^/, `Look out: ${slide.id}. `) ?? [],
          )
        : []),
      ...done,
      `To change it, add: --headline ${first.slide.id}="YOUR WORDS" (CapViz checks them), --title "COVER", --name "THE ORGANISATION", --slides N, --theme traffic, --template company.pptx.`,
    ].join('\n'),
    data: {
      title: made.title,
      subtitle: made.subtitle,
      ...(answer && { answer }),
      slides: shown.map(({ slide, review, headline, was, drawn }) => ({
        ...slide,
        state: review.state,
        ...(was !== undefined && { was }),
        ...(review.because && { because: review.because }),
        ...(slide.own && { verdict: review.checked.verdict, corrected: review.checked.corrected }),
        proof: (drawn?.headlines.find((h) => h.text === headline) ?? review.now)?.proof,
      })),
      files,
    },
    next: files.length
      ? []
      : [
          run(
            'deck',
            ...words,
            ...(from === undefined ? ['--about', about!] : ['--from', from]),
            ...['headline', 'text'].flatMap((k) => input.list(k).flatMap((v) => ['--' + k, v])),
            ...['title', 'slides', 'theme', 'template'].flatMap((k) => {
              const v = input.text(k)
              return v === undefined ? [] : ['--' + k, v]
            }),
            '--out',
            'board.pptx',
          ),
        ],
  }
}
