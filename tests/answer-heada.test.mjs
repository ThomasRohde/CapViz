import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headlines } from '../dist/answers.js'
import { Atlas, draw } from '../dist/capviz.js'
import {
  big,
  has,
  isEnd,
  mean,
  numbers,
  picture,
  randomModel,
  read,
  samples,
  says,
  size,
  sound,
  sum,
  top,
  viewOf,
} from './answer-head-plain.mjs'
import { odd } from './answer-heada-models.mjs'
import {
  Own,
  count,
  figure,
  gaps,
  least,
  near,
  percent,
  placed,
  same,
  word,
} from './answer-heada-plain.mjs'

// The headlines of the families overview, quality and strategy. Each number is computed a second time here, from the
// plain JSON and in another way than the library does it. The library only gives the picture and the sentence.

const mine = [
  ...[
    'map',
    'deep',
    'wordmap',
    'periodic',
    'patchwork',
    'constellations',
    'spectrum',
    'tenants',
    'jugglers',
  ],
  ...['iris', 'spread', 'garden', 'fog', 'ladders', 'circuit', 'stadium', 'jigsaw'],
  ...['territory', 'relief', 'mobile', 'sealevel', 'receipt', 'fortress', 'orchard', 'autumn', 'balance'],
]

/** The number of a measure that the picture uses for a channel. */
const using = (p, s, channel) => {
  const key = s.support.encoding[channel]
  return key === undefined ? undefined : { key, ...p.model.measures[key] }
}
/** The number and the words of a sentence: "76 of 87 capabilities", "all 87 capabilities", or "none of the". */
function part(text, n, all, p, words) {
  if (!n) return assert.match(text, /\b(no|none|neither)\b/i)
  const list = [p.part(n, all, words)]
  // The total says so when some have no value.
  if (all < p.leaves.length && n < all)
    list.push(
      ...['a value', 'both values', 'a known need'].map((x) => `${big(n)} of the ${p.many(all)} with ${x}`),
    )
  if (all > 1 && n === 1) list.push('only ')
  if (n === all) list.push(`each of the ${p.many(n)}`)
  assert.ok(
    list.some((x) => text.toLowerCase().includes(x.toLowerCase())),
    `"${text}" must have "${list[0]}"`,
  )
}
/** The values of the capabilities that have one. */
const known = (p, m) => p.leaves.flatMap((l) => p.value(l, m.key) ?? [])

