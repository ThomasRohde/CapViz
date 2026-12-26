import { Atlas, createAtlas } from '../model/atlas.js'
import { insideCount } from '../model/count.js'
import type { AtlasInput, Node as Capability } from '../model/types.js'
import { bandOf } from '../model/bands.js'
import { ModelError } from '../model/types.js'
import { MissingDataError, drawView, lacks, sceneMark, toSvg } from '../scene/frame.js'
import type { DrawOptions, Scene, SvgOptions } from '../scene/frame.js'
import { detailed, reach } from '../scene/detail.js'
import type { Detail } from '../scene/detail.js'
import type { Box } from '../scene/geometry.js'
import type { Mark } from '../scene/node.js'
import { mix, readable } from '../scene/color.js'
import { dark, light, makeTheme } from '../scene/theme.js'
import type { ViewId } from '../views/index.js'
import { Data, count, support } from '../views/view.js'
import type { Channel, ParamValues, Support, View } from '../views/view.js'
import { Controls } from './controls.js'
import { toPng } from './files.js'
import type { PngOptions } from './files.js'
import { flight, inside, windowOn } from './fly.js'
import { canMove, movement } from './morph.js'
import type { Movement } from './morph.js'
import { create, patch } from './patch.js'
import { Path } from './path.js'
import { addStyle } from './style.js'

export interface MountOptions extends DrawOptions {
  /** The capabilities: a model as data, or an atlas from `createAtlas`. */
  model?: Atlas | AtlasInput
  /** The same as `model`. */
  atlas?: Atlas | AtlasInput
  view?: ViewId | View
  /** The opened capability. The view shows what is inside. `null` is the full model. */
  focus?: string | null
  /**
   * The line above the view with the path, the levels and the way back. It is there for a large model and for an
   * opened capability. `false` hides it, and `true` also shows it above a small model.
   */
  path?: boolean
  /** The selected capability. It can be at any level, also when only the one above it is visible. */
  selected?: string | null
  /** Capabilities to look at. All others become pale. */
  highlight?: readonly string[] | null
  /** Also draw a ring in this colour round each capability of `highlight`. */
  highlightColor?: string
  /** How much of the others stays when there is a `highlight`, from 0 to 1. The default is 0.16. */
  rest?: number
  /**
   * `false` switches off the zoom of the wheel, the keys and the double click. With `wheel`, the wheel
   * zooms without the Ctrl key. Use it when the view fills the window, so that no page must scroll.
   */
  zoom?: boolean | 'wheel'
  /** Show form controls for the parameters of the view. */
  controls?: boolean
  /** `false` gives a picture without a tooltip, a selection or keys. */
  interactive?: boolean
  /**
   * Show a tooltip, or make your own. A string is shown as text, never as HTML. `all` also gives the values that
   * the view does not show, such as the owner. A function that gives `undefined` for a capability leaves it the
   * tooltip of `all`, and `null` is no tooltip.
   */
  tooltip?:
    | boolean
    | 'all'
    | ((node: Capability, atlas: Atlas, view: View) => string | HTMLElement | null | undefined)
  /** The time of a movement between views in milliseconds. 0 is no movement. */
  motion?: number
  /**
   * Slow movement in a view that nobody touches, such as clouds. The default is true, but never
   * when the computer asks for less motion.
   */
  alive?: boolean
  /**
   * Draw with your own function, for example one that gives the scene of `drawSlide`. The page then shows the same
   * picture as a file. The function gets the options of `draw`, with the settings that a person changed in the page.
   */
  sketch?: (atlas: Atlas, view: View, options: DrawOptions) => Scene
  /** `width` keeps the shape of the view. `box` also fills the height of the element, also when it is very tall. */
  fit?: 'width' | 'box'
  /** The smallest width that a view is drawn for. A smaller element shows a smaller picture. */
  minWidth?: number
  onSelect?: (id: string | null) => void
  onHover?: (id: string | null) => void
  /** After a user opens a capability, or goes back up. */
  onFocus?: (id: string | null) => void
  /** After a user asks for one level more or less. It is `auto` again when the user opens a capability. */
  onDetail?: (detail: Detail) => void
  /** After a user changes a parameter. */
  onParams?: (params: Record<string, string | number>) => void
  /** After each drawing, also when data is missing. */
  onDraw?: (scene: Scene | null, support: Support) => void
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const uids = { next: 0 }

function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  )
}

/** One view in one element of a page. */
export class Mounted {
  /** The last drawing, or null when the view needs more data. */
  scene: Scene | null = null
  /** The part and the level of the model that the view shows now. `atlas.full` is all of it. */
  atlas!: Atlas
  view!: View
  /** The movement between two views, while it runs. */
  transition: Movement | null = null
  readonly stage = document.createElement('div')
  private readonly tip = document.createElement('div')
  private readonly live = document.createElement('div')
  private readonly controls = new Controls((key, value, live) => this.setParam(key, value, !live))
  private readonly uid = 'v' + (uids.next++).toString(36)
  private readonly path = new Path(
    (id) => this.open(id),
    (level) => {
      this.update({ detail: level, motion: this.time(900) })
      this.options.onDetail?.(level)
    },
    (step) => this.zoomBy(step > 0 ? 2 : 0.5),
  )
  private options: MountOptions = {}
  private given: MountOptions['model']
  private whole!: Atlas
  private focused: string | null = null
  private params: ParamValues = {}
  private selected: string | null = null
  private hovered: string | null = null
  private highlighted: readonly string[] | null = null
  private svgEl: SVGSVGElement | null = null
  private mark: Mark | null = null
  /** The visible part: of the sheet in a view that has one, and else of the drawing. */
  private zoom: Box | null = null
  /** The sheet that `zoom` is a part of. */
  private field: { atlas?: Atlas; width: number; height: number } = { width: 0, height: 0 }
  /** The focus that the host gave, or heard about. */
  private told: string | null = null
  private pen = { width: 0, height: 0, minText: 0 }
  private readonly frames = { draw: 0, fly: 0, rest: 0 }
  private size = ''
  private last = { width: 1200 }
  private state!: Support
  private readonly watch: ResizeObserver
  private readonly stop = new AbortController()

