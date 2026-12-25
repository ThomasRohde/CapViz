/**
 * Work that can wait, such as the drawing of the view. It starts after the screen has painted. When it is slow, it
 * waits until the user makes a pause, because one drawing of 3,000 capabilities takes longer than some keys.
 */
export class Later {
  private readonly jobs = new Map<string, () => void>()
  private timer = 0
  private frame = 0
  private key = 0
  /** The pause of the user in milliseconds. 0 starts the work after the next paint. */
  pause = 0

  constructor(box: HTMLElement) {
    for (const type of ['keydown', 'pointerdown', 'wheel', 'scroll'])
      box.addEventListener(type, () => (this.key = performance.now()), { capture: true, passive: true })
  }

  /** Do this later. A new job with the same name takes the place of the old one. */
  run(name: string, job: () => void) {
    this.jobs.delete(name)
    this.jobs.set(name, job)
    this.stop()
    this.frame = requestAnimationFrame(() => this.wait())
    // A page in the background has no frames, so the timer also starts the work.
    this.timer = window.setTimeout(() => this.wait(), 500)
  }
  private stop() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.timer)
  }
  private wait() {
    this.stop()
    const left = this.key + this.pause - performance.now()
    this.timer = window.setTimeout(() => (left > 0 ? this.wait() : this.now()), Math.max(0, left))
  }
  /** Do all of it now, in its order. */
  now() {
    this.stop()
    const all = [...this.jobs.values()]
    this.jobs.clear()
    const start = performance.now()
    for (const job of all) job()
    const time = performance.now() - start
    if (time > 40) this.pause = Math.min(1500, Math.max(this.pause, time * 3))
  }
  get waits() {
    return this.jobs.size > 0
  }
}
