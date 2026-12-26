import { extname } from 'node:path'
import {
  compare as compareTrees,
  compareValues,
  createAtlas,
  draw as drawScene,
  openFile,
  overview,
  toDeckBytes,
  toPlainSvg,
  toSvg,
  toWorkbookBytes,
  readWorkbook,
  views as allViews,
} from '../capviz.js'
import type { Atlas, DrawOptions, Encoding, ModelInput, Scene, View } from '../capviz.js'
import { deckBytes } from '../answer/deck.js'
import { careOf, pictureOf } from '../answer/deck-scene.js'
import type { SavedDeck } from '../answer/types.js'
import { modelCount } from '../model/count.js'
import { withoutFormula } from '../model/words.js'
import type { Input } from './args.js'
import { viewFor } from './choose.js'
import { capability, columnsOf, measureOf, open, partOf, save, setOf, sizeOf, withGap } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, host, line, listed, many, meant, near, number, plain, run, some } from './kit.js'
import type { Result } from './kit.js'
import { page } from './page.js'
import type { Shown } from './page.js'
import { pictures } from './png.js'
import { doubts, levelOf, readAs, uses } from './shape.js'
import { styleOf } from './style.js'
import type { Style } from './style.js'
import { checkedByAll, truthIn } from './truth.js'

/** Pairs such as `hours=12`, from an option that can come more than one time. */
const pairs = (input: Input, option: string) =>
  input.list(option).map((text): [string, string] => {
    const at = text.indexOf('=')
    if (at < 1)
      throw new Fail('wrong-value', `--${option} needs a name, = and a value. It is ${text}`, [
        run('help', 'draw'),
      ])
    return [text.slice(0, at).trim(), text.slice(at + 1).trim()]
  })

/** The words of the user for all, and those for one view, such as `--title map="What we do"`. */
function wordsOf(input: Input, option: string, views: readonly View[]) {
  const all: string[] = []
  const own = new Map<string, string[]>()
  for (const text of input.list(option)) {
    const [, id, words] = /^([\w-]+)\s*=\s*(.*)$/s.exec(text) ?? []
    const view = views.find((v) => v.id === id?.toLowerCase())
    if (view) own.set(view.id, [...(own.get(view.id) ?? []), words])
    else if (id && allViews.some((v) => v.id === id.toLowerCase()))
      throw new Fail('wrong-value', `--${option} has words for ${id}, and --view does not have it`, [
        run('help', 'draw'),
      ])
    else all.push(text)
  }
  return { all, own }
}

/** The attribute for each channel that the user chose. */
function encoding(input: Input, source: Source, views: readonly View[]): Encoding {
  const { atlas, words } = source
  const channels = views.flatMap((v) => v.channels)
  return Object.fromEntries(
    pairs(input, 'by').map(([key, word]) => {
      if (!channels.some((c) => c.key === key))
        throw new Fail(
          'unknown-channel',
          `${listed(views.map((v) => v.id))} ${views.length === 1 ? 'has' : 'have'} no channel ${key}.` +
            meant(
              key,
              channels.map((c) => c.key),
            ),
          [run('help', views[0].id)],
        )
      if (word === 'off') return [key, false]
      const one = (w: string) => {
        const measure = measureOf(atlas, w)
        const found = measure ?? setOf(atlas, w)
        if (found && !measure && !channels.some((c) => c.key === key && c.kind === 'set'))
          throw new Fail(
            'wrong-type',
            `${key} needs a column with values, and ${w} is a list of names.` +
              (views.some((v) => v.id === 'map')
                ? ` The map writes them below each name with --by list=${w}. The view patchwork shows them with colours.`
                : ''),
            [run('help', views[0].id)],
          )
        if (found) return found.id
        if (/^gap$/i.test(w))
          throw new Fail(
            'unknown-column',
            'gap needs a maturity and a target, and the model does not have both. If a column holds one, name it with --role',
            [run('inspect', ...words)],
            exits.data,
          )
        throw new Fail(
          'unknown-column',
          `The model has no column ${w}.${meant(w, columnsOf(atlas))}`,
          [run('inspect', ...words)],
          exits.data,
        )
      }
      return [key, word.includes(',') ? word.split(',').map((w) => one(w.trim())) : one(word)]
    }),
  )
}

