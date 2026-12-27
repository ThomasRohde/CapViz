import { draw, embedFonts, toDeck, toPng, toSvg, toWorkbook } from '@trohde/capviz'
import type {
  Atlas,
  DrawOptions,
  Encoding,
  ModelInput,
  MountOptions,
  Mounted,
  Scene,
  View,
} from '@trohde/capviz'
import { copy, el, get, light, save, toast } from './dom.js'

export interface Shared {
  atlas: Atlas
  model: ModelInput
  handle: Mounted
  options: DrawOptions & Pick<MountOptions, 'sketch'>
  /** The measures that the user picked for a view. */
  encode: (view: View) => Encoding | undefined
  /** The file of the sample, or null for a model of the user. */
  file: string | null
}

/** The files that need the headline, the deck or the template. `app/send.ts` makes them. */
export const actions: Record<string, (shared: Shared) => Promise<unknown>> = {}

let fonts: Promise<string> | null = null
/** A deck takes some seconds. A second click during that time does not start it again. */
let busy = false

export function files(now: () => Shared) {
  // A person must know what the link can do before the person sends it.
  get('share').addEventListener('beforetoggle', () => (get('share-link').hidden = !!now().file))
  get('share').addEventListener('click', (e) => {
    const kind = (e.target as HTMLElement).closest<HTMLElement>('[data-file]')?.dataset.file
    if (!kind) return
    get('share').hidePopover()
    if (busy) return toast('The last file is not ready yet')
    busy = true
    void run(kind, now())
      .catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)))
      .finally(() => (busy = false))
  })
}

const fileName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')

/** A presentation with all views that have their data. */
async function present({ atlas, handle, options, encode }: Shared) {
  const { theme } = options
  const picture = get<HTMLInputElement>('share-shapes').checked ? ('shapes' as const) : ('svg' as const)
  // Each view takes the depth that it can show.
  const file = await toDeck(options.focus ? atlas.with({ focus: options.focus }) : atlas, {
    theme,
    picture,
    draw: (view) => ({
      encode: encode(view),
      // The view on the screen keeps its settings, such as the month or the capability.
      ...(view.id === handle.view.id ? { params: options.params } : {}),
    }),
    onProgress: (done, total, title) =>
      toast('Making the deck, ' + Math.round((100 * done) / total) + '%. ' + title, true),
  })
  save(fileName(atlas.name) + '.pptx', file)
  toast('The PowerPoint file is ready')
}

/** The height of the line of text that says the level. */
const levelLine = 20
/**
 * The picture on the screen, for a file. It says its level, because nobody sees there the line that is above the view.
 * That line of text takes its own height, so the picture stays the same.
 */
export function fileScene(atlas: Atlas, scene: Scene | null, options: Shared['options']): Scene | null {
  if (!scene) return null
  // The map with only the capabilities of a filter has no levels.
  if (options.sketch) return scene
  const { atlas: shows, view, width, height, values } = scene
  const { level } = shows.options
  // The complete model needs no line. The deep map has all levels, and the file keeps the part that is on the screen.
  if (view.sheet || (level === undefined && !options.focus)) return scene
  const look = { ...options, detail: level ?? ('all' as const), params: values, level: true }
  return draw(atlas, view, { ...look, width, height: height + levelLine })
}

async function run(kind: string, shared: Shared) {
  if (actions[kind]) return actions[kind](shared)
  const { atlas, model, handle, options, file } = shared
  if (kind === 'link')
    return copy(
      location.href,
      file ? 'The link is on the clipboard' : 'The link is on the clipboard. It works only in this browser',
    )
  const base = fileName(atlas.name + ' ' + handle.view.title + (kind.startsWith('poster') ? ' poster' : ''))
  if (kind === 'model')
    return save(
      fileName(atlas.name) + '.json',
      new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' }),
    )
  if (kind === 'workbook') return save(fileName(atlas.name) + '.xlsx', await toWorkbook(model))
  if (kind === 'deck') return present(shared)
  const css = await (fonts ??= embedFonts('../fonts/fonts.css'))
  const scene = kind.startsWith('poster')
    ? (options.sketch ?? draw)(atlas, handle.view, {
        ...options,
        frame: 'poster',
        width: 1440,
        height: 960,
      })
    : fileScene(atlas, handle.scene, options)
  if (!scene) return toast('This view needs more data')
  if (kind.endsWith('svg'))
    save(base + '.svg', new Blob([toSvg(scene, { css })], { type: 'image/svg+xml' }))
  else save(base + '.png', await toPng(scene, { css, scale: 2 }))
}

