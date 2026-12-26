import { draw, families, overview, views as allViews } from '../capviz.js'
import type { Atlas, Encoding, Family, Support, View } from '../capviz.js'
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

const small = new Set(
  'a an and are as at board by capability capabilities do each does for from how i if in is it its me most my of on or our that the their this to us we what when where which who will with you your'.split(
    ' ',
  ),
)
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !small.has(w))
/** The start of a word, so that `spending` finds `spend`. */
const stem = (w: string) =>
  w.length > 4 ? w.replace(/(ings?|ies|ed|es|e|s|y)$/, '') : w.replace(/^(\w\w[^s])s$/, '$1')

/** Words for the data that a question is about. A question often has two parts, such as money and quality. */
const about: Readonly<Record<string, string>> = {
  cost: 'cost spend spent money expensive budget cheap pay price invest euro dollar',
  maturity:
    'good bad weak strong mature maturity well poor poorly quality performance score rating skilled',
  target: 'target gap goal ambition',
  importance: 'important importance strategic strategy matter priority critical',
  units: 'owner own team responsible responsibility department',
  systems: 'system application app software tool platform',
  people: 'staff people employee fte headcount',
  links: 'depend depends dependency need needs connection relation rely',
}
/** What a view shows only on request: the map writes the owners, and the territory map shows the maturity. */
const onRequest: readonly { view: string; role: string; channel: string; word: string }[] = [
  { view: 'map', role: 'units', channel: 'list', word: 'owners' },
  { view: 'territory', role: 'maturity', channel: 'color', word: 'maturity' },
]
/** Does the view show this part of a question? */
const covers = (view: View, role: string) =>
  view.channels.some((c) => (role === 'links' ? c.kind === 'links' : c.roles?.[0] === role)) ||
  onRequest.some((r) => r.view === view.id && r.role === role)
const asks = (view: View, role: string) => onRequest.some((r) => r.view === view.id && r.role === role)
const rolesIn = (asked: ReadonlySet<string>) =>
  Object.entries(about)
    .filter(([, words]) => words.split(' ').some((w) => asked.has(stem(w))))
    .map(([role]) => role)

/** The commands that answer a question with numbers. A picture is not always the best answer. */
const numbers: readonly {
  words: string
  commands: readonly (readonly [words: string[], what: string])[]
}[] = [
  {
    words:
      'fail failure stop outage down break breaks crash danger dangerous worry worried offline unavailable disaster',
    commands: [
      [['rank'], 'which single failure is the worst'],
      [['simulate', '--fail', 'NAME', '--hours', '8'], 'what stops when this fails, and until when'],
    ],
  },
  {
    words: 'depend depends dependency dependencies need needs rely',
    commands: [[['rank'], 'what most of the others need']],
  },
  {
    words: 'changed difference',
    commands: [[['compare', 'NEWER-FILE'], 'what is different in a second version']],
  },
]

/**
 * The views that answer a question in the words of a person, the best one first. `alone` is the score without
 * the other parts of the question.
 */
