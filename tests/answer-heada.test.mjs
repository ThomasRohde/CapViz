import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headlines } from '../dist/answers.js'
import { Atlas, draw } from '../dist/capviz.js'
import {
  Plain,
  big,
  filled,
  groupWord,
  has,
  leafWord,
  many,
  mean,
  numbers,
  picture,
  plural,
  randomModel,
  read,
  samples,
  says,
  share,
  size,
  sound,
  sum,
  top,
  topWord,
  viewOf,
} from './answer-head-plain.mjs'
import { odd } from './answer-heada-models.mjs'

// The headlines of the families overview, quality and strategy. Each number is computed a second time here, from the
// plain JSON and in another way than the library does it. The library only gives the picture and the sentence.

const mine = [
  ...['map', 'deep', 'wordmap', 'periodic', 'patchwork', 'constellations', 'spectrum'],
  ...['iris', 'spread', 'garden', 'fog', 'ladders', 'circuit'],
  ...['territory', 'relief', 'mobile', 'sealevel', 'receipt', 'fortress', 'orchard', 'autumn', 'balance'],
]

const small = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const word = (n) => small[n] ?? big(n)
/** The number of a measure that the picture uses for a channel. */
const using = (p, s, channel) => {
  const key = s.support.encoding[channel]
  return key === undefined ? undefined : { key, ...p.model.measures[key] }
}
/** The numbers of an amount: its own ones, or the ones inside it. A higher amount goes to all below it in equal parts. */
function amount(p, n, key) {
  if (filled(n.raw[key])) return n.raw[key]
  const inside = (x) => (filled(x.raw[key]) ? [x.raw[key]] : x.below.flatMap(inside))
  const found = n.below.flatMap(inside)
  if (found.length) return sum(found)
  const ends = (x) => (x.below.length ? x.below.flatMap(ends) : [x])
  for (let up = n.up; up; up = up.up)
    if (filled(up.raw[key])) return (up.raw[key] * ends(n).length) / ends(up).length
  return undefined
}
/** A part in percent, as a sentence writes it. */
function percent(part, all) {
  const v = (100 * part) / all
  if (v > 0 && v < 1) return 'less than 1%'
  if (v < 100 - 1e-9 && v >= 99.5) return 'more than 99%'
  return Math.round(v + 1e-9) + '%'
}
const near = (a, b, more = 0.051) =>
  assert.ok(Math.abs(a - b) <= Math.max(more, Math.abs(b) * 0.006), `${a} is not ${b}`)
/** The place on the scale of a measure, from 0 to 1. */
const placed = (m, v) => (v - m.domain[0]) / (m.domain[1] - m.domain[0])
const least = (list) => Math.min(...list)
/** The capabilities with a value now and a target. */
const gaps = (p, now, target) =>
  p.leaves
    .map((l) => ({ l, a: p.value(l, now.key), b: p.value(l, target.key) }))
    .filter((x) => x.a !== undefined && x.b !== undefined)
    .map((x) => ({ ...x, gap: Math.round((x.b - x.a) * 1e9) / 1e9 }))
/** The number and the word of a sentence: "76 of 87 capabilities", "all 87 capabilities", or "none of the". */
function part(text, n, all, p) {
  const w = leafWord(p)
  if (!n) return assert.match(text, /\b(no|none|neither)\b/i)
  const list = [
    share(n, all, w, plural(w)),
    `${big(n)} of ${big(all)} ${plural(w)}`,
    `${big(n)} of the ${big(all)} ${plural(w)}`,
  ]
  if (all > 1 && n === 1) list.push(`only `)
  assert.ok(
    list.some((x) => text.toLowerCase().includes(x)),
    `"${text}" must have "${list[0]}"`,
  )
}

