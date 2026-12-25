import { Atlas, createAtlas } from '../model/atlas.js'
import { readBands } from '../model/bands.js'
import { ModelError } from '../model/types.js'
import type { AtlasInput, BandsInput } from '../model/types.js'
import { Mounted } from './all.js'
import type { MountOptions } from './mount.js'

/**
 * Register the `<cap-view>` element. It has the attributes `src`, `view`, `theme`, `fonts`, `fit`,
 * `selected`, `controls`, `bands` and `param-…`, and the properties `model` and `options`. The value of
 * `bands` is JSON, such as `{"maturity": [2, 3.5]}`.
 * It sends the events `capselect` and `caphover` with the id in `detail`.
 */
export function defineCapView(name = 'cap-view') {
  const known = customElements.get(name)
  if (known) return known
  class CapView extends HTMLElement {
    static observedAttributes = ['src', 'view', 'theme', 'fonts', 'fit', 'selected', 'controls', 'bands']
    handle: Mounted | null = null
    private data: MountOptions['model']
    private more: MountOptions = {}
    private turn = 0
    private atlas: Atlas | undefined

    connectedCallback() {
      this.style.display ||= 'block'
      if (this.data) this.start()
      else void this.load()
    }
    disconnectedCallback() {
      this.handle?.destroy()
      this.handle = null
    }
    attributeChangedCallback(attribute: string, old: string | null, value: string | null) {
      if (old === value || !this.isConnected) return
      if (attribute === 'src') void this.load()
      else if (attribute === 'selected') this.handle?.select(value)
      else this.handle?.update(this.read())
    }

    get model() {
      return this.data
    }
    set model(value: MountOptions['model']) {
      this.data = value
      if (this.isConnected && value) this.start()
    }
    get options() {
      return this.more
    }
    set options(value: MountOptions) {
      this.more = value
      this.handle?.update(this.read())
    }

    private read(): MountOptions {
      const get = (key: string) => this.getAttribute(key) ?? undefined
      const params: Record<string, string> = {}
      for (const a of this.attributes) if (a.name.startsWith('param-')) params[a.name.slice(6)] = a.value
      const tell = (type: string) => (id: string | null) => {
        this.dispatchEvent(new CustomEvent(type, { detail: id, bubbles: true }))
      }
      return {
        view: get('view') ?? 'map',
        theme: get('theme') as MountOptions['theme'],
        fonts: get('fonts') as MountOptions['fonts'],
        fit: get('fit') as MountOptions['fit'],
        controls: this.hasAttribute('controls'),
        bands: this.limits(),
        params,
        onSelect: tell('capselect'),
        onHover: tell('caphover'),
        ...this.more,
      }
    }
    /** The limits for red, amber and green. The element stays without those that it cannot use. */
    private limits(): MountOptions['bands'] {
      const text = this.getAttribute('bands')
      if (!text) return undefined
      const good: Record<string, BandsInput> = {}
      try {
        for (const [id, bands] of Object.entries(JSON.parse(text) as Record<string, BandsInput>)) {
          const read = readBands(bands, undefined)
          const tell = (code: string, text: string) =>
            this.fail(new ModelError(code, 'The attribute `bands` for ' + id + ' ' + text, id))
          if (typeof read === 'string') tell('invalid-bands', read)
          else if (!this.atlas?.measures.has(id)) tell('unknown-measure', 'has no measure in the model')
          else good[id] = bands
        }
      } catch (error) {
        this.fail(error)
      }
      return good
    }
    private fail(error: unknown) {
      this.dispatchEvent(new CustomEvent('caperror', { detail: error, bubbles: true }))
    }
    private start() {
      this.atlas = this.data && !(this.data instanceof Atlas) ? createAtlas(this.data) : this.data
      const options = { ...this.read(), model: this.atlas }
      if (this.handle) this.handle.update(options)
      else this.handle = new Mounted(this, { ...options, selected: this.getAttribute('selected') })
    }
    private async load() {
      const src = this.getAttribute('src')
      if (!src) return
      const turn = ++this.turn
      try {
        const r = await fetch(new URL(src, document.baseURI))
        if (!r.ok) throw new Error('Could not read ' + src + ' (' + r.status + ')')
        const model = (await r.json()) as AtlasInput
        if (turn === this.turn) this.model = model
      } catch (error) {
        this.fail(error)
      }
    }
  }
  customElements.define(name, CapView)
  return CapView
}
