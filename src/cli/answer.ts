import { ask, suggest } from '../answer/ask.js'
import { pictureOf, partOf as partFor } from '../answer/deck-scene.js'
import type { Drawn } from '../answer/deck-scene.js'
import { deckBytes } from '../answer/deck.js'
import { repeats } from '../answer/deck-same.js'
import { marksOf } from '../answer/filter.js'
import { deckPage } from '../answer/page.js'
import type { Answer, Asked, DeckSlide, Headline, Look, Proof, SavedDeck } from '../answer/types.js'
import { draw, toSvg } from '../capviz.js'
import type { Atlas } from '../capviz.js'
import type { Input } from './args.js'
import { kindOf, settings } from './draw.js'
import { open, save, sizeOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, host, line, listed, number, run } from './kit.js'
import type { Result } from './kit.js'
import { pictures } from './png.js'
import { levelOf, readAs } from './shape.js'
import { styleOf } from './style.js'
import type { Style } from './style.js'
import { truthIn } from './truth.js'

/** The first rows of a proof, one on each line, with the names of the columns above them. */
export function rowLines({ columns, rows, more = 0 }: Proof, most: number): string[] {
  if (!rows.length) return []
  const shown = rows.slice(0, most)
  const left = rows.length - shown.length + more
  // A column without a value in these rows says nothing.
  const used = columns.map((_, i) => i).filter((i) => shown.some((r) => (r.values[i] ?? '') !== ''))
  const cell = (v: unknown) => (v === undefined || v === '' ? '-' : typeof v === 'number' ? number(v) : v)
  return [
    `Rows${used.length ? ` (${used.map((i) => line(columns[i])).join(' | ')})` : ''}:`,
    ...shown.map((r) =>
      line(`- ${r.name}${used.length ? ': ' + used.map((i) => cell(r.values[i])).join(' | ') : ''}`),
    ),
    ...(left ? [`- and ${number(left)} more`] : []),
  ]
}

/** What else the picture says. A sentence that says the same in other words is left out. */
function others(first: Headline, { scene, headlines }: Drawn, most = 3): Headline[] {
  const out: Headline[] = []
  for (const h of headlines)
    if (h !== first && out.length < most && ![first, ...out].some((s) => repeats(s, h, scene.atlas)))
      out.push(h)
  return out
}

/** The part of the model that the question or the user opened. */
export const lookOf = (a: Look, atlas: Atlas): Look => {
  const { view, params, encode, detail, where } = a
  return { view, params, encode, detail, where, focus: a.focus ?? atlas.options.focus }
}

/** The picture with its headline as the title. It shows the same level as the picture that gave the headline. */
function poster(
  atlas: Atlas,
  look: Look,
  { scene, found }: Drawn,
  title: string,
  { input, style }: { input: Input; style: Style },
) {
  const part = partFor(atlas, look)
  return draw(part, look.view, {
    theme: style.theme,
    fonts: 'atlas',
    frame: 'poster',
    title,
    params: look.params,
    encode: look.encode,
    detail: scene.atlas.options.level ?? 'all',
    width: input.number('width'),
    height: input.number('height'),
    ...(found && { over: marksOf(found.ids, part) }),
  })
}

interface Made {
  path: string
  bytes: number
  /** What a page has in it. */
  holds?: string
  text?: string
}
async function make(
  source: Source,
  slide: DeckSlide,
  drawn: Drawn,
  question: string,
  { input, style, kind, out }: { input: Input; style: Style; kind: string; out: string },
): Promise<Made> {
  const { atlas } = source
  const deck: SavedDeck = { version: 1, title: question, slides: [slide] }
  if (kind === 'pptx') {
    const { theme, template } = style
    const bytes = await deckBytes(deck, atlas, { cover: false, summary: false, theme, template })
    return save(out, bytes, source)
  }
  if (kind === 'html') {
    const { html, holds } = deckPage(host(), atlas, deck, { theme: style.theme })
    return { ...save(out, html, source), holds: holds.says }
  }
  const scene = poster(atlas, slide, drawn, slide.headline, { input, style })
  const svg = toSvg(scene, { css: host().fonts })
  if (out === '-') return { path: '-', bytes: svg.length, text: svg }
  if (kind === 'svg') return save(out, svg, source)
  const { width, height } = scene
  const [png] = await pictures([{ svg, width, height }], 2)
  return save(out, png, source)
}

/** The questions that this data can answer, for a person who does not know what to ask. */
function questions({ atlas, words }: Source, what: string): Result {
  const list = [...suggest(atlas)]
  return {
    text: [
      what,
      ...list.flatMap((s) => [`- ${line(s.question)} (${s.view})`, `  - Says: ${line(s.headline.text)}`]),
    ].join('\n'),
    data: {
      questions: list.map(({ question, view, headline }) => ({ question, view, headline: headline.text })),
    },
    next: list.slice(0, 1).map((s) => run('answer', ...words, line(s.question))),
  }
}

/** The views that fit the words better than the answer, but have no data. */
const waiting = (asked: Asked, best: Answer) =>
  // A view without its data has a very low score, and this is its score with the data.
  asked.answers.filter((a) => !a.ready && a.score * 1000 > best.score)