const first = {
  map(p, s, h) {
    const tone = using(p, s, 'color')
    const said = / the (lowest|highest) /.exec(h.text)
    if (said) {
      const values = known(p, tone)
      const end = said[1] === 'lowest' ? least(values) : top(values)
      const best = p.leaves.filter((l) => same(p.value(l, tone.key) ?? NaN, end))
      assert.match(h.text, RegExp(`[:,] ${figure(end).replace('.', '\\.')}( |%|$)`))
      assert.deepEqual(new Set(h.nodes), new Set(best.map((l) => l.id)))
      assert.equal(size(h), values.length)
      if (/^(In [^,]*, )?(all )?[\d,]+ (of|cap)/.test(h.text)) part(h.text, best.length, values.length, p)
      return
    }
    // When the picture hides a level, a domain counts all that are inside it, and the total has the domains too.
    const all = p.hides || p.deep || / on (all|\d+) levels/.test(h.text)
    const within = (n) => 1 + sum(n.below.map(within))
    const inside = (d) => (all ? within(d) - 1 : p.leaves.filter((l) => p.domain(l) === d).length)
    const counts = p.domains.map((d) => [d, inside(d)])
    const total = sum(counts.map((c) => c[1])) + (all ? p.domains.length : 0)
    if (/^(the model|[^,]*) has [\d,]+ capabilit/i.test(h.text) && !/^(In .*, )?each/i.test(h.text))
      return has(h.text, `${big(total)} capabilit`)
    const most = top(counts.map((c) => c[1]))
    const best = counts.filter((c) => c[1] === most).map((c) => c[0].id)
    if (/^(in .*, )?(each|both)\b.* capabilit(y|ies)( each)?$/i.test(h.text)) {
      assert.equal(best.length, p.domains.length)
      return has(h.text, ` ${most} capabilit`)
    }
    if (!/largest/.test(h.text)) return
    has(h.text, `${p.domains.length} ${p.tops[1]}`)
    has(h.text, / each$/.test(h.text) ? ` ${most} ` : `${big(most)} of ${big(total)} capabilities`)
    if (best.length < 4 && best[0]) assert.deepEqual([...h.nodes].sort(), best.sort())
    assert.equal(size(h), p.domains.length)
    assert.equal(h.proof.rows[0].values[0], most)
  },
  deep(p, s, h) {
    const all = [...p.all.values()].filter((n) =>
      p.focus ? p.way(n.up).includes(p.focus) : n.depth > p.shift,
    )
    has(h.text, `${big(all.length)} capabilit`)
    const levels = top(all.map((n) => n.depth)) - p.shift
    if (all.length > 1) has(h.text, levels === 1 ? 'on one level' : `on ${levels} levels`)
    if (!h.proof.more) assert.equal(sum(h.proof.rows.map((r) => r.values[0])), all.length)
  },
  wordmap(p, s, h) {
    const [weight, now, target] = ['size', 'now', 'target'].map((c) => using(p, s, c))
    if (!/ below /.test(h.text)) return
    const known = gaps(p, now, target)
    // Important is from 4 of 5, from 75 of 100, and with four steps, the two highest.
    const [low, high] = weight.domain
    const from = high - low === 3 ? high - 1 : low + 0.75 * (high - low)
    const important = known.filter((x) => (p.value(x.l, weight.key) ?? -Infinity) >= from - 1e-9)
    // When the sentence has no place for the border, it is in the proof.
    const line =
      / ([\d.]+) (points?|\w+) or more below/.exec(h.text) ?? /It counts from ([\d.]+)/.exec(h.proof.how)
    // The border is half of the scale, or the largest eighth of the gaps when none is that large. Each level has its own.
    const open = known.flatMap((x) => (x.gap > 1e-9 ? [x.gap] : [])).sort((a, b) => b - a)
    const wish = (now.domain[1] - now.domain[0]) / 2
    const border = open[0] >= wish ? wish : open[Math.floor((open.length - 1) * 0.12)]
    if (line && border >= 0.1) near(Number(line[1]), Math.floor(border * 10 + 1e-6) / 10, 1e-9)
    const only = /both important and ([\d.]+)|is important and ([\d.]+) /.exec(h.text)
    const n = important.filter((x) => x.gap >= Number(line[1]) - 1e-9).length
    if (!n) return assert.match(h.text, /no important/i)
    if (only) {
      assert.equal(n, 1)
      return has(h.text, ` ${figure(important.find((x) => x.gap >= Number(line[1]) - 1e-9).gap)} `)
    }
    if (/ are important and /.test(h.text))
      part(h.text, n, known.filter((x) => p.value(x.l, weight.key) !== undefined).length, p)
    else has(h.text, `${n} important`)
    assert.equal(size(h), n)
  },
  periodic(p, s, h) {
    const items = p.items(s.support.encoding.products)
    if (!items.length) return
    const item = items.find((i) => i.id === s.values.product) ?? items[0]
    const both = item.nodes.filter((l) => items.some((i) => i !== item && i.nodes.includes(l))).length
    if (item.nodes.length > 1) has(h.text, p.many(item.nodes.length))
    const said = / and (\w+|\d+) of them (is|are) (also )?in other/.exec(h.text)?.[1]
    if (said) assert.equal(said === 'none' ? 0 : said === 'all' ? item.nodes.length : Number(said), both)
    assert.equal(size(h), item.nodes.length)
  },
  patchwork(p, s, h) {
    const items = p.items(s.support.encoding.units)
    const count = p.leaves.map((l) => items.filter((i) => i.nodes.includes(l)).length)
    const two = count.filter((n) => n > 1).length,
      one = count.filter((n) => n === 1).length
    const most = top(count)
    if (p.leaves.length === 1) return
    if (!two) {
      if (one) assert.equal(size(h), one)
      return
    }
    part(h.text, two, p.leaves.length, p)
    assert.equal(size(h), two)
    const said = / and (\w+) (are in|have|is in|has) (\w+)$/.exec(h.text)
    if (said && said[1] !== 'none')
      assert.deepEqual([said[1], said[3]], [word(count.filter((n) => n === most).length), word(most)])
    if (/ in (two|\w+) [\w ]+$/.test(h.text) && !/or more/.test(h.text)) has(h.text, ` ${word(most)} `)
    if (said?.[1] === 'none') assert.equal(most, 2)
  },
  constellations(p, s, h) {
    const nodes = h.nodes.map((id) => p.all.get(id))
    // A set that is not close together has no number here.
    if (!/work (closely )?together/.test(h.text)) return
    if (!/ from /.test(h.text)) return part(h.text, size(h), p.leaves.length, p)
    has(h.text, p.many(nodes.length))
    // The sentence says from how many domains they come.
    const from = new Set(nodes.map((n) => p.domain(n))).size
    assert.match(h.text, RegExp(` from (${from}|both|all ${from}) `))
    // Each one has a link or an item with another one of them.
    const together = Object.values(p.model.sets ?? {}).flatMap((set) =>
      p.items(set.role).map((i) => i.nodes),
    )
    if (!nodes[0].below.length)
      for (const n of nodes) {
        const linked = p
          .links()
          .some((l) => (l.from === n && nodes.includes(l.to)) || (l.to === n && nodes.includes(l.from)))
        assert.ok(
          linked ||
            together.some((list) => list.includes(n) && list.some((x) => x !== n && nodes.includes(x))),
        )
      }
  },
  spectrum(p, s, h) {
    const items = p.items(s.values.strips ?? s.support.encoding.set)
    const pairs = items.flatMap((a, i) =>
      items.slice(i + 1).map((b) => {
        const both = a.nodes.filter((l) => b.nodes.includes(l)).length
        return { a, b, both, all: a.nodes.length + b.nodes.length - both }
      }),
    )
    const most = top(pairs.map((x) => x.both / x.all))
    if (!most) return assert.match(h.text, /\bno\b/i)
    const best = pairs.filter((x) => Math.abs(x.both / x.all - most) < 1e-9)
    if (/ the same /.test(h.text)) return assert.equal(most, 1)
    const said = best.find((x) => h.text.includes(x.a.name) && h.text.includes(x.b.name))
    assert.ok(said, 'no other pair shares more')
    assert.equal(size(h), said.both)
    if (/%/.test(h.text)) {
      has(h.text, `${percent(said.both, said.all)} of their ${p.more}`)
      has(h.text, `: ${said.both} of ${said.all}`)
    } else has(h.text, `${said.both} of ${p.many(said.all)}`)
  },
  iris(p, s, h) {
    const list = gaps(p, using(p, s, 'now'), using(p, s, 'target'))
    const far = list.filter((x) => x.gap > 0)
    if (!far.length) return assert.match(h.text, /at or above/)
    assert.equal(size(h), far.length)
    if (list.length < 2) return
    part(h.text, far.length, list.length, p)
    const most = top(far.map((x) => x.gap))
    const end = /([\d.]+) [^\d]*below$/.exec(h.text)
    if (end) near(Number(end[1]), most)
    const n = far.filter((x) => x.gap === most).length
    if (end && n > 1 && n < far.length) has(h.text, ` ${word(n)} are `)
  },
  spread(p, s, h, { shown, full }) {
    // The groups are those of the picture. What is in them comes from the lowest level.
    const m = using(p, s, 'value')
    const ranges = shown.groups().map((g) => {
      const values = shown
        .inside(g)
        .flatMap(full.lowest)
        .flatMap((l) => full.value(full.all.get(l.id), m.key) ?? [])
      return values.length > 1 ? top(values) - least(values) : undefined
    })
    const all = ranges.filter((v) => v !== undefined)
    if (!all.length || ranges.length < 2) return
    const wide = all.filter((v) => v >= 0.36 * (m.domain[1] - m.domain[0]) - 1e-9).length
    if (!wide) {
      // Without all values, nobody knows that there are no differences.
      const lost = shown
        .groups()
        .some((g) => shown.inside(g).some((l) => shown.value(l, m.key) === undefined))
      if (lost) assert.match(h.text, /is known to have (large )?differences/i)
      return assert.match(
        h.text,
        /no \w+( \w+)*( at level \d)? (has large|is known to have (large )?) ?differences|the same/i,
      )
    }
    part(h.text, wide, ranges.length, p, shown.groupNames)
    const most = /up to ([\d.]+)/.exec(h.text)
    if (most) near(Number(most[1]), top(all))
    assert.equal(size(h), wide)
  },
  garden(p, s, h) {
    const aspects = s.support.encoding.aspects.slice(0, 9).map((key) => ({ key, ...p.model.measures[key] }))
    const all = p
      .groups()
      .map((g) => aspects.map((m) => [m, p.mean(g, m.key)]))
      .filter((list) => list.every(([, v]) => v !== undefined))
    const low = all.map((list) => {
      const parts = list.map(([m, v]) => placed(m, v))
      return parts.map((x) => Math.abs(x - least(parts)) < 1e-9)
    })
    const counts = aspects.map((m, i) => low.filter((x) => x[i]).length)
    const most = top(counts)
    if (!/weakest|lowest score/.test(h.text)) return
    for (const [i, m] of aspects.entries())
      assert.equal(
        new RegExp(`(^|, |and )${m.label ?? m.key}\\b`, 'i').test(
          h.text.replace(`In ${p.focus?.name}, `, '').split(/ (is|are|has|have) the /)[0],
        ),
        counts[i] === most,
        m.key,
      )
    if (all.length > 1) part(h.text, most, all.length, p, p.groupNames)
  },
  fog(p, s, h) {
    const [m, date] = [using(p, s, 'value'), using(p, s, 'assessed')]
    const now = new Date(p.model.asOf)
    const good = Number(s.values.good),
      plus = Number(s.values.months)
    const list = p.leaves.filter((l) => p.value(l, m.key) !== undefined)
    const day = (d) => new Date(d.length < 8 ? d + '-01' : d)
    const old = list.filter((l) => {
      const d = p.value(l, date.key)
      if (typeof d !== 'string') return true
      // A part of a month does not count.
      const late = now.getUTCDate() < day(d).getUTCDate() ? 1 : 0
      const years = now.getUTCFullYear() - day(d).getUTCFullYear()
      const months = years * 12 + now.getUTCMonth() - day(d).getUTCMonth() - late
      return months + plus >= good
    }).length
    if (list.length < 2) return
    if (!old) return assert.match(h.text, /(both|all) .*less than/i)
    if (old === list.length) return assert.match(h.text, /(both|all [\d,]+) .*(or more|without a date)/i)
    has(h.text, `${big(old)} of ${p.end ? 'the ' : ''}${big(list.length)} `)
    assert.match(h.text, RegExp(` values?${p.end} (is|are|will be) `))
    assert.equal(size(h), old)
  },
  ladders(p, s, h) {
    const [level, weight] = [using(p, s, 'level'), using(p, s, 'weight')]
    const falls = p
      .links()
      .map((l) => ({
        strong: l.to,
        weak: l.from,
        a: p.value(l.to, level.key),
        b: p.value(l.from, level.key),
      }))
      .filter((x) => x.a > x.b)
    if (!falls.length) return assert.match(h.text, /\bno\b|every|each/i)
    const order = (x) => {
      const v = weight && p.value(x.strong, weight.key)
      return (x.a - x.b) * (0.2 + (v === undefined ? 0.8 : placed(weight, v)))
    }
    const [strong, weak] = h.nodes
    const x = falls.find((f) => f.strong.id === strong && f.weak.id === weak)
    assert.ok(x, 'the model has this link')
    near(order(x), top(falls.map(order)), 1e-9)
    // The numbers of the names do not count.
    const said = [...h.text.matchAll(/(?: of| at| only) ([\d.]+)/g)].map((m) => Number(m[1])).slice(-2)
    near(said[0], x.a)
    near(said[1], x.b)
    assert.equal(size(h), falls.length)
  },
  circuit(p, s, h) {
    const [work, ready] = [using(p, s, 'automation'), using(p, s, 'ready')]
    const list = p.leaves
      .map((l) => [p.value(l, work.key), p.value(l, ready.key)])
      .filter((x) => x[0] !== undefined)
    const line = /(?:do|of) ([\d.]+)%? or more/.exec(h.text)
    if (!line) return
    const much = list.filter((x) => x[0] >= Number(line[1]) - 1e-9)
    part(h.text, much.length, list.length, p)
    assert.equal(size(h), much.length)
    const on = much.filter((x) => x[1] >= Number(s.values.border) - 1e-9).length
    const said = / and (\w+|[\d,]+) (?:of them )?(is|are) ready/.exec(h.text)?.[1]
    if (said && said !== 'it')
      assert.equal(said === 'none' ? 0 : said === 'all' ? much.length : Number(said.replace(',', '')), on)
  },
  territory(p, s, h) {
    const m = using(p, s, 'size')
    const money = (l) => p.amount(l, m.key) ?? 0
    const own = p.domains.map((d) => [d, sum(p.leaves.filter((l) => p.domain(l) === d).map(money))])
    const total = sum(own.map((x) => x[1]))
    if (!/%/.test(h.text)) return
    const most = top(own.map((x) => x[1]))
    has(h.text, percent(most, total))
    const best = own.filter((x) => Math.abs(x[1] - most) < 1e-9).map((x) => x[0].id)
    assert.deepEqual([...h.nodes].sort(), best.sort())
  },
  relief(p, s, h, { full }) {
    const [m, tone] = [using(p, s, 'height'), using(p, s, 'color')]
    const list = p.leaves
      .map((l) => [p.amount(l, m.key), p.value(l, tone.key)])
      .filter((x) => x[0] !== undefined && x[1] !== undefined)
    const total = sum(list.map((x) => x[0]))
    // With no weak capability, the sentence is about the largest ones.
    if (!/border/.test(h.proof.how)) return assert.ok(!/ below /.test(h.text))
    // The border is the value in the middle of the last level, with one decimal. A higher level has the same border.
    const lowest = full.leaves.flatMap((l) => {
      const [v, score] = [full.amount(l, m.key), full.value(l, tone.key)]
      return v === undefined || score === undefined ? [] : [score]
    })
    const order = lowest.sort((a, b) => a - b)
    const place = Math.floor(order.length / 2) + 1
    const border = Number(order[place - 1].toFixed(1))
    has(h.proof.how, `is ${border}`)
    has(h.proof.how, ` number ${big(place)}`)
    const line = / below ([\d.,]+)/.exec(h.text)
    if (line) assert.equal(numbers(line[1])[0], border)
    const weak = list.filter((x) => x[1] < border - 1e-9)
    has(h.text, percent(sum(weak.map((x) => x[0])), total))
    assert.equal(size(h), weak.length)
  },
  mobile(p, s, h, { full }) {
    const [m, weight] = [using(p, s, 'size'), using(p, s, 'weight')]
    // One without an importance has the mean of its group, and then of its domain.
    const usual = (nodes) => mean(nodes.flatMap((l) => full.value(l, weight.key) ?? []))
    const near = (l) =>
      [
        full.inside(full.group(l)),
        full.leaves.filter((x) => full.domain(x) === full.domain(l)),
        full.leaves,
      ]
        .map(usual)
        .find((v) => !Number.isNaN(v)) ?? 0
    // Each capability at the lowest level counts one time, so a large group weighs more.
    const load = new Map(full.leaves.map((l) => [l, full.amount(l, m.key)]))
    const fair = new Map(full.leaves.map((l) => [l, Math.max(0.05, full.value(l, weight.key) ?? near(l))]))
    const of = (list, by) => sum(list.map((l) => by.get(l) ?? 0)) / sum([...by.values()].map((v) => v ?? 0))
    // A domain without one of the two values says nothing about the money and the importance.
    const all = full.domains.flatMap((d) => {
      const own = full.leaves.filter((l) => full.domain(l) === d)
      return own.some((l) => load.get(l) !== undefined) &&
        own.some((l) => full.value(l, weight.key) !== undefined)
        ? [{ d, a: of(own, load), b: of(own, fair) }]
        : []
    })
    const matches = / matches the .* in (?:only )?(\d+) of (?:the )?(\d+) /.exec(h.text)
    if (matches) {
      const close = all.filter((x) => Math.abs(x.a - x.b) <= 0.02).length
      assert.deepEqual([Number(matches[1]), Number(matches[2])], [close, all.length])
      return true
    }
    if (!/% .*%/.test(h.text)) return
    const { a, b } = all.find((x) => x.d.id === h.nodes[0])
    has(h.text, `${percent(a, 1)} of the`)
    has(h.text, `${percent(b, 1)} of the`)
    const more = all.map((x) => x.a - x.b)
    assert.ok(same(a - b, a > b ? top(more) : least(more)))
  },
  sealevel(p, s, h) {
    const m = using(p, s, 'value')
    const list = p.leaves.map((l) => p.value(l, m.key)).filter((v) => v !== undefined)
    if (list.length < 2) return
    const n = list.filter((v) => v > Number(s.values.level)).length
    part(h.text, n, list.length, p)
    if (n) assert.equal(size(h), n)
    // The picture writes one decimal. The sentence does it too, but not when a reader then counts another number.
    const market = (/ above -/.test(h.text) ? -1 : 1) * numbers(/ above -?([\d.,]+)/.exec(h.text)[1])[0]
    near(market, Number(s.values.level))
    assert.equal(list.filter((v) => v > market).length, n)
  },
  receipt(p, s, h) {
    const m = using(p, s, 'cost')
    const items = p.items(s.support.encoding.products)
    const total = sum(p.leaves.map((l) => p.amount(l, m.key) ?? 0))
    const paid = items.map((i) =>
      sum(i.nodes.map((l) => (p.amount(l, m.key) ?? 0) / items.filter((x) => x.nodes.includes(l)).length)),
    )
    const most = top(paid)
    if (!/ cost/.test(h.text) || !most) return
    const best = items.filter((_, i) => Math.abs(paid[i] - most) < 1e-9)
    if (best.length === 1) has(h.text, best[0].name)
    if (/%/.test(h.text)) has(h.text, percent(most, total))
    const said = h.proof.rows.map((r) => r.values[0])
    near(top(said), most)
    if (!h.proof.more) near(sum(said), sum(paid), 0.02)
  },
  fortress(p, s, h) {
    const [wall, value] = [using(p, s, 'wall'), using(p, s, 'importance')]
    const floor = Number(/ is ([\d.]+)\D* or more, and /.exec(h.proof.how)?.[1])
    if (!floor) return
    const important = p.leaves.filter((l) => p.value(l, value.key) >= floor - 1e-6)
    // The lowest level has its own usual limit when the picture shows a higher one. It gives 10 of them at most.
    const own = /The limit is (-?[\d.,]+)/.exec(h.proof.how)?.[1].replaceAll(',', '')
    const higher = p.leaves.length > s.atlas.leaves.length && own !== undefined
    const line = Number(higher ? own : s.values.limit)
    const open = important.filter((l) => p.value(l, wall.key) < line)
    // One without a value is important, but nobody knows if it is open. So it is not in the total.
    const known = important.filter((l) => p.value(l, wall.key) !== undefined)
    const lost = important.length - known.length
    if (lost)
      assert.match(h.proof.how, new RegExp(` ${lost.toLocaleString('en-GB')} of these ha(s|ve) no `))
    // The upper quarter of the scale is "important". A lower border has another word.
    const kind = /^Most important means/.test(h.proof.how) ? 'most important' : 'important'
    const [low, high] = value.domain ?? []
    if (high !== undefined) assert.equal(kind === 'important', floor >= low + 0.66 * (high - low))
    if (Math.abs(line - Number(s.values.limit)) > 1e-4) assert.ok(open.length <= 10)
    if (p.leaves.length > 1)
      has(
        h.proof.how,
        `and ${p.part(important.length, p.leaves.length)} ${important.length === 1 ? 'has' : 'have'} that`,
      )
    if (!open.length) return assert.match(h.text, new RegExp(`no ${kind}`, 'i'))
    says(
      h.text,
      /^(In .*, )?\d+ of /.test(h.text)
        ? `${open.length} of ${p.end || lost || kind !== 'important' ? 'the ' : ''}${known.length} ${kind}`
        : /^(In .*, )?(both|all) /i.test(h.text)
          ? p.part(open.length, known.length, [kind, kind])
          : `${open.length} ${kind}`,
    )
    assert.equal(size(h), open.length)
    const said = /, (?:and )?(\w+) (?:of them are )?in /.exec(h.text)?.[1]
    if (!said) return
    const by = p.domains.map((d) => open.filter((l) => p.domain(l) === d).length)
    assert.equal(said, top(by) < open.length ? word(top(by)) : top(by) === 2 ? 'both' : 'all')
    assert.equal(by.filter((n) => n === top(by)).length, 1)
  },
  orchard(p, s, h) {
    const [now, target, weight, cost] = ['now', 'target', 'importance', 'cost'].map((c) => using(p, s, c))
    const money = (l) => cost && p.amount(l, cost.key)
    const paid = p.leaves.map(money).filter((v) => v > 0)
    const all = gaps(p, now, target)
      .filter((x) => x.gap > 0)
      .map((x) => ({
        id: x.l.id,
        value: x.gap * (weight ? (p.value(x.l, weight.key) ?? mean(weight.domain)) : 1),
        effort: x.gap * (cost ? money(x.l) || mean(paid) : 1),
      }))
    if (!/ of the estimated value /.test(h.text)) return
    const some = all.filter((x) => h.nodes.includes(x.id))
    assert.equal(size(h), some.length)
    const [a, b] = ['value', 'effort'].map((k) => sum(some.map((x) => x[k])) / sum(all.map((x) => x[k])))
    has(
      h.text,
      `${a >= 0.5 && a < 0.515 && !h.text.includes(percent(a, 1)) ? 'half' : percent(a, 1)} of the estimated value`,
    )
    assert.ok(
      [`for ${percent(b)} of the effort`, `for ${percent(b)} of effort`].some((x) => h.text.includes(x)),
    )
    const others = / and (\w+) (others?|more)/.exec(h.text)
    if (others) assert.ok([word(some.length - 1), String(some.length - 1)].includes(others[1]))
  },
  autumn(p, s, h) {
    const [m, importance, lead] = ['size', 'importance', 'advantage'].map((c) => using(p, s, c))
    // The ones that need a capability can be outside the opened part.
    const needed = new Map(p.leaves.map((l) => [l.id, 0]))
    if (p.model.links?.length)
      for (const { from } of new Own(p.model, { level: p.level }).links())
        if (needed.has(from.id)) needed.set(from.id, needed.get(from.id) + 1)
    const most = top([...needed.values()])
    const hold = p.leaves.flatMap((l) => {
      const parts = [importance, lead].flatMap((x) => {
        const v = x && p.value(l, x.key)
        return v === undefined ? [] : placed(x, v)
      })
      if (!parts.length) return []
      if (most) parts.push(Math.sqrt(needed.get(l.id) / most))
      return [[l, Math.round(100 * mean(parts))]]
    })
    const falls = hold.filter((x) => x[1] < Number(s.values.wind)).map((x) => x[0])
    const total = sum(p.leaves.map((l) => p.amount(l, m.key) ?? 0))
    const cost = sum(falls.map((l) => p.amount(l, m.key) ?? 0))
    if (!/matters? (the )?least/.test(h.text) || !falls.length || falls.length === p.leaves.length) return
    if (falls.length > 1) has(h.text, `${falls.length} `)
    if (/%/.test(h.text)) has(h.text, percent(cost, total))
    if (/ (of the |cost)/.test(h.text)) assert.equal(size(h), falls.length)
  },
  balance(p, s, h) {
    const m = using(p, s, 'size')
    const list = p.leaves
      .map((l) => p.amount(l, m.key))
      .filter((v) => v > 0)
      .sort((a, b) => b - a)
    const total = sum(list)
    const n = size(h)
    const own = (k) => sum(list.slice(0, k)) / total
    if (n > 1) has(h.text, ` ${big(n)} of `.slice(/^\d/.test(h.text) ? 1 : 0))
    if (/ half /.test(h.text)) assert.ok(Math.abs(own(n) - 0.5) < 0.015, own(n))
    else has(h.text, percent(own(n), 1))
    // No other number is nearer to the half, when the user did not choose the number.
    if (n !== s.params.find((q) => q.key === 'left').default) return assert.equal(n, s.values.left)
    for (const k of [n - 1, n + 1])
      if (k > 0 && k <= list.length)
        assert.ok(Math.abs(own(k) - 0.5) > Math.abs(own(n) - 0.5) - 1e-9, `${k} is nearer than ${n}`)
    assert.equal(h.nodes.length <= n, true)
  },
}

