import { Atlas, createAtlas, isDate } from '../model/atlas.js'
import type { AtlasOptions } from '../model/atlas.js'
import { dayOf } from '../model/day.js'
import { ModelError } from '../model/types.js'
import type { AtlasInput } from '../model/types.js'
import { screenSize } from '../office/size.js'
import { drawView, toSvg } from '../scene/frame.js'
import type { DrawOptions, Scene } from '../scene/frame.js'
import { makeTheme } from '../scene/theme.js'
import type { ThemeInput } from '../scene/theme.js'
import { viewOf } from '../views/index.js'
import type { ViewId } from '../views/index.js'
import type { Encoding, View } from '../views/view.js'
import { deckAnswer } from './deck.js'
import { foundLine, sentenceOf } from './deck-scene.js'
import { doubts } from './doubts.js'
import { measureOf } from './filter-columns.js'
import { factOf } from './ask.js'
import { filterOf, find } from './filter.js'
import { isOnly, onlyModel } from './only.js'
import { headlines } from './headline.js'
import { pageStyle } from './page-style.js'
import type { PageData, PageProof, PageSlide } from './reader.js'
import { allRows } from './tell.js'
import { details, holdsOf, share, usedBy } from './share.js'
import type { Holds, Used } from './share.js'
import type { DeckSlide, Headline, Look, Proof, ProofRow, SavedDeck } from './types.js'

/**
 * What a page needs to work alone. The command line has it in its own file. For an app in the browser it is the file
 * `lib/page-kit.json` on the site, and the app loads it when a person asks for a page.
 */
export interface PageKit {
  version: string
  /** The style sheet with the fonts inside it. */
  fonts: string
  /** Each module of the library as a method, or the text of one, and the names of the modules that it loads. */
  modules: Readonly<Record<string, string | ((...args: never[]) => unknown)>>
  needs: Readonly<Record<string, readonly string[]>>
  /** The function that starts a module, or its text. */
  open: string | ((...args: never[]) => unknown)
}

export interface PageOptions {
  /**
   * `shown` is the default: the file has only the columns, the sets and the links that its pictures use. When all
   * pictures are inside one capability, it has only that part of the model. `all` puts the complete model in the
   * file. `only` is for one map with only the capabilities of a list: the names and the values of the others are not
   * in the file.
   */
  share?: 'shown' | 'all' | 'only'
  theme?: ThemeInput
  /** The date of the data, such as `2026-12-01`. Without it, the date of the model. */
  date?: string
}

export interface Page {
  /** The complete file. */
  html: string
  /** What is in it, for the person who sends it. */
  holds: Holds
  /** The slides that are not in it, because their data is not in the model, or is outside the part in the file. */
  left: readonly { id: string; headline: string; because: string }[]
}

