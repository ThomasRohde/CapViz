// A capability model as one table, for a CSV file. `fromTable` reads the same rows back, so the names of
// the columns are the names that CapViz knows. The Excel file comes from the library itself.
import { createAtlas } from '../../dist/capviz.js'

/** What CapViz thinks that a column means, from its name alone. */
const roleOf = (name, value) => createAtlas([{ id: 'a', name: 'A', [name]: value }]).measures.get(name).role

const standard = {
  maturity: 'Maturity',
  target: 'Target',
  importance: 'Importance',
  cost: 'Cost',
  people: 'Staff',
  advantage: 'Lead over the market',
  assessed: 'Assessed',
  risk: 'Risk',
  automation: 'AI potential',
  visibility: 'Visibility',
  tolerance: 'Impact tolerance',
  restart: 'Restart time',
}
/** Values of these roles need more than one cell, or a declaration in the JSON file. */
const complex = ['aspect', 'load', 'partner', 'decision']
/** Columns to fill in, for a model that has names only. */
const empty = ['Maturity', 'Target', 'Importance', 'Cost', 'Assessed', 'Owner', 'Needs']

function measures(atlas) {
  return [...atlas.measures.values()]
    .filter((m) => m.type !== 'series' && m.type !== 'text' && !complex.includes(m.role))
    .map((m) => {
      const value = m.type === 'date' ? '2026-01-01' : m.type === 'number' ? 1 : 'a'
      const unit = m.unit && m.unit !== m.id ? ` (${m.unit})` : ''
      const names = [m.label + unit, (standard[m.role] ?? m.label) + unit, standard[m.role], m.label]
      const name = names.find((n) => n && roleOf(n, value) === m.role) ?? m.label
      const labels = new Map(m.categories.map((c) => [c.value, c.label]))
      const read = (leaf) => {
        const v = atlas.value(m, leaf)
        return m.type === 'category' && v !== undefined ? (labels.get(String(v)) ?? v) : v
      }
      return { name, read }
    })
}

function lists(atlas) {
  const columns = []
  const add = (name, role, pick = () => true, cells = ({ name }) => [name]) => {
    const set = [...atlas.sets.values()].find((s) => s.role === role)
    if (!set) return
    const items = set.items.filter((i) => pick(i, set))
    const read = (leaf) =>
      items
        .filter((i) => i.nodes.includes(leaf))
        .flatMap((i) => cells(i, leaf))
        .join('; ') || undefined
    columns.push({ name, read })
  }
  add('Owner', 'units')
  // A sheet has no place for the layer or the state of a system. So it has the first layer only.
  add(
    'Systems',
    'systems',
    (i, set) => i.state !== 'none' && (!set.layers?.length || i.layer === set.layers[0]),
  )
  add('Products', 'products')
  // The journey with times is in the JSON file. In a sheet, each number is the place of a step. It
  // comes from the steps, because the rows of the sheet have the order of the tree.
  add(
    'Journeys',
    'journeys',
    (i) => !i.steps.some((s) => s.start !== undefined),
    (i, leaf) => i.steps.flatMap((s, at) => (s.node === leaf ? `${i.name} (${at + 1})` : [])),
  )
  if (atlas.links.length) {
    const hours = (h) => (h === undefined ? '' : h % 24 === 0 && h ? ` (${h / 24} d)` : ` (${h} h)`)
    const read = (leaf) =>
      atlas.links
        .filter((l) => l.to === leaf)
        .map((l) => l.from.name + hours(l.delay))
        .join('; ') || undefined
    columns.push({ name: 'Needs', read })
  }
  return columns
}

/** One row for each capability. Domain and group stand in each row, so that a filter works. */
export function table(atlas) {
  const flat = atlas.leaves.every((l) => l.group.implicit || l.group === l)
  const tree = [
    { name: 'Domain', read: (l) => l.domain.name },
    ...(flat
      ? []
      : [
          {
            name: 'Group',
            read: (l) => (l.group.implicit || l.group === l ? undefined : l.group.name),
          },
        ]),
    { name: 'Capability', read: (l) => l.name },
    // CapViz reads these two only when they are written with small letters.
    { name: 'short', read: (l) => (l.short === l.name ? undefined : l.short) },
    { name: 'description', read: (l) => l.description },
  ].filter((c) => atlas.leaves.some((l) => c.read(l) !== undefined))
  const values = [...measures(atlas), ...lists(atlas)]
  const columns = [
    ...tree,
    ...(values.length ? values : empty.map((name) => ({ name, read: () => undefined }))),
  ]
  return { columns, rows: atlas.leaves.map((l) => columns.map((c) => c.read(l))) }
}

/** Text with commas, decimal points and the mark at the start that tells Excel that it is UTF-8. */
export function csv({ columns, rows }) {
  const cell = (v) => {
    const s = v === undefined ? '' : String(v)
    return /[",;\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
  }
  return (
    '\uFEFF' + [columns.map((c) => c.name), ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
  )
}
