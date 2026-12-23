export type Attrs = Record<string, string | number | undefined | null | false>
/** One SVG element. Text children are plain strings and are always escaped. */
export interface Mark {
  tag: string
  attrs: Attrs
  children: (Mark | string)[]
}
export type Child = Mark | string | undefined | null | false | Child[]

const flat = (list: Child[], out: (Mark | string)[] = []) => {
  for (const c of list) {
    if (Array.isArray(c)) flat(c, out)
    else if (c !== undefined && c !== null && c !== false) out.push(c)
  }
  return out
}

export const h = (tag: string, attrs: Attrs = {}, ...children: Child[]): Mark => ({
  tag,
  attrs,
  children: flat(children),
})
export const g = (attrs: Attrs, ...children: Child[]) => h('g', attrs, ...children)
export const rect = (x: number, y: number, width: number, height: number, attrs: Attrs = {}) =>
  h('rect', { x, y, width: Math.max(0, width), height: Math.max(0, height), ...attrs })
export const circle = (cx: number, cy: number, r: number, attrs: Attrs = {}) =>
  h('circle', { cx, cy, r, ...attrs })
export const path = (d: string, attrs: Attrs = {}) => h('path', { d, ...attrs })
export const line = (x1: number, y1: number, x2: number, y2: number, attrs: Attrs = {}) =>
  path('M' + n(x1) + ' ' + n(y1) + 'L' + n(x2) + ' ' + n(y2), attrs)

export const n = (v: number) => {
  const r = Math.round(v * 100) / 100
  return String(Object.is(r, -0) ? 0 : r)
}
export const escape = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

export const attrText = (v: string | number) => (typeof v === 'number' ? n(v) : v)

export function markup(m: Mark | string): string {
  if (typeof m === 'string') return escape(m)
  let s = '<' + m.tag
  for (const k in m.attrs) {
    const v = m.attrs[k]
    if (v !== undefined && v !== null && v !== false) s += ' ' + k + '="' + escape(attrText(v)) + '"'
  }
  if (!m.children.length) return s + '/>'
  return s + '>' + m.children.map(markup).join('') + '</' + m.tag + '>'
}