  constructor(
    readonly element: HTMLElement,
    options: MountOptions,
  ) {
    addStyle(element)
    element.classList.add('cv-host')
    this.stage.className = 'cv-stage'
    this.tip.className = 'cv-tip'
    this.tip.setAttribute('aria-hidden', 'true')
    this.live.className = 'cv-live'
    this.live.setAttribute('aria-live', 'polite')
    element.replaceChildren(this.path.element, this.stage, this.controls.element, this.live)
    this.listen()
    this.watch = new ResizeObserver(() => {
      // A hidden element keeps its drawing. It gets a new one when it has a size again.
      if (this.svgEl && this.stage.clientWidth && this.measure().key !== this.size) this.render(0)
    })
    this.update({ motion: 0, ...options })
    this.options.motion = options.motion
    this.watch.observe(this.stage)
  }

  /** The view for an id. The entry `@trohde/capviz/base` does not load the list of views, so it needs the view itself. */
  protected find(view: ViewId | View): View {
    if (typeof view !== 'string') return view
    throw new ModelError(
      'unknown-view',
      `@trohde/capviz/base does not know the view ${view} by its id. Import the view from @trohde/capviz/views/${view}, or use @trohde/capviz`,
    )
  }

  /** Change any option. What you leave out keeps its value. */
  update(options: MountOptions): this {
    const old = this.view
    const given = options.model ?? options.atlas
    // A framework sends all options each time. Only what is different needs work.
    const input = given === this.given ? undefined : given
    const quiet = this.scene !== null && this.same(options)
    this.options = { ...this.options, ...options }
    this.element.classList.toggle('cv-alive', this.options.alive !== false)
    if (input) {
      this.given = input
      this.whole = input instanceof Atlas ? input : createAtlas(input)
    }
    if (!this.whole) throw new ModelError('missing-model', 'Give a model to `mount`')
    // During a movement over the deep map, the host does not know the part yet. Another view ends the movement.
    const turns = options.view !== undefined && this.find(options.view) !== old
    const way = turns && (this.land !== null || this.focused !== this.told)
    if (way) {
      this.halt(true)
      clearTimeout(this.frames.rest)
    }
    const moves = 'focus' in options && (way || (options.focus ?? null) !== this.told)
    if (moves) this.focused = this.told = options.focus ?? null
    if (this.focused && !this.whole.full.find(this.focused)) this.focused = null
    this.view = this.find(this.options.view ?? 'map')
    const changed = old !== this.view
    if (changed) this.params = {}
    if (changed || moves) {
      this.zoom = null
      if (!this.view.sheet || changed) this.field = { width: 0, height: 0 }
    }
    if (options.params) this.params = { ...this.params, ...options.params }
    const before = this.selected
    if ('selected' in options) this.selected = options.selected ?? null
    if ('highlight' in options) this.highlighted = options.highlight ?? null
    this.settle()
    if (this.selected && !this.node(this.selected)) this.selected = null
    const other = before !== this.selected
    // A parameter that the host gives is stronger than the selection.
    const fixed = options.params?.[this.view.follows ?? ''] !== undefined
    if ((changed || other) && !fixed) this.follow()
    if (quiet && !changed && moves && this.view.sheet) this.fly(this.focused)
    else if (quiet && !changed && !moves && !(other && this.view.follows)) this.show()
    else this.render(changed || input || moves ? options.motion : (options.motion ?? 0))
    if (way && this.focused !== this.told) {
      this.told = this.focused
      this.options.onFocus?.(this.told)
    }
    return this
  }

  /** True when these options change nothing except the selection, the highlight and the functions. */
  private same(options: MountOptions): boolean {
    const free = [
      ...['alive', 'selected', 'focus', 'highlight', 'highlightColor', 'rest', 'zoom', 'motion', 'tooltip'],
      ...['onSelect', 'onHover', 'onFocus', 'onDetail', 'onParams', 'onDraw'],
    ]
    return Object.entries(options).every(([key, value]) => {
      if (free.includes(key)) return true
      if (key === 'model' || key === 'atlas') return value === this.given
      if (key === 'params')
        // No value takes the old one away.
        return Object.entries(value ?? {}).every(([k, v]) =>
          v === undefined ? this.params[k] === undefined : v === this.scene?.values[k],
        )
      return equal(value, this.options[key as keyof MountOptions])
    })
  }

  /** Select a capability, or nothing. */
  select(id: string | null): this {
    return this.update({ selected: id })
  }

  /**
   * Open a capability: the view shows what is inside, at the best level for its size. A capability with
   * nothing inside opens the one above it. `null` shows the full model again.
   */
  open(id: string | null): this {
    return this.enter(id, true)
  }

  /** `mark` puts the selection on the capability that the reader comes from, on the way up. */
  private enter(id: string | null, mark: boolean): this {
    const node = id === null ? undefined : this.whole.full.find(id)
    if (id !== null && !node) return this
    if (this.view.sheet && this.scene)
      return this.fly(node && !node.children.length ? (node.parent?.id ?? null) : id, mark)
    const top = this.root
    const next = node && !node.children.length ? (node.parent?.id ?? null) : id
    const before = this.focused ?? top
    if ((next ?? top) === before) return this
    this.focused = next === top ? null : next
    const fixed = typeof this.options.detail === 'number'
    if (fixed) this.options.detail = undefined
    this.zoom = null
    this.hovered = null
    const selected = this.selected
    this.settle()
    // On the way up, the selection shows where the reader comes from.
    const from = mark && before && this.atlas.find(before)
    if (from) this.selected = before
    else if (selected && !this.node(selected)) this.selected = null
    if (selected !== this.selected) this.follow()
    this.render(this.time(1000))
    this.live.textContent = this.atlas.name + '. ' + this.path.text
    this.told = this.focused
    this.options.onFocus?.(this.focused)
    if (fixed) this.options.onDetail?.('auto')
    if (selected !== this.selected) this.options.onSelect?.(this.selected)
    return this
  }

  /** Go back to the capability above the opened one. */
  up(): this {
    if (!this.focused) return this.view.sheet ? this.open(null) : this
    return this.open(this.whole.with({ focus: this.focused }).trail.at(-2)?.id ?? null)
  }

