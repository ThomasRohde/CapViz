import type { Atlas } from '../model/atlas.js'
import type { Param } from '../views/view.js'
import { decimal } from '../views/view.js'

/** Plain form controls for the parameters of a view. The labels are real labels. */
export class Controls {
  readonly element = document.createElement('div')
  private key = ''
  private update: ((values: Readonly<Record<string, string | number>>) => void)[] = []

  constructor(private readonly set: (key: string, value: string | number, live: boolean) => void) {
    this.element.className = 'cv-controls'
  }

  show(atlas: Atlas, params: readonly Param[], values: Readonly<Record<string, string | number>>) {
    const key = JSON.stringify(params.map((p) => ({ ...p, default: 0 })))
    if (key !== this.key) {
      this.key = key
      this.update = []
      this.element.replaceChildren(...params.map((p) => this.make(atlas, p)))
    }
    for (const u of this.update) u(values)
  }

  private make(atlas: Atlas, p: Param) {
    const label = document.createElement('label')
    label.append(p.label)
    if (p.type === 'range') {
      const input = document.createElement('input'),
        out = document.createElement('output')
      Object.assign(input, { type: 'range', min: p.min, max: p.max, step: p.step })
      const text = (v: number) => decimal(v) + (p.unit ? ' ' + p.unit : '')
      input.addEventListener('input', () => {
        out.textContent = text(input.valueAsNumber)
        this.set(p.key, input.valueAsNumber, true)
      })
      this.update.push((v) => {
        if (document.activeElement !== input || input.valueAsNumber !== v[p.key])
          input.value = String(v[p.key])
        out.textContent = text(Number(v[p.key]))
      })
      label.append(input, out)
      return label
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