/** The new views. These look at each headline, because the numbers have one source in the library. */
const every = {
  tenants(p, s, h) {
    const set = p.model.sets[s.support.encoding.systems]
    const items = p.items(s.support.encoding.systems).filter((i) => !/^(none|manual)$/i.test(i.state ?? ''))
    const layered = new Set(set.items.map((i) => i.layer)).size > 1
    const layer = (i) => (layered ? (i.layer ?? '') : '')
    const on = (l) => items.filter((i) => i.nodes.includes(l))
    const leaves = (i) => isEnd(i.state) || i.state === 'ended'
    const n = p.leaves.length
    if (/ (two|\d+) systems( or more)?( on one layer)?($|,)/.test(h.text) && !/must leave/.test(h.text)) {
      const most = p.leaves.map((l) =>
        top([0, ...on(l).map((i) => on(l).filter((x) => layer(x) === layer(i)).length)]),
      )
      const many = most.filter((x) => x > 1).length
      part(h.text, many, n, p)
      if (many) assert.equal(size(h), many)
      const said = / has (\d+)( systems on one layer)?$/.exec(h.text)
      if (said) assert.equal(Number(said[1]), top(most))
      return true
    }
    if (/ then (has|have|lose) /.test(h.text)) {
      const lost = p.leaves.filter((l) =>
        on(l).some((i) => leaves(i) && !on(l).some((x) => layer(x) === layer(i) && !leaves(x))),
      ).length
      assert.equal(size(h), lost)
      has(h.text, ` ${p.many(lost)} then `)
      if (/ systems must/.test(h.text)) says(h.text, `${big(items.filter(leaves).length)} systems`)
      return true
    }
    if (/ supports /.test(h.text) && !/ that it supports /.test(h.text)) {
      const chosen = items.find((i) => i.id === s.values.system)
      if (chosen) has(h.text, chosen.name)
      const most = chosen ? chosen.nodes.length : top(items.map((i) => i.nodes.length))
      if (most < 3 && chosen) return true
      part(h.text, most, n, p)
      if (chosen) return true
      const best = items.filter((i) => i.nodes.length === most)
      if (/more than any other/.test(h.text)) assert.equal(best.length, 1)
      return has(h.text, best[0].name) ?? true
    }
    if (/ no known system/.test(h.text)) {
      const none = p.leaves.filter((l) => !on(l).length).length
      part(h.text, none, n, p)
      assert.equal(size(h), none)
      return true
    }
  },
  jugglers(p, s, h) {
    const items = p.items(s.support.encoding.units)
    const cost = using(p, s, 'size')
    const n = p.leaves.length
    // The owners of one capability share its money equally, so all owners together never have more than there is.
    const owners = (l) => items.filter((i) => i.nodes.includes(l)).length
    const money = (nodes) => sum(nodes.map((l) => p.amount(l, cost.key) ?? 0))
    const shares = (nodes) => sum(nodes.map((l) => (p.amount(l, cost.key) ?? 0) / owners(l)))
    const most = top(items.map((i) => i.nodes.length))
    if (/ the most: /.test(h.text) && s.values.load === 'size') {
      const loads = items.map((i) => shares(i.nodes))
      has(h.text, `: ${figure(top(loads))} of ${figure(money(p.leaves))} `)
      near(Number(/ ([\d.]+) times the mean/.exec(h.text)?.[1] ?? 1), top(loads) / mean(loads))
      return true
    }
    if (/ the most: /.test(h.text)) {
      part(h.text, most, n, p)
      const best = items.filter((i) => i.nodes.length === most)
      if (best.length === 1) has(h.text, `${best[0].name} has the most`)
      const times = / ([\d.]+) times the mean/.exec(h.text)
      if (times) near(Number(times[1]), most / mean(items.map((i) => i.nodes.length)))
      return true
    }
    if (/ more than one$| more than one \w+$/.test(h.text)) {
      const two = p.leaves.filter((l) => owners(l) > 1).length
      if (!/^(In .*, )?each capability .*has more/i.test(h.text)) part(h.text, two, n, p)
      assert.equal(size(h), two)
      return true
    }
    const own = / have (\S+|less than 1%) of the (known )?[^:]*(: .*)?$/.exec(h.text)
    if (own && /%/.test(own[1]) && / of \d+ \w+ have /.test(h.text)) {
      const few = Number(/(\d+) of (\d+) /.exec(h.text)[1])
      has(h.text, `${few} of ${items.length} `)
      // The proof has their names. With two equal ones, each order is right.
      const order = h.proof.rows.map((r) => items.find((i) => i.name === r.name))
      const others = items.filter((i) => !order.includes(i)).map((i) => shares(i.nodes))
      assert.ok(least(order.map((i) => shares(i.nodes))) >= top([0, ...others]) - 1e-9)
      const got = (k) => shares(order.slice(0, k).flatMap((i) => i.nodes)) / money(p.leaves)
      assert.equal(own[1], percent(got(few)))
      assert.ok(got(few) >= 0.5 - 1e-9 && got(few - 1) < 0.5)
      return true
    }
    const gap = /([\d.]+)% of the capabilities of (.*?)(?: with known values)? have a large gap/.exec(
      h.text,
    )
    if (gap) {
      const [now, target] = ['maturity', 'target'].map((role) => p.measure(role))
      const step = (now.domain[1] - now.domain[0]) / 4
      const of = (nodes) => {
        const both = gaps(p, now, target).filter((x) => nodes.includes(x.l))
        return [both.filter((x) => x.gap >= step - 1e-9).length, both.length]
      }
      const item = items.find((i) => i.name === gap[2])
      const [a, b] = of(item.nodes)
      assert.equal(gap[1] + '%', percent(a, b))
      assert.equal(size(h), a)
      for (const i of items) {
        const [c, d] = of(i.nodes)
        if (i !== item && d > 4) assert.ok(c / d < a / b)
      }
      const all = / and (\S+) of all/.exec(h.text)
      if (all) assert.equal(all[1], percent(...of(p.leaves)))
      return true
    }
  },
  stadium(p, s, h) {
    if (s.values.show !== undefined && s.values.show !== 'need') return
    const [now, target, value] = ['value', 'target', 'importance'].map((c) => using(p, s, c))
    if (!target || !value) return
    const all = gaps(p, now, target)
      .map((x) => ({ ...x, value: p.value(x.l, value.key) }))
      .filter((x) => x.value !== undefined)
      .map((x) => ({ ...x, need: Math.max(0, x.gap) * x.value }))
    if (/start with /i.test(h.text)) {
      // Nobody outside the sentence has a higher need than one in it.
      const inside = all.filter((x) => h.nodes.includes(x.l.id)).map((x) => x.need)
      const others = all.filter((x) => !h.nodes.includes(x.l.id)).map((x) => x.need)
      assert.equal(inside.length, h.nodes.length)
      assert.ok(least(inside) >= top([0, ...others]) - 1e-6)
      const more = / and (\d+) more$/.exec(h.text)
      if (more) assert.equal(Number(more[1]), h.nodes.length - 1)
      assert.equal(size(h), all.filter((x) => x.need > 1e-9).length)
      return true
    }
    if (/important and more than/.test(h.text)) {
      const step = Number(/more than ([\d.]+)/.exec(h.text)[1])
      const from = value.domain[0] + 0.75 * (value.domain[1] - value.domain[0])
      const bad = all.filter((x) => x.gap > step + 1e-9 && x.value >= from - 1e-9)
      const said = /has (\d+) of the /.exec(h.text)
      if (said) {
        const by = p.domains.map((d) => bad.filter((x) => p.domain(x.l) === d).length)
        assert.equal(Number(said[1]), top(by))
        return has(h.text, ` of the ${p.many(bad.length)} `) ?? true
      }
      if (/capabilities that are .* are in /.test(h.text)) return has(h.text, p.many(bad.length)) ?? true
      if (/^(In .*, )?(at .* level.*, )?[\d,]+ capabilit/i.test(h.text))
        has(h.text, `${big(bad.length)} capabilit`)
      else part(h.text, bad.length, all.length, p)
      if (bad.length) assert.equal(size(h), bad.length)
      return true
    }
  },
  jigsaw(p, s, h) {
    // A fact of a group is not a fact of the capabilities in it, but its owner and its systems are theirs.
    const kinds = /The kinds of facts are: (.*?)\. A fact/.exec(h.proof.how)?.[1].split(', ')
    if (!kinds) return
    const measures = Object.entries(p.model.measures)
    const label = (key, m) => (m.label ?? key).toLowerCase()
    const inSet = (role) => new Set(p.items(role).flatMap((i) => i.nodes))
    // A link to a capability outside the opened part is a link too.
    const linked = new Set(new Own(p.model).links().flatMap((l) => [l.from.id, l.to.id]))
    const [owners, systems] = [inSet('units'), inSet('systems')]
    const facts = kinds.map((kind) => {
      if (kind === 'owner') return (l) => owners.has(l)
      if (kind === 'link') return (l) => linked.has(l.id)
      if (kind === 'description') return (l) => !!l.raw.description
      const [key] = measures.find(([key, m]) => label(key, m) === kind.toLowerCase()) ?? []
      return key ? (l) => p.value(l, key) !== undefined : (l) => systems.has(l)
    })
    const n = p.leaves.length
    const holes = p.leaves.map((l) => facts.filter((f) => !f(l)).length)
    const share = /knows (\S+) of (?:its|the) facts/.exec(h.text)
    if (share) {
      const part = 1 - sum(holes) / (n * facts.length)
      assert.equal(
        share[1],
        part <= 0 ? '0%' : part >= 1 ? '100%' : Math.min(99, Math.max(1, Math.round(part * 100))) + '%',
      )
    }
    const good = holes.filter((x) => !x).length
    if (new RegExp(` and ${big(good)} capabilit(y has|ies have) (both|all) `).test(h.text)) return true
    if (/ have (both|all) (\d+ )?kinds/.test(h.text)) part(h.text, good, n, p)
    return true
  },
}
for (const id of Object.keys(every)) first[id] = every[id]

