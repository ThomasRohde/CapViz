import type { Atlas } from '../model/atlas.js'
import { allLevels, groupShare, groupWords, shareOf, shownCount } from '../model/count.js'
import { verdict } from '../model/roles.js'
import type { Verdict } from '../model/roles.js'
import type { Node } from '../model/types.js'
import { circle, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { placed, standsFor } from './inside.js'
import { count, Data, decimal, defineView, list } from './view.js'
import type { Context } from './view.js'
import { groundOf } from '../scene/theme.js'

/** One capability with a decision of its own. */
interface Choice {
  node: Node
  /** The capability of the picture that holds it. */
  holder: Node
  v: Verdict
  a: number | undefined
  b: number | undefined
}

/**
 * The decisions at the level where people made them. The most common one of a group hides the others, and the parts
 * below a decision do not count again.
 */
function choicesOf(c: Context): { list: Choice[]; atlas: Atlas; name: (n: Node) => string } {
  const say = c.has('decision') ? c.atlas.measures.get(String(c.encoding.decision)) : undefined
  const atlas = say ? c.atlas.with({ level: allLevels(c.atlas).deepest({ measure: say.id }) }) : c.atlas
  const data = new Data(atlas, c.view, c.encoding)
  const holder = (node: Node) => c.atlas.visible(node.id)!
  return {
    atlas,
    name: (node) => placed(node.short, holder(node), node.id),
    list: atlas.leaves.map((node) => ({
      node,
      holder: holder(node),
      v: say ? verdict(atlas.value(say, node)) : 'open',
      a: data.measure('ours').of(node),
      b: data.measure('theirs').of(node),
    })),
  }
}

export const zipper = defineView({
  id: 'zipper',
  title: 'Zipper',
  question: 'What do we keep when two organisations become one?',
  family: 'change',
  guide:
    'Each pair of teeth is one group. The length of a bar shows the value in each organisation. The decision is made where the zipper is closed. In a group with different decisions, the strong part of a bar is the share of that side.',
  aspect: 1.6,
  least: 480,
  ground: (t) => groundOf(t, '#EEF2F4'),
  limit: 35,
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
    const choices = choicesOf(c)
    const all = c.atlas.groups
      .map((group) => ({
        group,
        node: standsFor(group),
        a: ours.of(group),
        b: theirs.of(group),
        v: say ? verdict(c.atlas.value(say, group)) : ('open' as Verdict),
        // A decision can also stand at the domain, above the group.
        own: choices.list.filter((q) => q.holder.group === group || q.holder === group.domain),
      }))
      .map((r) => ({ ...r, mixed: new Set(r.own.map((q) => q.v)).size > 1 }))
      .filter((r): r is typeof r & { a: number; b: number } => r.a !== undefined && r.b !== undefined)
    const rows = [...all.filter((r) => r.v === 'open'), ...all.filter((r) => r.v !== 'open')]
    const open = rows.filter((r) => r.v === 'open').length
    const head = 30
    const mixed = rows.some((r) => r.mixed)
    const rh = Math.min(mixed ? 66 : 44, (c.height - head - 8) / rows.length)
    const size = Math.max(8.5, Math.min(16, rh * 0.55))
    const nameW = Math.min(
      c.width * 0.2,
      20 + Math.max(...rows.map((r) => c.text.width(r.group.short, size, 600))),
    )
    if (rh < 14) c.enlarge = 14 / rh
    // Three numbers with their words, beside each other.
    const count = Math.max(Math.min(14.5, Math.max(9.5, c.width / 80)), c.smallest)
    const wordW = mixed
      ? 3 * (c.text.width(choices.list.length + '', count, 700) + c.text.width(' theirs', count, 700))
      : Math.min(150, c.width * 0.12)
    const left = nameW,
      right = c.width - wordW
    const cx = (left + right) / 2
    const spread = mixed && !open ? 26 : Math.min(172, (right - left) * 0.17)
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
    const pale = (color: string) => c.plate(c.tint(color, 0.78))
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
      const h = rh * (mixed ? 0.66 : 0.74)
      const part = (v: Verdict) => r.own.filter((q) => q.v === v).length / r.own.length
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
          r.node,
          { x: xa - la, y: y - h / 2, width: xb + lb - xa + la, height: h },
          { 'data-group': 1 },
          rect(xa - la, y - h / 2, la, h, { rx: 3, fill: r.mixed ? pale(A) : ca, 'data-mark': 1 }),
          rect(xb, y - h / 2, lb, h, { rx: 3, fill: r.mixed ? pale(B) : cb }),
          // The strong parts start at the zipper.
          r.mixed && [
            rect(xa - la * part('ours'), y - h / 2, la * part('ours'), h, { rx: 3, fill: c.plate(A) }),
            rect(xb, y - h / 2, lb * part('theirs'), h, { rx: 3, fill: c.plate(B) }),
          ],
          r.mixed
            ? [
                c.label(xa - la - 7, y + num * 0.35, decimal(r.a), num, {
                  'text-anchor': 'end',
                  'font-weight': 700,
                }),
                c.label(xb + lb + 7, y + num * 0.35, decimal(r.b), num, { 'font-weight': 700 }),
              ]
            : [
                c.label(xa - la + 9, y + num * 0.35, decimal(r.a), num, {
                  'font-weight': 700,
                  fill: c.on(ca),
                }),
                c.label(xb + lb - 9, y + num * 0.35, decimal(r.b), num, {
                  'text-anchor': 'end',
                  'font-weight': 700,
                  fill: c.on(cb),
                }),
              ],
          teeth,
          c.label(0, y + size * 0.35, c.text.cut(r.group.short, size, nameW - 10, 600), size, {
            'font-weight': 600,
          }),
          r.mixed && tally(c, r.own, y + size * 0.33, count, wordW, { A, B }),
          !r.mixed &&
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
        { label: mixed ? 'Share where we use ours' : 'We use this one', color: A },
        { label: mixed ? 'Share where we use theirs' : 'We use this one', color: B },
        ...(mixed ? [] : [{ label: 'We build a new one', color: c.tint(c.quiet, 0.7) }]),
      ],
    })
    c.description =
      'Two organisations side by side. A zipper joins the ' +
      groupWords(c.atlas)[1] +
      ' that have a decision.'
    // A group can hold more decisions than one, also when they are all the same.
    const single = !say || choices.list.length === c.atlas.groups.length
    if (mixed || !single) tellChoices(c, choices)
    if (mixed) return
    const of = (v: Verdict) => rows.filter((r) => r.v === v)
    if (single && rows.length === open) c.find(`No ${groupWords(c.atlas)[0]} has a decision.`)
    else if (single)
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
        rows.filter((r) => r.v !== 'open').map((r) => r.node),
      )
    const easy = of('open')
      .filter((r) => Math.abs(r.a - r.b) > (ours.high - ours.low) * 0.12)
      .sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b))
    if (easy.length)
      c.find(
        (easy.length > 1 ? 'The next easy decisions: ' : 'The next easy decision: ') +
          list(
            easy
              .slice(0, 3)
              .map((r) => r.group.short + (r.a > r.b ? ' (ours is better)' : ' (theirs is better)')),
          ) +
          '.',
        easy.slice(0, 3).map((r) => r.node),
      )
    const odd = rows
      .filter((r) => (r.v === 'ours' && r.b > r.a) || (r.v === 'theirs' && r.a > r.b))
      .map((r): Node => r.node)
    if (single && odd.length)
      c.find(
        'Look again at ' + list(odd.map((x) => x.short)) + '. The decision is for the weaker side.',
        odd,
      )
  },
})