/** A setting that the view does not have, or a value that it did not take. Without this, nobody would see it. */
function check(scene: Scene, source: Source, given: readonly (readonly [string, string])[]) {
  const help = [run('help', scene.view.id)]
  const adjusted: string[] = []
  for (const [key, value] of given) {
    const p = scene.params.find((x) => x.key === key)
    if (!p)
      throw new Fail(
        'unknown-setting',
        scene.params.length
          ? `${scene.view.id} has no setting ${key}. It has: ${scene.params.map((x) => x.key).join(', ')}.`
          : `${scene.view.id} has no settings, so --set ${key} has no effect.`,
        help,
      )
    const used = scene.values[key]
    if (p.type === 'range' && Number(value) !== used) {
      if (!Number.isFinite(Number(value)))
        throw new Fail(
          'wrong-value',
          `${key} is a number from ${p.min} to ${p.max}, and not ${value}`,
          help,
        )
      adjusted.push(`${key} goes from ${p.min} to ${p.max}, so CapViz used ${used}`)
    }
    if (p.type === 'choice' && used !== value)
      throw new Fail(
        'wrong-value',
        `${key} cannot be ${value}.${meant(value, p.options.map((o) => o.value).filter(Boolean), 40)}`,
        help,
        exits.data,
      )
    if (p.type === 'capability' && used !== value) {
      const name = source.atlas.find(String(used))?.name
      adjusted.push(`${key} is ${name} (${used}) at the level of this picture`)
    }
  }
  return adjusted
}

/** The settings of a drawing, with the values that they can have. */
export const settings = (scene: Scene) =>
  scene.params.map((p) => {
    const can =
      p.type === 'range'
        ? `${p.min} to ${p.max}`
        : p.type === 'choice'
          ? p.options
              .slice(0, 6)
              .map((o) => (o.value ? o.value : `"" (${o.label})`))
              .join(', ') + (p.options.length > 6 ? ' …' : '')
          : 'an id'
    return { key: p.key, value: scene.values[p.key], label: p.label, can }
  })

/** One setting, with the values that it can have. */
export const settingLine = (s: { key: string; value: unknown; label: string; can: string }) =>
  `  ${`${s.key}=${s.value}`.padEnd(14)} ${s.label}: ${s.can}`

/** All text in a picture, in its order. */
const textOf = (scene: Scene) =>
  toSvg(scene)
    .replace(/<(title|desc|style)\b[^]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>|&\w+;/g, ' ')

/** Capabilities whose names have no room. A page shows them at the pointer, but a slide or a PNG does not. */
function unnamed(scene: Scene): string[] {
  const text = plain(textOf(scene))
  const drawn = scene.atlas.leaves.filter((l) => scene.places.has(l.id))
  const none = drawn.filter((l) => !text.includes(plain(l.name)) && !text.includes(plain(l.short)))
  // Some views never write all names.
  if (!none.length || none.length > drawn.length / 3) return []
  return [`Look out: no room for the name of ${some(none.map((l) => l.name))}. A .html page has all names.`]
}

/** The file that `--out` names, and its kind. */
export function kindOf(
  input: Input,
  command: string,
  kinds: readonly string[] = ['svg', 'png', 'html', 'pptx'],
) {
  const out = input.text('out')
  const kind = out === '-' ? 'svg' : out && extname(out).slice(1).toLowerCase()
  if (kind !== undefined && !kinds.includes(kind))
    throw new Fail(
      'unknown-kind',
      kinds.length < 4
        ? `--out ends in ${listed(
            kinds.map((k) => '.' + k),
            'or',
          )}, and not in ${out}`
        : `--out ends in .html (a live page), .svg, .png or .pptx (slides), and not in ${out}` +
            (['pdf', 'jpg', 'jpeg', 'webp'].includes(kind)
              ? '. Make a .png, or print the .html page.'
              : ''),
      [run('help', command)],
    )
  return { out, kind }
}

interface Drawn extends Shown {
  texts: readonly string[]
  /** The answer of the picture. It is the title of a slide, when the user gives none. */
  headline?: string
  scene: Scene
  adjusted: string[]
}

/**
 * The place of a picture in a deck. A setting is there only with the value that the picture has: one `--set` can be for
 * another view, and a value can be out of its limits.
 */