  /** Show a capability of any level: open the part of the model where it is visible, and select it. */
  reveal(id: string): this {
    const node = this.whole.full.find(id)
    if (!node) return this
    const above = this.whole.full.path(node).slice(0, -1)
    // The new selection comes at the end. The old one must not tell the host in between that nothing is selected.
    if (this.selected !== id) this.selected = null
    if (this.view.sheet) return this.enter(above.at(-1)?.id ?? null, false).select(id)
    const places = [this.focused, null, ...above.map((n) => n.id)]
    const at = places.findIndex((focus) => this.level(focus).find(id))
    return this.enter(at < 0 ? (above.at(-1)?.id ?? null) : places[at], false).select(id)
  }

  /** Put a thin ring round a capability, for example when the pointer is on it in another view. */
  hint(id: string | null): this {
    if (id !== this.hovered) {
      this.hovered = id
      if (!this.transition) this.show()
    }
    return this
  }

  /** Stop a movement at a part of its time, from 0 to 1. */
  seek(progress: number): this {
    this.transition?.seek(progress)
    return this
  }

  /** Zoom in or out round the middle, or round one capability. */
  zoomBy(factor: number, id?: string): this {
    if (!this.scene) return this
    const b = this.zoom ?? this.all()
    const p = id === undefined ? undefined : this.spot(id)
    const x = p ? p.x + p.width / 2 : b.x + b.width / 2,
      y = p ? p.y + p.height / 2 : b.y + b.height / 2
    const next = this.scaled(factor, x, y, !!p)
    if (this.view.sheet) this.glide(next, () => this.where())
    else this.moveTo(next)
    return this
  }
  zoomReset(): this {
    if (this.view.sheet) return this.open(null)
    this.zoom = null
    this.frame()
    return this
  }

  /** The drawing as an SVG file. */
  svg(options?: SvgOptions): string {
    return toSvg(this.need(), options)
  }
  /** The drawing as a PNG file. */
  png(options?: PngOptions): Promise<Blob> {
    return toPng(this.need(), options)
  }

  destroy() {
    this.halt()
    clearTimeout(this.frames.rest)
    this.controls.stop()
    this.transition?.finish()
    this.watch.disconnect()
    this.stop.abort()
    this.element.classList.remove('cv-host', 'cv-fixed', 'cv-alive')
    this.element.replaceChildren()
  }

  private need() {
    if (!this.scene) throw new MissingDataError(this.state, this.view.title)
    return this.scene
  }

  /** The opened capability, or `null` for the full model. */
  get focus(): string | null {
    return this.focused
  }

  /** The capability that the host opened itself, by the focus of its atlas. */
  private get root() {
    return this.whole.options.focus ?? null
  }

  /** The atlas for a focus, at the level that suits the view, its size and the options. */
  private level(focus: string | null): Atlas {
    const { width, height } = this.measure()
    const part = focus ? this.whole.with({ focus }) : this.whole
    try {
      return detailed(part, this.view, width, height, this.options.detail, this.options.encode)
    } catch {
      // An encoding that does not fit gives its error in the drawing.
      return part
    }
  }

  /** Find the atlas to draw, and show the path above it when the model is large. */
  private settle() {
    const { full } = this.whole
    this.path.element.hidden = !(this.options.path ?? (this.focused !== null || full.total > 200))
    // A sheet always has all of the model. The focus is only the part that is visible.
    this.atlas = this.level(this.view.sheet ? null : this.focused)
    this.stage.classList.toggle('cv-deep', !!this.view.sheet)
  }

  /** The visible capability for an id: itself, or the one above it that stands for it. */
  private node(id: string): Capability | undefined {
    return this.atlas.find(id) ?? this.atlas.visible(id)
  }

  /** How many capabilities are inside this one, when some of them are not visible. */
  private inside(node: Capability) {
    const hidden = this.view.sheet ? this.closed(node) : node.leaves.some((l) => this.atlas.below(l) > 0)
    return hidden ? insideCount(this.atlas, node) : 0
  }

  /** True for a box of a sheet that has others inside, but does not show them at this zoom. */
  private closed(node: Capability) {
    return !!node.children.length && !node.children.some((n) => this.scene?.places.has(n.id))
  }

  private place() {
    if (this.path.element.hidden) return
    const node = this.selected ? this.node(this.selected) : undefined
    const count = node ? this.inside(node) : 0
    const { sheet } = this.view
    this.path.show({
      atlas: sheet && this.focused ? this.whole.with({ focus: this.focused }) : this.atlas,
      last: reach(this.atlas, this.view),
      zoom: sheet && this.scene ? (this.zoom ? this.all().width / this.zoom.width / this.most() : 0) : null,
      root: this.root,
      inside: node && count ? { id: node.id, name: node.short, count } : null,
    })
  }

  /** The selection sets the parameter that follows it. */
  private follow() {
    const key = this.view.follows
    const node = this.selected ? this.node(this.selected) : undefined
    if (key && node)
      this.params = { ...this.params, [key]: (node.leaves.includes(node) ? node : node.leaves[0]).id }
  }

  private measure() {
    const { width, height, frame, fit, minWidth = 860, minText = 0 } = this.options
    this.element.classList.toggle('cv-fixed', fit === 'box')
    const box = this.stage.getBoundingClientRect()
    const w = width ?? Math.max(minWidth, Math.round(box.width) || this.last.width)
    const ratio = frame === 'poster' ? 1.5 : (this.view.aspect ?? 1.75)
    const fills = fit === 'box' && box.width > 0 && box.height > 0
    const h =
      height ?? Math.round(fills ? clamp((w * box.height) / box.width, w * 0.3, w * 3.5) : w / ratio)
    // A narrow element shows a smaller picture, so its names must be larger in the drawing.
    const text = minText && box.width ? +(minText * Math.max(1, w / box.width)).toFixed(1) : minText
    return { width: w, height: h, minText: text, key: [w, h, text].join('x') }
  }

