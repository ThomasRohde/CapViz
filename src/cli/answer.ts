import { ask, notUsed, questionIn, suggest, topicsOf } from '../answer/ask.js'
import { careOf, pictureOf, partOf as partFor } from '../answer/deck-scene.js'
import type { Drawn } from '../answer/deck-scene.js'
import { isOnly, onlyScene } from '../answer/only.js'
import { deckBytes } from '../answer/deck.js'
import { namesBehind, repeats } from '../answer/deck-same.js'
import { marksFor } from '../answer/marks.js'
import { deckPage } from '../answer/page.js'
import { allRows, usualRows } from '../answer/tell.js'
import type {
  Answer,
  Asked,
  DeckSlide,
  Fact,
  Found,
  Headline,
  Look,
  Proof,
  SavedDeck,
} from '../answer/types.js'
import { draw, toSvg } from '../capviz.js'
import type { Atlas } from '../capviz.js'
import { viewOf } from '../views/index.js'
import type { Input } from './args.js'
import { kindOf, settings } from './draw.js'
import { open, save, sizeOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, host, line, listed, near, number, run, some } from './kit.js'
import type { Result } from './kit.js'
import { pictures } from './png.js'
import { levelOf, readAs } from './shape.js'
import { styleOf } from './style.js'
import type { Style } from './style.js'
import { truthIn } from './truth.js'

/** A mean of 2.52 and one of 2.49 are different, so a small number keeps two decimals. */
const exact = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 1 })

