import type { AtlasInput } from '../model/types.js'
import { Mounted } from './mount.js'
import type { MountOptions } from './mount.js'

/**
 * Register the `<cap-view>` element. It has the attributes `src`, `view`, `theme`, `fonts`, `fit`,
 * `selected`, `controls` and `param-…`, and the properties `model` and `options`.
 * It sends the events `capselect` and `caphover` with the id in `detail`.
 */
export function defineCapView(name = 'cap-view') {
  const known = customElements.get(name)
  if (known) return known
  class CapView extends HTMLElement {
    static observedAttributes = ['src', 'view', 'theme', 'fonts', 'fit', 'selected', 'controls']
    handle: Mounted | null = null
    private data: MountOptions['model']
    private more: MountOptions = {}
    private turn = 0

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
        params,
        onSelect: tell('capselect'),
        onHover: tell('caphover'),
        ...this.more,
      }
    }
    private start() {
      const options = { ...this.read(), model: this.data }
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
        this.dispatchEvent(new CustomEvent('caperror', { detail: error, bubbles: true }))
      }
    }
  }
  customElements.define(name, CapView)
  return CapView
}