/** The depth of a level that a sentence names. The words "the lowest level" are for all that is there. */
const named = (text) =>
  Number(/^At level (\d)|(?<!groups?) at level (\d)/.exec(text)?.slice(1).join('')) || undefined

/**
 * The picture, or nothing when the opened part has no data for it. A view that cannot draw a model is a fault of the
 * view, and tests/answer-deck.test.mjs looks at that.
 */
function look(atlas, id, options) {
  try {
    return picture(atlas, id, options)
  } catch (e) {
    if (e instanceof RangeError || e.code === 'missing-data') return undefined
    throw e
  }
}

/** All pictures of a model that have their data, and their headlines. Returns the number of first headlines tested. */
function check(model, name, options = {}, atlas = new Atlas(model), ids = mine) {
  let tested = 0
  const kept = new Map()
  const at = (level) => {
    if (!kept.has(level)) kept.set(level, new Own(model, { focus: options.focus, level }))
    return kept.get(level)
  }
  const full = at(undefined)
  for (const id of ids) {
    const scene = look(atlas, id, options)
    if (!scene) continue
    const list = headlines(scene)
    const where = `${name} ${id} ${JSON.stringify(options)}`
    sound(atlas, scene, list, where)
    const deepest = top(scene.atlas.leaves.map((l) => full.all.get(l.id).depth))
    const shown = at(scene.atlas.leaves.some((l) => full.all.get(l.id).below.length) ? deepest : undefined)
    for (const [i, h] of list.entries()) {
      const at2 = `${where}: "${h.text}"`
      // Without a level, a count is of the only one that a reader can mean.
      if (shown.deep && / capabilities\b/.test(h.text))
        assert.match(
          h.text,
          /\blevel \d|at the lowest level|on \d levels|of [\d,]+ capabilities( each)?$/i,
          at2,
        )
      if (i && !every[id] && id !== 'mobile') continue
      const level = named(h.text)
      const plain = level
        ? at(level + full.root)
        : countsShown.has(id) && !/ capabilit| the lowest level/i.test(h.text)
          ? shown
          : full
      try {
        const looked = first[id](plain, scene, h, { shown, full })
        if (!i || looked) tested++
      } catch (e) {
        if (e.constructor.name === 'Unknown') continue
        e.message = `${at2}\n${e.message}`
        throw e
      }
    }
  }
  return tested
}
/** The views whose first sentence is about the level of the picture, also when it counts nothing. */
const countsShown = new Set([
  ...['map', 'constellations', 'garden', 'ladders', 'mobile', 'fortress', 'orchard', 'autumn', 'balance'],
  ...['tenants', 'stadium'],
])

