import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as rules from '../site/play/times-rules.js'

// The Capability Times makes sentences for models that nobody has checked. So this test reads each sentence of each story
// again: it must match one of the forms below, and each form calculates its claim a second time from the model.
// A sentence without a form fails the test.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const samples = {
  bank: load('retail-bank.json'),
  hospital: load('city-hospital.json'),
  airline: load('airline.tsv'),
}
const table = (rows) => createAtlas(fromTable(parseTable(rows.join('\n'))))
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

// ---- A second reading of the model ----

const zero = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** The number that a word or some digits mean. */
const N = (s) => {
  const w = s.toLowerCase()
  return w === 'none' ? 0 : zero.includes(w) ? zero.indexOf(w) : Number(w.replaceAll(',', ''))
}
const close = (a, b, digits) => Math.abs(a - b) <= 0.5 * 10 ** -digits + 1e-9
const add = (list, f) => list.reduce((s, x) => s + f(x), 0)
const avg = (list, f) => add(list, f) / list.length
const known = (v) => typeof v === 'number' && Number.isFinite(v)
const monthNames =
  'January February March April May June July August September October November December'.split(' ')
const monthNo = (s) => {
  const [m, y] = s.split(' ')
  return Number(y) * 12 + monthNames.indexOf(m)
}
const isoNo = (s) =>
  /^\d{4}-\d{2}/.test(s ?? '') ? Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1 : undefined

/** The facts of a model, calculated apart from the page. */
function facts(atlas, now) {
  const role = (r, type = 'number') =>
    [...atlas.measures.values()].find((m) => m.role === r && m.type === type)
  const read = (r) => {
    const m = role(r)
    return (l) => (m && known(l.data[m.id]) ? l.data[m.id] : undefined)
  }
  const L = atlas.leaves,
    F = { atlas, L, now, role }
  Object.assign(F, {
    M: read('maturity'),
    T: read('target'),
    I: read('importance'),
    C: read('cost'),
    A: read('advantage'),
    H: read('people'),
  })
  const has = (f) => L.filter((l) => f(l) !== undefined)
  F.has = has
  F.gap = (l) =>
    F.M(l) === undefined || F.T(l) === undefined ? undefined : Number((F.T(l) - F.M(l)).toFixed(6))
  const [lo, hi] = [
    Math.min(role('maturity')?.domain[0] ?? 1, role('target')?.domain[0] ?? 9e9),
    Math.max(role('maturity')?.domain[1] ?? 5, role('target')?.domain[1] ?? 0),
  ]
  F.per = hi === 5 ? 1 : 4 / (hi - lo)
  F.top = hi
  F.wt = (l) => {
    const m = role('importance')
    return m && F.I(l) !== undefined
      ? 1 + (4 * (F.I(l) - m.domain[0])) / (m.domain[1] - m.domain[0])
      : undefined
  }
  const set = (r) =>
    [...atlas.sets.values()].find((s) => s.role === r && s.items.some((i) => i.nodes.length))
  const items = (r) => set(r)?.items.filter((i) => i.nodes.length) ?? []
  F.products = items('products')
  F.journeys = items('journeys')
  F.units = items('units')
  F.systems = items('systems')
  F.all = items('programmes')
  F.from = (p) => isoNo(p.data.start)
  F.to = (p) => isoNo(p.data.end)
  F.plans = F.all.filter((p) => !(F.to(p) < now))
  F.timed = F.plans.filter((p) => F.from(p) !== undefined && F.to(p) !== undefined && F.to(p) >= F.from(p))
  F.state = (s) =>
    ({ ageing: 1, ended: 2, 'end-of-support': 2, 'end of support': 2, end: 2, retire: 2, none: 3 })[
      (s.state ?? '').toLowerCase()
    ] ?? 0
  // The hours until a stop reaches each other capability: repeat all links until nothing changes.
  const timed = atlas.links.some((k) => known(k.delay)),
    seen = new Map()
  F.timedLinks = timed
  F.reach = (l) => {
    if (seen.has(l)) return seen.get(l)
    const t = new Map([[l, 0]])
    for (let again = true; again; ) {
      again = false
      for (const k of atlas.links) {
        if (!t.has(k.from)) continue
        const x = t.get(k.from) + (timed ? (k.delay ?? 24) : 0)
        if (x <= 24 + 1e-9 && !(t.get(k.to) <= x + 1e-9)) {
          t.set(k.to, x)
          again = true
        }
      }
    }
    t.delete(l)
    seen.set(l, t)
    return t
  }
  F.out = (l) => atlas.links.filter((k) => k.from === l)
  F.in = (l) => atlas.links.filter((k) => k.to === l)
  F.on = (list, l) => list.filter((x) => x.nodes.includes(l))
  F.touch = (item, g) => item.nodes.some((n) => g.leaves.includes(n))
  F.checked = (l) => isoNo(l.data[role('assessed', 'date')?.id])
  const load = [...atlas.measures.values()].find((m) => m.role === 'load' && m.type === 'series')
  F.load = load && {
    m: load,
    limit: load.limit ?? 100,
    rows: atlas.groups.map((g) => ({ g, v: atlas.value(load, g) })).filter((x) => x.v),
  }
  F.peak = (g, month) => {
    const v = F.load.rows.find((x) => x.g === g)?.v
    const k = month % 12,
      n = v.length
    return Math.max(...v.filter((_, i) => Math.floor(((i + 0.5) * 12) / n) === k))
  }
  // Circles: a capability that its own stop comes back to, along any number of links.
  F.circle = (l) => {
    const s = new Set(F.out(l).map((k) => k.to))
    for (const x of s) for (const k of F.out(x)) s.add(k.to)
    return s.has(l)
  }
  return F
}

/** A text with its marks as «type:id», so that a name in it is exact. */
const exact = (text) =>
  rules
    .parts(text)
    .map((p) => (typeof p === 'string' ? p : `«${p.type}:${p.id}»`))
    .join('')
const sentences = (text) => text.split(/(?<=[.?]) (?=[A-Z0-9«‘€$£])/)
const patterns = new Map(),
  pattern = (form) => patterns.get(form) ?? patterns.set(form, new RegExp(form, 'u')).get(form)
const $ = '«\\w:([^»]+)»'

/** The list in a sentence as items: marks, names, and “three more”. */
function listOf(text) {
  const marks = [...text.matchAll(/«(\w):([^»]+)»/g)].map((m) => m[2]),
    more = /(?:and|,) (\w[\w,]*) more$/.exec(text)
  return { marks, count: marks.length + (more ? N(more[1]) : 0), more: more ? N(more[1]) : 0 }
}
const names = (list, most = 5) => {
  const a =
    list.length <= most + 1
      ? list
      : [...list.slice(0, most), `${zero[list.length - most] ?? list.length - most} more`]
  return a.length < 2
    ? a.join('')
    : a.slice(0, -1).join(', ') + (a.some((s) => s.includes(' and ')) ? ', and ' : ' and ') + a.at(-1)
}

