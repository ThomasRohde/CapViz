// The only file of the site that knows the library. The page and the film use it.
import * as capviz from '../lib/capviz.js'
import { addStyle } from '../lib/dom/style.js'
import { mix, rgba } from './stage.js'

const { createAtlas, draw, mount, toSvg, overview, views, light } = capviz
const load = async (id) => (await fetch(new URL(`../models/${id}.json`, import.meta.url))).json()
const json = await load('retail-bank')
// The story follows the domains, so the site adds the domain of each box as one more attribute.
const mark = (nodes, domain) =>
  nodes.map((n) => {
    const at = domain ?? n.id
    return n.children ? { ...n, children: mark(n.children, at) } : { ...n, home: at }
  })
const atlas = createAtlas({
  ...json,
  measures: {
    ...json.measures,
    home: {
      label: 'Domain',
      type: 'category',
      categories: Object.fromEntries(
        json.roots.map((r, i) => [r.id, { label: r.short, color: light.domains[i] }]),
      ),
    },
  },
  roots: mark(json.roots),
})
const { leaves, groups, domains } = atlas
const byId = new Map(views.map((v) => [v.id, v]))
const palette = light.domains
const domainOf = new Map(leaves.map((l) => [l.id, l.domain.index]))
const value = (measure, leaf) => atlas.number(atlas.measures.get(measure), leaf)
const mean = (measure) => leaves.reduce((a, l) => a + value(measure, l), 0) / leaves.length
const total = (list) => list.reduce((a, l) => a + value('spend', l), 0)

// Some views are stronger on this page with a ground of their own.
const grounds = {
  territory: '#bfe3ea',
  wordmap: '#ffffff',
  periodic: '#fff6dd',
  iris: '#ffffff',
  spread: '#e8f1ff',
  relief: '#dfe7e4',
  mobile: '#fbeee6',
  transit: '#ffffff',
  contact: '#eef7f3',
  compass: '#fff3cf',
  loom: '#f5effc',
  redline: '#ffffff',
  zipper: '#e6eef8',
}
const plain = { map: { encode: { color: 'home' } } }
// On this page a score is good for 12 months. The story, the wall, the viewer and each link to the
// app use the same time, so the number of good scores is the same in all of them.
const good = 12
const settings = { fog: { good } }

let serial = 0
function sketch(view, { width = 1200, height = 800, params = {}, model = atlas, ...rest } = {}) {
  return draw(model, view, {
    width,
    height,
    params: { ...settings[view], ...params },
    fonts: 'atlas',
    frame: 'figure',
    legend: false,
    uid: 'v' + ++serial,
    theme: themeOf(view),
    ...(model === atlas ? plain[view] : null),
    ...rest,
  })
}
function place(host, scene) {
  const holder = document.createElement('div')
  holder.innerHTML = toSvg(scene, { ground: false })
  const svg = holder.firstElementChild
  svg.removeAttribute('width')
  svg.removeAttribute('height')
  host.querySelector(':scope > svg')?.remove()
  host.prepend(svg)
  return svg
}
const themeOf = (view) => (grounds[view] ? { ground: grounds[view] } : 'light')
const look = (view, scene) => ({ ground: grounds[view] ?? scene.ground, ink: scene.ink })

// A drawing that code can change: the stage and the film use it.
function make(host, view, params = {}, size = {}) {
  let scene = sketch(view, { ...size, params })
  const made = {
    colors: { fog: foggy, sealevel: coast }[view],
    svg: place(host, scene),
    box: { x: 0, y: 0, width: scene.width, height: scene.height },
    scene,
    ...look(view, scene),
    update(next) {
      scene = sketch(view, { ...size, params: next })
      const { cssText } = made.svg.style
      made.svg = place(host, scene)
      made.svg.style.cssText = cssText
      made.scene = scene
    },
  }
  return made
}
// The film uses this picture in the shape of its host. A lower width gives larger words.
function picture(host, view, width = 900) {
  const ratio = host.offsetWidth ? host.offsetHeight / host.offsetWidth : 0.66
  return make(host, view, {}, { width, height: Math.round(width * Math.max(0.45, Math.min(1.5, ratio))) })
}
/** A still drawing on a ground of the page. Its slow movements run below the class `cv-alive`. */
function still(host, view, ground) {
  const width = 1000
  const height = Math.round((width * host.offsetHeight) / host.offsetWidth)
  addStyle(host)
  place(host, sketch(view, { width, height, theme: { ground } }))
}

// Shock wave: the hour when each capability feels the failure.
const failed = 'payment-processing'
const hours = new Map([[failed, 0]])
const queue = [failed]
while (queue.length) {
  queue.sort((a, b) => hours.get(a) - hours.get(b))
  const at = queue.shift()
  for (const link of atlas.links) {
    if (link.from.id !== at) continue
    const h = hours.get(at) + (link.delay ?? 1)
    if (h >= (hours.get(link.to.id) ?? Infinity)) continue
    hours.set(link.to.id, h)
    queue.push(link.to.id)
  }
}
const felt = leaves.map((l, i) => ({ i, h: hours.get(l.id) })).filter((x) => x.h > 0 && x.h <= 168)
const ages = leaves.map((l, i) => ({ i, m: good - value('assessed', l) }))
const leads = leaves.map((l, i) => ({ i, level: value('lead', l) }))

// The marks of these two views are transparent or small. These are the colours that you see.
const coast = new Map(
  leaves.map((l) => {
    const lead = value('lead', l)
    return [l.id, rgba(lead > 62 ? '#9cc474' : lead > 45 ? '#ecd98c' : lead > 32 ? '#4f9db5' : '#23688a')]
  }),
)
const foggy = new Map(
  leaves.map((l) => {
    const t = ((value('maturity', l) - 1) / 4) * (light.scale.length - 1)
    const i = Math.min(light.scale.length - 2, Math.floor(t))
    return [l.id, mix(rgba(light.scale[i]), rgba(light.scale[i + 1]), t - i)]
  }),
)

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
  load,
  atlas,
  views,
  palette,
  domains: domains.map((d) => d.short),
  view: (id) => byId.get(id),
  order: leaves.map((l) => l.id),
  color: (id) => palette[domainOf.get(id) ?? 0],
  facts: {
    capabilities: leaves.length,
    groups: groups.length,
    domains: domains.length,
    spend: total(leaves),
    techSpend: total(domains.find((d) => d.id === 'technology-data').leaves),
    now: mean('maturity'),
    target: mean('target'),
    good,
  },
  make,
  picture,
  still,
  failed,
  shock: (h) => ({
    params: { capability: failed, hours: Math.floor(h) },
    count: felt.filter((x) => x.h <= Math.floor(h)).length,
  }),
  shockTimes: () => [...felt].sort((a, b) => a.h - b.h),
  fog: (months) => ({ params: { months, good }, count: ages.filter((x) => x.m > months).length }),
  fogTimes: () => ages.filter((x) => x.m > 0 && x.m <= 12).sort((a, b) => a.m - b.m),
  sea: (level) => ({ params: { level }, count: leads.filter((x) => x.level > level).length }),
  seaTimes: () => [...leads].sort((a, b) => a.level - b.level),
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
  link: (view, more = {}) => 'atlas/?' + new URLSearchParams({ view, ...settings[view], ...more }),

  // Which views stay open without some of the data?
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