const slideOf = (atlas: Atlas, { view, options, scene }: Pick<Shown, 'view' | 'options' | 'scene'>) => ({
  id: view.id,
  view: view.id,
  params: Object.fromEntries(
    Object.entries(options.params ?? {}).flatMap(([k, v]) =>
      v === undefined || (scene && !(k in scene.values)) ? [] : [[k, scene?.values[k] ?? v]],
    ),
  ),
  encode: options.encode,
  ...(options.detail !== 'auto' && { detail: options.detail }),
  ...(atlas.options.focus !== undefined && { focus: atlas.options.focus }),
})

export async function draw(input: Input): Promise<Result> {
  return drawFrom(await open(input), input)
}

/** Draw a model that is open. `simulate --out` uses it too. */
export async function drawFrom(opened: Source, input: Input): Promise<Result> {
  const gap = input.list('by').some((w) => /=\s*gap\s*$/i.test(w))
  const source = gap ? withGap(opened) : opened
  const { atlas, words } = source
  const { out, kind } = kindOf(input, 'draw')
  const wish = input.list('view')
  if (!wish.length && kind !== 'pptx')
    throw new Fail('missing-view', 'Give --view with the id of a view, or some ids with commas', [
      run('views', ...words),
    ])
  const every = !wish.length || wish.includes('all')
  const wanted = every
    ? overview(atlas)
        .filter((s) => s.ready)
        .map((s) => viewFor(s.view))
    : [...new Set(wish.map(viewFor))]
  const encode = encoding(input, source, wanted)
  const given = pairs(input, 'set')
  const params = Object.fromEntries(given)
  const level = input.text('level')
  const detail = level === undefined || level === 'auto' ? 'auto' : level === 'all' ? 'all' : Number(level)
  if (typeof detail === 'number' && !(detail >= 1))
    throw new Fail('wrong-value', `--level is auto, all or a number from 1, and not ${level}`)
  const style = await styleOf(input, kind)
  const { theme } = style
  const titles = wordsOf(input, 'title', wanted)
  const texts = wordsOf(input, 'text', wanted)
  // A title of the user belongs to one picture. A page and a deck have a place of their own for it.
  const titleOf = (view: View) =>
    titles.own.get(view.id)?.[0] ?? (wanted.length === 1 ? titles.all[0] : undefined)
  const look: DrawOptions = {
    theme,
    fonts: 'atlas',
    width: input.number('width'),
    height: input.number('height'),
  }
  const lookOf = (view: View): DrawOptions => {
    const title = titleOf(view)
    const poster = input.on('poster') || (title !== undefined && (kind === 'svg' || kind === 'png'))
    return {
      ...look,
      frame: poster ? 'poster' : 'figure',
      // Nobody sees this text next to the file, so the picture says its level.
      level: kind === 'svg' || kind === 'png',
      ...(title !== undefined && { title }),
    }
  }

  const missing: { view: string; hints: string[] }[] = []
  const drawn: Drawn[] = []
  for (const view of wanted) {
    const channels = new Set(view.channels.map((c) => c.key))
    const own = Object.fromEntries(Object.entries(encode).filter(([k]) => channels.has(k)))
    let support
    try {
      ;[support] = overview(atlas, [view], () => own)
    } catch (error) {
      throw new Fail('wrong-type', (error as Error).message, [run('help', view.id)], exits.data)
    }
    if (!support.ready) {
      missing.push({ view: view.id, hints: support.missing.map((m) => m.hint) })
      continue
    }
    // A name also works for a setting that needs a capability.
    const mine: Record<string, string> = { ...params }
    const options = { params: mine, encode: own, detail: detail as DrawOptions['detail'] }
    // The text, the title and the notes must be about the picture that the slide gets.
    const slide = () => pictureOf(atlas, slideOf(atlas, { view, options }), style)
    const paint = () =>
      kind === 'pptx'
        ? slide().scene
        : drawScene(atlas, view, { ...lookOf(view), ...options, uid: `v${drawn.length}` })
    let scene: Scene
    try {
      scene = paint()
      const named = scene.params.filter((p) => p.type === 'capability' && mine[p.key] !== undefined)
      for (const p of named) mine[p.key] = capability(atlas.full, mine[p.key], words).id
      if (named.some((p) => mine[p.key] !== params[p.key])) scene = paint()
    } catch (error) {
      if (error instanceof RangeError)
        throw new Fail('wrong-value', error.message + '. Change --width or --height')
      throw error
    }
    const adjusted = check(scene, source, wanted.length === 1 ? Object.entries(mine) : [])
    drawn.push({
      view,
      options,
      scene,
      adjusted,
      doubts: doubts(scene.atlas, view, scene.support),
      title: titleOf(view),
      texts: texts.own.get(view.id) ?? (wanted.length === 1 && kind === 'pptx' ? texts.all : []),
      ...(kind === 'pptx' && { headline: slide().headlines[0]?.text }),
    })
  }
  if (!drawn.length)
    throw new Fail(
      'missing-data',
      missing.length
        ? missing.map((m) => `${m.view} needs more data. ${m.hints.join(' ')}`).join('\n')
        : 'No view has its data',
      [run('views', ...words), run('help', wanted[0]?.id ?? 'views')],
      exits.data,
    )
  if (wanted.length > 1)
    for (const [key] of given)
      if (!drawn.some((d) => d.scene.params.some((p) => p.key === key)))
        throw new Fail('unknown-setting', `None of these views has the setting ${key}`)

  const files = await write(input, source, drawn, {
    look,
    template: style.template,
    place: style,
    kind,
    out,
    every,
    title: titles.all[0],
    texts: texts.all,
  })
  const long = drawn.length <= 6
  const text = drawn.flatMap(({ view, scene, doubts, adjusted, title, headline, texts }) => {
    const used = uses(scene.atlas, scene.support.encoding)
    const set = settings(scene)
    const level = levelOf(scene)
    return [
      `## ${view.title} (${view.id}): ${view.question}`,
      ...(title === undefined && headline ? [`Title: ${line(headline)}`] : []),
      ...scene.findings.slice(0, long ? 12 : 1).map((f) => '- ' + line(f.text)),
      ...doubts.map((d) => `- Doubt: ${d}.`),
      ...(long && level
        ? [`Shows ${level}. One of them can be further from the mean: --level all shows each one.`]
        : []),
      ...(long && used.length ? [`Data (--by): ${used.map(([k, v]) => `${k}=${v}`).join(', ')}.`] : []),
      ...(drawn.length === 1 && set.length ? ['Settings (--set KEY=VALUE):', ...set.map(settingLine)] : []),
      ...(drawn.length > 1 && long && set.length
        ? [`Settings (--set): ${set.map((s) => `${s.key}=${s.value} (${s.can})`).join(', ')}.`]
        : []),
      ...adjusted.map((a) => `Look out: ${a}.`),
      ...(title === undefined ? [] : truthIn(title, scene, `the title of ${view.id}`)),
      ...texts.flatMap((t) => truthIn(t, scene, `the sentence of ${view.id}`)),
      ...(kind === 'html' || kind === undefined || !long ? [] : unnamed(scene)),
      '',
    ]
  })
  if (gap) text.push('gap is the maturity minus the target here: -2 is 2 points below the target.')
  text.push(...readAs(opened))
  // The title of a page or a cover, and its sentences, stand above all pictures.
  const scenes = drawn.map((d) => d.scene)
  const shared = [
    ...(wanted.length > 1 ? titles.all.slice(0, 1).map((t) => [t, 'the title'] as const) : []),
    ...(drawn.some((d) => d.texts.length) && wanted.length === 1 ? [] : texts.all).map(
      (t) => [t, 'a sentence'] as const,
    ),
  ]
  text.push(...shared.flatMap(([t, where]) => checkedByAll(t, scenes, where)))
  text.push(...style.notes.map((n) => `Look out: ${n}`))
  const several = `Give each ${kind === 'pptx' ? 'slide' : 'picture'} its own: --title ${wanted[0].id}="HEADLINE"`
  if (wanted.length > 1 && titles.all.length && (kind === 'svg' || kind === 'png'))
    text.push(`Look out: these pictures do not have the title. ${several}.`)
  if (titles.all.length > 1)
    text.push(
      `Look out: only the first title without a view is used. Not used: ${titles.all.slice(1).join(', ')}.`,
    )
  if (missing.length)
    text.push(
      `Not drawn, because the data is not there: ${missing.map((m) => (missing.length > 6 ? m.view : `${m.view} (${m.hints.join(' ')})`)).join(', ')}.`,
    )
  if (files.length)
    text.push(
      ...files.map(
        (f) => `Wrote ${f.path} (${sizeOf(f.bytes)}${f.slides ? `, ${many(f.slides, 'slide')}` : ''})`,
      ),
    )
  else text.push('No file yet. Add --out with a name that ends in .html, .svg, .png or .pptx.')
  if (kind === 'pptx')
    text.push(
      `Each slide has a headline${drawn.some((d) => d.title === undefined) ? ' (without --title, the answer of the picture)' : ''}, the picture with parts that you can edit, ${drawn.every((d) => d.texts.length) ? 'your sentences' : drawn.some((d) => d.texts.length) ? 'your sentences or the findings' : 'the findings above'} at the side, and speaker notes.` +
        (drawn.length === 1
          ? ' To change it: --title "HEADLINE", --text "SENTENCE" (more than one time), --name "NAME OF THE MODEL", --theme traffic (red to green).'
          : every
            ? ''
            : ` There is one slide for each view${titles.all.length ? ', after the cover' : '. With --title "TEXT", there is also a cover'}. ${several} --text ${wanted[0].id}="SENTENCE". The small heading is the name of the model: --name "TEXT".`),
    )
  if (input.on('text') && (kind === 'svg' || kind === 'png'))
    text.push('Look out: --text works for a page and for slides, so this picture does not have it.')
  if (kind === 'pptx' && drawn.length > 1 && texts.all.length)
    text.push(
      titles.all.length || every
        ? `The cover has: ${texts.all.join(' ')}`
        : `Look out: a sentence needs its slide, such as --text ${wanted[0].id}="SENTENCE", or a cover with --title. The deck does not have: ${texts.all.join(' ')}`,
    )
  if (kind === 'pptx' && files[0].holds) text.push(files[0].holds)
  if (kind === 'html')
    text.push(
      `The page is one file that works without a network${drawn.length > 1 ? ', with one button for each view' : ''}. A reader can point to a capability for its values, select, zoom and change settings. Send it only to people who can see the data.`,
      files[0].holds!,
    )
  return {
    text: out === '-' ? files[0].text! : text.join('\n'),
    data: {
      views: drawn.map(({ view, scene, doubts, adjusted, title, headline }) => ({
        view: view.id,
        question: view.question,
        ...((title ?? headline) && { title: title ?? headline }),
        findings: scene.findings,
        doubts,
        adjusted,
        level: levelOf(scene),
        by: scene.support.encoding,
        settings: settings(scene),
      })),
      missing,
      files: files.map(({ text: _, ...f }) => f),
    },
    next: files.length
      ? []
      : [
          run(
            'draw',
            ...words,
            '--view',
            drawn.map((d) => d.view.id).join(','),
            '--out',
            `${source.title}.html`,
          ),
        ],
  }
}

