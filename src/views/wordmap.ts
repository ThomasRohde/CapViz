import { lacking } from './unknown.js'
import { shownCount } from '../model/count.js'
import { circle, h, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, columns } from '../scene/geometry.js'
import type { Node } from '../model/types.js'
import { At, insideOf } from './inside.js'
import { border } from './parts.js'
import { count as counted, defineView, highFrom, list, lower } from './view.js'
import type { Bound, Context } from './view.js'

/**
 * The gap that counts as far from the target: half of the scale, or the border of the largest gaps when none is that
 * large. It has one decimal, as in the words, so that a person can count the same capabilities.
 */
function farIn(leaves: readonly Node[], now: Bound, target: Bound) {
  const gap = (l: Node) => (target.of(l) ?? NaN) - (now.of(l) ?? NaN)
  const gaps = leaves.map(gap).filter((v) => v > 1e-9)
  const limit = gaps.length ? border(gaps, (now.high - now.low) / 2) : Infinity
  const wide = limit < 0.1 ? limit : Math.floor(limit * 10 + 1e-6) / 10
  return { wide, gap, isFar: (l: Node) => gap(l) >= wide - 1e-9 }
}

export const wordmap = defineView({
  id: 'wordmap',
  title: 'Word map',
  question: 'Can I read the full model in one minute?',
  family: 'overview',
  guide:
    'This map has no boxes. A large and heavy word has a high importance, or a high value of the measure that you choose. Orange words with a dot have a large gap to the target. All words are text, so you can search them and copy them.',
  limit: 200,
  channels: [
    {
      key: 'size',
      label: 'Size of the word',
      kind: 'measure',
      roles: ['importance', 'advantage', 'cost', 'risk'],
      optional: true,
      any: true,
      hint: 'Add a measure of importance.',
    },
    {
      key: 'now',
      label: 'Now',
      kind: 'measure',
      roles: ['maturity'],
      optional: true,
      hint: 'Add the maturity.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      optional: true,
      hint: 'Add the target.',
    },
  ],
  draw(c) {
    const size = c.maybe('size')
    const now = c.maybe('now'),
      target = c.maybe('target')
    const gap = (l: Node) => {
      const a = now?.of(l),
        b = target?.of(l)
      return a === undefined || b === undefined ? 0 : b - a
    }
    const { wide, isFar } =
      now && target ? farIn(c.atlas.leaves, now, target) : { wide: Infinity, isFar: () => false }
    const weights = [400, 500, 600, 700]
    const { domains } = c.atlas
    const gutter = 34
    const widthOf = (count: number) => (c.width - gutter * (count - 1)) / count
    let count = Math.max(1, Math.min(domains.length, Math.round(c.width / 330)))
    let w = widthOf(count)
    interface Word {
      node: Node
      x: number
      y: number
      size: number
      weight: number
      width: number
      last: boolean
    }
    const setWords = (k: number) =>
      domains.map((d) => {
        const words: Word[] = []
        let y = 30 * k
        for (const group of c.atlas.groups.filter((q) => q.domain === d)) {
          let line: Word[] = []
          let x = 0
          const flush = () => {
            if (!line.length) return
            const tall = Math.max(...line.map((q) => q.size))
            y += tall * 1.12
            for (const q of line) q.y = y
            words.push(...line)
            line = []
            x = 0
          }
          group.leaves.forEach((node, i) => {
            const t = size?.part(node) ?? 0.45
            let fs = (12.5 + t * 13) * k
            const weight = weights[Math.min(3, Math.floor(t * 4))]
            let width = c.text.width(node.short, fs, weight)
            if (width > w - 12) {
              fs *= (w - 12) / width
              width = w - 12
            }
            const last = i === group.leaves.length - 1
            const sep = last ? 0 : c.text.width(' / ', fs, 400)
            const dot = isFar(node) ? fs * 0.42 : 0
            if (x && x + width + dot + sep * 0.6 > w) flush()
            line.push({ node, x, y: 0, size: fs, weight, width: width + dot, last })
            x += width + dot + sep + 2
          })
          flush()
          y += 7 * k
        }
        return { d, words, height: y + 14 * k }
      })
    // Large text must not make a long word smaller than its neighbours.
    const longest = Math.max(
      ...c.atlas.leaves.map((node) => {
        const t = size?.part(node) ?? 0.45
        const fs = 12.5 + t * 13
        return c.text.width(node.short, fs, weights[Math.min(3, Math.floor(t * 4))]) + fs * 0.42
      }),
    )
    // The largest text that still fits the height.
    const fits = (k: number) => {
      const blocks = setWords(k)
      const cols = columns(
        blocks.map((b) => b.height),
        count,
      )
      return cols.every((col) => col.reduce((a, i) => a + blocks[i].height, 0) <= c.height)
    }
    const largest = () => {
      let lo = 0.4,
        hi = clamp((w - 12) / longest, 1, 2.4)
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2
        if (fits(m)) lo = m
        else hi = m
      }
      return lo
    }
    let k = largest()
    // When the width is the limit and the page is not full, wider columns can have larger text.
    const own = { count, w, k }
    if (count > 1 && k > 0.99 * clamp((w - 12) / longest, 1, 2.4) && fits(k * 1.12)) {
      count--
      w = widthOf(count)
      k = largest()
      if (k < own.k * 1.08) ({ count, w, k } = own)
    }
    const blocks = setWords(k)
    const cols = columns(
      blocks.map((b) => b.height),
      count,
    )
    let far: Node[] = []
    cols.forEach((col, ci) => {
      const x0 = ci * (w + gutter)
      const free = c.height - col.reduce((a, i) => a + blocks[i].height, 0)
      const extra = col.length > 1 ? Math.min(40, free / (col.length - 1)) : 0
      let y0 = 0
      for (const i of col) {
        const { d, words, height } = blocks[i]
        const hue = c.color(d)
        const marks: (Mark | false)[] = [
          rect(x0, y0, w, 3, { fill: hue }),
          c.label(
            x0,
            y0 + 20 * Math.max(0.85, k),
            c.text.cut(d.name, 14 * Math.max(0.85, k), w, 700),
            14 * Math.max(0.85, k),
            {
              'font-weight': 700,
              fill: c.tone(hue),
            },
          ),
        ]
        c.add(c.cap(d, { x: x0, y: y0, width: w, height }, { 'data-group': 1 }, ...marks))
        for (const q of words) {
          const hot = isFar(q.node)
          if (hot) far.push(q.node)
          c.add(
            c.cap(
              q.node,
              { x: x0 + q.x, y: y0 + q.y - q.size, width: q.width, height: q.size * 1.2 },
              {},
              hot &&
                circle(x0 + q.x + q.size * 0.14, y0 + q.y - q.size * 0.32, q.size * 0.14, {
                  fill: c.theme.alert,
                }),
              h(
                'text',
                {
                  x: x0 + q.x + (hot ? q.size * 0.42 : 0),
                  y: y0 + q.y,
                  'font-size': q.size,
                  'font-weight': q.weight,
                  fill: hot ? c.theme.alert : c.ink,
                },
                q.node.short,
                !q.last && h('tspan', { fill: c.tint(c.quiet, 0.45), 'font-weight': 400 }, ' /'),
              ),
            ),
          )
        }
        y0 += height + extra
      }
    })
    far = far.sort((a, b) => gap(b) - gap(a))
    if (size)
      c.legends.push({
        type: 'art',
        label: 'Size shows ' + size.label.toLowerCase(),
        width: 46,
        height: 24,
        marks: [
          c.label(0, 17, 'Aa', 11, { 'font-weight': 400, fill: c.ink }),
          c.label(18, 18, 'Aa', 21, { 'font-weight': 700, fill: c.ink }),
        ],
      })
    if (now && target)
      c.legends.push({
        type: 'items',
        items: [
          {
            label: 'Gap of ' + c.bind(now.measure).text(wide) + ' or more',
            color: c.theme.alert,
            shape: 'dot',
          },
        ],
      })
    c.description =
      'The names of ' + shownCount(c.atlas) + ' as text, in ' + counted(domains.length, c.top) + '.'
    if (size) {
      const top = c.atlas.leaves.filter((l) => (size.part(l) ?? 0) >= 1)
      const none = c.atlas.leaves.filter((l) => size.of(l) === undefined).length
      if (top.length)
        c.find(
          shownCount(c.atlas, top.length) +
            (top.length === 1 ? ' has' : ' have') +
            ' the highest ' +
            size.label.toLowerCase() +
            '.' +
            (none ? ' ' + lacking(none, 'known ' + lower(size.label)) : ''),
          top,
        )
      const both = far.filter((l) => (size.of(l) ?? -Infinity) >= highFrom(size))
      if (both.length)
        c.find(
          'Start here. ' +
            (top.length ? counted(both.length, 'capability') : shownCount(c.atlas, both.length)) +
            (both.length === 1 ? ' is' : ' are') +
            (size.measure.role === 'importance' ? ' important' : ' high in ' + lower(size.label)) +
            ' and far from the target: ' +
            list(both.map((l) => l.short)) +
            '.',
          both,
        )
      tellInside(c)
    } else if (far.length)
      c.find(
        shownCount(c.atlas, far.length) + (far.length === 1 ? ' is' : ' are') + ' far from the target.',
        far,
      )
    if (!c.findings.length)
      c.find('The model has ' + shownCount(c.atlas) + ' in ' + counted(domains.length, c.top) + '.')
  },
})

/**
 * Each word is a mean, and most single gaps are in words that look good. This counts them with the limit of their own
 * level, so the number is the same in each picture, and names the first.
 */
function tellInside(c: Context) {
  const inside = c.has('now') && c.has('target') ? insideOf(c, 'size', 'now', 'target') : undefined
  if (!inside) return
  const { data } = inside
  const [size, now, target] = [data.measure('size'), data.measure('now'), data.measure('target')]
  const { wide, gap, isFar } = farIn(inside.leaves, now, target)
  const both = inside.leaves
    .filter((l) => isFar(l) && (size.of(l) ?? -Infinity) >= highFrom(size))
    .sort((a, b) => gap(b) - gap(a))
  if (!both.length) return
  const one = both.length === 1
  const single = one || gap(both[0]) > gap(both[1]) + 1e-9
  c.find(
    `${At(inside)}, ${counted(both.length, 'capability')} ${one ? 'is' : 'are'} ` +
      (size.measure.role === 'importance' ? 'important' : 'high in ' + lower(size.label)) +
      `, with a gap of ${now.text(wide)} or more to the target. ` +
      `${one ? 'It is' : single ? 'The largest gap is in' : 'One is'} ${inside.name(both[0])}.`,
    both.map(inside.holder),
  )
}
