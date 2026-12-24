import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import {
  createAtlas,
  draw as drawScene,
  makeTheme,
  overview,
  toDeckBytes,
  toPlainSvg,
  toSvg,
  toWorkbookBytes,
  readWorkbook,
  themes,
} from '../capviz.js'
import type { Atlas, DrawOptions, Encoding, ModelInput, Scene, ThemeInput, View } from '../capviz.js'
import type { Input } from './args.js'
import { viewFor } from './choose.js'
import { capability, columnsOf, measureOf, open, partOf, save, setOf, sizeOf } from './files.js'
import type { Source } from './files.js'
import { Fail, exits, host, line, listed, many, meant, near, number, run } from './kit.js'
import type { Result } from './kit.js'
import { page } from './page.js'
import type { Shown } from './page.js'
import { pictures } from './png.js'
import { doubts, levelOf, uses } from './shape.js'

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
        const found = measureOf(atlas, w) ?? setOf(atlas, w)
        if (found) return found.id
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

function themeOf(input: Input): ThemeInput | undefined {
  const word = input.text('theme')
  if (word === undefined || Object.hasOwn(themes, word)) return word as ThemeInput | undefined
  if (!word.endsWith('.json'))
    throw new Fail(
      'unknown-theme',
      `There is no theme ${word}. There is: ${Object.keys(themes).join(', ')}, or a JSON file with your colours.`,
      [run('help', 'library/colours-and-fonts')],
    )
  try {
    const theme = JSON.parse(readFileSync(word, 'utf8')) as ThemeInput
    makeTheme(theme)
    return theme
  } catch (error) {
    throw new Fail('unknown-theme', `The theme ${word} is not correct: ${(error as Error).message}`)
  }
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
const settings = (scene: Scene) =>
  scene.params.map((p) => {
    const can =
      p.type === 'range'
        ? `${p.min} to ${p.max}`
        : p.type === 'choice'
          ? p.options
              .slice(0, 6)
              .map((o) => o.value || '""')
              .join(', ') + (p.options.length > 6 ? ' …' : '')
          : 'an id'
    return { key: p.key, value: scene.values[p.key], label: p.label, can }
  })

interface Drawn extends Shown {
  scene: Scene
  adjusted: string[]
}

export async function draw(input: Input): Promise<Result> {
  const source = await open(input)
  const { atlas, words } = source
  const out = input.text('out')
  const kind = out === '-' ? 'svg' : out && extname(out).slice(1).toLowerCase()
  if (kind !== undefined && !['svg', 'png', 'html', 'pptx'].includes(kind))
    throw new Fail(
      'unknown-kind',
      `--out ends in .html (a live page), .svg, .png or .pptx (slides), and not in ${out}` +
        (['pdf', 'jpg', 'jpeg', 'webp'].includes(kind) ? '. Make a .png, or print the .html page.' : ''),
      [run('help', 'draw')],
    )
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
  const theme = themeOf(input)
  const look: DrawOptions = {
    theme,
    fonts: 'atlas',
    width: input.number('width'),
    height: input.number('height'),
    frame: input.on('poster') ? 'poster' : 'figure',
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
    let scene: Scene
    try {
      scene = drawScene(atlas, view, { ...look, ...options, uid: `v${drawn.length}` })
      const named = scene.params.filter((p) => p.type === 'capability' && mine[p.key] !== undefined)
      for (const p of named) mine[p.key] = capability(atlas.full, mine[p.key], words).id
      if (named.some((p) => mine[p.key] !== params[p.key]))
        scene = drawScene(atlas, view, { ...look, ...options, uid: `v${drawn.length}` })
    } catch (error) {
      if (error instanceof RangeError)
        throw new Fail('wrong-value', error.message + '. Change --width or --height')
      throw error
    }
    const adjusted = check(scene, source, wanted.length === 1 ? Object.entries(mine) : [])
    drawn.push({ view, options, scene, adjusted, doubts: doubts(scene.atlas, view, scene.support) })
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

  const files = await write(input, source, drawn, { look, kind, out, every })
  const long = drawn.length <= 4
  const text = drawn.flatMap(({ view, scene, doubts, adjusted }) => {
    const used = uses(scene.atlas, scene.support.encoding)
    const set = settings(scene)
    const level = levelOf(scene)
    return [
      `## ${view.title} (${view.id}): ${view.question}`,
      ...scene.findings.slice(0, long ? 12 : 1).map((f) => '- ' + line(f.text)),
      ...doubts.map((d) => `- Doubt: ${d}.`),
      ...(long && level ? [`Shows ${level}.`] : []),
      ...(long && used.length ? [`Data (--by): ${used.map(([k, v]) => `${k}=${v}`).join(', ')}.`] : []),
      ...(long && set.length
        ? [`Settings (--set): ${set.map((s) => `${s.key}=${s.value} (${s.can})`).join(', ')}.`]
        : []),
      ...adjusted.map((a) => `Look out: ${a}.`),
      '',
    ]
  })
  if (missing.length)
    text.push(
      `Not drawn, because ${missing.length === 1 ? 'it needs' : 'they need'} more data: ${missing.map((m) => m.view).join(', ')}.`,
    )
  if (files.length)
    text.push(
      ...files.map(
        (f) => `Wrote ${f.path} (${sizeOf(f.bytes)}${f.slides ? `, ${many(f.slides, 'slide')}` : ''})`,
      ),
    )
  else text.push('No file yet. Add --out with a name that ends in .html, .svg, .png or .pptx.')
  if (kind === 'html')
    text.push('The page is live and holds the model. Send it only to people who can see the data.')
  const [first] = drawn
  return {
    text: out === '-' ? files[0].text! : text.join('\n'),
    data: {
      views: drawn.map(({ view, scene, doubts, adjusted }) => ({
        view: view.id,
        question: view.question,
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
      ? drawn.length === 1
        ? [run('help', first.view.id)]
        : []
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
  text?: string
}

async function write(
  input: Input,
  source: Source,
  drawn: readonly Drawn[],
  { look, kind, out, every }: { look: DrawOptions; kind?: string; out?: string; every: boolean },
): Promise<Written[]> {
  if (!out) return []
  const { atlas } = source
  if (kind === 'html') return [save(out, page(source, drawn, look, input.text('title')), source)]
  if (kind === 'pptx') {
    let slides = 0
    const cover = drawn.length > 1
    const title = input.text('title')
    const bytes = await toDeckBytes(atlas, {
      // Without a list, the deck leaves out a view that has no data at the level of a slide.
      ...(every ? {} : { views: drawn.map((d) => d.view) }),
      cover: cover && (title ? { title } : {}),
      ...(drawn.length === 1 && { parts: false }),
      theme: look.theme,
      draw: (view) => drawn.find((d) => d.view === view)?.options,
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

/** Text with a comma between the cells, as Excel and Google Sheets read it. */
const csv = (rows: readonly (readonly string[])[], sign: string) =>
  rows
    .map((r) =>
      r.map((v) => (/["\r\n]/.test(v) || v.includes(sign) ? `"${v.replaceAll('"', '""')}"` : v)).join(sign),
    )
    .join('\n') + '\n'

/** The rows with one more column for the links, because a text has no second sheet. */
function withNeeds(rows: readonly (readonly string[])[], atlas: Atlas): (readonly string[])[] {
  if (!atlas.links.length) return [...rows]
  const cells = new Map<string, string[]>()
  for (const { from, to, delay } of atlas.links) {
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
  if (kind === 'json') {
    const { issues: _, ...clean } = model
    data = JSON.stringify(clean, null, 2) + '\n'
  } else if (kind === 'xlsx') data = await toWorkbookBytes(atlas)
  else if (kind === 'csv' || kind === 'tsv') {
    const [sheet] = await readWorkbook(await toWorkbookBytes(atlas))
    data = csv(withNeeds(sheet.rows, atlas), kind === 'csv' ? ',' : '\t')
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
    `Wrote ${file.path} (${sizeOf(file.bytes)}): ${many(atlas.total, 'name')} in ${many(atlas.domains.length, atlas.topLevel)}.`,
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