/** One picture of a page before its data is known. */
export interface Shot {
  id: string
  view: View
  look: Omit<Look, 'view' | 'params'> & Pick<DrawOptions, 'params'>
  headline: string
  texts?: readonly string[]
  /** The picture from the model of the sender, when it is there. */
  scene?: Scene
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Data inside a script. A name with `</script>` in it cannot end the script, and all of it stays on one line. */
const json = (value: unknown) =>
  JSON.stringify(value).replace(
    /[<\u2028\u2029]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )

/** The modules that a page starts, as code. A page does not carry the views that it does not show. */
function library(
  { modules, needs, open }: PageKit,
  views: readonly View[],
  { marks, only }: { marks: boolean; only: boolean },
) {
  const all = new Set<string>()
  const add = (name: string) => {
    if (all.has(name)) return
    all.add(name)
    needs[name].forEach(add)
  }
  ;[
    'answer/reader.js',
    ...(marks ? ['answer/filter.js'] : []),
    ...(only ? ['answer/only.js'] : []),
    ...views.map((v) => `views/${v.id}.js`),
  ].forEach(add)
  const code = [...all].map((name) => String(modules[name])).join(',\n')
  return `const load = (${String(open)})({\n${code}\n})`.replace(/<(?=\/script|!--)/gi, '\\x3c')
}

const months = 'January February March April May June July August September October November December'
/** `2026-12-01` is `1 December 2026`. Another text stays as it is. */
export function dateText(date: string): string {
  const [, year, month, day] = /^(\d{4})-(\d\d)(?:-(\d\d))?/.exec(date) ?? []
  const name = months.split(' ')[Number(month) - 1]
  return name ? `${day ? Number(day) + ' ' : ''}${name} ${year}` : date
}

/** The same sentence, also when one of them ends with a full stop. */
const bare = (text: string) => text.trim().replace(/\.$/, '').replace(/\s+/g, ' ')
/** The rows of a proof. A reader can open those that `more` only counts, so the file has them in a short form. */
const proofOf = (proof: Proof, { full }: Atlas): PageProof => {
  const { how, columns, rows, more } = proof
  return {
    how,
    columns,
    rows,
    ...(more && { more }),
    ...restOf(allRows(proof).slice(rows.length), more, full),
  }
}
const restOf = (rows: readonly ProofRow[], more: number | undefined, atlas: Atlas) =>
  more && rows.length === more
    ? {
        rest: rows.map(({ id, name, values }): NonNullable<PageProof['rest']>[number] => [
          id ?? '',
          id !== undefined && atlas.find(id)?.name === name ? '' : name,
          ...values,
        ]),
      }
    : {}
/** The pattern of these views starts from the id of the model: the plan of a game, and the edges of the pieces. */
const patterned = new Set(['ladders', 'jigsaw'])
/** This sentence counts links that a file with one part does not have. The picture shows none of them. */
const leaves = / links? goe?s? between .* and the rest of the model\. This picture does not show /
/** This sentence names the columns that the earlier version does not have, and a file has only some of them. */
const fresh = /^Only in this version: /
/** The most rows of a list with marked capabilities. The page counts the others. */
const most = 60

/** The parts of a page, and all that goes to the browser. */
export interface Composed {
  data: PageData
  holds: Holds
  views: readonly View[]
  /** The pictures that are not in the page. */
  left: Page['left']
}

/**
 * Draw each picture two times: from the model of the sender, to find the data that it uses, and from the model that
 * goes into the file. The sentences and the rows of the page come from the second one, so that they agree with the
 * picture that a reader gets.
 *
 * With `part`, the file has only the capability that has all pictures inside it. The rest of the model never goes
 * into the file then. So a picture that needs it, such as a failure that goes out of the part and comes back, is
 * not in the page.
 */
export function compose(
  given: Atlas,
  shots: readonly Shot[],
  size: { width?: number; height?: number },
  {
    share: how = 'shown',
    theme = 'light',
    date = given.input.asOf,
    part: cut = how === 'shown',
  }: PageOptions & { part?: boolean },
  words: Pick<PageData, 'kind' | 'title' | 'subtitle' | 'answer' | 'texts' | 'source'>,
): Composed {
  const draw = (atlas: Atlas, { view, look }: Shot, more: Partial<Shot['look']> = {}) => {
    const { params, encode, focus, detail } = { ...look, ...more }
    return drawView(atlas, view, { ...size, params, encode, focus, detail, uid: 'p' })
  }
  const first = shots.map((s) => s.scene ?? draw(given, s))
  let used: Used | undefined = how === 'all' ? undefined : usedBy(first)
  const focus = shots.map((s) => s.look.focus ?? given.options.focus)
  /** The capabilities of the list, when the file has no others. */
  const alone = how === 'only' ? listOf(given, shots, focus[0]) : undefined
  /** The model that the file comes from. */
  const from = alone ? onlyModel(given.with({ focus: focus[0], level: undefined }), alone) : given
  /** All of the model, or one part of it, and how a page draws a picture from it. */
  const fileOf = (part?: string) => {
    const model = share(from, used, part)
    const { focus: open, root, tones } = from.options
    // The columns with dates are perhaps not in the file, and the same programmes must have ended in it.
    const now = isDate(model.asOf) ? undefined : dayOf(given)
    const options: AtlasOptions = {
      ...(part ? { focus: part, root: true } : { ...(root && { root }), ...(open && { focus: open }) }),
      ...(now && { now }),
      ...(tones && { tones }),
    }
    const atlas = createAtlas(model, options)
    const sight = (s: Shot, i: number) => {
      const { support, values, atlas: seen } = first[i]
      const encode: Encoding = Object.fromEntries(
        s.view.channels.map((c) => [c.key, support.encoding[c.key] ?? false]),
      )
      const look = {
        params: values,
        encode,
        focus: alone || focus[i] === options.focus ? undefined : focus[i],
        detail: alone ? ('all' as const) : (seen.options.level ?? ('all' as const)),
      }
      return { look, scene: draw(atlas, s, look) }
    }
    return { model, options, sight }
  }
  let file = fileOf()
  let sights = shots.map(file.sight)
  if (used) {
    // What the sets and the links tell more, such as the end of a system, is in the file when a picture needs it.
    const seen = (s: Scene) =>
      JSON.stringify([toSvg(s), s.findings, [...s.notes], s.values, headlines(s), s.description])
    const before = sights.map(({ scene }) => seen(scene))
    const needs = first.map((s) => usedBy([s]))
    /** Can this picture change without this detail? */
    const about = (name: string, i: number) => {
      const [from] = name.split('.')
      if (from === 'id') return patterned.has(shots[i].view.id)
      if (from === 'links') return needs[i].links
      return from === 'before' ? needs[i].baseline : needs[i].sets.has(from)
    }
    for (const name of details(file.model)) {
      const old: Used = used
      used = { ...old, hidden: new Set([...(old.hidden ?? []), name]) }
      const asked = shots.flatMap((s, i) => (about(name, i) ? [i] : []))
      if (!asked.length) continue
      const less = fileOf()
      const same = asked.every((i) => {
        const scene = tried(() => less.sight(shots[i], i).scene)
        return scene && seen(scene) === before[i]
      })
      if (!same) used = old
    }
    if (used.hidden) file = fileOf()
  }
  /** The headlines of each picture, before the file has only a part of the model. */
  const said = sights.map(({ scene }) => headlines(scene))

  const part = cut && !alone ? around(given, focus) : undefined
  if (part !== undefined) {
    file = fileOf(part)
    // The words can be different, because a group is the top level of the file. The facts must be the same.
    const facts = (s: Scene, lines: readonly Headline[]) =>
      JSON.stringify([
        s.findings.filter((f) => !leaves.test(f.text)),
        s.values,
        lines.map(({ nodes, proof }) => [nodes, proof.rows.map((r) => [r.id, r.values])]),
      ])
    const parts = shots.map((s, i) => {
      const own = tried(() => file.sight(s, i))
      return own && facts(own.scene, headlines(own.scene)) === facts(sights[i].scene, said[i])
        ? own
        : undefined
    })
    const left = shots.filter((_, i) => !parts[i])
    if (left.length) {
      const name = createAtlas(file.model, file.options).name
      const because = `It needs the rest of the model, and the file has only ${name}.`
      if (left.length === shots.length)
        throw new ModelError('part-only', `“${left[0].headline}”: ${because}`)
      const next = compose(
        given,
        shots.filter((_, i) => parts[i]),
        size,
        { share: how, theme, date, part: cut },
        words,
      )
      return {
        ...next,
        left: [...left.map(({ id, headline }) => ({ id, headline, because })), ...next.left],
      }
    }
    sights = parts.flatMap((p) => p ?? [])
  }

  const slides = shots.map((s, i): PageSlide => {
    const { view } = s
    const { look, scene } = sights[i]
    const lines = headlines(scene)
    const at = said[i].findIndex((h) => bare(h.text) === bare(s.headline))
    const mine = lines[at] as Headline | undefined
    const told = s.look.finding === undefined ? undefined : sentenceOf(first[i], s.look.finding)
    const found = s.look.where === undefined ? undefined : marks(given, used, s.look.where, focus[i])
    // The headline can count what the filter finds. Then the list of the marked capabilities is its proof.
    const counts = found?.of && bare(foundLine(found, first[i].atlas).text) === bare(s.headline)
    const fact = s.look.asked === undefined ? undefined : factOf(s.look.asked, given)
    // A file with only a list has no other capability, so only the list proves its headline.
    const best =
      counts || alone ? undefined : (mine ?? told ?? (fact && within(fact, scene.atlas)) ?? lines[0])
    const about = fact?.nodes.filter((id) => id !== focus[i] && scene.atlas.full.find(id))
    const lacks = (f: { text: string }) =>
      leaves.test(f.text)
        ? !scene.findings.some((x) => leaves.test(x.text))
        : fresh.test(f.text) && !scene.findings.some((x) => x.text === f.text)
    // What the complete map says can have the names of capabilities that are not in the file.
    const beyond = alone ? undefined : first[i].findings.find(lacks)?.text
    return {
      id: s.id,
      view: view.id,
      title: view.title,
      question: scene.question,
      guide: view.guide,
      headline: s.headline,
      ...(s.texts?.length && { texts: s.texts }),
      doubts: alone
        ? doubts(first[i].atlas, view, first[i].support)
        : doubts(scene.atlas, view, scene.support),
      nodes: alone ?? (mine ?? told)?.nodes ?? (counts ? found.ids : (about ?? [])),
      ...(!alone && first[i].description !== scene.description && { about: first[i].description }),
      ...(beyond && { beyond }),
      look: { ...look, focus: look.focus ?? null },
      ...(s.look.finding !== undefined && {
        marks: told?.nodes ?? [],
      }),
      ...(s.look.finding === undefined && !found && about?.length && { marks: about }),
      ...(best && {
        proof: {
          ...proofOf(best.proof, scene.atlas),
          ...(!mine && bare(best.text) !== bare(s.headline) && { text: best.text }),
        },
      }),
      ...(isOnly({ view: view.id, ...s.look }, found) && { only: true }),
      ...(found && {
        marked: {
          says: found.filter.says,
          ids: found.ids,
          of: found.of,
          ...{ ...found.proof, rows: found.proof.rows.slice(0, most) },
          more: Math.max(0, found.ids.length - most),
          ...restOf(allRows(found.proof).slice(most), found.ids.length - most, scene.atlas.full),
        },
      }),
    }
  })
  const lists = slides.flatMap((s) => [...(s.marked?.columns ?? []), ...listIn(s.proof, given)])
  const holds = holdsOf(
    file.model,
    given,
    part,
    lists,
    alone && { count: alone.length, group: given.with({ focus: focus[0] }).topLevel },
  )
  const kind = words.kind === 'deck' && slides.length === 1 ? 'one' : words.kind
  const dated =
    typeof date === 'string' && date
      ? {
          date: `${given.input.asOfKind === 'import' && date === given.input.asOf ? 'Imported on' : 'Data of'} ${dateText(date)}`,
          day: date,
        }
      : {}
  const { model, options } = file
  return {
    data: {
      ...words,
      ...dated,
      kind,
      model,
      options,
      theme,
      slides,
      ...(alone && { alone: true }),
      says: holds.says,
    },
    holds,
    views: [...new Set(shots.map((s) => s.view))],
    left: [],
  }
}

/** The capabilities of the list that one picture shows. No other picture can have a file without the others. */
function listOf(given: Atlas, shots: readonly Shot[], focus: string | undefined): readonly string[] {
  const [{ view, look }] = shots
  const at = given.with({ focus, level: undefined })
  const found = look.where === undefined ? undefined : find(filterOf(look.where, at), at)
  if (shots.length > 1 || !found || !isOnly({ view: view.id, ...look }, found))
    throw new ModelError('no-list', 'Only a page with one map of a short list can leave all others out')
  return found.ids
}

/** What a picture needs can be outside the file. Then there is no picture, and that is no fault. */
function tried<T>(draw: () => T): T | undefined {
  try {
    return draw()
  } catch (error) {
    if (!(error instanceof ModelError)) throw error
    return undefined
  }
}

/** The fact with the rows that a page can have: nothing about a capability that is not in the file. */
function within({ text, proof, ...rest }: Headline, { full }: Atlas): Headline {
  const every = allRows(proof)
  const rows = every.filter((r) => r.id === undefined || full.find(r.id))
  if (rows.length === every.length) return { text, proof, ...rest }
  return { text, ...rest, proof: { ...proof, rows, more: every.length - rows.length } }
}
/** The set that the rows of a proof come from, when they are not capabilities: the owners, or the systems. */
function listIn(proof: PageProof | undefined, { sets }: Atlas): string[] {
  const names = proof?.rows.flatMap((r) => (r.id ? [] : [r.name])) ?? []
  if (!names.length) return []
  return [...sets.values()]
    .filter(({ items }) => {
      const own = new Set(items.map((i) => i.name))
      return names.every((n) => own.has(n))
    })
    .map((s) => s.label)
}

/**
 * What a filter finds in all of the model. The list also names useful columns that nobody asked for, such as the
 * owner. A file with only the shown data has the columns of the filter and of the pictures in this list.
 */
function marks(given: Atlas, used: Used | undefined, where: string, focus: string | undefined) {
  const at = given.with({ focus, level: undefined })
  const filter = filterOf(where, at)
  if (!used) return find(filter, at)
  const asked = filter.conditions.map((c) => c.column)
  const words = asked.flatMap((c) => (c === 'gap' ? ['maturity', 'target'] : [c]))
  const model = share(given, {
    measures: new Set([...used.measures, ...words.flatMap((w) => measureOf(given, w)?.id ?? [])]),
    sets: new Set([...used.sets, ...asked.filter((id) => given.sets.has(id))]),
    links: used.links || asked.some((c) => c === 'needs' || c === 'supplies'),
    baseline: false,
    dated: used.dated,
  })
  return find(filter, createAtlas(model, at.options))
}

/** The deepest capability that has all of these inside it. A picture of the full model has no such capability. */
function around(atlas: Atlas, focus: readonly (string | undefined)[]): string | undefined {
  const whole = createAtlas(atlas.input, { root: true })
  const paths = focus.map((id) => (id === undefined ? [] : whole.path(whole.find(id)!).map((n) => n.id)))
  return paths[0].filter((id, i) => paths.every((p) => p[i] === id)).at(-1)
}

/** The proof of a sentence as a table. It is in the file as text, so that it is there without scripts too. */
function markup(kit: PageKit, { data, views }: Composed): string {
  const { kind, title, subtitle, answer, date, source, slides, says } = data
  const theme = makeTheme(data.theme)
  const [first] = slides
  const name = data.model.name && data.model.name !== title ? data.model.name : undefined
  const line = name ? `<p class="over">${escape(name)}</p>\n` : ''
  const dated = `<p class="date">${date ? escape(date) : 'The data has no date'}</p>\n`
  const sub = subtitle ? `<p class="sub">${escape(subtitle)}</p>\n` : ''
  const head = {
    deck: `<header id="top">
${line}<h1>${escape(title ?? '')}</h1>
${sub}${dated}</header>`,
    one: `<header id="top">
<p class="over">${[title, name]
      .filter((x) => x && bare(x) !== bare(first.headline))
      .map((x) => escape(x!))
      .join(' · ')}</p>
<h1 id="headline">${escape(first.headline)}</h1>
${sub}</header>`,
    views: `<header id="top">
${
  title === undefined
    ? `<p>${escape(data.model.name ?? '')}</p>
<h1 id="headline" aria-live="polite">${escape(first.headline)}</h1>`
    : `<h1 class="own">${escape(title)}</h1>
<p id="headline" class="question"${slides.length > 1 ? ' hidden' : ''}>${escape(first.headline)}</p>`
}
${(data.texts ?? []).map((t) => `<p class="own-text">${escape(t)}</p>\n`).join('')}<nav id="views" aria-label="Questions"${slides.length < 2 ? ' hidden' : ''}></nav>
</header>`,
  }[kind]
  const list =
    kind === 'deck'
      ? `<section id="all" aria-labelledby="all-title">
<h2 id="all-title">The answer on one page</h2>
${answer ? `<p class="answer">${escape(answer)}</p>\n` : ''}<ol id="answers">
${slides
  .map(
    (s) =>
      `<li><a href="#${escape(encodeURIComponent(s.id))}"><span class="say">${escape(s.headline)}</span><span class="small" aria-hidden="true"></span></a></li>`,
  )
  .join('\n')}
</ol>
<p class="hint script">Select an answer to see its picture and where its numbers come from. <span class="keys">The keys ← and → go from one answer to the next one.</span></p>
<noscript><p class="hint">The pictures need JavaScript, and it is off here. Save the file, and open it in a browser.</p></noscript>
</section>
`
      : ''
  const bar =
    kind === 'deck'
      ? `<nav id="bar" aria-label="Answers">
<button type="button" id="back"><span aria-hidden="true">☰</span> All answers</button>
<p id="of">${escape(title ?? '')}</p>
<p id="where"></p>
<button type="button" id="before" aria-label="The answer before">←</button>
<button type="button" id="next" aria-label="The next answer">→</button>
</nav>
<h2 id="headline" tabindex="-1"></h2>
`
      : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="generator" content="CapViz ${escape(kit.version)}" />
<meta name="robots" content="noindex" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'" />
<title>${escape(title ?? data.model.name ?? '')}${slides.length === 1 && bare(first.headline) !== bare(title ?? '') ? ': ' + escape(first.headline) : ''}</title>
<style>
${kit.fonts}
${pageStyle(theme)}
</style>
</head>
<body class="${kind}">
${head}
<main id="page">
${list}<article id="one"${kind === 'deck' ? ' hidden' : ''}>
${bar}<div id="says"></div>
${dated}<p id="marked" class="marked" hidden></p>
<div id="tools">
<div id="find-box"><label for="find">Find a capability</label><input id="find" type="search" placeholder="Name of a capability" role="combobox" autocomplete="off" aria-expanded="false" aria-controls="hits" aria-autocomplete="list" spellcheck="false" /><ul id="hits" role="listbox" aria-label="Capabilities" hidden></ul></div>
<div id="changed" role="status"></div>
<div id="zoom" role="group" aria-label="Zoom"><span>Zoom</span><button type="button" data-zoom="0.667" aria-label="Smaller">−</button><button type="button" data-zoom="1.5" aria-label="Larger">+</button><button type="button" data-zoom="0">Whole picture</button></div>
</div>
<div id="map"></div>
<section id="card" aria-label="The selected capability" hidden></section>
<div class="notes">
<div>
<section><h2 id="findings-title">What the data says</h2><div id="texts"></div><ul id="findings"></ul><p id="point" class="more" hidden>Select a sentence to see its capabilities in the picture.</p></section>
<section class="last"><h2>How to read it</h2><p id="guide"></p><p id="doubt" class="doubt" hidden></p></section>
</div>
<div>
<section id="proof" hidden><h2>Where this number comes from</h2><p id="how"></p><div id="rows" class="rows"></div></section>
<section id="list" hidden><h2>The marked capabilities</h2><p id="list-how"></p><div id="list-rows" class="rows"></div></section>
</div>
</div>
${kind === 'deck' ? '<nav id="after" aria-label="The next answer"></nav>\n' : ''}</article>
</main>
<footer>${source && source !== title && source !== name ? `<p>${escape(source)}</p>\n` : ''}<p>${escape(says)} Made with CapViz. The page sends nothing.</p></footer>
<div id="paper" aria-hidden="true"></div>
<script type="module">
${library(kit, views, { marks: slides.some((s) => s.marked), only: slides.some((s) => s.only) })}
load('answer/reader.js').read(${json(data)}, load)
</script>
</body>
</html>
`
}

/**
 * One HTML file from a deck, for people who open a link and look around: first all headlines, and then each headline
 * with its live picture, its sentences and the rows behind it. It needs no server and no network. The notes of the
 * speaker are not in it.
 */
export function deckPage(
  kit: PageKit,
  model: Atlas | AtlasInput,
  deck: SavedDeck,
  options: PageOptions = {},
): Page {
  const given = model instanceof Atlas ? model : createAtlas(model)
  const left: { id: string; headline: string; because: string }[] = []
  const ids = new Set<string>()
  const shots = deck.slides.flatMap((slide: DeckSlide, i): Shot[] => {
    // The id is in the address of a slide, so it must name one slide only.
    const id = slide.id && !ids.has(slide.id) ? slide.id : `slide-${i + 1}`
    ids.add(id)
    const { params, encode, focus, detail, where, finding, only, asked, headline, texts } = slide
    try {
      const view = viewOf(slide.view as ViewId)
      const look = { params, encode, focus, detail, where, finding, only, asked }
      // New data can lack a column, the opened part or a value of the filter. Then the picture cannot be there.
      const scene = drawView(given, view, { ...screenSize, params, encode, focus, detail, uid: 'p' })
      if (where !== undefined) filterOf(where, given.with({ focus: focus ?? given.options.focus }))
      return [{ id, view, look, headline: headline.trim() || view.question, texts, scene }]
    } catch (error) {
      if (!(error instanceof ModelError)) throw error
      left.push({ id, headline, because: error.message })
      return []
    }
  })
  if (!shots.length)
    throw new ModelError(
      'empty-deck',
      left.length
        ? `The model has the data for no slide of this deck. ${left[0].because}`
        : 'The deck has no slides',
    )
  const made = compose(given, shots, screenSize, options, {
    kind: 'deck',
    title: deck.title.trim() || given.name,
    subtitle: deck.subtitle,
    answer: deckAnswer(deck, given),
    source: given.source,
  })
  return { html: markup(kit, made), holds: made.holds, left: [...left, ...made.left] }
}

/** A page with a button for each view, as the command line makes it. */
export function viewsPage(kit: PageKit, made: Composed): string {
  return markup(kit, made)
}
