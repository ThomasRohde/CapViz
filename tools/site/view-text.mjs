// The texts of one page below /views/. A person writes them in site/content/views.mjs. A new view has
// no texts there, and it still gets a correct page: from its own question, guide and channels.
import { families, viewOf, views } from '../../dist/capviz.js'
import { pages } from '../../site/content/views.mjs'

/** The column of the bakery for a role or a kind of data. */
const holds = {
  maturity: 'Maturity',
  target: 'Target',
  importance: 'Importance',
  cost: 'Cost',
  advantage: 'Lead',
  assessed: 'Assessed',
  partner: 'Partner',
  decision: 'Decision',
  units: 'Units',
  systems: 'Systems',
  products: 'Products',
  journeys: 'Journeys',
  programmes: 'Projects',
  links: 'Needs',
}
const columnsOf = ({ kind, roles = [], accept }) => {
  if (kind === 'measures') return ['Skills', 'Process', 'Data']
  const found = holds[kind] ?? roles.map((r) => holds[r]).find(Boolean)
  // A channel with a test needs more than a sheet can hold, such as times.
  return found && !accept ? [found] : []
}

const split = (text) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text]

/** As many full sentences as fit, and at least a part of the first one. */
function short(sentences, most) {
  let text = ''
  for (const s of sentences) if ((text + ' ' + s).trim().length <= most) text = (text + ' ' + s).trim()
  return text || sentences[0].slice(0, most - 1).replace(/\s+\S*$/, '') + '…'
}

/** A page for a view that has no texts yet. Each sentence comes from the view, so it is correct. */
function plain(id) {
  const view = viewOf(id)
  const guide = split(view.guide)
  const own = view.channels.filter((c) => !c.optional).flatMap(columnsOf)
  const more = view.channels.filter((c) => c.optional).flatMap(columnsOf)
  // A view without a necessary channel opens with names only. One column still shows what it does.
  const columns = own.length ? own : more.slice(0, 1)
  const same = views.filter((v) => v.id !== id && v.family === view.family)
  const others = views.filter((v) => v.id !== id && v.family !== view.family)
  return {
    title:
      [`${view.title}: ${view.question} | CapViz`, `${view.question} | CapViz`].find(
        (t) => t.length <= 65,
      ) ?? `${view.title}, a view of business capabilities | CapViz`,
    description: short([view.question, ...guide], 160),
    lead: guide[0],
    read: guide.length > 1 ? guide.slice(1) : guide,
    wide: (view.aspect ?? 0) >= 1.7,
    phone: { width: 420, height: Math.round(420 / Math.min(1, view.aspect ?? 0.8)), names: 'short' },
    columns: [...new Set(columns)],
    extra: [...new Set(more)].filter((c) => !columns.includes(c)),
    sheet: 'The data that it needs',
    other: [...same, ...others].slice(0, 2).map((v) => [v.id, `Your question is: ${v.question}`]),
    find: [view.title, ...view.channels.map((c) => c.label), families[view.family] ?? ''],
  }
}

/** The texts that a person must still write. */
export const missing = (id) =>
  ['title', 'description', 'lead', 'read', 'phone', 'sheet', 'other', 'find'].filter((k) => !pages[id]?.[k])

const made = new Map()
/** The texts of a page. What nobody wrote yet comes from the view itself. */
export function textOf(id) {
  const view = viewOf(id)
  if (made.get(id)?.view !== view) {
    const own = plain(id)
    const text = pages[id]
      ? { ...Object.fromEntries(missing(id).map((k) => [k, own[k]])), ...pages[id] }
      : own
    made.set(id, { view, text })
  }
  return made.get(id).text
}