  private render(motion?: number) {
    this.transition?.finish()
    this.halt(true)
    this.settle()
    const { atlas, view } = this
    const theme = makeTheme(this.options.theme, this.options.fonts)
    this.state = support(atlas, view, this.options.encode)
    const host = this.element.style
    host.setProperty('--cv-focus', theme.dark ? '#7FC4FF' : '#1F5FA8')
    host.setProperty('--cv-tip', theme.dark ? '#EAF2F4' : '#102B35')
    host.setProperty('--cv-tip-ink', theme.dark ? '#0C1C24' : '#FFFFFF')
    host.setProperty('--cv-font', theme.fonts.label.family)
    this.place()
    if (!this.state.ready) {
      this.empty(theme.ground, theme.ink)
      return
    }
    let scene = this.fill()
    // The controls of another view take more room or less, and the picture gets the rest.
    const { hidden } = this.controls.element
    this.controls.element.hidden = !this.options.controls
    const other = !!this.options.controls && this.controls.show(atlas, scene.params, scene.values)
    if ((other || hidden === !!this.options.controls) && this.measure().key !== this.size) {
      this.settle()
      scene = this.fill()
    }
    const mark = sceneMark(scene, { ground: false })
    const before = this.scene
    const time = motion ?? this.time(1100)
    const same = before?.view === view && this.svgEl && this.mark
    this.colors(scene.ground, scene.ink)
    this.stage.style.backgroundColor = scene.ground
    this.scene = scene
    if (same && !time) {
      this.stage.classList.add('cv-soft')
      patch(this.svgEl!, this.mark!, mark)
    } else {
      this.stage.classList.remove('cv-soft')
      const old = this.svgEl
      const svg = create(mark) as SVGSVGElement
      svg.classList.add('cv-new')
      this.stage.querySelector('.cv-empty')?.remove()
      if (old && time > 0 && canMove(old, svg)) {
        old.querySelector('.cv-rings')?.remove()
        old.classList.replace('cv-new', 'cv-old')
        this.stage.append(svg)
        this.svgEl = svg
        const move = movement(old, svg, atlas.full, time)
        this.transition = move
        void move.done.then(() => {
          if (this.transition === move) this.transition = null
          this.show()
        })
      } else {
        old?.remove()
        this.stage.prepend(svg)
      }
      this.svgEl = svg
    }
    this.mark = mark
    this.frame()
    this.tip.classList.remove('cv-show')
    if (this.options.interactive !== false) {
      this.stage.tabIndex = 0
      this.stage.setAttribute('role', 'application')
      this.stage.setAttribute(
        'aria-label',
        view.title +
          '. ' +
          scene.description +
          ' Use the arrow keys to go from one capability to the next.',
      )
      if (!this.tip.isConnected) this.stage.append(this.tip)
    } else this.stage.removeAttribute('tabindex')
    if (this.options.controls) this.controls.show(this.atlas, scene.params, scene.values)
    if (!this.transition) this.show()
    this.options.onDraw?.(scene, this.state)
  }

  /** The drawing for the size that the element has now. */
  private fill(): Scene {
    const { width, height, minText, key } = this.measure()
    this.size = key
    if (this.stage.clientWidth) this.last = { width }
    this.pen = { width, height, minText }
    return this.sketch()
  }

  private sketch(): Scene {
    const { atlas, view } = this
    const draw = () =>
      (this.options.sketch ?? drawView)(atlas, view, {
        ...this.options,
        // The part and the level are chosen before, for the same size.
        focus: null,
        detail: atlas.options.level ?? 'all',
        params: this.params,
        ...this.pen,
        window: (view.sheet && this.zoom) || undefined,
        uid: this.uid,
      })
    const scene = draw()
    if (!view.sheet) return scene
    const { width, height } = scene.figure
    const old = this.field
    if (old.atlas === atlas && old.width === width && old.height === height) return scene
    // The sheet is new, or has a new size. Show the same part as before, or else the opened capability.
    this.field = { atlas, width, height }
    const all = { x: 0, y: 0, width, height }
    const id = this.focused
    const to = id ? view.sheet(atlas, width, height).get(id) : all
    const from = !old.atlas ? undefined : id ? view.sheet(old.atlas, old.width, old.height).get(id) : old
    const b = this.zoom
    let next: Box | null = to && id ? windowOn(to, width, height) : null
    if (b && to && from) {
      const at = 'x' in from ? from : { x: 0, y: 0 }
      const middle = {
        x: to.x + ((b.x - at.x) / from.width) * to.width,
        y: to.y + ((b.y + b.height / 2 - at.y) / from.height) * to.height,
      }
      next = windowOn({ ...middle, width: (b.width / from.width) * to.width, height: 0 }, width, height, 0)
    }
    this.zoom = next && next.width < width * 0.999 ? next : null
    return this.zoom || b ? draw() : scene
  }

  /** Draw a sheet again after a step of a zoom. The boxes that stay visible keep their elements. */
  private redraw() {
    if (!this.svgEl || !this.mark || !this.scene) return
    this.transition?.finish()
    this.stage.classList.remove('cv-soft')
    this.stage.classList.toggle('cv-zoomed', !!this.zoom)
    this.scene = this.sketch()
    const mark = sceneMark(this.scene, { ground: false })
    this.svgEl.querySelector('.cv-rings')?.remove()
    patch(this.svgEl, this.mark, mark)
    this.mark = mark
    this.tip.classList.remove('cv-show')
    this.show()
    // The host hears about it when the movement stops.
    clearTimeout(this.frames.rest)
    this.frames.rest = window.setTimeout(() => {
      const heard = this.told
      this.told = this.focused
      if (heard !== this.told) this.options.onFocus?.(this.told)
      this.options.onDraw?.(this.scene, this.state)
    }, 160)
  }

  /** The controls stand on the ground of the view, which can be dark in a light theme. */
  private colors(ground: string, ink: string) {
    const host = this.element.style
    host.setProperty('--cv-ink', ink)
    host.setProperty('--cv-ground', ground)
    host.setProperty('--cv-accent', readable(ground, dark.accent, light.accent))
    host.setProperty('--cv-surface', mix(ground, ink, 0.05))
    host.setProperty('--cv-line', mix(ground, ink, 0.25))
  }

  private empty(ground: string, ink: string) {
    this.svgEl?.remove()
    this.stage.querySelector('.cv-empty')?.remove()
    this.svgEl = this.mark = this.scene = null
    this.size = ''
    this.stage.style.backgroundColor = ground
    this.colors(ground, ink)
    this.hovered = null
    this.tip.classList.remove('cv-show')
    const box = document.createElement('div')
    box.className = 'cv-empty'
    const title = document.createElement('strong')
    title.textContent = this.view.title + lacks(this.state)
    box.append(
      title,
      ...this.state.missing.map((m) => {
        const p = document.createElement('p')
        p.textContent = m.elsewhere ? m.hint : m.label + ': ' + m.hint
        return p
      }),
    )
    this.stage.prepend(box)
    this.controls.element.hidden = true
    this.options.onDraw?.(null, this.state)
  }