for (const name of samples)
  test(`${name}: the numbers are true, and the sentences are correct`, () => {
    const tested = check(read(name), name)
    if (name !== 'small-city') assert.ok(tested >= 20, 'only ' + tested + ' views')
  })

test('an opened domain has its own numbers and says so', () => {
  for (const name of ['retail-bank', 'city-hospital', 'telecom-operator']) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const d of model.roots) {
      check(model, name, { focus: d.id }, atlas)
      for (const id of mine) {
        const scene = look(atlas, id, { focus: d.id })
        for (const h of scene ? headlines(scene) : [])
          assert.match(h.text, RegExp(`^(In )?(${[d.short ?? d.name, d.name].join('|')})(,| has )`))
      }
    }
  }
})

test('other settings give other sentences, and they are true too', () => {
  let changed = 0
  for (const name of ['retail-bank', 'university']) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const id of mine) {
      const usual = picture(atlas, id)
      if (!usual) continue
      const before = headlines(usual)[0]?.text
      for (const p of usual.params) {
        const all =
          p.type === 'capability'
            ? atlas.leaves.map((l) => l.id)
            : p.type === 'range'
              ? [0, 0.25, 0.5, 0.75, 1].map(
                  (k) => p.min + Math.round((k * (p.max - p.min)) / p.step) * p.step,
                )
              : p.options.map((o) => o.value)
        for (const value of all.filter((_, i) => i % Math.ceil(all.length / 9) === 0)) {
          check(model, name, { params: { [p.key]: value } }, atlas, [id])
          const now = headlines(draw(atlas, viewOf.get(id), { params: { [p.key]: value } }))[0]?.text
          if (now !== before) changed++
        }
      }
    }
  }
  assert.ok(changed > 40, 'only ' + changed + ' settings change the headline')
})