interface Written {
  path: string
  bytes: number
  slides?: number
  /** What is in a page, and what is not. */
  holds?: string
  text?: string
}

async function write(
  input: Input,
  source: Source,
  drawn: readonly Drawn[],
  {
    look,
    template,
    place,
    kind,
    out,
    every,
    title,
    texts,
  }: {
    look: DrawOptions
    template?: Uint8Array
    /** The place of a picture on the slides. */
    place: Style
    kind?: string
    out?: string
    every: boolean
    title?: string
    texts: readonly string[]
  },
): Promise<Written[]> {
  if (!out) return []
  const { atlas } = source
  if (kind === 'html') {
    const name = title ?? (drawn.length === 1 ? drawn[0].title : undefined)
    const { html, holds, left } = page(
      source,
      drawn,
      look,
      name,
      texts,
      input.on('all-columns') ? 'all' : 'shown',
    )
    const none = left.map((l) => `Look out: the page does not have ${l.id}. ${l.because}`)
    const { length } = holds.left
    const without = length
      ? [
          `It does not have ${length === 1 ? 'the column' : `the ${length} columns`} that no view here uses: ` +
            `${some(holds.left, 6)}. For a page with all columns, add --all-columns.`,
        ]
      : []
    return [{ ...save(out, html, source), holds: [holds.says, ...without, ...none].join('\n') }]
  }
  if (kind === 'pptx') {
    let slides = 0
    // A list of views gives these slides. A title of the user, or all views, gives a cover too.
    const cover = drawn.length > 1 && (every || title !== undefined)
    if (!every) {
      const deck: SavedDeck = {
        version: 1,
        title: title ?? atlas.name,
        ...(texts.length && { subtitle: texts.join(' ') }),
        slides: drawn.map((d) => ({
          ...slideOf(atlas, d),
          // Without a sentence that is true, the question is the title.
          headline: d.title ?? d.headline ?? d.view.question,
          ...(d.title === undefined && d.headline ? {} : { own: true }),
          ...(d.texts.length && { texts: d.texts }),
        })),
      }
      const bytes = await deckBytes(deck, atlas, { theme: look.theme, template, cover, summary: false })
      const holds = deck.slides
        .flatMap((s) => careOf(atlas, s, place)?.says.replace(/^/, `Look out: ${s.id}. `) ?? [])
        .join('\n')
      return [
        { ...save(out, bytes, source), slides: drawn.length + (cover ? 1 : 0), ...(holds && { holds }) },
      ]
    }
    // A model with many capabilities also gets a slide for each domain here.
    const of = (view: View) => drawn.find((d) => d.view === view)
    const bytes = await toDeckBytes(atlas, {
      cover: cover && { ...(title && { title }), ...(texts.length && { subtitle: texts.join(' ') }) },
      title: (view) => of(view)?.title ?? of(view)?.headline,
      findings: (view) => (of(view)?.texts.length ? of(view)!.texts : undefined),
      theme: look.theme,
      template,
      draw: (view) => of(view)?.options,
      onProgress: (_, all) => (slides = all / 2),
    })
    return [{ ...save(out, bytes, source), slides: slides + (cover ? 1 : 0) }]
  }
  const css = input.on('plain') ? undefined : host().fonts
  const svgs = await Promise.all(
    drawn.map(({ scene }) => (input.on('plain') ? toPlainSvg(scene) : toSvg(scene, { css }))),
  )
  if (out === '-') {
    if (svgs.length > 1) throw new Fail('one-view', '--out - gives one view. Give one id to --view')
    return [{ path: '-', bytes: svgs[0].length, text: svgs[0] }]
  }
  // More than one view gives more than one file: `map.svg` becomes `map-iris.svg` and `map-fog.svg`.
  const path = (d: Drawn) =>
    drawn.length === 1 ? out : `${out.slice(0, -extname(out).length)}-${d.view.id}${extname(out)}`
  const data =
    kind === 'png'
      ? await pictures(
          drawn.map(({ scene: { width, height } }, i) => ({ svg: svgs[i], width, height })),
          Math.min(8, Math.max(0.25, input.number('scale') ?? 2)),
        )
      : svgs
  return drawn.map((d, i) => save(path(d), data[i], source))
}