  /** A movement for this drawing, or none when the user asks for less motion. */
  private time(standard: number) {
    if (this.options.motion !== undefined) return this.options.motion
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : standard
  }

  private setParam(key: string, value: string | number, settle = true) {
    this.params = { ...this.params, [key]: value }
    if (this.view.follows === key && this.selected !== value) {
      this.selected = String(value)
      this.options.onSelect?.(this.selected)
    }
    this.render(settle ? this.time(700) : 0)
    this.options.onParams?.({ ...this.scene?.values })
  }

  // Selection and highlight ---------------------------------------------------------------------

  /** The elements that stand for a capability here: its own, those of its group, or those below it. */
  private elements(id: string): Element[] {
    const all = (x: string) => [
      ...(this.svgEl?.querySelectorAll('.cv-figure [data-cap="' + CSS.escape(x) + '"]') ?? []),
    ]
    const own = all(id)
    if (own.length) return own
    const node = this.node(id)
    if (node && node.id !== id) return this.elements(node.id)
    if (this.view.sheet) {
      let up = node?.parent
      while (up && !this.scene?.places.has(up.id)) up = up.parent
      return up ? all(up.id) : []
    }
    for (let n = node?.parent ?? null; n; n = n.parent) {
      const up = all(n.id)
      if (up.length && node!.leaves.includes(node!)) return up
    }
    return (node?.leaves ?? []).filter((l) => l !== node).flatMap((l) => all(l.id))
  }

  private show() {
    const svg = this.svgEl
    if (!svg || !this.scene) return
    svg.querySelector('.cv-rings')?.remove()
    for (const el of svg.querySelectorAll('.cv-on')) el.classList.remove('cv-on')
    const lit = this.highlighted
    svg.classList.toggle('cv-dim', !!lit?.length)
    svg.style.setProperty('--cv-rest', String(clamp(this.options.rest ?? 0.16, 0, 1)))
    if (lit?.length) {
      const own = new Set(lit.flatMap((id) => this.elements(id)))
      const nodes = lit.flatMap((id) => this.node(id)?.leaves ?? []).flatMap((l) => this.elements(l.id))
      for (const el of [...own, ...nodes]) el.classList.add('cv-on')
      svg.classList.toggle('cv-groups', !svg.querySelector('.cv-figure [data-cap]:not([data-group])'))
    }
    const rings = document.createElementNS(svg.namespaceURI, 'g') as SVGGElement
    rings.setAttribute('class', 'cv-rings')
    if (this.view.sheet) {
      // A box can be larger than the visible part.
      const f = this.scene.figure
      const clip = document.createElementNS(svg.namespaceURI, 'clipPath')
      const area = document.createElementNS(svg.namespaceURI, 'rect')
      clip.id = this.uid + '-rings'
      for (const [k, v] of Object.entries({
        x: f.x - 3,
        y: f.y - 3,
        width: f.width + 6,
        height: f.height + 6,
      }))
        area.setAttribute(k, String(v))
      clip.append(area)
      rings.append(clip)
      rings.setAttribute('clip-path', 'url(#' + clip.id + ')')
    }
    const add = (id: string, color: string, width: number) => {
      const under = this.scene!.ground
      for (const el of this.elements(id)) {
        const shape = el.querySelector<SVGGraphicsElement>('[data-mark]') ?? (el as SVGGraphicsElement)
        const root = svg.getScreenCTM(),
          own = shape.getScreenCTM()
        if (!root || !own) continue
        const m = root.inverse().multiply(own)
        const b = shape.getBBox()
        for (const [stroke, wide] of [
          [under, width + 3],
          [color, width],
        ] as const) {
          let ring: SVGGraphicsElement
          if (shape.hasAttribute('data-mark')) {
            ring = shape.cloneNode(false) as SVGGraphicsElement
            for (const a of [
              'data-mark',
              'opacity',
              'fill-opacity',
              'stroke-opacity',
              'stroke-dasharray',
              'style',
              'filter',
            ])
              ring.removeAttribute(a)
          } else {
            ring = document.createElementNS(svg.namespaceURI, 'rect') as SVGGraphicsElement
            for (const [k, v] of Object.entries({
              x: b.x - 3,
              y: b.y,
              width: b.width + 6,
              height: b.height,
              rx: 4,
            }))
              ring.setAttribute(k, String(v))
          }
          ring.setAttribute('transform', 'matrix(' + [m.a, m.b, m.c, m.d, m.e, m.f].join(' ') + ')')
          ring.setAttribute('fill', 'none')
          ring.setAttribute('stroke', stroke)
          ring.setAttribute('stroke-width', String(wide))
          ring.setAttribute('stroke-linejoin', 'round')
          ring.setAttribute('vector-effect', 'non-scaling-stroke')
          rings.append(ring)
        }
      }
    }
    if (lit && this.options.highlightColor) for (const id of lit) add(id, this.options.highlightColor, 2.6)
    if (this.selected) add(this.selected, this.scene.dark ? '#FFFFFF' : this.scene.ink, 3)
    if (this.hovered && this.hovered !== this.selected) add(this.hovered, this.scene.ink, 1.6)
    if (rings.querySelector('[vector-effect]')) svg.append(rings)
    this.place()
  }

  // Zoom ----------------------------------------------------------------------------------------

  /** All of the drawing, or all of the sheet. */
  private all(): Box {
    const { width, height } = this.view.sheet ? this.field : this.scene!
    return { x: 0, y: 0, width, height }
  }
  /** The place of a capability in the units of `zoom`. */
  private spot(id: string): Box | undefined {
    if (!this.view.sheet) return this.scene!.places.get(id)
    return this.view.sheet(this.atlas, this.field.width, this.field.height).get(id)
  }
  /** How many times larger a drawing can be. In a sheet, the smallest box can fill most of the view. */
  private most(): number {
    if (!this.view.sheet) return 12
    const { width, height } = this.field
    return this.atlas.memo(['most', this.view.id, width, height].join('|'), () => {
      const small = this.atlas.leaves.reduce((a, l) => Math.min(a, this.spot(l.id)?.width ?? a), width)
      return Math.max(4, width / small / 1.5)
    })
  }

