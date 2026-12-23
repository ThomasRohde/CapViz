// The opening and the story share one stage. The scroll position chooses the
// two views and the point between them. Nothing here knows how a view is made.
import { between, css, fit, mix, read, rgba } from './stage.js'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const rest = () => new Promise((done) => (window.requestIdleCallback ?? setTimeout)(done, { timeout: 400 }))
const calm = matchMedia('(prefers-reduced-motion: reduce)')

export class Story {
  // load(view) gets the code of a view, and make(host, view, params) draws it in a host element and
  // returns { svg, box, ground, ink, update(params) }.
  constructor({ root, load, make, order, color, opening, chapters }) {
    this.root = root
    this.load = load
    this.make = make
    this.order = order
    this.color = color
    this.opening = opening
    this.chapters = chapters
    this.stage = root.querySelector('.stage')
    this.layers = root.querySelector('.layers')
    this.canvas = root.querySelector('canvas')
    this.ctx = this.canvas.getContext('2d')
    this.steps = [...root.querySelectorAll('.step')]
    this.words = this.steps.map((step) => step.querySelector('.words'))
    this.scenes = new Map()
    this.coming = new Map()
    this.turn = 0
    this.turned = -Infinity
    this.paused = calm.matches
    this.size()
    const room = new ResizeObserver(() => {
      // A stage in a hidden frame has no size. It keeps its drawings.
      if (this.stage.clientWidth < 200) return
      this.size()
      for (const [key, scene] of this.scenes) {
        const pane = this.pane(scene.chapter)
        const change = scene.size.height / scene.size.width / (pane.h / pane.w)
        if (Math.abs(change - 1) < 0.06) this.settle(scene)
        else this.scenes.set(key, this.draw(scene.host, key, scene.chapter))
      }
      this.wake()
    })
    room.observe(this.stage)
    // The heading moves up when the words below it grow, for example when the voice button appears.
    for (const part of this.words[0].children) room.observe(part)
    addEventListener('scroll', () => this.wake(), { passive: true })
  }

  size() {
    this.w = this.stage.clientWidth
    this.h = this.stage.clientHeight
    this.phone = this.w <= 820
    const d = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = this.w * d
    this.canvas.height = this.h * d
    this.ctx.setTransform(d, 0, 0, d, 0, 0)
  }

  pane({ key, role }) {
    const { w, h } = this
    if (this.phone) {
      // The picture gets the room between the bar and the heading.
      const step = Math.max(
        0,
        this.steps.findIndex((s) => s.dataset.view === key),
      )
      const room = this.words[step].firstElementChild.offsetTop - 92
      return { x: 10, y: 74, w: w - 20, h: Math.max(140, Math.min(room, h * 0.62)) }
    }
    if (role === 'opening') return { x: w * 0.45, y: 70, w: w * 0.54, h: h - 140 }
    return { x: w * 0.41, y: 78, w: w * 0.57, h: h - 104 }
  }

  // Draw a view, and read its outlines a moment later. Between the two, the page can answer the reader.
  scene(chapter) {
    // Two turns can ask for the same view while it is on its way.
    const { key } = chapter
    if (!this.coming.has(key)) {
      const scene = this.bring(chapter)
      scene.catch(() => this.coming.delete(key))
      this.coming.set(key, scene)
    }
    return this.coming.get(key)
  }

  async bring(chapter) {
    const { key } = chapter
    await this.load(chapter.view)
    const host = document.createElement('div')
    host.dataset.scene = chapter.view
    this.layers.append(host)
    this.scenes.set(key, this.draw(host, key, chapter))
    this.wake()
    await rest()
    this.trace(this.scenes.get(key))
  }

  // The library lays each view out again for the shape of the pane.
  draw(host, key, chapter) {
    const pane = this.pane(chapter)
    const width = this.phone ? 700 : chapter.role === 'opening' ? 1000 : 1080
    const size = { width, height: Math.round((width * pane.h) / pane.w) }
    const scene = Object.assign(this.make(host, chapter.view, chapter.params ?? {}, size), {
      key,
      chapter,
      host,
      size,
      stale: true,
    })
    this.settle(scene)
    return scene
  }

  // The outlines are only for the movement from one view to the next. A new drawing makes them stale.
  trace(scene) {
    if (!scene.stale) return
    scene.marks = read(scene.svg, this.color, scene.colors)
    scene.stale = false
  }

  // Find the place of a drawing on the stage.
  settle(scene) {
    scene.place = fit(scene.box, this.pane(scene.chapter), scene.chapter.grow ?? 1)
    const { s, x, y } = scene.place
    const { style } = scene.svg
    style.left = x + scene.box.x * s + 'px'
    style.top = y + scene.box.y * s + 'px'
    style.width = scene.box.width * s + 'px'
    style.height = scene.box.height * s + 'px'
  }

