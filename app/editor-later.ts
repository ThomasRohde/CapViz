/**
 * Work that can wait, such as the drawing of the view. It starts after the screen has painted. A large model waits
 * until the user makes a short pause, because one drawing of 3,000 capabilities takes longer than two keys.
 */
export class Later {
  private readonly jobs = new Map<string, () => void>()
  private timer = 0
  private frame = 0
  private key = 0
  private since = 0
  /** The pause in milliseconds. 0 draws after the next paint. */
  pause = 0

  constructor(box: HTMLElement) {
    for (const type of ['keydown', 'pointerdown', 'wheel', 'scroll'])
      box.addEventListener(type, () => (this.key = performance.now()), { capture: true, passive: true })
  }

  /** Do this later. A new job with the same name takes the place of the old one. */
  run(name: string, job: () => void) {
    if (!this.jobs.size) this.since = performance.now()
    this.jobs.delete(name)
    this.jobs.set(name, job)
    this.wait()
  }
  private wait() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.timer)
    // A page in the background has no frames, so the timer also starts the work.
    const next = () => {
      clearTimeout(this.timer)
      const now = performance.now()
      const left = this.pause && now - this.since < 4000 ? this.key + this.pause - now : 0
      this.timer = window.setTimeout(() => (left > 0 ? next() : this.now()), Math.max(0, left))
    }
    this.frame = requestAnimationFrame(next)
    this.timer = window.setTimeout(next, 500)
  }
  /** Do all of it now, in its order. */
  now() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.timer)
    const all = [...this.jobs.values()]
    this.jobs.clear()
    for (const job of all) job()
  }
  get waits() {
    return this.jobs.size > 0
  }
}