  private frame() {
    if (!this.scene || !this.svgEl) return
    const { width, height } = this.scene
    const b = (!this.view.sheet && this.zoom) || { x: 0, y: 0, width, height }
    this.svgEl.setAttribute('viewBox', [b.x, b.y, b.width, b.height].map((v) => +v.toFixed(2)).join(' '))
    this.stage.classList.toggle('cv-zoomed', !!this.zoom)
  }
  /** The visible part after a zoom that keeps one point in its place, or puts it in the middle. */
  private scaled(factor: number, x: number, y: number, center = false): Box {
    const all = this.all()
    const b = this.zoom ?? all
    const width = clamp(b.width / factor, all.width / this.most(), all.width)
    const k = width / b.width
    const height = b.height * k
    const next = {
      x: center ? x - width / 2 : x - (x - b.x) * k,
      y: center ? y - height / 2 : y - (y - b.y) * k,
      width,
      height,
    }
    return inside(next, all.width, all.height)
  }
  private moveTo(b: Box) {
    const all = this.all()
    this.zoom = b.width >= all.width * 0.999 ? null : inside(b, all.width, all.height)
    if (!this.view.sheet) return this.frame()
    this.halt()
    this.frames.draw = requestAnimationFrame(() => {
      this.focused = this.where()
      this.redraw()
    })
  }

  /** The capability that fills most of the visible part of a sheet. */
  private where(): string | null {
    const b = this.zoom
    if (!b) return null
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2
    let id: string | null = null
    for (let nodes = this.atlas.domains; ; ) {
      const n = nodes.find((q) => {
        const p = this.spot(q.id)!
        return x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height
      })
      if (!n?.children.length) return id
      const p = this.spot(n.id)!
      const wide = Math.min(p.x + p.width, b.x + b.width) - Math.max(p.x, b.x),
        high = Math.min(p.y + p.height, b.y + b.height) - Math.max(p.y, b.y)
      if (wide * high < b.width * b.height * 0.5) return id
      id = n.id
      nodes = n.children
    }
  }

  /** Move over a sheet to one capability, or to all of it. */
  private fly(id: string | null, mark = false): this {
    const all = this.all()
    const place = id === null ? undefined : this.spot(id)
    // On the way up, the selection shows where the reader comes from.
    const from = this.focused ? this.whole.full.find(this.focused) : undefined
    const above = from ? this.whole.full.path(from).slice(0, -1) : []
    const back = id === null || above.some((n) => n.id === id)
    if (mark && from && back && !this.under(this.selected, from)) {
      this.selected = from.id
      this.options.onSelect?.(from.id)
    }
    return this.glide(place ? windowOn(place, all.width, all.height) : all, () => (place ? id : null))
  }
  private under(id: string | null, node: Capability) {
    const own = id === null ? undefined : this.whole.full.find(id)
    return !!own && this.whole.full.path(own).some((n) => n.id === node.id)
  }

  /** Goes to the end of a movement over a sheet. */
  private land: (() => void) | null = null
  /** Stop a movement over a sheet: at its end, or where it is. */
  private halt(end = false) {
    cancelAnimationFrame(this.frames.draw)
    cancelAnimationFrame(this.frames.fly)
    if (end) this.land?.()
    this.land = null
  }
  /** The movement to another part of a sheet. */
  private glide(to: Box, end: () => string | null): this {
    const all = this.all()
    const way = flight(this.zoom ?? all, to)
    const time = way.length < 0.01 ? 0 : this.time(clamp(way.length * 450, 350, 1600))
    const show = (b: Box) => (this.zoom = b.width >= all.width * 0.999 ? null : b)
    let begin = 0
    this.halt()
    this.land = () => {
      show(to)
      this.focused = end()
      this.land = null
    }
    const step = (now: number) => {
      begin ||= now
      const t = time > 0 ? clamp((now - begin) / time, 0, 1) : 1
      if (t < 1) {
        show(inside(way.at(t * t * (3 - 2 * t)), all.width, all.height))
        this.focused = this.where()
      } else this.land?.()
      this.redraw()
      if (t < 1) this.frames.fly = requestAnimationFrame(step)
      else {
        const name = this.focused ? this.whole.full.find(this.focused)?.name : this.whole.name
        this.live.textContent = name + '. ' + this.path.text
      }
    }
    if (time > 0) this.frames.fly = requestAnimationFrame(step)
    else step(1)
    return this
  }

  /** A place of the pointer in the units of `zoom`. */
  private point(e: { clientX: number; clientY: number }) {
    const m = this.svgEl!.getScreenCTM()!.inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    if (!this.view.sheet) return { x: p.x, y: p.y }
    const f = this.scene!.figure,
      b = this.zoom ?? this.all()
    const k = b.width / f.width
    return { x: b.x + (p.x - f.x) * k, y: b.y + (p.y - f.y) * k }
  }

  // Pointer and keys ----------------------------------------------------------------------------

  private listen() {
    const { stage } = this
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      f: (e: HTMLElementEventMap[K]) => void,
      options = {},
    ) => stage.addEventListener(type, f, { signal: this.stop.signal, ...options })
    const active = () => this.options.interactive !== false && !!this.scene && !this.transition
    const capAt = (e: Event) =>
      (e.target as Element).closest?.('[data-cap]')?.getAttribute('data-cap') ?? null
    const pointers = new Map<number, { x: number; y: number }>()
    let moved = false,
      spread = 0,
      first: string | null = null

