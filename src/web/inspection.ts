import type { Bounds } from '../index.js'
import { escapeXml } from '../render/svg.js'
import { autoTitle, type Run } from './study.js'
const colors = {
  guides: '#007bce',
  mismatch: '#d05712',
  space: '#9e3994',
  stretch: '#a65b00',
  labels: '#007c61',
  movement: '#c53055',
}
export type Overlay = keyof typeof colors
export const overlayNames: Record<Overlay, string> = {
  guides: 'Alignment guides',
  mismatch: 'Uneven row heights',
  space: 'Empty rectangles',
  stretch: 'Stretched groups',
  labels: 'Label bounds',
  movement: 'Movement after edits',
}
export const percent = (n: number | null) => (n == null ? '—' : (100 * n).toFixed(1) + '%')
const px = (n: number) => Math.round(n * 10) / 10 + ' px'
const count = (n: number) => n.toLocaleString('en')
const area = (b: Bounds) => b.width * b.height
const box = (r: Bounds, color: string, fill: number, dash = false, thick = 1.5) =>
  '<rect x="' +
  r.x +
  '" y="' +
  r.y +
  '" width="' +
  r.width +
  '" height="' +
  r.height +
  '" stroke="' +
  color +
  '" stroke-width="' +
  thick +
  '" fill="' +
  color +
  '" fill-opacity="' +
  fill +
  '"' +
  (dash ? ' stroke-dasharray="6 4"' : '') +
  '/>'
const line = (x: number, y: number, u: number, v: number, color: string, dash = false) =>
  '<path d="M' +
  x +
  ' ' +
  y +
  ' L' +
  u +
  ' ' +
  v +
  '" stroke="' +
  color +
  '" stroke-width="1.75" fill="none"' +
  (dash ? ' stroke-dasharray="6 4"' : '') +
  '/>'

