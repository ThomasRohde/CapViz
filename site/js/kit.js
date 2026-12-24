// The bank with the full library, for the sections below the story and for the film. No other file of
// the home page chooses how the library draws a view.
import { createAtlas, draw, mount, overview, toSvg, views } from '../lib/capviz.js'
import { bank } from './bank.js'

const { atlas, json, plain, settings, sketch, themeOf } = bank
const { leaves, domains } = atlas
for (const view of views) bank.known.set(view.id, view)

// Score: where a week is on the sheet, from the notes that the library drew.
const journey = atlas.sets.get('journeys').items.find((j) => j.steps.some((s) => s.end !== undefined))
const steps = journey.steps.filter((s) => s.end !== undefined)
const { stages, mood } = journey.data
const end = Math.max(...stages.map((s) => s.end))
const scoreSize = { width: 1500, height: 860 }
let scale
/** The first week of the sheet in pixels, and the width of one week. */
function weeks() {
  if (scale) return scale
  const { places } = sketch('score', scoreSize)
  const single = steps
    .filter((s) => steps.filter((t) => t.node === s.node).length === 1)
    .sort((a, b) => a.start - b.start)
  const [first, last] = [single[0], single.at(-1)]
  const left = (s) => places.get(s.node.id).x
  const pace = (left(last) - left(first)) / (last.start - first.start)
  return (scale = { zero: left(first) - first.start * pace, pace })
}
const scoreX = (week) => weeks().zero + week * weeks().pace

export const kit = {
  ...bank,
  views,
  domains: domains.map((d) => d.short),
  scoreData: () => ({
    notes: steps.map((s) => ({
      domain: s.node.domain.index,
      index: s.node.domain.leaves.indexOf(s.node),
      start: s.start,
      length: s.end - s.start,
    })),
    stages,
    mood,
    end,
  }),
  scoreSize,
  scoreX,
  scoreY: [44, scoreSize.height - 14],
  scoreMarks(scene) {
    scene.notes ??= [...scene.svg.querySelectorAll('[data-cap] rect[data-mark]')].map((r) => {
      const id = r.closest('[data-cap]').dataset.cap
      const box = r.getBBox()
      const m = scene.svg.getScreenCTM().inverse().multiply(r.getScreenCTM())
      const x = box.x + m.e
      const week = (x - 6 - scoreX(0)) / weeks().pace
      const step = steps
        .filter((s) => s.node.id === id)
        .sort((a, b) => Math.abs(a.start - week) - Math.abs(b.start - week))[0]
      return {
        x,
        y: box.y + m.f,
        w: box.width,
        h: box.height,
        start: step.start,
        length: step.end - step.start,
        color: kit.color(id),
      }
    })
    return scene.notes
  },

  // Which views stay open without some of the data? The page has a box for each field.
  fields: [
    { id: 'importance', label: 'Importance', measures: ['importance'] },
    {
      id: 'maturity',
      label: 'Maturity',
      measures: ['maturity', 'target', 'people', 'process', 'data', 'technology', 'governance'],
    },
    { id: 'cost', label: 'Cost', measures: ['spend'] },
    { id: 'lead', label: 'Market lead', measures: ['lead'] },
    { id: 'links', label: 'Links' },
    { id: 'owners', label: 'Owners', sets: ['units'] },
    { id: 'products', label: 'Products', sets: ['products'] },
    { id: 'journeys', label: 'Journeys', sets: ['journeys'] },
    { id: 'systems', label: 'Systems', sets: ['systems'] },
    { id: 'dates', label: 'Dates and plans', measures: ['assessed', 'load'], sets: ['programmes'] },
    { id: 'second', label: 'A second version', measures: ['partner', 'decision'] },
  ],
  support(missing) {
    const gone = kit.fields.filter((f) => missing.includes(f.id))
    const measures = new Set(gone.flatMap((f) => f.measures ?? []))
    const sets = new Set(gone.flatMap((f) => f.sets ?? []))
    const strip = (node) => {
      const copy = Object.fromEntries(Object.entries(node).filter(([k]) => !measures.has(k)))
      if (node.children) copy.children = node.children.map(strip)
      return copy
    }
    const keep = (all, out) => Object.fromEntries(Object.entries(all).filter(([k]) => !out.has(k)))
    const model = {
      ...json,
      measures: keep(json.measures, measures),
      sets: keep(json.sets, sets),
      links: missing.includes('links') ? [] : json.links,
      baseline: missing.includes('second') ? undefined : json.baseline,
      roots: json.roots.map(strip),
    }
    return new Map(
      overview(createAtlas(model)).map((s) => [
        s.view,
        { ok: s.ready, needs: s.missing.map((m) => m.label.toLowerCase()).join(', ') },
      ]),
    )
  },

  // One mounted view for the playground. A change of view moves each name to its new place.
  own(host, model, view, old) {
    const options = { model: kit.model(model, view), view, theme: themeOf(view) }
    if (old) return old.update(options)
    return mount(host, { ...options, fonts: 'atlas', fit: 'box', legend: false, motion: 900 })
  },
  // Land needs a size. A name without a number counts as one.
  model(model, view) {
    const sized = (node) =>
      node.children ? { ...node, children: node.children.map(sized) } : { ...node, size: node.size ?? 1 }
    const fill = model.sized || view === 'territory'
    return createAtlas({ id: 'mine', name: 'My model', roots: fill ? model.roots.map(sized) : model.roots })
  },
  ownSvg: (model, view) =>
    toSvg(sketch(view, { model: kit.model(model, view), width: 1600, height: 1000 })),
  poster: (view) =>
    toSvg(draw(atlas, view, { width: 1800, height: 1273, frame: 'poster', fonts: 'atlas' })),
  save: (text, name) => kit.keep(new Blob([text], { type: 'image/svg+xml' }), name),
  keep(blob, name) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  },
}

// A view that a section of the page moves by itself, on the ground of the section.
kit.moving = (host, view, options) =>
  mount(host, {
    atlas,
    view,
    theme: { ground: getComputedStyle(host.parentElement).backgroundColor },
    fonts: 'atlas',
    fit: 'box',
    legend: false,
    ...options,
  })

// The large view in the viewer. The library adds its own controls, tooltips and selection.
kit.live = (host, view, old) => {
  const options = {
    view,
    theme: themeOf(view),
    encode: plain[view]?.encode ?? {},
    params: settings[view] ?? {},
    selected: null,
  }
  const live = old
    ? old.update(options)
    : mount(host, {
        atlas,
        ...options,
        fonts: 'atlas',
        fit: 'box',
        controls: true,
        legend: true,
        motion: 1100,
      })
  return live
}