const kinds: readonly Verdict[] = ['ours', 'theirs', 'new', 'open']

/** How many capabilities of a group have each decision: "24 ours  9 theirs  3 new". */
function tally(
  c: Context,
  own: readonly Choice[],
  y: number,
  size: number,
  width: number,
  tones: { A: string; B: string },
): Mark[] {
  const cell = width / 3
  return kinds
    .map((v) => ({ v, n: own.filter((q) => q.v === v).length }))
    .filter((q) => q.n && (q.v !== 'open' || own.every((o) => o.v !== 'new')))
    .map(({ v, n }) => {
      const x = c.width - width + cell * Math.min(2, kinds.indexOf(v))
      const fill = v === 'ours' ? c.tone(tones.A) : v === 'theirs' ? c.tone(tones.B) : c.quiet
      return c.label(x, y, n + ' ' + v, size, { 'font-weight': 700, fill })
    })
}

/** The decisions of single capabilities, and those that take the weaker side. */
function tellChoices(c: Context, { list: all, atlas, name }: ReturnType<typeof choicesOf>) {
  const of = (v: Verdict) => all.filter((q) => q.v === v)
  const decided = all.filter((q) => q.v !== 'open')
  c.find(
    (decided.length === all.length && all.length > 2
      ? 'All ' + shownCount(atlas)
      : shareOf(atlas, decided.length)) +
      (decided.length === 1 ? ' has' : ' have') +
      ` a decision: ${decimal(of('ours').length)} ours, ${decimal(of('theirs').length)} theirs and ${decimal(of('new').length)} new.`,
    decided.map((q) => q.holder),
  )
  const loss = (q: Choice) =>
    q.a === undefined || q.b === undefined
      ? 0
      : q.v === 'ours'
        ? q.b - q.a
        : q.v === 'theirs'
          ? q.a - q.b
          : 0
  const odd = all.filter((q) => loss(q) > 1e-9).sort((p, q) => loss(q) - loss(p))
  if (odd.length) {
    const [q] = odd
    c.find(
      `Look again at ${count(odd.length, 'decision')} for the weaker side. The largest difference is in ${name(q.node)}: ` +
        `${decimal(q.a!)} in ours, ${decimal(q.b!)} in theirs, and the decision is ${q.v}.`,
      odd.map((x) => x.holder),
    )
  }
  // The domains are the same at each level of the picture.
  const rows = c.atlas.domains
    .map((domain) => {
      const own = all.filter((q) => q.holder.domain === domain)
      const taken = own.filter((q) => q.v === 'theirs').length
      return { domain, own, taken, part: taken / (own.length || 1) }
    })
    .sort((p, q) => q.part - p.part)
  const [first, second] = rows
  if (rows.length > 2 && first.own.length > 1 && first.part > second.part)
    c.find(
      `${first.domain.short} takes the largest share from the other side: ${first.taken} of ${count(first.own.length, 'capability')}.`,
      [first.domain],
    )
}
