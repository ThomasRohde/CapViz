import { Mounted, createAtlas, draw, toSvg } from '../base.js'
import type { Atlas, CapabilityNode, DrawOptions, ModelInput, Scene, View } from '../base.js'
import type { AtlasOptions } from '../model/atlas.js'
import { stillGuide } from '../scene/frame.js'
import { themes } from '../scene/theme.js'
import type { ThemeInput } from '../scene/theme.js'
import { Data } from '../views/view.js'
import type { ParamValues } from '../views/view.js'
import type { marksOf } from './filter.js'
import type { onlyScene } from './only.js'
import { many, number } from './say.js'
import { namesStart } from './start.js'

// The page that other people get, in their browser. `page.ts` writes the page, and this module makes it live. It
// asks for no file, keeps nothing in the browser, and also works in a closed frame, such as a page of SharePoint.

export interface PageProof {
  how: string
  columns: readonly string[]
  rows: readonly { id?: string; name: string; values: readonly (string | number | undefined)[] }[]
  /** The number of rows after `rows`. */
  more?: number
  /** These rows, short: the id, the name when the model does not have it for this id, and the values. */
  rest?: readonly (readonly [string, string, ...(string | number | null | undefined)[]])[]
  /** The sentence that these rows prove, when it is not the headline. */
  text?: string
}
export interface PageSlide {
  /** It is in the address, so that a link opens this picture. */
  id: string
  view: string
  title: string
  question: string
  guide: string
  headline: string
  /** The sentences of the sender, in place of what the view tells. */
  texts?: readonly string[]
  doubts: readonly string[]
  /** The capabilities that the headline is about. */
  nodes: readonly string[]
  look: { params: ParamValues; encode: DrawOptions['encode']; focus: string | null; detail: number | 'all' }
  proof?: PageProof
  /** The capabilities of a sentence of the picture have the marks, in place of the filter. */
  marks?: readonly string[]
  /** The picture has only the marked capabilities. */
  only?: boolean
  marked?: PageProof & { says: string; ids: readonly string[]; of: number }
  /**
   * The words of the sender for a person who cannot see the picture. They are here only when they count data that
   * the file does not have, such as the kinds of facts without a tray in the jigsaw.
   */
  about?: string
  /**
   * A sentence of the picture of the sender about data that is not in the file: the links that leave its part, or
   * the names of all new columns.
   */
  beyond?: string
}
export interface PageData {
  /** `deck`: headlines first. `one`: one picture. `views`: a button for the question of each view. */
  kind: 'deck' | 'one' | 'views'
  title?: string
  subtitle?: string
  /** The answer of a deck, above its headlines. */
  answer?: string
  /** Sentences for all pictures. */
  texts?: readonly string[]
  /** The date of the data in words, such as `Data of 30 November 2026`. */
  date?: string
  /** The same date as the model has it, such as `2026-12-01` or `2026-12`. The page finds the age with it. */
  day?: string
  source?: string
  model: ModelInput
  options: AtlasOptions
  theme: ThemeInput
  slides: readonly PageSlide[]
  /** The file has only the capabilities of a list, so a domain has no value of its own in it. */
  alone?: boolean
  /** What is in the file, in one sentence. */
  says: string
}

/**
 * The age of data that is three months old or more, in words. A page stays in a mailbox for years, so it must tell
 * this itself, with the clock of its reader.
 */
export function ageText(day: string | undefined, today: Date): string | undefined {
  const [, year, month, date = '1'] = /^(\d{4})-(\d\d)(?:-(\d\d))?/.exec(day ?? '') ?? []
  if (!month) return undefined
  const months =
    (today.getFullYear() - Number(year)) * 12 +
    (today.getMonth() + 1 - Number(month)) -
    (today.getDate() < Number(date) ? 1 : 0)
  if (!(months >= 3)) return undefined
  return months < 24 ? `${months} months old` : `${Math.floor(months / 12)} years old`
}

type Load = (module: string) => Record<string, unknown>