test('a large model: the numbers are true at each level', () => {
  const model = read('universal-bank')
  const atlas = new Atlas(model)
  for (const detail of [undefined, 1, 2, 3])
    assert.ok(check(model, 'universal-bank', { detail }, atlas) >= 26, 'level ' + detail)
  for (const id of ['2', '5', '11']) check(model, 'universal-bank', { focus: id }, atlas)
  check(model, 'universal-bank', { focus: '5', detail: 2 }, atlas)
})

test('a small model: the numbers are true at a higher level', () => {
  const model = read('retail-bank')
  for (const detail of [1, 2, 3]) check(model, 'retail-bank', { detail })
})

test('a headline takes less than a moment, also for a large model', () => {
  const atlas = new Atlas(read('universal-bank'))
  for (const id of mine) {
    const scene = picture(atlas, id)
    if (!scene) continue
    const start = performance.now()
    headlines(scene)
    // It is below 50 ms on a quiet computer. The test permits more, because other tests run beside it.
    assert.ok(performance.now() - start < 400, id)
  }
})

for (const [name, make] of Object.entries(odd))
  test(`an odd model, ${name}: no error, and the sentences are correct`, () => {
    const model = make()
    const atlas = new Atlas(model)
    check(model, name, {}, atlas)
    for (const d of model.roots.slice(0, 3)) if (d.children) check(model, name, { focus: d.id }, atlas)
  })

