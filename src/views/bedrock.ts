import { groupCount, groupWords } from '../model/count.js'
import { severity } from '../model/roles.js'
import type { Item, Node } from '../model/types.js'
import { g, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { random, range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { count, defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'

interface Strip {
  item?: Item
  from: number
  to: number
  /** For each column, the top and the bottom of the system as parts of the layer. */
  parts: Part[]
}
type Part = readonly [number, number]

interface Place {
  from: number
  to: number
  hi: number
  lo: number
}

/** The columns with the most room for a name, and the height that they have in common. */
function widest(parts: readonly Part[], first: number, last: number): Place {
  let best: Place = { from: first, to: first + 1, hi: parts[first][0], lo: parts[first][1] }
  let most = 0
  for (let from = first; from < last; from++) {
    let hi = 0,
      lo = 1
    for (let to = from + 1; to <= last; to++) {
      hi = Math.max(hi, parts[to - 1][0])
      lo = Math.min(lo, parts[to - 1][1])
      const room = Math.max(0, lo - hi) * (to - from)
      if (room > most + 1e-9) {
        most = room
        best = { from, to, hi, lo }
      }
    }
  }
  return best
}

/** Where the name of a system stands. After a large step, the name stands there again. */
function places(parts: readonly Part[], column: number): Place[] {
  const visit = (first: number, last: number, always: boolean): Place[] => {
    if (first >= last || (!always && (last - first) * column < 80)) return []
    const best = widest(parts, first, last)
    return [best, ...visit(first, best.from, false), ...visit(best.to, last, false)]
  }
  return visit(0, parts.length, true)
}

export const bedrock = defineView({
  id: 'bedrock',
  title: 'Bedrock',
  question: 'What does each capability stand on?',
  family: 'connection',
  guide:
    'The groups stand on the surface. The rock below is the technology that carries them. A wide layer carries many groups. Read down to find a weak layer. A cracked layer is at the end of its support.',
  ground: (t) => groundOf(t, '#E6EEF0'),
  // The columns are domains, so the size of the model makes no difference.
  limit: Infinity,
  channels: [
    {
      key: 'systems',
      label: 'Technology',
      kind: 'set',
      roles: ['systems'],
      hint: 'Add a set of systems with the role "systems". Give each one a layer, a state and the capabilities that it carries.',
    },
  ],
  draw(c) {
    const set = c.set('systems')!
    // With many groups, the domains stand on the surface.
    const many = c.atlas.groups.length > 44
    const columns = many ? c.atlas.domains : c.atlas.groups
    const layers = set.layers.length ? set.layers : [set.label]
    const side = Math.min(130, c.width * 0.1)
    const w = (c.width - side) / columns.length
    const X = (i: number) => side + i * w
    const house = Math.min(165, c.height * 0.25)
    const strips = layers.map((layer) => {
      const items = set.items.filter((i) => (i.layer ?? set.label) === layer)
      const on = columns.map((col) =>
        items.filter((i) => i.nodes.some((l) => (many ? l.domain : l.group) === col)),
      )
      const out: Strip[] = []
      const busy: (Item | undefined)[][] = []
      // Each system keeps one track while it goes under groups that are next to each other.
      on.forEach((here, i) => {
        const before = busy[i - 1] ?? []
        const now: (Item | undefined)[] = []
        for (const it of here) {
          const k = before.indexOf(it)
          if (k >= 0) now[k] = it
        }
        for (const it of here) {
          if (now.includes(it)) continue
          let k = 0
          while (now[k]) k++
          now[k] = it
        }
        busy.push(now)
      })
      const tracks = Math.max(1, ...busy.map((b) => b.length))
      // The systems below one group share the height, so a layer has no holes. A system with a different
      // number of neighbours below the next group gets a step there, as rock has at a fault.
      const share = (i: number, item: Item | undefined): Part => {
        const here = busy[i].filter((x) => x)
        const k = here.indexOf(item)
        return item ? [k / here.length, (k + 1) / here.length] : [0, 1]
      }
      for (let t = 0; t < tracks; t++) {
        let i = 0
        while (i < columns.length) {
          const item = busy[i][t]
          const same = (j: number) => busy[j][t] === item && (!!item || !busy[j].some((x) => x))
          if (!same(i)) {
            i++
            continue
          }
          let j = i + 1
          while (j < columns.length && same(j)) j++
          if (item || t === 0)
            out.push({ item, from: i, to: j, parts: range(j - i).map((q) => share(i + q, item)) })
          i = j
        }
      }
      return { layer, tracks, out }
    })
    const weight = strips.map((s) => 1 + (s.tracks - 1) * 0.55)
    const total = weight.reduce((a, b) => a + b, 0)
    const top = house + 6
    const deep = c.height - top - 8
    const Y = [top]
    weight.forEach((v) => Y.push(Y[Y.length - 1] + (v / total) * deep))
    const thin = Math.min(1, deep / total / 105)
    const last = layers.length
    const wave = (k: number, x: number) =>
      Y[k] +
      (k === 0
        ? 3 * Math.sin(x / 90)
        : k === last
          ? 5 * Math.sin(x / 140)
          : ((9 + (k % 3) * 2) * Math.sin(x / 170 + k * 1.1) + 4.5 * Math.sin(x / 61 + k * 2)) * thin)
    const edge = (k: number, part: number, x: number) => wave(k, x) + (wave(k + 1, x) - wave(k, x)) * part
    const band = (k: number, s: Strip) => {
      const up: Point[] = [],
        down: Point[] = []
      const steps = Math.max(1, Math.round(w / 9))
      s.parts.forEach(([hi, lo], q) => {
        for (let i = 0; i <= steps; i++) {
          const x = X(s.from + q) + (w * i) / steps
          up.push([x, edge(k, hi, x)])
          down.push([x, edge(k, lo, x)])
        }
      })
      return 'M' + [...up, ...down.reverse()].map((p) => n(p[0]) + ' ' + n(p[1])).join('L') + 'Z'
    }
    const night = c.theme.dark
    const rock = night
      ? ['#2B4650', '#304E5A', '#365764', '#3D606E', '#456A79']
      : ['#D5DFDB', '#AFC3C4', '#8CA7AC', '#829FA7', '#45636E']
    const tone = (k: number) =>
      rock[Math.min(rock.length - 1, Math.round((k / Math.max(1, last - 1)) * (rock.length - 1)))]
    const old = night ? '#D9A21B' : '#E8B23A',
      end = '#C63D22',
      none = night ? '#050E13' : '#102B35'
    // The groups are buildings on the surface.
    c.add(
      columns.map((col, i) => {
        const hue = c.color(col)
        const fill = night ? c.tint(hue, 0.15) : c.shade(hue, 0.25)
        const y = wave(0, X(i) + w / 2) - house
        const size = Math.min(15, w * 0.34)
        const flat = w > 88
        const name = c.text.place(col.short, {
          width: flat ? w - 14 : house - 20,
          height: flat ? house - 20 : w - 10,
          max: flat ? 15 : size,
          min: 8,
          weight: 600,
          lines: 3,
        })
        return c.cap(
          col,
          { x: X(i) + 2, y, width: w - 4, height: house },
          { 'data-group': 1 },
          path(
            'M' +
              n(X(i) + 2.5) +
              ' ' +
              n(y + house + 4) +
              'V' +
              n(y) +
              'h' +
              n(w - 5) +
              'V' +
              n(y + house + 4) +
              'Z',
            { fill, 'data-mark': 1 },
          ),
          flat
            ? c.lines(X(i) + 10, y + 10 + name.size, name.lines, name.size, name.leading, {
                'font-weight': 600,
                fill: c.on(fill),
              })
            : g(
                { transform: 'translate(' + n(X(i) + w / 2) + ' ' + n(y + house - 10) + ') rotate(-90)' },
                c.block(0, 0, name, { 'text-anchor': 'start', 'font-weight': 600, fill: c.on(fill) }),
              ),
        )
      }),
    )
    const weak = new Map<Node, Item[]>()
    strips.forEach(({ layer, out }, k) => {
      const mid = (Y[k] + Y[k + 1]) / 2
      const title = c.text.place(layer, {
        width: side - 14,
        height: Y[k + 1] - Y[k],
        max: 16,
        min: 10,
        weight: 700,
      })
      c.add(c.block(0, mid, title, { 'text-anchor': 'start', 'font-weight': 700 }))
      for (const s of out) {
        const { item } = s
        const bad = item ? severity(item.state) : 3
        const fill = bad === 0 ? tone(k) : bad === 1 ? old : bad === 2 ? end : none
        const joint = { stroke: c.ground, 'stroke-width': 3.2, 'stroke-linejoin': 'round' }
        const marks: Mark[] = [path(band(k, s), { fill, ...joint, 'data-mark': 1 })]
        const next = random((item?.id ?? layer) + s.from)
        const a = X(s.from),
          b = X(s.to),
          wide = b - a
        const part = (x: number) =>
          s.parts[Math.max(0, Math.min(s.parts.length - 1, Math.floor((x - a) / w)))]
        const hi = (x: number) => edge(k, part(x)[0], x),
          lo = (x: number) => edge(k, part(x)[1], x)
        if (bad === 2) {
          const cracks = Math.max(2, Math.round(wide / 28))
          for (let z = 0; z < cracks; z++) {
            let px = a + wide * (0.05 + (0.9 * (z + 0.3 * next() + 0.2)) / cracks)
            let py = hi(px) + 2
            let d = 'M' + n(px) + ' ' + n(py)
            const stop = lo(px) - 3
            while (py < stop) {
              px = Math.max(a + 4, Math.min(b - 4, px + (next() - 0.5) * 17))
              py = Math.min(stop, py + 9 + next() * 9)
              d += 'L' + n(px) + ' ' + n(py)
            }
            marks.push(
              path(d, {
                fill: 'none',
                stroke: '#5E1507',
                'stroke-width': 1.2 + next() * 1.6,
                'stroke-linejoin': 'round',
              }),
            )
          }
        } else if (bad === 0 && k > 1 && lo(a + wide / 2) - hi(a + wide / 2) > 50)
          for (let z = 0; z < Math.round(wide / 25); z++) {
            const px = a + 8 + next() * Math.max(0, wide - 40)
            const py = hi(px) + 10 + next() * (lo(px) - hi(px) - 26)
            marks.push(
              path(
                'M' +
                  n(px) +
                  ' ' +
                  n(py) +
                  'q9 ' +
                  n((next() - 0.5) * 7) +
                  ' ' +
                  n(14 + next() * 10) +
                  ' 0',
                {
                  fill: 'none',
                  stroke: c.shade(fill, night ? 0.18 : 0.25),
                  'stroke-width': 1.4,
                  'stroke-linecap': 'round',
                },
              ),
            )
          }
        for (const best of item || wide > 70 ? places(s.parts, w) : []) {
          const from = a + best.from * w,
            wide = (best.to - best.from) * w
          const cx = from + wide / 2,
            above = edge(k, best.hi, cx),
            below = edge(k, best.lo, cx),
            cy = (above + below) / 2,
            tall = below - above - 8
          const text = item?.name ?? 'Not known'
          const upright = wide < 74 && tall > wide
          const name = c.text.place(text, {
            width: upright ? tall - 8 : wide - 14,
            height: upright ? wide - 6 : tall,
            max: wide > 90 ? 17 : 13.5,
            min: 8,
            weight: 600,
            lines: 3,
          })
          const label = [
            (bad === 2 || (bad === 0 && k > 1)) &&
              rect(-name.width / 2 - 5, -name.height / 2 - 2, name.width + 10, name.height + 4, {
                rx: 3,
                fill,
              }),
            c.block(0, 0, name, { 'font-weight': 600, fill: bad >= 2 ? '#FFFFFF' : c.on(fill) }),
          ]
          marks.push(
            g(
              { transform: 'translate(' + n(cx) + ' ' + n(cy) + ')' + (upright ? ' rotate(-90)' : '') },
              ...label,
            ),
          )
        }
        c.add(g(item ? { 'data-item': set.id + '/' + item.id } : {}, ...marks))
        if (item && bad === 2)
          for (let i = s.from; i < s.to; i++) weak.set(columns[i], [...(weak.get(columns[i]) ?? []), item])
      }
    })
    c.legends.push({
      type: 'items',
      items: [
        { label: 'Supported', color: rock[1] },
        { label: 'Ageing', color: old },
        { label: 'End of support', color: end },
        { label: 'No support', color: none },
      ],
    })
    const words: [string, string] = many ? [c.top, c.top + 's'] : groupWords(c.atlas)
    const worst = [...weak].sort((a, b) => b[1].length - a[1].length)
    if (worst.length) {
      const most = worst.filter((x) => x[1].length === worst[0][1].length).map((x) => x[0])
      c.find(
        list(most.map((x) => x.short)) +
          (most.length > 1 ? ' stand on ' : ' stands on ') +
          count(worst[0][1].length, 'layer') +
          ' at the end of support.',
        most,
      )
      const wide = [...new Set(worst.flatMap((x) => x[1]))]
        .map((it) => ({ it, on: columns.filter((x) => weak.get(x)?.includes(it)) }))
        .sort((a, b) => b.on.length - a.on.length)[0]
      c.find(
        'Replace ' + wide.it.name + ' first. It carries ' + count(wide.on.length, ...words) + '.',
        wide.on,
      )
    } else c.find('No layer is at the end of its support.')
    const wide = strips
      .flatMap((s) => s.out)
      .filter((s) => s.item)
      .sort((a, b) => b.to - b.from - (a.to - a.from))[0]
    if (wide)
      c.find(
        'The widest layer is ' +
          wide.item!.name +
          ', under ' +
          (wide.to - wide.from) +
          ' of ' +
          count(columns.length, ...words) +
          '.',
      )
    c.description =
      'A cross section. ' +
      (many ? count(columns.length, c.top) : groupCount(c.atlas)) +
      (columns.length === 1 ? ' stands on ' : ' stand on ') +
      count(layers.length, 'layer') +
      ' of technology.'
  },
})