/** On a phone, a view becomes high, so that its names stay readable: its width, its height for a width of 1, and its smallest name. */
export const phoneForms: Readonly<Record<string, readonly [width: number, ratio: number, text: number]>> = {
  map: [360, 3.5, 10.5],
  redline: [360, 3.5, 10.5],
  wordmap: [360, 2.6, 0],
  periodic: [560, 1.8, 8.5],
  patchwork: [480, 3.2, 8.5],
  relief: [420, 3, 0],
  fog: [360, 2.4, 8.5],
  iris: [360, 1.35, 0],
  spread: [480, 1.35, 0],
  garden: [360, 2.5, 0],
  territory: [480, 1.7, 8.5],
  mobile: [480, 1.7, 0],
  sealevel: [480, 1.8, 8.5],
  transit: [560, 1.35, 8.5],
  contact: [480, 1.35, 8.5],
  shockwave: [480, 1.1, 0],
  bedrock: [480, 1.35, 8.5],
  compass: [620, 1.2, 0],
  pulse: [360, 1.35, 0],
  score: [760, 1.6, 0],
  loom: [620, 2.2, 0],
  zipper: [480, 1.35, 0],
  deep: [360, 1.6, 0],
  outage: [400, 1.9, 0],
  iceberg: [360, 1.95, 0],
  constellations: [400, 1.9, 0],
  clockwork: [400, 1.65, 0],
  division: [400, 2, 0],
  pinball: [400, 1.65, 0],
  ladders: [420, 1.9, 0],
  spectrum: [400, 1.9, 0],
  receipt: [420, 2.5, 0],
  fortress: [420, 1.7, 0],
  orchard: [400, 2, 0],
  autumn: [400, 2, 0],
  balance: [380, 1.75, 0],
  circuit: [400, 2.15, 0],
  eyes: [400, 2, 0],
  forecast: [380, 1.8, 0],
  arrivals: [380, 2.1, 0],
  table: [420, 2.4, 0],
  ascent: [380, 1.95, 0],
  tenants: [400, 1.9, 0],
  jugglers: [400, 1.6, 0],
  stadium: [400, 1.7, 0],
  jigsaw: [400, 1.8, 0],
  chains: [400, 2, 0],
  freight: [400, 1.9, 0],
  regatta: [400, 1.9, 0],
}

/** The height of a slide on paper for a width of 1: 185 mm of A4 for the 257 mm of Letter, so that it fits on both. */
const pageRatio = 185 / 257

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
/** An element with its text or its parts. A name from the model is always text, and never HTML. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string | undefined>> = {},
  ...parts: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, v)
  e.append(...parts)
  return e
}
const button = (text: string, act: () => void, attrs: Readonly<Record<string, string>> = {}) => {
  const b = el('button', { type: 'button', ...attrs }, text)
  b.addEventListener('click', act)
  return b
}

/** The cell of a table. A missing value is not zero, so it has a sign of its own. */
const cell = (v: string | number | undefined | null) =>
  typeof v === 'number'
    ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 })
    : v === undefined || v === null || v === ''
      ? '–'
      : v

const andMore = (rest: number) => `And ${many(rest, 'more row', 'more rows')}.`
/**
 * The rows behind a sentence. `open` makes a button of a name that is in the picture, and of the line that counts the
 * other rows, when the file has them. `nameOf` is the name of a capability in the file.
 */
function table(
  proof: PageProof,
  most = Infinity,
  open?: (id: string) => void,
  nameOf?: (id: string) => string | undefined,
): HTMLElement[] {
  const rows = proof.rows.slice(0, most)
  if (!rows.length) return []
  // A percentage or an amount with its unit is a text, and it stands to the right like a number.
  const right = proof.columns.map((_, i) =>
    rows.every((r) => /^((less than )?[-−–]?[\d.,]+( ?%)?|)$/.test(String(r.values[i] ?? ''))),
  )
  const kind = (i: number) => (right[i] ? { class: 'number' } : {})
  const rest = (proof.more ?? 0) + proof.rows.length - rows.length
  const line = ({ id, name, values }: PageProof['rows'][number]) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row' }, id && open ? button(name, () => open(id)) : name),
      ...proof.columns.map((_, i) => el('td', kind(i), cell(values[i]))),
    )
  const body = el('tbody', {}, ...rows.map(line))
  const others = open && proof.rest
  const all = () => {
    const first = body.rows.length
    body.append(
      ...others!.map(([id, name, ...values]) =>
        line({ id: id || undefined, name: name || nameOf?.(id) || id, values: values.map((v) => v ?? '') }),
      ),
    )
    last.remove()
    // The button is gone, so the first new row takes the place of the keyboard.
    body.rows[first].querySelector('button')?.focus()
  }
  const last = el(
    'p',
    { class: 'more' },
    andMore(rest),
    ...(others ? [' ', button(`Show all ${(rows.length + rest).toLocaleString('en-GB')} rows`, all)] : []),
  )
  return [
    el(
      'table',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', { scope: 'col' }, 'Name'),
          ...proof.columns.map((c, i) => el('th', { scope: 'col', ...kind(i) }, c)),
        ),
      ),
      body,
    ),
    ...(rest ? [last] : []),
  ]
}