// For more models: FIRST=1000 MODELS=5000 node --test tests/answer-heada.test.mjs
/** The same model without a part of its values, always the same ones. */
function holed(model, part) {
  const copy = structuredClone(model)
  let x = 7
  const next = () => (x = (x * 16807) % 2147483647) / 2147483647
  const walk = (n) => {
    if (n.children?.length) return n.children.forEach(walk)
    for (const key of Object.keys(copy.measures)) if (n[key] !== undefined && next() < part) delete n[key]
  }
  copy.roots.forEach(walk)
  return copy
}

test('a missing value is not a low one: the headlines say what is known', () => {
  for (const [name, options] of [
    ['retail-bank', {}],
    ['universal-bank', {}],
  ]) {
    const model = holed(read(name), 0.4)
    const atlas = new Atlas(model)
    assert.ok(check(model, name + ' with holes', options, atlas) >= 20)
    const p = new Own(model, options)
    const said = (id) => headlines(picture(atlas, id, options))

    // The two means are of different capabilities, so the difference between them is not a gap.
    const iris = said('iris').map((h) => h.text)
    assert.ok(!iris.some((x) => /below the mean target/.test(x)), iris.join('\n'))
    const all = gaps(p, { key: 'maturity' }, { key: 'target' })
    const worst = p.domains
      .map((d) => ({ d, gap: mean(all.filter((x) => p.domain(x.l) === d).map((x) => x.gap)) }))
      .sort((a, b) => b.gap - a.gap)[0]
    const far = iris.find((x) => / furthest below target/.test(x))
    assert.ok(far.startsWith(worst.d.name), far)
    has(far, `: ${figure(worst.gap)} point`)

    // A sum of some known amounts is not the total.
    for (const id of ['territory', 'mobile', 'receipt', 'autumn'])
      for (const { text } of said(id))
        if (/% of the /.test(text)) assert.match(text, /% of the known |% of its known/, `${id}: ${text}`)
    const total = sum(p.leaves.map((l) => p.amount(l, 'cost') ?? p.amount(l, 'spend') ?? 0))
    for (const [id, n, how] of [
      ['territory', 5, 'five'],
      ['relief', 3, 'three'],
    ]) {
      const h = said(id).find((x) => x.text.includes(`the ${how} `) || x.text.includes(`The ${how} `))
      const most = h.proof.rows.map((r) => r.values[0])
      assert.equal(most.length, n)
      has(h.text, `${percent(sum(most), total)} of the known total`)
    }
    // Nobody knows the amount of a capability without one, and it is not 0.
    for (const { text } of said('autumn')) assert.doesNotMatch(text, /costs? 0 /)
  }
})