  wake() {
    if (this.frame) return
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0
      this.render(now)
    })
  }

  // Which two scenes, and how far between them?
  where(now) {
    const { h } = this
    const tops = this.steps.map((s) => s.getBoundingClientRect())
    let i = 0
    while (i < tops.length - 1 && tops[i + 1].top < h) i++
    // The next chapter starts its movement when its text enters, and stops when the text is in the middle.
    const t = i === 0 ? 0 : clamp((h - tops[i].top) / h)
    const hold = clamp((-tops[i].top - h * 0.05) / (tops[i].height - h * 1.35))
    const inside = i === 0 && tops[0].bottom > h
    if (i === 0) {
      const n = this.opening.length
      const a = this.opening[this.turn % n].key
      const b = this.opening[(this.turn + 1) % n].key
      const k = this.turned > 0 ? clamp((now - this.turned) / 2100) : 0
      return { a, b: k ? b : a, t: k, i, hold: 0, inside }
    }
    const a = i === 1 ? this.opening[this.turn % this.opening.length].key : this.chapters[i - 2].key
    return { a, b: this.chapters[i - 1].key, t, i, hold, inside }
  }

  render(now) {
    const { a, b, t, i, hold } = this.where(now)
    const A = this.scenes.get(a)
    const B = this.scenes.get(b)
    if (!A || !B) return
    // A turn of the opening ends here.
    if (i === 0 && t === 1) {
      this.turn++
      this.turned = -Infinity
      this.onturn?.(this.opening[this.turn % this.opening.length])
    }
    if (i > 0 && this.turned > 0) this.turned = -Infinity
    for (const c of this.chapters) {
      const scene = this.scenes.get(c.key)
      if (!scene?.chapter.drive) continue
      const value = c.key === b && t >= 1 ? hold : c.key === b ? 0 : c.key === a ? 1 : null
      if (value === null) continue
      const step = c.drive(value)
      if (step.id === scene.step) continue
      scene.step = step.id
      scene.update(step.params)
      this.settle(scene)
      scene.stale = true
      step.tell?.(scene)
    }
    const cut = calm.matches
    const k = cut ? Math.round(t) : t
    for (const scene of this.scenes.values()) {
      let alpha = 0
      if (a === b) alpha = scene.key === a ? 1 : 0
      else if (scene.key === a) alpha = cut ? +(k === 0) : clamp(1 - k / 0.14)
      else if (scene.key === b) alpha = cut ? +(k === 1) : clamp((k - 0.86) / 0.14)
      if (alpha === scene.alpha) continue
      scene.alpha = alpha
      scene.host.style.visibility = alpha ? 'visible' : 'hidden'
      scene.host.style.opacity = alpha
    }
    this.ctx.clearRect(0, 0, this.w, this.h)
    if (a !== b && k > 0 && k < 1) {
      this.trace(A)
      this.trace(B)
      between(this.ctx, A, B, k, this.order)
    }
    const blend = a === b ? 0 : clamp((k - 0.34) / 0.3)
    const ground = css(mix(rgba(A.ground), rgba(B.ground), blend))
    if (ground !== this.ground) {
      this.ground = ground
      this.root.style.setProperty('--stage-ground', ground)
      const ink = blend < 0.5 ? A.ink : B.ink
      this.root.style.setProperty('--stage-ink', ink)
      this.onground?.(ground, ink)
    }
    if (this.phone || this.words[0].style.opacity) this.clear()
    const at = this.steps[i]
    if (at !== this.at) {
      this.at = at
      this.onstep?.(i)
    }
    if (i === 0 && this.turned > 0) this.wake()
  }

  // On a phone the picture is above the words. The words fade when they start to move up to it.
  clear() {
    for (const words of this.words)
      words.style.opacity = this.phone ? clamp(1 + words.getBoundingClientRect().top / 110).toFixed(2) : ''
  }

  async start() {
    await this.scene(this.opening[0])
    this.onturn?.(this.opening[0])
    for (const c of [this.opening[1], ...this.chapters]) {
      await rest()
      await this.scene(c)
    }
    this.ready = true
    setInterval(() => {
      const seen = this.stage.getBoundingClientRect().bottom > 0 && !document.hidden
      if (this.paused || calm.matches || !seen || this.turned > 0 || this.where(0).i !== 0) return
      this.next()
    }, 4200)
  }

  // The opening shows its next view. The drawing starts only now, so the first seconds stay free.
  async next() {
    if (this.turned > 0) return
    try {
      await this.scene(this.opening[(this.turn + 1) % this.opening.length])
    } catch {
      // Without a network, the view of now stays. The next turn tries again.
      return
    }
    if (this.turned > 0) return
    this.turned = performance.now()
    this.wake()
  }
}
