import { toMonths } from './atlas.js'
import {
  Look,
  caps,
  change,
  isNumber,
  listed,
  many,
  median,
  number,
  share,
  step,
  together,
  verb,
} from './check-kit.js'
import type { Draft } from './check-kit.js'
import type { CheckCase, CheckFix } from './check.js'
import { guessRole } from './roles.js'
import type { Measure, Node } from './types.js'

/** What the views need most. Most models have them for each capability. */
const core = ['cost', 'maturity', 'target', 'importance']
const grades = ['maturity', 'target', 'importance', 'partner']
/** A mark on a scale is never in another unit. */
const marks = [...grades, 'visibility', 'automation', 'load']
const round = (v: number) => Number(v.toPrecision(12))
const unitOf = (m: Measure) => (m.unit ? ' ' + m.unit : '')

/** Take the values of all cases away. */
const clear = (look: Look, key: string, cases: readonly CheckCase[], what = 'values'): CheckFix | null =>
  cases.length < 2
    ? null
    : {
        ...change(
          'Remove these ' + number(cases.length) + ' ' + what,
          cases.map(look.first, look).map((n) => step(n, n.data[key])),
          key,
        ),
        cases: cases.length,
      }

// Text where a number belongs -------------------------------------------------------------------------

const blank =
  /^(n\/?a|n\.a\.|nil|null|none|tb[acd]|unknown|not (applicable|assessed|known|rated)|\?+|[-–—.]+|#(n\/a|value!|ref!|div\/0!|name\?))$/i
const level = /^(?:level|lvl|l)?\s*(\d(?:[.,]\d+)?)(?:\s*(?:[-–—:=/(]|\s)\s*\S.*)?$/i
const amount =
  /^(?:€|\$|£|kr\.?|eur|usd|gbp|dkk|sek|nok|chf)?\s*(-?[\d.,\s'’]*\d)\s*(k|m|mn|mio|million|bn|%)?\.?\s*(?:€|\$|£|kr\.?|eur|usd|gbp|dkk|sek|nok|chf)?$/i
const sizes: Record<string, number> = { k: 1e3, m: 1e6, mn: 1e6, mio: 1e6, million: 1e6, bn: 1e9 }

/** Read a text such as `3 - Defined`, `3,5` or `€ 0.28m`. `near` is a usual value of the column. */
function toNumber(text: string, grade: boolean, near: number): number | undefined {
  const g = grade ? level.exec(text) : null
  if (g) return Number(g[1].replace(',', '.'))
  const m = amount.exec(text)
  if (!m) return undefined
  const far = (x: number) => Math.abs(Math.log10(Math.abs(x || 1) / (near || 1)))
  let digits = m[1].replace(/[\s'’]/g, '')
  const last = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'))
  if (last >= 0) {
    const sign = digits[last]
    // `1,250` can be 1250 and 1.25. The other values of the column tell which one it is.
    const both = digits.length - last === 4 && sign === ',' && /^-?[1-9]\d{0,2},/.test(digits)
    const v = Number(digits.replace(/[^\d-]/g, ''))
    const thousands =
      digits.length - last === 4 &&
      (digits.indexOf(sign) < last || (both && (!near || far(v) <= far(v / 1000))))
    const whole = digits.slice(0, thousands ? undefined : last).replace(/[.,]/g, '')
    digits = thousands ? whole : whole + '.' + digits.slice(last + 1)
  }
  const v = Number(digits)
  if (!Number.isFinite(v)) return undefined
  const size = sizes[m[2]?.toLowerCase() ?? '']
  if (!size) return v
  // `0.28m` in a column of millions is 0.28, and in a column of euros it is 280,000.
  return far(v) <= far(v * size) ? v : round(v * size)
}

function texts(look: Look, m: Measure): Draft[] {
  const nodes = look.nodes.filter((n) => look.own(n, m.id))
  const text = nodes.filter((n) => typeof n.data[m.id] === 'string')
  const declared = look.input.measures?.[m.id]?.type
  if (!text.length || (declared && declared !== 'number')) return []
  const role = m.role ?? guessRole(m.id, m.label) ?? ''
  const numbers = nodes.map((n) => n.data[m.id]).filter(isNumber)
  const near = median(numbers.map(Math.abs))
  /** Null: the text says that there is no value. Undefined: only a person can read it. */
  const read = new Map(
    text.map((n) => {
      const s = String(n.data[m.id]).trim()
      return [n, blank.test(s) ? null : toNumber(s, grades.includes(role), near)]
    }),
  )
  const all = [...read.values()]
  const good = all.filter(isNumber).length
  const strange = all.filter((v) => v === undefined).length
  const column =
    !!declared ||
    (numbers.length
      ? numbers.length > 2 && numbers.length + good >= 1.5 * strange
      : // A column of codes, such as `4711`, is text. A column with the name Cost is not.
        good > 2 && good >= 4 * strange && [...core, 'people'].includes(role))
  if (!column) return []
  const sum = !!declared && m.aggregate === 'sum'
  const fix = (label: string, list: readonly Node[]): CheckFix => ({
    ...change(
      label,
      list.map((n) => step(n, n.data[m.id], read.get(n) ?? undefined)),
      m.id,
    ),
    cases: list.length,
  })
  return [
    {
      code: 'text-in-numbers',
      of: m.id,
      level: sum ? 'wrong' : 'missing',
      // One text in a column without a type takes the full column away from the views.
      weight: core.includes(role) ? (declared ? 88 : 95) : 66,
      cases: text.map((n) => ({
        key: n.id + ' ' + n.data[m.id],
        ids: [n.id],
        note: 'It has the text ' + n.data[m.id],
        fixes: [fix(isNumber(read.get(n)) ? 'Write ' + number(read.get(n)!) : 'Remove this text', [n])],
      })),
      title: (n) =>
        many(n, 'value of ' + m.label + ' is', 'values of ' + m.label + ' are') + ' text and not a number',
      why: !declared
        ? 'So CapViz reads the full column as text, and no view can show it as a number.'
        : sum
          ? 'The views do not count them, so each sum is too low.'
          : 'The views show these capabilities as if they have no value.',
      fixes: (c) => {
        if (c.length < 2) return []
        const list = c.map(look.first, look)
        const easy = list.filter((n) => read.get(n) !== undefined)
        const hard = list.filter((n) => read.get(n) === undefined)
        const empty = easy.filter((n) => read.get(n) === null).length
        const written = easy.length - empty
        return [
          easy.length
            ? fix(
                [
                  ...(written ? ['Write ' + many(written, 'number')] : []),
                  ...(empty ? [(written ? 'leave ' : 'Leave ') + number(empty) + ' empty'] : []),
                ].join(', and '),
                easy,
              )
            : null,
          hard.length
            ? fix('Remove ' + many(hard.length, 'text that is', 'texts that are') + ' not a number', hard)
            : null,
        ]
      },
    },
  ]
}

// Numbers -----------------------------------------------------------------------------------------------

function outside(look: Look, m: Measure): Draft[] {
  const nodes = look.nodes.filter((n) => isNumber(n.data[m.id]))
  const value = (n: Node) => n.data[m.id] as number
  const out = (low: number, high: number) => nodes.filter((n) => value(n) < low || value(n) > high)
  const given = m.aggregate === 'sum' ? undefined : look.input.measures?.[m.id]?.domain
  let scale = given?.length === 2 && given[0] < given[1] ? given : undefined
  let bad: Node[] = []
  if (scale) bad = out(scale[0], scale[1])
  else if (grades.includes(m.role ?? '') && nodes.length >= 5) {
    bad = out(1, 5)
    scale = [1, 5]
    // Many values outside, or a mark such as 0.5, tell that this is another scale. Two errors are always possible.
    if (bad.length > Math.max(2, 0.1 * nodes.length) || bad.every((n) => value(n) > 0 && value(n) < 1))
      bad = []
  } else if (['cost', 'people'].includes(m.role ?? '')) {
    bad = nodes.filter((n) => value(n) < 0)
    if (bad.length > nodes.length / 4) bad = []
  }
  if (!bad.length) return []
  const longer = scale && !given && m.domain[1] > scale[1]
  /** `45` in a scale to 5 is 4.5 without its point. */
  const point = (n: Node) =>
    scale && value(n) >= 10
      ? [10, 100].map((k) => round(value(n) / k)).find((v) => v >= scale[0] && v <= scale[1])
      : undefined
  return [
    {
      code: 'outside-scale',
      of: m.id,
      level: 'wrong',
      weight: 70,
      cases: bad.map((n) => ({
        key: n.id + ' ' + value(n),
        ids: [n.id],
        note: 'It has ' + number(value(n)) + unitOf(m),
        fixes: [
          ...(point(n) === undefined
            ? []
            : [
                change(
                  'Change ' + number(value(n)) + ' to ' + number(point(n)!),
                  [step(n, value(n), point(n))],
                  m.id,
                ),
              ]),
          change('Remove the value ' + number(value(n)), [step(n, value(n))], m.id),
        ],
      })),
      title: (n) =>
        many(n, 'value of ' + m.label + ' is ', 'values of ' + m.label + ' are ') +
        (scale ? 'outside its scale, ' + number(scale[0]) + ' to ' + number(scale[1]) : 'below 0'),
      why: !scale
        ? 'Each sum with such a value is too low.'
        : longer
          ? 'The others go from 1 to 5. CapViz makes the scale longer, to ' +
            number(m.domain[1]) +
            ', so all others look too low.'
          : 'A mean uses the full value, and the colour of it says something else.',
      fixes: (c) => [
        c.every((x) => x.fixes.length > 1) ? together('Put the point in all ' + number(c.length), c) : null,
        clear(look, m.id, c),
      ],
    },
  ]
}

const factors: readonly [number, string][] = [
  [1e3, 'a thousand'],
  [1e6, 'a million'],
  [1e9, 'a billion'],
]

/** The values in another unit than the others, such as euros between millions of euros, and one value far away. */
function units(look: Look, m: Measure): Draft[] {
  if (m.aggregate !== 'sum' && (look.input.measures?.[m.id]?.domain || marks.includes(m.role ?? '')))
    return []
  const value = (n: Node) => n.data[m.id] as number
  let left = look
    .ends(m.id)
    .filter((n) => value(n) > 0)
    .sort((a, b) => value(a) - value(b))
  if (left.length < 6) return []
  const total = left.length
  const found = new Map<Node, number>()
  const far: Node[] = []
  // Each turn takes away the values above or below the largest gap. A file can have euros, thousands and millions.
  for (let turn = 0; turn < 3; turn++) {
    let at = 0,
      gap = 1
    for (let i = 1; i < left.length; i++) {
      const r = value(left[i]) / value(left[i - 1])
      if (r > gap) [gap, at] = [r, i]
    }
    if (gap < 8) break
    const [low, high] = [left.slice(0, at), left.slice(at)]
    const middle = (l: readonly Node[]) => value(l[l.length >> 1])
    const ratio = Math.log10(middle(high) / middle(low))
    const large = high.length <= low.length
    const [few, most] = large ? [high, low] : [low, high]
    const [from, until] = [value(most[0]) / 6, value(most.at(-1)!) * 6]
    const to = (n: Node, k: number) => (large ? value(n) / k : value(n) * k)
    // The largest unit that puts each of these values between the others. A cost of 40 between costs of 2 is only
    // a large cost, and not a cost in thousands.
    const factor = factors
      .map(([k]) => k)
      .filter(
        (k) => ratio >= Math.log10(k) - 0.75 && few.every((n) => to(n, k) >= from && to(n, k) <= until),
      )
      .at(-1)
    if (factor && most.length > 3) for (const n of few) found.set(n, large ? 1 / factor : factor)
    else if (
      large &&
      gap >= 20 &&
      high.length <= Math.max(1, total * 0.03) &&
      value(high[0]) >= 100 * middle(low)
    )
      far.push(...high)
    else break
    left = most
  }
  const unit = unitOf(m)
  const remove = (n: Node) => change('Remove the value ' + number(value(n)), [step(n, value(n))], m.id)
  const what = (n: number) => many(n, 'value of ' + m.label + ' is ', 'values of ' + m.label + ' are ')
  const drafts: Draft[] = []
  if (found.size) {
    const by = (k: number, n: number) =>
      (k < 1 ? 'Divide ' : 'Multiply ') +
      (n > 1 ? 'these ' + number(n) + ' values' : 'it') +
      ' by ' +
      number(k < 1 ? Math.round(1 / k) : k)
    const kinds = (c: readonly CheckCase[]) => [...new Set(c.map((x) => found.get(look.first(x))!))]
    const sum = (scaled: ReadonlySet<Node>) =>
      number(
        look.leaves.reduce(
          (a, l) => a + (look.atlas.number(m, l) ?? 0) * (scaled.has(l) ? found.get(l)! : 1),
          0,
        ),
      ) + unit
    drafts.push({
      code: 'far-value',
      of: m.id,
      level: 'wrong',
      weight: 100,
      cases: look.nodes
        .filter((n) => found.has(n))
        .map((n) => {
          const k = found.get(n)!
          const next = round(value(n) * k)
          return {
            key: n.id + ' ' + value(n),
            ids: [n.id],
            note: 'It has ' + number(value(n)) + unit,
            fixes: [change(by(k, 1) + ': ' + number(next), [step(n, value(n), next)], m.id), remove(n)],
          }
        }),
      title: (n, c) => {
        const [k, more] = kinds(c)
        if (more) return what(n) + 'in another unit than the others'
        const size = factors.find(([f]) => Math.abs(Math.log10(k)) === Math.log10(f))![1]
        return what(n) + 'about ' + size + ' times ' + (k < 1 ? 'larger' : 'smaller') + ' than the others'
      },
      why: (c) =>
        'They are probably in another unit. ' +
        // The total is only simple when each value is at the lowest level.
        (m.aggregate === 'sum' && [...found.keys()].every((n) => !n.children.length)
          ? 'The total is ' +
            sum(new Set()) +
            ' now, and ' +
            sum(new Set(c.map(look.first, look))) +
            ' after the change.'
          : 'Each ' + (m.aggregate === 'sum' ? 'sum' : 'mean') + ' with them is not true.'),
      fixes: (c) => {
        const [k, more] = kinds(c)
        return [
          together(more ? 'Give all ' + number(c.length) + ' the unit of the others' : by(k, c.length), c),
          clear(look, m.id, c),
        ]
      },
    })
  }
  if (far.length)
    drafts.push({
      code: 'outlier',
      of: m.id,
      level: 'advice',
      weight: 88,
      cases: far.map((n) => ({
        key: n.id + ' ' + value(n),
        ids: [n.id],
        note:
          'It has ' +
          number(value(n)) +
          unit +
          '. The largest of the others is ' +
          number(value(left.at(-1)!)),
        fixes: [remove(n)],
      })),
      title: (n) => what(n) + 'far from all others',
      why: 'A view with this value makes all others look equally small. Is the value correct?',
    })
  return drafts
}

/** A parent with a sum that its parts do not have. */
function sums(look: Look, m: Measure): Draft {
  const known = new Map<Node, number | undefined>()
  const unit = unitOf(m)
  const cases: CheckCase[] = []
  const open = new Set<CheckCase>()
  /** The total of the model, when these capabilities have no value of their own. */
  const total = (without: ReadonlySet<Node>) => {
    const sum = (list: readonly Node[]): number =>
      list.reduce((a, n) => {
        const v = n.data[m.id]
        return a + (isNumber(v) && !without.has(n) ? v : sum(n.children))
      }, 0)
    return number(sum(look.atlas.domains)) + unit
  }
  const now = total(new Set())
  /** The own value can be more than the parts, so without it the total can be smaller. The button says so. */
  const says = (list: readonly Node[]) => {
    const next = total(new Set(list))
    return next === now ? '' : '. The total goes from ' + now + ' to ' + next
  }
  for (const n of [...look.nodes].reverse()) {
    const v = n.data[m.id]
    const parts = n.children.map((c) => known.get(c)).filter(isNumber)
    const sum = round(parts.reduce((a, b) => a + b, 0))
    known.set(n, isNumber(v) ? v : parts.length ? sum : undefined)
    if (!isNumber(v) || !parts.length) continue
    // The parent can have fewer decimals than its parts.
    const digits = String(v).split('.')[1]?.length ?? 0
    if (Math.abs(sum - v) <= Math.max(Math.abs(v) * 0.01, 0.51 * 10 ** -digits)) continue
    const none = n.children.filter((c) => known.get(c) === undefined)
    const item: CheckCase = {
      key: n.id + ' ' + v + ' ' + sum,
      ids: [n.id],
      note:
        'It has ' +
        number(v) +
        unit +
        ', and its parts have ' +
        number(sum) +
        unit +
        ' together' +
        (none.length
          ? '. ' +
            listed(
              none.map((c) => c.name),
              2,
            ) +
            verb(none.length, ' has', ' have') +
            ' no value'
          : ''),
      fixes: [
        {
          ...change('Use the sum of its parts: ' + number(sum) + unit + says([n]), [step(n, v)], m.id),
          steps: [step(n, v, sum)],
        },
      ],
    }
    if (none.length) open.add(item)
    cases.unshift(item)
  }
  return {
    code: 'sum-differs',
    of: m.id,
    level: 'wrong',
    weight: 80,
    cases,
    title: (n) =>
      many(n, 'capability has', 'capabilities have') +
      ' another ' +
      m.label +
      ' than ' +
      verb(n, 'its', 'their') +
      ' parts together',
    why: 'A map of the upper level and a map of the lower level then show two different totals.',
    // When a part has no value, the value of the parent can be the correct one.
    fixes: (c) => {
      const sure = c.filter((x) => !open.has(x))
      return [
        together(
          'Use the sum of the parts in ' + share(sure.length, c.length) + says(sure.map(look.first, look)),
          sure,
        ),
      ]
    },
  }
}

function targets(look: Look): Draft[] {
  const by = (role: string) => look.numbers.find((m) => m.role === role && m.coverage > 0)
  const [now, goal] = [by('maturity'), by('target')]
  if (!now || !goal || now.domain[1] !== goal.domain[1]) return []
  // A target of 3.9 for a capability at 4 only says that it stays as it is.
  const least = 0.05 * (now.domain[1] - now.domain[0]) + 1e-9
  return [
    {
      code: 'target-below',
      of: goal.id,
      level: 'advice',
      weight: 60,
      cases: look.leaves.flatMap((n) => {
        const [a, b] = [look.atlas.number(now, n), look.atlas.number(goal, n)]
        if (a === undefined || b === undefined || a - b <= least) return []
        // A value outside the scale is an error, and nobody plans to have it. Another finding shows it.
        if (a < goal.domain[0] || a > goal.domain[1]) return []
        return [
          {
            key: n.id + ' ' + a + ' ' + b,
            ids: [n.id],
            note: now.label + ' ' + number(a) + ', ' + goal.label + ' ' + number(b),
            fixes: [change('Make its target ' + number(a) + ', as it is today', [step(n, b, a)], goal.id)],
          },
        ]
      }),
      title: (n) => many(n, 'capability has', 'capabilities have') + ' a target below today',
      why: 'The views show no gap there. This is correct only when you plan to do less.',
      fixes: (c) => [together('Make the target of all ' + number(c.length) + ' the same as today', c)],
    },
  ]
}

// What is not there ----------------------------------------------------------------------------------------

function noValues(look: Look): Draft[] {
  const { leaves } = look
  /** Most capabilities have it, so the others need it too. */
  const expected = ({ role = '', coverage: c, type }: Measure) => {
    if (c >= 1 || c <= 0 || role === 'decision' || type === 'text') return false
    return (
      c >= (core.includes(role) ? 0.15 : type === 'category' ? 0.9 : role && role !== 'load' ? 0.6 : 0.8)
    )
  }
  const groups = new Map<string, { measures: Measure[]; none: Node[] }>()
  for (const m of look.atlas.measures.values()) {
    if (!expected(m)) continue
    const none = leaves.filter((l) => {
      for (let p: Node | null = l; p; p = p.parent) if (look.own(p, m.id)) return false
      return true
    })
    if (!none.length) continue
    // A department that filled in nothing is one fact, and not one for each column.
    const key = none.map((n) => n.index).join(' ')
    const g = groups.get(key)
    if (g) g.measures.push(m)
    else groups.set(key, { measures: [m], none })
  }
  return [...groups.values()].map(({ measures, none }): Draft => {
    const rank = measures.map((m) => core.indexOf(m.role ?? '')).filter((i) => i >= 0)
    return {
      code: 'no-value',
      of: measures.map((m) => m.id).join('+'),
      level: 'missing',
      weight: rank.length ? 86 - Math.min(...rank) : 60,
      cases: look.short(none).map(({ node, leaves: own }) => ({
        key: node.id,
        ids: [node.id],
        note: node.children.length ? 'All ' + number(own.length) + ' inside it' : '',
        count: own.length,
        fixes: [],
      })),
      title: (n) =>
        number(n) +
        ' of ' +
        caps(leaves.length) +
        look.lowest +
        verb(n, ' has', ' have') +
        ' no ' +
        listed(
          measures.map((m) => m.label),
          3,
        ),
      why: [
        ...(measures.some((m) => m.aggregate === 'sum')
          ? ['A sum counts them as nothing, so the total can be too low.']
          : []),
        ...(measures.some((m) => m.aggregate !== 'sum')
          ? ['A view leaves them empty, and the mean of a group does not count them.']
          : []),
      ].join(' '),
      where: look.places,
    }
  })
}

// Dates ---------------------------------------------------------------------------------------------------------

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?/.test(v)

/** The age of the facts, counted from the date of the model, or from today. Without both, from the last date in the data. */
function dates(look: Look): Draft[] {
  const m = [...look.atlas.measures.values()].find((x) => x.type === 'date' && x.role === 'assessed')
  if (!m) return []
  const value = (n: Node) => n.data[m.id] as string
  const day = (n: Node) => value(n).slice(0, 10)
  const all = look.nodes
    .filter((n) => isDate(n.data[m.id]))
    .sort((a, b) => value(a).localeCompare(value(b)))
  if (!all.length) return []
  const own = isDate(look.input.asOf)
  const given = [look.input.asOf, look.atlas.options.now].find(isDate)?.slice(0, 10)
  let cut = all.length
  if (given) {
    // A model from a month knows all the days of this month.
    const end = toMonths(given) + (given.length > 7 ? 0 : 1)
    while (cut && toMonths(value(all[cut - 1])) > end) cut--
  } else
    // One date that is years after the others is an error, and not today.
    for (let i = all.length - 1; i > 0 && i > all.length * 0.95 - 2; i--)
      if (toMonths(value(all[i])) - toMonths(value(all[i - 1])) > 24) cut = i
  const late = all.slice(cut)
  const today = given ?? day(all[cut - 1])
  // With a date, the age is the same number as in the views.
  const age = (n: Node) =>
    (given ? look.atlas.number(m, n) : undefined) ?? toMonths(today) - toMonths(value(n))
  const old = all.slice(0, cut).filter((n) => age(n) > 12)
  return [
    {
      code: 'date-future',
      of: m.id,
      level: 'wrong',
      weight: 45,
      cases: late.map((n) => ({
        key: n.id + ' ' + value(n),
        ids: [n.id],
        note: 'It has ' + day(n),
        fixes: [change('Remove this date', [step(n, day(n))], m.id)],
      })),
      title: (n) =>
        many(n, 'date of ' + m.label + ' is', 'dates of ' + m.label + ' are') +
        (own ? ' after the date of the model' : given ? ' after today' : ' years after all others'),
      why: given
        ? (own ? 'The model is from ' : 'Today is ') +
          given +
          ', so nobody can know this yet. The views show it as new.'
        : 'CapViz counts the age from the last date in the model, so all others look older than they are.',
      fixes: (c) => [
        own && late.length > 1
          ? {
              label: 'Make ' + day(late.at(-1)!) + ' the date of the model',
              edits: [{ do: 'about', values: { asOf: day(late.at(-1)!) } }],
              cases: c.length,
              steps: [{ name: 'Date of the model', from: given, to: day(late.at(-1)!) }],
            }
          : null,
        clear(look, m.id, c, 'dates'),
      ],
    },
    {
      code: 'date-old',
      of: m.id,
      level: 'advice',
      weight: 45,
      cases: old.map((n) => ({
        key: n.id + ' ' + value(n),
        ids: [n.id],
        note: day(n) + ', ' + number(Math.floor(age(n))) + ' months old',
        fixes: [],
      })),
      title: (n) =>
        many(n, 'date of ' + m.label + ' is', 'dates of ' + m.label + ' are') + ' more than a year old',
      why:
        'Counted from ' +
        today +
        (own ? ', the date of the model' : given ? '' : ', the last date in the model') +
        '. The values of these capabilities can be old too.',
      where: look.places,
    },
  ]
}

/** What CapViz did not understand when it read the model. */
function notes(look: Look): Draft {
  const own = new Set(
    (Array.isArray(look.input.issues) ? look.input.issues : []).map(
      (i: { message?: unknown }) => i?.message,
    ),
  )
  return {
    code: 'file-notes',
    level: 'advice',
    weight: 10,
    cases: look.atlas.issues
      .filter((i) => own.has(i.message) || i.code.startsWith('invalid'))
      .map((i) => ({
        key: i.message,
        ids: i.id && look.node(i.id) ? [i.id] : [],
        name: '',
        note: i.message,
        fixes: [],
      })),
    title: (n) => 'CapViz made ' + many(n, 'note') + ' when it read the model',
    why: 'Read them one time. What CapViz did not understand is not in the views.',
  }
}

export const dataChecks = (look: Look): Draft[] => [
  ...[...look.atlas.measures.values()].flatMap((m) => texts(look, m)),
  ...look.numbers.flatMap((m) => [...units(look, m), ...outside(look, m)]),
  ...look.sums.map((m) => sums(look, m)),
  ...targets(look),
  ...noValues(look),
  ...dates(look),
  notes(look),
]
