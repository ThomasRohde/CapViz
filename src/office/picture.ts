import type { Scene } from '../scene/frame.js'
import { markup, n } from '../scene/node.js'
import { atlasFonts, systemFonts } from '../scene/text.js'
import { boxOf, clip } from './clip.js'
import type { Extent } from './clip.js'
import { between, inkOf, paint } from './paint.js'
import type { Ink, Item, Label, Matrix, Run, Segment, Shade, Shape, Stroke } from './paint.js'
import { xmlEscape } from './xml.js'

/** The size of a shape before the blur, as a part of the blur. See `layers`. */
const softness = [1.3, 0.8, 0.4, 0, -0.4, -0.8, -1.3]
/** How strong a blurred edge is at each of these distances, from the outside to the inside. */
const strength = [0.1, 0.21, 0.34, 0.5, 0.66, 0.79, 1]

const pathText = (path: readonly Segment[]) =>
  path.map((s) => s[0] + (s.slice(1) as number[]).map(n).join(' ')).join('')

/** Make a path larger or smaller around its middle. */
function grown(form: Shape['form'], by: number): Shape['form'] {
  if (form.type === 'ellipse')
    return { ...form, rx: Math.max(0.1, form.rx + by), ry: Math.max(0.1, form.ry + by) }
  if (form.type === 'rect') {
    const width = Math.max(0.1, form.width + 2 * by),
      height = Math.max(0.1, form.height + 2 * by)
    return { ...form, x: form.x - by, y: form.y - by, width, height, r: Math.max(0, form.r + by) }
  }
  const b = boxOf(form.path)
  const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2]
  const kx = Math.max(0.01, 1 + (2 * by) / (b.width || 1)),
    ky = Math.max(0.01, 1 + (2 * by) / (b.height || 1))
  const path = form.path.map((s) => {
    if (s[0] === 'Z') return s
    const v = (s.slice(1) as number[]).map((p, i) => (i % 2 ? cy + (p - cy) * ky : cx + (p - cx) * kx))
    return [s[0], ...v] as Segment
  })
  return { type: 'path', path }
}

// SVG with plain attributes -----------------------------------------------------------------------

const attr = (list: Readonly<Record<string, string | number | undefined>>) =>
  Object.entries(list)
    .map(([k, v]) =>
      v === undefined ? '' : ' ' + k + '="' + (typeof v === 'number' ? n(v) : xmlEscape(v)) + '"',
    )
    .join('')
const alpha = (ink: Ink) => (ink.alpha < 0.998 ? Number(ink.alpha.toFixed(3)) : undefined)

const strokeAttrs = (s: Stroke | undefined) =>
  s
    ? {
        stroke: '#' + s.color,
        'stroke-opacity': alpha(s),
        'stroke-width': s.width,
        'stroke-linecap': s.cap === 'flat' ? undefined : s.cap,
        'stroke-linejoin': s.join === 'miter' ? undefined : s.join,
        'stroke-dasharray': s.dash?.map(n).join(' '),
      }
    : {}

/** The gradients of one drawing: the name of each one, and its text. */
type Shades = Map<string, string>

function shadeName({ id, from, to, stops }: Shade, shades: Shades): string {
  const body =
    attr({ gradientUnits: 'userSpaceOnUse', x1: from[0], y1: from[1], x2: to[0], y2: to[1] }) +
    '>' +
    stops
      .map(
        (s) =>
          '<stop' + attr({ offset: s.at, 'stop-color': '#' + s.color, 'stop-opacity': alpha(s) }) + '/>',
      )
      .join('') +
    '</linearGradient>'
  let name = shades.get(body)
  if (!name) shades.set(body, (name = id + '-' + (shades.size + 1)))
  return 'url(#' + name + ')'
}

