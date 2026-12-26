/**
 * Work that can wait, such as the drawing of the view. It starts after the screen has painted. When it is slow, it
 * waits until the user makes a pause, because one drawing of 3,000 capabilities takes longer than some keys.
 */
export class Later {
  private readonly jobs = new Map<string, () => void>()
  private timer = 0
  private frame = 0
  private key = 0
  /** How long each job took the last time, in milliseconds. */
  private readonly took = new Map<string, number>()
  /** The pause of the user before a job that did not run yet. 0 starts the work after the next paint. */
  first = 0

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
  /** A slow job waits for a pause as long as itself. The last time counts, because the first drawing is always slow. */
  get pause() {
    return Math.max(
      0,
      ...[...this.jobs.keys()].map((name) => {
        const time = this.took.get(name)
        return time === undefined ? this.first : time > 40 ? Math.min(1000, time) : 0
      }),
    )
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
    const all = [...this.jobs]
    this.jobs.clear()
    for (const [name, job] of all) {
      const start = performance.now()
      job()
      this.took.set(name, performance.now() - start)
    }
  }
  get waits() {
    return this.jobs.size > 0
  }
}