/** The first rows of a proof, one on each line, with the names of the columns above them. */
export function rowLines({ columns, rows, more = 0 }: Proof, most: number): string[] {
  if (!rows.length) return []
  const shown = rows.slice(0, most)
  const left = rows.length - shown.length + more
  // A column without a value in these rows says nothing.
  const used = columns.map((_, i) => i).filter((i) => shown.some((r) => (r.values[i] ?? '') !== ''))
  const cell = (v: unknown) => (v === undefined || v === '' ? '-' : typeof v === 'number' ? exact(v) : v)
  return [
    `Rows${used.length ? ` (${used.map((i) => line(columns[i])).join(' | ')})` : ''}:`,
    ...shown.map((r) =>
      line(`- ${r.name}${used.length ? ': ' + used.map((i) => cell(r.values[i])).join(' | ') : ''}`),
    ),
    ...(left ? [`- and ${number(left)} more. For all: --limit ${rows.length + more}`] : []),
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
  const { view, params, encode, detail, where, asked } = a
  return { view, params, encode, detail, where, asked, focus: a.focus ?? atlas.options.focus }
}

/** The picture with its headline as the title. It shows the same level as the picture that gave the headline. */
function poster(
  atlas: Atlas,
  look: Look,
  { scene }: Drawn,
  title: string,
  { input, style }: { input: Input; style: Style },
) {
  const part = partFor(atlas, look)
  const few = pictureOf(atlas, look).found
  const paint = (options: NonNullable<Parameters<typeof draw>[2]>) =>
    few && isOnly(look, few) ? onlyScene(part, few, options) : draw(part, look.view, options)
  return paint({
    theme: style.theme,
    fonts: 'atlas',
    frame: 'poster',
    title,
    params: look.params,
    encode: look.encode,
    detail: scene.atlas.options.level ?? 'all',
    width: input.number('width'),
    height: input.number('height'),
    over: marksFor(look, part),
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

/** A label inside a sentence. `AI` and `FTE` keep their capital letters. */
const low = (label: string) =>
  /^\p{Lu}\p{Lu}/u.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)

/** The sum of an amount, and where most of them are. A list has these facts in place of those of the picture. */
function listFacts({ ids }: Found, part: Atlas): string[] {
  const nodes = ids.flatMap((id) => part.find(id) ?? [])
  if (nodes.length < 2) return []
  const facts = [...part.measures.values()]
    .filter((m) => (m.role === 'cost' || m.role === 'people') && m.aggregate === 'sum')
    .flatMap((m) => {
      const values = nodes.flatMap((n) => part.number(m, n) ?? [])
      const all = part.leaves.reduce((sum, n) => sum + (part.number(m, n) ?? 0), 0)
      const own = values.reduce((a, b) => a + b, 0)
      if (!(all > 0) || own < 0 || !values.length) return []
      const share = (own / all) * 100
      const says = share > 0 && share < 1 ? 'less than 1%' : `${Math.round(share)}%`
      const without = nodes.length - values.length
      return [
        `Together they have ${number(own)}${m.unit ? ' ' + m.unit : ''} of ${low(m.label)}, ${says} of the total` +
          (without ? `. ${number(without)} of them ${without === 1 ? 'has' : 'have'} no value` : ''),
      ]
    })
  const by = part.domains.map((d) => ({ d, n: nodes.filter((x) => x.domain === d).length }))
  const most = Math.max(...by.map((x) => x.n))
  const top = by.filter((x) => x.n === most)
  return part.domains.length > 1 && top.length === 1 && most > 1
    ? [...facts, `${top[0].d.name} has the most of them: ${number(most)} of ${number(nodes.length)}`]
    : facts
}

/** The sentences about a thing that is not in the model. An answer about another thing would be wrong. */
export function lostName(asked: Asked, source: Source): Fail | undefined {
  const name = asked.answers
    .find((a) => a.ready)
    ?.doubts.map((d) => /^no name in the model has "(.+)"/.exec(d)?.[1])
    .find(Boolean)
  if (name === undefined) return undefined
  const { atlas, words } = source
  const items = [...atlas.sets.values()].flatMap((s) => (s.role === 'systems' ? s.items : []))
  const all = [...atlas.nodes, ...items].map((n) => n.name)
  const close = near(name, all)
  return new Fail(
    'no-name',
    `The model has no name "${name}", so CapViz cannot answer this question.` +
      (close.length ? ` Did you mean ${listed(close, 'or')}?` : '') +
      (items.length ? ` The systems in the model: ${some(items.map((i) => i.name))}.` : ''),
    [run('find', ...words, name)],
    exits.data,
  )
}

/** The views that fit the words better than the answer, but have no data. */
const waiting = (asked: Asked, best: Answer) =>
  // A view without its data has a very low score, and this is its score with the data.
  asked.answers.filter((a) => !a.ready && a.score * 1000 > best.score)

/** Is the question about data that the model does not have at all, such as the maturity? */
const lacks = (question: string, atlas: Atlas) => {
  const has = new Set<string | undefined>([
    ...[...atlas.measures.values()].filter((m) => m.coverage > 0).map((m) => m.role),
    ...[...atlas.sets.values()].map((s) => s.role),
    ...(atlas.written.length ? ['links'] : []),
  ])
  return topicsOf(question, atlas).roles.some((role) => !has.has(role))
}

/** The picture of a fact, in the form of an answer. */
function pictured({ look }: Fact): Answer {
  const { question, family } = viewOf(look.view)
  return { ...look, question, family, score: 1, ready: true, missing: [], doubts: [] }
}

/** The proof with all its rows, when a person wants more than the usual ones. */
const complete = (proof: Proof, most = 0): Proof => {
  if (most <= proof.rows.length || !proof.more) return proof
  const { more: _, ...rest } = proof
  return { ...rest, rows: allRows(proof) }
}
/** The first rows, and how many are left. */
const cut = (proof: Proof, most: number): Proof => {
  const rows = proof.rows.slice(0, most)
  const more = proof.rows.length - rows.length + (proof.more ?? 0)
  return { ...proof, rows, ...(more && { more }) }
}

export async function answer(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const question = questionIn(input.args.slice(1).join(' '))
  if (!question) return questions(source, 'Give a question between quotation marks. This data can answer:')
  const { kind, out } = kindOf(input, 'answer')
  const style = await styleOf(input, kind)

  const asked = ask(question, atlas, { limit: 8 })
  const nearest = asked.answers.find((a) => a.ready)
  // Without its data, another view would answer another question.
  const near = nearest && waiting(asked, nearest).length && lacks(question, atlas) ? undefined : nearest
  const { fact } = asked
  const lost = fact ? undefined : lostName(asked, source)
  if (lost) throw lost
  const most = input.number('limit')
  const best = fact ? pictured(fact) : near
  if (!best) {
    const closed = asked.answers
      .filter((a) => !a.ready)
      .slice(0, 3)
      .map((a) => `- ${a.view}: ${a.missing.map((m) => m.hint).join(' ')}`)
    if (closed.length)
      throw new Fail(
        'missing-data',
        [`The views for this question need more data.`, ...closed].join('\n'),
        [run('views', ...words)],
        exits.data,
      )
    const { text, data, next } = questions(
      source,
      `${asked.lacks ? asked.lacks + ' ' : ''}CapViz found no view for "${line(question)}". Use other words, or ask one of these:`,
    )
    return { text, data: { question, ...data }, next, exit: exits.no }
  }
  const look = lookOf(best, atlas)
  const drawn = pictureOf(atlas, look, style)
  const { scene, found, headlines } = drawn
  // A mark for what the question names is no answer, and a filter is one. Atlas shows the same sentence first.
  const one = !fact && asked.where === undefined && found !== undefined
  const first = headlines[one ? 1 : 0] ??
    headlines[0] ?? { text: scene.view.question, nodes: [], proof: { how: '', columns: [], rows: [] } }
  // A picture answers the question of its view, and that can be only near to this question.
  const unused = fact || asked.where || asked.lacks ? undefined : notUsed(question, first, look, atlas)
  const own = input.text('title')
  const names = namesBehind(first, scene.atlas)
  const slide: DeckSlide = {
    id: best.view,
    ...look,
    headline: own ?? first.text,
    // Without a sentence that is true, the question is the title.
    ...(own === undefined && headlines.length ? {} : { own: true }),
    ...(headlines.indexOf(first) > 0 && { nth: headlines.indexOf(first) }),
    ...(names && own === undefined && { names }),
  }
  const file =
    out === undefined || kind === undefined
      ? undefined
      : await make(source, slide, drawn, question, { input, style, kind, out })
  if (file?.text !== undefined) return { text: file.text, data: {} }

  // A list tells its rows in full, and another proof only the most important ones.
  const list = !fact && found !== undefined && first === headlines[0]
  const proof = list ? found.proof : complete(first.proof, most)
  // The first sentence about a list is the answer again.
  const how = list ? proof.how.replace(/^.*? fits? this filter: .*?\.(?= |$)/, '').trim() : proof.how
  const other = others(first, drawn).map((h) => h.text)
  const also = (list ? listFacts(found, partFor(atlas, look)) : other).map(line)
  const next = asked.answers.filter((a) => a.ready && a !== best).slice(0, 2)
  const closed = fact ? [] : waiting(asked, best)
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
      ...(asked.lacks ? [`${asked.lacks} What follows is only near to it.`] : []),
      ...readAs(source),
      ...(asked.unknown
        ? [
            `Look out: not in the model, and not known to CapViz: ${asked.unknown.map(line).join(', ')}. The answer is not about it.`,
          ]
        : []),
      ...(asked.rest
        ? [`Look out: this answers only the first part. Not answered: “${line(asked.rest)}” Ask it alone.`]
        : []),
      ...closed.map(
        (a) =>
          `Look out: ${a.view} (${a.question}) fits better, but needs more data. ${a.missing.map((m) => m.hint).join(' ')}`,
      ),
      ...(part && !fact ? [`This is about ${line(part.name)} alone, because the question names it.`] : []),
      ...(about.length ? [`In the question: ${about.map((x) => line(x.text)).join('; ')}.`] : []),
      headlines.length
        ? `${asked.lacks || unused ? 'Near to the question' : 'Answer'}: ${line(first.text)}`
        : `Answer: no clear one. This data has nothing that stands out in this picture.`,
      ...(unused && !asked.unknown?.some((w) => unused.includes(w) || w.includes(unused))
        ? [`Look out: this is not about “${line(unused)}” of your question.`]
        : []),
      ...(how ? [`Where it comes from: ${line(how)}`] : []),
      ...rowLines(proof, most ?? (list ? 15 : 5)),
      ...(own === undefined ? [] : truthIn(own, scene, 'your title')),
      ...(also.length ? ['The data also says:', ...also.map((t) => `- ${t}`)] : []),
      ...best.doubts.map((d) => `Doubt: ${d}.`),
      `Picture: ${best.view} (${best.question})${levelOf(scene) ? ` at ${levelOf(scene)}` : ''}.` +
        (best.not ? ` It does not show: ${/^.*?[.!?](?= |$)/.exec(best.not)?.[0] ?? best.not}` : ''),
      ...(asked.together && !list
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
            `Wrote ${file.path} (${sizeOf(file.bytes)}) with ${own !== undefined ? 'your title' : headlines.length ? 'the answer' : 'the question'} as the title. Your own words: --title "HEADLINE"`,
          ]
        : []),
      ...(kind === 'pptx'
        ? [careOf(atlas, slide, style)].flatMap((c) => (c ? [`Look out: ${c.says}`] : []))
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
      proof: cut(proof, most ?? (list ? proof.rows.length : usualRows)),
      also,
      doubts: best.doubts,
      ...(asked.about.length && { about: asked.about }),
      ...(fact && { fact: { ...fact, proof: cut(proof, most ?? usualRows) } }),
      ...(asked.lacks && { lacks: asked.lacks }),
      ...(asked.unknown && { unknown: asked.unknown }),
      ...(unused && { unused }),
      ...(asked.rest && { rest: asked.rest }),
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
