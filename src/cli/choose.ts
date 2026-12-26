import { draw, families, overview, views as allViews } from '../capviz.js'
import type { Atlas, Encoding, Family, Support, View } from '../capviz.js'
import { ask as answer, topicsOf } from '../answer/ask.js'
import { headlines } from '../answer/headline.js'
import type { Answer } from '../answer/types.js'
import type { Input } from './args.js'
import { open } from './files.js'
import { Fail, host, line, listed, meant, near, plain, quote, run, self } from './kit.js'
import type { Result } from './kit.js'
import { doubts, readAs, uses, waiting } from './shape.js'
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

/** The views for a question in the words of a person, without a model, for the search in the help. */
export const answers = (question: string) =>
  answer(question, undefined, { limit: allViews.length }).answers.map((a) => ({
    view: viewFor(a.view),
    score: a.score,
  }))

/** The commands that answer a question with numbers. A picture is not always the best answer. */
const numbers: readonly {
  idea: string
  commands: readonly (readonly [words: string[], what: string])[]
}[] = [
  {
    idea: 'fail',
    commands: [
      [['rank'], 'which single failure is the worst'],
      [['simulate', '--fail', 'NAME', '--hours', '8'], 'what stops when this fails, and until when'],
    ],
  },
  { idea: 'need', commands: [[['rank'], 'what most of the others need']] },
  {
    idea: 'change',
    commands: [[['compare', 'NEWER-FILE'], 'what is different in a second version']],
  },
]

const size = { width: 1200, height: 800 }

