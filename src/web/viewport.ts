import type { Bounds, Layout } from '../index.js'
import { renderSvg } from '../index.js'

type Point = { x: number; y: number }
export class Viewport {
  scale = 1
  x = 0
  y = 0
  width = 1
  height = 1
  paperWidth = 1
  paperHeight = 1
  fitted = true
  scene: HTMLElement
  onMove: () => void = () => {}
  onActive: () => void = () => {}
  onFit: () => void = () => {}
  onPick: (id: string) => void = () => {}
  constructor(public pane: HTMLElement) {
    this.scene = pane.querySelector('.scene')!
    pane.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.onActive()
        const r = pane.getBoundingClientRect()
        const delta = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY
        this.zoom(
          this.scale * Math.exp(-delta * 0.0016),
          e.clientX - r.left - pane.clientWidth / 2,
          e.clientY - r.top - pane.clientHeight / 2,
        )
      },
      { passive: false },
    )
    const touches = new Map<number, Point>()
    let pick: { id: string; x: number; y: number } | undefined
    pane.onpointerdown = (e) => {
      if (e.button !== 0) return
      this.onActive()
      const hit = (e.target as Element).closest('g[data-id]')?.getAttribute('data-id')
      pick = hit && !touches.size ? { id: hit, x: e.clientX, y: e.clientY } : undefined
      pane.setPointerCapture(e.pointerId)
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    pane.onpointermove = (e) => {
      const prev = touches.get(e.pointerId)
      if (!prev) return
      const x = e.clientX,
        y = e.clientY
      if (pick && Math.hypot(x - pick.x, y - pick.y) > 4) pick = undefined
      const other = [...touches.entries()].find(([id]) => id !== e.pointerId)?.[1]
      if (other) {
        const from = Math.hypot(prev.x - other.x, prev.y - other.y)
        const to = Math.hypot(x - other.x, y - other.y)
        const r = pane.getBoundingClientRect()
        if (from > 3 && to > 3)
          this.zoom(
            (this.scale * to) / from,
            other.x - r.left - r.width / 2,
            other.y - r.top - r.height / 2,
          )
      } else if (!pick) {
        this.fitted = false
        this.x += x - prev.x
        this.y += y - prev.y
        this.update()
      }
      touches.set(e.pointerId, { x, y })
    }
    pane.onpointerup = (e) => {
      if (pick && touches.size === 1 && Math.hypot(e.clientX - pick.x, e.clientY - pick.y) <= 4)
        this.onPick(pick.id)
      pick = undefined
      touches.delete(e.pointerId)
    }
    pane.onlostpointercapture = pane.onpointercancel = (e) => {
      touches.delete(e.pointerId)
      pick = undefined
    }
    pane.ondblclick = () => this.onFit()
    pane.onfocus = () => this.onActive()
    pane.onkeydown = (e) => {
      if (e.key === '+' || e.key === '=') this.zoom(this.scale * 1.25)
      if (e.key === '-') this.zoom(this.scale / 1.25)
      if (e.key === '0') this.onFit()
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        this.x += e.key === 'ArrowRight' ? -40 : e.key === 'ArrowLeft' ? 40 : 0
        this.y += e.key === 'ArrowDown' ? -40 : e.key === 'ArrowUp' ? 40 : 0
        this.fitted = false
        this.update()
      }
    }
  }
  set(map: Layout, frame: boolean) {
    this.width = map.width
    this.height = map.height
    const aspect = map.options.frame.width / map.options.frame.height
    this.paperWidth = frame ? Math.max(map.width, map.height * aspect) : map.width
    this.paperHeight = frame ? this.paperWidth / aspect : map.height
    Object.assign(this.scene.style, {
      width: this.paperWidth + 48 + 'px',
      height: this.paperHeight + 48 + 'px',
    })
    this.scene.innerHTML = renderSvg(map)
    const svg = this.scene.firstElementChild as SVGSVGElement
    Object.assign(svg.style, {
      position: 'absolute',
      left: (this.paperWidth - map.width) / 2 + 24 + 'px',
      top: (this.paperHeight - map.height) / 2 + 24 + 'px',
    })
    this.scene.classList.toggle('show-frame', frame)
  }
  get fitScale() {
    const m = this.pane.clientWidth < 600 ? 22 : 48
    return Math.max(
      0.000001,
      Math.min(
        (this.pane.clientWidth - m) / (this.paperWidth + 48),
        (this.pane.clientHeight - m) / (this.paperHeight + 48),
      ),
    )
  }
  fit(scale = this.fitScale) {
    this.x = 0
    this.y = 0
    this.fitted = true
    this.scale = scale
    this.update(false)
  }
  zoom(scale: number, px = 0, py = 0) {
    const next = Math.max(0.000001, Math.min(16, scale))
    this.x = px + (this.x - px) * (next / this.scale)
    this.y = py + (this.y - py) * (next / this.scale)
    this.scale = next
    this.fitted = false
    this.update()
  }
  focus(b: Bounds) {
    this.scale = Math.max(
      this.fitScale,
      Math.min(
        2.5,
        (this.pane.clientWidth - 30) / (b.width + 32),
        (this.pane.clientHeight - 30) / (b.height + 32),
      ),
    )
    this.x = (this.width / 2 - b.x - b.width / 2) * this.scale
    this.y = (this.height / 2 - b.y - b.height / 2) * this.scale
    this.fitted = false
    this.update()
  }
  follow(other: Viewport) {
    this.scale = other.scale
    this.x = other.x
    this.y = other.y
    this.fitted = other.fitted
    this.update(false)
  }
  update(emit = true) {
    const x = (this.pane.clientWidth - this.scale * (this.paperWidth + 48)) / 2 + this.x
    const y = (this.pane.clientHeight - this.scale * (this.paperHeight + 48)) / 2 + this.y
    this.scene.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + this.scale + ')'
    if (emit) this.onMove()
  }
}
