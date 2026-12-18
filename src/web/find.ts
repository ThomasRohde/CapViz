import { escapeXml } from '../render/svg.js'
import type { Run } from './study.js'
import { $, input, button } from './ui.js'

export function explore(
  r: Run,
  selected: string | undefined,
  collapsed: Set<string>,
  select: (id: string, focus: boolean) => void,
  collapse: (id: string) => void,
) {
  const { nodes, options } = r.map
  const dict = new Map(nodes.map((n) => [n.id, n]))
  const picked = selected ? dict.get(selected) : undefined
  const current = $('selection')
  current.hidden = !picked
  const parent = (id: string | null) => (id ? (dict.get(id)?.name ?? '') : r.source.name)
  if (picked) {
    const n = picked
    const path = []
    let p = n.parentId
    while (p) {
      path.unshift(parent(p))
      p = dict.get(p)?.parentId ?? null
    }
    current.innerHTML =
      '<strong>' +
      escapeXml(n.name) +
      '</strong><p>' +
      escapeXml(path.join(' › ') || r.source.name) +
      '</p><p>' +
      escapeXml(n.id) +
      '</p>' +
      '<dl><dt>Position</dt><dd>' +
      n.x +
      ', ' +
      n.y +
      '</dd><dt>Within parent</dt><dd>' +
      n.localX +
      ', ' +
      n.localY +
      '</dd><dt>Size</dt><dd>' +
      n.width +
      ' × ' +
      n.height +
      '</dd><dt>Level / row</dt><dd>' +
      n.depth +
      ' / ' +
      (n.row + 1) +
      '</dd></dl>'
    function action(label: string, fn: () => void) {
      const b = document.createElement('button')
      b.textContent = label
      b.onclick = fn
      current.append(b)
    }
    action('Zoom here', () => select(n.id, true))
    if (!n.leaf) action('Collapse', () => collapse(n.id))
    else if (collapsed.has(n.id)) action('Expand', () => collapse(n.id))
    else if (n.collapsed)
      current.append(
        document.createTextNode(options.depth === n.depth ? 'At depth limit' : 'Collapsed in input'),
      )
  }
  const q = input('query').value.trim().toLowerCase()
  const hits = nodes.filter((n) => !q || n.name.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
  const first = hits.slice(0, 100)
  $('resultCount').textContent = (hits.length > 100 ? 'First 100 of ' : '') + hits.length + ' visible'
  button('expandAll').disabled = !collapsed.size && !options.depth
  $('results').replaceChildren(
    ...first.map((n) => {
      const b = document.createElement('button')
      b.classList.toggle('picked', n.id === selected)
      b.innerHTML =
        '<span>' +
        escapeXml(n.name) +
        '</span><small>' +
        n.depth +
        ' · ' +
        escapeXml(parent(n.parentId)) +
        '</small>'
      b.title = n.id
      b.onclick = () => select(n.id, true)
      return b
    }),
  )
}
