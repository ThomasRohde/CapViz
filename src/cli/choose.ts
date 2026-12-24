import { draw, families, overview, views as allViews } from '../capviz.js'
import type { Atlas, Family, Support, View } from '../capviz.js'
import type { Input } from './args.js'
import { open } from './files.js'
import { Fail, host, line, listed, meant, near, plain, run } from './kit.js'
import type { Result } from './kit.js'
import { doubts, uses, waiting } from './shape.js'
import { partOf, together } from './together.js'

/** What the notes say about one view. `tools/cli.mjs` takes them from the texts of the website. */
interface Note {
  text: string
  /** The words that people use for this question. */
  find: string[]
  /** What the view does not show. */
  not?: string
}
export const notes = (): Record<string, Note> => JSON.parse(host().texts['notes.json'])

/** The view with this id or this title. */
export function viewFor(word: string): View {
  const p = plain(word)
  const view = allViews.find((v) => plain(v.id) === p || plain(v.title) === p)
  if (view) return view
  const all = [...allViews.map((v) => v.id), ...allViews.map((v) => v.title)]
  const ids = near(word, all).map((s) => allViews.find((v) => v.id === s || v.title === s)!.id)
  throw new Fail(
    'unknown-view',
    `No view has the id ${word}.${ids.length ? ` Did you mean ${listed([...new Set(ids)], 'or')}?` : ''}`,
    [run('views', '--ask', word), run('views')],
  )
}

const small = new Set(
  'a an and are as at by do does for from how i if in is it its me my of on or our that the their this to us we what when where which who will with you your'.split(
    ' ',
  ),
)
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !small.has(w))
/** The start of a word, so that `spending` finds `spend`. */
const stem = (w: string) => (w.length > 4 ? w.replace(/(ings?|ies|ed|es|s|y)$/, '') : w)

