import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'

export interface Movement {
  readonly animations: readonly Animation[]
  /** The full time in milliseconds. */
  readonly duration: number
  /** Stop at a part of the movement, from 0 to 1. */
  seek(progress: number): void
  play(): void
  finish(): void
  readonly done: Promise<void>
}

interface Shape {
  el: SVGGraphicsElement
  id: string
  group: boolean
  box: DOMRect
}
const shapesOf = (svg: SVGSVGElement) => {
  const list: Shape[] = []
  for (const el of svg.querySelectorAll<SVGGraphicsElement>('.cv-figure [data-mark]')) {
    const cap = el.closest('[data-cap]')
    if (!cap) continue
    const box = el.getBoundingClientRect()
    if (box.width > 0 || box.height > 0)
      list.push({ el, id: cap.getAttribute('data-cap')!, group: cap.hasAttribute('data-group'), box })
  }
  return list
}

const marks = (svg: SVGSVGElement) => svg.querySelectorAll('.cv-figure [data-mark]').length
/**
 * A browser moves some hundred shapes well. With thousands it stands still for seconds, and nobody can follow so many
 * boxes. Then the next picture is there at once.
 */
export const canMove = (before: SVGSVGElement, after: SVGSVGElement) => marks(before) + marks(after) <= 1200

const byId = (list: readonly Shape[]) => {
  const map = new Map<string, Shape[]>()
  for (const s of list) map.set(s.id, [...(map.get(s.id) ?? []), s])
  return map
}

/** A small box in the middle of another one. A part comes out of its group, or goes into it. */
const middle = (b: DOMRect | undefined) => {
  const k = 0.3
  return (
    b &&
    new DOMRect(b.x + (b.width * (1 - k)) / 2, b.y + (b.height * (1 - k)) / 2, b.width * k, b.height * k)
  )
}

/** The transform that puts an element in another box of the screen. */
function towards(el: SVGGraphicsElement, from: DOMRect, to: DOMRect) {
  const up = (el.parentNode as SVGGraphicsElement).getScreenCTM()!
  const own = up.inverse().multiply(el.getScreenCTM()!)
  const sx = to.width / Math.max(from.width, 0.5),
    sy = to.height / Math.max(from.height, 0.5)
  const move = new DOMMatrix([sx, 0, 0, sy, to.x - from.x * sx, to.y - from.y * sy])
  const parent = DOMMatrix.fromMatrix(up)
  const text = (m: DOMMatrix) =>
    'matrix(' + [m.a, m.b, m.c, m.d, m.e, m.f].map((v) => +v.toFixed(5)).join(',') + ')'
  const mine = DOMMatrix.fromMatrix(own)
  return { rest: text(mine), away: text(parent.inverse().multiply(move).multiply(parent).multiply(mine)) }
}

/** The elements that do not hold a shape in movement. They fade as one. */
function rest(svg: SVGSVGElement, moving: ReadonlySet<Element>) {
  const holds = new Set<Element>()
  for (const m of moving)
    for (let e = m.parentElement; e && e !== svg.parentElement; e = e.parentElement) holds.add(e)
  const out: Element[] = []
  const walk = (el: Element) => {
    for (const c of el.children) {
      if (c.tagName === 'defs' || c.tagName === 'style' || moving.has(c)) continue
      if (holds.has(c)) walk(c)
      else out.push(c)
    }
  }
  walk(svg)
  return out
}

let registered = false
/** One number for each drawing sets the opacity of all that does not move. */
function register() {
  if (registered || !CSS.registerProperty) return
  registered = true
  CSS.registerProperty({ name: '--cv-fade', syntax: '<number>', inherits: true, initialValue: '1' })
}

/**
 * Move each capability from its place in one drawing to its place in the next one. A capability that
 * is not in one of the two drawings comes out of its group, or goes into it.
 */
