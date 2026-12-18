import type { Algorithm, Options, Layout, Revision, Model, Diagnostic } from '../index.js'
import { layout, renderSvg, defaults } from '../index.js'
import { assess, evaluate, trajectory } from '../evaluation/index.js'
import type { Analysis } from '../evaluation/index.js'
import type { Dataset } from '../experiments/sequence.js'
import { steps } from '../experiments/sequence.js'
import { geometryId, fingerprint } from '../experiments/hash.js'
import { manualReference } from '../experiments/manual.js'
import type { Drawing } from '../experiments/manual.js'

export const variants = {
  flush: 'CapViz · Flush',
  // Keep the original key for saved Stable preferences and comparison links.
  capviz: 'CapViz · Stable',
  ordered: 'Ordered frontier',
  matched: 'Matched rows',
  balanced: 'Balanced rows',
  auto: 'Auto · Experimental',
  initial: 'Initial search',
  cohesion: '01 · Cohesion',
  guides: '02 · Shared columns',
  hierarchy: '03 · Hierarchy',
  adaptive: '06 · Adaptive Flush',
  control: 'Stable · No neighbour slots',
  manual: 'Hand composition',
} as const
export type Variant = keyof typeof variants
export function autoTitle(map: Layout) {
  return map.auto?.selected === 'adaptive' ? 'Auto → Adaptive Flush' : 'Auto → Flush'
}
export type View = 'map' | 'compare' | 'review'
export type Pairing = 'algorithms' | 'edit' | 'stability' | 'pin'
export type Source = { id: string; name: string; family: string; split: string }
export type Run = {
  model: Model
  source: Source
  variant: Variant
  title: string
  map: Layout
  previous?: Layout
  analysis: Analysis
  violations: Diagnostic[]
  quality: ReturnType<typeof assess>
  time: number
  step: number
  method: 'update' | 'fresh' | 'manual'
  history: ReturnType<typeof trajectory>
  modelId: string
  geometryId: string
  drawingId: string
}
export type Request = {
  model: Dataset
  source: Source
  sequence: number
  step: number
  variant: Variant
  other: Variant
  options: Options
  update: boolean
  pin?: Run
  drawing?: Drawing
  view: View
  pairing: Pairing
}
export const referenceOptions = {
  leafWidth: 160,
  leafHeight: 56,
  titleHeight: 24,
  padding: 8,
  gap: 8,
  fontSize: 13,
}
export const bankOptions = {
  maxWidth: 498,
  fontSize: 10,
  leafWidth: 96,
  leafHeight: 48,
  gap: 8,
  padding: 8,
  titleHeight: 30,
}
function variantOptions(key: Variant, o: Options): Options {
  const baseline = ['ordered', 'balanced', 'matched'].includes(key)
  return {
    ...o,
    algorithm: baseline ? (key as Algorithm) : 'capviz',
    revision:
      key === 'capviz' || key === 'control' ? 'stable' : baseline ? defaults.revision : (key as Revision),
    neighbourRetention: key !== 'control',
  }
}
export function calculate(req: Request): Run[] {
  const { model, source, options, drawing, other, variant, step, view, pairing, pin } = req
  const sequence = model.editSequences?.[req.sequence]
  const series = sequence ? steps(model, sequence) : [model]
  const showPair = view !== 'map'
  const compare = showPair ? pairing : 'algorithms'
  const manual = variant === 'manual' || (showPair && compare === 'algorithms' && other === 'manual')
  function run(key: Variant, at: number, incremental: boolean, anchor?: Layout): Run {
    const chosen = series[at]
    if (!chosen) throw Error('Select an edit step first.')
    let title: string = variants[key]
    let method: Run['method'] = 'fresh'
    let time = 0
    let map: Layout, previous: Layout | undefined
    const maps: Layout[] = []
    if (key === 'manual') {
      if (!drawing || source.id !== 'gallery-36')
        throw Error('Choose Bank showcase for the hand composition.')
      const start = performance.now()
      map = manualReference(chosen, drawing)
      map.options.frame = { ...options.frame! }
      time = performance.now() - start
      method = 'manual'
    } else {
      const usePrior = incremental && !['balanced', 'ordered', 'matched'].includes(key)
      const config = variantOptions(key, manual ? { ...referenceOptions, frame: options.frame } : options)
      previous = anchor
      for (let i = anchor ? at : 0; i <= at; i++) {
        const start = performance.now()
        const result = layout(series[i], { ...config, previous: usePrior ? previous : undefined })
        time = performance.now() - start
        maps.push(result)
        if (i < at) previous = result
      }
      map = maps.at(-1)!
      if (map.auto) title = autoTitle(map)
      if (previous && usePrior) method = 'update'
      if (at && sequence) title += ' · ' + sequence.steps[at - 1].name
    }
    const { analysis, violations } = evaluate(chosen, map, previous, { looseInsets: method === 'manual' })
    if (!analysis) throw Error(violations[0]?.message ?? 'Failed geometry checks')
    const history = maps.length > 1 ? trajectory(maps) : []
    const modelId = fingerprint(chosen.roots)
    return {
      model: chosen,
      source,
      variant: key,
      title,
      map,
      previous,
      time,
      step: at,
      method,
      analysis,
      violations,
      quality: assess(map, analysis, violations),
      history,
      modelId,
      geometryId: geometryId(map),
      drawingId: fingerprint(renderSvg(map)),
    }
  }
  switch (compare) {
    case 'edit': {
      if (!step) throw Error('Choose an edit to compare.')
      const before = run(variant, step - 1, req.update)
      const after = run(variant, step, req.update)
      before.title = 'Before · ' + (step === 1 ? 'Original' : sequence!.steps[step - 2].name)
      after.title = 'After · ' + sequence!.steps[step - 1].name
      return [before, after]
    }
    case 'stability': {
      if (!step) throw Error('Choose an edit to compare.')
      const update = run(variant, step, true)
      const fresh = run(variant, step, false, update.previous)
      fresh.title = 'Fresh layout'
      update.title = 'Incremental layout'
      return [fresh, update]
    }
    case 'pin': {
      if (!pin) throw Error('Pin a map first.')
      const current = run(variant, step, req.update, pin.map)
      return [
        { ...pin, title: 'Pinned · ' + pin.source.name },
        { ...current, title: 'Now · ' + current.title },
      ]
    }
    default: {
      const a = run(variant, step, req.update)
      return showPair ? [a, run(other, step, req.update)] : [a]
    }
  }
}