export async function answer(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const question = input.args.slice(1).join(' ').trim()
  if (!question) return questions(source, 'Give a question between quotation marks. This data can answer:')
  const { kind, out } = kindOf(input, 'answer')
  const style = await styleOf(input, kind)

  const asked = ask(question, atlas, { limit: 8 })
  const best = asked.answers.find((a) => a.ready)
  if (!best) {
    const closed = asked.answers.map((a) => `- ${a.view}: ${a.missing.map((m) => m.hint).join(' ')}`)
    if (closed.length)
      throw new Fail(
        'missing-data',
        [`The views for this question need more data.`, ...closed].join('\n'),
        [run('views', ...words)],
        exits.data,
      )
    const { text, data, next } = questions(
      source,
      `CapViz found no view for "${line(question)}". Use other words, or ask one of these:`,
    )
    return { text, data: { question, ...data }, next, exit: exits.no }
  }
  const look = lookOf(best, atlas)
  const drawn = pictureOf(atlas, look, style)
  const { scene, found, headlines } = drawn
  // A mark for the one capability of the question is no answer, and a filter is one.
  const one = asked.where === undefined && found?.ids.length === 1
  const first = headlines[one ? 1 : 0] ??
    headlines[0] ?? { text: scene.view.question, nodes: [], proof: { how: '', columns: [], rows: [] } }
  const own = input.text('title')
  const slide: DeckSlide = {
    id: best.view,
    ...look,
    headline: own ?? first.text,
    ...(own === undefined ? {} : { own: true }),
    ...(headlines.indexOf(first) > 0 && { nth: headlines.indexOf(first) }),
  }
  const file =
    out === undefined || kind === undefined
      ? undefined
      : await make(source, slide, drawn, question, { input, style, kind, out })
  if (file?.text !== undefined) return { text: file.text, data: {} }

  // A list tells its rows in full, and another proof only the most important ones.
  const list = found !== undefined && first === headlines[0]
  const proof = list ? found.proof : first.proof
  // The first sentence about a list is the answer again.
  const how = list ? proof.how.replace(/^.*? fits? this filter: .*?\.(?= |$)/, '').trim() : proof.how
  const most = input.number('limit') ?? (list ? 15 : 5)
  const also = others(first, drawn)
  const findings = also.length || levelOf(scene) ? [] : scene.findings.slice(1, 3).map((f) => f.text)
  const next = asked.answers.filter((a) => a.ready && a !== best).slice(0, 2)
  const closed = waiting(asked, best)
  const more = next.map((a) => ({
    ...a,
    says: pictureOf(atlas, { ...lookOf(a, atlas), where: undefined }).headlines[0]?.text,
  }))
  const part = best.focus === undefined ? undefined : atlas.full.find(best.focus)
  // The names and the times. The answer names its columns itself.
  const about = asked.about.filter((x) =>
    x.kind === 'data' ? x.id === undefined : x.id === undefined || x.id !== best.focus,
  )
  return {
    text: [
      `# ${line(question)}`,
      ...readAs(source),
      ...(asked.unknown
        ? [
            `Look out: not in the model, and not known to CapViz: ${asked.unknown.map(line).join(', ')}. The answer is not about it.`,
          ]
        : []),
      ...closed.map(
        (a) =>
          `Look out: ${a.view} (${a.question}) fits better, but needs more data. ${a.missing.map((m) => m.hint).join(' ')}`,
      ),
      ...(part ? [`This is about ${line(part.name)} alone, because the question names it.`] : []),
      ...(about.length ? [`In the question: ${about.map((x) => line(x.text)).join('; ')}.`] : []),
      `Answer: ${line(first.text)}`,
      ...(how ? [`Where it comes from: ${line(how)}`] : []),
      ...rowLines(proof, most),
      ...(own === undefined ? [] : truthIn(own, scene, 'your title')),
      ...(also.length || findings.length
        ? [
            'The data also says:',
            ...[...also.map((h) => h.text), ...findings].map((t) => `- ${line(t).replace(/\.$/, '')}`),
          ]
        : []),
      ...best.doubts.map((d) => `Doubt: ${d}.`),
      `Picture: ${best.view} (${best.question})${levelOf(scene) ? ` at ${levelOf(scene)}` : ''}.` +
        (best.not ? ` It does not show: ${best.not}` : ''),
      ...(asked.together
        ? [`No view shows all parts of the question. Together, ${listed(asked.together)} do.`]
        : []),
      ...(more.length
        ? [
            'Other views:',
            ...more.map((a) => `- ${a.view}: ${a.question}${a.says ? ` Says: ${line(a.says)}` : ''}`),
          ]
        : []),
      ...style.notes.map((n) => `Look out: ${n}`),
      ...(file
        ? [
            `Wrote ${file.path} (${sizeOf(file.bytes)}) with ${own === undefined ? 'the answer' : 'your title'} as the title. Your own words: --title "HEADLINE"`,
          ]
        : []),
      ...(file?.holds
        ? [`${file.holds} The page works without a network. Send it only to people who can see the data.`]
        : []),
    ].join('\n'),
    data: {
      question,
      ...look,
      view: best.view,
      headline: own ?? first.text,
      ...(own !== undefined && { data: first.text }),
      proof: { ...proof, rows: proof.rows.slice(0, input.number('limit') ?? proof.rows.length) },
      also: also.map((h) => h.text),
      doubts: best.doubts,
      ...(asked.about.length && { about: asked.about }),
      ...(asked.unknown && { unknown: asked.unknown }),
      ...(found && { count: found.ids.length, of: found.of }),
      settings: settings(scene),
      others: more.map(({ view, question, says }) => ({ view, question, says })),
      ...(file && { file: { path: file.path, bytes: file.bytes } }),
    },
    next: file
      ? []
      : [
          run('answer', ...words, question, '--out', 'answer.pptx'),
          run('deck', ...words, '--about', question, '--out', 'board.pptx'),
        ],
  }
}