/** A sentence that the headline says already. */
const repeats = (text: string, { headline }: PageSlide) =>
  text.replace(/\.$/, '') === headline.replace(/\.$/, '')
const markedText = ({ says, ids, of }: NonNullable<PageSlide['marked']>, only?: boolean) =>
  `${only ? 'In' : 'Marked in'} the picture: ${says}. ${number(ids.length)} of ${many(of, 'capability', 'capabilities')}.`

/** What the file knows about one capability. A value of a group says how it was made. */
function values(atlas: Atlas, view: View, node: CapabilityNode): [string, string][] {
  const data = new Data(atlas, view, {})
  const inside = atlas.full.find(node.id)
  const own = (id: string) => {
    const v = node.data[id]
    return v !== undefined && v !== null && v !== ''
  }
  const how = { mean: 'mean', sum: 'sum', max: 'highest', min: 'lowest' }
  const rows: [string, string][] = []
  for (const m of atlas.measures.values()) {
    const v = atlas.value(m, node)
    if (v === undefined) continue
    const combined = !!inside?.children.length && !own(m.id)
    const label = (more: string) => m.label + (combined ? ` (${more})` : '')
    if (m.type === 'number' || m.type === 'date')
      rows.push([
        label(m.type === 'date' ? 'mean' : how[m.aggregate]),
        data.bind(m).text(atlas.number(m, node)),
      ])
    else if (m.type === 'series') {
      const list = Array.isArray(v) ? (v as unknown[]).filter((x) => typeof x === 'number') : []
      if (list.length) rows.push([label('highest'), data.bind(m).text(Math.max(...(list as number[])))])
    } else
      rows.push([label('most often'), m.categories.find((c) => c.value === String(v))?.label ?? String(v)])
  }
  const leaves = new Set(node.leaves)
  const some = (names: readonly string[]) =>
    names.length > 8 ? `${names.slice(0, 8).join(', ')} and ${names.length - 8} more` : names.join(', ')
  for (const s of atlas.sets.values()) {
    const items = s.items.filter((i) => i.nodes.some((n) => leaves.has(n)))
    if (items.length) rows.push([s.label, some(items.map((i) => i.name))])
  }
  const { needs, neededBy } = atlas.partners(node)
  if (needs.size) rows.push(['Needs', some([...needs.keys()].map((n) => n.name))])
  if (neededBy.size) rows.push(['Is needed by', some([...neededBy.keys()].map((n) => n.name))])
  return rows
}