/** The code for exactly what is on the screen. */
export class Code {
  private readonly dialog = get<HTMLDialogElement>('code')
  constructor(private readonly now: () => Shared) {
    light(this.dialog)
    get('code-open').addEventListener('click', () => this.show('page'))
  }

  private text(kind: string) {
    const { handle, options, file } = this.now()
    const src = file?.split('/').pop() ?? 'my-model.json'
    const list = Object.entries({
      view: handle.view.id,
      focus: options.focus,
      detail: options.detail === 'auto' ? undefined : options.detail,
      theme: options.theme,
      params: options.params,
      encode: options.encode,
    })
      .filter(([, v]) => v && (typeof v !== 'object' || Object.keys(v).length) && v !== 'light')
      .map(
        ([k, v]) =>
          '  ' +
          k +
          ': ' +
          JSON.stringify(v)
            .replace(/"([a-z][\w]*)":/gi, ' $1: ')
            .replace(/,(?=\S)/g, ', ')
            .replace(/\}/g, ' }')
            .replace(/"/g, "'") +
          ',\n',
      )
      .join('')
    if (kind === 'node')
      return `import { readFileSync, writeFileSync } from 'node:fs'\nimport { draw, toSvg } from '@trohde/capviz'\n\nconst model = JSON.parse(readFileSync('${src}', 'utf8'))\nconst scene = draw(model, '${handle.view.id}', {\n${list.split('\n').slice(1).join('\n')}  frame: 'poster',\n})\n\nwriteFileSync('${handle.view.id}.svg', toSvg(scene))\nconsole.log(scene.findings.map((f) => f.text).join('\\n'))\n`
    if (kind === 'element') {
      const params = Object.entries(options.params ?? {})
        .map(([k, v]) => `\n  param-${k}="${v}"`)
        .join('')
      return `<script type="module">\n  import { defineCapView } from '@trohde/capviz'\n  defineCapView()\n</script>\n\n<cap-view\n  src="${src}"\n  view="${handle.view.id}"${options.theme === 'dark' ? '\n  theme="dark"' : ''}${params}\n  controls\n></cap-view>\n`
    }
    return `import { mount } from '@trohde/capviz'\nimport model from './${src}' with { type: 'json' }\n\nconst view = mount('#map', {\n  model,\n${list}  controls: true,\n  onSelect: (id) => console.log(id),\n})\n\n// Later: each capability moves to its new place.\nview.update({ view: '${handle.view.id === 'territory' ? 'iris' : 'territory'}' })\n`
  }

  private show(kind: string) {
    const text = this.text(kind)
    const tabs: [string, string][] = [
      ['page', 'In a page'],
      ['element', 'As an element'],
      ['node', 'In Node'],
    ]
    this.dialog.replaceChildren(
      el('h2', { id: 'code-title' }, 'The code for this view'),
      el(
        'div',
        { class: 'tabs' },
        ...tabs.map(([k, t]) =>
          el(
            'button',
            { type: 'button', 'aria-pressed': String(k === kind), onclick: () => this.show(k) },
            t,
          ),
        ),
      ),
      el('pre', { tabindex: 0 }, el('code', {}, text)),
      el(
        'div',
        { class: 'own-more' },
        el(
          'button',
          {
            type: 'button',
            class: 'solid',
            onclick: () => void copy(text, 'The code is on the clipboard'),
          },
          'Copy',
        ),
      ),
      el(
        'button',
        { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => this.dialog.close() },
        '×',
      ),
    )
    if (!this.dialog.open) this.dialog.showModal()
  }
}