export function movement(
  before: SVGSVGElement,
  after: SVGSVGElement,
  atlas: Atlas,
  duration: number,
): Movement {
  register()
  const olds = shapesOf(before),
    news = shapesOf(after)
  const oldById = byId(olds),
    newById = byId(news)
  const up = (id: string, map: ReadonlyMap<string, Shape[]>) => {
    for (let n = atlas.find(id)?.parent ?? null; n; n = n.parent) {
      const s = map.get(n.id)
      if (s) return s[0].box
    }
    return undefined
  }
  const down = (id: string, map: ReadonlyMap<string, Shape[]>) => {
    const boxes: DOMRect[] = []
    // The next drawing can show any level below this one.
    const walk = (nodes: readonly Node[]) => {
      for (const n of nodes) {
        const s = map.get(n.id)
        if (s) boxes.push(s[0].box)
        else walk(n.children)
      }
    }
    walk(atlas.find(id)?.children ?? [])
    if (!boxes.length) return undefined
    const x = Math.min(...boxes.map((b) => b.left)),
      y = Math.min(...boxes.map((b) => b.top))
    return new DOMRect(
      x,
      y,
      Math.max(...boxes.map((b) => b.right)) - x,
      Math.max(...boxes.map((b) => b.bottom)) - y,
    )
  }
  const animations: Animation[] = []
  const total = Math.max(1, atlas.domains.length - 1)
  const wait = (id: string) => ((atlas.find(id)?.tone ?? 0) / total) * 0.26 * duration
  const long = duration * 0.74
  const curve = 'cubic-bezier(.62,.02,.18,1)'
  // A custom property in each keyframe keeps the work in one place. With hundreds of layers on the
  // graphics card, some browsers draw an old frame.
  const add = (el: Element, frames: Keyframe[], delay = 0, time = duration) =>
    animations.push(
      el.animate(
        frames.map((f, i) => ({ '--cv-step': i, ...f })),
        { duration: time, delay, endDelay: duration - time - delay, fill: 'both' },
      ),
    )

  // Read all places first. A new animation between two readings makes the browser do the complete layout again.
  const starts: (() => void)[] = []
  const moving = new Set<Element>()
  for (const s of news) {
    const same = oldById.get(s.id)
    const source =
      same?.[Math.min(same.length - 1, newById.get(s.id)!.indexOf(s))].box ??
      (s.group ? undefined : middle(up(s.id, oldById)))
    if (!source) continue
    moving.add(s.el)
    const { rest: home, away } = towards(s.el, s.box, source)
    starts.push(() => {
      add(s.el, [{ transform: away, easing: curve }, { transform: home }], wait(s.id), long)
      add(s.el, [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 1 }], wait(s.id), long)
    })
  }
  const leaving = new Set<Element>()
  for (const s of olds) {
    const same = newById.get(s.id)
    const goal =
      same?.[Math.min(same.length - 1, oldById.get(s.id)!.indexOf(s))].box ??
      (s.group ? down(s.id, newById) : middle(up(s.id, newById)))
    if (!goal) continue
    leaving.add(s.el)
    const { rest: home, away } = towards(s.el, s.box, goal)
    starts.push(() => {
      add(s.el, [{ transform: home, easing: curve }, { transform: away }], wait(s.id), long)
      add(
        s.el,
        [{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }],
        wait(s.id),
        long,
      )
    })
  }
  for (const start of starts) start()
  for (const el of [...rest(after, moving), ...rest(before, leaving)]) el.classList.add('cv-fade')
  add(after, [{ '--cv-fade': 0 }, { '--cv-fade': 0, offset: 0.5 }, { '--cv-fade': 1 }])
  add(before, [{ '--cv-fade': 1 }, { '--cv-fade': 0, offset: 0.35 }, { '--cv-fade': 0 }])

  let end = () => {}
  const done = new Promise<void>((resolve) => (end = resolve))
  const finish = () => {
    before.remove()
    for (const el of after.querySelectorAll('.cv-fade')) el.classList.remove('cv-fade')
    for (const a of animations) a.cancel()
    end()
  }
  if (animations.length) animations[0].finished.then(finish, () => {})
  else finish()
  return {
    animations,
    duration,
    seek(progress) {
      const t = Math.max(0, Math.min(1, progress)) * duration
      for (const a of animations) {
        a.pause()
        a.currentTime = Math.min(t, duration - 0.01)
      }
    },
    play() {
      for (const a of animations) a.play()
    },
    finish,
    done,
  }
}
