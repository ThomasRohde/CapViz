import type { Scene } from '@trohde/capviz'
import { el, get } from './dom.js'
import { hasVoice, silence, speak } from './voice.js'

interface Stop {
  view: string
  text: string
  /** A parameter that moves while the text is there. */
  play?: { key: string; from: number; to: number }
}
/** The order of a talk: first the model, then the money, the state, the links and the change. */
const stops: Stop[] = [
  {
    view: 'map',
    text: 'Start with one page. Every capability has one place, and everybody knows where it is.',
  },
  { view: 'territory', text: 'The same capabilities, with the money. The land area is the cost.' },
  { view: 'mobile', text: 'Does the money follow the strategy? A beam that is not level says no.' },
  {
    view: 'iceberg',
    text: 'The customer sees only the tip. The rest of the work is below the water, and the tip stands on it.',
  },
  { view: 'iris', text: 'Now the state. Each spoke shows how far a capability is from its target.' },
  { view: 'garden', text: 'What holds a group back? Look for the white petal.' },
  {
    view: 'fog',
    text: 'But is the data new? Move the time, and the fog comes in.',
    play: { key: 'months', from: 0, to: 12 },
  },
  {
    view: 'circuit',
    text: 'Where can AI start now? The green chips are ready. The orange ones must improve first.',
  },
  { view: 'transit', text: 'Customers do not see capabilities. They travel through them.' },
  {
    view: 'shockwave',
    text: 'If one capability stops, the failure moves out like a wave.',
    play: { key: 'hours', from: 0, to: 24 },
  },
  {
    view: 'outage',
    text: 'And this is each hour of it. The strong colour begins where the business can wait no longer.',
  },
  { view: 'bedrock', text: 'Below each group there is technology. The cracks show the end of support.' },
  { view: 'pulse', text: 'Each group has a rhythm. The light columns are the times for a large change.' },
  { view: 'loom', text: 'This is where the change programmes meet. A red knot is a collision.' },
  { view: 'redline', text: 'And this is what changed since the last version.' },
]

export interface TourActions {
  ready(): string[]
  go(view: string, params?: Record<string, number>): void
  set(params: Record<string, number>): void
  highlight(ids: string[] | null): void
  scene(): Scene | null
  own(): void
}

/** A short guided tour through the views that can show the model. The words also fit a user's own model. */
export class Tour {
  private readonly box = get('tour')
  private list: Stop[] = []
  private at = 0
  private frame = 0
  private timer = 0
  /** With the voice, the tour is a talk: it goes to the next stop by itself. */
  private voice = false
  private canSpeak = false

  constructor(private readonly act: TourActions) {
    addEventListener('keydown', (e) => {
      if (this.box.hidden || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') this.close()
      else if (e.key === 'PageDown') this.step(1)
      else if (e.key === 'PageUp') this.step(-1)
      else return
      e.preventDefault()
    })
  }

  get open() {
    return !this.box.hidden
  }

  async start() {
    this.canSpeak = await hasVoice('tour/map')
    const ready = this.act.ready()
    this.list = stops.filter((s) => ready.includes(s.view))
    this.box.hidden = false
    document.body.classList.add('touring')
    this.at = 0
    this.show()
  }

  close() {
    if (this.box.contains(document.activeElement)) get('tour-open').focus({ preventScroll: true })
    this.stop()
    this.voice = false
    this.box.hidden = true
    document.body.classList.remove('touring')
    this.act.highlight(null)
  }

  private stop() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.timer)
    clearTimeout(this.next)
    void silence()
  }

  /** Say the words of this stop. Then wait until the picture is at rest, and go on. */
  private async talk(id: string, rest: number) {
    const at = this.at
    const start = performance.now()
    // A stop without a recording waits for as long as a person needs to read it.
    if (!(await hasVoice('tour/' + id))) rest = Math.max(rest, 5000)
    else if (!(await speak('tour/' + id, { words: false }))) return
    if (at !== this.at || !this.voice || id === 'end') return
    const wait = Math.max(1300, rest - (performance.now() - start))
    this.next = window.setTimeout(() => this.voice && at === this.at && this.step(1), wait)
  }
  private next = 0

  private speaker() {
    if (!this.canSpeak) return null
    return el(
      'button',
      {
        type: 'button',
        id: 'tour-voice',
        'aria-pressed': String(this.voice),
        onclick: () => {
          this.voice = !this.voice
          this.show()
          get('tour-voice').focus({ preventScroll: true })
        },
      },
      this.voice ? 'Stop the voice' : 'Listen',
    )
  }

  private step(by: number) {
    const next = this.at + by
    if (next < 0 || next > this.list.length) return
    this.at = next
    this.show()
  }

  private show() {
    this.stop()
    this.act.highlight(null)
    const stop = this.list[this.at]
    const button = (text: string, f: () => void, props = {}) =>
      el('button', { type: 'button', onclick: f, ...props }, text)
    if (!stop) {
      this.box.replaceChildren(
        el('p', { class: 'lead' }, 'One model made all of these. Yours can do the same.'),
        el('p', {}, 'Paste a sheet with names, and add columns when you have them.'),
        el(
          'div',
          { class: 'tour-go' },
          button('Back', () => this.step(-1)),
          button(
            'Use your data',
            () => {
              this.close()
              this.act.own()
            },
            { class: 'solid' },
          ),
          button('Close', () => this.close()),
        ),
      )
      if (this.voice) void this.talk('end', 0)
      return
    }
    const { play } = stop
    this.act.go(stop.view, play && { [play.key]: play.from })
    const said =
      this.act.scene()?.findings.find((f) => f.nodes.length && f.nodes.length < 14) ??
      this.act.scene()?.findings[0]
    this.box.replaceChildren(
      el('p', { class: 'lead' }, stop.text),
      el('p', {}, said?.text ?? ''),
      el(
        'div',
        { class: 'tour-go' },
        button('Back', () => this.step(-1), { disabled: this.at === 0 }),
        button('Next', () => this.step(1), { class: 'solid', id: 'tour-next' }),
        el(
          'span',
          { class: 'dots', 'aria-label': 'Step ' + (this.at + 1) + ' of ' + this.list.length },
          ...this.list.map((_, i) => el('i', { class: i === this.at ? 'on' : i < this.at ? 'past' : '' })),
        ),
        this.speaker(),
        button('Close', () => this.close()),
      ),
    )
    get('tour-next').focus({ preventScroll: true })
    if (this.voice) void this.talk(stop.view, play ? 7200 : 5200)
    const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (play && quiet) this.act.set({ [play.key]: play.to })
    else if (play) this.timer = window.setTimeout(() => this.run(play), 1500)
    else if (said?.nodes.length) this.timer = window.setTimeout(() => this.act.highlight(said.nodes), 1900)
  }

  private run({ key, from, to }: NonNullable<Stop['play']>) {
    let start = 0,
      last = from
    const tick = (now: number) => {
      start ||= now
      const t = Math.min(1, (now - start) / 5000)
      const v = Math.round(from + (to - from) * t)
      if (v !== last) this.act.set({ [key]: (last = v) })
      if (t < 1) this.frame = requestAnimationFrame(tick)
    }
    this.frame = requestAnimationFrame(tick)
  }
}
