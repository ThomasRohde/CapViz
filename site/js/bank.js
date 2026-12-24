// The bank of the opening and the story, with only the parts of the library that these need. A view
// comes when somebody asks for it. kit.js has the full library, for the sections below the story.
import { addStyle } from '../lib/dom/style.js'
import { createAtlas } from '../lib/model/atlas.js'
import { drawView, toSvg } from '../lib/scene/frame.js'
import { light } from '../lib/scene/theme.js'
import { mix, rgba } from './stage.js'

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
/** The views that this page has now. */
const known = new Map()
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

/** Load a view. Its file has the name of the view. */
async function need(id) {
  if (!known.has(id)) known.set(id, (await import(`../lib/views/${id}.js`))[id])
  return known.get(id)
}

let serial = 0
function sketch(view, { width = 1200, height = 800, params = {}, model = atlas, ...rest } = {}) {
  return drawView(model, known.get(view), {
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

export const bank = {
  json,
  load,
  need,
  known,
  atlas,
  palette,
  settings,
  plain,
  themeOf,
  sketch,
  view: (id) => known.get(id),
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
  link: (view, more = {}) => 'atlas/?' + new URLSearchParams({ view, ...settings[view], ...more }),
}
