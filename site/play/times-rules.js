// The newsroom of The Capability Times, without a page. It finds the news in a model and writes each sentence from the values.
// The page, the printed paper and the tests all use this one newsroom. tests/play-times.test.mjs reads each sentence again
// and calculates each number a second time, so a new sentence here needs a new check there.

// ---- Words ----

const small = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const num = (n) => small[n] ?? n.toLocaleString('en-GB')
export const up = (s) => s.charAt(0).toUpperCase() + s.slice(1)
export const many = (n, one, more = one + 's') => `${num(n)} ${n === 1 ? one : more}`
export const caps = (n) => many(n, 'capability', 'capabilities')
/** The verb for a number. “None of them” takes the verb for one. */
export const is = (n, one = 'is', more = 'are') => (n < 2 ? one : more)
/** A list in a sentence. It gets one more comma when a name in it has its own “and”. */
export const and = (a) =>
  a.length < 2
    ? a.join('')
    : a.slice(0, -1).join(', ') + (a.some((s) => / and /.test(s)) ? ', and ' : ' and ') + a.at(-1)
/** The first names of a list, and how many more there are. */
const some = (a, most = 5) =>
  a.length <= most + 1 ? and(a) : and([...a.slice(0, most), `${num(a.length - most)} more`])
/** Quotation marks. Names that have their own get double ones inside. */
export const quote = (s) => '‘' + s.replace(/‘([^’]*)’/g, '“$1”') + '’'
/** “three of seven”, “16 of 87”. */
const of = (n, m) => `${num(n)} of ${num(m)}`
/** “all seven groups”, “three of the seven groups” or “none of the seven groups”. */
const part = (n, m, word) =>
  n === m
    ? (m === 1 ? 'the only one of the ' : m === 2 ? 'both ' : `all ${num(m)} `) + word
    : `${n ? num(n) : 'none'} of the ${num(m)} ${word}`
/** The same for a group that the sentence before names: “all seven of them”, “both of them”, “three of them” or “none of them”. */
const ofThem = (n, m) => `${n === m ? (m === 2 ? 'both' : `all ${num(m)}`) : n ? num(n) : 'none'} of them`
const lower = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)

const digits8 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 8 })
/** A number for a sentence. A value that is not zero never becomes “0”. */
export function tidy(x, digits = 1) {
  const near = Number(x.toFixed(digits)),
    v = near === 0 && x !== 0 ? Number(x.toPrecision(1)) : near
  return digits8.format(v)
}
export const percent = (x) => {
  const p = Math.round(x * 100)
  return (p === 0 && x > 0 ? 'less than 1' : p === 100 && x < 1 ? 'more than 99' : p) + ' per cent'
}
/** Names in a text are marks, so that the page can make buttons of them: type, id and name between control characters. */
const bare = (s) => String(s).replace(/[\u0000-\u001f]+/g, ' ')
export const ref = (type, id, name) => `\u0001${type}${bare(id)}\u0002${bare(name)}\u0003`
const marks = /\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003/g
export const plain = (text) => text.replace(marks, '$2')
/** The parts of a text: strings, and marks as { type, id, name }. */
export function parts(text) {
  const out = []
  let at = 0
  for (const m of text.matchAll(marks)) {
    if (m.index > at) out.push(text.slice(at, m.index))
    out.push({ type: m[1][0], id: m[1].slice(1), name: m[2] })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push(text.slice(at))
  return out
}

// ---- Time: a month is one number, the months since year 0 ----

export const monthOf = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}/.test(s)
    ? Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1
    : undefined
export const isoMonth = (m) =>
  `${String(Math.floor(m / 12)).padStart(4, '0')}-${String((m % 12) + 1).padStart(2, '0')}`
export const months =
  'January February March April May June July August September October November December'.split(' ')
export const monthName = (m) => months[m % 12]
export const monthYear = (m) => `${monthName(m)} ${Math.floor(m / 12)}`
const hours = (h) =>
  h === 0
    ? 'at once'
    : `after ${h < 1 ? `${tidy(h * 60, 0)} minute${h * 60 === 1 ? '' : 's'}` : Number.isInteger(h) ? many(h, 'hour') : `${tidy(h)} hours`}`

// ---- Numbers from any model ----

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const exact = (x) => Math.round(x * 1e6) / 1e6
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0)
const mean = (a, f) => sum(a, f) / a.length
/** The first item with the highest value. */
const most = (a, f) => a.reduce((x, y) => (x === undefined || f(y) > f(x) ? y : x), undefined)

/** The words for the items of a set: what the model calls them, or the usual word. */
const usual = {
  products: ['product', 'products'],
  journeys: ['journey', 'journeys'],
  systems: ['system', 'systems'],
  programmes: ['programme', 'programmes'],
  units: ['unit', 'units'],
}
function words(set, role) {
  const [one, more] = usual[role],
    label = lower((set?.label ?? '').trim())
  if (!/s$/i.test(label) || label.toLowerCase().endsWith(more)) return { one, many: more }
  if (/\band\b|[,/&]/.test(label)) return { one, many: label }
  return {
    one: label
      .replace(/ies$/, 'y')
      .replace(/(ss|sh|ch|x)es$/, '$1')
      .replace(/([^s])s$/, '$1'),
    many: label,
  }
}
/** States of a system, as in the library: 0 is good, 1 is ageing, 2 is the end, 3 is no system. */
const states = [
  ['old', 'ageing', 'aging', 'amber', 'yellow', 'migrate', 'contain', 'legacy', 'phaseout', 'warning'],
  ['end', 'endofsupport', 'endoflife', 'eliminate', 'red', 'retire', 'retired', 'unsupported', 'sunset'],
  ['none', 'void', 'missing', 'manual', 'nosupport', 'gap'],
]
const word = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
export const stateOf = (s) => states.findIndex((names) => names.includes(word(s.state))) + 1
const ending = (s) => ['end', 'endofsupport', 'endoflife', 'unsupported'].includes(word(s.state))
const verdicts = {
  ours: ['ours', 'keepours', 'keep', 'own', 'a', 'us', 'stay'],
  theirs: ['theirs', 'usetheirs', 'adopt', 'partner', 'b', 'them', 'switch'],
  new: ['new', 'buildnew', 'build', 'replace', 'neither', 'buy'],
}
const verdict = (v) => Object.keys(verdicts).find((k) => verdicts[k].includes(word(v))) ?? 'open'

/** How an amount of money reads: “€11.6 million”, “3.1 million” or “11.4”. */
function money(measure) {
  const unit = (measure?.unit ?? '').trim()
  const [, sign] = [
    [/\beuros?\b|\beur\b|€/i, '€'],
    [/\bdollars?\b|\busd\b|\$/i, '$'],
    [/\bpounds?\b|\bgbp\b|£/i, '£'],
  ].find(([r]) => r.test(unit)) ?? [null, '']
  const rest = sign
    ? unit.replace(/\beuros?\b|\beur\b|€|\bdollars?\b|\busd\b|\$|\bpounds?\b|\bgbp\b|£/gi, '').trim()
    : unit
  return {
    unit,
    sign,
    long: (x, digits) => sign + tidy(x, digits) + (rest ? ` ${rest}` : ''),
    short: (x, digits) =>
      sign + tidy(x, digits) + (sign && rest === 'million' ? 'm' : rest ? ` ${rest}` : ''),
  }
}

/**
 * All that the reporters need to know about a model. `month` is the month of the paper, and `today` is used when the model has no date.
 * `combined`: each capability stands for many smaller ones. Then a link does not say that all of them stop, so there is no news about a stop.
 */
export function newsroom(atlas, { place = 'organization', month, today = 24323, combined = false } = {}) {
  const { leaves, links } = atlas
  const measure = (role, type = 'number') =>
    [...atlas.measures.values()].find((m) => m.role === role && m.type === type)
  const reader = (m) => (n) => (m ? finite(n.data[m.id]) : undefined)
  const by = {}
  for (const role of ['maturity', 'target', 'importance', 'cost', 'advantage', 'people']) {
    const m = measure(role)
    if (m && leaves.some((l) => finite(l.data[m.id]) !== undefined)) by[role] = m
  }
  // A target on another scale than the maturity says nothing about a gap.
  const M = by.maturity,
    ratio = M && by.target ? by.target.domain[1] / M.domain[1] : 1
  if (!M || !(ratio > 0.4 && ratio < 2.5)) delete by.target
  const lo = Math.min(M?.domain[0] ?? 1, by.target?.domain[0] ?? 9e9),
    hi = Math.max(M?.domain[1] ?? 5, by.target?.domain[1] ?? 0),
    isLevel = hi === 5,
    cent = M?.unit === '%'
  const m = reader(by.maturity),
    t = reader(by.target),
    i = reader(by.importance),
    cost = reader(by.cost),
    lead = reader(by.advantage),
    staff = reader(by.people)
  const set = (role) => {
    const s = [...atlas.sets.values()].find((x) => x.role === role && x.items.some((y) => y.nodes.length))
    return s && { ...words(s, role), items: s.items.filter((y) => y.nodes.length), dated: s.dated }
  }
  const assessed = measure('assessed', 'date'),
    age = (l) => (assessed ? monthOf(l.data[assessed.id]) : undefined)
  const dates = leaves.map(age).filter((x) => x !== undefined)
  const own = monthOf(atlas.input.asOf) ?? (dates.length ? Math.max(...dates) : undefined),
    start = own ?? today,
    now = Math.max(start, month ?? start)
  const cash = money(by.cost),
    year =
      by.cost && /year|annual|annum/i.test(`${by.cost.label} ${by.cost.id} ${by.cost.unit}`)
        ? ' a year'
        : ''
  const flat = atlas.groups.every((g) => g.implicit),
    // The library shows the capabilities of a single domain as domains without parts. The paper has no news about those.
    single = atlas.domains.every((d) => !d.children.length)
  const c = {
    atlas,
    place,
    leaves,
    links,
    // A capability directly in a domain is in no group. The library puts it in one with the name of the domain.
    groups: single ? [] : flat ? atlas.groups : atlas.groups.filter((g) => !g.implicit),
    domains: single ? [] : atlas.domains,
    area: flat ? { one: 'domain', many: 'domains' } : { one: 'group', many: 'groups' },
    by,
    m,
    t,
    i,
    cost,
    lead,
    staff,
    cash,
    year,
    now,
    start,
    /** True when the model or its assessments give the date. */
    datedModel: own !== undefined,
    assessed,
    checked: age,
    level: isLevel ? 'level' : lower(M?.label ?? 'value'),
    goal: /^[a-z]+$/i.test(by.target?.label ?? '') ? by.target.label.toLowerCase() : 'target',
    five: (v) =>
      isLevel ? Math.min(hi, Math.max(lo, v)) : 1 + (4 * (Math.min(hi, Math.max(lo, v)) - lo)) / (hi - lo),
    /** A difference as levels on a scale from 1 to 5. */
    step: (g) => (isLevel ? g : (g * 4) / (hi - lo)),
    weight: (l) => {
      const v = i(l)
      if (v === undefined) return undefined
      const [a, b] = by.importance.domain
      return exact(1 + (4 * (Math.min(b, Math.max(a, v)) - a)) / (b - a))
    },
    gap: (l) => {
      const a = m(l),
        b = t(l)
      return a === undefined || b === undefined ? undefined : exact(b - a)
    },
    /** “level 2”, “62 per cent” or “6 of 10”. */
    at: (v) => (isLevel ? `level ${tidy(v, 2)}` : cent ? `${tidy(v)} per cent` : `${tidy(v)} of ${hi}`),
    /** “two and a half levels” or “23 points”. */
    far: (g) => {
      if (!isLevel) return tidy(g) === '1' ? 'one point' : `${tidy(g)} points`
      g = Number(g.toFixed(2)) || g
      if (g === 0.5) return 'half a level'
      if (g % 1 === 0.5 && g < 10) return `${num(Math.floor(g))} and a half levels`
      return Number.isInteger(g) ? many(g, 'level') : `${tidy(g, 2)} levels`
    },
    products: set('products'),
    journeys: set('journeys'),
    systems: set('systems'),
    programmes: set('programmes'),
    units: set('units'),
  }
  // Programmes with months. A programme that ended before the month of the paper covers nothing.
  if (c.programmes) {
    c.programmes.all = c.programmes.items
    c.programmes.items = c.programmes.items
      .map((p) => ({
        ...p,
        from: c.programmes.dated ? floor(p.start) : undefined,
        to: c.programmes.dated ? floor(p.end) : undefined,
      }))
      .filter((p) => !(p.to < now))
    c.programmes.timed = c.programmes.items.filter(
      (p) => p.from !== undefined && p.to !== undefined && p.to >= p.from,
    )
  }
  c.load = loadOf(atlas, c)
  c.stops = reachOf(atlas)
  c.combined = combined
  return c
}
const floor = (x) => (finite(x) === undefined ? undefined : Math.floor(x + 1e-9))

/** The load of each group as a series, with a name for each place in the series. */
function loadOf(atlas, c) {
  const ms = [...atlas.measures.values()].find((x) => x.role === 'load' && x.type === 'series')
  if (!ms) return undefined
  const limit = finite(ms.limit) ?? (ms.unit === '%' ? 100 : undefined)
  const groups = c.groups
    .map((g) => ({ g, values: atlas.value(ms, g) }))
    .filter(
      (x) =>
        Array.isArray(x.values) && x.values.length > 1 && x.values.every((v) => finite(v) !== undefined),
    )
  if (!groups.length || limit === undefined) return undefined
  const n = groups[0].values.length,
    labels = ms.labels ?? []
  if (groups.some((x) => x.values.length !== n)) return undefined
  const kind =
    labels.length === 12 && /^jan/i.test(labels[0]) && n >= 12
      ? 'year'
      : n === 24 &&
          labels.length > 1 &&
          labels.every((l, k) => Number(String(l).split(':')[0]) === (k * 24) / labels.length)
        ? 'day'
        : 'series'
  // A week belongs to the month that has its middle.
  const from = (month) => Math.ceil((month * n) / 12 - 0.5),
    span = (month) => [from(month % 12), from((month % 12) + 1)]
  const peak = (x, month) => Math.max(...x.values.slice(...span(month)))
  /** Where a place in the series is: “in March”, “at 14:00” or “at point 3 of 8”. */
  const when = (k) =>
    kind === 'year'
      ? `in ${months[Math.min(11, Math.floor(((k + 0.5) * 12) / n))]}`
      : kind === 'day'
        ? `at ${String(k).padStart(2, '0')}:00`
        : labels.length === n
          ? `at ${quote(String(labels[k]))}`
          : `at point ${k + 1} of ${n}`
  return {
    label: ms.label,
    limit,
    unit: ms.unit,
    groups,
    n,
    kind,
    labels,
    peak,
    span,
    when,
    value: (v) => tidy(v) + (ms.unit === '%' ? ' per cent' : ms.unit ? ` ${ms.unit}` : ''),
  }
}

/**
 * What a stop of each capability reaches: for each capability the others that feel it, with the hours until then, up to 24 hours.
 * A link without a delay counts as a day when other links have one. When no link has a delay, the time does not count.
 */
export function reachOf(atlas) {
  const timed = atlas.links.some((l) => finite(l.delay) !== undefined),
    out = new Map(atlas.leaves.map((l) => [l.id, []]))
  for (const { from, to, delay } of atlas.links)
    out.get(from.id)?.push([to, timed ? (finite(delay) ?? 24) : 0])
  const found = new Map()
  for (const l of atlas.leaves) {
    const time = new Map([[l, 0]]),
      queue = [l]
    while (queue.length) {
      const at = queue.shift()
      for (const [to, delay] of out.get(at.id) ?? []) {
        const x = exact(time.get(at) + delay)
        if (x <= 24 && x < (time.get(to) ?? 99)) {
          time.set(to, x)
          queue.push(to)
        }
      }
    }
    time.delete(l)
    found.set(l, time)
  }
  return { timed, of: (l) => found.get(l) ?? new Map() }
}

// ---- The reporters: each one looks for one kind of finding and writes it from the values ----

const cap = (n) => ref('c', n.id, n.short)
const grp = (g) => ref('g', g.id, g.short)
const plan = (p) => ref('p', p.id, p.name)
const system = (s) => ref('s', s.id, s.name)
const inGroup = (item, g) => item.nodes.some((n) => n.group === g)
/** Up to six names for the map: the groups that these items touch, or the capabilities in a model without groups. */
const places = (c, items) =>
  (c.groups.length ? c.groups : c.leaves)
    .filter((x) => items.some((item) => (c.groups.length ? inGroup(item, x) : item.nodes.includes(x))))
    .slice(0, 6)
    .map((x) => [x, x.short])
const using = (items, l) => items.filter((x) => x.nodes.includes(l))
/** When some capabilities have no value, the story says so. */
const missing = (c, list, what) => {
  const n = c.leaves.length - list.length
  return n
    ? ` The model has no ${what} for ${caps(n)}, and this story leaves ${n === 1 ? 'it' : 'them'} out.`
    : ''
}
const both = (c) => c.leaves.filter((l) => c.gap(l) !== undefined)
const priced = (c) => c.leaves.filter((l) => c.cost(l) !== undefined)
const bothWords = (c) => `${lower(c.by.maturity.label)} or ${c.goal}`

/**
 * Each reporter: the beat, the rule in words, the interest of the four readers (chief executive, risk officer, architect,
 * new colleague), and a function that gives a story or nothing. A story has: size from 0 to 100, `sum` (how the size is made),
 * head, stand, text, bill, nodes, marks, subject and fix (the value on the correction slip).
 */