/** Text with a comma between the cells, as Excel and Google Sheets read it. No cell can start a formula. */
const csv = (rows: readonly (readonly string[])[], sign: string) =>
  rows
    .map((r) =>
      r
        .map(withoutFormula)
        .map((v) => (/["\r\n]/.test(v) || v.includes(sign) ? `"${v.replaceAll('"', '""')}"` : v))
        .join(sign),
    )
    .join('\n') + '\n'

/** The rows with one more column for the links, because a text has no second sheet. */
function withNeeds(rows: readonly (readonly string[])[], atlas: Atlas): (readonly string[])[] {
  if (!atlas.written.length) return [...rows]
  const cells = new Map<string, string[]>()
  for (const { from, to, delay } of atlas.written) {
    const cell = from.id + (delay === undefined ? '' : ` (${Math.round(delay * 100) / 100} h)`)
    cells.set(to.id, [...(cells.get(to.id) ?? []), cell])
  }
  const [head, ...body] = rows
  const wide = head.length
  const full = (row: readonly string[], last: string) => [
    ...Array.from({ length: wide }, (_, i) => row[i] ?? ''),
    last,
  ]
  return [full(head, 'Needs'), ...body.map((r) => full(r, cells.get(r[0])?.join('; ') ?? ''))]
}

/** Read a new workbook again, so that nobody else has to, and tell how a person corrects it. */
async function checked(bytes: Uint8Array, atlas: Atlas): Promise<string[]> {
  const again = createAtlas((await openFile(bytes)).model)
  const equal =
    again.total === atlas.total &&
    again.written.length === atlas.written.length &&
    !compareTrees(atlas, again).length &&
    !compareValues(atlas, again).some((v) => v.status === 'changed')
  return [
    ...(equal ? ['Checked: CapViz reads the same names, values, owners and links from this file.'] : []),
    `To correct it in Excel, change a cell or add a row, and save.${atlas.written.length ? ' For a new link, the names under From and To are enough, without the ids.' : ''} Then use draw with this file to make the page again.`,
  ]
}

/** What a model has, and what this kind of file has no place for. */
function missingIn(kind: string, model: ModelInput): string[] {
  const items = Object.values(model.sets ?? {}).flatMap((s) => s.items)
  const text = kind !== 'xlsx'
  return [
    ...(model.baseline ? ['the earlier version'] : []),
    ...(items.some((i) => i.stages || i.mood) ? ['the stages of journeys'] : []),
    ...(text && items.some((i) => i.layer || i.state || i.start !== undefined || i.color)
      ? ['the layers, states, dates and colours of the lists']
      : []),
    ...(text && Object.keys(model.measures ?? {}).length ? ['the units, limits and roles of columns'] : []),
  ]
}

export async function convert(input: Input): Promise<Result> {
  const source = await open(input)
  const { words } = source
  const model = partOf(source.atlas)
  const atlas: Atlas = createAtlas(model)
  const out = input.text('out')
  if (!out)
    throw new Fail(
      'missing-out',
      'Give --out with a file name that ends in .json, .xlsx, .csv or .tsv, or --out - for JSON on stdout',
      [run('help', 'convert')],
    )
  const kind = out === '-' ? 'json' : extname(out).slice(1).toLowerCase()
  const lost = kind === 'json' ? [] : missingIn(kind, model)
  let data: string | Uint8Array
  let formulas: string[] = []
  if (kind === 'json') {
    const { issues: _, ...clean } = model
    data = JSON.stringify(clean, null, 2) + '\n'
  } else if (kind === 'xlsx') data = await toWorkbookBytes(atlas)
  else if (kind === 'csv' || kind === 'tsv') {
    const [sheet] = await readWorkbook(await toWorkbookBytes(atlas))
    const rows = withNeeds(sheet.rows, atlas)
    formulas = rows.flat().filter((v) => withoutFormula(v) !== v)
    data = csv(rows, kind === 'csv' ? ',' : '\t')
  } else
    throw new Fail(
      'unknown-kind',
      `--out ends in .json, .xlsx, .csv or .tsv, and not in ${out}.` +
        (near(kind, ['html', 'svg', 'png', 'pptx'], 1).length ? ' For a picture or slides, use draw.' : ''),
      [run('help', 'convert')],
    )
  if (out === '-') return { text: String(data).trimEnd(), data: JSON.parse(String(data)) as Result['data'] }
  const file = save(out, data, source)
  const text = [
    `Wrote ${file.path} (${sizeOf(file.bytes)}): ${modelCount(atlas)}.`,
    ...(kind === 'xlsx' && atlas.written.length
      ? [
          `The sheet Links has the ${many(atlas.written.length, 'link')}. In each row, To needs From, and stops when From is down for the delay. The first sheet has all the rest.`,
        ]
      : []),
    ...(kind === 'xlsx' ? await checked(data as Uint8Array, atlas) : []),
    ...(formulas.length
      ? [
          `${many(formulas.length, 'text')} ${formulas.length === 1 ? 'starts' : 'start'} as a formula, such as ${line(formulas[0])}. The file has an apostrophe before ${formulas.length === 1 ? 'it' : 'each of them'}, so Excel does not calculate. CapViz reads the text without it.`,
        ]
      : []),
    ...(lost.length
      ? [
          `This kind of file does not keep ${listed(lost)}. JSON keeps all${kind === 'xlsx' || lost.length < 2 ? '' : ', and .xlsx keeps more'}.`,
        ]
      : []),
    ...(source.notes.length
      ? [
          `CapViz made ${many(source.notes.length, 'choice')} about the data. To read them: ${run('inspect', ...words)}`,
        ]
      : []),
  ]
  return { text: text.join('\n'), data: { file, names: atlas.total, lost }, next: [run('inspect', out)] }
}