/** Words that a reader must never see, and wrong grammar for one and for many. */
const broken =
  /undefined|NaN|Infinity|null|\[object|\bone (?:capabilities|others|steps|links|months|hours|levels|points|programmes|groups|domains) |  | \.|\.\.|\bNo \w+ are\b|\b(?:two|three|four|five|\d\d) (?:capability|group|domain|link|programme|level|month)\b/

/** Reads the stories of one paper. Returns how many sentences it checked. */
function audit(atlas, { now, place = 'organisation' } = {}) {
  const c = rules.newsroom(atlas, { place, month: now }),
    F = facts(atlas, c.now),
    { L } = F,
    D = atlas.domains,
    G = atlas.groups.filter((g) => !g.implicit || atlas.groups.every((x) => x.implicit))
  // On a scale from 1 to 5 the paper prints two decimals, and on a wider scale one.
  const near = (a, b, digits = 1) => close(a, b, digits === 2 && F.top !== 5 ? 1 : digits)
  const leaf = (id) => {
    const l = atlas.find(id)
    assert.ok(l, 'no capability ' + id)
    return l
  }
  const item = (id) => [...F.all, ...F.systems].find((x) => x.id === id)
  const same = (text, list, most) => {
    const { marks, count, more } = listOf(text),
      ids = new Set(list.map((x) => x.id))
    return (
      count === list.length &&
      new Set(marks).size === marks.length &&
      marks.every((id) => ids.has(id)) &&
      (more > 0 ? marks.length >= Math.min(3, most ?? 3) : true)
    )
  }
  const money = (s) => Number(s.replace(/[€,]/g, '').replace(/m| million.*$/g, ''))
  const cash = '([€\\d.,]+(?: million| kDKK)?m?)',
    yr = '(?: a year)?'
  const at = '(?:level )?([\\d.]+)(?: per cent| of \\d+)?'
  const wide = (l) => F.reach(l).size,
    B = L.filter((l) => F.gap(l) !== undefined),
    paid = F.has(F.C)
  const far = (s) => {
    // “two and a half levels”, “23 points”
    if (s === 'half a level') return 0.5
    const m = /^(\w+) and a half levels$/.exec(s)
    return m ? N(m[1]) + 0.5 : N(/^([\w.,]+) (?:levels?|points?)$/.exec(s)?.[1] ?? 'x')
  }
  const goal = '[a-z]+',
    FAR = '(half a level|\\w+ and a half levels|[\\w.,]+ (?:levels?|points?))'
  const part = (s, n, m) => {
    // “all five products”, “both products”, “none of the five products”
    const w = /^(all|both|the only one|none|\w+)(?: of the)?(?: (\w+))? /i.exec(s + ' ')
    const first = w[1].toLowerCase()
    if (first === 'both') return n === 2 && m === 2
    if (first === 'the only one') return n === 1 && m === 1
    if (first === 'all') return n === m && N(w[2]) === m
    return N(first) === n && N(/of the (\w+)/.exec(s)[1]) === m
  }
  const share = (s, x) =>
    s === 'less than 1'
      ? x > 0 && x < 0.005
      : s === 'more than 99'
        ? x < 1 && x >= 0.995
        : near(Number(s), x * 100, 0)
  const hours = (s) =>
    s === 'at once' ? 0 : /minute/.test(s) ? N(s.split(' ')[1]) / 60 : N(s.split(' ')[1])
  const G1 = (id) => G.find((g) => g.id === id)
  const missingOf = {
    gap: () => L.filter((l) => F.gap(l) === undefined || (F.has(F.I).length && F.I(l) === undefined)),
    low: () => L.filter((l) => F.M(l) === undefined),
    good: () => L.filter((l) => F.gap(l) === undefined),
    old: () => L.filter((l) => F.checked(l) === undefined),
    base: () => L.filter((l) => F.M(l) === undefined),
    money: () => L.filter((l) => F.C(l) === undefined),
    odd: () => L.filter((l) => F.C(l) === undefined || F.I(l) === undefined),
  }
  missingOf.above = missingOf.good

  const kinds = {
    gap(s) {
      const out = new Set(missingOf.gap()),
        l = leaf(s.subject),
        all = L.filter((x) => !out.has(x)),
        heavy = (x) => F.gap(x) * (F.wt(x) ?? 1)
      const first = all.every((x) => heavy(x) <= heavy(l) + 1e-6),
        ties = all.filter((x) => x !== l && Math.abs(heavy(x) - heavy(l)) < 1e-6)
      return [
        [
          `^(.+) is ${FAR} below its ${goal}$`,
          (m) => m[1] === l.short && first && near(far(m[2]), F.gap(l), 2),
        ],
        [
          `^${cash}${yr} buys ${at} in (.+)$`,
          (m) => m[3] === l.short && first && near(money(m[1]), F.C(l)) && near(Number(m[2]), F.M(l), 2),
        ],
        [
          `^The \\w+ gives it importance ([\\d.]+) of (\\d+)\\.$`,
          (m) => near(Number(m[1]), F.I(l), 2) && Number(m[2]) === F.role('importance').domain[1],
        ],
        [
          `^(\\w+) of (\\w+) capabilities costs? more\\.$`,
          (m) => N(m[1]) === paid.filter((x) => F.C(x) > F.C(l)).length && N(m[2]) === paid.length,
        ],
        ['^No capability costs more\\.$', () => paid.every((x) => F.C(x) <= F.C(l))],
        [
          `^(\\w+) capabilit(?:y is|ies are) below the ${goal}\\.$`,
          (m) => N(m[1]) === all.filter((x) => F.gap(x) > 0).length,
        ],
        [
          `^${$} is at ${at}, and its ${goal} is ([\\d.]+)\\.$`,
          (m) => m[1] === l.id && near(Number(m[2]), F.M(l), 2) && near(Number(m[3]), F.T(l), 2),
        ],
        [
          '^(?:When the gap is weighed by importance, no|No) other capability is as far behind\\.$',
          () => first && !ties.length,
        ],
        [
          '^(?:When the gap is weighed by importance, )?(.+) (is|are) as far behind\\.$',
          (m) => ties.length && same(m[1], ties) && (m[2] === 'is') === (ties.length === 1),
        ],
        [
          `^(.+?) needs? it: (.+)\\.$`,
          (m) => {
            const on = F.on(F.products, l)
            return part(m[1], on.length, F.products.length) && m[2] === names(on.map((p) => p.name))
          },
        ],
        [
          '^(None of the .+) needs it directly\\.$',
          (m) => part(m[1], 0, F.products.length) && !F.on(F.products, l).length,
        ],
        ['^(\\w+) [\\w ]+? covers? it\\.$', (m) => N(m[1]) === F.on(F.plans, l).length],
        [
          `^(The first|That) is ${$}, which (starts|starts now,|started) in (\\w+ \\d+) and ends in (\\w+ \\d+)\\.$`,
          (m) => {
            const p = item(m[2]),
              on = F.on(F.plans, l)
            return (
              on.includes(p) &&
              on.every((x) => !(F.from(x) < F.from(p))) &&
              (m[1] === 'That') === (on.length === 1) &&
              F.from(p) === monthNo(m[4]) &&
              F.to(p) === monthNo(m[5]) &&
              Math.sign(F.from(p) - F.now) === { starts: 1, 'starts now,': 0, started: -1 }[m[3]]
            )
          },
        ],
        ['^(?:That is|They are) (.+)\\.$', (m) => same(m[1], F.on(F.plans, l))],
      ]
    },
    low(s) {
      const all = F.has(F.M),
        least = Math.min(...all.map(F.M)),
        l = leaf(s.subject),
        low = all.filter((x) => F.M(x) === least),
        best = all.filter((x) => F.M(x) === Math.max(...all.map(F.M))),
        fed = F.out(l).map((k) => k.to)
      return [
        [
          `^(.+) is at the bottom of the table, at ${at}$`,
          (m) => low.length === 1 && low[0].short === m[1] && near(Number(m[2]), least, 2),
        ],
        [
          `^(\\w+) capabilities share the last place, at ${at}$`,
          (m) => N(m[1]) === low.length && near(Number(m[2]), least, 2),
        ],
        ['^The average is ([\\d.]+)\\.$', (m) => near(Number(m[1]), avg(all, F.M), 2)],
        [
          `^(.+) is at the top, at ${at}\\.$`,
          (m) => best.length === 1 && best[0].short === m[1] && near(Number(m[2]), F.M(best[0]), 2),
        ],
        [
          `^(\\w+) capabilities are at the top, at ${at}\\.$`,
          (m) => best.length === N(m[1]) && near(Number(m[2]), F.M(best[0]), 2),
        ],
        [`^No other capability is as low as ${$}\\.$`, (m) => m[1] === l.id && low.length === 1],
        ['^They are (.+)\\.$', (m) => same(m[1], low)],
        [`^No other capability needs ${$} directly\\.$`, (m) => m[1] === l.id && !fed.length],
        [
          `^(\\w+) capabilit\\w+ needs? ${$} directly: (.+)\\.$`,
          (m) => N(m[1]) === fed.length && m[2] === l.id && same(m[3], fed),
        ],
      ]
    },
    good() {
      const done = B.filter((l) => F.gap(l) <= 0),
        high = Math.max(...B.map(F.I).filter(known)),
        key = B.filter((l) => F.I(l) === high)
      return [
        ['^Good news: (.+) is as good as it must be$', (m) => done.length === 1 && done[0].short === m[1]],
        ['^Good news: (\\w+) capabilities are as good as they must be$', (m) => N(m[1]) === done.length],
        [`^That is every capability with a ${goal}\\.$`, () => done.length === B.length],
        [
          `^That is (.+) per cent of the (\\w+) capabilities with a ${goal}\\.$`,
          (m) => share(m[1], done.length / B.length) && N(m[2]) === B.length,
        ],
        [
          `^${$} is at ${at}, and its ${goal} is ([\\d.]+)\\.$`,
          (m) =>
            done.length === 1 &&
            m[1] === done[0].id &&
            near(Number(m[2]), F.M(done[0]), 2) &&
            near(Number(m[3]), F.T(done[0]), 2),
        ],
        [`^They have reached their ${goal}: (.+)\\.$`, (m) => same(m[1], done)],
        [
          '^(.+) with the highest importance (?:is|are) among them\\.$',
          (m) => {
            const n = key.filter((l) => done.includes(l)).length
            return /^No /.test(m[1]) ? n === 0 : part(m[1], n, key.length)
          },
        ],
      ]
    },
    above(s) {
      const over = B.filter((l) => F.gap(l) < 0),
        l = leaf(s.subject),
        rich = F.C(l),
        high = Math.max(...L.map(F.I).filter(known)),
        key = L.filter((x) => F.I(x) === high && F.C(x) !== undefined),
        less = key.filter((x) => F.C(x) < rich)
      return [
        [
          `^(.+) (?:is|are) better than (it|they) must be(?:, for ${cash}${yr})?$`,
          (m) =>
            (over.length === 1
              ? m[1] === over[0].short && m[2] === 'it'
              : N(m[1].split(' ')[0]) === over.length) &&
            (!m[3] || (over.every((x) => F.C(x) !== undefined) && near(money(m[3]), add(over, F.C)))),
        ],
        [
          `^At the same time, (\\w+) of (\\w+) capabilities (?:is|are) below (?:its|their) ${goal}\\.$`,
          (m) => N(m[1]) === B.filter((x) => F.gap(x) > 0).length && N(m[2]) === B.length,
        ],
        [`^No capability is below its ${goal}\\.$`, () => B.every((x) => F.gap(x) <= 0)],
        [
          `^${$} is at ${at}, and its ${goal} is ([\\d.]+)\\.$`,
          (m) =>
            m[1] === l.id && F.gap(l) < 0 && near(Number(m[2]), F.M(l), 2) && near(Number(m[3]), F.T(l), 2),
        ],
        [
          '^The \\w+ gives it importance ([\\d.]+) of (\\d+)\\.$',
          (m) => near(Number(m[1]), F.I(l), 2) && Number(m[2]) === F.role('importance').domain[1],
        ],
        [
          `^(.+) (?:is|are) above (?:its|their) ${goal} too\\.$`,
          (m) =>
            same(
              m[1],
              over.filter((x) => x !== l),
            ),
        ],
        [`^${$} costs ${cash}${yr}\\.$`, (m) => m[1] === l.id && near(money(m[2]), rich)],
        [
          '^That is more than (.+) with the highest importance costs?, each on its own\\.$',
          (m) => part(m[1], less.length, key.length),
        ],
        [`^One of those is ${$}\\.$`, (m) => less.includes(leaf(m[1]))],
        [
          `^It costs ${cash}${yr} and is ${FAR} below its ${goal}\\.$`,
          (m) => less.some((x) => near(money(m[1]), F.C(x)) && near(far(m[2]), F.gap(x), 2)),
        ],
      ]
    },
    partner() {
      const p = F.role('partner'),
        row = G.filter((g) => g.leaves.every((l) => F.M(l) !== undefined) && known(atlas.value(p, g))).map(
          (g) => ({ g, own: avg(g.leaves, F.M), other: atlas.value(p, g) }),
        ),
        ahead = row.filter((x) => x.other - x.own > 1e-6),
        most = Math.max(...ahead.map((x) => x.other - x.own))
      const said = [...atlas.measures.values()].find((m) => m.role === 'decision'),
        of = (v) => ahead.filter((x) => (atlas.value(said, x.g) ?? 'open') === v).map((x) => x.g)
      return [
        [
          '^The [\\w ]+ is stronger in (\\w+) of (\\w+) \\w+$',
          (m) => N(m[1]) === ahead.length && N(m[2]) === row.length,
        ],
        [
          '^The [\\w ]+ is stronger in (all .+|both \\w+|the only one .+)$',
          (m) => ahead.length === row.length && part(m[1], row.length, row.length),
        ],
        [
          '^For (\\w+) of them, the \\w+ has not decided whose way to use\\.$',
          (m) => N(m[1]) === of('open').length,
        ],
        [
          '^The \\w+ has a decision for (it|each of them)\\.$',
          (m) => !of('open').length && (m[1] === 'it') === (ahead.length === 1),
        ],
        [
          '^The widest difference is ([\\d.]+), in (.+)\\.$',
          (m) =>
            near(Number(m[1]), most, 2) &&
            ahead.some((x) => x.g.short === m[2] && x.other - x.own > most - 1e-6),
        ],
        [
          `^The widest difference is in ${$}: ([\\d.]+) for the [\\w ]+ and ([\\d.]+) for the \\w+\\.$`,
          (m) => {
            const x = ahead.find((y) => y.g.id === m[1])
            return (
              x.other - x.own > most - 1e-6 &&
              near(Number(m[2]), x.other, 2) &&
              near(Number(m[3]), x.own, 2)
            )
          },
        ],
        ['^The open decisions? (?:is|are) (.+)\\.$', (m) => same(m[1], of('open'))],
        [
          '^In (.+), the \\w+ keeps its own way, although the [\\w ]+ is stronger\\.$',
          (m) => same(m[1], of('ours')),
        ],
      ]
    },
    lead(s) {
      const all = F.has(F.A),
        best = Math.max(...all.map(F.A)),
        top = all.filter((l) => F.A(l) === best),
        l = leaf(s.subject),
        into = F.in(l),
        rest = all.filter((x) => F.A(x) < best)
      return [
        [
          '^(.+) (?:has|share) the largest [\\w ]+: ([\\d.]+)(?: points)?$',
          (m) => m[1] === names(top.map((x) => x.short)) && near(Number(m[2]), best),
        ],
        ['^No other capability supplies (.+)\\.$', () => !into.length],
        [
          '^(.+) feels a stop of (.+) (at once|after .+)\\.$',
          (m) => {
            const d = Math.min(...into.map((k) => k.delay).filter(known))
            return near(hours(m[3]), d, 1) && into.some((k) => k.delay === d && k.from.short === m[2])
          },
        ],
        [
          `^${$} is at ${at}(?:, ${FAR} below its ${goal}| and has reached its ${goal})?\\.$`,
          (m, t) =>
            m[1] === l.id &&
            near(Number(m[2]), F.M(l), 2) &&
            (m[3]
              ? near(far(m[3]), F.gap(l), 2)
              : /reached/.test(t)
                ? F.gap(l) <= 0
                : F.gap(l) === undefined),
        ],
        [
          '^(\\w+) capabilit\\w+ suppl(?:y|ies) it directly: (.+)\\.$',
          (m) =>
            N(m[1]) === into.length &&
            same(
              m[2],
              into.map((k) => k.from),
            ),
        ],
        ['^(\\w+) capabilit\\w+ suppl(?:y|ies) (.+)\\.$', (m) => N(m[1]) === into.length],
        [
          `^Next is ${$}, with ([\\d.]+)(?: points)?\\.$`,
          (m) => F.A(leaf(m[1])) === Math.max(...rest.map(F.A)) && near(Number(m[2]), F.A(leaf(m[1]))),
        ],
        [
          '^(\\w+) [\\w ]+? covers? (.+)\\.$',
          (m) => N(m[1]) === F.on(F.plans, l).length && m[2] === l.short,
        ],
      ]
    },
    share(s) {
      const l = leaf(s.subject),
        n = (x) => F.on(F.units, x).length,
        level = (k) => F.has(F.M).filter((x) => n(x) === k)
      return [
        [
          `^(\\w+) [\\w ]+ share (.+), and it is at ${at}$`,
          (m) => N(m[1]) === n(l) && m[2] === l.short && near(Number(m[3]), F.M(l), 2),
        ],
        [
          '^The \\w+ has (\\w+) capabilit\\w+ at a lower level\\.$',
          (m) => N(m[1]) === F.has(F.M).filter((x) => F.M(x) < F.M(l)).length,
        ],
        [
          '^No capability in the \\w+ is at a lower level\\.$',
          () => F.has(F.M).every((x) => F.M(x) >= F.M(l)),
        ],
        [
          `^(.+) (both|all) have a part in ${$}\\.$`,
          (m) =>
            m[1] ===
              names(
                F.on(F.units, l).map((u) => u.name),
                7,
              ) &&
            m[3] === l.id &&
            (m[2] === 'both') === (n(l) === 2),
        ],
        [`^Its ${goal} is ([\\d.]+)\\.$`, (m) => near(Number(m[1]), F.T(l), 2)],
        [
          '^It supplies (.+)\\.$',
          (m) =>
            same(
              m[1],
              F.out(l).map((k) => k.to),
            ),
        ],
        [
          '^Capabilities with (\\w+) [\\w ]+ have an average of ([\\d.]+)\\.$',
          (m) => N(m[1]) === n(l) && near(Number(m[2]), avg(level(n(l)), F.M), 2),
        ],
        ['^Those with one [\\w ]+ have ([\\d.]+)\\.$', (m) => near(Number(m[1]), avg(level(1), F.M), 2)],
      ]
    },
    ripple(s) {
      const l = leaf(s.subject),
        hit = F.reach(l),
        n = hit.size,
        others = L.filter((x) => x !== l),
        next = Math.max(...others.map(wide)),
        soon = Math.min(...hit.values())
      const who = (t) =>
        /^(\w+) others?$/.test(t)
          ? N(t.split(' ')[0]) === n
          : /^all (\w+) others$/.test(t)
            ? n === others.length && N(t.split(' ')[1]) === n
            : t === 'both others' && n === 2 && others.length === 2
      return [
        [
          '^When (.+) stops, (.+) feel it (within a day|sooner or later)$',
          (m) => m[1] === l.short && who(m[2]) && next <= n && (m[3] === 'within a day') === F.timedLinks,
        ],
        [
          `^It is at ${at}(?:, ${FAR} below its ${goal}| and has reached its ${goal})?\\.$`,
          (m, t) =>
            near(Number(m[1]), F.M(l), 2) &&
            (m[2]
              ? near(far(m[2]), F.gap(l), 2)
              : /reached/.test(t)
                ? F.gap(l) <= 0
                : F.gap(l) === undefined),
        ],
        ['^That is (.+) per cent of the other capabilities\\.$', (m) => share(m[1], n / others.length)],
        [
          `^If ${$} stops, (.+) feels? it first, (at once|after .+)\\.$`,
          (m) =>
            m[1] === l.id &&
            same(
              m[2],
              [...hit.keys()].filter((x) => Math.abs(hit.get(x) - soon) < 1e-6),
            ) &&
            near(hours(m[3]), soon),
        ],
        ['^After 24 hours, the stop has reached (.+)\\.$', (m) => who(m[1])],
        [`^A stop of ${$} moves along the links to (.+)\\.$`, (m) => m[1] === l.id && who(m[2])],
        ['^The model gives no delays, so the paper cannot say how fast\\.$', () => !F.timedLinks],
        [`^A stop of ${$} would reach the same number\\.$`, (m) => wide(leaf(m[1])) === n],
        [`^Next is ${$}\\.$`, (m) => wide(leaf(m[1])) === next],
        ['^Its stop would reach (\\w+)\\.$', (m) => N(m[1]) === next],
        ['^No other stop would reach anybody\\.$', () => next === 0],
        [
          '^(.+) needs? (?:at least one|any) of the capabilities in its way\\.$',
          (m) =>
            part(
              m[1],
              F.products.filter((p) => p.nodes.some((x) => x === l || hit.has(x))).length,
              F.products.length,
            ),
        ],
        [`^(.+) costs ${cash}${yr}\\.$`, (m) => m[1] === l.short && near(money(m[2]), F.C(l))],
      ]
    },
    hub(s) {
      const l = leaf(s.subject),
        n = F.out(l).length,
        most = Math.max(...L.map((x) => F.out(x).length)),
        top = L.filter((x) => x !== l && F.out(x).length === n)
      return [
        ['^Everybody needs (.+)$', (m) => m[1] === l.short && n === L.length - 1],
        ['^(\\w+) capabilities need (.+)$', (m) => N(m[1]) === n && m[2] === l.short && n === most],
        ['^(.+) (?:has|have) the same number\\.$', (m) => m[1] === names(top.map((x) => x.short))],
        ['^No other capability is needed by so many\\.$', () => n === most && !top.length],
        [
          `^They get something from ${$} directly: (.+)\\.$`,
          (m) =>
            m[1] === l.id &&
            same(
              m[2],
              F.out(l).map((k) => k.to),
            ),
        ],
        [
          `^${$} needs (\\w+) capabilit\\w+ itself: (.+)\\.$`,
          (m) =>
            m[1] === l.id &&
            N(m[2]) === F.in(l).length &&
            same(
              m[3],
              F.in(l).map((k) => k.from),
            ),
        ],
        [`^${$} needs no other capability itself\\.$`, () => !F.in(l).length],
        [
          '^At the other end, (\\w+) capabilit\\w+ suppl(?:y|ies) nobody in the model\\.$',
          (m) => N(m[1]) === L.filter((x) => !F.out(x).length).length,
        ],
      ]
    },
    loop(s) {
      const ring = s.nodes,
        k = ring.length,
        needs = (a, b) => atlas.links.some((x) => x.from === b && x.to === a),
        round = ring.every((x, i) => needs(x, ring[(i + 1) % k]))
      const pairs = L.flatMap((a, i) => L.slice(i + 1).filter((b) => needs(a, b) && needs(b, a))).length,
        inside = L.filter(F.circle).length
      return [
        [
          '^(.+) needs (.+), which needs (.+)$',
          (m) => k === 2 && round && m[1] === ring[0].short && m[2] === ring[1].short && m[3] === m[1],
        ],
        [
          '^(.+ needs .+)$',
          (m) =>
            k > 2 &&
            pairs === 0 &&
            round &&
            m[1] === [...ring, ring[0]].map((x) => x.short).join(' needs '),
        ],
        [
          '^When (both|all (\\w+)) stop, one of them must start without its supplier\\.$',
          (m) => (m[1] === 'both' ? k === 2 : N(m[2]) === k),
        ],
        [
          '^(«c:.+ gets something from .+)\\.$',
          (m) => {
            const e = m[1].split(/, and (?=«)/).map((x) => listOf(x).marks)
            return e.length === k && e.every(([a, b]) => needs(leaf(a), leaf(b)))
          },
        ],
        [
          '^In all, (\\w+) of the (\\w+) capabilities are in a circle: they need themselves through others\\.$',
          (m) => N(m[1]) === inside && N(m[2]) === L.length,
        ],
        ['^No other capability is in a circle\\.$', () => inside === k],
        ['^(\\w+) pairs need each other directly\\.$', (m) => N(m[1]) === pairs],
      ]
    },
    base(s) {
      const [strong, weak] = s.nodes,
        all = atlas.links.filter((k) => F.M(k.from) !== undefined && F.M(k.to) !== undefined),
        d = (k) => F.M(k.to) - F.M(k.from),
        k = all.find((x) => x.from === weak && x.to === strong),
        most = Math.max(...all.map(d)),
        ties = all.filter((x) => Math.abs(d(x) - most) < 1e-6).length
      return [
        [
          `^(.+), at ${at}, stands on (.+), at ${at}$`,
          (m) =>
            m[1] === strong.short &&
            m[3] === weak.short &&
            near(Number(m[2]), F.M(strong), 2) &&
            near(Number(m[4]), F.M(weak), 2) &&
            d(k) > most - 1e-6,
        ],
        [
          '^If (.+) stops, (.+) feels it (at once|after .+)\\.$',
          (m) => m[1] === weak.short && m[2] === strong.short && near(hours(m[3]), k.delay),
        ],
        [
          '^(.+) supplies (.+)\\.$',
          (m) => m[1] === weak.short && m[2] === strong.short && k.delay === undefined,
        ],
        [
          `^The difference between ${$} and its supplier ${$} is ${FAR}\\.$`,
          (m) => m[1] === strong.id && m[2] === weak.id && near(far(m[3]), most, 2),
        ],
        ['^No other direct link has a wider difference\\.$', () => ties === 1 && d(k) > most - 1e-6],
        ['^(\\w+) other direct links? ha(?:s|ve) the same difference\\.$', (m) => N(m[1]) === ties - 1],
        [
          '^Of the (\\w+) links in this story, (\\w+) go(?:es)? from a capability to a stronger one\\.$',
          (m) => N(m[1]) === all.length && N(m[2]) === all.filter((x) => d(x) > 1e-9).length,
        ],
        [
          `^${$} is ${FAR} below its own ${goal}\\.$`,
          (m) => m[1] === weak.id && near(far(m[2]), F.gap(weak), 2),
        ],
        [`^${$} has reached its own ${goal}\\.$`, (m) => m[1] === weak.id && F.gap(weak) <= 0],
      ]
    },
    lever(s) {
      const l = leaf(s.subject),
        whole = add(paid, F.C),
        after = (x) => [...F.reach(x).keys()].filter((y) => F.C(y) !== undefined),
        held = (x) => add(after(x), F.C),
        n = after(l).length
      const list = paid.filter((x) => F.C(x) > 0 && wide(x) > 2 && held(x) >= whole / 10 - 1e-6),
        best = list.every((x) => held(x) / F.C(x) <= held(l) / F.C(l) + 1e-6)
      return [
        [
          `^${cash} of (.+) holds up ${cash} of other work$`,
          (m) => m[2] === l.short && best && near(money(m[1]), F.C(l)) && near(money(m[3]), held(l)),
        ],
        [
          `^Work that costs ${cash} stands on (.+), which costs ${cash}$`,
          (m) => m[2] === l.short && best && near(money(m[1]), held(l)) && near(money(m[3]), F.C(l)),
        ],
        [
          '^If it stops, (\\w+) capabilit\\w+ feels? it( within a day|, directly or through others)\\.$',
          (m) => N(m[1]) === n && / day/.test(m[2]) === F.timedLinks,
        ],
        [`^${$} costs ${cash}${yr}\\.$`, (m) => m[1] === l.id && near(money(m[2]), F.C(l))],
        [
          `^The (\\w+) capabilit\\w+ that would feel its stop cost ${cash} together\\.$`,
          (m) => N(m[1]) === n && near(money(m[2]), held(l)),
        ],
        ['^That is (.+) per cent of all the cost\\.$', (m) => share(m[1], held(l) / whole)],
        [
          '^The paper looked at (\\w+) capabilities that a tenth of the cost or more depends on\\.$',
          (m) => N(m[1]) === list.length,
        ],
        ['^None of the others has more behind it for its own cost\\.$', () => best],
        [
          `^It is at ${at}(?:, ${FAR} below its ${goal})?\\.$`,
          (m) => near(Number(m[1]), F.M(l), 2) && (m[2] ? near(far(m[2]), F.gap(l), 2) : !(F.gap(l) > 0)),
        ],
      ]
    },
    risk() {
      const m0 = [...atlas.measures.values()].find((m) => m.role === 'risk'),
        list = L.filter((l) => /^high$/i.test(String(l.data[m0.id] ?? ''))),
        alone = list.filter((l) => !F.on(F.plans, l).length)
      return [
        ['^(\\w+) capabilit\\w+ ha(?:s|ve) the mark ‘High’ for \\w+$', (m) => N(m[1]) === list.length],
        ['^(?:It has no|None of them has a) \\w+\\.$', () => alone.length === list.length],
        ['^(\\w+) of them ha(?:s|ve) no \\w+\\.$', (m) => N(m[1]) === alone.length],
        ['^At least one \\w+ covers (it|each of them)\\.$', () => !alone.length],
        ['^That is (.+) per cent of all capabilities\\.$', (m) => share(m[1], list.length / L.length)],
        ['^(?:That is|They are) (.+)\\.$', (m) => same(m[1], list)],
        ['^Without a \\w+: (.+)\\.$', (m) => same(m[1], alone)],
        [`^(?:It costs|Together, they cost) ${cash}${yr}\\.$`, (m) => near(money(m[1]), add(list, F.C))],
      ]
    },
    old(s) {
      const all = L.filter((l) => F.checked(l) !== undefined),
        age = (l) => F.now - F.checked(l),
        old = all.filter((l) => age(l) > 12),
        l = leaf(s.subject || s.nodes[0].id),
        most = Math.max(...old.map(age))
      return [
        [
          '^Nobody has assessed (.+) for more than a year$',
          (m) => (old.length === 1 ? m[1] === old[0].short : N(m[1].split(' ')[0]) === old.length),
        ],
        [
          '^If nobody checks (.+), (?:its assessment is|their assessments are) more than a year old in (\\w+ \\d+)$',
          (m) =>
            (old.length === 1 ? m[1] === old[0].short : N(m[1].split(' ')[0]) === old.length) &&
            monthNo(m[2]) === F.now,
        ],
        [
          '^The oldest assessment is (\\d+) months old(?: then)?: (.+), in (\\w+ \\d+)\\.$',
          (m) =>
            Number(m[1]) === most &&
            old.some((x) => x.short === m[2] && F.checked(x) === monthNo(m[3]) && age(x) === most),
        ],
        [
          `^After ${$}, the longest wait is in (.+)\\.$`,
          (m) => {
            const { marks, more } = listOf(m[2]),
              given = [...m[2].matchAll(/\((\d+) months\)/g)].map((x) => Number(x[1])),
              left = old
                .filter((x) => x.id !== m[1])
                .map(age)
                .sort((a, b) => b - a)
            return (
              m[1] === l.id &&
              marks.length + more === old.length - 1 &&
              marks.every((id, i) => age(leaf(id)) === given[i] && given[i] === left[i])
            )
          },
        ],
        ['^All other assessments are from the last 12 months\\.$', () => old.length === 1],
        [
          '^(\\w+) of the (\\w+) are in (.+), which has (\\w+) capabilit\\w+\\.$',
          (m) => {
            const d = D.filter((x) => x.name === m[3] && x.leaves.length === N(m[4]))
            return (
              N(m[2]) === old.length &&
              d.some((x) => x.leaves.filter((y) => old.includes(y)).length === N(m[1])) &&
              D.every((x) => x.leaves.filter((y) => old.includes(y)).length <= N(m[1]))
            )
          },
        ],
      ]
    },
    support() {
      const old = F.systems.filter((x) => F.state(x) === 2),
        need = L.filter((l) => old.some((x) => x.nodes.includes(l))),
        cover = (p) => p.nodes.filter((l) => need.includes(l)).length,
        big = Math.max(...old.map((x) => x.nodes.length))
      const count = (t, k) => (k === 1 ? t === old[0].name : N(t.split(' ')[0]) === k)
      return [
        [
          '^(.+) (?:is|are) at the end of support, and (\\w+) capabilit\\w+ needs? (?:it|them)$',
          (m) =>
            count(m[1], old.length) && N(m[2]) === need.length && old.every((x) => /^end/i.test(x.state)),
        ],
        [
          '^(.+) ha(?:s|ve) the mark (.+), and (\\w+) capabilit\\w+ needs? (?:it|them)$',
          (m) =>
            count(m[1], old.length) &&
            N(m[3]) === need.length &&
            old.every((x) => m[2].includes(`‘${x.state}’`)),
        ],
        [
          `^(?:That capability costs|Those capabilities cost) ${cash}${yr}\\.$`,
          (m) => need.every((l) => F.C(l) !== undefined) && near(money(m[1]), add(need, F.C)),
        ],
        ['^That is (.+) per cent of all capabilities\\.$', (m) => share(m[1], need.length / L.length)],
        ['^They are (.+)\\.$', (m) => same(m[1], old)],
        [
          '^Among them are (.+)\\.$',
          (m) => old.length > 6 && listOf(m[1]).marks.every((id) => old.some((x) => x.id === id)),
        ],
        [
          `^${$} carries (the most: |as many as any: )?(\\w+) capabilit\\w+ in (.+)\\.$`,
          (m) => {
            const x = old.find((y) => y.id === m[1]),
              ties = old.filter((y) => y.nodes.length === big).length
            return (
              N(m[3]) === x.nodes.length &&
              x.nodes.length === big &&
              same(
                m[4],
                G.filter((g) => F.touch(x, g)),
              ) &&
              (m[2] === undefined ? old.length === 1 : (m[2] === 'the most: ') === (ties === 1))
            )
          },
        ],
        [
          `^Of all [\\w ]+, ${$} covers (the most|as many as any) of these capabilities: (\\w+) of (\\w+)\\.$`,
          (m) => {
            const n = cover(item(m[1]))
            return (
              n === N(m[3]) &&
              N(m[4]) === need.length &&
              F.plans.every((p) => cover(p) <= n) &&
              (m[2] === 'the most') === (F.plans.filter((p) => cover(p) === n).length === 1)
            )
          },
        ],
        [
          '^It ends in (\\w+ \\d+)\\.$',
          (m) =>
            F.plans.some((p) => F.to(p) === monthNo(m[1]) && cover(p) === Math.max(...F.plans.map(cover))),
        ],
        ['^No [\\w ]+ covers any of these capabilities\\.$', () => F.plans.every((p) => !cover(p))],
        [
          '^Another (\\w+) [\\w ]+ (?:is|are) ageing\\.$',
          (m) => N(m[1]) === F.systems.filter((x) => F.state(x) === 1).length,
        ],
        ['^No other [\\w ]+ is ageing\\.$', () => !F.systems.some((x) => F.state(x) === 1)],
      ]
    },
    common(s) {
      const real = F.systems.filter((x) => F.state(x) !== 3),
        x = real.find((y) => y.id === s.subject),
        n = x.nodes.length,
        rest = Math.max(...real.filter((y) => y !== x).map((y) => y.nodes.length)),
        where = D.filter((d) => d.leaves.some((l) => x.nodes.includes(l)))
      return [
        [
          '^(\\w+) capabilities run on one [\\w ]+: (.+)$',
          (m) => N(m[1]) === n && m[2] === x.name && rest <= n,
        ],
        ['^It is ageing\\.$', () => F.state(x) === 1],
        ['^It is at the end of its support\\.$', () => F.state(x) === 2 && /^end/i.test(x.state)],
        ['^It has the mark ‘(.+)’\\.$', (m) => m[1] === x.state],
        ['^(\\w+) of (\\w+) domains uses? it\\.$', (m) => N(m[1]) === where.length && N(m[2]) === D.length],
        [
          `^${$} carries capabilities in (.+)\\.$`,
          (m) => m[1] === x.id && m[2] === names(where.map((d) => d.name)),
        ],
        [`^They cost ${cash}${yr}\\.$`, (m) => near(money(m[1]), add(x.nodes, F.C))],
        [
          '^(.+) needs? (?:at least one|any) of them\\.$',
          (m) =>
            part(
              m[1],
              F.products.filter((p) => p.nodes.some((l) => x.nodes.includes(l))).length,
              F.products.length,
            ),
        ],
        [`^${$} carries the same number\\.$`, (m) => real.find((y) => y.id === m[1]).nodes.length === n],
        [
          `^Next is ${$}, with (\\w+) capabilit\\w+\\.$`,
          (m) => N(m[2]) === rest && real.find((y) => y.id === m[1]).nodes.length === rest,
        ],
      ]
    },
    gapless() {
      const real = F.systems.filter((x) => F.state(x) !== 3),
        list = L.filter((l) => !real.some((x) => x.nodes.includes(l)))
      return [
        [
          '^(.+) works? without a [\\w ]+$',
          (m) => (list.length === 1 ? m[1] === list[0].short : N(m[1].split(' ')[0]) === list.length),
        ],
        [
          '^At least, the model shows none for (it|them)\\.$',
          (m) => (m[1] === 'it') === (list.length === 1),
        ],
        ['^They are (.+)\\.$', (m) => same(m[1], list)],
        [
          '^In (?:its|their) place, the model has (.+)\\.$',
          (m) =>
            m[1] ===
            names(
              F.systems
                .filter((x) => F.state(x) === 3 && x.nodes.some((l) => list.includes(l)))
                .map((x) => `‘${x.name}’`),
            ),
        ],
        ['^The other (\\w+) have at least one [\\w ]+\\.$', (m) => N(m[1]) === L.length - list.length],
        ['^The other capability has at least one [\\w ]+\\.$', () => L.length - list.length === 1],
      ]
    },
    start() {
      const P = F.timed.filter((p) => F.from(p) > F.now),
        lim = F.load.limit,
        groups = (list) =>
          G.filter((g) => F.load.rows.some((x) => x.g === g) && list.some((p) => F.touch(p, g)))
      const at = (m) => {
        const go = P.filter((p) => F.from(p) === m),
          need = groups(go)
        return { m, go, need, full: need.filter((g) => F.peak(g, m) > lim) }
      }
      const all = [...new Set(P.map(F.from))].map(at),
        top = Math.max(...all.map((x) => x.full.length)),
        x = all.filter((y) => y.full.length === top).sort((a, b) => a.m - b.m)[0],
        { go, need, full } = x
      const high = (m) => Math.max(...need.map((g) => F.peak(g, m))),
        free = [...Array(11)].map((_, i) => x.m + 1 + i).find((m) => high(m) <= lim),
        hit = (p) => groups([p]).filter((g) => full.includes(g)).length,
        worst = Math.max(...go.map(hit))
      return [
        [
          '^(.+) starts? in (\\w+)(?: (\\d+))?, when (\\w+) of (?:its|their) \\w+ (?:is|are) overloaded$',
          (m) =>
            (go.length === 1 ? m[1] === go[0].name : N(m[1].split(' ')[0]) === go.length) &&
            monthNames[x.m % 12] === m[2] &&
            (m[3] ? Math.floor(x.m / 12) === Number(m[3]) : x.m - F.now < 12) &&
            N(m[4]) === full.length,
        ],
        ['^One month later, none of these \\w+ is above its limit\\.$', () => high(x.m + 1) <= lim],
        ['^The first month without an overload is (\\w+ \\d+)\\.$', (m) => monthNo(m[1]) === free],
        ['^No month in the year after that is free of overload\\.$', () => free === undefined],
        [
          '^The \\w+ plans to start (.+) in (\\w+ \\d+)\\.$',
          (m) => same(m[1], go) && monthNo(m[2]) === x.m,
        ],
        [
          '^(?:It needs|Together they need) (\\w+) of the (\\w+) \\w+ in the \\w+\\.$',
          (m) => N(m[1]) === need.length && N(m[2]) === G.length,
        ],
        [
          '^In that month, (.+) go(?:es)? above ([\\d.]+) per cent load\\.$',
          (m) =>
            Number(m[2]) === lim &&
            (m[1] === 'it'
              ? need.length === 1
              : /^all/.test(m[1])
                ? N(m[1].split(' ')[1]) === full.length && full.length === need.length
                : N(m[1].split(' ')[0]) === full.length && N(m[1].split(' ').at(-1)) === need.length),
        ],
        [
          `^${$} has the highest load, ([\\d.]+) per cent\\.$`,
          (m) =>
            near(Number(m[2]), F.peak(G1(m[1]), x.m)) &&
            need.every((g) => F.peak(g, x.m) <= F.peak(G1(m[1]), x.m)),
        ],
        [
          '^(.+) also pass(?:es)? the limit\\.$',
          (m) => {
            const { marks, count } = listOf(m[1])
            return (
              count === full.length - 1 &&
              [...m[1].matchAll(/\(([\d.]+)\)/g)].every(
                (v, i) => near(Number(v[1]), F.peak(G1(marks[i]), x.m)) && full.includes(G1(marks[i])),
              )
            )
          },
        ],
        ['^The calendar offers an answer\\.$', () => free !== undefined],
        [
          '^In (\\w+ \\d+), the highest load in the same \\w+ is ([\\d.]+) per cent\\.$',
          (m) => monthNo(m[1]) === free && near(Number(m[2]), high(free)),
        ],
        [
          '^A start (\\w+) months? later would miss the (\\w+) peak\\.$',
          (m) => N(m[1]) === free - x.m && m[2] === monthNames[x.m % 12],
        ],
        ['^A later start in that year does not help\\.$', () => free === undefined],
        [
          '^At least one of these \\w+ is overloaded in each month\\.$',
          () => [...Array(12)].every((_, i) => high(i) > lim),
        ],
        [
          `^${$} has the hardest start: (\\w+) of its (\\w+) \\w+ (?:is|are) above the limit\\.$`,
          (m) =>
            hit(item(m[1])) === worst &&
            go.filter((p) => hit(p) === worst).length === 1 &&
            N(m[2]) === worst &&
            N(m[3]) === groups([item(m[1])]).length,
        ],
        [
          '^No start is easier than the others: each of them has (\\w+) \\w+ above the limit\\.$',
          (m) => go.every((p) => hit(p) === worst) && N(m[1]) === worst,
        ],
        [
          '^(.+) have the hardest starts\\.$',
          (m) =>
            same(
              m[1],
              go.filter((p) => hit(p) === worst),
            ),
        ],
        ['^Each of them has (\\w+) \\w+ above the limit\\.$', (m) => N(m[1]) === worst],
      ]
    },
    launch() {
      const P = F.timed.filter((p) => F.from(p) > F.now),
        at = (m) => P.filter((p) => F.from(p) === m),
        most = Math.max(...P.map((p) => at(F.from(p)).length)),
        month = Math.min(...P.map(F.from).filter((m) => at(m).length === most)),
        go = at(month),
        need = L.filter((l) => go.some((p) => p.nodes.includes(l)))
      return [
        [
          '^(.+) starts in (\\w+ \\d+), and it changes (\\w+) capabilit\\w+$',
          (m) =>
            go.length === 1 && m[1] === go[0].name && monthNo(m[2]) === month && N(m[3]) === need.length,
        ],
        [
          '^(\\w+) [\\w ]+ start in the same month: (\\w+ \\d+)$',
          (m) => N(m[1]) === go.length && monthNo(m[2]) === month,
        ],
        ['^No other [\\w ]+ starts before that\\.$', () => month === Math.min(...P.map(F.from))],
        ['^Together, they change (\\w+) capabilit\\w+\\.$', (m) => N(m[1]) === need.length],
        ['^That is (.+) per cent of the model\\.$', (m) => share(m[1], need.length / L.length)],
        ['^They are (.+)\\.$', (m) => same(m[1], go)],
        [
          `^${$} ends in (\\w+ \\d+)\\.$`,
          (m) => go.includes(item(m[1])) && F.to(item(m[1])) === monthNo(m[2]),
        ],
        [
          '^(\\w+) other [\\w ]+ starts? in (?:another month|other months): (.+)\\.$',
          (m) => {
            const rest = P.filter((p) => !go.includes(p))
            return (
              N(m[1]) === rest.length &&
              listOf(m[2]).count === rest.length &&
              [...m[2].matchAll(/«p:([^»]+)» \((\w+ \d+)\)/g)].every(
                ([, id, d]) => F.from(item(id)) === monthNo(d),
              )
            )
          },
        ],
      ]
    },
    crowd(s) {
      const end = Math.max(...F.timed.map(F.to)),
        span = [...Array(end - F.now + 1)].map((_, i) => F.now + i),
        at = (g, m) => F.timed.filter((p) => F.from(p) <= m && m <= F.to(p) && F.touch(p, g)),
        most = new Map(G.map((g) => [g, Math.max(...span.map((m) => at(g, m).length))]))
      const g = G1(s.subject),
        n = most.get(g),
        top = Math.max(...most.values()),
        rest = G.filter((x) => x !== g)
      return [
        [
          '^(.+) gets (\\w+) [\\w ]+ at the same time$',
          (m) => m[1] === g.short && N(m[2]) === n && n === top,
        ],
        [
          '^The average [\\w ]+ of its (?:one capability|(\\w+) capabilities) is ([\\d.]+)\\.$',
          (m) => (m[1] ? N(m[1]) : 1) === g.leaves.length && near(Number(m[2]), avg(g.leaves, F.M), 2),
        ],
        ['^It has (\\w+) capabilit\\w+\\.$', (m) => N(m[1]) === g.leaves.length],
        [
          `^(?:From (\\w+ \\d+) to|In) (\\w+ \\d+), (.+) (both|all) change ${$}\\.$`,
          (m) => {
            const b = monthNo(m[2]),
              a = m[1] ? monthNo(m[1]) : b
            return (
              m[5] === g.id &&
              (m[4] === 'both') === (n === 2) &&
              same(m[3], at(g, a)) &&
              at(g, a).length === n &&
              span.filter((x) => x >= a && x <= b).every((x) => at(g, x).length === n) &&
              at(g, b + 1).length < n
            )
          },
        ],
        ['^Then the mix changes, but not the number\\.$', () => true],
        [
          '^(.+) also gets? (\\w+) at the same time\\.$',
          (m) =>
            N(m[2]) === n &&
            same(
              m[1],
              rest.filter((x) => most.get(x) === n),
            ),
        ],
        [
          `^Next is ${$}, with (\\w+)\\.$`,
          (m) => N(m[2]) === most.get(G1(m[1])) && rest.every((x) => most.get(x) <= N(m[2])),
        ],
        ['^No other \\w+ gets any\\.$', () => rest.every((x) => !most.get(x))],
        [
          '^(\\w+) of (\\w+) \\w+ gets? none\\.$',
          (m) => N(m[1]) === G.filter((x) => !most.get(x)).length && N(m[2]) === G.length,
        ],
        [
          '^In all, (\\w+) of (\\w+) \\w+ get three or more at the same time\\.$',
          (m) => N(m[1]) === G.filter((x) => most.get(x) > 2).length && N(m[2]) === G.length,
        ],
      ]
    },
    uncovered(s) {
      const g = G1(s.subject),
        free = G.filter((x) => !F.plans.some((p) => F.touch(p, x)))
      return [
        [
          `^(.+) is below its ${goal}, and no [\\w ]+ covers it$`,
          (m) => m[1] === g.short && free.includes(g) && avg(g.leaves, F.gap) > 0,
        ],
        [
          `^On average, its (\\w+) capabilities are ${FAR} short\\.$`,
          (m) => N(m[1]) === g.leaves.length && near(far(m[2]), avg(g.leaves, F.gap), 2),
        ],
        [
          `^Its one capability is ${FAR} short\\.$`,
          (m) => g.leaves.length === 1 && near(far(m[1]), F.gap(g.leaves[0]), 2),
        ],
        [
          `^${$} is at ${at} and (?:must reach ([\\d.]+)|has reached its ${goal})\\.$`,
          (m) => {
            const l = leaf(m[1])
            return (
              g.leaves.includes(l) &&
              near(Number(m[2]), F.M(l), 2) &&
              (m[3] ? F.gap(l) > 0 && near(Number(m[3]), F.T(l), 2) : F.gap(l) <= 0)
            )
          },
        ],
        [
          '^The \\w+ has (\\w+) [\\w ]+?( that did not end yet)?\\.$',
          (m) => N(m[1]) === F.plans.length && !!m[2] === F.plans.length < F.all.length,
        ],
        [
          '^(\\w+) other \\w+ (?:is|are) in none of them: (.+)\\.$',
          (m) =>
            N(m[1]) === free.length - 1 &&
            same(
              m[2],
              free.filter((x) => x !== g),
            ),
        ],
        ['^All other \\w+ are in at least one of them\\.$', () => free.length === 1],
      ]
    },
    money(s) {
      const rich = [...paid].sort((a, b) => F.C(b) - F.C(a)),
        total = add(rich, F.C),
        k = s.nodes.length,
        top = rich.slice(0, k),
        rest = rich.slice(k),
        quarter = add(top, F.C) / total
      const amount = (t) =>
          t === 'a quarter' ? near(quarter * 100, 25, 0) : share(t.replace(' per cent', ''), quarter),
        fewest = quarter >= 0.25 - 1e-9 && add(top.slice(0, -1), F.C) / total < 0.25
      return [
        [
          '^(\\w+) of (\\w+) capabilities take (.+) of all the money$',
          (m) => N(m[1]) === k && N(m[2]) === paid.length && amount(m[3]) && fewest,
        ],
        ['^(.+) takes (.+) of all the money$', (m) => k === 1 && m[1] === top[0].short && amount(m[2])],
        ['^(?:Their average|Its) [\\w ]+ is (-?[\\d.]+)\\.$', (m) => near(Number(m[1]), avg(top, F.A), 0)],
        ['^The others have an average of (-?[\\d.]+)\\.$', (m) => near(Number(m[1]), avg(rest, F.A), 0)],
        ['^The other (\\w+) share the rest\\.$', (m) => N(m[1]) === rest.length],
        [
          `^${$} costs (?:the most, )?${cash}${yr}\\.$`,
          (m) => leaf(m[1]) === top[0] && near(money(m[2]), F.C(top[0])),
        ],
        ['^(.+) follows?\\.$', (m) => same(m[1], top.slice(1))],
        [`^All the capabilities together cost ${cash}\\.$`, (m) => near(money(m[1]), total)],
        [
          `^(.+) of them (?:is|are) still below (?:its|their) ${goal}\\.$`,
          (m) => {
            const n = top.filter((l) => F.gap(l) > 0).length
            return /^(both|all)/i.test(m[1]) ? n === k : N(m[1]) === n
          },
        ],
        [`^It is still below its ${goal}\\.$`, () => k === 1 && F.gap(top[0]) > 0],
        [`^It has reached its ${goal}\\.$`, () => k === 1 && !(F.gap(top[0]) > 0)],
      ]
    },
    twins(s) {
      const [a, b] = s.nodes,
        price = F.C(a),
        list = paid.filter((l) => F.C(l) === price && F.M(l) !== undefined),
        widest = Math.max(
          ...paid
            .filter((l) => F.C(l) > 0 && F.M(l) !== undefined)
            .flatMap((l) =>
              paid.filter((x) => F.C(x) === F.C(l) && F.M(x) !== undefined).map((x) => F.M(l) - F.M(x)),
            ),
        )
      return [
        [
          `^(?:The same cost|${cash}${yr}) buys ${at} in (.+), and ${at} in (.+)$`,
          (m) =>
            (m[1] ? near(money(m[1]), price) : !F.role('cost').unit) &&
            F.C(b) === price &&
            near(Number(m[2]), F.M(a), 2) &&
            m[3] === a.short &&
            near(Number(m[4]), F.M(b), 2) &&
            m[5] === b.short &&
            F.M(a) - F.M(b) > widest - 1e-6,
        ],
        [
          `^The difference is ${FAR}, and the cost is the same\\.$`,
          (m) => near(far(m[1]), F.M(a) - F.M(b), 2),
        ],
        [
          `^${$} and ${$} each cost ${cash}${yr}\\.$`,
          (m) => m[1] === a.id && m[2] === b.id && near(money(m[3]), price),
        ],
        ['^(\\w+) capabilit\\w+ more ha(?:s|ve) the same cost\\.$', (m) => N(m[1]) === list.length - 2],
        [
          `^The ${goal} is ([\\d.]+) for (.+) and ([\\d.]+) for (.+)\\.$`,
          (m) =>
            near(Number(m[1]), F.T(a), 2) &&
            near(Number(m[3]), F.T(b), 2) &&
            m[2] === a.short &&
            m[4] === b.short,
        ],
        ['^The model does not say why\\.$', () => true],
        ['^That is a good question for the owners\\.$', () => true],
      ]
    },
    odd(s) {
      const l = leaf(s.subject),
        all = paid.filter((x) => F.I(x) !== undefined),
        high = Math.max(...all.map(F.I)),
        top = all.filter((x) => F.I(x) === high),
        less = top.filter((x) => F.C(x) < F.C(l)),
        least = Math.min(...top.map(F.C))
      return [
        [
          '^(.+) costs more than (\\w+) of the (\\w+) most important capabilities$',
          (m) =>
            m[1] === l.short &&
            (m[2] === 'each' ? less.length === top.length : N(m[2]) === less.length) &&
            N(m[3]) === top.length,
        ],
        [
          `^Its importance is ([\\d.]+) of (\\d+), and it costs ${cash}${yr}\\.$`,
          (m) => near(Number(m[1]), F.I(l), 2) && F.I(l) < high && near(money(m[3]), F.C(l)),
        ],
        [
          `^The paper compares ${$} with each of the (\\w+) capabilities with importance ([\\d.]+)\\.$`,
          (m) => m[1] === l.id && N(m[2]) === top.length && near(Number(m[3]), high, 2),
        ],
        [
          `^${$} costs the least of them, ${cash}${yr}\\.$`,
          (m) =>
            F.C(leaf(m[1])) === least &&
            near(money(m[2]), least) &&
            top.filter((x) => F.C(x) === least).length === 1,
        ],
        [
          `^None of them costs less than ${$}, ${cash}${yr}\\.$`,
          (m) => F.C(leaf(m[1])) === least && near(money(m[2]), least),
        ],
        [
          `^(.+) is ${FAR} below its ${goal}\\.$`,
          (m) => top.some((x) => x.short === m[1] && near(far(m[2]), F.gap(x), 2)),
        ],
        [
          '^Of the (\\w+) capabilities with importance ([\\d.]+) or less, none costs more\\.$',
          (m) => {
            const low = all.filter((x) => F.I(x) <= Number(m[2]) + 0.005)
            return N(m[1]) === low.length && low.includes(l) && low.every((x) => F.C(x) <= F.C(l))
          },
        ],
      ]
    },
    staff(s) {
      const g = G1(s.subject),
        of = (x) => add(x.leaves, F.H),
        total = add(L, F.H),
        next = Math.max(...G.filter((x) => x !== g).map(of)),
        least = Math.min(...L.map(F.H))
      return [
        [
          '^([\\d,.]+) of ([\\d,.]+) people work in (.+)$',
          (m) => near(N(m[1]), of(g), 0) && near(N(m[2]), total, 0) && m[3] === g.short && next < of(g),
        ],
        [
          '^That is (.+) per cent of the people, in one of the (\\w+) \\w+\\.$',
          (m) => share(m[1], of(g) / total) && N(m[2]) === G.length,
        ],
        [`^${$} has (\\w+) capabilit\\w+\\.$`, (m) => m[1] === g.id && N(m[2]) === g.leaves.length],
        [
          `^The largest is ${$}, with ([\\d,.]+) people\\.$`,
          (m) => near(N(m[2]), F.H(leaf(m[1])), 0) && g.leaves.every((x) => F.H(x) <= F.H(leaf(m[1]))),
        ],
        [`^Next is ${$}, with ([\\d,.]+)\\.$`, (m) => of(G1(m[1])) === next && near(N(m[2]), next, 0)],
        [
          `^The smallest capability is ${$}, with ([\\d,.]+) (?:people|person)\\.$`,
          (m) =>
            F.H(leaf(m[1])) === least &&
            near(N(m[2]), least, 0) &&
            L.filter((x) => F.H(x) === least).length === 1,
        ],
        [
          '^Its [\\w ]+ is ([\\d.]+) of (\\d+)\\.$',
          (m) => L.some((x) => F.H(x) === least && near(Number(m[1]), F.I(x), 2)),
        ],
      ]
    },
    journey(s) {
      const all = F.journeys
          .filter((j) => j.nodes.length > 1 && j.nodes.every((l) => F.gap(l) !== undefined))
          .map((j) => ({ j, mean: avg(j.nodes, F.gap) }))
          .sort((a, b) => b.mean - a.mean),
        x = all.find((y) => y.j.id === s.subject),
        { nodes } = x.j,
        short = nodes.filter((l) => F.gap(l) > 0).length,
        low = Math.min(...nodes.map(F.M)),
        weak = nodes.filter((l) => F.M(l) === low),
        rest = all.filter((y) => y !== x)
      return [
        [
          `^Every step of ‘(.+)’ is below its ${goal}$`,
          (m) => m[1] === x.j.name && short === nodes.length && x.mean > all[0].mean - 1e-6,
        ],
        [
          `^(\\w+) of the (\\w+) steps of ‘(.+)’ (?:is|are) below (?:its|their) ${goal}$`,
          (m) =>
            N(m[1]) === short &&
            N(m[2]) === nodes.length &&
            m[3] === x.j.name &&
            x.mean > all[0].mean - 1e-6,
        ],
        [
          `^The weakest (?:step is|steps are) (.+), at ${at}\\.$`,
          (m) => m[1] === names(weak.map((l) => l.short)) && near(Number(m[2]), low, 2),
        ],
        [
          `^(\\w+) steps share the lowest place, at ${at}\\.$`,
          (m) => N(m[1]) === weak.length && near(Number(m[2]), low, 2),
        ],
        ['^Each step is one capability\\.$', () => true],
        [
          `^On average, the (\\w+) steps are ${FAR} below their ${goal}\\.$`,
          (m) => N(m[1]) === nodes.length && near(far(m[2]), x.mean, 2),
        ],
        [`^They cost ${cash}${yr}\\.$`, (m) => near(money(m[1]), add(nodes, F.C))],
        [
          `^Next is ‘(.+)’, at ${FAR} below\\.$`,
          (m) =>
            near(far(m[2]), rest[0].mean, 2) &&
            rest.some((y) => y.j.name === m[1] && y.mean > rest[0].mean - 1e-6),
        ],
        [
          '^‘(.+)’ has the same average\\.$',
          (m) => rest.some((y) => y.j.name === m[1] && Math.abs(y.mean - x.mean) < 1e-6),
        ],
        [`^No other [\\w ]+ is below its ${goal} on average\\.$`, () => rest.every((y) => y.mean <= 1e-6)],
        [
          `^(\\w+) of the steps ha(?:s|ve) reached (?:its|their) ${goal}\\.$`,
          (m) => N(m[1]) === nodes.length - short,
        ],
      ]
    },
    mood(s) {
      const j = F.journeys.find((x) => x.id === s.subject),
        line = j.data.mood,
        low = line.reduce((a, b) => (b[1] < a[1] ? b : a)),
        high = line.reduce((a, b) => (b[1] > a[1] ? b : a)),
        stage = (t) => (j.data.stages.find((x) => x.start <= t && t < x.end) ?? j.data.stages.at(-1)).name,
        busy = [
          ...new Set(
            j.data.capabilities
              .filter((x) => x.start <= low[0] && low[0] <= x.end)
              .map((x) => leaf(x.capability)),
          ),
        ]
      const when = (t, v) => (t === 'at the start' ? v === 0 : near(N(t.split(' ')[0]), v))
      return [
        [
          '^The mood in ‘(.+)’ is lowest at the step ‘(.+)’$',
          (m) => m[1] === j.name && m[2] === stage(low[0]),
        ],
        ['^That is (at the start|[\\d.]+ \\w+ after the start)\\.$', (m) => when(m[1], low[0])],
        [
          '^The mood is highest at ‘(.+)’, (at the start|[\\d.]+ \\w+ after the start)\\.$',
          (m) => m[1] === stage(high[0]) && when(m[2], high[0]),
        ],
        [
          '^At the low point, (\\w+) capabilit\\w+ works? on the [\\w ]+: (.+)\\.$',
          (m) => N(m[1]) === busy.length && same(m[2], busy),
        ],
        ['^At the low point, the model shows no capability at work on the [\\w ]+\\.$', () => !busy.length],
        [
          `^(None of them is weaker than|The weakest of them is) ${$}, at ${at}\\.$`,
          (m) => {
            const least = Math.min(...busy.map(F.M).filter(known))
            return (
              F.M(leaf(m[2])) === least &&
              near(Number(m[3]), least, 2) &&
              (/^The/.test(m[1]) ? busy.filter((l) => F.M(l) === least).length === 1 : true)
            )
          },
        ],
        ['^The [\\w ]+ goes through (\\w+) capabilit\\w+\\.$', (m) => N(m[1]) === j.nodes.length],
      ]
    },
    product(s) {
      const all = F.products.filter(
          (p) => p.nodes.length > 1 && p.nodes.every((l) => F.gap(l) !== undefined),
        ),
        short = (p) => p.nodes.filter((l) => F.gap(l) > 0).length,
        p = all.find((x) => x.id === s.subject),
        rest = all.filter((x) => x !== p),
        core = L.filter((l) => F.products.every((x) => x.nodes.includes(l))),
        widest = Math.max(...p.nodes.map(F.gap))
      return [
        [
          `^(.+) needs (\\w+) capabilities, and none has reached its ${goal}$`,
          (m) =>
            m[1] === p.name &&
            N(m[2]) === p.nodes.length &&
            short(p) === p.nodes.length &&
            rest.every((x) => short(x) <= short(p)),
        ],
        [
          `^(.+) needs (\\w+) capabilities, and (\\w+) of them (?:is|are) below (?:its|their) ${goal}$`,
          (m) =>
            m[1] === p.name &&
            N(m[2]) === p.nodes.length &&
            N(m[3]) === short(p) &&
            rest.every((x) => short(x) <= short(p)),
        ],
        [
          `^The widest gap is in (.+): ${FAR}\\.$`,
          (m) => near(far(m[2]), widest, 2) && p.nodes.some((l) => l.short === m[1] && F.gap(l) === widest),
        ],
        [
          `^(.+) also has (\\w+) below ${goal}, of (\\w+)\\.$`,
          (m) =>
            rest.some(
              (x) =>
                x.name === m[1] &&
                short(x) === N(m[2]) &&
                short(x) === short(p) &&
                x.nodes.length === N(m[3]),
            ),
        ],
        [
          '^Next is (.+), with (\\w+) of (\\w+)\\.$',
          (m) =>
            rest.some((x) => x.name === m[1] && short(x) === N(m[2]) && x.nodes.length === N(m[3])) &&
            rest.every((x) => short(x) <= N(m[2])),
        ],
        [
          '^(\\w+) capabilit\\w+ (?:is|are) in (.+?): (.+)\\.$',
          (m) =>
            N(m[1]) === core.length && part(m[2], F.products.length, F.products.length) && same(m[3], core),
        ],
        ['^No capability is in (.+)\\.$', () => !core.length],
      ]
    },
    load(s) {
      const top = (x) => Math.max(...x.v),
        rows = F.load.rows,
        most = Math.max(...rows.map(top)),
        x = rows.find((y) => y.g.id === s.subject),
        over = rows.filter((y) => top(y) > F.load.limit),
        rest = rows.filter((y) => y !== x),
        n = x.v.length,
        k = x.v.indexOf(most)
      return [
        [
          '^[\\w ]+ in (.+) reaches ([\\d.]+) per cent (?:in (\\w+)|at (\\d\\d):00)$',
          (m) =>
            m[1] === x.g.short &&
            top(x) === most &&
            near(Number(m[2]), most) &&
            (m[3]
              ? near(F.peak(x.g, monthNames.indexOf(m[3])), most) ||
                Math.abs(monthNames.indexOf(m[3]) - (k * 12) / n) <= 1
              : Number(m[4]) === k),
        ],
        ['^The limit is ([\\d.]+) per cent\\.$', (m) => Number(m[1]) === F.load.limit],
        [
          '^(\\w+) of (\\w+) \\w+ go(?:es)? above it\\.$',
          (m) => N(m[1]) === over.length && N(m[2]) === rows.length,
        ],
        [
          `^${$} is above the limit in (\\w+) of the (\\d+) (?:weeks of the year|hours of the day|values in the series)\\.$`,
          (m) =>
            m[1] === x.g.id && N(m[2]) === x.v.filter((v) => v > F.load.limit).length && Number(m[3]) === n,
        ],
        [
          '^The next highest peak is ([\\d.]+) per cent, in (.+)\\.$',
          (m) => {
            const v = Math.max(...rest.map(top))
            return (
              v < most &&
              near(Number(m[1]), v) &&
              same(
                m[2],
                rest.filter((y) => top(y) === v).map((y) => y.g),
              )
            )
          },
        ],
        [
          '^A peak of the same height is in (.+) too\\.$',
          (m) =>
            same(
              m[1],
              rest.filter((y) => top(y) === most).map((y) => y.g),
            ),
        ],
        [
          '^Above the limit at some time: (.+)\\.$',
          (m) =>
            same(
              m[1],
              over.map((y) => y.g),
            ),
        ],
      ]
    },
    change() {
      const old = atlas.baseline,
        before = new Map(old.leaves.map((l) => [l.id, l])),
        after = new Set(L.map((l) => l.id)),
        fresh = L.filter((l) => !before.has(l.id)),
        gone = old.leaves.filter((l) => !after.has(l.id)),
        both = L.filter((l) => before.has(l.id)),
        moved = both.filter((l) => before.get(l.id).parent.id !== l.parent.id),
        named = both.filter((l) => before.get(l.id).name !== l.name)
      return family(fresh, gone, moved, named, (l) => before.get(l.id), leaf, same).concat([
        ['^The paper compares the model with (.+)\\.$', (m) => m[1] === `‘${old.name}’`],
      ])
    },
    lonely() {
      const list = L.filter((l) => !atlas.links.some((k) => k.from === l || k.to === l))
      return [
        ['^Nobody needs (.+), and it needs nobody$', (m) => list.length === 1 && list[0].short === m[1]],
        ['^(\\w+) capabilities need nobody, and nobody needs them$', (m) => N(m[1]) === list.length],
        ['^That is what the model says\\.$', () => true],
        [
          '^It has no link to or from (this capability|these capabilities)\\.$',
          (m) => (m[1] === 'this capability') === (list.length === 1),
        ],
        ['^They are (.+)\\.$', (m) => same(m[1], list)],
        ['^Either (?:it works|they work) alone, or a link is missing in the model\\.$', () => true],
        [`^(?:It costs|Together, they cost) ${cash}${yr}\\.$`, (m) => near(money(m[1]), add(list, F.C))],
      ]
    },
    names(s) {
      const words = (l) => l.name.toLowerCase().split(/[^\p{L}'’]+/u),
        count = (w) => L.filter((l) => words(l).includes(w)),
        every = [...new Set(L.flatMap(words))].filter(
          (w) => w.length > 2 && !['and', 'the', 'for', 'with', 'from'].includes(w),
        ),
        w = /‘(.+)’/.exec(s.head)[1],
        n = count(w).length,
        rest = every.filter((x) => x !== w).map((x) => count(x).length),
        long = Math.max(...L.map((l) => l.name.length))
      return [
        [
          '^(\\w+) capabilities have ‘(.+)’ in their name$',
          (m) => N(m[1]) === n && rest.every((x) => x < n),
        ],
        [
          '^Next is ‘(.+)’, in (\\w+) names\\.$',
          (m) => count(m[1]).length === N(m[2]) && rest.every((x) => x <= N(m[2])),
        ],
        ['^No other word is in so many names\\.$', () => rest.every((x) => x < n)],
        ['^They are (.+)\\.$', (m) => same(m[1], count(w))],
        [
          `^The longest name of all is ${$}, with (\\d+) characters\\.$`,
          (m) =>
            leaf(m[1]).name.length === long &&
            Number(m[2]) === long &&
            L.filter((l) => l.name.length === long).length === 1,
        ],
      ]
    },
    largest(s) {
      const d = D.find((x) => x.id === s.subject),
        n = (x) => x.leaves.length,
        rest = D.filter((x) => x !== d),
        cost = (x) => add(x.leaves, F.C),
        inside = atlas.links.filter((k) => d.leaves.includes(k.from) && d.leaves.includes(k.to)).length
      return [
        [
          '^(.+) is the largest domain, with (\\w+) of (\\w+) capabilities$',
          (m) =>
            m[1] === d.name && N(m[2]) === n(d) && N(m[3]) === L.length && rest.every((x) => n(x) < n(d)),
        ],
        [
          `^It also costs the most: ${cash}${yr}\\.$`,
          (m) => near(money(m[1]), cost(d)) && rest.every((x) => cost(x) <= cost(d) + 1e-9),
        ],
        [
          `^But (.+) costs the most: ${cash}${yr}\\.$`,
          (m) => {
            const x = D.find((y) => y.name === m[1])
            return near(money(m[2]), cost(x)) && D.every((y) => cost(y) <= cost(x) + 1e-9)
          },
        ],
        ['^The \\w+ has (\\w+) domains\\.$', (m) => N(m[1]) === D.length],
        [
          '^Next is (.+), with (\\w+)\\.$',
          (m) =>
            rest.some((x) => x.name === m[1] && n(x) === N(m[2])) && rest.every((x) => n(x) <= N(m[2])),
        ],
        [
          '^(.+) is the smallest, with (\\w+)\\.$',
          (m) =>
            D.filter((x) => n(x) <= N(m[2])).length === 1 &&
            D.some((x) => x.name === m[1] && n(x) === N(m[2])),
        ],
        [
          '^(\\w+) of (\\w+) links stays? inside (.+)\\.$',
          (m) => N(m[1]) === inside && N(m[2]) === atlas.links.length && m[3] === d.name,
        ],
      ]
    },
  }
  const common = (s) => [
    [
      `^The model has no .+ for (\\w+) capabilit\\w+, and this story leaves (it|them) out\\.$`,
      (m) => {
        const n = missingOf[s.kind]().length
        return N(m[1]) === n && (m[2] === 'it') === (n === 1)
      },
    ],
  ]

  const angle = (s) => {
    // the last paragraph of the lead
    const nodes = [...new Set(s.nodes.flatMap((n) => n.leaves))],
      n = nodes.length,
      needs = F.products.filter((p) => p.nodes.some((l) => nodes.includes(l))).length,
      on = F.systems.filter((x) => F.state(x) !== 3 && x.nodes.some((l) => nodes.includes(l))),
      old = on.filter((x) => F.state(x) > 0),
      widest = Math.max(...nodes.map(wide)),
      day = '( within a day|, directly or through others)?'
    const it = 'The (?:capability|(\\w+) capabilities) in this story',
      some = (t) => (t ? N(t) : 1) === n
    return [
      [
        `^${it} costs? ${cash}${yr}, (.+) per cent of all the cost\\.$`,
        (m) =>
          some(m[1]) && near(money(m[2]), add(nodes, F.C)) && share(m[3], add(nodes, F.C) / add(paid, F.C)),
      ],
      [
        '^(.+?) needs? (?:it|(?:at least one|any) of them|the capability in this story|(?:at least one|any) capability in this story)\\.$',
        (m) => part(m[1], needs, F.products.length),
      ],
      [
        `^(?:The one to watch is ${$}\\.|If ${$} stops, (\\w+) others? feels? it${day}\\.)$`,
        (m) => (m[1] ? wide(leaf(m[1])) === widest : N(m[3]) === widest && wide(leaf(m[2])) === widest),
      ],
      [`^If it stops, (\\w+) others? feels? it${day}\\.$`, (m) => N(m[1]) === widest],
      [`^A stop here reaches no other capability${day}\\.$`, () => widest === 0],
      [
        `^${it} uses? (\\w+) [\\w ]+?(?:: (.+))?\\.$`,
        (m) => some(m[1]) && N(m[2]) === on.length && (!m[3] || same(m[3], on)),
      ],
      [
        '^(.+) of them (?:is|are) ageing or at the end\\.$',
        (m) => (/^(both|all)/i.test(m[1]) ? old.length === on.length : N(m[1]) === old.length),
      ],
      ['^It is ageing or at the end\\.$', () => on.length === 1 && old.length === 1],
      [
        '^The model shows no [\\w ]+ for (?:the capability|the capabilities) in this story\\.$',
        () => !on.length,
      ],
      [
        '^(\\w+) links? comes? into this story from other capabilities, and (\\w+) links? go(?:es)? out\\.$',
        (m) =>
          N(m[1]) === atlas.links.filter((k) => nodes.includes(k.to) && !nodes.includes(k.from)).length &&
          N(m[2]) === atlas.links.filter((k) => nodes.includes(k.from) && !nodes.includes(k.to)).length,
      ],
      [
        `^${it} (?:is|are) (\\w+) of the (\\w+) capabilities in the model\\.$`,
        (m) => some(m[1]) && N(m[2]) === n && N(m[3]) === L.length && D.every((d) => !d.children.length),
      ],
      [
        `^${it} (?:is|are) in (?:the domain (.+)|(\\w+) of the (\\w+) domains)\\.$`,
        (m) => {
          const d = D.filter((x) => x.leaves.some((l) => nodes.includes(l)))
          return (
            some(m[1]) &&
            (m[2] ? d.length === 1 && d[0].name === m[2] : N(m[3]) === d.length && N(m[4]) === D.length)
          )
        },
      ],
    ]
  }
  const faults = [],
    seen = new Set(),
    found = new Set()
  let count = 0
  const check = (s, text, forms, where) => {
    const known = `${s.kind}\n${where}\n${text}`
    if (seen.has(known)) return
    seen.add(known)
    for (const t of sentences(exact(text))) {
      const hits = forms.map(([form, right]) => [pattern(form).exec(t), right]).filter(([m]) => m)
      if (!hits.length) faults.push(`${s.kind}: no check for “${t}” (${where})`)
      else if (!hits.some(([m, right]) => right(m, t))) faults.push(`${s.kind}: false: “${t}” (${where})`)
      count++
    }
  }
  for (const { id: reader } of rules.readers) {
    const list = rules.findNews(c, reader)
    for (const s of list) {
      const forms = [...kinds[s.kind](s), ...common(s)]
      for (const text of [s.head, s.stand, ...s.text]) if (text) check(s, text, forms, atlas.name)
      const last = rules.angle(c, s, reader)
      if (last && !/^What is /.test(last)) check(s, last, angle(s), `${atlas.name}, ${reader}`)
      // Words that a reader must never see, and grammar for one and for many
      const all = [
        s.head,
        s.stand,
        ...s.text,
        last,
        s.bill,
        s.rule,
        s.sum,
        ...s.marks.map((m) => m[1]),
        ...rules.why(s, reader),
      ]
        .filter(Boolean)
        .map(rules.plain)
        .join(' | ')
      if (broken.test(all)) faults.push(`${s.kind}: “${broken.exec(all)[0]}” in ${all}`)
      if (!(s.size >= 1 && s.size <= 100 && s.nodes.length))
        faults.push(`${s.kind}: size ${s.size}, ${s.nodes.length} nodes`)
      found.add(s.kind)
    }
    assert.equal(new Set(list.map((s) => s.kind)).size, list.length)
  }
  assert.deepEqual(faults, [])
  return { count, kinds: found }
}
/** The forms for new, gone, moved and renamed capabilities. */
function family(fresh, gone, moved, named, was, leaf, same) {
  return [
    [
      '^On the map of capabilities, (.+)$',
      (m) => {
        const n = (r) => {
          const x = r.exec(m[1])
          return x ? N(x[1]) : 0
        }
        return (
          n(/(\w+) arrives?/) === fresh.length &&
          n(/(\w+) leaves?/) === gone.length &&
          n(/(\w+) moves? house/) === moved.length &&
          n(/(\w+) (?:has a new name|have new names)/) === named.length
        )
      },
    ],
    ['^New: (.+)\\.$', (m) => same(m[1], fresh)],
    [
      '^Gone: (.+)\\.$',
      (m) =>
        m[1] ===
        names(
          gone.map((l) => l.name),
          8,
        ),
    ],
    [
      `^${$} moved from (.+) to (.+)\\.$`,
      (m) => {
        const l = leaf(m[1])
        return (
          moved.includes(l) &&
          (was(l).parent?.name ?? 'the top level') === m[2] &&
          (l.parent?.name ?? 'the top level') === m[3]
        )
      },
    ],
    ['^(\\w+) more moved\\.$', (m) => N(m[1]) === moved.length - 3],
    [
      `^‘(.+)’ is now ${$}\\.$`,
      (m) => {
        const l = leaf(m[2])
        return named.includes(l) && was(l).name === m[1]
      },
    ],
  ]
}

/** Reads the special edition: two versions of a model. The versions keep their ids, so a pair is an id in both. */
function special(before, after, { now, place = 'organisation' } = {}) {
  const c = rules.newsroom(after, { place, month: now }),
    o = rules.newsroom(before, { place, month: now }),
    d = rules.differences(o, c)
  const F = facts(after, c.now),
    O = facts(before, o.now),
    twin = (l) => before.leaves.find((x) => x.id === l.id),
    kept = after.leaves.filter(twin)
  const near = (a, b, digits = 1) => close(a, b, digits === 2 && F.top !== 5 ? 1 : digits),
    money = (s) => Number(s.replace(/[€,]/g, '').replace(/m| million.*$/g, ''))
  const fresh = after.leaves.filter((l) => !twin(l)),
    gone = before.leaves.filter((l) => !after.leaves.some((x) => x.id === l.id)),
    leaf = (id) => after.leaves.find((l) => l.id === id)
  const moves = (k) =>
    kept
      .map((l) => ({ l, was: O[k](twin(l)), is: F[k](l) }))
      .filter((x) => known(x.was) && known(x.is) && x.was !== x.is && F.has(F[k]).length)
  const same = (text, list) => {
    const { marks, count } = listOf(text),
      ids = list.map((x) => x.id)
    return count === list.length && marks.every((id) => ids.includes(id))
  }
  const cash = '([€\\d.,]+(?: million| kDKK)?m?)',
    yr = '(?: a year)?',
    at = '(?:level )?([\\d.]+)(?: per cent| of \\d+)?',
    goal = '[a-z]+'
  const step = (s) => {
    if (s === 'half a level') return 0.5
    const m = /^(\w+) and a half levels$/.exec(s)
    return m ? N(m[1]) + 0.5 : N(/^([\w.,]+) (?:levels?|points?)$/.exec(s)[1])
  }
  /** “«c:x» (2 to 3)” for each change, with the values of the models. */
  const changes = (k, text, list) =>
    same(
      text.replace(/ \([^)]*\)/g, ''),
      list.map((x) => x.l),
    ) &&
    [...text.matchAll(/«c:([^»]+)» \(([\d.,]+) to ([\d.,]+)\)/g)].every(([, id, a, b]) => {
      const x = list.find((y) => y.l.id === id)
      return near(N(a), x.was, k === 'C' ? 1 : 2) && near(N(b), x.is, k === 'C' ? 1 : 2)
    })
  const shifts = F.all
    .map((p) => [p, O.all.find((x) => x.id === p.id)])
    .filter(([p, q]) => q && (F.from(p) !== O.from(q) || F.to(p) !== O.to(q)))
  const newItems = (r) => {
    const a = [...after.sets.values()].find((s) => s.role === r)?.items.filter((i) => i.nodes.length) ?? [],
      b = [...before.sets.values()].find((s) => s.role === r)?.items.filter((i) => i.nodes.length) ?? []
    return [
      a.filter((x) => !b.some((y) => y.id === x.id)),
      b.filter((x) => !a.some((y) => y.id === x.id)),
      a.map((x) => [x, b.find((y) => y.id === x.id)]).filter(([, y]) => y),
    ]
  }
  const [P1, P0] = newItems('programmes'),
    [S1, S0, S] = newItems('systems'),
    states = S.filter(
      ([x, y]) =>
        (x.state ?? '').toLowerCase().replace(/\W/g, '') !==
        (y.state ?? '').toLowerCase().replace(/\W/g, ''),
    )
  const late = (g) =>
    `${g === 1 || g === -1 ? 'one month' : `${zero[Math.abs(g)] ?? Math.abs(g)} months`} ${g > 0 ? 'later' : 'earlier'}`
  const key = (k) => `${k.from.id}>${k.to.id}`,
    both = (k) => [k.from, k.to].every((x) => kept.some((l) => l.id === x.id)),
    wires = [after, before].map((x) => new Set(x.links.filter(both).map(key))),
    newWires = [...wires[0]].filter((k) => !wires[1].has(k)),
    oldWires = [...wires[1]].filter((k) => !wires[0].has(k))
  const pairsIn = (t) => [...t.matchAll(/«c:([^»]+)» to «c:([^»]+)»/g)].map((m) => `${m[1]}>${m[2]}`)
  const more = (t) => N(/and (\w+) more$/.exec(t)?.[1] ?? 'no')
  const checked = kept
    .map((l) => ({ l, was: O.checked(twin(l)), is: F.checked(l) }))
    .filter((x) => x.was < x.is)
  const climb = (sign) => (s) => {
    const list = moves('M').filter((x) => Math.sign(x.is - x.was) === sign),
      most = Math.max(...list.map((x) => Math.abs(x.is - x.was))),
      top = list.filter((x) => Math.abs(Math.abs(x.is - x.was) - most) < 1e-6),
      l = leaf(s.subject),
      v = list.find((x) => x.l === l),
      two = kept.filter((x) => known(F.M(x)) && known(O.M(twin(x))))
    return [
      [
        `^(.+) (?:climbs|falls) from ${at} to ${at}$`,
        (m) =>
          list.length === 1 &&
          m[1] === l.short &&
          near(Number(m[2]), v.was, 2) &&
          near(Number(m[3]), v.is, 2),
      ],
      [
        '^(\\w+) capabilities (?:climb|fall)(?:, and (.+) (?:climbs|falls) the most)?$',
        (m) =>
          N(m[1]) === list.length && (m[2] ? top.length === 1 && top[0].l.short === m[2] : top.length > 1),
      ],
      [
        `^It goes from ${at} to ${at}\\.$`,
        (m) => top.length === 1 && near(Number(m[1]), top[0].was, 2) && near(Number(m[2]), top[0].is, 2),
      ],
      [
        '^The largest step is (.+), in (each of them|.+)\\.$',
        (m) => near(step(m[1]), most, 2) && (m[2] === 'each of them') === (top.length === list.length),
      ],
      [`^It is (.+) below its ${goal}\\.$`, (m) => list.length === 1 && near(step(m[1]), F.gap(l), 2)],
      [`^It is on ${goal}\\.$`, () => list.length === 1 && F.gap(l) <= 0],
      ['^The changes: (.+)\\.$', (m) => changes('M', m[1], list)],
      [
        `^(\\w+) of them reach(?:es)? (?:its|their) ${goal}\\.$`,
        (m) => N(m[1]) === list.filter((x) => F.gap(x.l) <= 0 && O.gap(twin(x.l)) > 0).length,
      ],
      [
        `^(?:It was|(\\w+) of them w(?:as|ere)) on ${goal} before\\.$`,
        (m) => (m[1] ? N(m[1]) : 1) === list.filter((x) => F.gap(x.l) > 0 && O.gap(twin(x.l)) <= 0).length,
      ],
      [
        '^The average of the (\\w+) capabilit\\w+ with a value in both versions was ([\\d.]+) and is now ([\\d.]+)\\.$',
        (m) =>
          N(m[1]) === two.length &&
          near(
            Number(m[2]),
            avg(two, (x) => O.M(twin(x))),
            2,
          ) &&
          near(Number(m[3]), avg(two, F.M), 2),
      ],
    ]
  }
  const easy = moves('T').filter(
      (x) =>
        x.is < x.was &&
        F.M(x.l) !== undefined &&
        O.M(twin(x.l)) !== undefined &&
        x.was > F.M(x.l) &&
        x.is <= F.M(x.l) &&
        !moves('M').some((y) => y.l === x.l),
    ),
    aims = moves('T').filter((x) => !easy.some((y) => y.l === x.l)),
    costs = moves('C'),
    net = add(costs, (x) => x.is - x.was)
  const kinds = {
    up: climb(1),
    down: climb(-1),
    easy: () => [
      [
        `^(.+) reach(?:es)? (?:its|their) ${goal}: the ${goal} came down$`,
        (m) => (easy.length === 1 ? m[1] === easy[0].l.short : N(m[1].split(' ')[0]) === easy.length),
      ],
      ['^The \\w+ did not change\\.$', () => easy.every((x) => F.M(x.l) === O.M(twin(x.l)))],
      [
        `^The ${goal} of ${$} was ([\\d.]+) and is now ([\\d.]+)\\.$`,
        (m) => {
          const x = easy.find((y) => y.l.id === m[1])
          return near(Number(m[2]), x.was, 2) && near(Number(m[3]), x.is, 2)
        },
      ],
      [`^The capability is still at ${at}\\.$`, (m) => easy.some((x) => near(Number(m[1]), F.M(x.l), 2))],
    ],
    aim: () => [
      [
        `^The ${goal} of (.+) moves from ([\\d.]+) to ([\\d.]+)$`,
        (m) =>
          aims.length === 1 &&
          m[1] === aims[0].l.short &&
          near(Number(m[2]), aims[0].was, 2) &&
          near(Number(m[3]), aims[0].is, 2),
      ],
      [`^(\\w+) capabilities have a new ${goal}$`, (m) => N(m[1]) === aims.length],
      ['^It is now (.+) below it\\.$', (m) => near(step(m[1]), F.gap(aims[0].l), 2)],
      ['^It has reached it\\.$', () => F.gap(aims[0].l) <= 0],
      ['^All of them go (up|down)\\.$', (m) => aims.every((x) => (m[1] === 'up') === x.is > x.was)],
      [
        '^(\\w+) go(?:es)? up, and (\\w+) go(?:es)? down\\.$',
        (m) =>
          N(m[1]) === aims.filter((x) => x.is > x.was).length &&
          N(m[2]) === aims.filter((x) => x.is < x.was).length,
      ],
      ['^(«.+)\\.$', (m) => changes('T', m[1], aims)],
    ],
    bill: () => [
      [
        `^(.+) costs ${cash}${yr} (more|less) than before$`,
        (m) =>
          costs.length === 1 &&
          m[1] === costs[0].l.short &&
          near(money(m[2]), Math.abs(net)) &&
          (m[3] === 'more') === net > 0,
      ],
      [
        `^(\\w+) capabilities have a new cost, and together they cost ${cash} (more|less)$`,
        (m) =>
          N(m[1]) === costs.length && near(money(m[2]), Math.abs(net)) && (m[3] === 'more') === net > 0,
      ],
      [
        '^Money moves between (\\w+) capabilities, and the total stays the same$',
        (m) => N(m[1]) === costs.length && Math.abs(net) < 1e-6,
      ],
      [
        `^It was ${cash}, and it is now ${cash}\\.$`,
        (m) => near(money(m[1]), costs[0].was) && near(money(m[2]), costs[0].is),
      ],
      [
        `^The largest change is in (.+): from ${cash} to ${cash}\\.$`,
        (m) =>
          costs.some(
            (x) =>
              x.l.short === m[1] &&
              near(money(m[2]), x.was) &&
              near(money(m[3]), x.is) &&
              costs.every((y) => Math.abs(y.is - y.was) <= Math.abs(x.is - x.was) + 1e-6),
          ),
      ],
      ['^The changes: (.+)\\.$', (m) => changes('C', m[1], costs)],
      [
        `^All capabilities together cost ${cash}${yr} now\\.$`,
        (m) => near(money(m[1]), add(after.leaves, F.C)),
      ],
      [`^Before, it was ${cash}\\.$`, (m) => near(money(m[1]), add(before.leaves, O.C))],
      [
        '^These two totals count the capabilities that are new or gone too\\.$',
        () => fresh.length + gone.length > 0,
      ],
    ],
    weight: () => [
      [
        '^(.+) is (more|less) important than before$',
        (m) => {
          const [x, ...rest] = moves('I')
          return !rest.length && m[1] === x.l.short && (m[2] === 'more') === x.is > x.was
        },
      ],
      ['^(\\w+) capabilities have another importance than before$', (m) => N(m[1]) === moves('I').length],
      [
        '^The importance of (.+) was ([\\d.]+) and is now ([\\d.]+) of \\d+\\.$',
        (m) =>
          moves('I').some(
            (x) => x.l.short === m[1] && near(Number(m[2]), x.was, 2) && near(Number(m[3]), x.is, 2),
          ),
      ],
      ['^The changes: (.+)\\.$', (m) => changes('I', m[1], moves('I'))],
    ],
    tree: () =>
      family(
        fresh,
        gone,
        kept.filter((l) => twin(l).parent?.id !== l.parent?.id),
        kept.filter((l) => twin(l).name !== l.name),
        twin,
        leaf,
        same,
      ).concat([
        ['^The model has (\\w+) capabilit\\w+ now\\.$', (m) => N(m[1]) === after.leaves.length],
        ['^Before, it had (\\w+)\\.$', (m) => N(m[1]) === before.leaves.length],
      ]),
    wires: () => [
      [
        '^(.+) (now|no longer) needs (.+)$',
        (m) => {
          const k = (m[2] === 'now' ? newWires : oldWires)[0].split('>')
          return (
            newWires.length + oldWires.length === 1 &&
            leaf(k[0]).short === m[3] &&
            leaf(k[1]).short === m[1]
          )
        },
      ],
      [
        '^(\\w+) (new )?links?(?: between capabilities)?(?: (?:is|are) gone)?$',
        (m) => N(m[1]) === (m[2] ? newWires : oldWires).length && !(m[2] ? oldWires : newWires).length,
      ],
      [
        '^(\\w+) links? (?:is|are) new, and (\\w+) (?:is|are) gone$',
        (m) => N(m[1]) === newWires.length && N(m[2]) === oldWires.length,
      ],
      [
        '^The page compared the links between the (\\w+) capabilities that both versions have\\.$',
        (m) => N(m[1]) === kept.length,
      ],
      [
        '^(New, from the supplier|Gone): (.+)\\.$',
        (m) => {
          const list = m[1] === 'Gone' ? oldWires : newWires,
            said = pairsIn(m[2])
          return said.length + more(m[2]) === list.length && said.every((k) => list.includes(k))
        },
      ],
    ],
    dates: () => [
      [
        '^(.+) (starts|ends) (.+ (?:later|earlier))$',
        (m) => {
          const [p, q] = shifts[0],
            f = m[2] === 'starts' ? 'from' : 'to'
          return shifts.length === 1 && p.name === m[1] && late(F[f](p) - O[f](q)) === m[3]
        },
      ],
      ['^(\\w+) [\\w ]+ have new months$', (m) => N(m[1]) === shifts.length],
      [
        '^(.+) has (other months than before|no months any more)$',
        (m) => {
          const [p] = shifts[0]
          return (
            shifts.length === 1 &&
            p.name === m[1] &&
            !known(F.from(p)) &&
            !known(F.to(p)) === /^no/.test(m[2])
          )
        },
      ],
      [
        '^(\\w+) new [\\w ]+?(?:, and (\\w+) (?:is|are) gone)?$',
        (m) => N(m[1]) === P1.length && N(m[2] ?? 'no') === P0.length && !shifts.length,
      ],
      ['^(\\w+) [\\w ]+? (?:is|are) gone$', (m) => N(m[1]) === P0.length && !P1.length],
      [
        '^This touches (\\w+) capabilit\\w+\\.$',
        (m) => N(m[1]) === new Set([...shifts.map((x) => x[0]), ...P1].flatMap((p) => p.nodes)).size,
      ],
      [
        `^${$} ((?:starts|ends|now|has) .+)\\.$`,
        (m) => {
          const [p, q] = shifts.find(([x]) => x.id === m[1]),
            said = [
              ...m[2].matchAll(
                /(starts|ends) in (\w+ \d+), (.+?) than before|now has an? (start|end), in (\w+ \d+)|has no (start|end) now, and it was in (\w+ \d+)/g,
              ),
            ]
          return (
            said.length === (F.from(p) !== O.from(q)) + (F.to(p) !== O.to(q)) &&
            said.every(([, verb, month, by, fresh, at, lost, was]) => {
              const f = /start/.test(verb ?? fresh ?? lost) ? 'from' : 'to'
              return verb
                ? F[f](p) === monthNo(month) && late(F[f](p) - O[f](q)) === by
                : fresh
                  ? F[f](p) === monthNo(at) && O[f](q) === undefined
                  : O[f](q) === monthNo(was) && F[f](p) === undefined
            })
          )
        },
      ],
      ['^New: (.+)\\.$', (m) => same(m[1], P1)],
      ['^Gone: (.+)\\.$', (m) => m[1] === names(P0.map((x) => x.name))],
    ],
    state: () => [
      [
        '^(.+) is now (.+)$',
        (m) => {
          const [x] = states[0]
          return (
            states.length === 1 &&
            x.name === m[1] &&
            (x.state ? m[2] !== 'without a state' : m[2] === 'without a state') &&
            { 'at the end of support': /^end/i, ageing: /^age?ing$/i }[m[2]]?.test(x.state) !== false &&
            (/^(at|ageing|without)/.test(m[2]) || m[2] === `‘${x.state}’`)
          )
        },
      ],
      ['^(\\w+) [\\w ]+ have another state$', (m) => N(m[1]) === states.length],
      [
        '^(\\w+) new [\\w ]+?(?:, and (\\w+) (?:is|are) gone)?$',
        (m) => N(m[1]) === S1.length && N(m[2] ?? 'no') === S0.length && !states.length,
      ],
      ['^(\\w+) [\\w ]+? (?:is|are) gone$', (m) => N(m[1]) === S0.length && !S1.length],
      [
        '^This touches (\\w+) capabilit\\w+\\.$',
        (m) => N(m[1]) === new Set([...states.map((x) => x[0]), ...S1].flatMap((p) => p.nodes)).size,
      ],
      [
        `^${$} (?:was ‘(.+)’|had no state) and (?:is now ‘(.+)’|has no state now)\\.$`,
        (m) => {
          const [x, y] = states.find(([z]) => z.id === m[1])
          return y.state === m[2] && x.state === m[3]
        },
      ],
      ['^It carries (\\w+) capabilit\\w+\\.$', (m) => states.some(([x]) => x.nodes.length === N(m[1]))],
      ['^New: (.+)\\.$', (m) => same(m[1], S1)],
      ['^Gone: (.+)\\.$', (m) => m[1] === names(S0.map((x) => x.name))],
    ],
    checks: () => [
      [
        '^(.+) ha(?:s|ve) a new assessment(, and nothing moved)?$',
        (m) =>
          (checked.length === 1 ? m[1] === checked[0].l.short : N(m[1].split(' ')[0]) === checked.length) &&
          (!m[2] ||
            checked.every(
              (x) => F.M(x.l) === undefined || O.M(twin(x.l)) === undefined || F.M(x.l) === O.M(twin(x.l)),
            )),
      ],
      [
        '^The \\w+ changed for (it|all of them|\\w+ of them)\\.$',
        (m) => {
          const n = checked.filter((x) => moves('M').some((y) => y.l === x.l)).length
          return m[1] === 'it'
            ? n === 1 && checked.length === 1
            : /^all/.test(m[1])
              ? n === checked.length
              : N(m[1].split(' ')[0]) === n
        },
      ],
      [
        '^The \\w+ is the same as before\\.$',
        () => checked.every((x) => !moves('M').some((y) => y.l === x.l)),
      ],
      [
        `^${$} waited the longest: its last assessment was in (\\w+ \\d+)\\.$`,
        (m) => {
          const x = checked.find((y) => y.l.id === m[1])
          return x.was === monthNo(m[2]) && checked.every((y) => y.was >= x.was)
        },
      ],
      ['^The others: (.+)\\.$', (m) => listOf(m[1]).count === checked.length - 1],
    ],
    lists: () => {
      const list = ['products', 'journeys', 'systems', 'programmes', 'units'].flatMap((r) => {
        const [a, b, t] = newItems(r),
          at = (x) => x.nodes.map((l) => l.id).filter((id) => kept.some((l) => l.id === id)),
          other = t
            .map(([x, y]) => ({
              x,
              y,
              a: at(x).filter((i) => !at(y).includes(i)),
              b: at(y).filter((i) => !at(x).includes(i)),
            }))
            .filter((z) => z.a.length + z.b.length)
        return /pro.*mes|sys/.test(r)
          ? other
          : [...other, ...a.map((x) => ({ x })), ...b.map((y) => ({ y }))]
      })
      const by = (name) => list.filter((z) => (z.x ?? z.y).name === name),
        all = (t, ids) => {
          const l = listOf(t ?? '')
          return l.count === (ids?.length ?? 0) && l.marks.every((i) => ids.includes(i))
        }
      return [
        [
          '^The [\\w ]+ ‘(.+)’ (?:is (new|gone)|has other capabilities than before)$',
          (m) =>
            list.length === 1 &&
            by(m[1]).some((z) => (m[2] === 'new' ? !z.y : m[2] === 'gone' ? !z.x : z.a)),
        ],
        ['^(\\w+) [\\w ,]+ changed$', (m) => N(m[1]) === list.length],
        [
          '^This touches (\\w+) capabilit\\w+\\.$',
          (m) =>
            N(m[1]) ===
            new Set(list.flatMap((z) => (z.a ? [...z.a, ...z.b] : (z.x?.nodes.map((l) => l.id) ?? []))))
              .size,
        ],
        [
          '^The [\\w ]+ ‘(.+)’ is (new|gone)\\.$',
          (m) => by(m[1]).some((z) => (m[2] === 'new' ? !z.y : !z.x)),
        ],
        [
          '^The [\\w ]+ ‘(.+)’ now (?:needs|has) (?!.*no longer)(.+)\\.$',
          (m) => by(m[1]).some((z) => z.a && all(m[2], z.a) && !z.b.length),
        ],
        [
          '^The [\\w ]+ ‘(.+)’ no longer (?:needs|has) (.+)\\.$',
          (m) => by(m[1]).some((z) => z.a && all(m[2], z.b) && !z.a.length),
        ],
        [
          '^The [\\w ]+ ‘(.+)’ now (?:needs|has) (.+), and no longer (.+)\\.$',
          (m) => by(m[1]).some((z) => z.a && all(m[2], z.a) && all(m[3], z.b)),
        ],
        ['^(\\w+) more changed\\.$', (m) => N(m[1]) === list.length - 4],
      ]
    },
    known: () => {
      const now = (k) =>
          k === 'checked'
            ? 'assessed'
            : { M: 'maturity', T: 'target', I: 'importance', C: 'cost', A: 'advantage' }[k],
        label = (k) =>
          (
            F.role(now(k), k === 'checked' ? 'date' : 'number') ??
            O.role(now(k), k === 'checked' ? 'date' : 'number')
          )?.label
      const only = (f, g) =>
          ['M', 'T', 'I', 'C', 'A', 'checked']
            .map((k) => [
              label(k),
              kept.filter(
                (l) =>
                  known(f === F ? f[k](l) : f[k](twin(l))) && !known(g === F ? g[k](l) : g[k](twin(l))),
              ).length,
            ])
            .filter((x) => x[1]),
        came = only(F, O),
        went = only(O, F),
        n = (list) => add(list, (x) => x[1])
      const said = (t, list) =>
        t
          .split(/, and (?=[A-Z])|, (?=[A-Z])| and (?=[A-Z])/)
          .map((x) => /^(.+) for (\w+) capabilit/.exec(x))
          .every(
            (x, i, a) => a.length === list.length && list.some(([l, k]) => l === x[1] && k === N(x[2])),
          )
      return [
        ['^The model knows more than before: (\\w+) new values?$', (m) => N(m[1]) === n(came) && !n(went)],
        [
          '^The model knows less than before: (\\w+) values? (?:is|are) gone$',
          (m) => N(m[1]) === n(went) && !n(came),
        ],
        [
          '^(\\w+) values? (?:is|are) new, and (\\w+) (?:is|are) gone$',
          (m) => N(m[1]) === n(came) && N(m[2]) === n(went),
        ],
        ['^The other stories compare only the values that both versions have\\.$', () => true],
        ['^New: (.+)\\.$', (m) => said(m[1], came)],
        ['^Gone: (.+)\\.$', (m) => said(m[1], went)],
      ]
    },
    same: () => [
      [
        '^Nothing changed, and that is the news$',
        () => {
          const [a, b] = [before, after].map((x) =>
            JSON.stringify([
              x.leaves.map((l) => [l.name, l.parent?.name, l.data]),
              x.links.map(key).sort(),
              [...x.sets.values()].map((y) =>
                y.items.map((i) => [i.name, i.state, i.start, i.nodes.map((l) => l.id)]),
              ),
            ]),
          )
          return a === b
        },
      ],
      [
        '^The paper compared (\\w+) capabilities in two versions, and found no difference\\.$',
        (m) => N(m[1]) === kept.length,
      ],
      [
        '^It looked at the names, ([\\w,]+) values?, (\\w+) links? and the lists of the model\\.$',
        (m) =>
          N(m[2]) === [...wires[0]].filter((k) => wires[1].has(k)).length &&
          N(m[1]) ===
            add(
              kept,
              (l) =>
                ['M', 'T', 'I', 'C', 'A', 'checked'].filter((k) => known(F[k](l)) && known(O[k](twin(l))))
                  .length,
            ),
      ],
      [
        '^Either nothing happened, or nobody wrote it down\\.$',
        () => JSON.stringify(before.input) === JSON.stringify(after.input),
      ],
      [
        '^But the two texts are not the same\\.$',
        () => JSON.stringify(before.input) !== JSON.stringify(after.input),
      ],
      [
        '^The difference is in a part that the paper does not compare, such as a description, a load or the delay of a link\\.$',
        () => true,
      ],
    ],
  }
  const faults = []
  let count = 0
  const list = rules.findChanges(c, o, d)
  for (const s of list) {
    for (const text of [s.head, s.stand, ...s.text].filter(Boolean))
      for (const t of sentences(exact(text))) {
        const hits = kinds[s.kind](s)
          .map(([form, right]) => [pattern(form).exec(t), right])
          .filter(([m]) => m)
        if (!hits.length) faults.push(`${s.kind}: no check for “${t}” (${after.name})`)
        else if (!hits.some(([m, right]) => right(m)))
          faults.push(`${s.kind}: false: “${t}” (${after.name})`)
        count++
      }
    const all = [s.head, s.stand, ...s.text, s.bill, ...rules.why(s, 'ceo')]
      .filter(Boolean)
      .map(rules.plain)
      .join(' | ')
    if (broken.test(all)) faults.push(`${s.kind}: “${broken.exec(all)[0]}” in ${all}`)
  }
  const rows = rules.changeTable(c, d)
  if (!!rows.length !== rules.changesOf(d) > 0 || (list[0]?.kind === 'same') !== !rows.length)
    faults.push('the table and the stories do not agree')
  if (rows.flat().some((x) => typeof x !== 'string' || broken.test(rules.plain(x))))
    faults.push('a cell of the table is broken')
  assert.deepEqual(faults, [])
  return { count, kinds: new Set(list.map((s) => s.kind)) }
}

/** Reads the small parts of the paper: the notices, the weather, the market and the league table. */
function parts2(atlas, { now } = {}) {
  const c = rules.newsroom(atlas, { month: now }),
    F = facts(atlas, c.now),
    faults = []
  const item = (id) => F.all.find((x) => x.id === id),
    leaf = (id) => F.L.find((l) => l.id === id),
    ids = (t) => listOf(t).marks
  const say = (what, ok) => ok || faults.push(`${what} (${atlas.name}, ${rules.monthYear(c.now)})`)
  const soon = (f) => F.timed.filter((p) => F[f](p) >= F.now && F[f](p) <= F.now + 3),
    old = F.L.filter((l) => F.now - F.checked(l) > 12)
  let count = 0
  const months = (f, t) => {
    const list = [...t.matchAll(/In (\w+ \d+): (.+?)\.(?= In |$)/g)].map(([, m, who]) => [
      monthNo(m),
      ids(who),
    ])
    return (
      list.flatMap((x) => x[1]).length === soon(f).length &&
      list.every(
        ([m, who]) =>
          who.every((id) => F[f](item(id)) === m) &&
          soon(f).filter((p) => F[f](p) === m).length === who.length,
      )
    )
  }
  const wait = (f, t) => {
    const m = /«p:([^»]+)», in (\w+ \d+)\.$/.exec(t),
      list = F.timed.filter((p) => F[f](p) >= F.now)
    return (
      !soon(f).length && F[f](item(m[1])) === monthNo(m[2]) && list.every((p) => F[f](p) >= monthNo(m[2]))
    )
  }
  const notes = rules.notices(c).map(([title, text]) => [title, exact(text)])
  for (const [title, t] of notes) {
    count++
    const right = {
      Starting: () =>
        /^In/.test(t)
          ? months('from', t)
          : / starts after /.test(t)
            ? F.timed.every((p) => F.from(p) <= F.now)
            : wait('from', t),
      Ending: () => (/^In/.test(t) ? months('to', t) : wait('to', t)),
      Wanted: () =>
        /^Nobody/.test(t)
          ? !old.length &&
            (/All (\d+) known/.test(t)
              ? Number(/All (\d+) known/.exec(t)[1]) ===
                F.L.filter((l) => F.checked(l) !== undefined).length
              : F.L.every((l) => F.checked(l) !== undefined))
          : listOf(t.replace(/ \([^)]*\)/g, '').replace(/\.$/, '')).count === old.length &&
            [...t.matchAll(/«c:([^»]+)» \((?:the last one is )?(\d+) months/g)].every(
              ([, id, n]) => F.now - F.checked(leaf(id)) === Number(n),
            ),
      Born: () =>
        listOf(/^(.+?)(?: since ‘.+’)?\.$/.exec(t)[1]).count ===
        F.L.filter((l) => !atlas.baseline.leaves.some((x) => x.id === l.id)).length,
      'Moved house': () =>
        ids(t).every(
          (id) => atlas.baseline.leaves.find((l) => l.id === id).parent.name !== leaf(id).parent.name,
        ),
      'New name': () =>
        ids(t).every((id) =>
          t.includes(`${atlas.baseline.leaves.find((l) => l.id === id).name} is now «c:${id}»`),
        ),
      Alone: () => {
        const alone = F.L.filter((l) => !atlas.links.some((k) => k.from === l || k.to === l))
        return (
          listOf(t.split('. The model')[0]).count === alone.length &&
          ids(t).every((id) => alone.includes(leaf(id)))
        )
      },
      Lost: () => atlas.issues.some((x) => x.code === 'unknown-capability' && t.includes(x.id)),
    }[title]
    say(`${title}: ${t}`, right?.())
  }
  const w = rules.weather(c)
  if (w) {
    const { rows, limit } = F.load,
      n = rows[0].v.length
    say(
      'the line of the weather',
      w.line.length === n &&
        w.line.every(
          (p, k) =>
            p.value === Math.max(...rows.map((x) => x.v[(k + w.from) % n])) &&
            rows.find((x) => x.g === p.g).v[p.at] === p.value,
        ),
    )
    for (const t of w.say.map(exact)) {
      count++
      const [m, value] = [/^(\w+): /.exec(t)?.[1], Number(/([\d.]+) per cent/.exec(t)?.[1])],
        g = atlas.groups.find((x) => x.id === ids(t)[0])
      if (m) {
        const month = monthNames.indexOf(m),
          over = rows.filter((x) => F.peak(x.g, month) > limit),
          top = Math.max(...rows.map((x) => F.peak(x.g, month)))
        say(
          t,
          near2(value, top) &&
            F.peak(g, month) === top &&
            (/calm/.test(t)
              ? !over.length
              : over.length ===
                (/over (\w+) \w+, most/.test(t) ? N(/over (\w+) \w+, most/.exec(t)[1]) : 1)),
        )
      } else if (/^The highest/.test(t))
        say(
          t,
          near2(value, Math.max(...w.line.map((x) => x.value))) &&
            rows.find((x) => x.g === g).v[Number(/(\d\d):00/.exec(t)?.[1] ?? 0)] ===
              Math.max(...w.line.map((x) => x.value)),
        )
      else
        say(
          t,
          value === limit &&
            (/^No/.test(t)
              ? w.line.every((x) => x.value <= limit)
              : N(/in (\w+) of the/.exec(t)[1]) === w.line.filter((x) => x.value > limit).length),
        )
    }
    say(
      'the starts under the weather',
      w.starts.every((k, i) => k === F.timed.filter((p) => F.from(p) === F.now + i).length),
    )
  }
  const m = rules.market(c)
  if (m) {
    const list = F.has(F.C).filter((l) => F.C(l) > 0),
      least = Math.min(...m.rows.map((r) => F.C(r.l)))
    say(
      'the market has the highest costs',
      list.filter((l) => !m.rows.some((r) => r.l === l)).every((l) => F.C(l) <= least) &&
        m.rows.every((r, i) => near2(N(r.cells[0]), F.C(r.l)) && (!i || F.C(m.rows[i - 1].l) >= F.C(r.l))),
    )
    say(m.note, N(/^The (\w+) /.exec(m.note)[1]) === m.rows.length)
  }
  const g = rules.league(c)
  if (g)
    say(
      'the league table',
      g.rows.every((r, i) => {
        const l = r.d.leaves.filter((x) => F.M(x) !== undefined),
          v = avg(l, F.M),
          won = r.d.leaves.filter((x) => F.gap(x) <= 0).length
        return (
          Number(r.cells[0]) === l.length &&
          (r.cells.length < 3 || Number(r.cells[1]) === won) &&
          close(Number(r.cells.at(-1)), v, 2) &&
          (!i || Number(g.rows[i - 1].cells.at(-1)) >= Number(r.cells.at(-1)))
        )
      }),
    )
  const all = [
    ...notes.flat(),
    ...(w?.say ?? []),
    m?.note,
    ...(m?.rows.flatMap((r) => r.cells) ?? []),
    g?.note,
  ]
    .filter(Boolean)
    .map(rules.plain)
    .join(' | ')
  say('broken words: ' + broken.exec(all)?.[0], !broken.test(all))
  assert.deepEqual(faults, [])
  return count
}
const near2 = (a, b) => close(a, b, 1)

// ---- Strange models, made from the samples ----

const every = (model, f) => {
  const walk = (n) => (n.children?.length ? n.children.forEach(walk) : f(n))
  model.roots.forEach(walk)
}
const sets = (model) => Object.values(model.sets ?? {})
const fields = (model, ...roles) =>
  Object.entries(model.measures)
    .filter(([, m]) => roles.includes(m.role))
    .map(([id, m]) => [id, m.domain ?? [0, 20], m])
const numbers = ['maturity', 'target', 'importance', 'cost', 'advantage', 'people']
/** Keeps the capabilities that pass, and drops the links and the places in the sets of all others. */
function keep(model, pass) {
  const kept = new Set()
  const walk = (list) =>
    list.filter((n) =>
      n.children?.length ? (n.children = walk(n.children)).length : pass(n) && kept.add(n.id),
    )
  model.roots = walk(model.roots)
  model.links = model.links?.filter((k) => kept.has(k.from) && kept.has(k.to))
  for (const s of sets(model))
    for (const x of s.items) x.capabilities = x.capabilities?.filter((y) => kept.has(y?.capability ?? y))
  delete model.baseline
}
const strange = {
  'all values equal': (m) =>
    every(m, (n) =>
      fields(m, ...numbers).forEach(([id, [lo, hi]]) => n[id] !== undefined && (n[id] = (lo + hi) / 2)),
    ),
  'two values in all': (m, r) =>
    every(m, (n) =>
      fields(m, ...numbers).forEach(
        ([id, [lo, hi]]) => n[id] !== undefined && (n[id] = r() < 0.5 ? lo + (hi - lo) / 4 : hi),
      ),
    ),
  'everything on target': (m) => {
    const [[a], [b]] = [fields(m, 'maturity')[0] ?? [], fields(m, 'target')[0] ?? []]
    if (a && b) every(m, (n) => (n[a] = n[b]))
  },
  'half of the values missing': (m, r) =>
    every(m, (n) => fields(m, ...numbers, 'risk', 'assessed').forEach(([id]) => r() < 0.5 && delete n[id])),
  'one value for each measure': (m) => {
    let k = 0
    every(
      m,
      (n) =>
        fields(m, ...numbers, 'risk', 'assessed').forEach(([id], i) => k !== i * 2 && delete n[id]) || k++,
    )
  },
  'no values': (m) =>
    every(m, (n) => fields(m, ...numbers, 'risk', 'assessed').forEach(([id]) => delete n[id])),
  'values at random': (m, r) =>
    every(m, (n) =>
      fields(m, ...numbers).forEach(
        ([id, [lo, hi]]) => (n[id] = Number((lo + r() * (hi - lo)).toFixed(r() < 0.5 ? 0 : 2))),
      ),
    ),
  'whole values at random': (m, r) =>
    every(m, (n) =>
      fields(m, ...numbers).forEach(([id, [lo, hi]]) => (n[id] = Math.round(lo + r() * (hi - lo)))),
    ),
  'no target': (m) => every(m, (n) => fields(m, 'target').forEach(([id]) => delete n[id])),
  'no cost at all': (m) => every(m, (n) => fields(m, 'cost').forEach(([id]) => (n[id] = 0))),
  'no links': (m) => {
    m.links = []
  },
  'links without delays': (m) => m.links?.forEach((k) => delete k.delay),
  'some links without delays': (m, r) => m.links?.forEach((k) => r() < 0.4 && delete k.delay),
  'links at random': (m, r) => {
    const ids = []
    every(m, (n) => ids.push(n.id))
    const any = () => ids[Math.floor(r() * ids.length)]
    m.links = [...Array(40)]
      .map(() => ({ from: any(), to: any(), delay: r() < 0.2 ? undefined : Math.round(r() * 60) / 4 }))
      .filter((k) => k.from !== k.to)
  },
  'three links': (m) => {
    m.links = m.links?.slice(0, 3)
  },
  'one circle': (m) => {
    const ids = []
    every(m, (n) => ids.push(n.id))
    m.links = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ].map(([a, b]) => ({ from: ids[a], to: ids[b], delay: 2 }))
  },
  'no sets': (m) => delete m.sets,
  'one item in each set': (m) => sets(m).forEach((s) => (s.items = s.items.slice(0, 1))),
  'two items in each set': (m) => sets(m).forEach((s) => (s.items = s.items.slice(0, 2))),
  'one capability in each item': (m) =>
    sets(m).forEach((s) => s.items.forEach((x) => (x.capabilities = x.capabilities?.slice(0, 1)))),
  'the same capabilities in each item': (m) =>
    sets(m).forEach((s) => s.items.forEach((x) => (x.capabilities = s.items[0].capabilities))),
  'programmes at random': (m, r) =>
    sets(m).forEach((s) =>
      s.items.forEach((x) => {
        if (x.start) {
          const a = 2026 * 12 + 8 + Math.floor(r() * 20),
            b = a + Math.floor(r() * 12)
          x.start = rules.isoMonth(a) + '-01'
          x.end = rules.isoMonth(b) + '-28'
        }
      }),
    ),
  'programmes without dates': (m) =>
    sets(m).forEach((s) =>
      s.items.forEach((x) => {
        delete x.start
        delete x.end
      }),
    ),
  'all programmes in one month': (m) =>
    sets(m).forEach((s) =>
      s.items.forEach((x) => {
        if (x.start) {
          x.start = '2027-01-01'
          x.end = '2027-01-31'
        }
      }),
    ),
  'systems at random': (m, r) =>
    sets(m).forEach((s) =>
      s.items.forEach(
        (x) => (x.state = ['good', 'ageing', 'end', 'retire', 'none', undefined][Math.floor(r() * 6)]),
      ),
    ),
  'no date for the model': (m) => delete m.asOf,
  'three capabilities': (m) => {
    let k = 0
    keep(m, () => k++ < 3)
  },
  'eight capabilities': (m) => {
    let k = 0
    keep(m, () => k++ % 9 === 0 && k < 80)
  },
  'one domain': (m) => {
    m.roots = m.roots.slice(0, 1)
    keep(m, () => true)
  },
  'high load all year': (m) => {
    const walk = (n) => {
      for (const [id] of fields(m, 'load')) if (n[id]) n[id] = n[id].map(() => 120)
      n.children?.forEach(walk)
    }
    m.roots.forEach(walk)
  },
  'low load all year': (m) => {
    const walk = (n) => {
      for (const [id] of fields(m, 'load')) if (n[id]) n[id] = n[id].map(() => 20)
      n.children?.forEach(walk)
    }
    m.roots.forEach(walk)
  },
}
/** The strange version of a model, under its own name. */
function twist(atlas, name, seed = 7) {
  const model = structuredClone(atlas.input),
    r = dice(seed)
  r()
  model.measures ??= Object.fromEntries(
    [...atlas.measures.values()].map(({ id, label, role, type, unit, domain }) => [
      id,
      { label, role, type, unit, domain },
    ]),
  )
  strange[name](model, r)
  model.name = `${atlas.name}, ${name}`
  return createAtlas(model)
}
const small = {
  'only names': ['Name', 'Bread', 'Cake', 'Coffee', 'Tea'],
  'names and needs': [
    'Name\tNeeds',
    'Bread\tFlour',
    'Cake\tFlour; Eggs',
    'Flour\t',
    'Eggs\t',
    'Shop\tBread; Cake',
    'Books\t',
  ],
  'names and maturity': [
    'Name\tMaturity',
    'Bread\t2',
    'Cake\t4',
    'Flour\t2',
    'Eggs\t5',
    'Shop\t3',
    'Books\t',
  ],
  'a small table': [
    'Name\tMaturity\tTarget\tCost\tNeeds',
    'Bread\t2\t4\t10\tFlour',
    'Cake\t4\t4\t3\tFlour; Eggs',
    'Flour\t2\t3\t5\t',
    'Eggs\t5\t4\t5\t',
    'Shop\t3\t3\t20\tBread; Cake',
    'Books\t1\t\t\t',
  ],
}

test('each sentence of the three samples is true, for each reader', () => {
  for (const [place, atlas] of Object.entries(samples)) assert.ok(audit(atlas, { place }).count > 60)
})

test('each sentence stays true in every month of the plan', () => {
  const start = rules.newsroom(samples.bank).start
  for (let k = 1; k < 30; k += 4) audit(samples.bank, { now: start + k, place: 'bank' })
})

test('each sentence stays true in strange models: missing values, ties, one item, no item', () => {
  const kinds = new Set()
  for (const name of Object.keys(strange))
    for (const atlas of Object.values(samples)) audit(twist(atlas, name)).kinds.forEach((k) => kinds.add(k))
  assert.deepEqual(
    Object.keys(rules.reporters).filter((k) => !kinds.has(k)),
    [],
    'kinds of stories that no model gave',
  )
})

test('a small table gives a small paper with true sentences', () => {
  for (const [name, rows] of Object.entries(small)) audit(table(rows))
  assert.equal(rules.fits(table(small['names and needs'])), '')
  assert.equal(rules.fits(table(small['names and maturity'])), '')
  assert.match(rules.fits(table(small['only names'])), /only names/)
})

test('the special edition tells what changed between two versions, and nothing else', () => {
  const kinds = new Set(),
    take = (r) => r.kinds.forEach((k) => kinds.add(k))
  for (const atlas of Object.values(samples)) {
    take(special(createAtlas(rules.olderExample(atlas)), atlas))
    take(special(atlas, createAtlas(rules.olderExample(atlas))))
    take(special(atlas, atlas))
    for (const name of [
      'values at random',
      'half of the values missing',
      'no values',
      'links at random',
      'no links',
      'no sets',
      'two items in each set',
      'programmes at random',
      'systems at random',
      'eight capabilities',
      'everything on target',
      'one domain',
    ]) {
      take(special(twist(atlas, name), atlas))
      take(special(atlas, twist(atlas, name, 11)))
    }
  }
  assert.deepEqual(
    Object.keys(rules.changeReporters).filter((k) => !kinds.has(k)),
    [],
  )
})

test('a table with one domain gives no news about domains, and the reader can calculate a change in cost', () => {
  const shop = (cost) =>
    table(
      [
        'Domain|Capability|Maturity|Target|Cost|Systems',
        `Shop|Buying|2|4|${cost}|Till`,
        'Shop|Selling|3|4|8|Till',
        'Shop|Packing|4|4|2|Till',
        'Shop|Paying|1|4|6|Till',
        'Shop|Moving|2|3|1|Till',
        'Shop|Asking|3|3|2.5|Phone',
        'Shop|Hiring|2|5|1|Phone',
        'Shop|Planning|4|4|1|Sheet',
      ].map((r) => r.replaceAll('|', '\t')),
    )
  const now = rules.newsroom(shop(4.95)),
    news = rules.findNews(now)
  assert.equal(rules.league(now), undefined)
  assert.ok(news.length > 3)
  for (const s of news) assert.doesNotMatch([s.head, s.stand, ...s.text].join(' '), /domain|group/)
  const old = rules.newsroom(shop(3.25)),
    [change] = rules.findChanges(now, old, rules.differences(old, now)),
    [was, is] = /was ([\d.]+), and it is now ([\d.]+)/.exec(change.stand).slice(1).map(Number)
  assert.match(change.head, new RegExp(`costs ${(is - was).toFixed(1)} more`))
})

test('the notices, the weather, the market and the league table are true too', () => {
  for (const atlas of Object.values(samples)) {
    for (let k = 0; k < 36; k += 7) parts2(atlas, { now: 24323 + k })
    for (const name of Object.keys(strange)) parts2(twist(atlas, name))
  }
  for (const rows of Object.values(small)) parts2(table(rows))
})