function shapeSvg({ form, fill, stroke, blur, evenodd }: Shape, shades: Shades): string {
  if (blur && fill) {
    // Office ignores a blur. Some shapes on top of each other, each a little smaller, look the same.
    let before = 0
    return softness
      .map((k, i) => {
        const part = (strength[i] * fill.alpha - before) / (1 - before)
        before = strength[i] * fill.alpha
        const { color } = fill
        return shapeSvg(
          { kind: 'shape', form: grown(form, k * blur), fill: { color, alpha: part } },
          shades,
        )
      })
      .join('')
  }
  const look = {
    fill: fill?.shade ? shadeName(fill.shade, shades) : fill ? '#' + fill.color : 'none',
    'fill-opacity': fill?.shade ? undefined : fill && alpha(fill),
    ...strokeAttrs(stroke),
  }
  if (form.type === 'rect') {
    const { x, y, width, height, r } = form
    return '<rect' + attr({ x, y, width, height, rx: r || undefined, ry: r || undefined, ...look }) + '/>'
  }
  if (form.type === 'ellipse') {
    const { x, y, rx, ry } = form
    return rx === ry
      ? '<circle' + attr({ cx: x, cy: y, r: rx, ...look }) + '/>'
      : '<ellipse' + attr({ cx: x, cy: y, rx, ry, ...look }) + '/>'
  }
  return (
    '<path' + attr({ d: pathText(form.path), ...look, 'fill-rule': evenodd ? 'evenodd' : undefined }) + '/>'
  )
}

/** The font names without quotes. Each computer with Office has Arial. */
const familyOf = (family: string) => {
  const names = family.split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
  if (!names.includes('Arial')) names.splice(-1, 0, 'Arial')
  return [...new Set(names)].join(',')
}

function labelSvg(label: Label): string {
  const { lines, anchor, size, family, turn, spacing, strike, halo } = label
  const base = {
    'font-family': familyOf(family),
    'font-size': size,
    'text-anchor': anchor === 'start' ? undefined : anchor,
    'letter-spacing': spacing || undefined,
  }
  const [first] = lines
  return lines
    .flatMap((line) => {
      if (!line.places) return [line]
      // One text for each letter, because Office does not know a list of places.
      const letters = line.runs.flatMap((r) => [...r.text].map((text): Run => ({ ...r, text })))
      return letters.flatMap((r, i) =>
        r.text.trim() && line.places![i] !== undefined
          ? [{ x: line.places![i], y: line.y, runs: [r] }]
          : [],
      )
    })
    .map(({ x, y, runs }) => {
      const spin = turn ? { transform: `rotate(${n(turn)} ${n(first.x)} ${n(first.y)})` } : {}
      const look = (r: Run) => ({
        'font-weight': r.bold ? 700 : 400,
        fill: '#' + r.color,
        'fill-opacity': alpha(r),
        'text-decoration': strike ? 'line-through' : undefined,
      })
      const [head, ...rest] = runs
      const more = rest.map((r) => '<tspan' + attr(look(r)) + '>' + xmlEscape(r.text) + '</tspan>').join('')
      // Office draws the edge of a text above its fill. So the halo is a text of its own, below the real one.
      const under = halo
        ? '<text' +
          attr({ x, y, ...base, ...look(head), fill: '#' + halo.color, ...strokeAttrs(halo), ...spin }) +
          '>' +
          xmlEscape(runs.map((r) => r.text).join('')) +
          '</text>'
        : ''
      return (
        under +
        '<text' +
        attr({ x, y, ...base, ...look(head), ...spin }) +
        '>' +
        xmlEscape(head.text) +
        more +
        '</text>'
      )
    })
    .join('')
}

const matrixText = (m: Matrix) => 'matrix(' + m.map((v) => String(Number(v.toFixed(5)))).join(' ') + ')'

function itemSvg(item: Item, shades: Shades): string {
  if (item.kind === 'group') return '<g>' + item.items.map((i) => itemSvg(i, shades)).join('') + '</g>'
  if (item.kind === 'shape') return shapeSvg(item, shades)
  if (item.kind === 'label') return labelSvg(item)
  return '<g' + attr({ transform: matrixText(item.matrix) }) + '>' + markup(item.mark) + '</g>'
}

/**
 * A drawing as SVG for a program that knows only the basic parts of SVG, such as PowerPoint, Word, Visio or
 * a drawing tool. All values are plain attributes. There is no CSS, no filter and no `paint-order`.
 */
export function toPlainSvg(scene: Scene, options: { ground?: boolean } = {}): string {
  const { width, height } = scene
  const ground =
    options.ground === false ? '' : '<rect' + attr({ x: 0, y: 0, width, height, fill: scene.ground }) + '/>'
  const root = attr({
    xmlns: 'http://www.w3.org/2000/svg',
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
  })
  const shades: Shades = new Map()
  const body = paint(scene)
    .map((i) => itemSvg(i, shades))
    .join('')
  const defs = [...shades]
    .map(([text, name]) => '<linearGradient id="' + xmlEscape(name) + '"' + text)
    .join('')
  return '<svg' + root + '>' + (defs && '<defs>' + defs + '</defs>') + ground + body + '</svg>'
}

