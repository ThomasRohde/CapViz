import type { Atlas } from '../model/atlas.js'
import type { Param } from '../views/view.js'
import { decimal } from '../views/view.js'

/** Plain form controls for the parameters of a view. The labels are real labels. */
export class Controls {
  readonly element = document.createElement('div')
  private key = ''
  private frame = 0
  private update: ((values: Readonly<Record<string, string | number>>) => void)[] = []

  constructor(private readonly set: (key: string, value: string | number, live: boolean) => void) {
    this.element.className = 'cv-controls'
  }

  /** Stop a parameter that plays. */
  stop() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    for (const b of this.element.querySelectorAll('.cv-play')) this.face(b as HTMLElement, false)
  }

  private face(button: HTMLElement, on: boolean) {
    button.classList.toggle('cv-on', on)
    button.setAttribute('aria-label', (on ? 'Stop' : 'Play') + ': ' + button.dataset.label)
  }

  /** Move a range from its value to its end. At the end, start again from the beginning. */
  private play(input: HTMLInputElement, button: HTMLElement) {
    if (this.frame) return this.stop()
    const min = Number(input.min),
      max = Number(input.max),
      step = Number(input.step) || (max - min) / 100
    const from = input.valueAsNumber >= max - step / 2 ? min : input.valueAsNumber
    const time = 6000 * ((max - from) / (max - min || 1))
    let start = 0,
      last = NaN
    this.face(button, true)
    const tick = (now: number) => {
      start ||= now
      const t = Math.min(1, (now - start) / time)
      const v = Math.min(max, min + Math.round((from + (max - from) * t - min) / step) * step)
      if (v !== last) {
        last = v
        input.value = String(v)
        input.dispatchEvent(new Event('input'))
      }
      if (t < 1 && input.isConnected) this.frame = requestAnimationFrame(tick)
      else this.stop()
    }
    this.frame = requestAnimationFrame(tick)
  }

  /** Show the parameters with their values. True when these are other controls than before. */
  show(atlas: Atlas, params: readonly Param[], values: Readonly<Record<string, string | number>>): boolean {
    const key = JSON.stringify(params.map((p) => ({ ...p, default: 0 })))
    const other = key !== this.key
    if (other) {
      this.stop()
      this.key = key
      this.update = []
      this.element.replaceChildren(...params.map((p) => this.make(atlas, p)))
    }
    for (const u of this.update) u(values)
    return other
  }

  private make(atlas: Atlas, p: Param) {
    const label = document.createElement('label')
    label.append(p.label)
    if (p.type === 'range') {
      const input = document.createElement('input'),
        out = document.createElement('output')
      Object.assign(input, { type: 'range', min: p.min, max: p.max, step: p.step })
      const text = (v: number) =>
        p.labels?.[Math.round((v - p.min) / p.step)] ?? decimal(v) + (p.unit ? ' ' + p.unit : '')
      const say = (v: number) => {
        out.textContent = text(v)
        if (p.labels) input.setAttribute('aria-valuetext', text(v))
      }
      input.addEventListener('input', () => {
        say(input.valueAsNumber)
        this.set(p.key, input.valueAsNumber, true)
      })
      this.update.push((v) => {
        if (document.activeElement !== input || input.valueAsNumber !== v[p.key])
          input.value = String(v[p.key])
        say(Number(v[p.key]))
      })
      label.append(input, out)
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'cv-play'
      button.dataset.label = p.label
      this.face(button, false)
      button.addEventListener('click', () => this.play(input, button))
      input.addEventListener('pointerdown', () => this.stop())
      const row = document.createElement('div')
      row.className = 'cv-range'
      row.append(button, label)
      return row
    }
    const select = document.createElement('select')
    if (p.type === 'choice') select.append(...p.options.map((o) => new Option(o.label, o.value)))
    else
      for (const d of atlas.domains) {
        const group = document.createElement('optgroup')
        group.label = d.name
        group.append(...d.leaves.map((l) => new Option(l.name, l.id)))
        select.append(group)
      }
    select.addEventListener('change', () => this.set(p.key, select.value, false))
    this.update.push((v) => (select.value = String(v[p.key])))
    label.append(select)
    return label
  }
}