export function overlays(
  scene: HTMLElement,
  r: Run,
  show: Set<Overlay>,
  selected?: string,
  highlight?: Bounds,
) {
  const svg = scene.querySelector('svg')
  if (!svg) return
  svg.querySelector('[data-overlay]')?.remove()
  if (!show.size && !selected && !highlight) return
  const byId = new Map(r.map.nodes.map((n) => [n.id, n]))
  const out: string[] = []
  const add = (name: Overlay, content: string) => {
    if (content) out.push('<g data-layer="' + name + '">' + content + '</g>')
  }
  const { groups, change } = r.analysis
  for (const g of groups) {
    if (show.has('space') && area(g.space.largest) > 0)
      add('space', box(g.space.largest, colors.space, 0.19, true))
    if (show.has('guides')) {
      add(
        'guides',
        g.guides
          .map((l) => line(l.x, l.y, l.x, l.end, l.cross ? '#4b38ce' : colors.guides, l.cross))
          .join(''),
      )
      for (const b of g.bands)
        if (b.ids.length > 1) add('guides', line(b.x, b.y, b.x + b.width, b.y, colors.guides, true))
    }
    if (show.has('mismatch'))
      for (const b of g.bands)
        if (b.mismatch > 0) {
          for (const id of b.ids) {
            const n = byId.get(id)!
            if (n.height < b.height)
              add(
                'mismatch',
                box(
                  { x: n.x, y: n.y + n.height, width: n.width, height: b.height - n.height },
                  colors.mismatch,
                  0.24,
                ),
              )
          }
        }
  }
  if (show.has('stretch')) {
    for (const n of r.map.nodes) {
      if (!n.fit) continue
      add('stretch', box(n, colors.stretch, 0, true, 2))
      if (n.height > n.fit.height)
        add(
          'stretch',
          box(
            { x: n.x, y: n.y + n.fit.height, width: n.width, height: n.height - n.fit.height },
            colors.stretch,
            0.26,
          ),
        )
    }
  }
  if (show.has('labels'))
    add(
      'labels',
      r.map.nodes
        .map((n) =>
          box(
            { ...n.label.box, x: n.x + n.label.box.x, y: n.y + n.label.box.y },
            n.label.fits ? colors.labels : '#b4172e',
            0.035,
            true,
          ),
        )
        .join(''),
    )
  if (show.has('movement') && change) {
    const paths = change.changes.flatMap((c) => {
      if (c.absolute < 0.1) return []
      const angle = (Math.atan2(c.to.y - c.from.y, c.to.x - c.from.x) * 180) / Math.PI
      return [
        line(c.from.x, c.from.y, c.to.x, c.to.y, colors.movement) +
          '<circle cx="' +
          c.from.x +
          '" cy="' +
          c.from.y +
          '" r="3" fill="white" stroke="' +
          colors.movement +
          '"/>' +
          '<path d="M0 0L-10 -5L-10 5Z" fill="' +
          colors.movement +
          '" transform="translate(' +
          c.to.x +
          ' ' +
          c.to.y +
          ') rotate(' +
          angle +
          ')"/>',
      ]
    })
    const common = new Set(change.changes.map((c) => c.id))
    for (const n of r.map.nodes) if (!common.has(n.id)) paths.push(box(n, '#008149', 0.12, false, 3))
    for (const n of r.previous?.nodes ?? [])
      if (!byId.has(n.id)) paths.push(box(n, colors.movement, 0.04, true))
    add('movement', paths.join(''))
  }
  const hit = highlight ?? (selected ? byId.get(selected) : undefined)
  if (hit) out.push(box(hit, '#ee9006', 0.06, false, 4))
  if (out.length)
    svg.insertAdjacentHTML(
      'beforeend',
      '<g pointer-events="none" data-overlay="true" aria-hidden="true">' + out.join('') + '</g>',
    )
}
export function overlayChoices() {
  return (Object.keys(overlayNames) as Overlay[])
    .map(
      (k) =>
        '<label class="check"><input type="checkbox" value="' +
        k +
        '" data-layer-toggle="' +
        k +
        '" style="accent-color:' +
        colors[k] +
        '"><i style="background:' +
        colors[k] +
        '"></i>' +
        overlayNames[k] +
        '</label>',
    )
    .join('')
}
export function findings(r: Run) {
  const g = r.analysis.groups
  const severe = g
    .slice()
    .sort((a, b) => b.peakMismatch - a.peakMismatch)
    .find((x) => x.peakMismatch > 0)
  const open = g
    .slice()
    .sort((a, b) => area(b.space.largest) - area(a.space.largest))
    .find((x) => area(x.space.largest) > 0)
  const orphan = g.find((x) => x.orphans > 0)
  const list: { title: string; name: string; bounds: Bounds; layer: Overlay }[] = []
  const largest = r.map.nodes.find(
    (n) => n.fit && area(n) / (n.fit.width * n.fit.height) === r.analysis.metrics.maxAreaRatio,
  )
  if (largest)
    list.push({
      title: 'Largest expansion · ' + r.analysis.metrics.maxAreaRatio.toFixed(2) + '×',
      name: largest.name,
      bounds: largest,
      layer: 'stretch',
    })
  if (severe)
    list.push({
      title: 'Largest step · ' + px(severe.peakMismatch),
      name: severe.name,
      bounds: severe.bands.find((b) => b.mismatch === severe.peakMismatch)!,
      layer: 'mismatch',
    })
  if (open)
    list.push({
      title: 'Largest gap · ' + count(Math.round(area(open.space.largest))) + ' px²',
      name: open.name,
      bounds: open.space.largest,
      layer: 'space',
    })
  if (orphan)
    list.push({
      title: 'Isolated row',
      name: orphan.name,
      bounds: orphan.bands.find((b) => b.orphan)!,
      layer: 'guides',
    })
  return list
}
export function comparison(runs: Run[]) {
  if (runs.length < 2) return ''
  const row = (name: string, value: (r: Run) => string) =>
    '<tr><th scope="row">' +
    name +
    '</th>' +
    runs.map((r) => '<td>' + value(r) + '</td>').join('') +
    '</tr>'
  return (
    '<table class="metrics"><thead><tr><th scope="col">At target size</th><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody>' +
    row('Display type', (r) => px(r.analysis.metrics.displayType)) +
    row('Frame fill', (r) => percent(r.analysis.metrics.frameFill)) +
    row('Largest step', (r) => px(r.analysis.metrics.worstMismatch)) +
    (runs.some((r) => r.analysis.metrics.stretchedGroups)
      ? row('Added height, max', (r) => px(r.analysis.metrics.maxAddedHeight)) +
        row('Area ratio, max', (r) => r.analysis.metrics.maxAreaRatio.toFixed(2) + '×')
      : '') +
    row('Shared edges', (r) => percent(r.analysis.metrics.guides)) +
    row('Free space', (r) => percent(r.analysis.metrics.empty)) +
    (runs.some((r) => r.previous)
      ? row('Mean move', (r) => (r.analysis.change ? px(r.analysis.change.absolute) : '—'))
      : '') +
    row('Failed checks', (r) => String(r.violations.length)) +
    '</tbody></table>'
  )
}
function autoReport({ map }: Run) {
  if (!map.auto) return ''
  const { comparison: c, reason } = map.auto
  const group = c?.groupId && map.nodes.find((n) => n.id === c.groupId)
  const detail = c
    ? [
        'Domain rows ' + c.rows.join(' → '),
        (c.savedLeafAreas < 0 ? 'Extra space ' : 'Space saved ') +
          Math.abs(c.savedLeafAreas).toFixed(2) +
          ' leaf areas',
        'Type ' + c.displayType.map(px).join(' → '),
        ...(group ? ['Less stretch in ' + escapeXml(group.name)] : []),
      ].join('<br>')
    : ''
  return (
    '<div class="auto-choice"><strong>' +
    autoTitle(map) +
    '</strong><p>' +
    escapeXml(reason) +
    '</p>' +
    (detail ? '<small>Flush → Adaptive Flush</small>' + detail : '') +
    '</div>'
  )
}
export function report(r: Run) {
  const { map, analysis: a } = r
  const { metrics: m, change } = a
  const stats = map.stats
  const section = (name: string, rows: [string, string | number][]) =>
    '<h3>' +
    name +
    '</h3><dl>' +
    rows.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') +
    '</dl>'
  const fit =
    m.displayType < 10
      ? 'Zoom or reduce visible levels.'
      : m.displayType < 13
        ? 'Check small text in the target frame.'
        : ''
  const list = r.violations.length
    ? '<div class="warn">' +
      r.violations.length +
      ' failed checks. ' +
      r.violations
        .slice(0, 3)
        .map((v) => escapeXml(v.id ?? v.code) + ' · ' + escapeXml(v.message))
        .join('<br>') +
      '</div>'
    : ''
  const checks =
    list +
    (stats.fallback ? '<p class="warn">Using the balanced fallback. Excluded from blind review.</p>' : '') +
    (fit ? '<p class="warn">' + fit + '</p>' : '')
  const targets = findings(r)
    .map(
      (f, i) =>
        '<button data-finding="' +
        i +
        '"><b>' +
        f.title +
        '</b><span>' +
        escapeXml(f.name) +
        '</span></button>',
    )
    .join('')
  const paths = r.history.at(-1)
  return (
    checks +
    autoReport(r) +
    section('At the target size', [
      ['Display type', px(m.displayType)],
      ['Frame fill', percent(m.frameFill)],
      ['Leaf coverage', percent(m.coverage)],
      ['Text clearance', px(m.minimumTextMargin)],
      ['Failed checks', r.violations.length],
    ]) +
    (targets ? '<h3>Locate on map</h3><div class="targets">' + targets + '</div>' : '') +
    section('Arrangement', [
      ['Capabilities', count(m.nodes)],
      ['Visible leaves', count(m.leaves)],
      ['Levels', m.maxDepth],
      ['Outer row step', px(m.rootMismatch)],
      ['Worst row step', px(m.worstMismatch)],
      ['Expanded groups', m.stretchedGroups],
      ['Most height added', px(m.maxAddedHeight)],
      ['Most width added', px(m.maxAddedWidth)],
      ['Largest area ratio', m.maxAreaRatio.toFixed(2) + '×'],
      ['Row width variation', percent(m.raggedness)],
      ['Isolated rows', m.orphanRows],
      ['Shared edges', percent(m.guides)],
      ['Cross-level edges', percent(m.crossLevel)],
      ['Free space', percent(m.empty)],
      ['Gap clusters', m.pockets],
      ['Fragmentation', percent(m.fragmentation)],
      ['Outline loss', percent(m.silhouette)],
    ]) +
    (change
      ? section('Change from prior map', [
          ['Common nodes', change.common],
          ['Mean move', px(change.absolute)],
          ['Within parent', px(change.relative)],
          ['Unchanged p95', px(change.p95)],
          ['Neighbours retained', percent(change.neighbours)],
          ['Row changes', change.bandChanges],
          ['Region changes', change.regionChanges],
          ...(paths
            ? ([
                ['Drift from start', px(paths.drift)],
                ['Path travelled', px(paths.path)],
              ] as [string, string][])
            : []),
        ])
      : '') +
    section('Search', [
      ['Last layout', r.time.toFixed(1) + ' ms'],
      ['Candidate count', count(stats.candidates)],
      ['Frontier peak', stats.maxFrontier],
      ['Beam peak', stats.maxBeam],
      ['Finalists', count(stats.finalists)],
      ['Height matches', count(stats.heightMatches)],
      ['Work units', count(stats.attempts)],
      ['Budget', count(stats.searchLimit)],
      ['Sampling limits', stats.truncatedGroups],
    ]) +
    '<details><summary>Decision log</summary><ul>' +
    stats.reasons.map((reason) => '<li>' + escapeXml(reason) + '</li>').join('') +
    '</ul></details>'
  )
}