    on('pointermove', (e) => {
      if (!active()) return
      const last = pointers.get(e.pointerId)
      if (last && (this.zoom || (this.view.sheet && pointers.size === 2))) {
        const dx = e.clientX - last.x,
          dy = e.clientY - last.y
        if (moved || Math.hypot(dx, dy) > 4) {
          moved = true
          stage.classList.add('cv-drag')
          const from = this.point({ clientX: last.x, clientY: last.y }),
            to = this.point(e)
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (pointers.size === 2) {
            const [a, b] = [...pointers.values()]
            const now = Math.hypot(a.x - b.x, a.y - b.y)
            const mid = this.point({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 })
            if (spread) this.moveTo(this.scaled(now / spread, mid.x, mid.y))
            spread = now
          } else if (this.zoom)
            this.moveTo({ ...this.zoom, x: this.zoom.x + from.x - to.x, y: this.zoom.y + from.y - to.y })
          this.hover(null)
          return
        }
      }
      if (e.pointerType === 'mouse') this.hover(capAt(e), e)
    })
    on('pointerleave', () => this.hover(null))
    on('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      moved = false
      spread = 0
    })
    for (const type of ['pointerup', 'pointercancel'] as const)
      addEventListener(
        type,
        (e) => {
          pointers.delete(e.pointerId)
          spread = 0
          stage.classList.remove('cv-drag')
        },
        { signal: this.stop.signal },
      )
    on('click', (e) => {
      if (!active() || moved) return
      const set = (e.target as Element).closest('[data-set]')?.getAttribute('data-set')
      if (set) {
        const at = set.indexOf('=')
        this.setParam(set.slice(0, at), set.slice(at + 1))
        return
      }
      const id = capAt(e)
      // The second click of a double click opens what the first one selected.
      if (e.detail > 1 && opens(first)) return
      first = id
      this.choose(id === this.selected ? null : id)
      if (id) this.hover(id, e)
    })
    const opens = (id: string | null) => {
      const node = id ? this.node(id) : undefined
      if (this.view.sheet) return !!node?.children.length && node.id !== this.focused
      return !!node && this.inside(node) > 0
    }
    const zooms = () => active() && this.options.zoom !== false
    on('dblclick', (e) => {
      if (this.options.interactive !== false && this.scene && opens(first)) {
        this.open(first)
        return
      }
      if (!zooms()) return
      if (this.view.sheet) {
        const above = first ? this.node(first)?.parent : null
        if (above && above.id !== this.focused) this.open(above.id)
        return
      }
      const p = this.point(e)
      this.moveTo(this.scaled(this.zoom ? 1e-3 : 2.4, p.x, p.y))
    })
    on(
      'wheel',
      (e) => {
        const plain = !(e.ctrlKey || e.metaKey)
        if (!zooms() || (plain && this.options.zoom !== 'wheel')) return
        e.preventDefault()
        const p = this.point(e)
        const step = e.deltaMode ? 0.05 : plain ? 0.0022 : 0.006
        this.moveTo(this.scaled(Math.exp(-e.deltaY * step), p.x, p.y))
      },
      { passive: false },
    )
    on('keydown', (e) => {
      // A key does not wait for the movement. The picture goes to its end at once.
      if (this.transition && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        this.transition.finish()
        this.transition = null
        this.show()
      }
      if (!active()) return
      const ways: Record<string, [number, number]> = {
        ArrowRight: [1, 0],
        ArrowLeft: [-1, 0],
        ArrowDown: [0, 1],
        ArrowUp: [0, -1],
      }
      const way = ways[e.key]
      if (way && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const next = this.next(this.hovered ?? this.selected, way)
        if (next) this.hover(next)
      } else if ((e.key === 'Enter' || e.key === ' ') && this.hovered)
        if (this.hovered === this.selected && opens(this.hovered)) this.open(this.hovered)
        else this.choose(this.hovered === this.selected ? null : this.hovered)
      else if (e.key === 'Backspace' && this.focused) this.up()
      else if (e.key === 'Escape' && (this.selected || this.hovered || this.zoom)) {
        this.hover(null)
        if (this.zoom) this.zoomReset()
        else this.choose(null)
      } else if (zooms() && (e.key === '+' || e.key === '=')) this.zoomBy(1.5, this.hovered ?? undefined)
      else if (zooms() && e.key === '-') this.zoomBy(1 / 1.5)
      else return
      e.preventDefault()
      e.stopPropagation()
    })
    on('blur', () => this.hover(null))
  }

  /** The nearest capability in one direction. */
  private next(from: string | null, [dx, dy]: [number, number]): string | null {
    const s = this.scene!
    const leaves = [...s.places].filter(([id]) => {
      const node = this.atlas.find(id)
      // One that is outside the opened part has no node here.
      if (!node && !this.atlas.visible(id)) return true
      // A closed box of a sheet counts as one capability.
      return !!node && (node.leaves.includes(node) || (!!this.view.sheet && this.closed(node)))
    })
    const places = leaves.length ? leaves : [...s.places]
    const start = from ? s.places.get(from) : undefined
    const mid = (b: Box) => [b.x + b.width / 2, b.y + b.height / 2]
    if (!start)
      return (
        places.sort(
          (a, b) => mid(a[1])[1] * 2 + mid(a[1])[0] - (mid(b[1])[1] * 2 + mid(b[1])[0]),
        )[0]?.[0] ?? null
      )
    const [x, y] = mid(start)
    let best: string | null = null,
      low = Infinity
    for (const [id, b] of places) {
      if (id === from) continue
      const [u, v] = mid(b)
      const ahead = (u - x) * dx + (v - y) * dy
      const aside = Math.abs((u - x) * dy) + Math.abs((v - y) * dx)
      if (ahead < 1 || ahead < aside * 0.35) continue
      const cost = ahead + aside * 2.2
      if (cost < low) {
        low = cost
        best = id
      }
    }
    return best
  }

  private choose(id: string | null) {
    if (id === this.selected) return
    // A picture can also show a capability outside the opened part. Go to the part where it is.
    if (id && !this.node(id) && this.whole.full.find(id)) {
      this.hover(null)
      this.reveal(id)
      this.options.onSelect?.(id)
      return
    }
    this.selected = id
    this.options.onSelect?.(id)
    const key = this.view.follows
    const node = id ? this.node(id) : undefined
    const leaf = node && (node.leaves.includes(node) ? node : node.leaves[0])
    if (key && leaf && this.params[key] !== leaf.id) this.setParam(key, leaf.id)
    else this.show()
  }

  private hover(id: string | null, at?: MouseEvent) {
    const change = id !== this.hovered
    if (change) {
      this.hovered = id
      this.show()
      this.options.onHover?.(id)
    }
    const node = id ? (this.node(id) ?? this.whole.full.find(id)) : undefined
    if (!node || !this.scene || this.options.tooltip === false) {
      this.tip.classList.remove('cv-show')
      return
    }
    if (change || !this.tip.childNodes.length) {
      const content = this.describe(node)
      if (!content) {
        this.tip.classList.remove('cv-show')
        return
      }
      this.tip.replaceChildren(content)
    }
    const stage = this.stage.getBoundingClientRect()
    let x: number, y: number
    if (at) {
      x = at.clientX - stage.left
      y = at.clientY - stage.top
    } else {
      const b = this.elements(node.id)[0]?.getBoundingClientRect()
      if (!b) return
      x = b.right - stage.left
      y = b.top - stage.top + b.height / 2
      this.live.textContent = spoken(this.tip)
    }
    const w = this.tip.offsetWidth,
      h = this.tip.offsetHeight
    const left = x + 16 + w > stage.width - 6 ? x - 16 - w : x + 16
    this.tip.style.transform =
      'translate(' +
      clamp(left, 6, Math.max(6, stage.width - w - 6)) +
      'px,' +
      clamp(y + 14, 6, Math.max(6, stage.height - h - 6)) +
      'px)'
    this.tip.classList.add('cv-show')
  }

  private describe(node: Capability): globalThis.Node | null {
    const make = this.options.tooltip
    if (typeof make === 'function') {
      const own = make(node, this.atlas, this.view)
      if (own !== undefined) return typeof own === 'string' ? document.createTextNode(own) : own
    }
    const box = document.createElement('div')
    const el = (tag: string, text: string) => {
      const e = document.createElement(tag)
      e.textContent = text
      return e
    }
    box.append(el('b', node.name))
    const path = this.atlas.path(node).slice(0, -1)
    if (path.length) box.append(el('small', path.map((p) => p.name).join(' / ')))
    const data = new Data(this.atlas, this.view, this.state.encoding, this.options.bands)
    const own = [...(this.scene?.notes.get(node.id) ?? []), ...facts(data, node)]
    const rows =
      make === 'all' || typeof make === 'function'
        ? [...own, ...others(this.atlas, this.view, node, new Set(own.map(([k]) => k)))]
        : own
    if (rows.length) {
      const dl = document.createElement('dl')
      for (const [k, v] of rows) dl.append(el('dt', k), el('dd', v))
      box.append(dl)
    }
    const inside = this.inside(node)
    if (inside)
      box.append(
        el(
          'p',
          count(inside, 'capability') +
            ' inside.' +
            (matchMedia('(hover: hover)').matches ? ' Double-click to open.' : ''),
        ),
      )
    return box
  }
}

