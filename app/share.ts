import { draw, embedFonts, toPng, toSvg } from 'capviz'
import type { Atlas, DrawOptions, ModelInput, Mounted } from 'capviz'
import { copy, el, get, light, save, toast } from './dom.js'

export interface Shared {
  atlas: Atlas
  model: ModelInput
  handle: Mounted
  options: DrawOptions
  /** The file of the sample, or null for a model of the user. */
  file: string | null
}

let fonts: Promise<string> | null = null

export function files(now: () => Shared) {
  get('share').addEventListener('click', (e) => {
    const kind = (e.target as HTMLElement).dataset.file
    if (!kind) return
    get('share').hidePopover()
    void run(kind, now()).catch((error: unknown) =>
      toast(error instanceof Error ? error.message : String(error)),
    )
  })
}

async function run(kind: string, { atlas, model, handle, options, file }: Shared) {
  if (kind === 'link')
    return copy(
      location.href,
      file
        ? 'The link is on the clipboard'
        : 'The link is on the clipboard. Your data is only in this browser, so send the model file too',
    )
  const base = (atlas.name + ' ' + handle.view.title + (kind.startsWith('poster') ? ' poster' : ''))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
  if (kind === 'model')
    return save(
      atlas.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-') + '.json',
      new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' }),
    )
  const css = await (fonts ??= embedFonts('../fonts/fonts.css'))
  const scene = kind.startsWith('poster')
    ? draw(atlas, handle.view, { ...options, frame: 'poster', width: 1440, height: 960 })
    : handle.scene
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
      return `import { readFileSync, writeFileSync } from 'node:fs'\nimport { draw, toSvg } from 'capviz'\n\nconst model = JSON.parse(readFileSync('${src}', 'utf8'))\nconst scene = draw(model, '${handle.view.id}', {\n${list.split('\n').slice(1).join('\n')}  frame: 'poster',\n})\n\nwriteFileSync('${handle.view.id}.svg', toSvg(scene))\nconsole.log(scene.findings.map((f) => f.text).join('\\n'))\n`
    if (kind === 'element') {
      const params = Object.entries(options.params ?? {})
        .map(([k, v]) => `\n  param-${k}="${v}"`)
        .join('')
      return `<script type="module">\n  import { defineCapView } from 'capviz'\n  defineCapView()\n</script>\n\n<cap-view\n  src="${src}"\n  view="${handle.view.id}"${options.theme === 'dark' ? '\n  theme="dark"' : ''}${params}\n  controls\n></cap-view>\n`
    }
    return `import { mount } from 'capviz'\nimport model from './${src}' with { type: 'json' }\n\nconst view = mount('#map', {\n  model,\n${list}  controls: true,\n  onSelect: (id) => console.log(id),\n})\n\n// Later: each capability moves to its new place.\nview.update({ view: '${handle.view.id === 'territory' ? 'iris' : 'territory'}' })\n`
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
