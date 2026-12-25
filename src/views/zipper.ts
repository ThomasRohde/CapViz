import { groupShare, groupWords } from '../model/count.js'
import { verdict } from '../model/roles.js'
import type { Verdict } from '../model/roles.js'
import type { Node } from '../model/types.js'
import { circle, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { decimal, defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'

export const zipper = defineView({
  id: 'zipper',
  title: 'Zipper',
  question: 'What do we keep when two organisations become one?',
  family: 'change',
  guide:
    'Each pair of teeth is one group. The length of a bar shows the value in each organisation. Below the slider, the decision is made and the zipper is closed. Above the slider, the groups are still open.',
  aspect: 1.6,
  least: 480,
  ground: (t) => groundOf(t, '#EEF2F4'),
  limit: 60,
  counts: 'groups',
  channels: [
    {
      key: 'ours',
      label: 'Ours',
      kind: 'measure',
      roles: ['maturity'],
      any: 'unknown',
      hint: 'Add your own value, such as maturity.',
    },
    {
      key: 'theirs',
      label: 'Theirs',
      kind: 'measure',
      roles: ['partner'],
      hint: 'Add the value of the other organisation, with the role "partner".',
    },
    {
      key: 'decision',
      label: 'Decision',
      kind: 'measure',
      roles: ['decision'],
      types: ['category', 'text'],
      optional: true,
      hint: 'Add the decision: ours, theirs or new.',
    },
  ],
  draw(c) {
    const ours = c.measure('ours'),
      theirs = c.measure('theirs')
    const say = c.has('decision') ? c.atlas.measures.get(String(c.encoding.decision)) : undefined
    const A = c.theme.dark ? '#5B9BE0' : '#1F5FA8',
      B = c.theme.dark ? '#EE8250' : '#D9562B'
    const all = c.atlas.groups
      .map((group) => ({
        group,
        a: ours.of(group),
        b: theirs.of(group),
        v: say ? verdict(c.atlas.value(say, group)) : ('open' as Verdict),
      }))
      .filter((r): r is typeof r & { a: number; b: number } => r.a !== undefined && r.b !== undefined)
    const rows = [...all.filter((r) => r.v === 'open'), ...all.filter((r) => r.v !== 'open')].slice(0, 60)
    const open = rows.filter((r) => r.v === 'open').length
    const head = 30
    const rh = Math.min(44, (c.height - head - 8) / rows.length)
    const size = Math.max(8.5, Math.min(16, rh * 0.55))
    const nameW = Math.min(
      c.width * 0.2,
      20 + Math.max(...rows.map((r) => c.text.width(r.group.short, size, 600))),
    )
    const wordW = Math.min(150, c.width * 0.12)
    const left = nameW,
      right = c.width - wordW
    const cx = (left + right) / 2
    const spread = Math.min(172, (right - left) * 0.17)
    const unit = ((right - left) / 2 - spread - 24) / Math.max(ours.high, theirs.high)
    const y0 = head
    const zip = y0 + open * rh
    const off = (y: number) => (open ? 7 + spread * (Math.max(0, zip + 6 - y) / (open * rh)) ** 1.7 : 7)
    const ys: number[] = []
    for (let y = y0 - 12; y <= y0 + rows.length * rh + 6; y += 5) ys.push(y)
    const tape = (s: number) =>
      'M' +
      ys.map((y) => (cx + s * (off(y) - 1)).toFixed(1) + ' ' + y.toFixed(1)).join('L') +
      'L' +
      [...ys]
        .reverse()
        .map((y) => (cx + s * (off(y) + 15)).toFixed(1) + ' ' + y.toFixed(1))
        .join('L') +
      'Z'
    c.add(
      path(tape(-1), { fill: c.shade(A, c.theme.dark ? 0 : 0.35) }),
      path(tape(1), { fill: c.shade(B, c.theme.dark ? 0 : 0.35) }),
    )
    const metal = c.theme.dark ? '#7E929B' : '#8E9DA3'
    const words: Record<Verdict, string> = {
      ours: 'Keep ours',
      theirs: 'Use theirs',
      new: 'Build new',
      open: 'Not decided',
    }
    rows.forEach((r, i) => {
      const y = y0 + i * rh + rh / 2
      const d = off(y)
      const grey = c.tint(c.quiet, 0.7)
      const ca = c.plate(
        r.v === 'ours' ? A : r.v === 'open' ? c.tint(A, 0.4) : r.v === 'new' ? grey : c.tint(A, 0.78),
      )
      const cb = c.plate(
        r.v === 'theirs' ? B : r.v === 'open' ? c.tint(B, 0.4) : r.v === 'new' ? grey : c.tint(B, 0.78),
      )
      const h = rh * 0.74
      const la = Math.max(34, r.a * unit),
        lb = Math.max(34, r.b * unit)
      const xa = cx - d - 15,
        xb = cx + d + 15
      const tooth = (x: number, ty: number, s: number) => {
        const k = rh / 29.6
        return path(
          'M' +
            x.toFixed(1) +
            ' ' +
            (ty - 5 * k).toFixed(1) +
            'h' +
            s * 17 +
            'q' +
            s * 6 +
            ' 0 ' +
            s * 6 +
            ' ' +
            5 * k +
            't' +
            -s * 6 +
            ' ' +
            5 * k +
            'h' +
            -s * 17 +
            'z',
          { fill: metal, stroke: c.theme.dark ? '#0C1C24' : c.ink },
        )
      }
      const teeth: Mark[] = []
      for (const q of [-0.25, 0.25]) {
        const ty = y + q * rh,
          dd = off(ty),
          k = rh / 29.6
        teeth.push(tooth(cx - dd - 9, ty - 3.5 * k, 1), tooth(cx + dd + 9, ty + 3.5 * k, -1))
      }
      const num = size * 0.9
      const tone = r.v === 'ours' ? A : r.v === 'theirs' ? B : c.ink
      c.add(
        c.cap(
          r.group,
          { x: xa - la, y: y - h / 2, width: xb + lb - xa + la, height: h },
          { 'data-group': 1 },
          rect(xa - la, y - h / 2, la, h, { rx: 3, fill: ca, 'data-mark': 1 }),
          rect(xb, y - h / 2, lb, h, { rx: 3, fill: cb }),
          c.label(xa - la + 9, y + num * 0.35, decimal(r.a), num, { 'font-weight': 700, fill: c.on(ca) }),
          c.label(xb + lb - 9, y + num * 0.35, decimal(r.b), num, {
            'text-anchor': 'end',
            'font-weight': 700,
            fill: c.on(cb),
          }),
          teeth,
          c.label(0, y + size * 0.35, c.text.cut(r.group.short, size, nameW - 10, 600), size, {
            'font-weight': 600,
          }),
          c.label(c.width, y + size * 0.35, words[r.v], size * 0.95, {
            'text-anchor': 'end',
            'font-weight': r.v === 'open' ? 500 : 700,
            fill: r.v === 'open' ? c.quiet : c.tone(tone),
          }),
        ),
      )
    })
    if (open < rows.length || !open) {
      const y = zip + 2
      const steel = c.theme.dark ? '#A9BCC4' : '#CBD5D9'
      const edge = c.theme.dark ? '#0C1C24' : c.ink
      c.add(
        path('M' + (cx - 27) + ' ' + (y - 17) + 'q27 -13 54 0l-7 34q-20 9 -40 0z', {
          fill: steel,
          stroke: edge,
          'stroke-width': 2.4,
          'stroke-linejoin': 'round',
        }),
        path('M' + (cx - 9) + ' ' + (y - 3) + 'h18v44q0 9 -9 9t-9 -9z', {
          fill: c.theme.dark ? '#DCE6EA' : '#F2F5F6',
          stroke: edge,
          'stroke-width': 2.4,
        }),
        circle(cx, y + 38, 4, { fill: edge }),
      )
    }
    c.add(
      c.label(cx - spread - 60, 14, 'Our organisation', 16.5, {
        'text-anchor': 'end',
        'font-weight': 700,
        fill: c.tone(A),
      }),
      c.label(cx + spread + 60, 14, theirs.label, 16.5, { 'font-weight': 700, fill: c.tone(B) }),
    )
    c.legends.push({
      type: 'items',
      label: 'Bar length shows ' + ours.label.toLowerCase() + ', to ' + ours.text(ours.high),
      items: [
        { label: 'We use this one', color: A },
        { label: 'We use this one', color: B },
        { label: 'We build a new one', color: c.tint(c.quiet, 0.7) },
      ],
    })
    const of = (v: Verdict) => rows.filter((r) => r.v === v)
    c.find(
      groupShare(c.atlas, rows.length - open) +
        (rows.length - open === 1 ? ' has' : ' have') +
        ' a decision: ' +
        of('ours').length +
        ' ours, ' +
        of('theirs').length +
        ' theirs and ' +
        of('new').length +
        ' new.',
      rows.filter((r) => r.v !== 'open').map((r) => r.group),
    )
    const easy = of('open')
      .filter((r) => Math.abs(r.a - r.b) > (ours.high - ours.low) * 0.12)
      .sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b))
    if (easy.length)
      c.find(
        'The next easy decisions: ' +
          list(
            easy
              .slice(0, 3)
              .map((r) => r.group.short + (r.a > r.b ? ' (ours is better)' : ' (theirs is better)')),
          ) +
          '.',
        easy.slice(0, 3).map((r) => r.group),
      )
    const odd = rows
      .filter((r) => (r.v === 'ours' && r.b > r.a) || (r.v === 'theirs' && r.a > r.b))
      .map((r): Node => r.group)
    if (odd.length)
      c.find(
        'Look again at ' + list(odd.map((x) => x.short)) + '. The decision is for the weaker side.',
        odd,
      )
    c.description =
      'Two organisations side by side. A zipper joins the ' +
      groupWords(c.atlas)[1] +
      ' that have a decision.'
  },
})