export const reporters = {
  gap: {
    beat: 'performance',
    rule: 'The widest gap between maturity and target, multiplied by the importance.',
    interest: [1, 1.05, 0.7, 0.8],
    write(c) {
      const list = both(c).filter((l) => !c.by.importance || c.i(l) !== undefined)
      if (!c.by.target || !list.length) return
      const heavy = (l) => exact(c.step(c.gap(l)) * (c.weight(l) ?? 3)),
        sorted = [...list].sort((a, b) => heavy(b) - heavy(a) || (c.cost(b) ?? 0) - (c.cost(a) ?? 0)),
        l = sorted[0],
        g = c.gap(l)
      if (g <= 0) return
      const ties = sorted.slice(1).filter((x) => heavy(x) === heavy(l)),
        paid = priced(c),
        dearer = paid.filter((x) => c.cost(x) > c.cost(l)).length
      const uses = c.products && using(c.products.items, l),
        plans = c.programmes && using(c.programmes.items, l),
        first = plans && most(plans, (p) => -(p.from ?? 9e9))
      const size = (c.by.importance ? 7 * c.weight(l) : 21) * c.step(g)
      return {
        subject: l.id,
        nodes: [l, ...ties],
        fix: ['c', l.id, 'maturity'],
        size,
        sum: `${tidy(c.step(g), 2)} levels × ${c.by.importance ? `importance ${tidy(c.weight(l), 2)} × 7` : '21'}`,
        marks: [l, ...ties].slice(0, 5).map((x) => [x, `${x.short}: ${c.at(c.m(x))}`]),
        bill: `${l.short}: ${c.at(c.m(l))}`,
        head: `${l.short} is ${c.far(g)} below its ${c.goal}`,
        heads:
          c.cost(l) > 0 && c.cash.sign && c.level === 'level'
            ? [`${c.cash.short(c.cost(l))}${c.year} buys ${c.at(c.m(l))} in ${l.short}`]
            : [],
        stand: [
          c.by.importance &&
            `The ${c.place} gives it importance ${tidy(c.i(l), 2)} of ${c.by.importance.domain[1]}.`,
          c.cost(l) > 0 &&
            (dearer
              ? `${up(of(dearer, paid.length))} capabilities ${is(dearer, 'costs', 'cost')} more.`
              : 'No capability costs more.'),
          !c.by.importance &&
            !(c.cost(l) > 0) &&
            `${up(caps(list.filter((x) => c.gap(x) > 0).length))} ${is(list.filter((x) => c.gap(x) > 0).length)} below the ${c.goal}.`,
        ],
        text: [
          `${cap(l)} is at ${c.at(c.m(l))}, and its ${c.goal} is ${tidy(c.t(l), 2)}. ` +
            (ties.length
              ? `${c.by.importance ? 'When the gap is weighed by importance, ' : ''}${some(ties.map(cap))} ${is(ties.length)} as far behind.`
              : `${c.by.importance ? 'When the gap is weighed by importance, no' : 'No'} other capability is as far behind.`) +
            missing(
              c,
              list,
              c.by.importance ? `${lower(c.by.maturity.label)}, ${c.goal} or importance` : bothWords(c),
            ),
          uses &&
            `${up(part(uses.length, c.products.items.length, c.products.many))} ${is(uses.length, 'needs', 'need')} it${uses.length ? `: ${some(uses.map((p) => p.name))}` : ' directly'}.`,
          plans &&
            (plans.length
              ? `${up(many(plans.length, c.programmes.one, c.programmes.many))} ${is(plans.length, 'covers', 'cover')} it. ` +
                (first.from === undefined || first.to === undefined
                  ? `${is(plans.length, 'That is', 'They are')} ${some(plans.map(plan))}.`
                  : `${plans.length > 1 ? 'The first' : 'That'} is ${plan(first)}, which ${first.from > c.now ? 'starts' : first.from === c.now ? 'starts now,' : 'started'} in ${monthYear(first.from)} and ends in ${monthYear(first.to)}.`)
              : `No ${c.programmes.one} covers it.`),
        ],
      }
    },
  },
  low: {
    beat: 'performance',
    rule: 'The lowest maturity. The paper uses this rule when the model has no target.',
    interest: [1, 1, 0.8, 0.9],
    write(c) {
      if (!c.by.maturity || c.by.target) return
      const list = c.leaves.filter((l) => c.m(l) !== undefined),
        least = Math.min(...list.map(c.m)),
        best = Math.max(...list.map(c.m))
      if (least === best) return
      const needs = (l) => c.links.filter((k) => k.from === l).length,
        at = list
          .filter((l) => c.m(l) === least)
          .sort((a, b) => needs(b) - needs(a) || (c.weight(b) ?? 0) - (c.weight(a) ?? 0)),
        l = at[0],
        n = at.length,
        top = list.filter((x) => c.m(x) === best)
      return {
        subject: l.id,
        nodes: at,
        fix: ['c', l.id, 'maturity'],
        size: 25 * (5 - c.five(least)),
        sum: `25 × ${tidy(5 - c.five(least), 2)} levels below the top of the scale`,
        marks: at.slice(0, 4).map((x) => [x, `${x.short}: ${c.at(least)}`]),
        bill: n === 1 ? `${l.short}: only ${c.at(least)}` : `${up(num(n))} at the bottom`,
        head:
          n === 1
            ? `${l.short} is at the bottom of the table, at ${c.at(least)}`
            : `${up(caps(n))} share the last place, at ${c.at(least)}`,
        stand: [
          `The average is ${tidy(mean(list, c.m), 2)}.`,
          `${top.length === 1 ? `${top[0].short} is` : `${up(caps(top.length))} are`} at the top, at ${c.at(best)}.`,
        ],
        text: [
          `${n === 1 ? `No other capability is as low as ${cap(l)}.` : `They are ${some(at.map(cap))}.`}` +
            missing(c, list, lower(c.by.maturity.label)),
          c.links.length > 0 &&
            (needs(l)
              ? `${up(caps(needs(l)))} ${is(needs(l), 'needs', 'need')} ${cap(l)} directly: ${some(c.links.filter((k) => k.from === l).map((k) => cap(k.to)))}.`
              : `No other capability needs ${cap(l)} directly.`),
        ],
      }
    },
  },
  good: {
    beat: 'good news',
    rule: 'The capabilities that have reached their target.',
    interest: [0.95, 0.4, 0.5, 1.05],
    write(c) {
      const list = both(c)
      if (!c.by.target || !list.length) return
      const done = list.filter((l) => c.gap(l) <= 0),
        n = done.length
      if (!n) return
      const key = (l) => c.weight(l) ?? 0,
        sorted = [...done].sort((a, b) => key(b) - key(a) || c.m(b) - c.m(a)),
        l = sorted[0],
        high = c.by.importance && Math.max(...list.map(c.i).filter((v) => v !== undefined)),
        top = c.by.importance ? list.filter((x) => c.i(x) === high) : [],
        kept = top.filter((x) => done.includes(x)).length
      return {
        nodes: sorted,
        fix: ['c', l.id, 'target'],
        size: 30 + (45 * n) / list.length,
        sum: `30 + 45 × ${n} of ${list.length} capabilities`,
        marks: sorted.slice(0, 5).map((x) => [x, x.short]),
        bill: n === 1 ? `Good news from ${l.short}` : `Good news from ${num(n)}`,
        head:
          n === 1
            ? `Good news: ${l.short} is as good as it must be`
            : `Good news: ${caps(n)} are as good as they must be`,
        stand: [
          n === list.length
            ? `That is every capability with a ${c.goal}.`
            : `That is ${percent(n / list.length)} of the ${num(list.length)} capabilities with a ${c.goal}.`,
        ],
        text: [
          (n === 1
            ? `${cap(l)} is at ${c.at(c.m(l))}, and its ${c.goal} is ${tidy(c.t(l), 2)}.`
            : `They have reached their ${c.goal}: ${some(sorted.map(cap), 6)}.`) +
            missing(c, list, bothWords(c)),
          top.length > 0 &&
            (kept
              ? `${up(part(kept, top.length, 'capabilities'))} with the highest importance ${is(kept)} among them.`
              : `No capability with the highest importance is among them.`),
        ],
      }
    },
  },
  above: {
    beat: 'money',
    rule: 'The capabilities that are better than their target.',
    interest: [1.1, 0.4, 0.5, 0.5],
    write(c) {
      const list = both(c)
      if (!c.by.target || !list.length) return
      const over = list.filter((l) => c.gap(l) < 0).sort((a, b) => (c.cost(b) ?? 0) - (c.cost(a) ?? 0)),
        n = over.length,
        l = over[0]
      if (!n) return
      const paid = over.filter((x) => c.cost(x) !== undefined),
        all = paid.length === n,
        total = sum(paid, c.cost),
        whole = sum(priced(c), c.cost)
      const high = c.by.importance && Math.max(...c.leaves.map(c.i).filter((v) => v !== undefined)),
        key = c.leaves.filter((x) => high && c.i(x) === high && c.cost(x) !== undefined),
        less = c.cost(l) !== undefined && c.i(l) !== high ? key.filter((x) => c.cost(x) < c.cost(l)) : [],
        poor = most(
          less.filter((x) => c.gap(x) > 0),
          c.gap,
        ),
        short = list.filter((x) => c.gap(x) > 0).length
      return {
        nodes: over,
        subject: l.id,
        fix: ['c', l.id, 'maturity'],
        size: all && whole ? 45 + (200 * total) / whole : 45,
        sum:
          all && whole
            ? `45 + 200 × ${tidy((total / whole) * 100)} per cent of the cost`
            : '45 for each paper',
        marks: over
          .slice(0, 4)
          .map((x) => [x, c.cost(x) === undefined ? x.short : `${x.short}: ${c.cash.short(c.cost(x))}`]),
        bill: n === 1 ? `Too good: ${l.short}` : `${up(num(n))} that are too good`,
        head: `${n === 1 ? `${l.short} is` : `${up(caps(n))} are`} better than ${n === 1 ? 'it' : 'they'} must be${all && total > 0 ? `, for ${c.cash.short(total)}${c.year}` : ''}`,
        stand: [
          short
            ? `At the same time, ${of(short, list.length)} capabilities ${is(short)} below ${is(short, 'its', 'their')} ${c.goal}.`
            : `No capability is below its ${c.goal}.`,
        ],
        text: [
          `${cap(l)} is at ${c.at(c.m(l))}, and its ${c.goal} is ${tidy(c.t(l), 2)}.` +
            (c.i(l) === undefined
              ? ''
              : ` The ${c.place} gives it importance ${tidy(c.i(l), 2)} of ${c.by.importance.domain[1]}.`) +
            (n > 1
              ? ` ${some(over.slice(1).map(cap))} ${is(n - 1)} above ${is(n - 1, 'its', 'their')} ${c.goal} too.`
              : '') +
            missing(c, list, bothWords(c)),
          less.length > 0 &&
            `${cap(l)} costs ${c.cash.long(c.cost(l))}${c.year}. That is more than ${part(less.length, key.length, 'capabilities')} with the highest importance ${is(less.length, 'costs', 'cost')}, each on its own.`,
          poor &&
            `One of those is ${cap(poor)}. It costs ${c.cash.long(c.cost(poor))}${c.year} and is ${c.far(c.gap(poor))} below its ${c.goal}.`,
        ],
      }
    },
  },
  partner: {
    beat: 'performance',
    rule: 'The groups where the partner has a higher maturity.',
    interest: [1, 0.5, 0.8, 0.6],
    write(c) {
      const their = [...c.atlas.measures.values()].find((x) => x.role === 'partner' && x.type === 'number'),
        choice = [...c.atlas.measures.values()].find((x) => x.role === 'decision')
      if (!their || !c.by.maturity) return
      const list = c.groups
        .filter((g) => g.leaves.every((l) => c.m(l) !== undefined))
        .map((g) => ({ g, own: mean(g.leaves, c.m), other: finite(c.atlas.value(their, g)) }))
        .filter((x) => x.other !== undefined)
        .map((x) => ({
          ...x,
          diff: exact(x.other - x.own),
          said: choice ? verdict(c.atlas.value(choice, x.g)) : undefined,
        }))
      const ahead = list.filter((x) => x.diff > 0).sort((a, b) => b.diff - a.diff),
        n = ahead.length,
        open = ahead.filter((x) => x.said === 'open'),
        odd = ahead.filter((x) => x.said === 'ours'),
        name = `the ${lower(their.label)}`
      if (!n) return
      const a = ahead[0]
      return {
        nodes: ahead.map((x) => x.g),
        fix: ['g', (open[0] ?? a).g.id, choice ? 'decision' : 'partner'],
        size: 30 + (60 * n) / list.length + (choice ? 4 * open.length : 0),
        sum: `30 + 60 × ${n} of ${list.length} ${c.area.many}${choice ? ` + 4 for each open decision` : ''}`,
        marks: ahead.slice(0, 6).map((x) => [x.g, x.g.short]),
        bill: `${up(name)} leads in ${n}`,
        head: `${up(name)} is stronger in ${n === list.length ? part(n, n, c.area.many) : `${of(n, list.length)} ${c.area.many}`}`,
        stand: [
          choice &&
            (open.length
              ? `For ${num(open.length)} of them, the ${c.place} has not decided whose way to use.`
              : `The ${c.place} has a decision for ${n === 1 ? 'it' : 'each of them'}.`),
          !choice && `The widest difference is ${tidy(a.diff, 2)}, in ${a.g.short}.`,
        ],
        text: [
          `The widest difference is in ${grp(a.g)}: ${tidy(a.other, 2)} for ${name} and ${tidy(a.own, 2)} for the ${c.place}.`,
          open.length > 0 &&
            `${is(open.length, 'The open decision is', 'The open decisions are')} ${some(open.map((x) => grp(x.g)))}.`,
          odd.length > 0 &&
            `In ${some(odd.map((x) => grp(x.g)))}, the ${c.place} keeps its own way, although ${name} is stronger.`,
        ],
      }
    },
  },
  lead: {
    beat: 'good news',
    rule: 'The largest lead over others.',
    interest: [1, 0.3, 0.5, 1],
    write(c) {
      const list = c.leaves.filter((l) => c.lead(l) !== undefined)
      if (!list.length) return
      const best = Math.max(...list.map(c.lead)),
        top = list.filter((l) => c.lead(l) === best),
        l = top[0],
        n = top.length,
        ms = c.by.advantage,
        what = lower(ms.label),
        amount = (v) => tidy(v) + (ms.unit ? ` ${ms.unit}` : '')
      if (best <= 0 || n > 3) return
      const next = most(
          list.filter((x) => c.lead(x) < best),
          c.lead,
        ),
        from = c.links.filter((k) => k.to === l),
        soon = Math.min(...from.map((k) => k.delay ?? Infinity)),
        plans = c.programmes && using(c.programmes.items, l).length
      return {
        subject: l.id,
        nodes: top,
        fix: ['c', l.id, 'advantage'],
        size: (75 * (best - ms.domain[0])) / (ms.domain[1] - ms.domain[0]),
        sum: `75 × ${tidy(best)} of ${tidy(ms.domain[1])}`,
        marks: top.map((x) => [x, `${x.short}: ${amount(best)}`]),
        bill: `${l.short}: ${tidy(best)} ahead`,
        head:
          n === 1
            ? `${l.short} has the largest ${what}: ${amount(best)}`
            : `${and(top.map((x) => x.short))} share the largest ${what}: ${amount(best)}`,
        stand: [
          !c.links.length
            ? false
            : !from.length
              ? `No other capability supplies ${n === 1 ? 'it' : l.short}.`
              : soon < Infinity
                ? `${n === 1 ? 'It' : l.short} feels a stop of ${from.find((k) => k.delay === soon).from.short} ${hours(soon)}.`
                : `${up(caps(from.length))} ${is(from.length, 'supplies', 'supply')} ${n === 1 ? 'it' : l.short}.`,
        ],
        text: [
          c.m(l) !== undefined &&
            `${cap(l)} is at ${c.at(c.m(l))}` +
              (c.gap(l) === undefined
                ? '.'
                : c.gap(l) > 0
                  ? `, ${c.far(c.gap(l))} below its ${c.goal}.`
                  : ` and has reached its ${c.goal}.`),
          from.length > 0 &&
            `${up(caps(from.length))} ${is(from.length, 'supplies', 'supply')} it directly: ${some(from.map((k) => cap(k.from)))}.`,
          next && `Next is ${cap(next)}, with ${amount(c.lead(next))}.`,
          plans !== undefined &&
            `${plans ? up(many(plans, c.programmes.one, c.programmes.many)) : `No ${c.programmes.one}`} ${is(plans, 'covers', 'cover')} ${l.short}.`,
        ],
      }
    },
  },
  share: {
    beat: 'performance',
    rule: 'Low work that many units share: the number of units, multiplied by the levels below the top of the scale.',
    interest: [0.7, 0.9, 0.9, 0.8],
    write(c) {
      if (!c.units || !c.by.maturity) return
      const n = (l) => using(c.units.items, l).length,
        list = c.leaves.filter((l) => c.m(l) !== undefined && n(l) > 1 && !(c.gap(l) <= 0)),
        heavy = (l) => exact(n(l) * (5 - c.five(c.m(l)))),
        l = most(list, heavy)
      if (!l || !heavy(l)) return
      const all = using(c.units.items, l),
        known = c.leaves.filter((x) => c.m(x) !== undefined),
        less = known.filter((x) => c.m(x) < c.m(l)).length,
        to = c.links.filter((k) => k.from === l).map((k) => k.to),
        alike = known.filter((x) => n(x) === n(l)),
        alone = known.filter((x) => n(x) === 1)
      return {
        subject: l.id,
        nodes: [l],
        fix: ['c', l.id, 'maturity'],
        size: 6 * heavy(l),
        sum: `6 × ${n(l)} ${c.units.many} × ${tidy(5 - c.five(c.m(l)), 2)} levels`,
        marks: [[l, `${l.short}: ${c.at(c.m(l))}`]],
        bill: `${up(num(n(l)))} share ${l.short}`,
        head: `${up(num(n(l)))} ${c.units.many} share ${l.short}, and it is at ${c.at(c.m(l))}`,
        stand: [
          less
            ? `The ${c.place} has ${caps(less)} at a lower level.`
            : `No capability in the ${c.place} is at a lower level.`,
        ],
        text: [
          `${some(
            all.map((u) => u.name),
            7,
          )} ${n(l) === 2 ? 'both' : 'all'} have a part in ${cap(l)}.` +
            (c.t(l) === undefined ? '' : ` Its ${c.goal} is ${tidy(c.t(l), 2)}.`),
          to.length > 0 && `It supplies ${some(to.map(cap))}.`,
          alone.length > 1 &&
            alike.length > 1 &&
            tidy(mean(alike, c.m), 2) !== tidy(mean(alone, c.m), 2) &&
            `Capabilities with ${num(n(l))} ${c.units.many} have an average of ${tidy(mean(alike, c.m), 2)}. Those with one ${c.units.one} have ${tidy(mean(alone, c.m), 2)}.`,
        ],
      }
    },
  },
  ripple: {
    beat: 'risk',
    rule: 'The capability whose stop reaches the most others. When links have delays, the paper counts one day.',
    interest: [0.75, 1.25, 1, 0.85],
    write(c) {
      if (!c.links.length || c.combined) return
      const wide = (l) => c.stops.of(l).size,
        sorted = [...c.leaves].sort((a, b) => wide(b) - wide(a) || (c.gap(b) ?? 0) - (c.gap(a) ?? 0)),
        l = sorted[0],
        hit = c.stops.of(l),
        n = hit.size,
        others = c.leaves.length - 1
      if (n < 2) return
      const soon = Math.min(...hit.values()),
        first = [...hit.keys()].filter((x) => hit.get(x) === soon),
        b = sorted[1],
        touched =
          c.products && c.products.items.filter((p) => p.nodes.some((x) => x === l || hit.has(x))).length
      const who = n === others ? (n === 2 ? 'both others' : `all ${num(n)} others`) : many(n, 'other')
      return {
        subject: l.id,
        nodes: [l, ...hit.keys()],
        fix: ['c', l.id, 'maturity'],
        size: 20 + (120 * n) / others,
        sum: `20 + 120 × ${n} of ${others} other capabilities`,
        marks: [[l, `${l.short} stops`]],
        bill: `One stop reaches ${n}`,
        head: c.stops.timed
          ? `When ${l.short} stops, ${who} feel it within a day`
          : `When ${l.short} stops, ${who} feel it sooner or later`,
        stand: [
          c.m(l) !== undefined && c.gap(l) === undefined && `It is at ${c.at(c.m(l))}.`,
          c.gap(l) !== undefined &&
            (c.gap(l) > 0
              ? `It is at ${c.at(c.m(l))}, ${c.far(c.gap(l))} below its ${c.goal}.`
              : `It is at ${c.at(c.m(l))} and has reached its ${c.goal}.`),
          c.m(l) === undefined && `That is ${percent(n / others)} of the other capabilities.`,
        ],
        text: [
          c.stops.timed
            ? `If ${cap(l)} stops, ${some(first.map(cap))} ${is(first.length, 'feels', 'feel')} it first, ${hours(soon)}. After 24 hours, the stop has reached ${who}.`
            : `A stop of ${cap(l)} moves along the links to ${who}. The model gives no delays, so the paper cannot say how fast.`,
          wide(b) === n
            ? `A stop of ${cap(b)} would reach the same number.`
            : wide(b)
              ? `Next is ${cap(b)}. Its stop would reach ${num(wide(b))}.`
              : 'No other stop would reach anybody.',
          c.products &&
            touched > 0 &&
            `${up(part(touched, c.products.items.length, c.products.many))} ${is(touched, 'needs', 'need')} ${touched ? 'at least one' : 'any'} of the capabilities in its way.`,
          c.cost(l) > 0 && `${l.short} costs ${c.cash.long(c.cost(l))}${c.year}.`,
        ],
      }
    },
  },
  hub: {
    beat: 'structure',
    rule: 'The capability that the most others need directly.',
    interest: [0.6, 0.95, 1.1, 1],
    write(c) {
      if (c.links.length < 3) return
      const out = (l) => c.links.filter((k) => k.from === l),
        n = Math.max(...c.leaves.map((l) => out(l).length)),
        top = c.leaves.filter((l) => out(l).length === n),
        l = top[0],
        others = c.leaves.length - 1
      if (n < 2 || top.length > 3) return
      const needs = c.links.filter((k) => k.to === l).map((k) => k.from),
        none = c.leaves.filter((x) => !out(x).length).length
      return {
        subject: l.id,
        nodes: [l, ...out(l).map((k) => k.to)],
        fix: ['c', l.id, 'maturity'],
        size: 20 + (120 * n) / others,
        sum: `20 + 120 × ${n} of ${others} other capabilities`,
        marks: [[l, `${n} need ${l.short}`]],
        bill: `${n} need ${l.short}`,
        head: n === others ? `Everybody needs ${l.short}` : `${up(caps(n))} need ${l.short}`,
        stand: [
          top.length > 1
            ? `${and(top.slice(1).map((x) => x.short))} ${is(top.length - 1, 'has', 'have')} the same number.`
            : 'No other capability is needed by so many.',
        ],
        text: [
          `They get something from ${cap(l)} directly: ${some(
            out(l).map((k) => cap(k.to)),
            6,
          )}.`,
          needs.length
            ? `${cap(l)} needs ${caps(needs.length)} itself: ${some(needs.map(cap))}.`
            : `${cap(l)} needs no other capability itself.`,
          none > 0 &&
            `At the other end, ${caps(none)} ${is(none, 'supplies', 'supply')} nobody in the model.`,
        ],
      }
    },
  },
  loop: {
    beat: 'structure',
    rule: 'The shortest circle of capabilities that need each other.',
    interest: [0.5, 1.05, 1.15, 0.8],
    write(c) {
      const ring = shortestRing(c)
      if (!ring) return
      const n = ring.length,
        inside = inRings(c).length,
        pairs = c.links.filter(
          (k) => k.from.index < k.to.index && c.links.some((x) => x.from === k.to && x.to === k.from),
        ).length
      return {
        subject: ring[0].id,
        nodes: ring,
        fix: ['c', ring[0].id, 'maturity'],
        size: 35 + (60 * inside) / c.leaves.length,
        sum: `35 + 60 × ${inside} of ${c.leaves.length} capabilities in circles`,
        marks: ring.map((x) => [x, x.short]),
        bill: n === 2 ? `Who starts first?` : `A circle of ${num(n)}`,
        // ring[0] needs ring[1], and so on; the last one needs the first
        head:
          n === 2
            ? `${ring[0].short} needs ${ring[1].short}, which needs ${ring[0].short}`
            : `${ring.map((x) => x.short).join(' needs ')} needs ${ring[0].short}`,
        stand: [
          `When ${n === 2 ? 'both' : `all ${num(n)}`} stop, one of them must start without its supplier.`,
        ],
        text: [
          `${ring.map((x, k) => `${cap(x)} gets something from ${cap(ring[(k + 1) % n])}`).join(', and ')}.`,
          inside > n
            ? `In all, ${num(inside)} of the ${num(c.leaves.length)} capabilities are in a circle: they need themselves through others.`
            : `No other capability is in a circle.`,
          pairs > 1 && `${up(num(pairs))} pairs need each other directly.`,
        ],
      }
    },
  },
  base: {
    beat: 'risk',
    rule: 'The widest difference between a capability and one that supplies it.',
    interest: [0.8, 1, 1, 0.6],
    write(c) {
      if (!c.by.maturity) return
      const list = c.links.filter((k) => c.m(k.from) !== undefined && c.m(k.to) !== undefined),
        diff = (k) => exact(c.m(k.to) - c.m(k.from)),
        k = most(list, diff)
      if (!k || c.step(diff(k)) < 1) return
      const same = list.filter((x) => diff(x) === diff(k)).length - 1,
        up1 = list.filter((x) => diff(x) > 0).length,
        [strong, weak] = [k.to, k.from]
      return {
        subject: weak.id,
        nodes: [strong, weak],
        fix: ['c', weak.id, 'maturity'],
        size: 22 * c.step(diff(k)),
        sum: `22 × ${tidy(c.step(diff(k)), 2)} levels between them`,
        marks: [
          [strong, `${strong.short}: ${c.at(c.m(strong))}`],
          [weak, `${weak.short}: ${c.at(c.m(weak))}`],
        ],
        bill: `${strong.short} stands on ${weak.short}`,
        head: `${strong.short}, at ${c.at(c.m(strong))}, stands on ${weak.short}, at ${c.at(c.m(weak))}`,
        stand: [
          finite(k.delay) !== undefined
            ? `If ${weak.short} stops, ${strong.short} feels it ${hours(k.delay)}.`
            : `${weak.short} supplies ${strong.short}.`,
        ],
        text: [
          `The difference between ${cap(strong)} and its supplier ${cap(weak)} is ${c.far(diff(k))}. ${same ? `${up(num(same))} other direct ${same === 1 ? 'link has' : 'links have'} the same difference.` : 'No other direct link has a wider difference.'}` +
            missing(
              c,
              c.leaves.filter((l) => c.m(l) !== undefined),
              lower(c.by.maturity.label),
            ),
          `Of the ${list.length} links in this story, ${num(up1)} ${is(up1, 'goes', 'go')} from a capability to a stronger one.`,
          c.gap(weak) !== undefined &&
            (c.gap(weak) > 0
              ? `${cap(weak)} is ${c.far(c.gap(weak))} below its own ${c.goal}.`
              : `${cap(weak)} has reached its own ${c.goal}.`),
        ],
      }
    },
  },
  lever: {
    beat: 'money',
    rule: 'The small cost that the most money depends on: the cost of all that feels its stop, divided by its own cost.',
    interest: [0.95, 1, 0.8, 0.8],
    write(c) {
      if (!c.by.cost || !c.links.length || c.combined) return
      const whole = sum(priced(c), c.cost),
        paid = priced(c).filter((l) => c.cost(l) > 0 && c.stops.of(l).size > 2),
        after = (l) => [...c.stops.of(l).keys()].filter((x) => c.cost(x) !== undefined),
        held = (l) => exact(sum(after(l), c.cost)),
        list = paid.filter((l) => held(l) >= whole / 10),
        l = most(list, (x) => held(x) / c.cost(x))
      if (!l || held(l) < 2 * c.cost(l)) return
      const n = after(l).length
      return {
        subject: l.id,
        nodes: [l, ...after(l)],
        fix: ['c', l.id, 'cost'],
        size: 25 + (120 * held(l)) / whole,
        sum: `25 + 120 × ${tidy((held(l) / whole) * 100)} per cent of the cost`,
        marks: [[l, `${l.short}: ${c.cash.short(c.cost(l))}`]],
        bill: `${c.cash.short(c.cost(l))} holds ${c.cash.short(held(l))}`,
        head: c.cash.sign
          ? `${c.cash.short(c.cost(l))} of ${l.short} holds up ${c.cash.short(held(l))} of other work`
          : `Work that costs ${c.cash.long(held(l))} stands on ${l.short}, which costs ${c.cash.long(c.cost(l))}`,
        stand: [
          `If it stops, ${caps(n)} ${is(n, 'feels', 'feel')} it${c.stops.timed ? ' within a day' : ', directly or through others'}.`,
        ],
        text: [
          `${cap(l)} costs ${c.cash.long(c.cost(l))}${c.year}. The ${caps(n)} that would feel its stop cost ${c.cash.long(held(l))} together. That is ${percent(held(l) / whole)} of all the cost.`,
          list.length > 1 &&
            `The paper looked at ${num(list.length)} capabilities that a tenth of the cost or more depends on. None of the others has more behind it for its own cost.`,
          c.m(l) !== undefined &&
            `It is at ${c.at(c.m(l))}${c.gap(l) > 0 ? `, ${c.far(c.gap(l))} below its ${c.goal}` : ''}.`,
        ],
      }
    },
  },
  risk: {
    beat: 'risk',
    rule: 'The capabilities with the highest mark for risk.',
    interest: [0.9, 1.2, 0.5, 0.5],
    write(c) {
      const ms = [...c.atlas.measures.values()].find((x) => x.role === 'risk' && x.type === 'category'),
        high =
          ms?.categories.find((x) => /^(very ?high|critical|severe|extreme)$/i.test(x.value)) ??
          ms?.categories.find((x) => /^(high|red|major)$/i.test(x.value))
      if (!high) return
      const list = c.leaves
          .filter((l) => String(l.data[ms.id] ?? '') === high.value)
          .sort((a, b) => (c.weight(b) ?? 0) - (c.weight(a) ?? 0) || (c.m(a) ?? 9e9) - (c.m(b) ?? 9e9)),
        n = list.length
      if (!n) return
      const alone = c.programmes && list.filter((l) => !using(c.programmes.items, l).length)
      return {
        nodes: list,
        fix: ['c', list[0].id, 'maturity'],
        size: 45 + (100 * n) / c.leaves.length,
        sum: `45 + 100 × ${n} of ${c.leaves.length} capabilities`,
        marks: list.slice(0, 5).map((x) => [x, x.short]),
        bill: `${ms.label} ${high.label}: ${n}`,
        head: `${up(caps(n))} ${is(n, 'has', 'have')} the mark ${quote(high.label)} for ${lower(ms.label)}`,
        stand: [
          alone &&
            (alone.length === n
              ? `${n === 1 ? 'It' : 'None of them'} has ${n === 1 ? 'no' : 'a'} ${c.programmes.one}.`
              : alone.length
                ? `${up(num(alone.length))} of them ${is(alone.length, 'has', 'have')} no ${c.programmes.one}.`
                : `At least one ${c.programmes.one} covers ${n === 1 ? 'it' : 'each of them'}.`),
          !alone && `That is ${percent(n / c.leaves.length)} of all capabilities.`,
        ],
        text: [
          `${n === 1 ? 'That is' : 'They are'} ${some(list.map(cap), 6)}.`,
          alone &&
            alone.length > 0 &&
            alone.length < n &&
            `Without a ${c.programmes.one}: ${some(alone.map(cap))}.`,
          c.by.cost &&
            list.every((l) => c.cost(l) !== undefined) &&
            `${n === 1 ? 'It costs' : 'Together, they cost'} ${c.cash.long(sum(list, c.cost))}${c.year}.`,
        ],
      }
    },
  },
  old: {
    beat: 'risk',
    rule: 'The capabilities with an assessment that is more than 12 months old.',
    interest: [0.4, 1, 0.8, 0.3],
    write(c) {
      if (!c.assessed) return
      const list = c.leaves.filter((l) => c.checked(l) !== undefined),
        age = (l) => c.now - c.checked(l),
        old = list.filter((l) => age(l) > 12).sort((a, b) => age(b) - age(a)),
        n = old.length,
        l = old[0]
      if (!n) return
      const share = (d) => old.filter((x) => x.domain === d).length,
        d = most(c.domains, share),
        later = c.now > c.start
      return {
        nodes: old,
        fix: ['c', l.id, 'assessed'],
        size: 25 + (50 * n) / list.length + Math.min(25, age(l)),
        sum: `25 + 50 × ${n} of ${list.length} capabilities + ${Math.min(25, age(l))} for the oldest`,
        marks: old.slice(0, 4).map((x) => [x, `${x.short}: ${age(x)} months`]),
        bill: `${up(num(age(l)))} months, no check`,
        head: later
          ? `If nobody checks ${n === 1 ? l.short : caps(n)}, ${n === 1 ? 'its' : 'their'} assessment${n === 1 ? ' is' : 's are'} more than a year old in ${monthYear(c.now)}`
          : n === 1
            ? `Nobody has assessed ${l.short} for more than a year`
            : `Nobody has assessed ${caps(n)} for more than a year`,
        stand: [
          `The oldest assessment is ${age(l)} months old${later ? ' then' : ''}: ${l.short}, in ${monthYear(c.checked(l))}.`,
        ],
        text: [
          (n > 1
            ? `After ${cap(l)}, the longest wait is in ${some(
                old.slice(1).map((x) => `${cap(x)} (${age(x)} months)`),
                3,
              )}.`
            : 'All other assessments are from the last 12 months.') + missing(c, list, 'assessment date'),
          n > 1 &&
            c.domains.length > 1 &&
            share(d) > 1 &&
            `${up(num(share(d)))} of the ${num(n)} are in ${bare(d.name)}, which has ${caps(d.leaves.length)}.`,
        ],
      }
    },
  },
  support: {
    beat: 'technology',
    rule: 'The systems at the end of their support, and all that they carry.',
    interest: [0.75, 1, 1.2, 0.5],
    write(c) {
      if (!c.systems) return
      const old = c.systems.items.filter((s) => stateOf(s) === 2),
        n = old.length
      if (!n) return
      const need = c.leaves.filter((l) => old.some((s) => s.nodes.includes(l))),
        big = most(old, (s) => s.nodes.length),
        where = (s) => c.groups.filter((g) => inGroup(s, g)),
        end = old.every(ending),
        aged = c.systems.items.filter((s) => stateOf(s) === 1).length
      const cover = (p) => p.nodes.filter((x) => need.includes(x)).length,
        p = c.programmes && most(c.programmes.items, cover),
        paid = need.every((l) => c.cost(l) !== undefined)
      return {
        nodes: need,
        fix: ['s', big.id, 'state'],
        size: 40 + (120 * need.length) / c.leaves.length,
        sum: `40 + 120 × ${need.length} of ${c.leaves.length} capabilities`,
        marks: places(c, old),
        bill: `${up(many(n, 'system'))} out of time`,
        head: end
          ? `${n === 1 ? `${old[0].name} is` : `${up(many(n, c.systems.one, c.systems.many))} are`} at the end of support, and ${caps(need.length)} ${is(need.length, 'needs', 'need')} ${n === 1 ? 'it' : 'them'}`
          : `${n === 1 ? `${old[0].name} has` : `${up(many(n, c.systems.one, c.systems.many))} have`} the mark ${and([...new Set(old.map((s) => quote(s.state)))])}, and ${caps(need.length)} ${is(need.length, 'needs', 'need')} ${n === 1 ? 'it' : 'them'}`,
        stand: [
          c.by.cost && paid
            ? `${need.length === 1 ? 'That capability costs' : 'Those capabilities cost'} ${c.cash.long(sum(need, c.cost))}${c.year}.`
            : `That is ${percent(need.length / c.leaves.length)} of all capabilities.`,
        ],
        text: [
          (n === 1
            ? ''
            : `${n > 6 ? 'Among them are' : 'They are'} ${and(old.slice(0, 6).map(system))}. `) +
            `${system(big)} carries ${n === 1 ? '' : old.filter((s) => s.nodes.length === big.nodes.length).length > 1 ? 'as many as any: ' : 'the most: '}${caps(big.nodes.length)} in ${some(where(big).map(grp))}.`,
          p &&
            cover(p) > 0 &&
            `Of all ${c.programmes.many}, ${plan(p)} covers ${c.programmes.items.filter((x) => cover(x) === cover(p)).length > 1 ? 'as many as any' : 'the most'} of these capabilities: ${of(cover(p), need.length)}.${p.to === undefined ? '' : ` It ends in ${monthYear(p.to)}.`}`,
          p && cover(p) === 0 && `No ${c.programmes.one} covers any of these capabilities.`,
          aged
            ? `Another ${many(aged, c.systems.one, c.systems.many)} ${is(aged)} ageing.`
            : `No other ${c.systems.one} is ageing.`,
        ],
      }
    },
  },
  common: {
    beat: 'technology',
    rule: 'The system that carries the most capabilities.',
    interest: [0.8, 0.9, 1.1, 0.9],
    write(c) {
      if (!c.systems || c.systems.items.length < 2) return
      const real = c.systems.items.filter((s) => stateOf(s) !== 3),
        sorted = [...real].sort((a, b) => b.nodes.length - a.nodes.length || stateOf(b) - stateOf(a)),
        [s, next] = sorted
      if (!s || s.nodes.length < 3) return
      const n = s.nodes.length,
        where = c.domains.filter((d) => s.nodes.some((x) => x.domain === d)),
        touched =
          c.products && c.products.items.filter((p) => p.nodes.some((x) => s.nodes.includes(x))).length,
        paid = s.nodes.every((l) => c.cost(l) !== undefined),
        state = stateOf(s)
      return {
        subject: s.id,
        nodes: s.nodes,
        fix: ['s', s.id, 'state'],
        size: 25 + (110 * n) / c.leaves.length + state * 8,
        sum: `25 + 110 × ${n} of ${c.leaves.length} capabilities${state ? ` + ${state * 8} for its state` : ''}`,
        marks: places(c, [s]),
        bill: `${n} on one system`,
        head: `${up(caps(n))} run on one ${c.systems.one}: ${s.name}`,
        stand: [
          state === 1
            ? 'It is ageing.'
            : state === 2
              ? ending(s)
                ? 'It is at the end of its support.'
                : `It has the mark ${quote(s.state)}.`
              : where.length > 0 &&
                `${up(of(where.length, c.domains.length))} domains ${is(where.length, 'uses', 'use')} it.`,
        ],
        text: [
          (where.length
            ? `${system(s)} carries capabilities in ${some(where.map((d) => d.name))}.`
            : `${system(s)} carries ${some(s.nodes.map(cap))}.`) +
            (c.by.cost && paid ? ` They cost ${c.cash.long(sum(s.nodes, c.cost))}${c.year}.` : ''),
          c.products &&
            touched > 0 &&
            `${up(part(touched, c.products.items.length, c.products.many))} ${is(touched, 'needs', 'need')} ${touched ? 'at least one' : 'any'} of them.`,
          next &&
            (next.nodes.length === n
              ? `${system(next)} carries the same number.`
              : `Next is ${system(next)}, with ${caps(next.nodes.length)}.`),
        ],
      }
    },
  },
  gapless: {
    beat: 'technology',
    rule: 'The capabilities that no system carries.',
    interest: [0.7, 0.95, 1, 0.6],
    write(c) {
      if (!c.systems) return
      const real = c.systems.items.filter((s) => stateOf(s) !== 3),
        list = c.leaves
          .filter((l) => !real.some((s) => s.nodes.includes(l)))
          .sort((a, b) => (c.weight(b) ?? 0) - (c.weight(a) ?? 0)),
        n = list.length,
        l = list[0]
      if (!n || n === c.leaves.length) return
      const instead = c.systems.items.filter(
        (s) => stateOf(s) === 3 && s.nodes.some((x) => list.includes(x)),
      )
      return {
        nodes: list,
        fix: ['c', l.id, 'maturity'],
        size: 30 + (100 * n) / c.leaves.length,
        sum: `30 + 100 × ${n} of ${c.leaves.length} capabilities`,
        marks: list.slice(0, 5).map((x) => [x, x.short]),
        bill: `${up(caps(n))}, no system`,
        head:
          n === 1
            ? `${l.short} works without a ${c.systems.one}`
            : `${up(caps(n))} work without a ${c.systems.one}`,
        stand: ['At least, the model shows none for ' + (n === 1 ? 'it.' : 'them.')],
        text: [
          n > 1 && `They are ${some(list.map(cap), 6)}.`,
          instead.length > 0 &&
            `In ${n === 1 ? 'its' : 'their'} place, the model has ${some(instead.map((s) => quote(s.name)))}.`,
          `The ${c.leaves.length - n === 1 ? 'other capability has' : `other ${num(c.leaves.length - n)} have`} at least one ${c.systems.one}.`,
        ],
      }
    },
  },
  start: {
    beat: 'change',
    rule: 'The month when programmes start while their groups are above the load limit.',
    interest: [1.1, 0.9, 0.95, 0.8],
    write(c) {
      const P = c.programmes
      if (!P?.timed.length || c.load?.kind !== 'year') return
      const { limit, peak } = c.load,
        of = (items) => c.load.groups.filter((x) => items.some((p) => inGroup(p, x.g)))
      const cases = [...new Set(P.timed.map((p) => p.from))]
        .filter((m) => m > c.now)
        .sort((a, b) => a - b)
        .map((m) => {
          const start = P.timed.filter((p) => p.from === m),
            need = of(start)
          return {
            m,
            start,
            need,
            full: need.filter((x) => peak(x, m) > limit).sort((a, b) => peak(b, m) - peak(a, m)),
          }
        })
      const best = most(cases, (x) => x.full.length)
      if (!best?.full.length) return
      const { m, start, need, full } = best,
        n = full.length,
        one = start.length === 1,
        high = (x) => Math.max(...need.map((g) => peak(g, x))),
        calm = [...Array(11)].map((_, k) => m + 1 + k).find((x) => high(x) <= limit),
        hit = (p) => of([p]).filter((g) => full.includes(g)).length,
        worst = most(start, hit),
        hard = start.filter((p) => hit(p) === hit(worst)),
        v = c.load.value
      return {
        nodes: full.map((x) => x.g),
        fix: ['p', worst.id, 'start'],
        size: 40 + 9 * n,
        sum: `40 + 9 × ${n} ${c.area.many} above the limit`,
        marks: full.slice(0, 7).map((x) => [x.g, `${x.g.short} ${tidy(peak(x, m))}${c.load.unit}`]),
        bill: `${up(many(start.length, 'start'))}, ${many(n, `full ${c.area.one}`)}`,
        head: `${one ? `${start[0].name} starts` : `${up(num(start.length))} ${P.many} start`} in ${m - c.now > 11 ? monthYear(m) : monthName(m)}, when ${num(n)} of ${one ? 'its' : 'their'} ${c.area.many} ${is(n)} overloaded`,
        stand: [
          calm === m + 1
            ? `One month later, none of these ${c.area.many} is above its limit.`
            : calm
              ? `The first month without an overload is ${monthYear(calm)}.`
              : 'No month in the year after that is free of overload.',
        ],
        text: [
          `The ${c.place} plans to start ${and(start.map(plan))} in ${monthYear(m)}. ${one ? 'It needs' : 'Together they need'} ${num(need.length)} of the ${c.groups.length} ${c.area.many} in the ${c.place}. In that month, ${need.length === 1 ? 'it' : n === need.length ? `all ${num(n)}` : `${num(n)} of the ${num(need.length)}`} ${is(n, 'goes', 'go')} above ${v(limit)} load.`,
          `${grp(full[0].g)} has the highest load, ${v(peak(full[0], m))}.` +
            (n > 1
              ? ` ${some(full.slice(1).map((x) => `${grp(x.g)} (${tidy(peak(x, m))})`))} also ${is(n - 1, 'passes', 'pass')} the limit.`
              : ''),
          calm
            ? `The calendar offers an answer. In ${monthYear(calm)}, the highest load in the same ${c.area.many} is ${v(high(calm))}. A start ${many(calm - m, 'month')} later would miss the ${monthName(m)} peak.`
            : `A later start in that year does not help. At least one of these ${c.area.many} is overloaded in each month.`,
          !one &&
            (hard.length === 1
              ? `${plan(worst)} has the hardest start: ${num(hit(worst))} of its ${num(of([worst]).length)} ${c.area.many} ${is(hit(worst))} above the limit.`
              : `${hard.length === start.length ? `No start is easier than the others: each of them` : `${and(hard.map(plan))} have the hardest starts. Each of them`} has ${many(hit(worst), c.area.one, c.area.many)} above the limit.`),
        ],
      }
    },
  },
  launch: {
    beat: 'change',
    rule: 'The month when the most programmes start together. The paper uses this rule when no overload is in the way.',
    interest: [1, 0.7, 0.95, 0.9],
    write(c) {
      const P = c.programmes
      if (!P?.timed.length || reporters.start.write(c)) return
      const from = [...new Set(P.timed.map((p) => p.from))].filter((m) => m > c.now).sort((a, b) => a - b),
        at = (m) => P.timed.filter((p) => p.from === m),
        m = most(from, (x) => at(x).length)
      if (m === undefined) return
      const start = at(m),
        n = start.length,
        need = c.leaves.filter((l) => using(start, l).length),
        rest = P.timed.filter((p) => p.from > c.now && p.from !== m).sort((a, b) => a.from - b.from)
      return {
        nodes: need,
        fix: ['p', start[0].id, 'start'],
        size: 30 + 15 * n,
        sum: `30 + 15 × ${many(n, 'start')}`,
        marks: places(c, start),
        bill: `${up(many(n, 'start'))} in ${monthName(m)}`,
        head:
          n === 1
            ? `${start[0].name} starts in ${monthYear(m)}, and it changes ${caps(need.length)}`
            : `${up(num(n))} ${P.many} start in the same month: ${monthYear(m)}`,
        stand: [
          n === 1
            ? m === from[0]
              ? `No other ${P.one} starts before that.`
              : false
            : `Together, they change ${caps(need.length)}.`,
          `That is ${percent(need.length / c.leaves.length)} of the model.`,
        ],
        text: [
          n > 1 && `They are ${and(start.map(plan))}.`,
          `${plan(start[0])} ends in ${monthYear(start[0].to)}.`,
          rest.length > 0 &&
            `${up(many(rest.length, `other ${P.one}`, `other ${P.many}`))} ${is(rest.length, 'starts in another month', 'start in other months')}: ${some(rest.map((p) => `${plan(p)} (${monthYear(p.from)})`))}.`,
        ],
      }
    },
  },
  crowd: {
    beat: 'change',
    rule: 'The group with the most programmes at the same time.',
    interest: [0.9, 0.7, 1.05, 0.6],
    write(c) {
      const P = c.programmes
      if (!P?.timed.length) return
      const last = Math.max(...P.timed.map((p) => p.to)),
        span = [...Array(Math.min(120, last - c.now + 1))].map((_, k) => c.now + k),
        at = (g, m) => P.timed.filter((p) => p.from <= m && m <= p.to && inGroup(p, g))
      const busy = c.groups
        .map((g) => {
          const n = Math.max(...span.map((m) => at(g, m).length))
          return { g, n, when: span.filter((m) => at(g, m).length === n) }
        })
        .sort((a, b) => b.n - a.n || b.when.length - a.when.length)
      if (!busy.length || busy[0].n < 2) return
      const { g, n, when } = busy[0]
      const here = at(g, when[0]),
        same = busy.slice(1).filter((x) => x.n === n),
        lots = busy.filter((x) => x.n > 2).length,
        none = busy.filter((x) => !x.n).length,
        // the first run of months without a break
        run = when.filter((m, k) => m === when[0] + k),
        time =
          run.length > 1
            ? `From ${monthYear(run[0])} to ${monthYear(run.at(-1))}`
            : `In ${monthYear(run[0])}`,
        still = run.every((m) => at(g, m).every((p) => here.includes(p)))
      const known = g.leaves.every((l) => c.m(l) !== undefined)
      return {
        subject: g.id,
        nodes: [g],
        fix: ['p', most(here, (p) => p.from).id, 'start'],
        size: 20 * n + Math.min(20, when.length),
        sum: `20 × ${n} ${P.many} + ${Math.min(20, when.length)} for the months`,
        marks: [[g, `${g.short}: ${n}`]],
        bill: `${up(num(n))} at once in ${g.short}`,
        head: `${g.short} gets ${num(n)} ${P.many} at the same time`,
        stand: [
          known
            ? `The average ${c.level} of its ${g.leaves.length === 1 ? 'one capability' : caps(g.leaves.length)} is ${tidy(mean(g.leaves, c.m), 2)}.`
            : `It has ${caps(g.leaves.length)}.`,
        ],
        text: [
          `${time}, ${and(here.map(plan))} ${n === 2 ? 'both' : 'all'} change ${grp(g)}.${still ? '' : ' Then the mix changes, but not the number.'}`,
          same.length
            ? `${some(same.map((x) => grp(x.g)))} also ${is(same.length, 'gets', 'get')} ${num(n)} at the same time.`
            : busy[1] && busy[1].n > 0
              ? `Next is ${grp(busy[1].g)}, with ${num(busy[1].n)}.`
              : `No other ${c.area.one} gets any.`,
          none > 0 && `${up(of(none, c.groups.length))} ${c.area.many} ${is(none, 'gets', 'get')} none.`,
          lots > 1 &&
            lots < c.groups.length &&
            `In all, ${of(lots, c.groups.length)} ${c.area.many} get three or more at the same time.`,
        ],
      }
    },
  },
  uncovered: {
    beat: 'change',
    rule: 'The group that no programme covers, with the most important gap to its target.',
    interest: [1.05, 0.7, 0.8, 0.4],
    write(c) {
      const P = c.programmes
      if (!P || !c.by.target) return
      const all = c.groups.filter((g) => !P.items.some((p) => inGroup(p, g))),
        free = all.filter((g) => g.leaves.every((l) => c.gap(l) !== undefined)),
        need = (g) => mean(g.leaves, (l) => Math.max(0, c.step(c.gap(l))) * (c.weight(l) ?? 3)),
        far = (g) => exact(mean(g.leaves, c.gap)),
        g = most(
          free.filter((x) => far(x) > 0),
          need,
        )
      if (!g) return
      const rows = [...g.leaves].sort((a, b) => c.gap(b) - c.gap(a)),
        rest = all.filter((x) => x !== g)
      return {
        subject: g.id,
        nodes: [g],
        fix: ['c', rows[0].id, 'maturity'],
        size: 25 + 7 * need(g),
        sum: `25 + 7 × ${tidy(need(g))}, the average gap × importance`,
        marks: [[g, g.short]],
        bill: `${g.short}: no ${P.one}`,
        head: `${g.short} is below its ${c.goal}, and no ${P.one} covers it`,
        stand: [
          g.leaves.length === 1
            ? `Its one capability is ${c.far(far(g))} short.`
            : `On average, its ${num(g.leaves.length)} capabilities are ${c.far(far(g))} short.`,
        ],
        text: [
          rows
            .slice(0, 3)
            .map(
              (l) =>
                `${cap(l)} is at ${c.at(c.m(l))} and ${c.gap(l) > 0 ? `must reach ${tidy(c.t(l), 2)}` : `has reached its ${c.goal}`}.`,
            )
            .join(' '),
          `The ${c.place} has ${many(P.items.length, P.one, P.many)}${P.items.length < P.all.length ? ' that did not end yet' : ''}. ` +
            (rest.length
              ? `${up(many(rest.length, `other ${c.area.one}`, `other ${c.area.many}`))} ${is(rest.length)} in none of them: ${some(rest.map(grp))}.`
              : `All other ${c.area.many} are in at least one of them.`),
        ],
      }
    },
  },
  money: {
    beat: 'money',
    rule: 'How few capabilities take a quarter of the cost.',
    interest: [0.95, 0.4, 0.6, 1],
    write(c) {
      const rich = priced(c).sort((a, b) => c.cost(b) - c.cost(a)),
        n = rich.length,
        total = sum(rich, c.cost)
      if (n < 5 || !(total > 0) || rich.some((l) => c.cost(l) < 0)) return
      const k = rich.findIndex((_, x) => sum(rich.slice(0, x + 1), c.cost) >= total / 4 - 1e-9) + 1,
        top = rich.slice(0, k),
        rest = rich.slice(k),
        share = sum(top, c.cost) / total
      if (!rest.length || c.cost(top.at(-1)) === c.cost(rest[0]) || c.cost(rich[0]) === c.cost(rich.at(-1)))
        return
      const piece = Math.round(share * 100) === 25 ? 'a quarter' : percent(share),
        ahead = top.every((l) => c.lead(l) !== undefined) && rest.every((l) => c.lead(l) !== undefined)
      const weak = c.by.target && top.filter((l) => c.gap(l) > 0)
      return {
        nodes: top,
        subject: top[0].id,
        fix: ['c', top[0].id, 'cost'],
        size: 95 - (160 * k) / n,
        sum: `95 − 160 × ${k} of ${n} capabilities`,
        marks: top.slice(0, 7).map((x) => [x, `${x.short} ${c.cash.short(c.cost(x))}`]),
        bill: k === 1 ? `${top[0].short} takes ${piece}` : `${up(num(k))} take ${piece}`,
        head:
          k === 1
            ? `${top[0].short} takes ${piece} of all the money`
            : `${up(num(k))} of ${n} capabilities take ${piece} of all the money`,
        stand: [
          ahead &&
            `${k === 1 ? `Its ${lower(c.by.advantage.label)}` : `Their average ${lower(c.by.advantage.label)}`} is ${tidy(mean(top, c.lead), 0)}. The others have an average of ${tidy(mean(rest, c.lead), 0)}.`,
          !ahead && `The other ${num(rest.length)} share the rest.`,
        ],
        text: [
          (k === 1
            ? `${cap(top[0])} costs ${c.cash.long(c.cost(top[0]))}${c.year}.`
            : `${cap(top[0])} costs the most, ${c.cash.long(c.cost(top[0]))}${c.year}. ${some(top.slice(1).map(cap), 7)} ${is(k - 1, 'follows', 'follow')}.`) +
            ` All the capabilities together cost ${c.cash.long(total)}.` +
            missing(c, rich, 'cost'),
          weak &&
            (k === 1
              ? `It ${weak.length ? 'is still below' : 'has reached'} its ${c.goal}.`
              : `${up(ofThem(weak.length, k))} ${is(weak.length)} still below ${is(weak.length, 'its', 'their')} ${c.goal}.`),
        ],
      }
    },
  },
  twins: {
    beat: 'money',
    rule: 'Two capabilities with exactly the same cost, and the widest difference in maturity.',
    interest: [1.05, 0.4, 0.6, 0.8],
    write(c) {
      if (!c.by.cost || !c.by.maturity) return
      const list = c.leaves.filter((l) => c.cost(l) > 0 && c.m(l) !== undefined),
        same = new Map()
      for (const l of list) same.set(c.cost(l), [...(same.get(c.cost(l)) ?? []), l])
      const pairs = [...same.values()]
        .filter((a) => a.length > 1)
        .map((a) => ({ high: most(a, c.m), low: most(a, (l) => -c.m(l)), n: a.length }))
        .map((x) => ({ ...x, diff: exact(c.m(x.high) - c.m(x.low)) }))
        .sort((a, b) => b.diff - a.diff || c.cost(b.high) - c.cost(a.high))
      const x = pairs[0]
      if (!x || c.step(x.diff) < 1) return
      const price = c.cost(x.high)
      return {
        subject: x.low.id,
        nodes: [x.high, x.low],
        fix: ['c', x.low.id, 'maturity'],
        size: 20 + 22 * c.step(x.diff),
        sum: `20 + 22 × ${tidy(c.step(x.diff), 2)} levels`,
        marks: [x.high, x.low].map((l) => [l, `${l.short}: ${c.at(c.m(l))}`]),
        bill: `Same price, ${c.far(x.diff)} apart`,
        head: `${c.cash.unit ? `${c.cash.short(price)}${c.year}` : 'The same cost'} buys ${c.at(c.m(x.high))} in ${x.high.short}, and ${c.at(c.m(x.low))} in ${x.low.short}`,
        stand: [`The difference is ${c.far(x.diff)}, and the cost is the same.`],
        text: [
          `${cap(x.high)} and ${cap(x.low)} each cost ${c.cash.long(price)}${c.year}.${x.n > 2 ? ` ${up(caps(x.n - 2))} more ${is(x.n - 2, 'has', 'have')} the same cost.` : ''}`,
          c.gap(x.high) !== undefined &&
            c.gap(x.low) !== undefined &&
            `The ${c.goal} is ${tidy(c.t(x.high), 2)} for ${x.high.short} and ${tidy(c.t(x.low), 2)} for ${x.low.short}.`,
          'The model does not say why. That is a good question for the owners.',
        ],
      }
    },
  },
  odd: {
    beat: 'money',
    rule: 'A capability of low importance that costs more than the most important ones.',
    interest: [1.1, 0.5, 0.5, 0.6],
    write(c) {
      if (!c.by.cost || !c.by.importance) return
      const list = c.leaves.filter((l) => c.cost(l) !== undefined && c.i(l) !== undefined)
      if (!list.length) return
      const high = Math.max(...list.map(c.i)),
        top = list.filter((l) => c.i(l) === high),
        heavy = Math.max(...list.map(c.weight)),
        less = (l) => top.filter((x) => c.cost(x) < c.cost(l)),
        minor = list
          .filter((l) => heavy - c.weight(l) >= 2)
          .sort((a, b) => c.cost(b) - c.cost(a) || c.i(a) - c.i(b)),
        l = minor[0]
      if (!l || top.length < 2 || less(l).length < top.length / 2) return
      const n = less(l).length,
        cheap = [...top].sort((a, b) => c.cost(a) - c.cost(b))[0]
      return {
        subject: l.id,
        nodes: [l, ...less(l)],
        fix: ['c', l.id, 'importance'],
        size: 20 + (60 * n) / top.length,
        sum: `20 + 60 × ${n} of ${top.length} capabilities with the highest importance`,
        marks: [
          [l, `${l.short}: ${c.cash.short(c.cost(l))}`],
          [cheap, `${cheap.short}: ${c.cash.short(c.cost(cheap))}`],
        ],
        bill: `${l.short} costs more than ${num(n)}`,
        head: `${l.short} costs more than ${n === top.length ? 'each' : num(n)} of the ${num(top.length)} most important capabilities`,
        stand: [
          `Its importance is ${tidy(c.i(l), 2)} of ${c.by.importance.domain[1]}, and it costs ${c.cash.long(c.cost(l))}${c.year}.`,
        ],
        text: [
          `The paper compares ${cap(l)} with each of the ${num(top.length)} capabilities with importance ${tidy(high, 2)}. ${top.filter((x) => c.cost(x) === c.cost(cheap)).length > 1 ? `None of them costs less than ${cap(cheap)}` : `${cap(cheap)} costs the least of them`}, ${c.cash.long(c.cost(cheap))}${c.year}.` +
            missing(c, list, 'cost or importance'),
          c.gap(cheap) > 0 && `${cheap.short} is ${c.far(c.gap(cheap))} below its ${c.goal}.`,
          minor.length > 1 &&
            `Of the ${num(minor.length)} capabilities with importance ${tidy(Math.max(...minor.map(c.i)), 2)} or less, none costs more.`,
        ],
      }
    },
  },
  staff: {
    beat: 'people',
    rule: 'The group with the most people.',
    interest: [1, 0.5, 0.4, 1],
    write(c) {
      const list = c.leaves.filter((l) => c.staff(l) !== undefined)
      if (!list.length || list.length < c.leaves.length || c.groups.length < 3) return
      const of = (g) => sum(g.leaves, c.staff),
        total = sum(list, c.staff),
        sorted = [...c.groups].sort((a, b) => of(b) - of(a)),
        [g, next] = sorted
      if (!(of(g) > of(next))) return
      const few = [...list].sort((a, b) => c.staff(a) - c.staff(b))[0],
        alone = list.filter((l) => c.staff(l) === c.staff(few)).length === 1
      return {
        subject: g.id,
        nodes: [g],
        fix: ['c', most(g.leaves, c.staff).id, 'maturity'],
        size: 20 + (200 * of(g)) / total,
        sum: `20 + 200 × ${tidy((of(g) / total) * 100)} per cent of the people`,
        marks: [[g, `${g.short}: ${tidy(of(g), 0)}`]],
        bill: `${tidy(of(g), 0)} people in ${g.short}`,
        head: `${tidy(of(g), 0)} of ${tidy(total, 0)} people work in ${g.short}`,
        stand: [
          `That is ${percent(of(g) / total)} of the people, in one of the ${num(c.groups.length)} ${c.area.many}.`,
        ],
        text: [
          `${grp(g)} has ${caps(g.leaves.length)}. The largest is ${cap(most(g.leaves, c.staff))}, with ${tidy(c.staff(most(g.leaves, c.staff)), 0)} people. Next is ${grp(next)}, with ${tidy(of(next), 0)}.`,
          alone &&
            `The smallest capability is ${cap(few)}, with ${tidy(c.staff(few), 0)} ${c.staff(few) === 1 ? 'person' : 'people'}.` +
              (c.i(few) === undefined
                ? ''
                : ` Its ${lower(c.by.importance.label)} is ${tidy(c.i(few), 2)} of ${c.by.importance.domain[1]}.`),
        ],
      }
    },
  },
  journey: {
    beat: 'customers',
    rule: 'The journey with the widest average gap to its targets.',
    interest: [1.1, 0.85, 0.6, 0.95],
    write(c) {
      if (!c.journeys || !c.by.target) return
      const trips = c.journeys.items
        .map((j) => ({ j, all: j.nodes, steps: j.nodes.filter((l) => c.gap(l) !== undefined) }))
        .filter((x) => x.steps.length > 1 && x.steps.length === x.all.length)
        .map((x) => ({ ...x, far: exact(mean(x.steps, c.gap)) }))
        .sort((a, b) => b.far - a.far)
      const x = trips[0]
      if (!x || x.far <= 0) return
      const { j, steps } = x,
        n = steps.length,
        short = steps.filter((l) => c.gap(l) > 0).length,
        low = Math.min(...steps.map(c.m)),
        weak = steps.filter((l) => c.m(l) === low),
        next = trips[1],
        paid = steps.every((l) => c.cost(l) !== undefined)
      return {
        subject: j.id,
        nodes: steps,
        fix: ['c', most(steps, c.gap).id, 'maturity'],
        size: (55 * short) / n + 15 * c.step(x.far),
        sum: `55 × ${short} of ${n} steps + 15 × ${tidy(c.step(x.far), 2)} levels`,
        marks: weak.slice(0, 4).map((l) => [l, `${l.short}: ${c.at(low)}`]),
        bill: short === n ? `${j.name}: no step on ${c.goal}` : `${j.name}: ${many(short, 'weak step')}`,
        head:
          short === n
            ? `Every step of ${quote(j.name)} is below its ${c.goal}`
            : `${up(num(short))} of the ${num(n)} steps of ${quote(j.name)} ${is(short)} below ${is(short, 'its', 'their')} ${c.goal}`,
        stand: [
          weak.length > 3
            ? `${up(num(weak.length))} steps share the lowest place, at ${c.at(low)}.`
            : `The weakest ${is(weak.length, 'step is', 'steps are')} ${and(weak.map((l) => l.short))}, at ${c.at(low)}.`,
        ],
        text: [
          `Each step is one capability. On average, the ${num(n)} steps are ${c.far(x.far)} below their ${c.goal}.` +
            (paid ? ` They cost ${c.cash.long(sum(steps, c.cost))}${c.year}.` : ''),
          next &&
            (next.far > 0
              ? `${next.far === x.far ? `${quote(next.j.name)} has the same average.` : `Next is ${quote(next.j.name)}, at ${c.far(next.far)} below.`}`
              : `No other ${c.journeys.one} is below its ${c.goal} on average.`),
          short < n &&
            `${up(num(n - short))} of the steps ${is(n - short, 'has', 'have')} reached ${is(n - short, 'its', 'their')} ${c.goal}.`,
        ],
      }
    },
  },
  mood: {
    beat: 'customers',
    rule: 'The lowest mood in a journey, and the capabilities that work at that moment.',
    interest: [1.05, 0.6, 0.45, 1.1],
    write(c) {
      const trips = (c.journeys?.items ?? [])
        .map((j) => {
          const line = Array.isArray(j.data.mood)
              ? j.data.mood.filter(
                  (p) => Array.isArray(p) && finite(p[0]) !== undefined && finite(p[1]) !== undefined,
                )
              : [],
            stages = Array.isArray(j.data.stages)
              ? j.data.stages.filter(
                  (s) => s?.name && finite(s.start) !== undefined && finite(s.end) !== undefined,
                )
              : [],
            low = most(line, (p) => -p[1]),
            high = most(line, (p) => p[1]),
            at = (x) => stages.find((s) => s.start <= x && x < s.end) ?? stages.find((s) => s.end === x)
          return { j, low, high, bad: low && at(low[0]), top: high && at(high[0]) }
        })
        .filter((x) => x.bad && x.low[1] < x.high[1])
      const x = trips[0]
      if (!x) return
      const { j, low, high, bad, top } = x,
        unit = typeof j.data.unit === 'string' ? j.data.unit : 'step',
        when = (v) =>
          v === 0 ? 'at the start' : `${tidy(v)} ${unit}${v === 1 ? '' : 's'} after the start`,
        timed = j.steps.filter((s) => s.start !== undefined && s.end !== undefined),
        busy = [...new Set(timed.filter((s) => s.start <= low[0] && low[0] <= s.end).map((s) => s.node))],
        known = busy.filter((l) => c.m(l) !== undefined),
        weak = most(known, (l) => -c.m(l))
      return {
        subject: j.id,
        nodes: busy.length ? busy : j.nodes,
        fix: ['c', (weak ?? j.nodes[0]).id, 'maturity'],
        size: 62,
        sum: '62 for each journey with a mood',
        marks: busy.slice(0, 5).map((l) => [l, l.short]),
        bill: `Low point: ${bad.name}`,
        head: `The mood in ${quote(j.name)} is lowest at the step ${quote(bad.name)}`,
        stand: [
          `That is ${when(low[0])}.`,
          top && top !== bad && `The mood is highest at ${quote(top.name)}, ${when(high[0])}.`,
        ],
        text: [
          timed.length > 0 &&
            (busy.length
              ? `At the low point, ${caps(busy.length)} ${is(busy.length, 'works', 'work')} on the ${c.journeys.one}: ${some(busy.map(cap))}.`
              : `At the low point, the model shows no capability at work on the ${c.journeys.one}.`),
          known.length > 1 &&
            (known.filter((l) => c.m(l) === c.m(weak)).length > 1
              ? `None of them is weaker than ${cap(weak)}, at ${c.at(c.m(weak))}.`
              : `The weakest of them is ${cap(weak)}, at ${c.at(c.m(weak))}.`),
          `The ${c.journeys.one} goes through ${caps(j.nodes.length)}.`,
        ],
      }
    },
  },
  product: {
    beat: 'customers',
    rule: 'The product with the most capabilities below their target.',
    interest: [1, 0.8, 0.8, 0.9],
    write(c) {
      if (!c.products || !c.by.target) return
      const list = c.products.items
        .filter((p) => p.nodes.length > 1 && p.nodes.every((l) => c.gap(l) !== undefined))
        .map((p) => ({ p, n: p.nodes.length, short: p.nodes.filter((l) => c.gap(l) > 0).length }))
        .sort((a, b) => b.short - a.short || a.n - b.n)
      const x = list[0]
      if (!x || !x.short) return
      const { p, n, short } = x,
        worst = most(p.nodes, c.gap),
        core = c.leaves.filter((l) => c.products.items.every((q) => q.nodes.includes(l))),
        next = list[1]
      return {
        subject: p.id,
        nodes: p.nodes,
        fix: ['c', worst.id, 'maturity'],
        size: 25 + (50 * short) / n,
        sum: `25 + 50 × ${short} of ${n} capabilities`,
        marks: [...p.nodes]
          .sort((a, b) => c.gap(b) - c.gap(a))
          .slice(0, 4)
          .map((l) => [l, `${l.short}: ${c.at(c.m(l))}`]),
        bill: `${p.name}: ${short} below ${c.goal}`,
        head:
          short === n
            ? `${p.name} needs ${caps(n)}, and none has reached its ${c.goal}`
            : `${p.name} needs ${caps(n)}, and ${num(short)} of them ${is(short)} below ${is(short, 'its', 'their')} ${c.goal}`,
        stand: [`The widest gap is in ${worst.short}: ${c.far(c.gap(worst))}.`],
        text: [
          next &&
            next.short > 0 &&
            (next.short === short
              ? `${next.p.name} also has ${num(next.short)} below ${c.goal}, of ${num(next.n)}.`
              : `Next is ${next.p.name}, with ${num(next.short)} of ${num(next.n)}.`),
          c.products.items.length > 1 &&
            (core.length
              ? `${up(caps(core.length))} ${is(core.length)} in ${part(c.products.items.length, c.products.items.length, c.products.many)}: ${some(core.map(cap))}.`
              : `No capability is in ${c.products.items.length === 2 ? `both ${c.products.many}` : `all ${num(c.products.items.length)} ${c.products.many}`}.`),
        ],
      }
    },
  },
  load: {
    beat: 'pressure',
    rule: 'The highest load in any group.',
    interest: [0.85, 1, 0.7, 0.7],
    write(c) {
      const L = c.load
      if (!L) return
      const top = (x) => Math.max(...x.values),
        over = L.groups.filter((x) => top(x) > L.limit),
        x = most(L.groups, top),
        k = x.values.indexOf(top(x)),
        n = over.length,
        above = x.values.filter((v) => v > L.limit).length
      if (!n) return
      const next = most(
          L.groups.filter((y) => y !== x),
          top,
        ),
        span =
          L.kind === 'year' && L.n === 52
            ? 'weeks of the year'
            : L.kind === 'day'
              ? 'hours of the day'
              : 'values in the series'
      return {
        subject: x.g.id,
        nodes: over.map((y) => y.g),
        fix: ['c', x.g.leaves[0].id, 'maturity'],
        size: 25 + (50 * n) / L.groups.length + Math.min(25, ((top(x) - L.limit) / L.limit) * 100),
        sum: `25 + 50 × ${n} of ${L.groups.length} ${c.area.many} + ${tidy(Math.min(25, ((top(x) - L.limit) / L.limit) * 100))} for the highest peak`,
        marks: over.slice(0, 6).map((y) => [y.g, `${y.g.short} ${tidy(top(y))}${L.unit}`]),
        bill: `${tidy(top(x))}${L.unit} in ${x.g.short}`,
        head: `${L.label} in ${x.g.short} reaches ${L.value(top(x))} ${L.when(k)}`,
        stand: [
          `The limit is ${L.value(L.limit)}. ${up(num(n))} of ${L.groups.length} ${c.area.many} ${is(n, 'goes', 'go')} above it.`,
        ],
        text: [
          `${grp(x.g)} is above the limit in ${num(above)} of the ${L.n} ${span}.`,
          next &&
            `${top(next) === top(x) ? 'A peak of the same height is' : `The next highest peak is ${L.value(top(next))},`} in ${some(
              L.groups.filter((y) => y !== x && top(y) === top(next)).map((y) => grp(y.g)),
              3,
            )}${top(next) === top(x) ? ' too' : ''}.`,
          n > 2 &&
            `Above the limit at some time: ${some(
              over.map((y) => grp(y.g)),
              8,
            )}.`,
        ],
      }
    },
  },
  change: {
    beat: 'change',
    rule: 'What is different between this model and the earlier version inside it.',
    interest: [0.75, 0.5, 1, 1],
    write(c) {
      const old = c.atlas.baseline
      if (!old) return
      const d = treeDiff(old, c.atlas),
        n = d.gone.length + d.fresh.length + d.moved.length + d.named.length
      if (!n) return
      const first = d.fresh[0]?.now ?? d.moved[0]?.now ?? d.named[0]?.now ?? c.leaves[0]
      return {
        nodes: [...d.fresh, ...d.moved, ...d.named].map((x) => x.now),
        fix: ['c', first.id, 'maturity'],
        size: 40 + 4 * n,
        sum: `40 + 4 × ${many(n, 'change')}`,
        marks: [...d.fresh, ...d.moved].slice(0, 6).map((x) => [x.now, x.now.short]),
        bill: `${up(many(n, 'change'))} on the map`,
        ...family(
          d.fresh.map((x) => x.now),
          d.gone.map((x) => x.old),
          d.moved,
          d.named,
        ),
        stand: [
          `The paper compares the model with ${old.input.name ? quote(bare(old.input.name)) : 'the earlier version inside it'}.`,
        ],
      }
    },
  },
  lonely: {
    beat: 'life',
    rule: 'The capabilities that have no link at all.',
    interest: [0.45, 0.45, 1, 0.75],
    write(c) {
      if (c.links.length < 3) return
      const linked = new Set(c.links.flatMap((k) => [k.from, k.to])),
        list = c.leaves.filter((l) => !linked.has(l)),
        n = list.length
      if (!n || !linked.size) return
      const paid = c.by.cost && list.every((l) => c.cost(l) !== undefined)
      return {
        nodes: list,
        fix: ['c', list[0].id, 'maturity'],
        size: 30 + (90 * n) / c.leaves.length,
        sum: `30 + 90 × ${n} of ${c.leaves.length} capabilities`,
        marks: list.slice(0, 5).map((x) => [x, x.short]),
        bill: n === 1 ? `Nobody needs ${list[0].short}` : `${up(num(n))} that nobody needs`,
        head:
          n === 1
            ? `Nobody needs ${list[0].short}, and it needs nobody`
            : `${up(caps(n))} need nobody, and nobody needs them`,
        stand: [
          `That is what the model says. ${n === 1 ? 'It has no link to or from this capability.' : 'It has no link to or from these capabilities.'}`,
        ],
        text: [
          (n === 1 ? '' : `They are ${some(list.map(cap), 6)}. `) +
            `Either ${n === 1 ? 'it works' : 'they work'} alone, or a link is missing in the model.`,
          paid &&
            sum(list, c.cost) > 0 &&
            `${n === 1 ? 'It costs' : 'Together, they cost'} ${c.cash.long(sum(list, c.cost))}${c.year}.`,
        ],
      }
    },
  },
  names: {
    beat: 'life',
    rule: 'The word that is in the most names.',
    interest: [0.35, 0.25, 0.55, 1.05],
    write(c) {
      const skip = new Set(['and', 'the', 'for', 'with', 'from']),
        count = new Map()
      for (const l of c.leaves)
        for (const w of new Set(l.name.toLowerCase().match(/\p{L}[\p{L}'’]{2,}/gu) ?? []))
          if (!skip.has(w)) count.set(w, [...(count.get(w) ?? []), l])
      const sorted = [...count].sort((a, b) => b[1].length - a[1].length),
        [w, list] = sorted[0] ?? []
      if (!list || list.length < 3 || sorted[1]?.[1].length === list.length) return
      const n = list.length,
        second = sorted[1],
        same = second && sorted.filter((x) => x[1].length === second[1].length).length,
        long = [...c.leaves].sort((a, b) => b.name.length - a.name.length),
        letters = long[0].name.length
      return {
        nodes: list,
        fix: ['c', list[0].id, 'maturity'],
        size: 20 + (150 * n) / c.leaves.length,
        sum: `20 + 150 × ${n} of ${c.leaves.length} names`,
        marks: list.slice(0, 5).map((x) => [x, x.short]),
        bill: `${up(num(n))} times ${quote(up(w))}`,
        head: `${up(caps(n))} have ${quote(w)} in their name`,
        stand: [
          second && second[1].length > 1 && same === 1
            ? `Next is ${quote(second[0])}, in ${num(second[1].length)} names.`
            : 'No other word is in so many names.',
        ],
        text: [
          `They are ${some(
            list.map((l) => ref('c', l.id, l.name)),
            6,
          )}.`,
          long[1] &&
            long[1].name.length < letters &&
            `The longest name of all is ${ref('c', long[0].id, long[0].name)}, with ${letters} characters.`,
        ],
      }
    },
  },
  largest: {
    beat: 'life',
    rule: 'The domain with the most capabilities.',
    interest: [0.4, 0.2, 0.5, 1.05],
    write(c) {
      const D = [...c.domains].sort((a, b) => b.leaves.length - a.leaves.length),
        [d, next] = D
      if (D.length < 2 || d.leaves.length === next.leaves.length) return
      const n = d.leaves.length,
        paid = priced(c).length === c.leaves.length,
        dear = paid && most(D, (x) => sum(x.leaves, c.cost)),
        inside = c.links.filter((k) => k.from.domain === d && k.to.domain === d).length,
        small = D.filter((x) => x.leaves.length === D.at(-1).leaves.length)
      return {
        subject: d.id,
        nodes: d.leaves,
        fix: ['c', d.leaves[0].id, 'maturity'],
        size: 20 + (60 * n) / c.leaves.length,
        sum: `20 + 60 × ${n} of ${c.leaves.length} capabilities`,
        marks: d.leaves.slice(0, 5).map((l) => [l, l.short]),
        bill: `${d.short}: ${n} of ${c.leaves.length}`,
        head: `${d.name} is the largest domain, with ${of(n, c.leaves.length)} capabilities`,
        stand: [
          paid &&
            sum(dear.leaves, c.cost) > 0 &&
            (dear === d
              ? `It also costs the most: ${c.cash.long(sum(d.leaves, c.cost))}${c.year}.`
              : `But ${dear.name} costs the most: ${c.cash.long(sum(dear.leaves, c.cost))}${c.year}.`),
          !paid && `The ${c.place} has ${num(D.length)} domains.`,
        ],
        text: [
          `Next is ${next.name}, with ${num(next.leaves.length)}. ${small.length === 1 ? `${small[0].name} is the smallest, with ${num(small[0].leaves.length)}.` : ''}`.trim(),
          c.links.length > 0 &&
            inside > 0 &&
            `${up(of(inside, c.links.length))} links ${is(inside, 'stays', 'stay')} inside ${bare(d.name)}.`,
        ],
      }
    },
  },
}

/** The shortest circle: a list where each one needs the next, and the last one needs the first. */
function shortestRing(c) {
  let best
  const needs = new Map(c.leaves.map((l) => [l, []]))
  for (const k of c.links) needs.get(k.to)?.push(k.from)
  const heavy = (r) => sum(r, (l) => c.weight(l) ?? 0) / r.length
  for (const l of c.leaves) {
    const back = new Map([[l, undefined]]),
      queue = [l]
    search: while (queue.length) {
      const at = queue.shift()
      let depth = 1
      for (let x = at; back.get(x); x = back.get(x)) depth++
      if (best && depth > best.length) break
      for (const to of needs.get(at) ?? []) {
        if (to === l) {
          const ring = []
          for (let x = at; x; x = back.get(x)) ring.unshift(x)
          if (
            !best ||
            ring.length < best.length ||
            (ring.length === best.length && heavy(ring) > heavy(best))
          )
            best = ring
          break search
        }
        if (!back.has(to)) {
          back.set(to, at)
          queue.push(to)
        }
      }
    }
  }
  return best
}
/** The capabilities that need themselves through others. */
function inRings(c) {
  const next = new Map(c.leaves.map((l) => [l, []]))
  for (const k of c.links) next.get(k.from)?.push(k.to)
  return c.leaves.filter((l) => {
    const seen = new Set(),
      queue = [...next.get(l)]
    while (queue.length) {
      const at = queue.pop()
      if (at === l) return true
      if (seen.has(at)) continue
      seen.add(at)
      queue.push(...next.get(at))
    }
    return false
  })
}

// ---- Two versions of a model ----

/** Pairs of the same capability in two versions. An id gives the identity, or the name when the text has no ids. */
export function pairUp(before, after) {
  const byPlace = (a) => new Set(a.issues.filter((x) => x.code === 'missing-id').map((x) => x.id)),
    [lostOld, lostNew] = [byPlace(before), byPlace(after)],
    ids = new Map(before.leaves.filter((l) => !lostOld.has(l.id)).map((l) => [l.id, l])),
    names = new Map()
  for (const l of before.leaves) names.set(word(l.name), names.has(word(l.name)) ? null : l)
  const used = new Set(),
    pairs = [],
    fresh = []
  const take = (old, now) => (used.add(old), pairs.push({ old, now }))
  const wait = []
  for (const l of after.leaves) {
    const old = lostNew.has(l.id) ? undefined : ids.get(l.id)
    if (old && !used.has(old)) take(old, l)
    else wait.push(l)
  }
  for (const l of wait) {
    const old = names.get(word(l.name))
    if (old && !used.has(old)) take(old, l)
    else fresh.push(l)
  }
  return { pairs, fresh, gone: before.leaves.filter((l) => !used.has(l)) }
}
function treeDiff(before, after) {
  const { pairs, fresh, gone } = pairUp(before, after),
    home = (l) => l.parent?.name ?? 'the top level'
  return {
    fresh: fresh.map((now) => ({ now })),
    gone: gone.map((old) => ({ old })),
    named: pairs.filter((x) => x.old.name !== x.now.name),
    moved: pairs
      .filter((x) => x.old.parent?.id !== x.now.parent?.id && home(x.old) !== home(x.now))
      .map((x) => ({ ...x, from: home(x.old), to: home(x.now) })),
  }
}

// ---- The special edition: two versions of one model ----

const roleOrder = ['maturity', 'target', 'importance', 'cost', 'advantage']
/** All differences between an older newsroom and this one. */
export function differences(o, c) {
  const { pairs, fresh, gone } = pairUp(o.atlas, c.atlas),
    tree = treeDiff(o.atlas, c.atlas),
    get = { maturity: 'm', target: 't', importance: 'i', cost: 'cost', advantage: 'lead' },
    values = []
  const filled = [],
    lost = []
  let count = 0
  for (const role of roleOrder) {
    const label = (c.by[role] ?? o.by[role])?.label
    if (!label) continue
    for (const { old, now } of pairs) {
      const a = o[get[role]](old),
        b = c[get[role]](now)
      if (a === undefined && b !== undefined) filled.push({ role, label, l: now, is: b })
      if (a !== undefined && b === undefined) lost.push({ role, label, l: now, was: a })
      if (a === undefined || b === undefined) continue
      count++
      if (a !== b) values.push({ role, l: now, old, was: a, is: b, by: exact(b - a) })
    }
  }
  const checks = []
  if (o.assessed || c.assessed)
    for (const { old, now } of pairs) {
      const a = o.checked(old),
        b = c.checked(now),
        { label } = c.assessed ?? o.assessed
      if (a === undefined && b !== undefined) filled.push({ role: 'assessed', label, l: now, is: b })
      if (a !== undefined && b === undefined) lost.push({ role: 'assessed', label, l: now, was: a })
      if (a === undefined || b === undefined) continue
      count++
      if (a !== b) checks.push({ l: now, old, was: a, is: b })
    }
  // Links between capabilities that both versions have.
  const to = new Map(pairs.map((x) => [x.old, x.now])),
    key = (a, b) => `${a.id}\n${b.id}`,
    before = new Map(
      o.links
        .filter((k) => to.has(k.from) && to.has(k.to))
        .map((k) => [key(to.get(k.from), to.get(k.to)), k]),
    ),
    kept = new Set(pairs.map((x) => x.now)),
    after = new Map(
      c.links.filter((k) => kept.has(k.from) && kept.has(k.to)).map((k) => [key(k.from, k.to), k]),
    )
  const links = {
    fresh: [...after].filter(([k]) => !before.has(k)).map((e) => e[1]),
    gone: [...before]
      .filter(([k]) => !after.has(k))
      .map(([, k]) => ({ from: to.get(k.from), to: to.get(k.to) })),
    count: [...after].filter(([k]) => before.has(k)).length,
  }
  const items = (role) => {
    if (!o[role] && !c[role]) return undefined
    const all = (n) => n[role]?.all ?? n[role]?.items ?? [],
      left = new Set(all(o)),
      twins = []
    for (const now of all(c)) {
      const old =
        [...left].find((x) => x.id === now.id) ?? [...left].find((x) => word(x.name) === word(now.name))
      if (old) {
        left.delete(old)
        twins.push({ old, now })
      }
    }
    return { twins, fresh: all(c).filter((x) => !twins.some((y) => y.now === x)), gone: [...left] }
  }
  const P = items('programmes'),
    S = items('systems'),
    month = (x) => floor(x)
  const dates = !P
    ? []
    : P.twins
        .map(({ old, now }) => ({
          p: now,
          was: [month(old.start), month(old.end)],
          is: [month(now.start), month(now.end)],
        }))
        .filter((x) => [0, 1].some((k) => x.was[k] !== x.is[k]))
  const states = !S
    ? []
    : S.twins
        .filter(({ old, now }) => word(old.state) !== word(now.state))
        .map(({ old, now }) => ({ s: now, was: old.state, is: now.state }))
  // The other lists: which capabilities each product, journey, system, programme and unit has.
  const lists = Object.keys(usual).flatMap((role) => {
    const x = items(role)
    if (!x) return []
    const one = (c[role] ?? o[role]).one,
      many = (c[role] ?? o[role]).many,
      changed = x.twins.flatMap(({ old, now }) => {
        const was = old.nodes.map((l) => to.get(l) ?? l),
          fresh = now.nodes.filter((l) => !was.includes(l) && kept.has(l)),
          gone = was.filter((l) => !now.nodes.includes(l) && kept.has(l))
        return fresh.length + gone.length
          ? [{ role, one, many, name: now.name, fresh, gone, now, old }]
          : []
      })
    // New and gone programmes and systems have their own stories.
    if (role === 'programmes' || role === 'systems') return changed
    return [
      ...changed,
      ...x.fresh.map((now) => ({ role, one, many, name: now.name, now })),
      ...x.gone.map((old) => ({ role, one, many, name: old.name, old })),
    ]
  })
  return {
    filled,
    lost,
    lists,
    /** True when the two models are the same to the last letter. */
    twin: JSON.stringify(o.atlas.input) === JSON.stringify(c.atlas.input),
    pairs,
    fresh,
    gone,
    moved: tree.moved,
    named: tree.named,
    values,
    checks,
    links,
    dates,
    states,
    programmes: P,
    systems: S,
    /** How many values, months and links the page compared. */
    compared: { capabilities: pairs.length, values: count, links: links.count },
    of: (role) => values.filter((v) => v.role === role),
  }
}

/** The stories of the special edition, in the same form as the other reporters. */
export const changeReporters = {
  down: {
    beat: 'performance',
    rule: 'The capabilities with a lower maturity than before.',
    interest: [1.05, 1.2, 0.9, 0.7],
    write: (c, d, o) => climb(c, d, o, -1),
  },
  up: {
    beat: 'good news',
    rule: 'The capabilities with a higher maturity than before.',
    interest: [1.1, 0.8, 0.9, 1.05],
    write: (c, d, o) => climb(c, d, o, 1),
  },
  easy: {
    beat: 'risk',
    rule: 'The capabilities that reach their target because the target is lower now.',
    interest: [1.1, 1.15, 0.8, 0.5],
    write(c, d) {
      const list = eased(c, d),
        n = list.length
      if (!n) return
      const v = list[0]
      return {
        subject: v.l.id,
        nodes: list.map((x) => x.l),
        fix: ['c', v.l.id, 'target'],
        size: 75 + 5 * n,
        sum: `75 + 5 × ${caps(n)}`,
        marks: list.slice(0, 5).map((x) => [x.l, `${x.l.short}: ${tidy(x.was, 2)} to ${tidy(x.is, 2)}`]),
        bill: 'On target, the easy way',
        head:
          n === 1
            ? `${v.l.short} reaches its ${c.goal}: the ${c.goal} came down`
            : `${up(caps(n))} reach their ${c.goal}: the ${c.goal} came down`,
        stand: [`The ${lower(c.by.maturity.label)} did not change.`],
        text: [
          list
            .slice(0, 5)
            .map(
              (x) =>
                `The ${c.goal} of ${cap(x.l)} was ${tidy(x.was, 2)} and is now ${tidy(x.is, 2)}. The capability is still at ${c.at(c.m(x.l))}.`,
            )
            .join(' '),
        ],
      }
    },
  },
  aim: {
    beat: 'performance',
    rule: 'The other targets that changed.',
    interest: [0.9, 0.7, 0.8, 0.5],
    write(c, d) {
      const list = d
          .of('target')
          .filter((v) => !eased(c, d).includes(v))
          .sort((a, b) => Math.abs(b.by) - Math.abs(a.by)),
        n = list.length
      if (!n) return
      const v = list[0],
        higher = list.filter((x) => x.by > 0).length
      return {
        subject: v.l.id,
        nodes: list.map((x) => x.l),
        fix: ['c', v.l.id, 'target'],
        size: 35 + 5 * n,
        sum: `35 + 5 × ${many(n, 'target')}`,
        marks: list.slice(0, 5).map((x) => [x.l, `${x.l.short}: ${tidy(x.was, 2)} to ${tidy(x.is, 2)}`]),
        bill: `${up(many(n, 'new target'))}`,
        head:
          n === 1
            ? `The ${c.goal} of ${v.l.short} moves from ${tidy(v.was, 2)} to ${tidy(v.is, 2)}`
            : `${up(caps(n))} have a new ${c.goal}`,
        stand: [
          n === 1
            ? c.gap(v.l) === undefined
              ? ''
              : c.gap(v.l) > 0
                ? `It is now ${c.far(c.gap(v.l))} below it.`
                : 'It has reached it.'
            : higher === n
              ? 'All of them go up.'
              : !higher
                ? 'All of them go down.'
                : `${up(num(higher))} ${is(higher, 'goes', 'go')} up, and ${num(n - higher)} ${is(n - higher, 'goes', 'go')} down.`,
        ],
        text: [n > 1 && `${some(list.map((x) => `${cap(x.l)} (${tidy(x.was, 2)} to ${tidy(x.is, 2)})`))}.`],
      }
    },
  },
  bill: {
    beat: 'money',
    rule: 'The change in the cost.',
    interest: [1.15, 0.5, 0.6, 0.6],
    write(c, d, o) {
      const list = d.of('cost').sort((a, b) => Math.abs(b.by) - Math.abs(a.by)),
        n = list.length,
        whole = (r) => r.leaves.every((l) => r.cost(l) !== undefined)
      if (!n) return
      const net = exact(sum(list, (v) => v.by)),
        base = sum(
          d.pairs.filter((x) => o.cost(x.old) !== undefined),
          (x) => o.cost(x.old),
        ),
        v = list[0],
        all = whole(c) && whole(o)
      const line = (x) => `${cap(x.l)} (${tidy(x.was)} to ${tidy(x.is)})`,
        // The reader can calculate the difference again. If one decimal gives another number, the paper shows two.
        fine = Math.abs([v.is, -v.was, -v.by].reduce((a, x) => a + Number(x.toFixed(1)), 0)) > 1e-9 ? 2 : 1
      return {
        subject: v.l.id,
        nodes: list.map((x) => x.l),
        fix: ['c', v.l.id, 'cost'],
        size: 45 + (base > 0 ? Math.min(50, (1000 * Math.abs(net)) / base) : 0),
        sum: `45 + 10 for each per cent that the total changes, up to 50`,
        marks: list
          .slice(0, 5)
          .map((x) => [x.l, `${x.l.short}: ${x.by > 0 ? '+' : '−'}${tidy(Math.abs(x.by))}`]),
        bill: net ? `${net > 0 ? 'Up' : 'Down'} by ${c.cash.short(Math.abs(net))}` : 'Money moves',
        head:
          n === 1
            ? `${v.l.short} costs ${c.cash.short(Math.abs(v.by), fine)}${c.year} ${v.by > 0 ? 'more' : 'less'} than before`
            : net
              ? `${up(caps(n))} have a new cost, and together they cost ${c.cash.short(Math.abs(net))} ${net > 0 ? 'more' : 'less'}`
              : `Money moves between ${caps(n)}, and the total stays the same`,
        stand: [
          n === 1
            ? `It was ${c.cash.long(v.was, fine)}, and it is now ${c.cash.long(v.is, fine)}.`
            : `The largest change is in ${v.l.short}: from ${c.cash.long(v.was)} to ${c.cash.long(v.is)}.`,
        ],
        text: [
          n > 1 && `The changes: ${some(list.map(line), 6)}.`,
          all &&
            `All capabilities together cost ${c.cash.long(sum(c.leaves, c.cost))}${c.year} now. Before, it was ${c.cash.long(sum(o.leaves, o.cost))}.${
              d.fresh.length + d.gone.length
                ? ' These two totals count the capabilities that are new or gone too.'
                : ''
            }`,
        ],
      }
    },
  },
  weight: {
    beat: 'performance',
    rule: 'The capabilities with another importance.',
    interest: [1, 0.8, 0.8, 0.6],
    write(c, d) {
      const list = d.of('importance').sort((a, b) => Math.abs(b.by) - Math.abs(a.by)),
        n = list.length
      if (!n) return
      const v = list[0]
      return {
        subject: v.l.id,
        nodes: list.map((x) => x.l),
        fix: ['c', v.l.id, 'importance'],
        size: 35 + 5 * n,
        sum: `35 + 5 × ${caps(n)}`,
        marks: list.slice(0, 5).map((x) => [x.l, `${x.l.short}: ${tidy(x.was, 2)} to ${tidy(x.is, 2)}`]),
        bill: `${v.l.short}: importance ${tidy(v.is, 2)}`,
        head:
          n === 1
            ? `${v.l.short} is ${v.by > 0 ? 'more' : 'less'} important than before`
            : `${up(caps(n))} have another importance than before`,
        stand: [
          `The importance of ${v.l.short} was ${tidy(v.was, 2)} and is now ${tidy(v.is, 2)} of ${c.by.importance.domain[1]}.`,
        ],
        text: [
          n > 1 &&
            `The changes: ${some(
              list.map((x) => `${cap(x.l)} (${tidy(x.was, 2)} to ${tidy(x.is, 2)})`),
              6,
            )}.`,
        ],
      }
    },
  },
  tree: {
    beat: 'structure',
    rule: 'The capabilities that are new, gone, moved or renamed.',
    interest: [0.8, 0.6, 1.1, 1.05],
    write(c, d) {
      const n = d.gone.length + d.fresh.length + d.moved.length + d.named.length
      if (!n) return
      const first = d.fresh[0] ?? d.moved[0]?.now ?? d.named[0]?.now
      return {
        nodes: [...d.fresh, ...[...d.moved, ...d.named].map((x) => x.now)],
        fix: ['c', (first ?? c.leaves[0]).id, 'maturity'],
        size: 40 + 4 * n,
        sum: `40 + 4 × ${many(n, 'change')}`,
        marks: [...d.fresh, ...d.moved.map((x) => x.now)].slice(0, 6).map((x) => [x, x.short]),
        bill: `${up(many(n, 'change'))} on the map`,
        ...family(d.fresh, d.gone, d.moved, d.named),
        stand: [
          `The model has ${caps(c.leaves.length)} now. Before, it had ${num(d.pairs.length + d.gone.length)}.`,
        ],
      }
    },
  },
  wires: {
    beat: 'structure',
    rule: 'The links that are new or gone.',
    interest: [0.5, 1, 1.1, 0.5],
    write(c, d) {
      const { fresh, gone } = d.links,
        n = fresh.length + gone.length
      if (!n) return
      const line = (k) => `${cap(k.from)} to ${cap(k.to)}`,
        both = [...new Set([...fresh, ...gone].flatMap((k) => [k.from, k.to]))]
      return {
        nodes: both,
        fix: ['c', both[0].id, 'maturity'],
        size: 30 + 3 * n,
        sum: `30 + 3 × ${many(n, 'link')}`,
        marks: both.slice(0, 5).map((x) => [x, x.short]),
        bill: `${up(many(n, 'link'))} changed`,
        head: !gone.length
          ? n === 1
            ? `${fresh[0].to.short} now needs ${fresh[0].from.short}`
            : `${up(many(n, 'new link'))} between capabilities`
          : !fresh.length
            ? n === 1
              ? `${gone[0].to.short} no longer needs ${gone[0].from.short}`
              : `${up(many(n, 'link'))} between capabilities ${is(n)} gone`
            : `${up(many(fresh.length, 'link'))} ${is(fresh.length)} new, and ${num(gone.length)} ${is(gone.length)} gone`,
        stand: [`The page compared the links between the ${caps(d.pairs.length)} that both versions have.`],
        text: [
          fresh.length > 0 && `New, from the supplier: ${some(fresh.map(line), 4)}.`,
          gone.length > 0 && `Gone: ${some(gone.map(line), 4)}.`,
        ],
      }
    },
  },
  dates: {
    beat: 'change',
    rule: 'The programmes that are new, gone, or have new months.',
    interest: [1.1, 0.9, 1, 0.8],
    write(c, d) {
      const P = d.programmes,
        n = d.dates.length + (P ? P.fresh.length + P.gone.length : 0)
      if (!n) return
      const W = c.programmes ?? { one: 'programme', many: 'programmes' },
        shift = (x, k) => x.is[k] - x.was[k],
        late = (g) => `${many(Math.abs(g), 'month')} ${g > 0 ? 'later' : 'earlier'}`
      // One end of a programme: it moves, it is new, or it is gone.
      const both = (x, k) => x.was[k] !== undefined && x.is[k] !== undefined
      const line = (x) =>
        and(
          [
            ['starts', 'start', 0],
            ['ends', 'end', 1],
          ].flatMap(([verb, name, k]) =>
            x.was[k] === x.is[k]
              ? []
              : both(x, k)
                ? [`${verb} in ${monthYear(x.is[k])}, ${late(shift(x, k))} than before`]
                : x.is[k] !== undefined
                  ? [`now has ${name === 'end' ? 'an' : 'a'} ${name}, in ${monthYear(x.is[k])}`]
                  : [`has no ${name} now, and it was in ${monthYear(x.was[k])}`],
          ),
        )
      const x = d.dates[0],
        nodes = [...new Set([...d.dates.map((y) => y.p), ...(P?.fresh ?? [])].flatMap((p) => p.nodes))]
      const first = x && [0, 1].find((k) => both(x, k) && shift(x, k))
      return {
        nodes,
        fix: x ? ['p', x.p.id, 'start'] : ['c', c.leaves[0].id, 'maturity'],
        size: 50 + 10 * n,
        sum: `50 + 10 × ${many(n, W.one, W.many)}`,
        marks: [...new Set(nodes.map((l) => l.group))].slice(0, 6).map((g) => [g, g.short]),
        bill: x
          ? first === undefined
            ? 'New months in the plan'
            : `${x.p.name}: ${late(shift(x, first))}`
          : `${up(many(n, 'change'))} in the plan`,
        head:
          d.dates.length === 1
            ? first === undefined
              ? `${x.p.name} ${x.is.some((v) => v !== undefined) ? 'has other months than before' : 'has no months any more'}`
              : `${x.p.name} ${first ? 'ends' : 'starts'} ${late(shift(x, first))}`
            : d.dates.length
              ? `${up(many(d.dates.length, W.one, W.many))} have new months`
              : [
                  P.fresh.length && `${up(many(P.fresh.length, `new ${W.one}`, `new ${W.many}`))}`,
                  P.gone.length &&
                    `${P.fresh.length ? num(P.gone.length) : up(many(P.gone.length, W.one, W.many))} ${is(P.gone.length)} gone`,
                ]
                  .filter(Boolean)
                  .join(', and '),
        stand: [nodes.length > 0 && `This touches ${caps(nodes.length)}.`],
        text: [
          d.dates
            .slice(0, 5)
            .map((y) => `${plan(y.p)} ${line(y)}.`)
            .join(' '),
          P?.fresh.length > 0 && `New: ${some(P.fresh.map(plan))}.`,
          P?.gone.length > 0 && `Gone: ${some(P.gone.map((y) => y.name))}.`,
        ],
      }
    },
  },
  state: {
    beat: 'technology',
    rule: 'The systems that are new, gone, or have another state.',
    interest: [0.8, 1.1, 1.2, 0.5],
    write(c, d) {
      const S = d.systems,
        n = d.states.length + (S ? S.fresh.length + S.gone.length : 0)
      if (!n) return
      const W = c.systems ?? { one: 'system', many: 'systems' },
        sorted = [...d.states].sort(
          (a, b) => stateOf(b.s) - stateOf(a.s) || b.s.nodes.length - a.s.nodes.length,
        ),
        x = sorted[0],
        nodes = [...new Set([...sorted.map((y) => y.s), ...(S?.fresh ?? [])].flatMap((s) => s.nodes))]
      const now = (y) =>
        !y.is
          ? 'without a state'
          : ending(y.s)
            ? 'at the end of support'
            : stateOf(y.s) === 1 && /age?ing/i.test(y.is)
              ? 'ageing'
              : quote(y.is)
      return {
        nodes,
        fix: x ? ['s', x.s.id, 'state'] : ['c', c.leaves[0].id, 'maturity'],
        size: 55 + 10 * n,
        sum: `55 + 10 × ${many(n, W.one, W.many)}`,
        marks: [...new Set(nodes.map((l) => l.group))].slice(0, 6).map((g) => [g, g.short]),
        bill: x ? `${x.s.name}: ${now(x)}` : `${up(many(n, W.one, W.many))} changed`,
        head:
          d.states.length === 1
            ? `${x.s.name} is now ${now(x)}`
            : d.states.length
              ? `${up(many(d.states.length, W.one, W.many))} have another state`
              : [
                  S.fresh.length && `${up(many(S.fresh.length, `new ${W.one}`, `new ${W.many}`))}`,
                  S.gone.length &&
                    `${S.fresh.length ? num(S.gone.length) : up(many(S.gone.length, W.one, W.many))} ${is(S.gone.length)} gone`,
                ]
                  .filter(Boolean)
                  .join(', and '),
        stand: [nodes.length > 0 && `This touches ${caps(nodes.length)}.`],
        text: [
          sorted
            .slice(0, 5)
            .map(
              (y) =>
                `${system(y.s)} ${y.was ? `was ${quote(y.was)}` : 'had no state'} and ${y.is ? `is now ${quote(y.is)}` : 'has no state now'}. It carries ${caps(y.s.nodes.length)}.`,
            )
            .join(' '),
          S?.fresh.length > 0 && `New: ${some(S.fresh.map(system))}.`,
          S?.gone.length > 0 && `Gone: ${some(S.gone.map((y) => y.name))}.`,
        ],
      }
    },
  },
  checks: {
    beat: 'risk',
    rule: 'The capabilities with another assessment date.',
    interest: [0.5, 1.05, 0.7, 0.4],
    write(c, d) {
      const list = d.checks.filter((x) => x.is > x.was).sort((a, b) => a.was - b.was),
        n = list.length
      if (!n) return
      const other = list.filter((x) => d.values.some((v) => v.role === 'maturity' && v.l === x.l)).length,
        l = list[0]
      return {
        subject: l.l.id,
        nodes: list.map((x) => x.l),
        fix: ['c', l.l.id, 'assessed'],
        size: 30 + 3 * n,
        sum: `30 + 3 × ${caps(n)}`,
        marks: list.slice(0, 5).map((x) => [x.l, x.l.short]),
        bill: `${up(many(n, 'new check'))}`,
        head:
          other || !c.by.maturity || !d.compared.values
            ? `${n === 1 ? l.l.short : up(caps(n))} ${is(n, 'has', 'have')} a new assessment`
            : `${n === 1 ? l.l.short : up(caps(n))} ${is(n, 'has', 'have')} a new assessment, and nothing moved`,
        stand: [
          c.by.maturity &&
            (other
              ? `The ${lower(c.by.maturity.label)} changed for ${other === n ? (n === 1 ? 'it' : 'all of them') : `${num(other)} of them`}.`
              : `The ${lower(c.by.maturity.label)} is the same as before.`),
        ],
        text: [
          `${cap(l.l)} waited the longest: its last assessment was in ${monthYear(l.was)}.`,
          n > 1 && `The others: ${some(list.slice(1).map((x) => cap(x.l)))}.`,
        ],
      }
    },
  },
  lists: {
    beat: 'structure',
    rule: 'The products, the journeys and the other lists that are new or gone, or have other capabilities than before.',
    interest: [0.8, 0.7, 1, 0.7],
    write(c, d) {
      const list = d.lists,
        n = list.length
      if (!n) return
      const x = list[0],
        nodes = [
          ...new Set(list.flatMap((y) => (y.fresh ? [...y.fresh, ...y.gone] : (y.now?.nodes ?? [])))),
        ],
        types = [...new Set(list.map((y) => y.many))]
      const verb = (y) => (y.role === 'products' ? 'needs' : 'has')
      const say = (y) =>
        !y.old
          ? 'is new.'
          : !y.now
            ? 'is gone.'
            : !y.fresh.length
              ? `no longer ${verb(y)} ${some(y.gone.map(cap))}.`
              : `now ${verb(y)} ${some(y.fresh.map(cap))}${y.gone.length ? `, and no longer ${some(y.gone.map(cap))}` : ''}.`
      return {
        nodes,
        fix: ['c', (nodes[0] ?? c.leaves[0]).id, 'maturity'],
        size: 35 + 4 * n,
        sum: `35 + 4 × ${many(n, 'change')}`,
        marks: nodes.slice(0, 5).map((l) => [l, l.short]),
        bill: n === 1 ? `${x.name} changes` : `${up(many(n, 'list'))} changed`,
        head:
          n === 1
            ? !x.old || !x.now
              ? `The ${x.one} ${quote(x.name)} is ${x.now ? 'new' : 'gone'}`
              : `The ${x.one} ${quote(x.name)} has other capabilities than before`
            : `${up(num(n))} ${types.length > 2 ? 'lists of capabilities' : types.join(' or ')} changed`,
        stand: [nodes.length > 0 && `This touches ${caps(nodes.length)}.`],
        text: [
          (n > 1 || (x.old && x.now)) &&
            list
              .slice(0, 4)
              .map((y) => `The ${y.one} ${quote(y.name)} ${say(y)}`)
              .join(' '),
          n > 4 && `${up(num(n - 4))} more changed.`,
        ],
      }
    },
  },
  known: {
    beat: 'structure',
    rule: 'The values that only one of the two versions has.',
    interest: [0.7, 0.9, 0.9, 0.6],
    write(c, d) {
      const { filled, lost } = d,
        n = filled.length + lost.length
      if (!n) return
      const kinds = (list) => {
          const by = new Map()
          for (const v of list) by.set(v.label, (by.get(v.label) ?? 0) + 1)
          return and([...by].map(([label, k]) => `${label} for ${caps(k)}`))
        },
        nodes = [...new Set([...filled, ...lost].map((v) => v.l))]
      return {
        nodes,
        fix: ['c', nodes[0].id, filled[0]?.role ?? 'maturity'],
        size: 30 + 2 * n,
        sum: `30 + 2 × ${many(n, 'value')}`,
        marks: nodes.slice(0, 5).map((l) => [l, l.short]),
        bill: `${up(many(n, 'value'))} ${filled.length ? (lost.length ? 'came or went' : 'more') : 'less'}`,
        head: !lost.length
          ? `The model knows more than before: ${many(n, 'new value')}`
          : !filled.length
            ? `The model knows less than before: ${many(n, 'value')} ${is(n)} gone`
            : `${up(many(filled.length, 'value'))} ${is(filled.length)} new, and ${num(lost.length)} ${is(lost.length)} gone`,
        stand: ['The other stories compare only the values that both versions have.'],
        text: [filled.length > 0 && `New: ${kinds(filled)}.`, lost.length > 0 && `Gone: ${kinds(lost)}.`],
      }
    },
  },
  same: {
    beat: 'life',
    rule: 'The paper uses this rule when it finds no difference at all.',
    interest: [1, 1, 1, 1],
    write(c, d) {
      if (changesOf(d)) return
      return {
        nodes: [],
        fix: ['c', c.leaves[0].id, 'maturity'],
        size: 100,
        sum: 'no other story',
        marks: [],
        bill: 'Nothing changed',
        head: 'Nothing changed, and that is the news',
        stand: [
          `The paper compared ${caps(d.compared.capabilities)} in two versions, and found no difference.`,
        ],
        text: [
          `It looked at the names, ${many(d.compared.values, 'value')}, ${many(d.compared.links, 'link')} and the lists of the model.`,
          d.twin
            ? 'Either nothing happened, or nobody wrote it down.'
            : 'But the two texts are not the same. The difference is in a part that the paper does not compare, such as a description, a load or the delay of a link.',
        ],
      }
    },
  },
}
const eased = (c, d) =>
  d.of('target').filter((v) => {
    const m = c.m(v.l)
    return (
      v.by < 0 &&
      m !== undefined &&
      !d.filled.some((x) => x.role === 'maturity' && x.l === v.l) &&
      v.was > m &&
      v.is <= m &&
      !d.of('maturity').some((x) => x.l === v.l)
    )
  })
function climb(c, d, o, sign) {
  const list = d
      .of('maturity')
      .filter((v) => Math.sign(v.by) === sign)
      .sort((a, b) => Math.abs(b.by) - Math.abs(a.by)),
    n = list.length
  if (!n) return
  const v = list[0],
    far = list.filter((x) => x.by === v.by),
    verb = sign > 0 ? ['climbs', 'climb'] : ['falls', 'fall'],
    both = d.pairs.filter((x) => o.m(x.old) !== undefined && c.m(x.now) !== undefined),
    // reached now, and not before
    there = list.filter((x) => c.gap(x.l) <= 0 && o.gap(x.old) > 0).length,
    left = list.filter((x) => c.gap(x.l) > 0 && o.gap(x.old) <= 0).length,
    total = c.step(sum(list, (x) => Math.abs(x.by)))
  return {
    subject: v.l.id,
    nodes: list.map((x) => x.l),
    fix: ['c', v.l.id, 'maturity'],
    size: (sign > 0 ? 50 : 55) + 8 * total,
    sum: `${sign > 0 ? 50 : 55} + 8 × ${tidy(total, 2)} levels in all`,
    marks: list.slice(0, 5).map((x) => [x.l, `${x.l.short}: ${tidy(x.was, 2)} to ${tidy(x.is, 2)}`]),
    bill: `${v.l.short} ${verb[0]}`,
    head:
      n === 1
        ? `${v.l.short} ${verb[0]} from ${c.at(v.was)} to ${c.at(v.is)}`
        : far.length === 1
          ? `${up(caps(n))} ${verb[1]}, and ${v.l.short} ${verb[0]} the most`
          : `${up(caps(n))} ${verb[1]}`,
    stand: [
      n > 1 && far.length === 1 && `It goes from ${c.at(v.was)} to ${c.at(v.is)}.`,
      n > 1 &&
        far.length > 1 &&
        `The largest step is ${c.far(Math.abs(v.by))}, in ${
          far.length === n
            ? 'each of them'
            : some(
                far.map((x) => x.l.short),
                3,
              )
        }.`,
      n === 1 &&
        c.gap(v.l) !== undefined &&
        (c.gap(v.l) > 0 ? `It is ${c.far(c.gap(v.l))} below its ${c.goal}.` : `It is on ${c.goal}.`),
    ],
    text: [
      n > 1 &&
        `The changes: ${some(
          list.map((x) => `${cap(x.l)} (${tidy(x.was, 2)} to ${tidy(x.is, 2)})`),
          6,
        )}.`,
      sign > 0 &&
        there > 0 &&
        n > 1 &&
        `${up(num(there))} of them ${is(there, 'reaches its', 'reach their')} ${c.goal}.`,
      sign < 0 &&
        left > 0 &&
        `${n === 1 ? 'It was' : `${up(num(left))} of them ${left === 1 ? 'was' : 'were'}`} on ${c.goal} before.`,
      `The average of the ${caps(both.length)} with a value in both versions was ${tidy(
        mean(both, (x) => o.m(x.old)),
        2,
      )} and is now ${tidy(
        mean(both, (x) => c.m(x.now)),
        2,
      )}.`,
    ],
  }
}
/** The headline and the text for new, gone, moved and renamed capabilities. */
function family(fresh, gone, moved, named) {
  const parts = [
    fresh.length && `${num(fresh.length)} ${is(fresh.length, 'arrives', 'arrive')}`,
    gone.length && `${num(gone.length)} ${is(gone.length, 'leaves', 'leave')}`,
    moved.length && `${num(moved.length)} ${is(moved.length, 'moves', 'move')} house`,
    named.length && `${num(named.length)} ${is(named.length, 'has a new name', 'have new names')}`,
  ].filter(Boolean)
  return {
    head: `On the map of capabilities, ${and(parts)}`,
    text: [
      fresh.length > 0 && `New: ${some(fresh.map(cap), 8)}.`,
      gone.length > 0 &&
        `Gone: ${some(
          gone.map((x) => bare(x.name)),
          8,
        )}.`,
      moved.length > 0 &&
        moved
          .slice(0, 3)
          .map((x) => `${cap(x.now)} moved from ${x.from} to ${x.to}.`)
          .join(' ') + (moved.length > 3 ? ` ${up(num(moved.length - 3))} more moved.` : ''),
      named.length > 0 &&
        named
          .slice(0, 2)
          .map((x) => `${quote(x.old.name)} is now ${ref('c', x.now.id, x.now.name)}.`)
          .join(' '),
    ],
  }
}
/** How many differences there are. */
export const changesOf = (d) =>
  d.values.length +
  d.checks.length +
  d.fresh.length +
  d.gone.length +
  d.moved.length +
  d.named.length +
  d.links.fresh.length +
  d.links.gone.length +
  d.dates.length +
  d.states.length +
  d.lists.length +
  d.filled.length +
  d.lost.length +
  [d.programmes, d.systems].reduce((s, x) => s + (x ? x.fresh.length + x.gone.length : 0), 0)
/** The stories of the special edition for one reader. */
export function findChanges(c, o, d, reader = 'ceo', taste = {}) {
  return collect(Object.entries(changeReporters), (r) => r.write(c, d, o), reader, taste)
}
/** Every difference as a row: the thing, what changed, before and after. */
export function changeTable(c, d) {
  const show = {
      maturity: (v) => tidy(v, 2),
      target: (v) => tidy(v, 2),
      importance: (v) => tidy(v, 2),
      cost: (v) => tidy(v),
      advantage: (v) => tidy(v),
    },
    short = (m) => monthYear(m).replace(/^(\w{3})\w*/, '$1'),
    rows = []
  for (const l of d.fresh) rows.push([cap(l), 'New', '', ''])
  for (const l of d.gone) rows.push([bare(l.name), 'Gone', '', ''])
  for (const x of d.moved) rows.push([cap(x.now), 'Place', x.from, x.to])
  for (const x of d.named) rows.push([cap(x.now), 'Name', x.old.name, x.now.name])
  for (const role of roleOrder)
    for (const v of d.of(role).sort((a, b) => Math.abs(b.by) - Math.abs(a.by)))
      rows.push([cap(v.l), c.by[role].label, show[role](v.was), show[role](v.is)])
  for (const x of d.dates)
    for (const [k, what] of [
      [0, 'Start'],
      [1, 'End'],
    ])
      if (x.was[k] !== x.is[k])
        rows.push([
          plan(x.p),
          what,
          ...[x.was[k], x.is[k]].map((v) => (v === undefined ? 'no month' : short(v))),
        ])
  for (const x of d.states) rows.push([system(x.s), 'State', x.was || 'no state', x.is || 'no state'])
  for (const [set, name, mark] of [
    [d.programmes, c.programmes?.one ?? 'programme', plan],
    [d.systems, c.systems?.one ?? 'system', system],
  ]) {
    for (const x of set?.fresh ?? []) rows.push([mark(x), `New ${name}`, '', ''])
    for (const x of set?.gone ?? []) rows.push([bare(x.name), `${up(name)} gone`, '', ''])
  }
  for (const k of d.links.fresh) rows.push([cap(k.to), `Needs ${k.from.short}`, 'no', 'yes'])
  for (const k of d.links.gone) rows.push([cap(k.to), `Needs ${k.from.short}`, 'yes', 'no'])
  for (const x of d.lists)
    rows.push(
      x.fresh
        ? [
            `${up(x.one)} ${quote(x.name)}`,
            'Capabilities',
            num(x.old.nodes.length),
            num(x.now.nodes.length),
          ]
        : [`${up(x.one)} ${quote(x.name)}`, x.now ? 'New' : 'Gone', '', ''],
    )
  const cell = (v, x) => (v.role === 'assessed' ? short(x) : show[v.role](x))
  for (const v of d.filled) rows.push([cap(v.l), v.label, 'no value', cell(v, v.is)])
  for (const v of d.lost) rows.push([cap(v.l), v.label, cell(v, v.was), 'no value'])
  for (const x of d.checks) rows.push([cap(x.l), c.assessed.label, short(x.was), short(x.is)])
  return rows
}
/** The front page stories of the older version that the paper of this version does not have any more. */
export function offThePage(c, o, reader) {
  const now = new Set(findNews(c, reader).map((s) => s.head))
  return setOrder(findNews(o, reader))
    .slice(0, SIDE + 1)
    .filter((s) => !now.has(s.head))
    .map((s) => s.head)
}

/** The nodes of a model text by id, each with the list that it is in. A node without an id gets its place, as in the library. */
function rawNodes(model) {
  const raw = new Map()
  const walk = (list, path) =>
    list.forEach((n, k) => {
      const at = path + (k + 1)
      raw.set(typeof n.id === 'number' ? String(n.id) : (n.id ?? at), { n, list })
      walk(n.children ?? [], at + '.')
    })
  walk(Array.isArray(model) ? model : (model.roots ?? model.capabilities ?? model.tree ?? [model]), '')
  return raw
}
/** An invented older version of a model, so that a person without one can see the special edition. */
export function olderExample(atlas) {
  const model = structuredClone(atlas.input),
    c = newsroom(atlas),
    raw = rawNodes(model)
  const pick = (part) => c.leaves[Math.floor(part * c.leaves.length)],
    set = (l, role, f) => {
      const id = c.by[role]?.id,
        n = raw.get(l.id)?.n
      if (!id || !n || typeof n[id] !== 'number') return
      const [lo, hi] = c.by[role].domain,
        v = f(n[id], hi - lo > 10 ? Math.round((hi - lo) / 10) : (hi - lo) / 8)
      n[id] = Number((role === 'cost' ? Math.max(0, v) : Math.min(hi, Math.max(lo, v))).toFixed(2))
    }
  for (const p of [0.08, 0.31, 0.57, 0.83]) set(pick(p), 'maturity', (v, s) => v - s)
  set(pick(0.44), 'maturity', (v, s) => v - 2 * s)
  set(pick(0.7), 'maturity', (v, s) => v + s)
  for (const p of [0.31, 0.44, 0.92]) set(pick(p), 'cost', (v) => v * 0.8)
  set(pick(0.16), 'cost', (v) => v * 1.3)
  // One target that came down: before, it was a step above the maturity.
  const met = c.leaves.find((l) => c.gap(l) === 0 && c.m(l) + c.step(1) < (c.by.target?.domain[1] ?? 0))
  if (met) set(met, 'target', (v, s) => v + 2 * s)
  set(pick(0.62), 'importance', (v, s) => v - 2 * s)
  if (c.assessed)
    for (const p of [0.08, 0.31, 0.44, 0.57, 0.95]) {
      const n = raw.get(pick(p).id)?.n,
        m = c.checked(pick(p))
      if (n && m !== undefined) n[c.assessed.id] = `${isoMonth(m - 9)}-01`
    }
  const P = Object.values(model.sets ?? {}).find((s) =>
      s.items === undefined
        ? false
        : c.programmes?.timed?.some((p) =>
            s.items.some((x) => x.name === p.name && typeof x.start === 'string'),
          ),
    ),
    p = P?.items.find((x) => monthOf(x.start) !== undefined)
  if (p) p.start = isoMonth(monthOf(p.start) - 3)
  const s = Object.values(model.sets ?? {})
      .flatMap((x) => x.items ?? [])
      .find((x) => x.state && stateOf(x) === 2),
    fine = c.systems?.items.find((x) => stateOf(x) === 0 && x.state)?.state
  if (s && fine) s.state = fine
  if (model.links?.length > 4) model.links.splice(2, 1)
  // One capability that is new today.
  const born = raw.get(pick(0.26).id)
  if (born && born.list.length > 1) {
    born.list.splice(born.list.indexOf(born.n), 1)
    const id = pick(0.26).id
    model.links = model.links?.filter((k) => k.from !== id && k.to !== id)
    for (const x of Object.values(model.sets ?? {}))
      for (const y of x.items ?? [])
        y.capabilities = y.capabilities?.filter((z) => (z?.capability ?? z) !== id)
  }
  delete model.baseline
  return { ...model, name: 'An invented older version' }
}

// ---- The readers and the order of the stories ----

export const readers = [
  { id: 'ceo', name: 'chief executive' },
  { id: 'risk', name: 'risk officer' },
  { id: 'arch', name: 'architect' },
  { id: 'new', name: 'new colleague' },
]
const finish = (kind, s, interest) => {
  const size = Math.round(Math.max(1, Math.min(100, s.size)))
  return {
    kind,
    subject: '',
    ...s,
    size,
    capped: s.size > 100,
    interest,
    value: Math.round(size * interest),
    stand: s.stand.filter(Boolean).join(' '),
    text: s.text
      .filter(Boolean)
      .map((t) => t.trim())
      .filter(Boolean),
  }
}
const collect = (list, write, reader, taste) => {
  const at = readers.findIndex((r) => r.id === reader)
  return list.flatMap(([kind, r]) => {
    const s = write(r)
    if (!s) return []
    const story = finish(kind, { ...s, beat: r.beat, rule: r.rule }, taste[kind] ?? r.interest[at])
    if (reader === 'ceo' && s.heads?.[0]) story.head = s.heads[0]
    return [story]
  })
}
/** All stories of a model for one reader, without an order. `taste` holds the interests that the player changed. */
export const findNews = (c, reader = 'ceo', taste = {}) =>
  collect(Object.entries(reporters), (r) => r.write(c), reader, taste)
/** The number of stories beside the lead. */
export const SIDE = 3
/**
 * The order of the paper. The highest value leads. Beside it stand the best stories from other beats, and never two about the
 * same capability. All others wait behind them in the order of their value. A story that the editor pins goes to the front.
 */
export function setOrder(list, pin) {
  const sorted = [...list].sort((a, b) => b.value - a.value),
    front = sorted.slice(0, 1)
  for (const strict of [true, false])
    for (const s of sorted) {
      if (front.length > SIDE) break
      if (front.includes(s)) continue
      if (strict && front.some((f) => f.beat === s.beat || (s.subject && f.subject === s.subject))) continue
      front.push(s)
    }
  const all = [...front, ...sorted.filter((s) => !front.includes(s))].map((s, i) => ({
      ...s,
      place: i + 1,
    })),
    pinned = all.find((s) => s.kind === pin)
  return pinned ? [pinned, ...all.filter((s) => s !== pinned)] : all
}

/** The last paragraph of the lead: what the story means for the reader of this edition. */
export function angle(c, story, reader) {
  const nodes = [...new Set(story.nodes.flatMap((n) => n.leaves))],
    n = nodes.length,
    one = n === 1
  if (!n) return ''
  const it = `The ${one ? 'capability' : caps(n)} in this story`
  if (reader === 'ceo') {
    const out = [],
      whole = sum(priced(c), c.cost)
    if (c.by.cost && nodes.every((l) => c.cost(l) !== undefined) && whole > 0) {
      const own = sum(nodes, c.cost)
      out.push(
        `${it} ${is(n, 'costs', 'cost')} ${c.cash.long(own)}${c.year}, ${percent(own / whole)} of all the cost.`,
      )
    }
    if (c.products) {
      const p = c.products.items.filter((x) => x.nodes.some((l) => nodes.includes(l))).length
      out.push(
        `${up(part(p, c.products.items.length, c.products.many))} ${is(p, 'needs', 'need')} ${one ? (out.length ? 'it' : 'the capability in this story') : `${p ? 'at least one' : 'any'} ${out.length ? 'of them' : 'capability in this story'}`}.`,
      )
    }
    return out.join(' ')
  }
  if (reader === 'risk') {
    if (!c.links.length || c.combined) return ''
    const wide = (l) => c.stops.of(l).size,
      top = most(nodes, wide),
      day = c.stops.timed ? ' within a day' : ', directly or through others'
    if (!wide(top)) return `A stop here reaches no other capability${c.stops.timed ? ' within a day' : ''}.`
    return one
      ? `If ${cap(top)} stops, ${many(wide(top), 'other')} ${is(wide(top), 'feels', 'feel')} it${day}.`
      : `The one to watch is ${cap(top)}. If it stops, ${many(wide(top), 'other')} ${is(wide(top), 'feels', 'feel')} it${day}.`
  }
  if (reader === 'arch') {
    if (c.systems) {
      const on = c.systems.items.filter((s) => stateOf(s) !== 3 && s.nodes.some((l) => nodes.includes(l))),
        old = on.filter((s) => stateOf(s) > 0),
        k = on.length
      if (!k)
        return `The model shows no ${c.systems.one} for ${one ? 'the capability' : 'the capabilities'} in this story.`
      const age =
        old.length &&
        (k === 1
          ? 'It is ageing or at the end.'
          : `${up(ofThem(old.length, k))} ${is(old.length)} ageing or at the end.`)
      return `${it} ${is(n, 'uses', 'use')} ${many(k, c.systems.one, c.systems.many)}${k < 5 ? `: ${and(on.map(system))}` : ''}.${age ? ` ${age}` : ''}`
    }
    const into = c.links.filter((k) => nodes.includes(k.to) && !nodes.includes(k.from)).length,
      out = c.links.filter((k) => nodes.includes(k.from) && !nodes.includes(k.to)).length
    return c.links.length
      ? `${up(many(into, 'link'))} ${is(into || 2, 'comes', 'come')} into this story from other capabilities, and ${many(out, 'link')} ${is(out || 2, 'goes', 'go')} out.`
      : ''
  }
  const l = c.atlas.find(story.subject) ?? (one ? nodes[0] : undefined)
  if (l?.description)
    return `What is ${ref(l.children.length ? 'g' : 'c', l.id, l.short)}? ${l.description.trim().replace(/([^.!?])$/, '$1.')}`
  if (!c.domains.length)
    return `${it} ${is(n, 'is one', `are ${num(n)}`)} of the ${caps(c.leaves.length)} in the model.`
  const d = c.domains.filter((x) => nodes.some((y) => y.domain === x))
  return `${it} ${is(n, 'is', 'are')} in ${d.length === 1 ? `the domain ${d[0].name}` : `${num(d.length)} of the ${num(c.domains.length)} domains`}.`
}

// ---- The small parts of the paper ----

/** Notices: what starts and ends, who waits for a check, and the family news of the map. */
export function notices(c) {
  const out = [],
    P = c.programmes
  if (P?.timed.length) {
    const near = (f) =>
        P.timed.filter((p) => p[f] >= c.now && p[f] - c.now <= 3).sort((a, b) => a[f] - b[f]),
      groups = (list, f) =>
        [...new Set(list.map((p) => p[f]))]
          .map((m) => `In ${monthYear(m)}: ${and(list.filter((p) => p[f] === m).map(plan))}.`)
          .join(' ')
    const soon = near('from'),
      ends = near('to'),
      later = P.timed.filter((p) => p.from > c.now).sort((a, b) => a.from - b.from)[0],
      last = [...P.timed].sort((a, b) => a.to - b.to)[0]
    if (soon.length) out.push(['Starting', groups(soon, 'from')])
    else if (later)
      out.push([
        'Starting',
        `No ${P.one} starts in the next three months. The next is ${plan(later)}, in ${monthYear(later.from)}.`,
      ])
    else out.push(['Starting', `No ${P.one} starts after ${monthYear(c.now)}.`])
    if (ends.length) out.push(['Ending', groups(ends, 'to')])
    else
      out.push([
        'Ending',
        `No ${P.one} ends in the next three months. The next to end is ${plan(last)}, in ${monthYear(last.to)}.`,
      ])
  }
  if (c.assessed) {
    const list = c.leaves.filter((l) => c.checked(l) !== undefined),
      age = (l) => c.now - c.checked(l),
      old = list.filter((l) => age(l) > 12).sort((a, b) => age(b) - age(a))
    out.push([
      'Wanted',
      old.length
        ? `A new assessment of ${some(
            old.map(
              (l, k) => `${cap(l)} (${k ? '' : 'the last one is '}${age(l)} months${k ? '' : ' old'})`,
            ),
            3,
          )}.`
        : `Nobody. All ${list.length === c.leaves.length ? '' : `${list.length} known `}assessments are from the last 12 months.`,
    ])
  }
  const old = c.atlas.baseline
  if (old) {
    const d = treeDiff(old, c.atlas),
      since = old.input.name ? ` since ${quote(old.input.name)}` : ''
    if (d.fresh.length)
      out.push([
        'Born',
        `${some(
          d.fresh.map((x) => cap(x.now)),
          4,
        )}${since}.`,
      ])
    if (d.moved.length)
      out.push([
        'Moved house',
        `${some(
          d.moved.map((x) => `${cap(x.now)} (to ${x.to})`),
          3,
        )}.`,
      ])
    if (d.named.length)
      out.push([
        'New name',
        d.named
          .slice(0, 2)
          .map((x) => `${x.old.name} is now ${cap({ id: x.now.id, short: x.now.name })}.`)
          .join(' '),
      ])
  }
  if (!out.length || (!P && !c.assessed)) {
    const linked = new Set(c.links.flatMap((k) => [k.from, k.to])),
      alone = c.leaves.filter((l) => !linked.has(l))
    if (alone.length && linked.size)
      out.push([
        'Alone',
        `${some(alone.map(cap), 4)}. The model has no link to or from ${alone.length === 1 ? 'it' : 'them'}.`,
      ])
  }
  const lost = c.atlas.issues.filter((x) => x.code === 'unknown-capability').map((x) => x.id)
  if (lost.length)
    out.push([
      'Lost',
      `The model points to ${some(
        [...new Set(lost)].map((x) => quote(bare(x))),
        3,
      )}, but no capability has ${new Set(lost).size === 1 ? 'this name' : 'these names'}. The paper leaves the links out.`,
    ])
  return out
}

/** The weather: the highest load of any group, as a line. A year starts in the month of the paper. */
export function weather(c) {
  const L = c.load
  if (!L) return undefined
  const from = L.kind === 'year' ? L.span(c.now)[0] : 0,
    line = Array.from({ length: L.n }, (_, k) => {
      const at = (from + k) % L.n,
        x = most(L.groups, (g) => g.values[at])
      return { at, value: x.values[at], g: x.g }
    })
  const say =
    L.kind === 'year'
      ? [1, 2, 3].map((k) => {
          const m = c.now + k,
            over = L.groups.filter((x) => L.peak(x, m) > L.limit),
            x = most(L.groups, (y) => L.peak(y, m)),
            v = L.value(L.peak(x, m))
          return over.length
            ? `${monthName(m)}: high pressure over ${over.length === 1 ? grp(x.g) : `${many(over.length, c.area.one, c.area.many)}, most of all ${grp(x.g)}`}, up to ${v}.`
            : `${monthName(m)}: calm. The highest load is ${v}, in ${grp(x.g)}.`
        })
      : (() => {
          const top = most(line, (x) => x.value),
            over = line.filter((x) => x.value > L.limit).length
          return [
            `The highest pressure is ${L.value(top.value)}, over ${grp(top.g)}, ${L.when(top.at)}.`,
            over
              ? `At least one ${c.area.one} is above the limit of ${L.value(L.limit)} in ${num(over)} of the ${L.n} ${L.kind === 'day' ? 'hours' : 'values'}.`
              : `No ${c.area.one} goes above the limit of ${L.value(L.limit)}.`,
          ]
        })()
  return {
    line,
    limit: L.limit,
    unit: L.unit,
    label: L.label,
    kind: L.kind,
    from,
    n: L.n,
    labels: L.labels,
    say,
    starts:
      L.kind === 'year' && c.programmes
        ? [...Array(12)].map((_, k) => c.programmes.timed.filter((p) => p.from === c.now + k).length)
        : [],
  }
}

/** The market: what costs the most, and what it gives. A row holds the capability and the text of each cell. */
export function market(c, rows = 10) {
  const list = priced(c)
    .filter((l) => c.cost(l) > 0)
    .sort((a, b) => c.cost(b) - c.cost(a))
    .slice(0, rows)
  if (list.length < 3) return undefined
  const head = ['Capability', `${c.by.cost.label}${c.cash.unit ? `, ${c.cash.unit}` : ''}`],
    cells = [(l) => tidy(c.cost(l))]
  if (list.some((l) => c.m(l) !== undefined)) {
    head.push(c.level === 'level' ? 'Level' : c.by.maturity.label)
    cells.push((l) =>
      c.m(l) === undefined ? '–' : tidy(c.m(l), 2) + (c.by.maturity.unit === '%' ? '%' : ''),
    )
  }
  const lead = list.every((l) => c.lead(l) !== undefined)
  if (lead) {
    head.push('Lead')
    cells.push((l) => tidy(c.lead(l)))
  }
  return {
    head,
    rows: list.map((l) => ({ l, cells: cells.map((f) => f(l)) })),
    note: `The ${num(list.length)} capabilities with the highest cost.${lead ? ` Lead is the ${lower(c.by.advantage.label)}${c.by.advantage.unit ? ` in ${c.by.advantage.unit}` : ''}.` : ''}`,
  }
}

/** The league table: the domains by average maturity, as in the sports pages. */
export function league(c) {
  if (!c.by.maturity) return undefined
  const goal = !!c.by.target,
    rows = c.domains
      .map((d) => {
        const known = d.leaves.filter((l) => c.m(l) !== undefined),
          aimed = d.leaves.filter((l) => c.gap(l) !== undefined)
        return {
          d,
          n: known.length,
          level: known.length ? exact(mean(known, c.m)) : undefined,
          won: aimed.filter((l) => c.gap(l) <= 0).length,
          of: aimed.length,
        }
      })
      .filter((x) => x.n)
      .sort((a, b) => b.level - a.level || b.won - a.won)
  if (rows.length < 3) return undefined
  return {
    head: [
      'Domain',
      'Capabilities',
      ...(goal ? [`On ${c.goal}`] : []),
      c.level === 'level' ? 'Average level' : `Average, ${c.by.maturity.unit || 'points'}`,
    ],
    rows: rows
      .slice(0, 12)
      .map((x) => ({ d: x.d, cells: [String(x.n), ...(goal ? [String(x.won)] : []), tidy(x.level, 2)] })),
    note: `The domains by the average ${lower(c.by.maturity.label)} of their capabilities.${rows.some((x) => x.n < x.d.leaves.length) ? ' Capabilities without a value do not play.' : ''}${rows.length > 12 ? ` ${up(num(rows.length - 12))} more domains stand below.` : ''}`,
  }
}

/** Why this story has its place, in sentences. */
export function why(s, reader) {
  const name = readers.find((r) => r.id === reader).name
  return [
    s.rule,
    `Its size is ${s.size} of 100: ${s.sum.replace(/× ([\d,.]+ of [^+]+?)(?= \+|$)/, '× ($1)')}${s.capped ? ', but not more than 100' : ''}. The interest of the ${name} is ${tidy(s.interest, 2)}. Size × interest gives the news value: ${s.value}.`,
  ]
}
/** One sentence when the model has too little for a paper, or an empty string. */
export function fits(atlas) {
  if (atlas.leaves.length < 3) return 'The paper needs at least three capabilities.'
  return findNews(newsroom(atlas)).filter((s) => s.beat !== 'life').length
    ? ''
    : 'The paper found only names in this model. Add a column with maturity, cost or needs.'
}

// ---- The desk: one value changes ----

const near = (x) => {
  // The nearest of 1, 2, 5, 10, 20, 50 and so on
  const p = 10 ** Math.floor(Math.log10(x))
  return [1, 2, 5, 10].map((k) => k * p).reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a))
}
/**
 * The values that the editor can change for one type of thing: c is a capability, g a group, p a programme and s a system.
 * Each field has a name, `get`, `show`, and `next(value, steps)`: the value after some steps, or undefined at the end of the scale.
 */
export function fieldsOf(c, type) {
  const all = [...c.atlas.measures.values()]
  const line = (role, m, by, show, lo = m.domain[0], hi = m.domain[1]) => ({
    role,
    key: m.id,
    label: lower(m.label),
    get: (n) => finite(n.data[m.id]),
    show: (v) => (v === undefined ? 'no value' : show(v)),
    next(v, k) {
      if (v === undefined)
        return Math.abs(k) > 1 ? undefined : exact(lo + Math.round((hi - lo) / 2 / by) * by)
      const to = exact(Math.min(hi, Math.max(lo, v + k * by)))
      return Math.abs(to - v) <= (Math.abs(k) - 1) * by + 1e-9 ? undefined : to
    },
  })
  const time = (role, key, label, get, lo, hi) => ({
    role,
    key,
    label,
    get: (x) => monthOf(get(x)),
    show: (v) => (v === undefined ? 'no month' : monthYear(v)),
    next(v, k, x) {
      if (v === undefined) return Math.abs(k) > 1 ? undefined : c.now
      const to = Math.min(hi(x), Math.max(lo(x), v + k))
      return Math.abs(to - v) < Math.abs(k) || to === v ? undefined : to
    },
    write: (v) => `${isoMonth(v)}-01`,
  })
  const pick = (role, key, label, get, options) => ({
    role,
    key,
    label,
    get: (x) => options.findIndex((o) => o.is(get(x))),
    show: (v) => options[v].name,
    next: (v, k) => (options[v + k] ? v + k : undefined),
    write: (v) => options[v].value,
  })
  const step = (m) => {
    const wide = m.domain[1] - m.domain[0]
    return wide <= 5 ? 0.5 : wide <= 12 ? 1 : near(wide / 20)
  }
  if (type === 'c') {
    const costs = priced(c)
        .map(c.cost)
        .filter((x) => x > 0)
        .sort((a, b) => a - b),
      a = c.assessed
    return [
      c.by.maturity && line('maturity', c.by.maturity, step(c.by.maturity), c.at),
      c.by.target && line('target', c.by.target, step(c.by.target), c.at),
      c.by.importance &&
        line(
          'importance',
          c.by.importance,
          c.by.importance.domain[1] <= 12 ? 1 : 5,
          (v) => `${tidy(v, 2)} of ${c.by.importance.domain[1]}`,
        ),
      costs.length &&
        line(
          'cost',
          c.by.cost,
          near(costs[Math.floor(costs.length / 2)] / 8),
          (v) => c.cash.long(v),
          0,
          costs.at(-1) * 3,
        ),
      c.by.advantage &&
        line(
          'advantage',
          c.by.advantage,
          near((c.by.advantage.domain[1] - c.by.advantage.domain[0]) / 20),
          (v) => tidy(v),
          0,
        ),
      a &&
        time(
          'assessed',
          a.id,
          lower(a.label),
          (l) => l.data[a.id],
          () => 0,
          () => c.start,
        ),
    ].filter(Boolean)
  }
  if (type === 'p')
    return [
      time(
        'start',
        'start',
        'start',
        (p) => p.data.start,
        () => c.start,
        (p) => monthOf(p.data.end) ?? c.start + 60,
      ),
      time(
        'end',
        'end',
        'end',
        (p) => p.data.end,
        (p) => monthOf(p.data.start) ?? c.start,
        () => c.start + 120,
      ),
    ]
  if (type === 's') {
    const own = [
      ...new Map(
        (c.systems?.items ?? []).filter((x) => x.state).map((x) => [word(x.state), x.state]),
      ).values(),
    ]
    for (const [k, name] of ['', 'ageing', 'end of support'].entries())
      if (name && !own.some((x) => stateOf({ state: x }) === k)) own.push(name)
    own.sort((x, y) => stateOf({ state: x }) - stateOf({ state: y }))
    const list = own.map((name) => ({
      name: name.replace(/-/g, ' '),
      value: name,
      is: (v) => word(v) === word(name),
    }))
    if (c.systems?.items.some((x) => !x.state))
      list.unshift({ name: 'no state', value: undefined, is: (v) => !v })
    return [pick('state', 'state', 'state', (x) => x.state, list)]
  }
  const p = all.find((x) => x.role === 'partner' && x.type === 'number'),
    d = all.find((x) => x.role === 'decision')
  return [
    d &&
      pick('decision', d.id, 'decision', (g) => g.data[d.id], [
        { name: 'open', value: 'open', is: (v) => verdict(v) === 'open' },
        { name: 'keep our own way', value: 'ours', is: (v) => verdict(v) === 'ours' },
        {
          name: `use the way of the ${lower(p?.label ?? 'partner')}`,
          value: 'theirs',
          is: (v) => verdict(v) === 'theirs',
        },
        { name: 'build something new', value: 'new', is: (v) => verdict(v) === 'new' },
      ]),
    p && line('partner', p, step(p), c.at),
  ].filter(Boolean)
}
/** Everything that the editor can change, by type and id. */
export function thing(c, type, id) {
  if (type === 'c') return c.leaves.find((l) => l.id === id)
  if (type === 'g') return c.groups.find((g) => g.id === id)
  return (type === 'p' ? (c.programmes?.all ?? []) : (c.systems?.items ?? [])).find((x) => x.id === id)
}
/** The model with some corrections, as model input. An edit is { type, id, key, value }, and value is what the text of the model gets. */
export function corrected(atlas, edits) {
  const model = structuredClone(atlas.input),
    raw = rawNodes(model)
  for (const { type, id, key, value } of edits) {
    const role = type === 'p' ? 'programmes' : 'systems',
      set = [...atlas.sets.values()].find((x) => x.role === role)?.id,
      at =
        type === 'c' || type === 'g'
          ? raw.get(id)?.n
          : model.sets?.[set]?.items.find((x, k) => (x.id ?? String(k + 1)) === id)
    if (!at) continue
    if (value === undefined) delete at[key]
    else at[key] = value
  }
  return model
}

// ---- A question for each story: the part that a meeting can use ----

const first = (s) => s.nodes[0]?.short ?? 'this capability'
const subjectOf = (c, s) => thing(c, 'g', s.subject)?.short ?? thing(c, 'c', s.subject)?.short ?? first(s)
const itemOf = (list, s) => list?.items.find((x) => x.id === s.subject)?.name ?? ''
const questions = {
  gap: (c, s) => `What is the next step for ${first(s)}, and when does it start?`,
  low: (c, s) =>
    s.nodes.length > 1
      ? `Which of these ${num(s.nodes.length)} do we improve first?`
      : `Do we improve ${first(s)} next, or can it wait?`,
  good: () => 'What did we learn here that can help the others?',
  above: (c, s) => `Do we need all of this quality in ${first(s)}?`,
  partner: () => 'Whose way is better here, and who decides it?',
  lead: (c, s) => `How do we keep this lead in ${first(s)}?`,
  share: (c, s) => `Who has the last word about ${first(s)}?`,
  ripple: (c, s) => `Who acts when ${first(s)} stops, and when did we last practise it?`,
  hub: (c, s) => `Do the people in ${first(s)} know who needs them?`,
  loop: () => 'Which of them can start first, without its supplier?',
  base: (c, s) => `Can ${s.nodes[1].short} carry ${first(s)}, and who checks it?`,
  lever: (c, s) => `Is ${first(s)} safe from the next round of savings?`,
  risk: () => 'Who looks at these capabilities, and what is the next date?',
  old: (c, s) => `Who assesses ${first(s)}, and when?`,
  support: () => 'What is the plan after the end of support, and who has it?',
  common: (c, s) => `What do we do on the day when ${itemOf(c.systems, s)} does not start?`,
  gapless: (c, s) => `How does ${first(s)} work today?`,
  start: (c, s) => `Can we move one of these starts, and who can decide it?`,
  launch: () => 'Is everybody ready for this month?',
  crowd: (c, s) => `Which of these changes can wait until ${subjectOf(c, s)} has time?`,
  uncovered: (c, s) => `Is it a decision that no ${c.programmes.one} covers ${subjectOf(c, s)}?`,
  money: (c, s) =>
    s.nodes.length > 1
      ? `Which of these ${num(s.nodes.length)} costs can we explain in one minute?`
      : `Can we explain the cost of ${first(s)} in one minute?`,
  twins: (c, s) => `What does ${first(s)} do better than ${s.nodes[1].short}, for the same money?`,
  odd: (c, s) => `Is ${first(s)} worth more to us than its importance says?`,
  staff: (c, s) => `Is ${subjectOf(c, s)} the place where we need the most people?`,
  journey: (c, s) => `Who looks after the whole of ${quote(itemOf(c.journeys, s))}, and not only one step?`,
  mood: (c, s) => `What can we change at the low point of ${quote(itemOf(c.journeys, s))}?`,
  product: (c, s) => `Which capability holds ${itemOf(c.products, s)} back the most?`,
  load: (c, s) => `What does ${subjectOf(c, s)} stop doing when the peak comes?`,
  change: () => 'Does everybody know the new map?',
  lonely: (c, s) =>
    s.nodes.length > 1
      ? 'Do they really work alone, or are links missing in the model?'
      : `Does ${first(s)} really work alone, or is a link missing in the model?`,
  names: (c, s) =>
    `Are these ${num(s.nodes.length)} different things, or one thing with ${num(s.nodes.length)} names?`,
  largest: (c, s) =>
    `Is ${c.atlas.domains.find((d) => d.id === s.subject)?.name ?? 'it'} one domain, or two?`,
  down: (c, s) => `What happened to ${first(s)}?`,
  up: (c, s) => `What helped ${first(s)}, and can it help the others?`,
  easy: (c) => `Who decided the lower ${c.goal}, and why?`,
  aim: (c) => `Who asked for the new ${c.goal}?`,
  bill: (c, s) => `What is behind the new cost of ${first(s)}?`,
  weight: () => 'What do we do in another way now?',
  tree: () => 'Does everybody know the new map?',
  wires: () => 'Did somebody test the new links?',
  dates: () => 'Who waits for these programmes, and do they know the new months?',
  state: () => 'Who has the plan for these systems?',
  lists: () => 'Who asked for these changes?',
  known: () => 'Who can check the new values?',
  checks: () => 'Which assessment comes next?',
  same: () => 'When do we look at this model again?',
}
/** The question of a story for a meeting. It asks, and it claims nothing. */
export const ask = (c, s) => questions[s.kind](c, s)

// ---- The paper as text, for a mail ----

/** The front page as plain text. `p` holds what the page shows: see `goToPress` in times.html. */
export function mail(p) {
  const out = [p.title.toUpperCase(), p.folio, '']
  const block = (title, lines) => lines.length && out.push('', title.toUpperCase(), ...lines)
  p.stories.forEach((s, k) => {
    out.push(...(k ? [''] : []), k ? s.head : s.head.toUpperCase(), ...[s.stand, ...s.text].filter(Boolean))
  })
  block(
    'Questions for the meeting',
    p.questions.map(
      (q, k) => `${k + 1}. ${q.text}${q.who ? ` Who: ${q.who}.` : ''}${q.when ? ` By: ${q.when}.` : ''}`,
    ),
  )
  for (const [title, lines] of p.boxes) block(title, lines)
  return plain(out.join('\n')) + '\n'
}

// ---- The picture: the model as land ----

/**
 * A small model for the map: each capability gets an area. The area is the cost, or the people when the model has no cost.
 * When most capabilities have neither, all areas are equal. `amount(node)` is the text under the name of a domain.
 */
export function landOf(c) {
  const known = (get) => c.leaves.filter((l) => get(l) > 0).length >= 0.8 * c.leaves.length,
    [kind, get, m] =
      c.by.cost && known(c.cost)
        ? ['cost', c.cost, c.by.cost]
        : c.by.people && known(c.staff)
          ? ['people', c.staff, c.by.people]
          : ['equal', () => 1]
  const model = structuredClone(c.atlas.input),
    raw = rawNodes(model),
    least = Math.min(...c.leaves.map(get).filter((v) => v > 0)),
    small = c.leaves.filter((l) => !(get(l) > 0)).length
  for (const l of c.leaves) raw.get(l.id).n.land = get(l) > 0 ? get(l) : least / 2
  const whole = (n) =>
    sum(
      n.leaves.filter((l) => get(l) > 0),
      get,
    )
  return {
    kind,
    input: {
      roots: Array.isArray(model) ? model : (model.roots ?? model.capabilities ?? model.tree ?? [model]),
      measures: { land: { label: 'Land', type: 'number', aggregate: 'sum' } },
    },
    amount: (n) =>
      kind === 'cost'
        ? c.cash.short(whole(n))
        : kind === 'people'
          ? many(Math.round(whole(n)), 'person', 'people')
          : caps(n.leaves.length),
    say: `${kind === 'equal' ? 'Each capability has the same area' : `Area is the ${lower(m.label)}`}${small ? `, and ${caps(small)} without ${kind === 'cost' ? 'a cost' : 'people'} ${is(small, 'gets', 'get')} a small area` : ''}.`,
  }
}