/** Start the page. `load` gives a module of the file by its name. */
export function read(data: PageData, load: Load): void {
  const { slides, kind } = data
  const whole = createAtlas(data.model, data.options)
  const viewOf = (s: PageSlide) => load(`views/${s.view}.js`)[s.view] as View
  const phone = matchMedia('(max-width: 640px)')
  const base = { theme: data.theme, fonts: 'atlas' as const }
  const marks = (s: PageSlide): DrawOptions['over'] =>
    (s.marks ?? s.marked) &&
    (load('answer/filter.js') as { marksOf: typeof marksOf }).marksOf(s.marks ?? s.marked!.ids, whole)
  const over = new Map(slides.map((s) => [s, marks(s)]))
  /** The picture of a short list has only its capabilities. */
  const sketch = (s: PageSlide) =>
    s.only && s.marked
      ? (_: unknown, __: unknown, options: DrawOptions) =>
          (load('answer/only.js') as { onlyScene: typeof onlyScene }).onlyScene(
            s.look.focus ? whole.with({ focus: s.look.focus }) : whole,
            s.marked!,
            options,
          )
      : undefined
  /** All that makes the picture of the sender. */
  const lookOf = (s: PageSlide) => ({
    view: viewOf(s),
    ...s.look,
    over: s.only ? undefined : over.get(s),
    sketch: sketch(s),
    path: s.only ? (false as const) : undefined,
    ...(s.only && { detail: 'all' as const }),
  })

  let now: PageSlide | null = null
  let map: Mounted | null = null
  // The sentence that a reader selected. It stays when the pointer goes away.
  let kept: readonly string[] | null = null
  let said = ''
  let different = false

  const light = (nodes: readonly string[] | null | undefined) =>
    map?.update({ highlight: nodes?.length ? nodes : null })
  const press = (which: HTMLElement | null) => {
    for (const b of get('one').querySelectorAll('[data-light]'))
      b.setAttribute('aria-pressed', String(b === which))
  }
  /** Point to a sentence, or select it, to see its capabilities in the picture. */
  const sentence = (text: string, nodes: readonly string[]) => {
    const b = el('button', { type: 'button', 'data-light': '', 'aria-pressed': 'false' }, text)
    b.addEventListener('pointerenter', () => light(nodes))
    b.addEventListener('pointerleave', () => light(kept))
    b.addEventListener('click', () => {
      kept = kept === nodes ? null : nodes
      light(kept)
      press(kept ? b : null)
    })
    return b
  }

  const nameOf = (id: string) => whole.full.find(id)?.name

  /** The file has only some of the new columns, so its own sentence about them has a number that is too small. */
  const fresh = 'Only in this version: '
  /** The title of one slide in a deck tells where to start, so no other sentence names another start. */
  const starts = (text: string) => kind === 'deck' && slides.length > 1 && namesStart(text)
  const known = ({ findings }: Scene, { beyond }: PageSlide) =>
    findings.filter((f) => !(beyond?.startsWith(fresh) && f.text.startsWith(fresh)) && !starts(f.text))

  /** The findings of the picture as it is now. */
  function tell(scene: Scene | null) {
    const { texts } = now!
    const own = kind !== 'views' && !!texts?.length && !different
    const findings = own
      ? []
      : (scene ? known(scene, now!) : []).filter((f) => different || !repeats(f.text, now!))
    if (!own && !different && now!.beyond) findings.push({ text: now!.beyond, nodes: [] })
    get('findings-title').textContent = different ? 'What the picture says now' : 'What the data says'
    get('findings-title').hidden = !own && !findings.length
    get('texts').replaceChildren(...(own ? texts!.map((t) => el('p', {}, t)) : []))
    const key = JSON.stringify(findings)
    if (key === said) return
    said = key
    get('point').hidden = !findings.some((f) => f.nodes.length)
    get('findings').replaceChildren(
      ...findings.map((f) => el('li', {}, f.nodes.length ? sentence(f.text, f.nodes) : f.text)),
    )
  }

  /** The picture of the sender has the words of the sender. */
  function name(scene: Scene | null) {
    const { about } = now!
    const at = get('map').querySelector('[role="application"]')
    const words = at?.getAttribute('aria-label')
    if (about !== undefined && scene && words && !different)
      at!.setAttribute(
        'aria-label',
        words.replace(scene.description, () => about),
      )
  }

  /**
   * A reader can change the picture: its settings, its level, or the opened part. A selection can do it too, because
   * some views are about the selected capability. Then the sentence of the sender is about another picture.
   */
  function compare(scene: Scene | null) {
    const { params, focus } = now!.look
    const detail = now!.only ? 'all' : now!.look.detail
    const on =
      (map?.focus ?? focus) !== focus ||
      (scene?.atlas.options.level ?? 'all') !== detail ||
      Object.entries(scene?.values ?? {}).some(([k, v]) => params[k] !== v)
    if (on === different) return
    different = on
    get('changed').replaceChildren(
      ...(on
        ? [
            kind === 'views'
              ? 'You changed this picture.'
              : 'You changed the picture. The sentence is about the first one.',
            button('Show the first picture', () => {
              show(now!)
              get('map').querySelector<HTMLElement>('.cv-stage')?.focus({ preventScroll: true })
            }),
          ]
        : []),
    )
    // Here the sentence is a question, and it stays correct. The rows are about the first picture.
    if (kind === 'views') get('proof').hidden = on || !now?.proof
  }

  const insideText = (id: string) => {
    const n = whole.full.size(whole.full.find(id)!)
    return `${many(n, 'capability', 'capabilities')} of the list`
  }
  function card(id: string | null) {
    const box = get('card')
    const node = id === null ? undefined : (map!.atlas.find(id) ?? map!.atlas.full.find(id))
    box.hidden = !node
    if (!node) return box.replaceChildren()
    const atlas = map!.atlas.find(node.id) ? map!.atlas : map!.atlas.full
    const full = whole.full.find(node.id) ?? node
    const path = whole.full.path(full).slice(0, -1)
    const inside = whole.full.size(full)
    const group = data.alone && inside > 0
    const rows = group ? [] : values(atlas, map!.view, node)
    const answers = slides.filter((s) => s !== now && s.nodes.includes(node.id))
    box.replaceChildren(
      el(
        'div',
        { class: 'card-head' },
        el(
          'div',
          {},
          ...(path.length ? [el('p', { class: 'over' }, path.map((n) => n.name).join(' / '))] : []),
          el('h2', {}, node.name),
        ),
        el(
          'div',
          { class: 'acts' },
          ...(full.children.length && map!.focus !== node.id
            ? [button(`Open this part`, () => map!.open(node.id))]
            : []),
          button('Close', () => {
            map!.select(null)
            card(null)
          }),
        ),
      ),
      ...(typeof node.description === 'string' ? [el('p', {}, node.description)] : []),
      ...(inside
        ? [
            el(
              'p',
              {},
              group
                ? `${insideText(node.id)} ${inside === 1 ? 'is' : 'are'} inside. The file does not have the others, so it has no value for all of it.`
                : `${many(inside, 'capability is', 'capabilities are')} inside. Their values are combined.`,
            ),
          ]
        : []),
      ...(rows.length
        ? [el('dl', {}, ...rows.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))))]
        : group
          ? []
          : [el('p', {}, 'The file has no values for it.')]),
      ...(answers.length
        ? [
            el(
              'p',
              { class: 'also' },
              'Other answers with it: ',
              ...answers.map((s) => button(s.headline, () => go(s))),
            ),
          ]
        : []),
    )
  }

  /** Open the part of the model where a capability is, and select it. */
  function reveal(id: string) {
    map!.reveal(id)
    card(id)
    get('map').scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }

  /** The place and the form of the picture. */
  function form(s: PageSlide) {
    const own = phone.matches ? phoneForms[s.view] : undefined
    const many = whole.with({ focus: s.look.focus ?? data.options.focus }).with({
      level: s.look.detail === 'all' ? undefined : s.look.detail,
    }).leaves.length
    const grows = ['map', 'redline', 'wordmap', 'periodic', 'patchwork', 'relief', 'fog'].includes(s.view)
    const tall = own ? Math.max(0.8, Math.min(3.5, own[1] * (grows ? many / 87 : 1))) : 0
    get('map').style.setProperty('--aspect', String(viewOf(s).aspect ?? 1.75))
    get('map').style.height = own ? `${Math.round(tall * 92 + 14)}vw` : ''
    return {
      fit: own ? ('box' as const) : ('width' as const),
      minWidth: own?.[0] ?? 860,
      minText: own?.[2] ?? 0,
      names: own ? ('short' as const) : ('full' as const),
    }
  }

  /** Show the picture of a slide as the sender made it, and all that is about it. */
  function show(s: PageSlide) {
    const other = now !== s
    now = s
    kept = null
    different = false
    get('changed').replaceChildren()
    const at = slides.indexOf(s)
    get('headline').textContent = s.headline
    if (kind === 'views')
      get('says').replaceChildren(...(s.texts ?? []).map((t) => el('p', { class: 'own-text' }, t)))
    const { proof, marked } = s
    get('proof').hidden = !proof
    if (proof) {
      get('how').replaceChildren(...(proof.text ? [el('strong', {}, proof.text + '. ')] : []), proof.how)
      get('rows').replaceChildren(
        ...table(proof, Infinity, reveal, nameOf),
        ...(s.nodes.length ? [sentence('Show them in the picture', s.nodes)] : []),
      )
    }
    get('marked').hidden = get('list').hidden = !marked
    if (marked) {
      get('marked').textContent = markedText(marked, s.only)
      get('list-how').textContent = marked.how
      get('list-rows').replaceChildren(...table(marked, Infinity, reveal, nameOf))
    }
    get('guide').textContent = `${s.title}. ${s.guide}`
    get('doubt').hidden = !s.doubts.length
    get('doubt').textContent = `Look out: ${s.doubts.join('; ')}.`
    const look = { ...form(s), ...lookOf(s), selected: null, highlight: null }
    if (!map) {
      map = new Mounted(get('map'), {
        ...base,
        ...look,
        model: whole,
        controls: true,
        // A value for a domain would come from the few capabilities of the list, and not from the domain.
        tooltip: data.alone
          ? (n) => (whole.full.find(n.id)?.children.length ? `${n.name}: ${insideText(n.id)}` : undefined)
          : 'all',
        onDraw: (scene) => {
          compare(scene)
          tell(scene)
          name(scene)
        },
        onSelect: card,
      })
      tell(map.scene)
    } else map.update(look)
    said = other ? '' : said
    tell(map.scene)
    card(null)
    press(null)
    for (const b of document.querySelectorAll<HTMLElement>('#views button'))
      b.setAttribute('aria-pressed', String(b.dataset.id === s.id))
    if (kind !== 'deck') return
    get('where').textContent = `${at + 1} of ${slides.length}`
    get<HTMLButtonElement>('next').disabled = at === slides.length - 1
    const then = slides[at + 1]
    get('after').replaceChildren(
      then
        ? button(then.headline, () => go(then), { class: 'then' })
        : button('Back to all answers', () => go(null), { class: 'then' }),
    )
  }

  /** Go to a slide, or to all headlines. The address changes too, so the button Back of the browser works. */
  function go(s: PageSlide | null, how: 'push' | 'replace' | 'none' = 'push') {
    // A closed frame, such as a page of SharePoint, has no address of its own.
    try {
      const to = s ? '#' + encodeURIComponent(s.id) : '#'
      if (how === 'push') history.pushState(null, '', to)
      if (how === 'replace') history.replaceState(null, '', to)
    } catch {
      // The page works without it.
    }
    if (kind === 'deck') {
      get('all').hidden = get('top').hidden = !!s
      get('one').hidden = !s
      document.title = s ? `${s.headline} · ${data.title}` : (data.title ?? '')
    }
    if (!s) {
      now = null
      scrollTo(0, 0)
      document.querySelector<HTMLElement>('#answers a')?.focus({ preventScroll: true })
      return
    }
    show(s)
    if (kind !== 'deck') return
    scrollTo(0, 0)
    get('headline').focus({ preventScroll: true })
  }
  const here = () => {
    let id = location.hash.slice(1)
    try {
      id = decodeURIComponent(id)
    } catch {
      // An address that a person wrote by hand.
    }
    return slides.find((s) => s.id === id) ?? null
  }
  const step = (by: number) => {
    const at = now ? slides.indexOf(now) + by : 0
    if (at < 0) go(null)
    else if (slides[at]) go(slides[at])
  }

  // The buttons ---------------------------------------------------------------------------------

  for (const a of document.querySelectorAll<HTMLAnchorElement>('#answers a')) {
    const s = slides[[...document.querySelectorAll('#answers a')].indexOf(a)]
    a.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      go(s)
    })
  }
  get('views')?.append(
    ...slides.map((s) =>
      button(kind === 'views' ? s.headline : s.title, () => go(s, 'replace'), { 'data-id': s.id }),
    ),
  )
  get('back')?.addEventListener('click', () => go(null))
  get('before')?.addEventListener('click', () => step(-1))
  get('next')?.addEventListener('click', () => step(1))
  for (const b of document.querySelectorAll<HTMLElement>('[data-zoom]'))
    b.addEventListener('click', () => {
      const by = Number(b.dataset.zoom)
      if (by) map?.zoomBy(by)
      else map?.zoomReset()
    })
  addEventListener('popstate', () => go(here() ?? (kind === 'deck' ? null : slides[0]), 'none'))
  phone.addEventListener('change', () => now && map?.update(form(now)))
  document.addEventListener('keydown', (e) => {
    const inside = (e.target as Element).closest?.('input, select, textarea')
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || inside) return
    if (e.key === '/' && now) {
      get('find').focus()
      e.preventDefault()
    }
    if (kind !== 'deck') return
    // In the picture, these keys go from one capability to the next one, also when it does not listen yet.
    const map = (e.target as Element).closest?.('.cv-stage')
    if (e.key === 'ArrowRight' && !map) step(1)
    else if (e.key === 'ArrowLeft' && now && !map) step(-1)
    else if (e.key === 'Escape' && now) go(null)
    else return
    e.preventDefault()
  })

  // Find a capability by its name ---------------------------------------------------------------

  const find = get<HTMLInputElement>('find')
  const hits = get('hits')
  let active = -1
  const options = () => [...hits.querySelectorAll<HTMLElement>('[role=option]')]
  const close = () => {
    hits.hidden = true
    hits.replaceChildren()
    active = -1
    find.setAttribute('aria-expanded', 'false')
    find.removeAttribute('aria-activedescendant')
  }
  const point = (i: number) => {
    const all = options()
    active = all.length ? (i + all.length) % all.length : -1
    all.forEach((o, k) => o.setAttribute('aria-selected', String(k === active)))
    if (active < 0) return
    find.setAttribute('aria-activedescendant', all[active].id)
    all[active].scrollIntoView({ block: 'nearest' })
  }
  const choose = (id: string) => {
    close()
    find.value = ''
    reveal(id)
    get('card').querySelector('button')?.focus({ preventScroll: true })
  }
  find.addEventListener('input', () => {
    const text = find.value.trim()
    if (!text) return close()
    const top = data.options.focus
    // The part of the page is one capability with all others inside it. Nobody can open more than that.
    const found = whole.full.search(text, 9).filter((h) => h.id !== top)
    hits.replaceChildren(
      ...found.slice(0, 8).map((h, i) => {
        const li = el(
          'li',
          { role: 'option', id: 'hit-' + i, 'aria-selected': 'false' },
          h.name,
          el('small', {}, h.path.join(' / ')),
        )
        // The pointer must not take the focus from the field before the click.
        li.addEventListener('pointerdown', (e) => e.preventDefault())
        li.addEventListener('click', () => choose(h.id))
        li.dataset.id = h.id
        return li
      }),
      ...(found.length ? [] : [el('li', { class: 'none' }, 'No capability has this name.')]),
    )
    hits.hidden = false
    find.setAttribute('aria-expanded', String(found.length > 0))
    point(0)
  })
  find.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') point(active + 1)
    else if (e.key === 'ArrowUp') point(active - 1)
    else if (e.key === 'Enter') {
      const id = options()[active]?.dataset.id
      if (id) choose(id)
    } else if (e.key === 'Escape') {
      if (hits.hidden) find.blur()
      close()
    } else return
    e.preventDefault()
  })
  find.addEventListener('blur', close)

  // Paper: one slide on each page ---------------------------------------------------------------

  const paper = get('paper')
  /** White paper, with the colours that the sender gave to the values. */
  const white = (): ThemeInput => {
    if (typeof data.theme === 'string') return 'print'
    const { domains, members, scale, heat } = data.theme
    return {
      ...themes.print,
      base: 'print',
      ...(domains && { domains }),
      ...(members && { members }),
      ...(scale && { scale }),
      ...(heat && { heat }),
    }
  }
  const picture = (s: PageSlide, options: DrawOptions) => {
    const only = sketch(s)
    const own = only ? (o: DrawOptions) => only(0, 0, o) : (o: DrawOptions) => draw(whole, viewOf(s), o)
    const scene = own({
      ...base,
      ...s.look,
      over: only ? undefined : over.get(s),
      uid: 'x' + slides.indexOf(s),
      ...options,
    })
    return {
      ...scene,
      ...(s.about !== undefined && { description: s.about }),
      ...(s.beyond && { findings: [...known(scene, s), { text: s.beyond, nodes: [] }] }),
    }
  }
  addEventListener('beforeprint', () => {
    if (paper.childNodes.length) return
    const facts = [data.date, data.source].filter(Boolean).join(' · ')
    const foot = (i: number) =>
      el(
        'p',
        { class: 'foot' },
        el('span', {}, [data.title ?? whole.name, facts].filter(Boolean).join(' · ')),
        el('span', {}, String(i)),
      )
    const one = kind !== 'deck'
    const name = whole.name === data.title ? undefined : whole.name
    const cover = el(
      'section',
      { class: 'sheet cover' },
      el('p', { class: 'over' }, [name, data.date].filter(Boolean).join(' · ')),
      el('h1', {}, data.title ?? whole.name),
      ...(data.subtitle ? [el('p', { class: 'sub' }, data.subtitle)] : []),
      ...(data.answer ? [el('p', { class: 'answer' }, data.answer)] : []),
      el('ol', {}, ...slides.map((s) => el('li', {}, s.headline))),
      foot(1),
    )
    const sheets = slides.map((s, i) => {
      const scene = picture(s, { width: 1000, height: 592, theme: white() })
      const image = el('div', { class: 'image' })
      image.innerHTML = toSvg(scene)
      const all = s.texts?.length ? s.texts : scene.findings.map((f) => f.text).filter((t) => !starts(t))
      const texts = all.filter((t) => !repeats(t, s))
      const { marked } = s
      const proof = s.proof ?? marked
      return el(
        'section',
        { class: 'sheet' },
        el('h2', {}, s.headline),
        ...(marked ? [el('p', { class: 'marked' }, markedText(marked, s.only))] : []),
        el(
          'div',
          { class: 'parts' },
          el(
            'div',
            {},
            image,
            ...(proof?.rows.length
              ? [
                  el('h3', {}, 'Where this number comes from'),
                  el('p', { class: 'how' }, (proof.text ? proof.text + '. ' : '') + proof.how),
                  ...table(proof, 5),
                ]
              : []),
          ),
          el(
            'div',
            { class: 'side' },
            ...texts.slice(0, 6).map((t) => el('p', {}, t)),
            el('h3', {}, 'How to read it'),
            el('p', { class: 'how' }, stillGuide(s.guide)),
            ...(s.doubts.length ? [el('p', { class: 'how' }, `Look out: ${s.doubts.join('; ')}.`)] : []),
          ),
        ),
        foot(i + (one ? 1 : 2)),
      )
    })
    paper.replaceChildren(...(one ? [] : [cover]), ...sheets)
    // A slide has one page. A row that does not fit goes away, and the line below the rows counts it.
    paper.className = 'measure'
    sheets.forEach((sheet, i) => {
      const rows = [...sheet.querySelectorAll('tbody tr')]
      const proof = slides[i].proof ?? slides[i].marked
      while (rows.length > 1 && sheet.offsetHeight > sheet.parentElement!.offsetWidth * pageRatio) {
        rows.pop()!.remove()
        const rest = (proof!.more ?? 0) + proof!.rows.length - rows.length
        const line = sheet.querySelector('.more') ?? el('p', { class: 'more' })
        line.textContent = andMore(rest)
        sheet.querySelector('table')!.after(line)
      }
    })
    paper.className = ''
  })
  addEventListener('afterprint', () => paper.replaceChildren())

  // Start ---------------------------------------------------------------------------------------

  const old = ageText(data.day, new Date())
  for (const line of old ? document.querySelectorAll('.date') : []) {
    line.append(` · ${old}`)
    line.classList.add('old')
  }
  document.body.classList.add('live')
  const first = here()
  if (first || kind !== 'deck') go(first ?? slides[0], 'none')
  else {
    // The headlines are there at once. Then each one gets a small picture, one after the other.
    const places = [...document.querySelectorAll<HTMLElement>('#answers .small')]
    const queue = [...slides]
    const step = () => {
      // The large picture of an open slide comes first.
      if (now) return void setTimeout(step, 400)
      const s = queue.shift()
      if (!s) return
      const scene = picture(s, { width: 700, height: 420, names: 'none', legend: false })
      const image = el('img', { alt: '', src: 'data:image/svg+xml,' + encodeURIComponent(toSvg(scene)) })
      places[slides.indexOf(s)].append(image)
      // Between two pictures, the page has time for a click.
      setTimeout(step, 50)
    }
    setTimeout(step, 60)
  }
}