/** The words of the tooltip for a screen reader, with a pause between its parts. */
const spoken = (tip: HTMLElement) => {
  const parts = [...tip.querySelectorAll('b, small, dt, dd, p')]
  const say = (e: Element) => e.textContent!.trim() + (e.localName === 'dt' ? ': ' : '. ')
  return parts.length ? parts.map(say).join('').replaceAll('.. ', '. ').trim() : (tip.textContent ?? '')
}

/** What the current view knows about one capability, as pairs of a label and a value. */
export const facts = (data: Data, node: Capability) => values(data, data.view.channels, node)

function values(
  data: Data,
  channels: readonly Pick<Channel, 'key' | 'kind'>[],
  node: Capability,
): [string, string][] {
  const rows: [string, string][] = []
  const { atlas } = data
  for (const ch of channels) {
    if (!data.has(ch.key)) continue
    if (ch.kind === 'measure' || ch.kind === 'measures')
      for (const id of [data.encoding[ch.key]].flat()) {
        const m = atlas.measures.get(id)
        if (!m || rows.some((r) => r[0] === m.label)) continue
        const v = atlas.value(m, node)
        if (m.type === 'number' || m.type === 'date') {
          const value = atlas.number(m, node)
          const { bands, text } = data.bind(m)
          // The name of the band is there for a reader who does not see the difference between two colours.
          const band = bands && value !== undefined ? ' (' + bandOf(bands, value).label + ')' : ''
          rows.push([m.label, text(value) + band])
        } else if (m.type === 'series') {
          if (Array.isArray(v) && v.length)
            rows.push(['Highest ' + m.label.toLowerCase(), data.bind(m).text(Math.max(...(v as number[])))])
        } else if (v !== undefined)
          rows.push([m.label, m.categories.find((c) => c.value === String(v))?.label ?? String(v)])
      }
    else if (ch.kind === 'set') {
      const set = data.set(ch.key)!
      const own = new Set(node.leaves)
      const items = set.items.filter((i) => i.nodes.some((x) => own.has(x)))
      if (items.length)
        rows.push([
          set.label,
          items.length > 2 ? String(items.length) : items.map((i) => i.name).join(', '),
        ])
    } else if (ch.kind === 'links') {
      const { needs, neededBy } = atlas.partners(node)
      rows.push(['Needs', String(needs.size)], ['Is needed by', String(neededBy.size)])
    }
  }
  return rows
}

/** Values that a view does not show. A model can have many, so only the first ones are here. */
function others(atlas: Atlas, view: View, node: Capability, shown: ReadonlySet<string>) {
  const measures = [...atlas.measures.values()].filter((m) => m.type === 'number' || m.type === 'category')
  const known = ['maturity', 'target', 'importance', 'cost', 'people', 'risk']
  const ids = [
    ...measures.filter((m) => known.includes(m.role ?? '')),
    ...measures.filter((m) => !m.role && m.coverage > 0),
  ].map((m) => m.id)
  const sets = [...atlas.sets.values()]
    .filter((s) => s.role === 'units' || s.role === 'systems')
    .map((s) => s.id)
  const channels = [
    ...sets.map((key) => ({ key, kind: 'set' as const })),
    { key: ' values', kind: 'measures' as const },
  ]
  const encoding = { ...Object.fromEntries(sets.map((id) => [id, id])), ' values': ids }
  return values(new Data(atlas, view, encoding), channels, node)
    .filter(([k, v]) => !shown.has(k) && v !== 'no data')
    .slice(0, 8)
}

/** The element for a view. A text is a selector of CSS. */
export function target(element: HTMLElement | string): HTMLElement {
  const el = typeof element === 'string' ? document.querySelector<HTMLElement>(element) : element
  if (!el) throw new ModelError('missing-element', 'No element fits ' + String(element))
  return el
}