test('one fact has one value: a number without another level or limit is the same in each picture', () => {
  const mask = (text) => text.replace(/\d[\d.,]*/g, '#')
  for (const name of ['retail-bank', 'universal-bank']) {
    const atlas = new Atlas(read(name))
    for (const id of mine) {
      const found = new Map()
      for (const options of [{}, { detail: 1 }, { detail: 2 }, { detail: 3 }, { detail: 9 }]) {
        const scene = look(atlas, id, options)
        for (const { text } of scene ? headlines(scene) : []) {
          // The water has another level in each picture, and the sentence has that level.
          if (id === 'sealevel' && / above /.test(text)) continue
          const key = [mask(text), /at level \d/i.exec(text)?.[0].toLowerCase()].join()
          assert.equal(found.get(key) ?? text, text, `${name} ${id} ${JSON.stringify(options)}`)
          found.set(key, text)
        }
      }
    }
  }
})

test('random models: the numbers are true, and the sentences are correct', () => {
  const start = Number(process.env.FIRST ?? 1)
  for (let seed = start; seed < start + Number(process.env.MODELS ?? 100); seed++) {
    const model = randomModel(seed)
    check(model, 'random ' + seed)
    if (seed % 5 === 0) for (const d of model.roots) check(model, 'random ' + seed, { focus: d.id })
  }
})

/** The views of which a headline must tell how much is in the worst band, when the user has own limits. */
const banded = {
  map: 'color',
  deep: 'color',
  territory: 'color',
  relief: 'color',
  spread: 'value',
  fog: 'value',
  ladders: 'level',
}
const risky = (model) => {
  const all = (n) => (n.children?.length ? n.children.forEach(all) : (n.risk = 6 - (n.maturity ?? 3)))
  model.roots.forEach(all)
  model.measures.risk = { label: 'Risk', role: 'risk', domain: [1, 5] }
  return model
}
for (const [what, { bands, key = 'maturity', option, words }] of Object.entries({
  limits: { bands: [2.5, 3.5], words: 'red: maturity below 2.5' },
  names: {
    bands: [{ below: 2, label: 'Weak' }, { below: 3.5, label: 'On the way' }, { label: 'Good' }],
    words: 'in the band “Weak”: maturity below 2',
  },
  option: { bands: [2, 3.5], option: true, words: 'red: maturity below 2' },
  'a measure with a high bad end': { bands: [2, 3.5], key: 'risk', words: 'red: risk of 3.5 and more' },
}))
  test(`own limits, ${what}: the headlines count the worst band`, () => {
    for (const name of ['retail-bank', 'universal-bank']) {
      const model = risky(read(name))
      if (!option) model.measures[key].bands = bands
      const atlas = new Atlas(model)
      const full = new Own(model)
      const limit = Number(/[\d.]+/.exec(words)[0])
      const bad = (v) => (key === 'risk' ? v >= limit - 1e-9 : v < limit - 1e-9)
      const all = full.leaves.map((l) => full.value(l, key)).filter((v) => v !== undefined)
      const red = full.leaves.filter((l) => bad(full.value(l, key) ?? NaN))
      for (const [id, channel] of Object.entries(banded))
        for (const detail of [undefined, 2]) {
          const options = { detail, encode: { [channel]: key }, ...(option && { bands: { [key]: bands } }) }
          const scene = picture(atlas, id, options)
          const list = headlines(scene)
          const where = `${name} ${id} ${detail}\n${list.map((h) => h.text).join('\n')}`
          sound(atlas, scene, list, where)
          if (id === 'territory' || id === 'relief') {
            const amount = scene.support.encoding[id === 'relief' ? 'height' : 'size']
            const money = (nodes) => sum(nodes.map((l) => full.amount(l, amount) ?? 0))
            const text = percent(money(red), money(full.leaves)) + ' of the yearly spend'
            const h = list.find((h) => h.text.startsWith(text) && h.text.includes(` ${limit}`))
            assert.ok(h, `${where}\nmust have ${text}`)
            assert.equal(size(h), red.length)
          } else {
            const text = `${full.part(red.length, all.length)} are ${words}`
            const h = list.find((h) => h.text === text)
            assert.ok(h, `${where}\nmust have ${text}`)
            assert.equal(size(h), red.length)
            // The map answers with its colour first.
            if (id === 'map') assert.equal(h, list[0])
          }
        }
    }
  })

/** All numbers of a sentence, also small ones in words, without the number of a level. */
const said = (text) => {
  const short = text.replace(/\blevel \d/gi, 'level')
  const inWords = Array.from({ length: 11 }, (_, i) => i).filter((i) =>
    RegExp(`\\b${word(i)}\\b`, 'i').test(short),
  )
  return new Set([...numbers(short), ...inWords])
}
test('the headline about the picture has the numbers of a finding', () => {
  // These sentences tell the same as the picture. A headline can add a total, the length of a list, an amount next to
  // its percentage, or the number of equal ones.
  const added = [
    /\bof (the )?[\d,]+ (aspects|products|important)/i,
    / cost [\d.]+ million euro,/,
    / and \d+ (more$|more have |others: )/,
  ]
  added.push(/ less than 1%/, /, up to [\d.]+ points$/, /\d+ of the (?=.* have the lowest )/)
  const agree = [
    'map',
    'spread',
    'garden',
    'ladders',
    'tenants',
    'jugglers',
    'stadium',
    'jigsaw',
    'territory',
  ]
  agree.push('constellations', 'spectrum')
  agree.push('relief', 'mobile', 'sealevel', 'receipt', 'fortress', 'orchard', 'autumn', 'balance')
  const wrong = []
  let tested = 0
  for (const [name, focus] of [
    ['retail-bank', 'operations'],
    ['universal-bank', '5'],
  ]) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const options of [{}, { detail: 2 }, { detail: 3 }, { focus }])
      for (const id of [...agree, 'iris', 'fog']) {
        const scene = picture(atlas, id, options)
        if (!scene) continue
        const found = said(scene.findings.map((f) => f.text).join('\n'))
        if (id === 'iris' || id === 'fog') {
          // The headline counts those with a problem, and the picture counts the other ones.
          const { text } = headlines(scene)[0]
          const [, n, all] = / ?([\d,]+) of (?:the )?([\d,]+) /.exec(text).map((x) => x.replaceAll(',', ''))
          if (!found.has(all - n)) wrong.push(`${name} ${id} ${JSON.stringify(options)}: "${text}"`)
          continue
        }
        const deepest = top(scene.atlas.leaves.map((l) => atlas.full.find(l.id).depth))
        const h = headlines(scene).find((h) => (named(h.text) ?? deepest) === deepest)
        if (!h) continue
        const p = new Own(model, { focus: options.focus, level: deepest })
        const totals = new Set([p.leaves.length, p.domains.length, p.groups().length])
        const own = added.reduce((text, r) => text.replace(r, ' '), h.text)
        const lost = [...said(own)].filter((n) => !found.has(n) && !totals.has(n))
        if (lost.length) wrong.push(`${name} ${id} ${JSON.stringify(options)}: "${h.text}" has ${lost}`)
        tested++
      }
  }
  assert.deepEqual(wrong, [])
  assert.ok(tested > 100, 'only ' + tested)
})
