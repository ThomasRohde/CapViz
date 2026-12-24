// The rules of Bank city, without a page: what the city takes from a model, which buildings are dangerous,
// where each building stands, how the dark spreads, and the sentences of the report.
// The page and the tests use this one file.

/** The city has place for this many buildings. */
export const MOST = 300
/** The usual rule: each part counts one time. 0 leaves a part out, and 2 multiplies it in two times. */
export const NORMAL = { importance: 1, weakness: 1, reach: 1 }

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const round = (v, digits = 2) => Math.round(v * 10 ** digits + 1e-7) / 10 ** digits
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
/** The same random numbers in each run. */
export const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const hash = (text) =>
  [...String(text)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)

// ---- Words ----

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']
export const word = (n) => WORDS[n] ?? String(n)
export const big = (s) => s.charAt(0).toUpperCase() + s.slice(1)
/** A label in the middle of a sentence. An acronym stays as it is. */
export const low = (s) => (/^\p{Lu}[\p{Lu}\d]/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
/** A number without needless digits. */
export const num = (v, digits = 1) => {
  const [whole, part] = String(round(v, digits)).split('.')
  return whole.replace(/\B(?=(\d{3})+$)/g, ' ') + (part ? `.${part}` : '')
}
/** A time in words: 0.5 is "30 minutes", 72 is "3 days". */
export function span(h) {
  if (h < 1) return count(Math.round(h * 60), 'minute')
  return h < 48 ? count(round(h, 1), 'hour') : count(round(h / 24, 1), 'day')
}
/** The same in short, for a name with its delay. The space does not break the line. */
export const brief = (h) =>
  (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${round(h, 1)} h` : span(h)).replace(' ', '\u00a0')

// ---- What the city takes from a model ----

const measure = (atlas, role) =>
  [...atlas.measures.values()].find(
    (m) =>
      m.role === role && m.type === 'number' && atlas.leaves.some((c) => atlas.number(m, c) !== undefined),
  )
/** A value on a scale up to 5. A scale that ends at 5 stays as it is. Another scale, such as percent, goes to 1 to 5. */
function onFive(m, v) {
  const [lo, hi] = m.domain
  const x = clamp(v, lo, hi)
  return hi === 5 && (lo === 0 || lo === 1) ? x : round(1 + (4 * (x - lo)) / (hi - lo))
}
const asIs = (m) => m.domain[1] === 5 && (m.domain[0] === 0 || m.domain[0] === 1)
const known = (atlas, m) => (m ? atlas.leaves.filter((c) => atlas.number(m, c) !== undefined).length : 0)

/** Can this model become a city? Returns '' or one sentence that says what is missing. */
export function fits(atlas) {
  const n = atlas.leaves.length,
    m = measure(atlas, 'maturity'),
    k = known(atlas, m)
  if (n < 6) return `This model has ${count(n, 'capability', 'capabilities')}. A city needs 6 or more.`
  if (n > MOST)
    return `This model has ${n} capabilities, and the city has place for ${MOST}. Use a part of the model.`
  if (!m)
    return 'This model has no maturity. The city needs it, because the lit windows show it. Add a column Maturity, for example with values from 1 to 5.'
  if (k < 6 || k * 2 < n)
    return `This model has a value for ${low(m.label)} on ${k} of ${n} capabilities. The city needs it on ${Math.max(6, Math.ceil(n / 2))} or more, because the lit windows show it.`
  if (atlas.leaves.every((c) => (atlas.number(m, c) ?? m.domain[1]) >= m.domain[1]))
    return `Each capability has the highest ${low(m.label)}. No building is dangerous, so there is nothing to find.`
  return ''
}

const TALLEST = 26
/** What the height of a building shows: the first of these that half of the capabilities have. */
function heightOf(atlas, caps) {
  for (const role of ['cost', 'people']) {
    const m = measure(atlas, role)
    if (!m || known(atlas, m) * 2 < caps.length) continue
    const values = caps.map((c) => atlas.number(m, c.node)),
      top = Math.max(...values.map((v) => v ?? 0))
    if (!(top > 0)) continue
    let step = 10 ** Math.floor(Math.log10(top / TALLEST))
    for (const k of [1, 2, 5, 10]) if (top / (step * k) <= TALLEST) { step *= k; break } // prettier-ignore
    return { role, label: m.label, unit: m.unit, step: round(step, 6), values }
  }
  if (atlas.links.length) return { role: 'reach', step: 1, values: caps.map((c) => c.customers.length) }
  const m = measure(atlas, 'importance')
  if (m) return { role: 'importance', label: m.label, step: 1, values: caps.map((c) => c.importance) }
  return { role: '', step: 1, values: caps.map(() => 3) }
}

/** The city of a model: one building for each capability, with the values that the rules use. */
export function readCity(atlas) {
  const by = Object.fromEntries(
    ['importance', 'maturity', 'target', 'cost'].map((role) => [role, measure(atlas, role)]),
  )
  const few = known(atlas, by.importance)
  if (few * 2 < atlas.leaves.length) by.importance = undefined
  // A model with one level has no districts: these capabilities stand together, without a name for the domain.
  const alone = atlas.domains.filter((d) => d.leaves.length === 1 && d.leaves[0] === d)
  const caps = atlas.leaves.map((node, i) => {
    const raw = {}
    for (const role in by) raw[role] = by[role] && finite(atlas.number(by[role], node))
    const five = (role) => (raw[role] === undefined ? undefined : onFive(by[role], raw[role]))
    const maturity = five('maturity')
    return {
      i,
      node,
      raw,
      maturity,
      id: node.id,
      name: node.name,
      short: node.short || node.name,
      domain: alone.includes(node) ? '' : node.domain.name,
      group: node.group.implicit || node.group === node.domain ? '' : node.group.name,
      importance: five('importance'),
      target: five('target'),
      weakness: maturity === undefined ? undefined : round(5 - maturity),
      customers: [],
      suppliers: [],
      programmes: [],
      units: [],
    }
  })
  const at = new Map(caps.map((c) => [c.node, c]))
  for (const l of atlas.links) {
    const from = at.get(l.from),
      to = at.get(l.to)
    from.customers.push({ cap: to, delay: finite(l.delay) })
    to.suppliers.push({ cap: from, delay: finite(l.delay) })
  }
  for (const c of caps) {
    c.customers.sort((a, b) => (a.delay ?? Infinity) - (b.delay ?? Infinity) || a.cap.i - b.cap.i)
    c.reach = c.customers.length + 1
  }
  const set = (role) =>
    [...atlas.sets.values()].find((s) => s.role === role && s.items.some((x) => x.nodes.length))
  for (const role of ['programmes', 'units'])
    for (const item of set(role)?.items ?? [])
      for (const node of item.nodes) at.get(node)[role].push(item.name)
  const height = heightOf(atlas, caps)
  caps.forEach((c, i) => {
    const v = height.values[i]
    c.height = v
    c.floors = v === undefined ? 1 : clamp(Math.round(v / height.step), 1, TALLEST + 1)
  })
  const parts = ['importance', 'weakness', 'reach'].filter((p) =>
    p === 'importance' ? by.importance : p === 'reach' ? atlas.links.length : true,
  )
  const n = caps.length,
    weak = caps.filter((c) => c.weakness > 0 && c.importance !== 0).length
  const marks = Math.max(1, Math.min(n >= 12 ? 5 : n >= 8 ? 3 : 2, weak))
  // A crane stands where most change programmes work, or without programmes where the target is highest above today.
  const work = (c) =>
    set('programmes')
      ? c.programmes.length
      : c.target === undefined
        ? 0
        : round((c.target ?? 0) - (c.maturity ?? 5))
  const busy = [...new Set(caps.map(work).filter((v) => v > 0))].sort((a, b) => a - b)
  const crane =
    busy.find((v) => caps.filter((c) => work(c) >= v).length <= Math.max(2, n * 0.2)) ?? Infinity
  for (const c of caps) c.crane = work(c) >= crane
  return {
    caps,
    parts,
    marks,
    height,
    measures: by,
    doors: Math.min(16, Math.max(Math.round(n * 0.18), Math.min(marks + 3, Math.ceil(n / 2)))),
    crane: crane === Infinity ? null : { by: set('programmes') ? 'programmes' : 'target', from: crane },
    links: atlas.links.length,
    timed: atlas.links.some((l) => finite(l.delay) !== undefined),
    partly: atlas.links.some((l) => finite(l.delay) === undefined),
    programmes: set('programmes')?.label,
    units: set('units')?.label,
    few: by.importance ? 0 : few,
    domains: [
      ...atlas.domains
        .filter((d) => !alone.includes(d))
        .map((d) => ({ name: d.name, short: d.short || d.name, node: d })),
      ...(alone.length ? [{ name: '', short: '', node: { children: alone } }] : []),
    ],
    at: (node) => at.get(node),
  }
}

/** One value as the model writes it: "3 of 5", "35%" or "12 points". */
export function valueText(city, role, cap) {
  const m = city.measures[role],
    v = cap.raw[role]
  if (v === undefined) return ''
  const digits = Math.abs(v) < 10 ? 2 : 1
  if (role === 'cost') return `${num(v, digits)}${m.unit ? ` ${m.unit}` : ''}`
  if (m.unit === '%') return `${num(v)}%`
  if (m.unit) return `${num(v, digits)} ${m.unit}`
  return `${num(v, digits)} of ${num(m.domain[1])}`
}
/** The word of the model for a measure, for the middle of a sentence. */
export const label = (city, role) => low(city.measures[role]?.label ?? role)

// ---- The rule ----

/** The danger of one building, or undefined when the model does not have a value that the rule needs. */
export function danger(city, cap, rule = NORMAL, weakness = cap.weakness) {
  let v = 1
  for (const p of city.parts) {
    if (!rule[p]) continue
    const x = p === 'weakness' ? weakness : cap[p]
    if (x === undefined) return undefined
    v *= x ** rule[p]
  }
  return round(v, 6)
}

/** All buildings under one rule. With equal danger, the weaker building comes first, then the one with more customers. */
export function rank(city, rule = NORMAL) {
  const value = new Map(city.caps.map((c) => [c, danger(city, c, rule)]))
  const order = city.caps.filter((c) => value.get(c) !== undefined)
  const other = (a, b) =>
    (b.weakness ?? 0) - (a.weakness ?? 0) ||
    b.reach - a.reach ||
    (b.importance ?? 0) - (a.importance ?? 0) ||
    (b.raw.cost ?? 0) - (a.raw.cost ?? 0) ||
    a.i - b.i
  order.sort((a, b) => value.get(b) - value.get(a) || other(a, b))
  const place = new Map()
  order.forEach((c, i) =>
    place.set(c, i && value.get(c) === value.get(order[i - 1]) ? place.get(order[i - 1]) : i + 1),
  )
  const five = order.slice(0, city.marks).filter((c) => value.get(c) > 0)
  const edge = five.length ? value.get(five.at(-1)) : Infinity
  return {
    rule,
    value,
    order,
    place,
    five,
    edge,
    tied: order.filter((c) => value.get(c) === edge && !five.includes(c)),
    unknown: city.caps.filter((c) => value.get(c) === undefined),
    /** Also true for a building with the same danger as the last of the five. */
    has: (c) => value.get(c) >= edge,
  }
}

export const same = (a, b, parts = Object.keys(NORMAL)) => parts.every((p) => a[p] === b[p])
/** The rule of the player, the normal rule, and each rule with one change: a part left out, or counted double. */
export function variants(city, rule = NORMAL) {
  const all = [{ label: 'Normal rule', rule: NORMAL }]
  if (city.parts.length > 1)
    for (const [w, text] of [
      [0, 'No '],
      [2, 'Double '],
    ])
      for (const p of city.parts) all.push({ label: text + p, rule: { ...NORMAL, [p]: w } })
  if (!all.some((v) => same(v.rule, rule, city.parts))) all.unshift({ label: 'Your rule', rule })
  return all.map((v) => ({ ...v, now: same(v.rule, rule, city.parts), result: rank(city, v.rule) }))
}

/** The rule in words: "strategic importance × maturity steps below 5 × reach". */
export function ruleText(city, rule = NORMAL) {
  const m = city.measures.maturity
  const words = {
    importance: label(city, 'importance'),
    weakness: `${low(m.label)} steps below ${asIs(m) ? 5 : 'the top'}`,
    reach: 'reach',
  }
  return city.parts.flatMap((p) => Array(rule[p]).fill(words[p])).join(' × ')
}
/** What the words of the rule mean. */
export function ruleNotes(city, rule = NORMAL) {
  const used = city.parts.filter((p) => rule[p]),
    notes = []
  if (used.includes('reach'))
    notes.push('Reach is the building itself and each building that needs it directly.')
  const moved = used
    .filter((p) => p !== 'reach')
    .map((p) => (p === 'weakness' ? 'maturity' : p))
    .filter((role) => !asIs(city.measures[role]))
  if (moved.length)
    notes.push(
      `For the rule, the page puts ${list(moved.map((r) => label(city, r)))} on a scale from 1 to 5.${moved.includes('maturity') ? ' The top is 5.' : ''}`,
    )
  return notes
}
/** The numbers of the rule for one building: "5 × 2.5 × 9 = 112.5". */
export function formula(city, cap, rule = NORMAL) {
  const parts = city.parts.flatMap((p) => Array(rule[p]).fill(num(cap[p], 2)))
  return parts.length > 1 ? `${parts.join(' × ')} = ${num(danger(city, cap, rule))}` : parts.join('')
}

/** The danger and the place of a building if only this one reaches its target. Null when no target is higher than today. */
export function repaired(city, cap, result) {
  if (cap.target === undefined || cap.maturity === undefined || cap.target <= cap.maturity) return null
  const v = danger(city, cap, result.rule, round(5 - cap.target))
  return {
    danger: v,
    place: 1 + result.order.filter((c) => c !== cap && result.value.get(c) > v).length,
  }
}

// ---- If they stop ----

/** A link without a delay counts as one day when other links have one. */
export const DAY = 24
/**
 * When each building goes dark if these stop at the same moment and nobody helps.
 * With delays in the model, `at` is in hours. Without delays, it is the number of links.
 */
export function blackout(city, stopped) {
  const at = new Map(stopped.map((c) => [c, 0])),
    open = new Map(at),
    done = []
  while (open.size) {
    const [cap, t] = [...open].reduce((a, b) => (b[1] < a[1] ? b : a))
    open.delete(cap)
    done.push(cap)
    for (const c of cap.customers) {
      const next = round(t + (city.timed ? (c.delay ?? DAY) : 1), 4)
      if (next < (at.get(c.cap) ?? Infinity)) {
        at.set(c.cap, next)
        open.set(c.cap, next)
      }
    }
  }
  const dark = done.filter((c) => !stopped.includes(c)).map((cap) => ({ cap, at: at.get(cap) }))
  return {
    dark,
    others: city.caps.length - stopped.length,
    by: (h) => dark.filter((d) => d.at <= h).length,
  }
}
/** The same in sentences. */
export function blackoutText(city, stopped, noun = 'capabilities') {
  if (!stopped.length || !city.links) return ''
  const b = blackout(city, stopped),
    n = b.dark.length,
    what = b.others === 1 ? 'the other one' : `the other ${b.others} ${noun}`
  const who = stopped.length === 1 ? 'it stops' : `all ${word(stopped.length)} stop at the same moment`
  if (!n) return `If ${who}, no other ${noun === 'buildings' ? 'building goes dark' : 'capability stops'}.`
  const verb = noun === 'buildings' ? 'dark' : 'stopped',
    last = b.dark.at(-1).at,
    are = (k) => `${k} ${k === 1 ? 'is' : 'are'}`
  if (!city.timed) {
    const first = b.by(1)
    return `If ${who}, ${first} of ${what} ${first === 1 ? 'feels' : 'feel'} it directly. ${n === first ? 'No more follow.' : `In the end, ${are(n)} ${verb}.`}`
  }
  const steps = [4, DAY, 7 * DAY]
    .filter((h, i, a) => h < last && b.by(h) > (i ? b.by(a[i - 1]) : 0))
    .slice(0, 2)
  if (!steps.length)
    return `If ${who}, ${n} of ${what} ${n === 1 ? 'is' : 'are'} ${verb} after ${span(last)}.${n < b.others ? ' No more follow.' : ''}`
  const [h, ...more] = steps
  return `If ${who}, ${b.by(h)} of ${what} ${b.by(h) === 1 ? 'is' : 'are'} ${verb} after ${span(h)}. ${more.map((x) => `After ${span(x)}, ${are(b.by(x))}. `).join('')}In the end, after ${span(last)}, ${are(n)}.`
}

// ---- What the five tell ----

/** "The five", "the three": how the page calls the buildings that it looks for. */
export const theFive = (n) => (n === 1 ? 'the most dangerous one' : `the ${word(n)}`)

/** Where the five stand. */
export function homes(five) {
  const n = five.length
  if (n < 2 || five.some((c) => !c.domain)) return ''
  const by = new Map()
  for (const c of five) by.set(c.domain, (by.get(c.domain) ?? 0) + 1)
  const [[first, k], second] = [...by].sort((a, b) => b[1] - a[1])
  if (k === n) return `${n === 2 ? 'Both' : `All ${word(n)}`} are in ${first}.`
  if (k === 1) return `They are in ${word(n)} different domains.`
  if (second[1] === k) return `${big(word(k))} are in ${first}, and ${word(k)} are in ${second[0]}.`
  return `${big(word(k))} of ${theFive(n)} are in ${first}.`
}
/** How many of the tallest buildings are in the five. Empty when the height shows no money and no people. */
export function tallest(city, result) {
  if (!['cost', 'people'].includes(city.height.role) || !result.five.length) return ''
  const n = city.marks,
    order = city.caps.filter((c) => c.height !== undefined).sort((a, b) => b.height - a.height)
  if (n < 2 || (order[n] && order[n].height === order[n - 1].height)) return '' // no clear set of tallest buildings
  const k = order.slice(0, n).filter(result.has).length
  const whose = `the ${word(n)} buildings with the highest ${low(city.height.label)}`
  if (k === n) return `They are also ${whose}.`
  return k
    ? `Of ${whose}, ${k === 1 ? 'only one is' : `${word(k)} are`} in ${theFive(n)}.`
    : `None of ${whose} is in ${theFive(n)}.`
}
/** What the five cost together, as a part of the total. */
export function costs(city, five) {
  const m = city.measures.cost
  if (!m || five.length < 2 || five.some((c) => c.raw.cost === undefined)) return ''
  const sum = (a) => a.reduce((s, c) => s + (c.raw.cost ?? 0), 0),
    mine = sum(five),
    total = sum(city.caps),
    part = (100 * mine) / total
  if (!(mine > 0)) return ''
  const missing = city.caps.some((c) => c.raw.cost === undefined)
  return `${m.label} of ${theFive(five.length)} together: ${num(mine)}${m.unit ? ` ${m.unit}` : ''}. This is ${part < 1 ? 'less than 1' : Math.round(part)}% of ${missing ? 'all known values' : 'the total'}.`
}
/** The change programmes of the model that contain a building. */
export function works(city, cap) {
  if (!city.programmes) return ''
  const p = cap.programmes
  if (!p.length) return `No ${low(single(city.programmes))} in the model.`
  return `${p.length === 1 ? single(city.programmes) : city.programmes}: ${some(p)}.`
}
/** Three names, and how many more. */
const some = (a) => (a.length > 3 ? `${a.slice(0, 3).join(', ')} and ${a.length - 3} more` : list(a))
/** One of a set: "Change programmes" gives "Change programme". */
export const single = (many) =>
  many
    .replace(/ies$/i, 'y')
    .replace(/(ss|sh|ch|x)es$/i, '$1')
    .replace(/([^s])s$/i, '$1')
/** Who needs a building, with the shortest delays first. */
export function customersText(city, cap, noun = 'capability', many = 'capabilities') {
  if (!city.links) return ''
  const all = cap.customers,
    n = all.length
  if (!n) return `No other ${noun} needs it.`
  const names = all.map((c) => c.cap.short + (c.delay === undefined ? '' : ` (${brief(c.delay)})`))
  return `${count(n, noun, many)} ${n === 1 ? 'needs' : 'need'} it: ${some(names)}.`
}
/** Why a marked building is not in the five: the part of the rule where it is lowest against the five. */
export function whyNot(city, cap, result) {
  const { five, rule } = result
  if (!result.place.has(cap)) {
    const gone = city.parts.filter((p) => rule[p] && cap[p] === undefined)
    return `The model has no ${list(gone.map((p) => label(city, p === 'weakness' ? 'maturity' : p)))} for it, so the rule cannot rank it.`
  }
  const mean = (p) => five.reduce((s, c) => s + Math.log(c[p]), 0) / five.length
  const [part] = city.parts
    .filter((p) => rule[p])
    .map((p) => [p, rule[p] * (Math.log(cap[p]) - mean(p))])
    .sort((a, b) => a[1] - b[1])[0]
  const role = part === 'weakness' ? 'maturity' : part
  const average = (f) => num(five.reduce((s, c) => s + f(c), 0) / five.length)
  const them = five.length === 1 ? 'The most dangerous one has' : `On average, ${theFive(five.length)} have`
  if (part === 'reach') {
    const n = cap.customers.length
    return `${n ? `${count(n, 'building')} ${n === 1 ? 'needs' : 'need'} it` : 'No building needs it'}. ${five.length === 1 ? `${average((c) => c.customers.length)} need the most dangerous one` : `On average, ${average((c) => c.customers.length)} need each of ${theFive(five.length)}`}.`
  }
  const m = city.measures[role]
  return `Its ${label(city, role)} is ${valueText(city, role, cap)}. ${them} ${average((c) => c.raw[role])}${m.unit === '%' ? '%' : ''}.`
}
/** Which buildings are in the five under each rule, in some short sentences. */
export function steady(city, rules) {
  if (rules.length < 2) return ''
  const now = rules.find((r) => r.now).result.five,
    always = now.filter((c) => rules.every((r) => r.result.has(c))),
    n = rules.length
  const names = (a) => list(a.map((c) => c.short))
  if (!now.length) return ''
  const equal = rules.some((r) => r.result.tied.length)
  if (always.length === now.length && equal)
    return `${now.length === 1 ? 'It stays the most dangerous one' : `${now.length === 2 ? 'Both' : `All ${word(now.length)}`} stay in ${theFive(city.marks)}`} under all ${word(n)} rules, but under one or more of them, other capabilities have the same danger.`
  if (always.length === now.length)
    return `The answer does not depend on the rule: ${now.length === 1 ? 'it is' : `${theFive(now.length)} are`} the same under all ${word(n)} rules.`
  if (!always.length)
    return `The answer depends on the rule. None of ${theFive(now.length)} stays under all ${word(n)} rules.`
  // With equal danger, the order of the model decides who is in. The page must not call that stable.
  const lucky = always.filter((c) =>
      rules.some(({ result: r }) => r.tied.length && r.value.get(c) === r.edge),
    ),
    firm = always.filter((c) => !lucky.includes(c)),
    rest = now.filter((c) => !always.includes(c)),
    where = `in ${theFive(city.marks)} under all ${word(n)} rules`,
    one = lucky.length === 1
  return [
    firm.length && `${names(firm)} ${firm.length === 1 ? 'stays' : 'stay'} ${where}.`,
    lucky.length &&
      `${names(lucky)} ${one ? 'is' : 'are'} ${firm.length ? 'there under all rules too' : where}, but under one or more of them, other capabilities have the same danger.`,
    `${names(rest)} ${rest.length === 1 ? 'depends' : 'depend'} on the rule.`,
  ]
    .filter(Boolean)
    .join(' ')
}

// ---- The plan of the city ----

/** The capabilities of one domain in blocks of at most five. A group stays together when it is not larger. */
function blocksOf(city, domain) {
  const groups = [],
    direct = []
  for (const c of domain.children.length ? domain.children : [domain])
    if (c.leaves.length === 1 && c.leaves[0] === c) direct.push(c)
    else groups.push([...c.leaves])
  if (direct.length) groups.push(direct)
  const parts = groups.flatMap((g) => {
    const n = Math.ceil(g.length / 5)
    return Array.from({ length: n }, (_, k) =>
      g.slice(Math.round((g.length * k) / n), Math.round((g.length * (k + 1)) / n)),
    )
  })
  // Many groups with one or two capabilities would make an empty city. They share a block.
  const small = parts.length > 3 && parts.reduce((s, p) => s + p.length, 0) / parts.length < 2.5
  const merged = []
  for (const p of parts)
    if (small && merged.length && merged.at(-1).length + p.length <= 4) merged.at(-1).push(...p)
    else merged.push(p)
  return merged.map((b) => b.map(city.at).sort((x, y) => y.floors - x.floors || x.i - y.i))
}

/** A place in a grid for each block, with the districts together, the tall ones at the back, and one park or more. */
export function planCity(city) {
  const districts = city.domains.map((d, index) => {
    const blocks = blocksOf(city, d.node)
    const caps = blocks.flat()
    return { ...d, index, blocks, caps, tall: caps.reduce((s, c) => s + c.floors, 0) / caps.length }
  })
  const n = districts.reduce((s, d) => s + d.blocks.length, 0)
  let cols = 1,
    rows = 1,
    least = Infinity
  for (let c = 1; c <= n + 1; c++) {
    const r = Math.ceil((n + 1) / c),
      waste = c * r - n - 1 + Math.abs(c - r) * 1.1
    if (c >= r && waste < least) [cols, rows, least] = [c, r, waste]
  }
  const cells = Array.from({ length: cols * rows }, (_, k) => ({ i: k % cols, j: Math.floor(k / cols), k }))
  const middle = (c) => Math.hypot(c.i - (cols - 1) / 2, c.j - (rows - 1) / 2)
  const park = [...cells].sort((a, b) => middle(a) - middle(b) || b.k - a.k)[0]
  const near = cells.map((c) =>
    cells.filter((o) => Math.abs(o.i - c.i) + Math.abs(o.j - c.j) === 1 && o !== park).map((o) => o.k),
  )
  const order = [...districts].sort((a, b) => b.tall - a.tall)
  let best = null
  const tries = clamp(Math.round(3000 / cells.length), 30, 160) // a large city must not block the page
  for (let seed = 1; seed <= tries; seed++) {
    const r = dice(seed),
      owner = cells.map((c) => (c === park ? -1 : null)),
      spots = new Map()
    let score = 0,
      torn = 0
    for (const d of order) {
      const mine = []
      for (const _ of d.blocks) {
        let pick = null,
          low = Infinity
        for (const c of cells) {
          if (owner[c.k] !== null) continue
          const touch = near[c.k].filter((k) => owner[k] === d.index).length
          const free = near[c.k].filter((k) => owner[k] === null).length
          const cost =
            (c.i + c.j) * (mine.length ? 0.25 : 1) +
            free * 0.55 -
            touch * 1.4 +
            r() * 1.6 +
            (mine.length && !touch ? 30 : 0)
          if (cost < low) [pick, low] = [c, cost]
        }
        if (low > 20) torn++
        owner[pick.k] = d.index
        mine.push(pick)
      }
      const mi = mine.reduce((s, c) => s + c.i, 0) / mine.length,
        mj = mine.reduce((s, c) => s + c.j, 0) / mine.length
      score += mine.reduce((s, c) => s + (c.i - mi) ** 2 + (c.j - mj) ** 2, 0)
      score += (mi + mj) * d.tall * 0.12 * mine.length
      spots.set(d, mine)
    }
    score += torn * 40
    if (!best || score < best.score - 1e-9) best = { score, spots, owner, torn }
  }
  const blocks = districts.flatMap((d) => {
    const back = best.spots.get(d).sort((a, b) => a.i + a.j - b.i - b.j || a.i - b.i),
      tall = [...d.blocks].sort(
        (a, b) => b.reduce((s, c) => s + c.floors, 0) - a.reduce((s, c) => s + c.floors, 0),
      )
    return back.map((c, k) => ({ i: c.i, j: c.j, district: d, caps: tall[k] }))
  })
  const parks = [park, ...cells.filter((c) => best.owner[c.k] === null)].map((c, kind) => ({
    i: c.i,
    j: c.j,
    kind,
  }))
  return { cols, rows, blocks, parks, districts, whole: !best.torn }
}

// ---- The report as text ----

/** The report as plain text, for a mail or a chat. */
/** The answer in one sentence. Other buildings with the same danger are a part of it. */
export function leadText({ five, tied }) {
  if (!five.length) return 'Under this rule, no capability is dangerous.'
  const more = !tied.length
    ? ''
    : ` ${tied.length < 3 ? list(tied.map((c) => c.short)) : `${big(word(tied.length))} more`} ${tied.length === 1 ? 'has' : 'have'} the same danger as ${five.length === 1 ? 'it' : `number ${five.length}`}.`
  return `Repair first: ${list(five.map((c) => c.short))}.${more}`
}
export function reportText(city, { title, note, date, result, rules, marks, doors }) {
  const { five, rule } = result,
    lines = [title, `Draft, ${date}. ${note}`, '']
  if (!five.length) return [...lines, leadText(result)].join('\n')
  lines.push(leadText(result), '')
  five.forEach((c, i) => {
    lines.push(
      `${i + 1}. ${c.name}${c.domain ? ` (${[c.group, c.domain].filter(Boolean).join(', ')})` : ''}`,
    )
    lines.push(`   ${facts(city, c)}`)
    const need = customersText(city, c)
    if (need) lines.push(`   ${need}`)
    lines.push(
      `   Danger: ${formula(city, c, rule)}. ${[targetText(city, c, result), works(city, c)].filter(Boolean).join(' ')}`.trimEnd(),
    )
    lines.push('   Owner:            Date:')
  })
  lines.push('')
  for (const s of [homes(five), costs(city, five), blackoutText(city, five), steady(city, rules)])
    if (s) lines.push(s)
  if (marks.length) lines.push('', inspectorText(city, result, marks, doors))
  lines.push('', assumptions(city, result))
  return lines.join('\n')
}
/** The values of one capability: "Strategic importance 5 of 5. Maturity 2.5 of 5, target 4 of 5." */
export function facts(city, cap) {
  const m = city.measures,
    out = []
  if (m.importance)
    out.push(
      cap.raw.importance === undefined
        ? `No ${label(city, 'importance')} in the model`
        : `${m.importance.label} ${valueText(city, 'importance', cap)}`,
    )
  out.push(
    cap.raw.maturity === undefined
      ? `No ${label(city, 'maturity')} in the model`
      : `${m.maturity.label} ${valueText(city, 'maturity', cap)}${cap.raw.target === undefined ? '' : `, ${label(city, 'target')} ${valueText(city, 'target', cap)}`}`,
  )
  return `${out.join('. ')}.`
}
/** What the target of the model does to the danger. */
export function targetText(city, cap, result) {
  if (!city.measures.target || !result.rule.weakness) return ''
  const name = label(city, 'target')
  if (cap.target === undefined) return `The model has no ${name} for it.`
  const r = repaired(city, cap, result)
  if (!r) return `Its ${name} is not higher than today, so the model plans no repair.`
  return `At its ${name} the danger is ${num(r.danger)}, number ${r.place}.`
}
/** The ones of the five that the player did not mark. With equal danger, another building is as good. */
export function missedOf(result, marks) {
  let equal = marks.filter((c) => result.tied.includes(c)).length
  return result.five
    .filter((c) => !marks.includes(c))
    .reverse()
    .filter((c) => !(result.value.get(c) === result.edge && equal-- > 0))
    .reverse()
}
/** How many marks on an equal building stand in the place of one of the five. */
export function insteadOf(result, marks) {
  const open = result.five.filter((c) => !marks.includes(c) && result.value.get(c) === result.edge).length
  return Math.min(open, marks.filter((c) => result.tied.includes(c)).length)
}
/** What the inspector found and missed. */
export function inspectorText(city, result, marks, doors) {
  const hit = marks.filter(result.has),
    missed = missedOf(result, marks),
    wrong = marks.filter((c) => !result.has(c)),
    n = result.five.length,
    names = (a) => list(a.map((c) => c.short))
  const equal = hit.filter((c) => result.tied.includes(c)),
    one = equal.length === 1,
    full = insteadOf(result, marks) === equal.length
  const also = equal.length
    ? ` ${names(equal)} ${one ? 'has' : 'have'} the same danger as number ${n}${full ? ` and ${one ? 'counts' : 'count'} as found` : ''}.`
    : ''
  const opened = `The inspector opened ${count(doors, 'door')} and marked ${count(marks.length, 'building')}.`
  const inside = hit.length - equal.length,
    all =
      inside < marks.length
        ? ''
        : inside === 1
          ? 'It is'
          : inside === 2
            ? 'Both are'
            : `All ${word(inside)} are`
  const found = `${opened} ${inside ? all || `${big(word(inside))} of them ${inside === 1 ? 'is' : 'are'}` : `${marks.length === 1 ? 'It is not' : 'None of them is'}`} ${n === 1 ? '' : 'in '}${theFive(n)}.${also}`
  return [
    found,
    missed.length && `Not marked: ${names(missed)}.`,
    wrong.length &&
      `Marked, but less dangerous: ${list(wrong.map((c) => c.short + (result.place.has(c) ? ` (number ${result.place.get(c)})` : ' (no value)')))}.`,
  ]
    .filter(Boolean)
    .join(' ')
}
/** What the result takes as true without a proof. */
export function assumptions(city, result) {
  const { rule, tied, unknown, five } = result
  return [
    `Assumptions: danger = ${ruleText(city, rule)}.`,
    ...ruleNotes(city, rule).map((s) => s.replaceAll('building', 'capability').replace('page', 'report')),
    (tied.length > 0 || five.some((c, i) => i && result.value.get(c) === result.value.get(five[i - 1]))) &&
      `With equal danger, the report puts the lower ${label(city, 'maturity')} first, then the greater reach.`,
    unknown.length &&
      `The rule cannot rank ${unknown.length < 5 ? list(unknown.map((c) => c.short)) : `${unknown.length} capabilities`}, because the model has no value there.`,
    !city.measures.importance &&
      `The model has no importance${city.few ? ' for most capabilities' : ''}, so the rule leaves it out.`,
    !city.links && 'The model has no links between capabilities, so the rule leaves reach out.',
    city.links &&
      `"If they stop" uses the ${city.timed ? 'delays on the links' : 'links'} of the model, and nobody helps.${city.timed && city.partly ? ' A link without a delay counts as 24 hours.' : ''}`,
    'The rule is a start for a discussion. Check the values with the owner of each capability.',
  ]
    .filter(Boolean)
    .join(' ')
}
