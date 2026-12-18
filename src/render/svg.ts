import type { Layout } from '../core/types.js'
import { hierarchyStyle } from '../core/text.js'
export const escapeXml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  )
const colors = [
  ['#215575', '#dceaf2', '#b4cddc'],
  ['#14685f', '#daeee8', '#acd3c9'],
  ['#425783', '#e5e9f4', '#c4cde1'],
  ['#30697c', '#dceef2', '#b1d1db'],
  ['#5d527b', '#eae6f2', '#cec4de'],
  ['#37684c', '#e3efe4', '#bfd8c3'],
]
export function renderSvg(l: Layout) {
  const w = l.width,
    h = l.height
  const out = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" font-family="Arial, Helvetica, sans-serif" role="img"><title>' +
      escapeXml(l.name) +
      '</title>',
  ]
  const single = l.nodes.filter((n) => !n.parentId).length === 1
  const layered = hierarchyStyle(l.options)
  let index = -1
  for (const n of l.nodes) {
    const { x, y, width, height, leaf, depth, label } = n
    const primary = depth === (single ? 2 : 1)
    if (primary) index++
    const [ink, tint, border] = colors[Math.max(0, index) % colors.length]
    const dark = !leaf && (primary || depth === 1)
    const level = depth - (single ? 2 : 1)
    const base = leaf
      ? '#ffffff'
      : level < 0
        ? '#eef2f5'
        : layered && level > 0
          ? level % 2
            ? '#f7fafb'
            : '#eaf1f5'
          : tint
    const stroke = leaf ? '#bdcdd5' : border
    const head = depth === 1 && single ? '#19374c' : ink
    const fg = leaf ? '#153349' : dark ? '#ffffff' : ink
    out.push(
      `<g data-id="${escapeXml(n.id)}" transform="translate(${x} ${y})"><title>${escapeXml(n.name)}${n.collapsed ? ' (collapsed)' : ''}</title><rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" fill="${base}" rx="4" stroke="${stroke}"/>`,
    )
    if (dark)
      out.push(
        `<path fill="${head}" d="M0 4Q0 0 4 0H${width - 4}Q${width} 0 ${width} 4V${l.options.titleHeight}H0Z"/>`,
      )
    else if (layered && !leaf) {
      out.push(
        `<rect x=".5" y=".5" rx="3" width="${width - 1}" height="${l.options.titleHeight - 1}" fill="${ink}" fill-opacity="${level % 2 ? 0.1 : 0.16}"/>`,
      )
      out.push(`<path fill="${ink}" d="M0 4Q0 0 4 0V${l.options.titleHeight}H0Z"/>`)
    }
    if (n.collapsed && width >= 24 && height >= 14)
      out.push(
        `<path d="M${width - 16} ${height - 4}h11v-4m-8 1h5v-4" fill="none" stroke="${ink}" stroke-width="1.5"/>`,
      )
    const centre = leaf ? height / 2 : l.options.titleHeight / 2
    const y0 = centre - ((label.lines.length - 1) * label.lineHeight) / 2 + label.size * 0.35
    const left = layered && !leaf && label.widths.every((length) => length + 22 <= width)
    const start = left ? 12 : width / 2
    out.push(
      `<text fill="${fg}" font-size="${label.size}" font-weight="${leaf ? 400 : 700}" text-anchor="${left ? 'start' : 'middle'}">`,
    )
    label.lines.forEach((v, i) =>
      out.push(`<tspan x="${start}" y="${y0 + i * label.lineHeight}">${escapeXml(v)}</tspan>`),
    )
    out.push('</text></g>')
  }
  return out.join('') + '</svg>'
}