export function answers(question: string): { view: View; score: number; alone: number }[] {
  const asked = new Set(wordsOf(question).map(stem))
  const roles = rolesIn(asked)
  const all = notes()
  const phrases = allViews.map((v) => (all[v.id]?.find ?? []).map((f) => new Set(wordsOf(f).map(stem))))
  // A word that stands in the notes of many views says less.
  const weight = (w: string) => 1 / (1 + phrases.filter((list) => list.some((f) => f.has(w))).length)
  // `What do we do` has only small words, so a phrase of the notes also counts as it is.
  const said = (text: string) =>
    ` ${text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()} `
  const full = said(question)
  return allViews
    .map((view, i) => {
      let score = 0
      for (const f of phrases[i]) {
        const hit = [...f].filter((w) => asked.has(w))
        const part = hit.reduce((a, w) => a + weight(w), 0)
        score += part * (hit.length === f.size ? 3 * f.size : hit.length / f.size)
      }
      if (all[view.id]?.find.some((f) => f.includes(' ') && full.includes(said(f)))) score += 6
      const own = new Set(wordsOf(`${view.question} ${view.title}`).map(stem))
      for (const w of asked) if (own.has(w)) score += 4 * weight(w)
      // A view that shows one half of the question comes after a view that shows both.
      // A part that needs an option counts a little less.
      const shown = roles.reduce((a, r) => a + (asks(view, r) ? 0.7 : covers(view, r) ? 1 : 0), 0)
      const alone = score
      if (roles.length > 1) score = (score + 2 * shown) * (shown / roles.length) ** 2
      return { view, score, alone }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
}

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

/** The one domain or group that a question names. What it needs from other parts is a question about the full model. */
function partIn(question: string, atlas: Atlas) {
  if (atlas.options.focus !== undefined) return undefined
  const words = wordsOf(question).map(stem)
  if (
    rolesIn(new Set(words)).includes('links') ||
    numbers[0].words.split(' ').some((w) => words.includes(stem(w)))
  )
    return undefined
  const asked = plain(question)
  const named = atlas.nodes.filter(
    (n) => n.children.length && !n.implicit && n.name.length > 5 && asked.includes(plain(n.name)),
  )
  // A group can have the name of its domain. The domain is the first one.
  const top = named.filter(
    (n) => !named.some((m) => m !== n && plain(m.name).includes(plain(n.name)) && m.depth <= n.depth),
  )
  return top.length === 1 ? top[0] : undefined
}

/** The best views for a question in the words of the user, with a model or without one. */
async function ask(input: Input, question: string): Promise<Result> {
  const family = familyOf(input)
  const whole = input.args.length ? await open(input) : undefined
  const part = whole && partIn(question, whole.atlas)
  const source =
    whole && part ? await open({ ...input, text: (k) => (k === 'focus' ? part.id : input.text(k)) }) : whole
  const support = new Map(source && overview(source.atlas).map((s) => [s.view, s]))
  // `Risk` in the name of the domain says nothing about the view.
  const names = new Set(part && wordsOf(part.name).map(stem))
  const topic = question
    .split(/\s+/)
    .filter((w) => !names.size || !wordsOf(w).some((x) => names.has(stem(x))))
    .join(' ')
  const asked = new Set(wordsOf(topic).map(stem))
  const roles = rolesIn(asked)
  const every = answers(topic).filter(({ view }) => !family || view.family === family)
  const list = every.slice(0, input.number('limit') ?? 5)
  const isReady = (view: View) => support.get(view.id)?.ready ?? true
  // One view for each part of the question, when no view shows all parts.
  const parts: View[] = []
  if (roles.length > 1 && !list.some(({ view }) => isReady(view) && roles.every((r) => covers(view, r)))) {
    let open = roles
    while (open.length) {
      const best = every
        .filter(({ view }) => isReady(view) && !parts.includes(view))
        .map((x) => ({ ...x, new: open.filter((r) => covers(x.view, r)).length }))
        .sort((a, b) => b.new - a.new || b.alone - a.alone)[0]
      if (!best?.new) break
      parts.push(best.view)
      open = open.filter((r) => !covers(best.view, r))
    }
    for (const view of [...parts].reverse()) {
      const at = list.findIndex((x) => x.view === view)
      if (at >= 0) list.splice(at, 1)
      list.unshift({ view, score: Infinity, alone: Infinity })
    }
    list.length = Math.min(list.length, Math.max(parts.length, input.number('limit') ?? 5))
  }
  // The parts of the question that a view shows only on request, when the model has the data.
  const holds = [...(source?.atlas.measures.values() ?? []), ...(source?.atlas.sets.values() ?? [])]
  const extras = onRequest.flatMap((r) => {
    const id = roles.includes(r.role) ? holds.find((x) => x.role === r.role)?.id : undefined
    return id === undefined ? [] : [{ ...r, id }]
  })
  const encode = (view: View) =>
    Object.fromEntries(extras.filter((r) => r.view === view.id).map((r) => [r.channel, r.id]))
  const all = notes()
  const found = list.map(({ view }) => {
    const s = support.get(view.id)
    return {
      view: view.id,
      question: view.question,
      ...(s && { ready: s.ready }),
      ...(s?.ready && {
        says: told(source!.atlas, s, encode(view)).says,
        doubts: doubts(source!.atlas, view, s),
      }),
      ...(s && !s.ready && { missing: s.missing.map((m) => m.hint) }),
      not: all[view.id]?.not,
    }
  })
  // A view that fits this data comes before one with a doubt, and a view without its data comes last.
  const cost = (f: (typeof found)[number]) => (f.ready === false ? 2 : f.doubts?.length ? 1 : 0)
  found.sort((a, b) => cost(a) - cost(b))
  const words = source?.words ?? ['FILE']
  const first = found.find((f) => f.ready !== false)
  const chosen = parts.length > 1 ? parts.map((v) => v.id) : first ? [first.view] : []
  const by = extras
    .filter((r) => chosen.includes(r.view))
    .flatMap((r) => ['--by', `${r.channel}=${r.word}`])
  const links = !source || source.atlas.written.length > 0
  const has = (role: string) => holds.some((x) => x.role === role)
  const lists: Record<string, readonly [sort: string, what: string]> = {
    gap: ['-gap', 'the largest gaps to the target'],
    cost: ['-cost', 'the most expensive ones'],
    maturity: ['maturity', 'the lowest ones'],
  }
  const order =
    roles.includes('target') && has('target') && has('maturity')
      ? lists.gap
      : (['cost', 'maturity'] as const).filter((r) => roles.includes(r) && has(r)).map((r) => lists[r])[0]
  const sums = order
    ? [
        ...(roles.includes('units') && has('units')
          ? [{ command: run('query', ...words, '--by', 'owners'), what: 'the numbers of each owner' }]
          : []),
        { command: run('query', ...words, '--sort', order[0], '--limit', '10'), what: order[1] },
      ]
    : []
  const counted = numbers
    .filter(
      (n) =>
        n.words.split(' ').some((w) => asked.has(stem(w))) && (links || n.commands[0][0][0] !== 'rank'),
    )
    .flatMap((n) =>
      n.commands.map(([[name, ...more], what]) => ({
        command: [self(), name, ...words.map(quote), ...more].join(' '),
        what,
      })),
    )
    .concat(sums)
  return {
    text: found.length
      ? [
          ...(source ? readAs(source) : []),
          ...(part
            ? [
                `The question names ${line(part.name)}, so this is about that part alone (--focus ${quote(part.id)}).`,
              ]
            : []),
          ...(counted.length
            ? ['With numbers and names:', ...counted.map((c) => `- ${c.command}: ${c.what}`)]
            : []),
          `Views for "${question}", the nearest first. This compares words, so check that the question of the view is yours:`,
          ...(parts.length > 1
            ? [
                `No view shows all parts of the question. Together, ${listed(chosen)} do. Next has them on one page.`,
              ]
            : []),
          ...found.flatMap((f) => [
            `- ${f.view}: ${f.question}`,
            ...(f.says ? [`  - Says: ${line(f.says)}`] : []),
            ...(f.doubts?.length ? [`  - Doubt: ${f.doubts.join('; ')}.`] : []),
            ...(f.missing ? [`  - Needs more data: ${f.missing.join(' ')}`] : []),
            ...(f.not ? [`  - Does not show: ${f.not}`] : []),
          ]),
        ].join('\n')
      : `0 views for "${question}". Try other words, or look at all questions.`,
    data: { question, ...(counted.length && { commands: counted }), views: found },
    next: first
      ? [run('draw', ...words, '--view', chosen.join(','), ...by, '--out', `${chosen[0]}.html`)]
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