// Native shapes of PowerPoint ---------------------------------------------------------------------

export interface NativeOptions {
  /** The place of the picture on the slide, in EMU. */
  x: number
  y: number
  /** EMU for each unit of the scene. */
  scale: number
  /** The first id that is free on the slide. */
  id: number
  /** The names for the list of shapes. */
  names: ReadonlyMap<string, string>
  title: string
  description: string
  /** `false` leaves out the rectangle behind the drawing, when the slide has the same colour. */
  ground?: boolean
}

const colorXml = (i: Ink) =>
  '<a:srgbClr val="' +
  i.color +
  (i.alpha < 0.998 ? '"><a:alpha val="' + Math.round(i.alpha * 100000) + '"/></a:srgbClr>' : '"/>')
const inkXml = (i: Ink) => '<a:solidFill>' + colorXml(i) + '</a:solidFill>'

/** The colour of a gradient at a place along its line. */
function shadeAt(stops: Shade['stops'], t: number): Ink {
  const next = stops.findIndex((s) => s.at >= t)
  if (next < 1) return stops[next < 0 ? stops.length - 1 : 0]
  const [a, b] = [stops[next - 1], stops[next]]
  return between(a, b, (t - a.at) / (b.at - a.at || 1))
}

/** A gradient of PowerPoint goes from one side of the shape to the other. So it can be a part of the full one. */
function shadeXml({ from, to, stops }: Shade, box: Extent): string {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const long = Math.hypot(dx, dy) || 1
  const [ux, uy] = [dx / long, dy / long]
  const half = (Math.abs(box.width * ux) + Math.abs(box.height * uy)) / 2
  const middle = (box.x + box.width / 2 - from[0]) * ux + (box.y + box.height / 2 - from[1]) * uy
  const [start, end] = [(middle - half) / long, (middle + half) / long]
  if (!(end > start)) return inkXml(shadeAt(stops, start))
  const list = [
    { at: 0, ...shadeAt(stops, start) },
    ...stops
      .filter((s) => s.at > start && s.at < end)
      .map((s) => ({ ...s, at: (s.at - start) / (end - start) })),
    { at: 1, ...shadeAt(stops, end) },
  ]
  const turn = Math.round((((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360) * 60000)
  const gs = list.map((s) => `<a:gs pos="${Math.round(s.at * 100000)}">${colorXml(s)}</a:gs>`).join('')
  return `<a:gradFill rotWithShape="1"><a:gsLst>${gs}</a:gsLst><a:lin ang="${turn}" scaled="0"/></a:gradFill>`
}

const around = (boxes: readonly Extent[]): Extent => {
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  }
}

const faceOf = ({ family }: Label) =>
  /Barlow/.test(family) ? atlasFonts.label : /DM Sans/.test(family) ? atlasFonts.body : systemFonts.label

/** Parts of a font size from the baseline to the middle of a line of text. */
const middle = 0.33

/** A drawing as shapes that a person can move, colour and type in. */
export function toShapes(scene: Scene, o: NativeOptions): { xml: string; next: number } {
  let id = o.id
  const frame = { x: 0, y: 0, width: scene.width, height: scene.height }
  const E = (v: number) => Math.round(v * o.scale)
  const place = (b: Extent, tag = 'a', turn = 0) => {
    const [x, y, w, h] = [o.x + E(b.x), o.y + E(b.y), Math.max(1, E(b.width)), Math.max(1, E(b.height))]
    const spin = turn ? ' rot="' + Math.round((((turn % 360) + 360) % 360) * 60000) + '"' : ''
    const own = `<a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/>`
    // A group has the same units as the slide, so its shapes keep their own positions.
    const inner = tag === 'g' ? `<a:chOff x="${x}" y="${y}"/><a:chExt cx="${w}" cy="${h}"/>` : ''
    return '<a:xfrm' + spin + '>' + own + inner + '</a:xfrm>'
  }
  const lineXml = (s: Stroke | undefined) => {
    if (!s) return '<a:ln><a:noFill/></a:ln>'
    const cap = s.cap === 'round' ? 'rnd' : s.cap === 'square' ? 'sq' : 'flat'
    const dash = s.dash
      ? '<a:custDash>' +
        Array.from({ length: s.dash.length / 2 }, (_, i) => {
          const part = (v: number) => Math.max(1, Math.round((v / s.width) * 100000))
          return `<a:ds d="${part(s.dash![2 * i])}" sp="${part(s.dash![2 * i + 1])}"/>`
        }).join('') +
        '</a:custDash>'
      : ''
    const join = s.join === 'miter' ? '<a:miter lim="800000"/>' : '<a:' + s.join + '/>'
    return `<a:ln w="${Math.min(20116800, E(s.width))}" cap="${cap}">${inkXml(s)}${dash}${join}</a:ln>`
  }
  const names = (name: string) => 'id="' + id++ + '" name="' + xmlEscape(name) + '"'

  const shape = (s: Shape, name: string): [string, Extent] => {
    const { form } = s
    let box: Extent, geometry: string
    if (form.type === 'rect') {
      box = form
      const part = Math.round((form.r / Math.min(form.width, form.height)) * 100000)
      geometry = part
        ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.min(50000, part)}"/></a:avLst></a:prstGeom>`
        : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
    } else if (form.type === 'ellipse') {
      box = { x: form.x - form.rx, y: form.y - form.ry, width: 2 * form.rx, height: 2 * form.ry }
      geometry = '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>'
    } else {
      box = boxOf(form.path)
      const point = (x: number, y: number) => `<a:pt x="${E(x - box.x)}" y="${E(y - box.y)}"/>`
      const steps = form.path.map((p) => {
        if (p[0] === 'Z') return '<a:close/>'
        if (p[0] === 'C')
          return (
            '<a:cubicBezTo>' + point(p[1], p[2]) + point(p[3], p[4]) + point(p[5], p[6]) + '</a:cubicBezTo>'
          )
        const tag = p[0] === 'M' ? 'moveTo' : 'lnTo'
        return '<a:' + tag + '>' + point(p[1], p[2]) + '</a:' + tag + '>'
      })
      const size = `w="${Math.max(1, E(box.width))}" h="${Math.max(1, E(box.height))}"`
      geometry =
        '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path ' +
        size +
        '>' +
        steps.join('') +
        '</a:path></a:pathLst></a:custGeom>'
    }
    const soft = s.blur ? '<a:effectLst><a:softEdge rad="' + E(s.blur * 2) + '"/></a:effectLst>' : ''
    const xml =
      '<p:sp><p:nvSpPr><p:cNvPr ' +
      names(name) +
      '/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>' +
      place(box) +
      geometry +
      (s.fill ? (s.fill.shade ? shadeXml(s.fill.shade, box) : inkXml(s.fill)) : '<a:noFill/>') +
      lineXml(s.stroke) +
      soft +
      '</p:spPr></p:sp>'
    return [xml, box]
  }

  /** A text with a place for each letter becomes one text, with its own space after each letter. */
  const spread = (l: Label): Label => {
    const [line] = l.lines
    if (!line.places) return l
    const face = faceOf(l)
    const wide = (r: Run) => face.width(r.text, l.size, r.bold ? 700 : 400)
    const letters = line.runs.flatMap((r) => [...r.text].map((text): Run => ({ ...r, text })))
    const left = letters.map((r, i) => (line.places![i] ?? 0) - wide(r) / 2)
    const runs = letters.map((r, i) =>
      i + 1 < letters.length ? { ...r, spacing: left[i + 1] - left[i] - wide(r) } : r,
    )
    return { ...l, anchor: 'start', lines: [{ x: left[0], y: line.y, runs }] }
  }

  const label = (l: Label): [string, Extent] => {
    const face = faceOf(l)
    const widths = l.lines.map((line) => {
      return line.runs.reduce(
        (a, r) =>
          a + face.width(r.text, l.size, r.bold ? 700 : 400) + r.text.length * (r.spacing ?? l.spacing),
        0,
      )
    })
    const width = Math.max(...widths) * 1.03 + 1
    const [first] = l.lines
    const last = l.lines[l.lines.length - 1]
    const leading = l.lines.length > 1 ? (last.y - first.y) / (l.lines.length - 1) : 0
    const height = l.lines.length * (leading || l.size * 1.15)
    // The box before the turn. Then its middle turns around the start of the text.
    const left = first.x - (l.anchor === 'middle' ? width / 2 : l.anchor === 'end' ? width : 0)
    let cx = left + width / 2,
      cy = (first.y + last.y) / 2 - middle * l.size
    if (l.turn) {
      const t = (l.turn * Math.PI) / 180
      const [dx, dy] = [cx - first.x, cy - first.y]
      cx = first.x + dx * Math.cos(t) - dy * Math.sin(t)
      cy = first.y + dx * Math.sin(t) + dy * Math.cos(t)
    }
    const box = { x: cx - width / 2, y: cy - height / 2, width, height }
    const points = (v: number) => {
      const size = Math.round(((v * o.scale) / 12700) * 100)
      // The place on the slide can be a little smaller than the drawing expects. The least text stays at 10 points.
      return size > 985 && size < 1000 ? 1000 : size
    }
    const glow = l.halo
      ? `<a:effectLst><a:glow rad="${E(l.halo.width * 0.6)}"><a:srgbClr val="${l.halo.color}"/></a:glow></a:effectLst>`
      : ''
    const run = (r: Run) =>
      '<a:r><a:rPr sz="' +
      Math.max(100, points(l.size)) +
      '"' +
      (r.bold ? ' b="1"' : ' b="0"') +
      (l.strike ? ' strike="sngStrike"' : '') +
      ((r.spacing ?? l.spacing) ? ' spc="' + points(r.spacing ?? l.spacing) + '"' : '') +
      ' dirty="0">' +
      inkXml(r) +
      glow +
      '</a:rPr><a:t>' +
      xmlEscape(r.text) +
      '</a:t></a:r>'
    const align = l.anchor === 'middle' ? 'ctr' : l.anchor === 'end' ? 'r' : 'l'
    const space = leading ? Math.round((leading / (l.size * 1.15)) * 100000) : 100000
    const format = `<a:pPr algn="${align}"><a:lnSpc><a:spcPct val="${space}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef></a:pPr>`
    const text = l.lines.map((line) => line.runs.map((r) => r.text).join('')).join(' ')
    const xml =
      '<p:sp><p:nvSpPr><p:cNvPr ' +
      names(text.trim().slice(0, 80)) +
      '/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>' +
      place(box, 'a', l.turn) +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody>' +
      '<a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/>' +
      // A line break inside one paragraph keeps a name together as one text.
      '<a:p>' +
      format +
      l.lines
        .map((line) => line.runs.map(run).join(''))
        .join('<a:br><a:rPr sz="' + Math.max(100, points(l.size)) + '"/></a:br>') +
      '</a:p></p:txBody></p:sp>'
    return [xml, box]
  }

  const group = (
    items: readonly Item[],
    name: string,
    description?: string,
  ): [string, Extent] | undefined => {
    const head = names(name)
    const made = items.flatMap((i): [string, Extent][] => {
      // A soft edge of PowerPoint is inside the shape. So the shape is larger first, and then the frame cuts it.
      if (i.kind === 'shape')
        return (i.blur ? clip({ ...i, form: grown(i.form, i.blur * 1.3) }, frame) : [i]).map((s) =>
          shape(s, name),
        )
      if (i.kind === 'label') return [label(spread(i))]
      if (i.kind === 'group') {
        const inner = group(i.items, o.names.get(i.id ?? '') ?? i.id ?? 'Group')
        return inner ? [inner] : []
      }
      return []
    })
    if (!made.length) return undefined
    const box = around(made.map(([, b]) => b))
    const xml =
      '<p:grpSp><p:nvGrpSpPr><p:cNvPr ' +
      head +
      (description ? ' descr="' + xmlEscape(description) + '"' : '') +
      '/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>' +
      place(box, 'g') +
      '</p:grpSpPr>' +
      made.map(([x]) => x).join('') +
      '</p:grpSp>'
    return [xml, box]
  }
  const ground: Shape = {
    kind: 'shape',
    form: { type: 'rect', ...frame, r: 0 },
    fill: inkOf(scene.ground),
  }
  const all = group([...(o.ground === false ? [] : [ground]), ...paint(scene)], o.title, o.description)
  return { xml: all?.[0] ?? '', next: id }
}