/** The views that answer a question in the words of a person, the best one first. */
export function answers(question: string): { view: View; score: number }[] {
  const asked = new Set(wordsOf(question).map(stem))
  const all = notes()
  const phrases = allViews.map((v) => (all[v.id]?.find ?? []).map((f) => new Set(wordsOf(f).map(stem))))
  // A word that stands in the notes of many views says less.
  const weight = (w: string) => 1 / (1 + phrases.filter((list) => list.some((f) => f.has(w))).length)
  return allViews
    .map((view, i) => {
      let score = 0
      for (const f of phrases[i]) {
        const hit = [...f].filter((w) => asked.has(w))
        const part = hit.reduce((a, w) => a + weight(w), 0)
        score += part * (hit.length === f.size ? 3 * f.size : hit.length / f.size)
      }
      const own = new Set(wordsOf(`${view.question} ${view.title}`).map(stem))
      for (const w of asked) if (own.has(w)) score += 4 * weight(w)
      return { view, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
}

const size = { width: 1200, height: 800 }

/** What a view says about the data, and the reasons to look at it with care. */
export function told(atlas: Atlas, s: Support) {
  const view = viewFor(s.view)
  const { findings } = draw(atlas, view, size)
  return {
    view: view.id,
    question: view.question,
    family: view.family,
    uses: Object.fromEntries(uses(atlas, s.encoding)),
    says: findings[0]?.text,
    doubts: doubts(atlas, view, s),
  }
}

function familyOf(input: Input): Family | undefined {
  const word = input.text('family')
  if (word === undefined) return undefined
  if (Object.hasOwn(families, word)) return word as Family
  throw new Fail('unknown-family', `There is no family ${word}.${meant(word, Object.keys(families), 9)}`)
}

/** The questions alone, without a model. */
function questions(input: Input): Result {
  const family = familyOf(input)
  const list = allViews.filter((v) => !family || v.family === family)
  const some = Object.entries(families).filter(([id]) => list.some((v) => v.family === id))
  return {
    text: [
      `${list.length} views. Each one answers one question.`,
      ...some.flatMap(([id, title]) => [
        '',
        `## ${title} (${id})`,
        ...list.filter((v) => v.family === id).map((v) => `- ${v.id}: ${v.question}`),
      ]),
    ].join('\n'),
    data: { views: list.map(({ id, title, question, family }) => ({ id, title, question, family })) },
    next: [run('views', 'FILE'), run('views', '--ask', 'your question'), run('help', 'iris')],
  }
}

/** The best views for a question in the words of the user, with a model or without one. */
async function ask(input: Input, question: string): Promise<Result> {
  const family = familyOf(input)
  const source = input.args.length ? await open(input) : undefined
  const support = new Map(source && overview(source.atlas).map((s) => [s.view, s]))
  const list = answers(question)
    .filter(({ view }) => !family || view.family === family)
    .slice(0, input.number('limit') ?? 5)
  const all = notes()
  const found = list.map(({ view }) => {
    const s = support.get(view.id)
    return {
      view: view.id,
      question: view.question,
      ...(s && { ready: s.ready }),
      ...(s?.ready && { says: told(source!.atlas, s).says, doubts: doubts(source!.atlas, view, s) }),
      ...(s && !s.ready && { missing: s.missing.map((m) => m.hint) }),
      not: all[view.id]?.not,
    }
  })
  // A view that fits this data comes before one with a doubt, and a view without its data comes last.
  const cost = (f: (typeof found)[number]) => (f.ready === false ? 2 : f.doubts?.length ? 1 : 0)
  found.sort((a, b) => cost(a) - cost(b))
  const words = source?.words ?? ['FILE']
  const first = found.find((f) => f.ready !== false)
  return {
    text: found.length
      ? [
          `The nearest views for "${question}":`,
          ...found.flatMap((f) => [
            `- ${f.view}: ${f.question}`,
            ...(f.says ? [`  - Says: ${line(f.says)}`] : []),
            ...(f.doubts?.length ? [`  - Doubt: ${f.doubts.join('; ')}.`] : []),
            ...(f.missing ? [`  - Needs more data: ${f.missing.join(' ')}`] : []),
            ...(f.not ? [`  - Does not show: ${f.not}`] : []),
          ]),
          'This compares words only. Read the notes of a view before you recommend it.',
        ].join('\n')
      : `0 views for "${question}". Try other words, or look at all questions.`,
    data: { question, views: found },
    next: first
      ? [run('help', first.view), run('draw', ...words, '--view', first.view)]
      : [run('views'), run('help', 'choose')],
  }
}

export async function views(input: Input): Promise<Result> {
  const question = input.text('ask')
  if (question !== undefined) return ask(input, question)
  if (!input.args.length) return questions(input)
  const { atlas, words } = await open(input)
  const family = familyOf(input)
  const all = overview(atlas)
  const inFamily = (s: Support) => !family || viewFor(s.view).family === family
  const filled = all.filter((s) => s.ready && inFamily(s))
  const tell = (s: Support) => told(atlas, s)
  const part = partOf(filled, tell)
  if (part) return part
  // A small model is ready before a second program starts.
  const ready = atlas.nodes.length < 60 ? filled.map(tell) : await together(input, filled, tell)
  const closed = all.filter((s) => !s.ready && inFamily(s))
  const more = waiting(atlas, closed)
  const text = [
    `# ${line(atlas.name)}: ${ready.length} of ${ready.length + closed.length} views have their data`,
    'Says is the first fact that the view tells. Doubt is a reason not to use it here.',
  ]
  for (const [id, title] of Object.entries(families)) {
    const mine = ready.filter((r) => r.family === id)
    if (!mine.length) continue
    text.push('', `## ${title}`)
    for (const r of mine) {
      const used = [...new Set(Object.values(r.uses))]
      text.push(`- ${r.view}: ${r.question}${used.length ? ` Uses ${listed(used)}.` : ''}`)
      if (r.says) text.push(`  - Says: ${line(r.says)}`)
      if (r.doubts.length) text.push(`  - Doubt: ${r.doubts.join('; ')}.`)
    }
  }
  if (more.length)
    text.push('', '## What more data opens', ...more.map((m) => `- With ${m.data}: ${m.views.join(', ')}`))
  const first = ready.find((r) => !r.doubts.length && r.view !== 'map') ?? ready[0]
  return {
    text: text.join('\n'),
    data: { name: atlas.name, ready, waiting: more },
    next: [
      run('views', ...words, '--ask', 'the question of the user'),
      ...(first ? [run('draw', ...words, '--view', first.view)] : []),
      run('help', 'choose'),
    ],
  }
}