const first = {
  map(p, s, h) {
    // Above the last level, a domain counts all that are inside it, and the total has the domains too.
    const all = p.leaves.some((l) => l.below.length) || / on all levels/.test(h.text)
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
    has(h.text, `${p.domains.length} ${plural(topWord(p))}`)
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
    const from = weight.domain[0] + 0.75 * (weight.domain[1] - weight.domain[0])
    const important = known.filter((x) => (p.value(x.l, weight.key) ?? -Infinity) >= from - 1e-9)
    const line = / ([\d.]+) (points?|\w+) or more below/.exec(h.text)
    if (!line) {
      // Only one is both. No other one is as far away as the border of the proof.
      const border = Number(/It counts from ([\d.]+)/.exec(h.proof.how)[1])
      const [x, ...more] = important.filter((x) => x.gap >= border - 1e-9)
      assert.equal(more.length, 0)
      return has(h.text, ` ${Number(x.gap.toFixed(1))} `)
    }
    const n = important.filter((x) => x.gap >= Number(line[1]) - 1e-9).length
    if (!n) return assert.match(h.text, /no important/i)
    if (/ are important and /.test(h.text)) part(h.text, n, known.length, p)
    else has(h.text, `${n} important`)
    assert.equal(size(h), n)
  },
  periodic(p, s, h) {
    const items = p.items(s.support.encoding.products)
    if (!items.length) return
    const item = items.find((i) => i.id === s.values.product) ?? items[0]
    const both = item.nodes.filter((l) => items.some((i) => i !== item && i.nodes.includes(l))).length
    if (item.nodes.length > 1) has(h.text, many(item.nodes.length, leafWord(p)))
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
    if (!/work (closely )?together/.test(h.text)) return
    if (!/ from /.test(h.text)) return part(h.text, size(h), p.leaves.length, p)
    has(h.text, many(nodes.length, leafWord(p)))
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
      has(h.text, `${percent(said.both, said.all)} of their ${plural(leafWord(p))}`)
      has(h.text, `: ${said.both} of ${said.all}`)
    } else has(h.text, `${said.both} of ${many(said.all, leafWord(p))}`)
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
  spread(p, s, h) {
    const m = using(p, s, 'value')
    const groups = p
      .groups()
      .map((g) => p.leaves.filter((l) => p.group(l) === g).flatMap((l) => p.value(l, m.key) ?? []))
      .map((v) => (v.length > 1 ? top(v) - least(v) : undefined))
    const known = groups.filter((v) => v !== undefined)
    if (!known.length || groups.length < 2) return
    const wide = known.filter((v) => v >= 0.36 * (m.domain[1] - m.domain[0]) - 1e-9).length
    if (!wide) return assert.match(h.text, /no \w+ has large differences|the same/i)
    const w = groupWord(p)
    has(
      h.text,
      wide < groups.length ? `${wide} of ${groups.length} ${plural(w)}` : share(wide, wide, w, plural(w)),
    )
    near(Number(/up to ([\d.]+)/.exec(h.text)[1]), top(known))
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
    if (all.length > 1) has(h.text, share(most, all.length, groupWord(p), plural(groupWord(p))))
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
    has(h.text, `${big(old)} of ${big(list.length)} `)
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
    const money = (l) => amount(p, l, m.key) ?? 0
    const own = p.domains.map((d) => [d, sum(p.leaves.filter((l) => p.domain(l) === d).map(money))])
    const total = sum(own.map((x) => x[1]))
    if (!/%/.test(h.text)) return
    const most = top(own.map((x) => x[1]))
    has(h.text, percent(most, total))
    const best = own.filter((x) => Math.abs(x[1] - most) < 1e-9).map((x) => x[0].id)
    assert.deepEqual([...h.nodes].sort(), best.sort())
  },
  relief(p, s, h) {
    const [m, tone] = [using(p, s, 'height'), using(p, s, 'color')]
    const list = p.leaves
      .map((l) => [amount(p, l, m.key), p.value(l, tone.key)])
      .filter((x) => x[0] !== undefined && x[1] !== undefined)
    const line = / below ([\d.,]+)/.exec(h.text)
    const total = sum(list.map((x) => x[0]))
    // Without a clear border, the sentence is about the ones with the lowest values.
    const order = list.map((x) => x[1]).sort((a, b) => a - b)
    const weak = list.filter((x) =>
      line ? x[1] < numbers(line[1])[0] - 1e-9 : x[1] < order[Math.floor(order.length / 2)] - 1e-9,
    )
    has(h.text, percent(sum(weak.map((x) => x[0])), total))
    assert.equal(size(h), weak.length)
    // The proof says which number of the sorted list is the border.
    const [, border, place] = /The border of the picture is ([\d.,]+).* number ([\d,]+)\./.exec(h.proof.how)
    near(numbers(border)[0], order[numbers(place)[0] - 1])
    assert.equal(numbers(place)[0], Math.floor(order.length / 2) + 1)
  },
  mobile(p, s, h) {
    const [m, weight] = [using(p, s, 'size'), using(p, s, 'weight')]
    const [load, fair] = [
      (l) => amount(p, l, m.key) ?? 0,
      (l) => Math.max(0.05, p.value(l, weight.key) ?? 0),
    ]
    const of = (d, f) => sum(p.leaves.filter((l) => p.domain(l) === d).map(f)) / sum(p.leaves.map(f))
    if (!/% .*%/.test(h.text)) return
    const all = p.domains.map((d) => [d, of(d, load), of(d, fair)])
    const [d, a, b] = all.find((x) => x[0].id === h.nodes[0])
    has(h.text, `${percent(a, 1)} of the`)
    has(h.text, `${percent(b, 1)} of the`)
    const more = all.map((x) => x[1] - x[2])
    near(a - b, a > b ? top(more) : least(more), 1e-9)
    assert.ok(d)
  },
  sealevel(p, s, h) {
    const m = using(p, s, 'value')
    const list = p.leaves.map((l) => p.value(l, m.key)).filter((v) => v !== undefined)
    if (list.length < 2) return
    const n = list.filter((v) => v > Number(s.values.level)).length
    part(h.text, n, list.length, p)
    if (n) assert.equal(size(h), n)
    has(h.text, `above ${Number(Number(s.values.level).toPrecision(6))}`)
  },
  receipt(p, s, h) {
    const m = using(p, s, 'cost')
    const items = p.items(s.support.encoding.products)
    const total = sum(p.leaves.map((l) => amount(p, l, m.key) ?? 0))
    const paid = items.map((i) =>
      sum(i.nodes.map((l) => (amount(p, l, m.key) ?? 0) / items.filter((x) => x.nodes.includes(l)).length)),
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
    const open = important.filter((l) => p.value(l, wall.key) < Number(s.values.limit))
    has(h.proof.how, `and ${big(important.length)} of ${many(p.leaves.length, leafWord(p))} have that`)
    if (!open.length) return assert.match(h.text, /no important/i)
    says(
      h.text,
      /^(In .*, )?\d+ of /.test(h.text)
        ? `${open.length} of ${important.length} important`
        : /^(In .*, )?(both|all) /i.test(h.text)
          ? share(open.length, important.length, 'important', 'important')
          : `${open.length} important`,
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
    const money = (l) => cost && amount(p, l, cost.key)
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
    has(h.text, `for ${percent(b, 1)} of the effort`)
    const others = / and (\w+) (others?|more)/.exec(h.text)
    if (others) assert.ok([word(some.length - 1), String(some.length - 1)].includes(others[1]))
  },
  autumn(p, s, h) {
    const [m, importance, lead] = ['size', 'importance', 'advantage'].map((c) => using(p, s, c))
    if (p.leaves.some((l) => l.below.length)) return
    const needed = new Map(p.leaves.map((l) => [l, 0]))
    if (s.support.encoding.links !== undefined || p.model.links?.length)
      for (const l of p.links()) needed.set(l.from, needed.get(l.from) + 1)
    const most = top([...needed.values()])
    const hold = p.leaves.flatMap((l) => {
      const parts = [importance, lead].flatMap((x) => {
        const v = x && p.value(l, x.key)
        return v === undefined ? [] : placed(x, v)
      })
      if (!parts.length) return []
      if (most) parts.push(Math.sqrt(needed.get(l) / most))
      return [[l, Math.round(100 * mean(parts))]]
    })
    const falls = hold.filter((x) => x[1] < Number(s.values.wind)).map((x) => x[0])
    const total = sum(p.leaves.map((l) => amount(p, l, m.key) ?? 0))
    const cost = sum(falls.map((l) => amount(p, l, m.key) ?? 0))
    if (!/matters? (the )?least/.test(h.text) || !falls.length || falls.length === p.leaves.length) return
    if (falls.length > 1) has(h.text, `${falls.length} `)
    if (/%/.test(h.text)) has(h.text, percent(cost, total))
    if (/ (of the |cost)/.test(h.text)) assert.equal(size(h), falls.length)
  },
  balance(p, s, h) {
    const m = using(p, s, 'size')
    const list = p.leaves
      .map((l) => amount(p, l, m.key))
      .filter((v) => v > 0)
      .sort((a, b) => b - a)
    const total = sum(list)
    const n = size(h)
    const own = sum(list.slice(0, n)) / total
    if (n > 1) has(h.text, `${big(n)} of `)
    if (/ almost half /.test(h.text)) assert.ok(own >= 0.485 && own < 0.5, own)
    else if (/ half /.test(h.text)) assert.ok(own >= 0.5 - 1e-9 && own < 0.515, own)
    else has(h.text, percent(own, 1))
    assert.equal(h.nodes.length <= n, true)
  },
}

/** All pictures of a model that have their data, and their headlines. Returns the number of first headlines tested. */
function check(model, name, options = {}, atlas = new Atlas(model), ids = mine) {
  let tested = 0
  for (const id of ids) {
    // A view that cannot draw a model is a fault of the view. tests/answer-deck.test.mjs looks at that.
    let scene
    try {
      scene = picture(atlas, id, options)
    } catch (e) {
      if (e instanceof RangeError) continue
      throw e
    }
    if (!scene) continue
    const list = headlines(scene)
    const where = `${name} ${id} ${JSON.stringify(options)}`
    sound(atlas, scene, list, where)
    if (!list.length) continue
    // The sentence counts the last level, unless it names the level that it counts.
    const [{ text }] = list
    const up = atlas.full.find(options.focus)?.depth ?? 0
    const level =
      Number(/\bat level (\d)/.exec(text)?.[1]) ||
      (/ subgroups?\b/.test(text) && !groupsOnly.has(id)
        ? up + 2
        : / of \d+ groups take /.test(text)
          ? 2
          : undefined)
    const shown =
      atlas.full.levels.length > 3 && countsShown.has(id)
        ? top(scene.atlas.leaves.map((l) => atlas.full.find(l.id).depth))
        : undefined
    const plain = new Plain(model, { focus: options.focus, level: level ?? shown })
    try {
      first[id](plain, scene, list[0])
      tested++
    } catch (e) {
      if (e.constructor.name === 'Unknown') continue
      e.message = `${where}: "${text}"\n${e.message}`
      throw e
    }
  }
  return tested
}
/** The views that compare the groups by all that is in them. */
const groupsOnly = new Set(['spread', 'garden'])
/** The views whose first sentence is about the level of the picture. */
const countsShown = new Set([
  'map',
  'constellations',
  'garden',
  'ladders',
  'mobile',
  'fortress',
  'orchard',
  'autumn',
  'balance',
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
        const scene = picture(atlas, id, { focus: d.id })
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

test('a large model: each sentence counts the last level, or names the one that it counts', () => {
  const model = read('universal-bank')
  const atlas = new Atlas(model)
  assert.ok(check(model, 'universal-bank', {}, atlas) >= 18)
  for (const id of ['2', '5', '11']) check(model, 'universal-bank', { focus: id }, atlas)
  for (const id of mine) {
    const scene = picture(atlas, id)
    for (const h of scene ? headlines(scene) : []) assert.ok(!/^At level/.test(h.text), h.text)
  }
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
test('random models: the numbers are true, and the sentences are correct', () => {
  const start = Number(process.env.FIRST ?? 1)
  for (let seed = start; seed < start + Number(process.env.MODELS ?? 100); seed++) {
    const model = randomModel(seed)
    check(model, 'random ' + seed)
    if (seed % 5 === 0) for (const d of model.roots) check(model, 'random ' + seed, { focus: d.id })
  }
})