/** What a view says about the data, and the reasons to look at it with care. */
export function told(atlas: Atlas, s: Support, encode?: Encoding) {
  const view = viewFor(s.view)
  const { findings } = draw(atlas, view, { ...size, encode })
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

/** The settings of an answer as options of `draw`. */
const optionsFor = (a: Answer) => [
  ...Object.entries(a.params ?? {}).flatMap(([k, v]) => ['--set', `${k}=${v}`]),
  ...Object.entries(a.encode ?? {}).flatMap(([k, v]) => ['--by', `${k}=${[v].flat().join(',')}`]),
  ...(a.detail === undefined ? [] : ['--level', String(a.detail)]),
]

/** The best views for a question in the words of the user, with a model or without one. */
async function ask(input: Input, question: string): Promise<Result> {
  const family = familyOf(input)
  const source = input.args.length ? await open(input) : undefined
  const asked = answer(question, source?.atlas, { family, limit: input.number('limit') ?? 5 })
  const { ideas, roles } = topicsOf(question, source?.atlas)
  const list = asked.answers.map((a) => {
    const says = () => {
      const { focus, params, encode, detail } = a
      const scene = draw(source!.atlas, viewFor(a.view), { ...size, focus, params, encode, detail })
      return headlines(scene)[0]?.text ?? scene.findings[0]?.text
    }
    return { ...a, says: source && a.ready ? says() : undefined }
  })
  const first = list.find((a) => a.ready)
  const together = asked.together?.flatMap((id) => list.find((a) => a.view === id && a.ready) ?? []) ?? []
  const chosen = together.length > 1 ? together : first ? [first] : []
  const part = chosen[0]?.focus
  const words = [...(source?.words ?? ['FILE']), ...(part === undefined ? [] : ['--focus', part])]
  const holds = source ? [...source.atlas.measures.values(), ...source.atlas.sets.values()] : []
  const has = (role: string) => holds.some((x) => x.role === role)
  const orders: Record<string, readonly [sort: string, what: string]> = {
    gap: ['-gap', 'the largest gaps to the target'],
    cost: ['-cost', 'the most expensive ones'],
    maturity: ['maturity', 'the lowest ones'],
  }
  const order =
    roles.includes('target') && has('target') && has('maturity')
      ? orders.gap
      : (['cost', 'maturity'] as const).filter((r) => roles.includes(r) && has(r)).map((r) => orders[r])[0]
  const query = (what: string, ...more: string[]) => ({ command: run('query', ...words, ...more), what })
  const links = !source || source.atlas.written.length > 0
  const named = asked.about.find((x) => x.kind === 'capability' || x.kind === 'part' || x.kind === 'item')
  const commands = [
    ...numbers
      .filter((n) => ideas.has(n.idea) && (links || n.commands[0][0][0] !== 'rank'))
      .flatMap((n) =>
        n.commands.map(([[name, ...more], what]) => ({
          command: [self(), name, ...words.map(quote), ...more]
            .join(' ')
            // The question can tell what stops.
            .replace('NAME', named?.id === undefined ? 'NAME' : quote(named.id)),
          what,
        })),
      ),
    ...(asked.where === undefined ? [] : [query('these capabilities as a list', '--where', asked.where)]),
    ...(order && asked.where === undefined
      ? [
          ...(roles.includes('units') && has('units')
            ? [query('the numbers of each owner', '--by', 'owners')]
            : []),
          query(order[1], '--sort', order[0], '--limit', '10'),
        ]
      : []),
  ]
  const partName = asked.about.find((x) => x.id === part)?.text
  const others = asked.about.filter((x) => x.id === undefined || x.id !== part)
  return {
    text: list.length
      ? [
          ...(source ? readAs(source) : []),
          ...(part === undefined
            ? []
            : [
                `The question names ${line(partName)}, so this is about that part alone (--focus ${quote(part)}).`,
              ]),
          ...(others.length ? [`In the question: ${others.map((x) => line(x.text)).join('; ')}.`] : []),
          ...(asked.unknown
            ? [`Not in the model, and not known to CapViz: ${asked.unknown.map(line).join(', ')}.`]
            : []),
          ...(commands.length
            ? ['With numbers and names:', ...commands.map((c) => `- ${c.command}: ${c.what}`)]
            : []),
          `Views for "${question}", the nearest first. This compares words, so check that the question of the view is yours:`,
          ...(together.length > 1
            ? [
                `No view shows all parts of the question. Together, ${listed(chosen.map((a) => a.view))} do. Next has them on one page.`,
              ]
            : []),
          ...list.flatMap((a) => [
            `- ${a.view}: ${a.question}`,
            ...(a.says ? [`  - Says: ${line(a.says)}`] : []),
            ...(a.doubts.length ? [`  - Doubt: ${a.doubts.join('; ')}.`] : []),
            ...(a.ready ? [] : [`  - Needs more data: ${a.missing.map((m) => m.hint).join(' ')}`]),
            ...(a.not ? [`  - Does not show: ${a.not}`] : []),
          ]),
        ].join('\n')
      : `0 views for "${question}". Try other words, or look at all questions.`,
    data: {
      question,
      ...(asked.about.length && { about: asked.about }),
      ...(asked.unknown && { unknown: asked.unknown }),
      ...(asked.where !== undefined && { where: asked.where }),
      ...(commands.length && { commands }),
      views: list.map(
        ({ view, question, ready, says, doubts, missing, not, params, encode, focus, detail, where }) => ({
          view,
          question,
          ...(source && { ready }),
          ...(source && ready && { says, doubts }),
          ...(!ready && { missing: missing.map((m) => m.hint) }),
          ...(params && { params }),
          ...(encode && { encode }),
          ...(focus !== undefined && { focus }),
          ...(detail !== undefined && { detail }),
          ...(where !== undefined && { where }),
          not,
        }),
      ),
    },
    next: chosen.length
      ? [
          run(
            'draw',
            ...words,
            '--view',
            chosen.map((a) => a.view).join(','),
            ...chosen.flatMap(optionsFor),
            '--out',
            `${chosen[0].view}.html`,
          ),
        ]
      : [run('views'), run('help', 'choose')],
  }
}

export async function views(input: Input): Promise<Result> {
  const question = input.text('ask')
  if (question !== undefined) return ask(input, question)
  if (!input.args.length) return questions(input)
  const source = await open(input)
  const { atlas, words } = source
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
    ...readAs(source),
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
      ...(first ? [run('draw', ...words, '--view', first.view, '--out', `${first.view}.html`)] : []),
    ],
  }
}
