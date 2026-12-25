import { nameGroups, nameKey } from './alike.js'
import { toMonths } from './atlas.js'
import {
  Look,
  caps,
  change,
  filled,
  isNumber,
  listed,
  many,
  median,
  number,
  together,
  verb,
} from './check-kit.js'
import type { Draft } from './check-kit.js'
import { likeNames, slip } from './check-names.js'
import type { CheckCase, CheckFix, CheckLevel, CheckStep } from './check.js'
import type { Edit } from './edit.js'
import { guessRole } from './roles.js'
import type { ItemInput, LinkInput, Measure, Node, StepInput } from './types.js'

type Step = CheckStep & { id: string }
const target = (c: string | StepInput) => (typeof c === 'string' ? c : c?.capability)
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?/.test(v)
const grades = ['maturity', 'target', 'importance', 'partner', 'aspect']
/** What each capability must have, when most of them have it. */
const core = ['cost', 'maturity', 'target', 'importance']

const round = (v: number) => Number(v.toPrecision(12))
const step = (n: Node, from: unknown, to?: unknown): Step => ({ id: n.id, name: n.name, from, to })
/** Take the values away from the capabilities of all cases. */
const clear = (label: string, key: string, cases: readonly CheckCase[], look: Look): CheckFix => ({
  ...change(
    label,
    cases.flatMap((c) => c.ids.map((id) => look.node(id)!)).map((n) => step(n, n.data[key])),
    key,
  ),
  cases: cases.length,
})

// Text where a number or a date belongs ---------------------------------------------------------------

const blank =
  /^(n\/?a|n\.a\.|nil|null|none|tb[acd]|unknown|not (applicable|assessed|known|rated)|\?+|[-–—.]+|#(n\/a|value!|ref!|div\/0!|name\?))$/i
const level = /^(?:level|lvl|l)?\s*(\d(?:[.,]\d+)?)(?:\s*(?:[-–—:=/(]|\s)\s*\S.*)?$/i
const amount =
  /^(?:€|\$|£|kr\.?|eur|usd|gbp|dkk|sek|nok|chf)?\s*(-?[\d.,\s'’]*\d)\s*(k|m|mn|mio|million|bn|%)?\.?\s*(?:€|\$|£|kr\.?|eur|usd|gbp|dkk|sek|nok|chf)?$/i
const sizes: Record<string, number> = { k: 1e3, m: 1e6, mn: 1e6, mio: 1e6, million: 1e6, bn: 1e9 }

/** Read a text such as `3 - Defined`, `3,5` or `€ 0.28m`. `near` is a usual value of the column. */
function toNumber(text: string, grade: boolean, near: number): number | undefined {
  const s = text.trim()
  const g = grade ? level.exec(s) : null
  if (g) return Number(g[1].replace(',', '.'))
  const m = amount.exec(s)
  if (!m) return undefined
  let digits = m[1].replace(/[\s'’]/g, '')
  const last = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'))
  if (last >= 0) {
    const sign = digits[last]
    const thousands =
      digits.length - last === 4 && (digits.indexOf(sign) < last || (sign === ',' && !/^-?0,/.test(digits)))
    const whole = digits.slice(0, thousands ? undefined : last).replace(/[.,]/g, '')
    digits = thousands ? whole : whole + '.' + digits.slice(last + 1)
  }
  const v = Number(digits)
  if (!Number.isFinite(v)) return undefined
  const size = sizes[m[2]?.toLowerCase() ?? '']
  if (!size) return v
  // `0.28m` in a column of millions is 0.28, and in a column of euros it is 280,000.
  const far = (x: number) => Math.abs(Math.log10(Math.abs(x || 1) / (near || 1)))
  return far(v) <= far(v * size) ? v : round(v * size)
}

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** `true`: the day comes first. */
function toDate(text: string, dayFirst: boolean | null): string | undefined {
  const s = text.trim().toLowerCase()
  const two = (v: number) => String(v).padStart(2, '0')
  const real = (y: number, m: number, d?: number) =>
    m >= 1 && m <= 12 && (d === undefined || (d >= 1 && d <= 31)) && y > 1900 && y < 2200
      ? y + '-' + two(m) + (d === undefined ? '' : '-' + two(d))
      : undefined
  let m = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})$/.exec(s)
  if (m) {
    const [a, b, y] = [Number(m[1]), Number(m[3]), Number(m[4])]
    const first = m[2] === '.' || a > 12 ? true : b > 12 ? false : dayFirst
    return first === null ? undefined : first ? real(y, b, a) : real(y, a, b)
  }
  if ((m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s))) return real(+m[1], +m[2], +m[3])
  if ((m = /^(?:(\d{1,2})\.?[\s-]+)?([a-z]{3})[a-z]*\.?[\s-]+(\d{4})$/.exec(s))) {
    const at = months.indexOf(m[2])
    return at < 0 ? undefined : real(+m[3], at + 1, m[1] ? +m[1] : undefined)
  }
  // The first month of the quarter.
  if ((m = /^(?:q([1-4])[\s/-]*(\d{4})|(\d{4})[\s/-]*q([1-4]))$/.exec(s)))
    return real(+(m[2] ?? m[3]), (+(m[1] ?? m[4]) - 1) * 3 + 1)
  return undefined
}

function texts(look: Look, own: ReadonlyMap<string, Node[]>): Draft[] {
  const out: Draft[] = []
  for (const m of look.atlas.measures.values()) {
    const nodes = own.get(m.id) ?? []
    const value = (n: Node) => n.data[m.id]
    const text = nodes.filter((n) => typeof value(n) === 'string')
    if (!text.length) continue
    const declared = look.input.measures?.[m.id]?.type
    const numbers = nodes.map(value).filter(isNumber)
    const role = m.role ?? guessRole(m.id, m.label)
    const grade = grades.includes(role ?? '')
    const usual = median(numbers.map(Math.abs))
    const of = 'of ' + m.label

    // Dates that are not in the form of a date.
    const dates = text.filter((n) => isDate(value(n)))
    const wrong = text.filter((n) => !isDate(value(n)))
    if (
      wrong.length &&
      !numbers.length &&
      (declared === 'date' || (dates.length > 2 && dates.length >= wrong.length))
    ) {
      const all = wrong.map((n) => String(value(n)))
      const parts = all
        .map((t) => /^(\d{1,2})[/-](\d{1,2})[/-]\d{4}$/.exec(t.trim()))
        .filter((x) => x !== null)
      const day = parts.some((p) => +p[1] > 12),
        month = parts.some((p) => +p[2] > 12)
      const order = day === month ? null : day
      const open = order === null && parts.some((p) => +p[1] <= 12 && +p[2] <= 12)
      const write = (first: boolean | null, n: Node) => {
        const from = String(value(n))
        const to = blank.test(from.trim()) ? undefined : toDate(from, first)
        return to || blank.test(from.trim()) ? step(n, from, to) : undefined
      }
      const fix = (label: string, first: boolean | null, list: readonly Node[]): CheckFix | null => {
        const steps = list.map((n) => write(first, n)).filter((s) => s !== undefined)
        return steps.length ? { ...change(label, steps, m.id), cases: steps.length } : null
      }
      const one = parts.find((p) => +p[1] <= 12 && +p[2] <= 12)?.[0]
      const said = (first: boolean) =>
        'Write them as dates' + (one ? '. ' + one + ' is ' + toDate(one, first) : '')
      const byId = (c: readonly CheckCase[]) => c.map((x) => look.node(x.ids[0])!)
      out.push({
        code: 'text-in-dates',
        of: m.id,
        level: 'missing',
        weight: 72,
        cases: wrong.map((n) => ({
          key: n.id + ' ' + value(n),
          ids: [n.id],
          note: 'It has the text ' + value(n),
          fixes: (open ? [true, false] : [order])
            .map((first) => write(first, n))
            .filter((s, i, a) => s && a.findIndex((o) => o?.to === s.to) === i)
            .map((s) => change(s!.to ? 'Write ' + s!.to : 'Remove this text', [s!], m.id)),
        })),
        title: (c) =>
          many(c.length, 'date', 'dates') +
          ' ' +
          of +
          verb(c.length, ' is', ' are') +
          ' text and not a date',
        why:
          declared === 'date'
            ? 'The views cannot count the time from such a text.'
            : 'So CapViz reads the full column as text, and no view can show how old the facts are.',
        fixes: (c) =>
          open
            ? [fix(said(true), true, byId(c)), fix(said(false), false, byId(c))]
            : [fix(said(order ?? true), order, byId(c))],
      })
      continue
    }

    // Numbers that are text.
    const read = (n: Node) => toNumber(String(value(n)), grade, usual)
    const good = text.filter((n) => read(n) !== undefined).length
    const empty = text.filter((n) => blank.test(String(value(n)).trim())).length
    const column =
      declared === 'number' ||
      (!declared &&
        !dates.length &&
        (numbers.length
          ? numbers.length > 2 && numbers.length + good >= 1.5 * (text.length - good - empty)
          : // A column of codes, such as `4711`, is text. A column with the name Cost is not.
            good > 2 && good >= 0.8 * (text.length - empty) && [...core, 'people'].includes(role ?? '')))
    if (!column) continue
    const lost = (n: Node) => read(n) === undefined && !blank.test(String(value(n)).trim())
    const stepOf = (n: Node) => step(n, value(n), read(n))
    const sum = m.aggregate === 'sum' && declared === 'number'
    out.push({
      code: 'text-in-numbers',
      of: m.id,
      level: sum ? 'wrong' : 'missing',
      weight: core.includes(role ?? '') ? 88 : 66,
      cases: text.map((n) => ({
        key: n.id + ' ' + value(n),
        ids: [n.id],
        note: 'It has the text ' + value(n),
        fixes: [
          change(
            read(n) === undefined ? 'Remove this text' : 'Write ' + number(read(n)!),
            [stepOf(n)],
            m.id,
          ),
        ],
      })),
      title: (c) =>
        many(c.length, 'value', 'values') +
        ' ' +
        of +
        verb(c.length, ' is', ' are') +
        ' text and not a number',
      why:
        declared !== 'number'
          ? 'So CapViz reads the full column as text, and no view can show it as a number.'
          : sum
            ? 'The views do not count them, so each sum is too low.'
            : 'The views show these capabilities as if they have no value.',
      fixes: (c) => {
        const all = c.map((x) => look.node(x.ids[0])!)
        const easy = all.filter((n) => !lost(n))
        const hard = all.filter(lost)
        const fix = (label: string, list: readonly Node[]): CheckFix | null =>
          list.length ? { ...change(label, list.map(stepOf), m.id), cases: list.length } : null
        const none = easy.filter((n) => read(n) === undefined).length
        return [
          fix(
            none === easy.length
              ? 'Leave ' + (none === 1 ? 'it' : 'these ' + number(none)) + ' empty'
              : 'Write ' +
                  many(easy.length - none, 'number') +
                  (none ? ', and leave ' + number(none) + ' empty' : ''),
            easy,
          ),
          fix(
            'Remove ' +
              many(hard.length, 'text') +
              ' that ' +
              verb(hard.length, 'is', 'are') +
              ' not a number',
            hard,
          ),
        ]
      },
    })
  }
  return out
}

/** Words such as Low and High in a column that the views need as a number. */
const ladder: Record<string, number> = {
  'very low': 1,
  low: 2,
  medium: 3,
  moderate: 3,
  middle: 3,
  high: 4,
  'very high': 5,
  critical: 5,
}
function wordScales(look: Look, own: ReadonlyMap<string, Node[]>): Draft[] {
  return [...look.atlas.measures.values()].flatMap((m): Draft[] => {
    if (m.type !== 'category' || !['maturity', 'target', 'importance'].includes(m.role ?? '')) return []
    const said = m.categories.map((c) => c.value)
    const words = said.map((v) => v.trim().toLowerCase())
    if (words.length < 2 || words.some((w) => !(w in ladder))) return []
    // Low, Medium and High use all of the scale.
    const three = words.every((w) => ['low', 'medium', 'moderate', 'middle', 'high'].includes(w))
    const to = (v: unknown) => {
      const w = ladder[String(v).trim().toLowerCase()]
      return three ? (w === 2 ? 1 : w === 4 ? 5 : w) : w
    }
    const order = [...said].sort((a, b) => to(a) - to(b))
    const nodes = own.get(m.id) ?? []
    const steps = nodes.map((n) => step(n, n.data[m.id], to(n.data[m.id])))
    const label = 'Give them numbers from 1 to 5: ' + order.map((v) => v + ' is ' + to(v)).join(', ')
    const fix = change(label, steps, m.id)
    fix.edits.push({ do: 'measure', id: m.id, values: { type: 'number', domain: [1, 5] } })
    return [
      {
        code: 'words-for-numbers',
        of: m.id,
        level: 'missing',
        weight: 68,
        cases: [{ key: m.id, ids: [], name: m.label, note: listed(order, 6), fixes: [fix] }],
        title: () => m.label + ' has words and not numbers',
        why: 'The views that compare ' + m.label + ' with the maturity or the cost need a number.',
      },
    ]
  })
}

// Numbers -----------------------------------------------------------------------------------------------

function outside(look: Look, own: ReadonlyMap<string, Node[]>): Draft[] {
  return look.numbers.flatMap((m): Draft[] => {
    const nodes = (m.aggregate === 'sum' ? look.ends(m.id) : (own.get(m.id) ?? [])).filter((n) =>
      isNumber(n.data[m.id]),
    )
    const value = (n: Node) => n.data[m.id] as number
    const given = look.input.measures?.[m.id]?.domain
    let scale = given?.length === 2 && given[0] < given[1] ? ([given[0], given[1]] as const) : undefined
    const guess = !scale
    let bad: Node[] = []
    if (scale) bad = nodes.filter((n) => value(n) < scale![0] || value(n) > scale![1])
    else if (['maturity', 'target', 'importance', 'partner'].includes(m.role ?? '') && nodes.length >= 5) {
      const inside = nodes.filter((n) => value(n) >= 1 && value(n) <= 5)
      // Two bad values are always possible, also in a short list.
      if (nodes.length - inside.length <= Math.max(2, 0.1 * nodes.length)) {
        scale = [1, 5]
        bad = nodes.filter((n) => value(n) < 1 || value(n) > 5)
        // Some lists have a scale from 0.
        if (bad.every((n) => value(n) > 0 && value(n) < 1)) bad = []
      }
    } else if (
      ['cost', 'people', 'tolerance', 'restart', 'load', 'automation', 'visibility'].includes(m.role ?? '')
    ) {
      bad = nodes.filter((n) => value(n) < 0)
      if (bad.length > nodes.length / 4) bad = []
    }
    if (!bad.length) return []
    const said = scale ? number(scale[0]) + ' to ' + number(scale[1]) : ''
    const fits = (v: number) => !!scale && v >= scale[0] && v <= scale[1]
    const others = nodes.filter((n) => !bad.includes(n))
    const zero = bad.every((n) => value(n) === 0)
    /** `45` in a scale to 5 is 4.5 without its point. */
    const point = (n: Node) =>
      [10, 100].map((k) => round(value(n) / k)).find((v) => fits(v) && value(n) >= 10)
    const nearest = (n: Node) => Math.max(scale![0], Math.min(scale![1], value(n)))
    return [
      {
        code: 'outside-scale',
        of: m.id,
        level: 'wrong',
        weight: 70,
        cases: bad.map((n) => ({
          key: n.id + ' ' + value(n),
          ids: [n.id],
          note: 'It has ' + number(value(n)) + (m.unit ? ' ' + m.unit : ''),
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
            ...(scale && !zero && point(n) === undefined
              ? [change('Change it to ' + number(nearest(n)), [step(n, value(n), nearest(n))], m.id)]
              : []),
            ...(scale
              ? []
              : [change('Change it to ' + number(-value(n)), [step(n, value(n), -value(n))], m.id)]),
            change('Remove the value ' + number(value(n)), [step(n, value(n))], m.id),
          ],
        })),
        title: (c) =>
          many(c.length, 'value', 'values') +
          ' of ' +
          m.label +
          verb(c.length, ' is ', ' are ') +
          (scale ? 'outside its scale, ' + said : 'below 0'),
        why: !scale
          ? 'Each sum is too low because of ' + verb(bad.length, 'it', 'them') + '.'
          : !guess
            ? 'The colour stops at the end of the scale, but a mean uses the full value.'
            : zero
              ? 'The others go from 1 to 5. If 0 stands for no value, the mean is too low because of it.'
              : 'The others go from 1 to 5. CapViz makes the scale longer for ' +
                verb(bad.length, 'this value', 'these values') +
                ', to ' +
                number(m.domain[1]) +
                ', so all others look ' +
                (m.domain[1] > 5 ? 'too low' : 'different') +
                '.',
        fixes: (c) => {
          if (c.length < 2) return []
          const all = c.map((x) => look.node(x.ids[0])!)
          const list: (CheckFix | null)[] = []
          if (all.every((n) => point(n) !== undefined))
            list.push({
              ...change(
                'Put the point in all ' + c.length,
                all.map((n) => step(n, value(n), point(n))),
                m.id,
              ),
              cases: c.length,
            })
          else if (scale && !zero)
            list.push({
              ...change(
                'Change all ' + c.length + ' to the nearest value on the scale',
                all.map((n) => step(n, value(n), nearest(n))),
                m.id,
              ),
              cases: c.length,
            })
          if (others.length) list.push(clear('Remove these ' + number(c.length) + ' values', m.id, c, look))
          return list
        },
      },
    ]
  })
}

/** A mark on a scale is never in another unit. `outside` looks at these. */
const marks = ['maturity', 'target', 'importance', 'partner', 'visibility', 'automation', 'load']

const factors: [number, string][] = [
  [1e3, 'a thousand'],
  [1e6, 'a million'],
  [1e9, 'a billion'],
]

/** The values in another unit than the others: euros between millions of euros. */
function units(look: Look): Draft[] {
  return look.numbers.flatMap((m): Draft[] => {
    if (m.aggregate !== 'sum' && (look.input.measures?.[m.id]?.domain || marks.includes(m.role ?? '')))
      return []
    const value = (n: Node) => n.data[m.id] as number
    let left = look
      .ends(m.id)
      .filter((n) => isNumber(n.data[m.id]) && value(n) > 0)
      .sort((a, b) => value(a) - value(b))
    if (left.length < 6) return []
    const all = left.length
    const found = new Map<Node, number>()
    const far: Node[] = []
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
      // The unit that puts each of these values between the others. The largest one that is possible: a cost of
      // 40 between costs of 2 is only a large cost, and not a cost in thousands.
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
        high.length <= Math.max(1, all * 0.03) &&
        value(high[0]) >= 100 * middle(low)
      )
        far.push(...high)
      else break
      left = most
    }
    const total = (change: ReadonlyMap<Node, number>) =>
      look.leaves.reduce((a, l) => {
        const v = look.atlas.number(m, l)
        return v === undefined ? a : a + v * (change.get(l) ?? 1)
      }, 0)
    // The total is only simple when each value is at the lowest level.
    const simple = m.aggregate === 'sum' && [...found.keys()].every((n) => !n.children.length)
    const unit = m.unit ? ' ' + m.unit : ''
    const out: Draft[] = []
    if (found.size) {
      const kinds = [...new Set(found.values())]
      const word = (k: number) => factors.find(([f]) => Math.abs(Math.log10(k)) === Math.log10(f))![1]
      const next = (n: Node) => round(value(n) * found.get(n)!)
      const label = (k: number, n: number, one: boolean) =>
        (k < 1 ? 'Divide ' : 'Multiply ') +
        (one ? 'it' : n === found.size ? 'these ' + number(n) + ' values' : many(n, 'value')) +
        ' by ' +
        number(k < 1 ? Math.round(1 / k) : k)
      out.push({
        code: 'far-value',
        of: m.id,
        level: 'wrong',
        weight: 100,
        cases: look.nodes
          .filter((n) => found.has(n))
          .map((n) => [n, found.get(n)!] as const)
          .map(([n, k]) => ({
            key: n.id + ' ' + value(n),
            ids: [n.id],
            note: 'It has ' + number(value(n)) + unit,
            fixes: [
              change(label(k, 1, true) + ': ' + number(next(n)), [step(n, value(n), next(n))], m.id),
              change('Remove the value ' + number(value(n)), [step(n, value(n))], m.id),
            ],
          })),
        title: (c) => {
          const own = new Set(c.map((x) => found.get(look.node(x.ids[0])!)))
          const [k] = own
          const what = many(c.length, 'value', 'values') + ' of ' + m.label + verb(c.length, ' is', ' are')
          return own.size > 1
            ? what + ' in another unit than the others'
            : what + ' about ' + word(k!) + ' times ' + (k! < 1 ? 'larger' : 'smaller') + ' than the others'
        },
        why: (c) => {
          const own = new Map(c.map((x) => [look.node(x.ids[0])!, found.get(look.node(x.ids[0])!)!]))
          const why = 'They are probably in another unit.'
          return simple
            ? why +
                ' The total is ' +
                number(total(new Map())) +
                unit +
                ' now, and ' +
                number(total(own)) +
                unit +
                ' after the change.'
            : why + ' Each ' + (m.aggregate === 'sum' ? 'sum' : 'mean') + ' with them is not true.'
        },
        fixes: (c) =>
          c.length < 2
            ? []
            : kinds.length === 1
              ? [
                  together(label(kinds[0], c.length, false), c),
                  clear('Remove these ' + number(c.length) + ' values', m.id, c, look),
                ]
              : [together('Give all ' + number(c.length) + ' the unit of the others', c)],
      })
    }
    if (far.length)
      out.push({
        code: 'outlier',
        of: m.id,
        level: 'advice',
        weight: 88,
        cases: far.map((n) => ({
          key: n.id + ' ' + value(n),
          ids: [n.id],
          note:
            'It has ' + number(value(n)) + unit + '. The next one below has ' + number(value(left.at(-1)!)),
          fixes: [change('Remove the value ' + number(value(n)), [step(n, value(n))], m.id)],
        })),
        title: (c) =>
          many(c.length, 'value', 'values') +
          ' of ' +
          m.label +
          verb(c.length, ' is', ' are') +
          ' far from all others',
        why: 'A view with this value makes all others look equally small. Is the value correct?',
      })
    return out
  })
}

/** A parent with a sum that its parts do not have. */
function sums(look: Look): Draft[] {
  return look.sums.map((m): Draft => {
    const eff = new Map<Node, number | undefined>()
    const own = (n: Node) => (isNumber(n.data[m.id]) ? (n.data[m.id] as number) : undefined)
    const unit = m.unit ? ' ' + m.unit : ''
    const cases: CheckCase[] = []
    for (const n of [...look.nodes].reverse()) {
      const v = own(n)
      const known = n.children.map((c) => eff.get(c)).filter((x) => x !== undefined)
      const sum = round(known.reduce((a, b) => a + b, 0))
      eff.set(n, v ?? (known.length ? sum : undefined))
      if (v === undefined || !known.length) continue
      const none: Node[] = []
      const walk = (x: Node) => {
        if (eff.get(x) === undefined) none.push(x)
        else if (own(x) === undefined) x.children.forEach(walk)
      }
      n.children.forEach(walk)
      const digits = String(v).split('.')[1]?.length ?? 0
      const about = Math.max(Math.abs(v) * 0.01, 0.51 * 10 ** -digits)
      const left = round(v - sum)
      // In the views, a part without a value gets an equal share of the value of the parent.
      const shares = none.reduce((a, x) => a + Math.max(1, x.leaves.length), 0) * (v / n.leaves.length)
      if (Math.abs(sum + shares - v) <= about) continue
      const use: CheckFix = {
        ...change('Use the sum of its parts: ' + number(sum) + unit, [step(n, v)], m.id),
        steps: [{ id: n.id, name: n.name, from: v, to: sum }],
      }
      const each = none.length ? round(Math.max(0, Math.abs(left) <= about ? 0 : left) / none.length) : 0
      const give =
        none.length && left > -about
          ? [
              change(
                none.length === 1
                  ? 'Give the other ' + number(each) + unit + ' to ' + none[0].name
                  : each
                    ? 'Divide the other ' +
                      number(left) +
                      unit +
                      ' between the ' +
                      none.length +
                      ' parts without a value'
                    : 'Give 0 to the ' + none.length + ' parts without a value',
                none.map((x) => step(x, undefined, each)),
                m.id,
              ),
            ]
          : []
      cases.push({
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
          (none.length ? '. ' + many(none.length, 'part has', 'parts have') + ' no value' : ''),
        fixes: [...give, use],
      })
    }
    cases.reverse()
    return {
      code: 'sum-differs',
      of: m.id,
      level: 'wrong',
      weight: 80,
      cases,
      title: (c) =>
        many(c.length, 'capability has', 'capabilities have') +
        ' another ' +
        m.label +
        ' than ' +
        verb(c.length, 'its', 'their') +
        ' parts together',
      why: 'A map of the upper level and a map of the lower level then show two different totals.',
      fixes: (c) => [
        c.length > 1
          ? together('Use the sum of the parts in all ' + number(c.length), c, (x) => x.fixes.at(-1))
          : null,
      ],
    }
  })
}

function scores(look: Look): Draft[] {
  const out: Draft[] = []
  for (const m of look.numbers) {
    if (!['maturity', 'target', 'importance'].includes(m.role ?? '')) continue
    const ends = look.ends(m.id).filter((n) => isNumber(n.data[m.id]))
    const value = (n: Node) => n.data[m.id] as number
    const range = new Map<Node, [number, number, number]>()
    for (const n of ends)
      for (let p = n.parent; p; p = p.parent) {
        const r = range.get(p)
        if (r) range.set(p, [Math.min(r[0], value(n)), Math.max(r[1], value(n)), r[2] + 1])
        else range.set(p, [value(n), value(n), 1])
      }
    out.push({
      code: 'parent-outside',
      of: m.id,
      level: 'advice',
      weight: 64,
      cases: [...range].flatMap(([n, [low, high, count]]) => {
        const v = n.data[m.id]
        if (!isNumber(v) || count < 2 || (v >= low - 1e-9 && v <= high + 1e-9)) return []
        return [
          {
            key: n.id + ' ' + v,
            ids: [n.id],
            note:
              'It has ' +
              number(v) +
              '. The ' +
              count +
              ' inside it have ' +
              (low === high ? number(low) : number(low) + ' to ' + number(high)),
            fixes: [change('Use the mean of what is inside', [step(n, v)], m.id)],
          },
        ]
      }),
      title: (c) =>
        many(c.length, 'capability has', 'capabilities have') +
        ' a ' +
        m.label +
        ' that nothing inside ' +
        verb(c.length, 'it', 'them') +
        ' has',
      why: 'A map of the upper level tells another story than a map of the level below it.',
      fixes: (c) => [
        c.length > 1 ? together('Use the mean of what is inside, for all ' + c.length, c) : null,
      ],
    })
    if (ends.length >= 10 && ends.every((n) => value(n) === value(ends[0])))
      out.push({
        code: 'same-value',
        of: m.id,
        level: 'advice',
        weight: 50,
        cases: [
          {
            key: m.id + ' ' + value(ends[0]),
            ids: [],
            name: m.label,
            note: 'All have ' + number(value(ends[0])),
            fixes: [],
          },
        ],
        title: () =>
          'All ' + caps(ends.length) + ' have the same ' + m.label + ': ' + number(value(ends[0])),
        why: 'A view of it has one colour only. Did somebody fill the column with a first value?',
      })
  }
  const by = (role: string) => look.numbers.find((m) => m.role === role && m.coverage > 0)
  const [now, goal] = [by('maturity'), by('target')]
  if (now && goal && now.domain[1] === goal.domain[1]) {
    const pairs = look.leaves.flatMap((n) => {
      const [a, b] = [look.atlas.number(now, n), look.atlas.number(goal, n)]
      return a !== undefined && b !== undefined && b < a ? [{ n, a, b }] : []
    })
    const of = new Map(pairs.map((p) => [p.n.id, p]))
    out.push({
      code: 'target-below',
      of: goal.id,
      level: 'advice',
      weight: 60,
      cases: pairs.map(({ n, a, b }) => ({
        key: n.id + ' ' + a + ' ' + b,
        ids: [n.id],
        note: now.label + ' ' + number(a) + ', ' + goal.label + ' ' + number(b),
        fixes: [
          change('Make the target ' + number(a), [step(n, b, a)], goal.id),
          {
            label: 'Exchange the two: ' + number(b) + ' now, ' + number(a) + ' as the target',
            cases: 1,
            edits: [{ do: 'set', id: n.id, values: { [now.id]: b, [goal.id]: a } }],
          },
        ],
      })),
      title: (c) => many(c.length, 'capability has', 'capabilities have') + ' a target below today',
      why:
        'The views show no gap for ' +
        verb(pairs.length, 'it', 'them') +
        '. This is correct only when you plan to do less.',
      fixes: (c) => [
        c.length > 1
          ? together('Make the target of all ' + number(c.length) + ' the same as today', c)
          : null,
        c.length > 1 && c.length > look.leaves.length / 2
          ? {
              label: 'Exchange today and the target of all ' + number(c.length),
              cases: c.length,
              edits: c.map((x) => {
                const { n, a, b } = of.get(x.ids[0])!
                return { do: 'set', id: n.id, values: { [now.id]: b, [goal.id]: a } }
              }),
            }
          : null,
      ],
    })
  }
  return out
}

/** Two columns are the maturity, and the name of one of them tells that it is the target. */
function twoRoles(look: Look): Draft[] {
  const all = look.numbers.filter((m) => m.role === 'maturity' && m.coverage > 0)
  if (all.length < 2 || look.numbers.some((m) => m.role === 'target' && m.coverage > 0)) return []
  const goal = all.find((m) =>
    /to.?be\b|target|goal|future|desired|ambition|planned|ziel|soll|mål/i.test(m.label + ' ' + m.id),
  )
  if (!goal) return []
  return [
    {
      code: 'no-target',
      of: goal.id,
      level: 'missing',
      weight: 82,
      cases: [
        {
          key: goal.id,
          ids: [],
          name: goal.label,
          note: 'CapViz reads it as a second maturity',
          fixes: [
            {
              label: 'Use ' + goal.label + ' as the target',
              edits: [{ do: 'measure', id: goal.id, values: { role: 'target' } }],
              cases: 1,
            },
          ],
        },
      ],
      title: () => 'The model has two columns for the maturity, and none for the target',
      why: 'A view of the gap needs both, so it cannot open.',
    },
  ]
}

// What is not there ----------------------------------------------------------------------------------------

function noValues(look: Look): Draft[] {
  const { leaves } = look
  const known = (m: Measure) => {
    const { role = '', coverage: c, type } = m
    if (c >= 1 || c <= 0 || role === 'decision' || type === 'text') return false
    if (core.includes(role)) return c >= 0.15
    return c >= (role && role !== 'load' && type !== 'category' ? 0.6 : type === 'category' ? 0.9 : 0.8)
  }
  const groups = new Map<string, { measures: Measure[]; none: Node[] }>()
  for (const m of look.atlas.measures.values()) {
    if (!known(m)) continue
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
    const sum = measures.some((m) => m.aggregate === 'sum')
    const mean = measures.some((m) => m.aggregate !== 'sum')
    const parts = look.short(none)
    return {
      code: 'no-value',
      of: measures.map((m) => m.id).join('+'),
      level: 'missing',
      weight: rank.length ? 86 - Math.min(...rank) : 60,
      cases: parts.map(({ node, leaves: own }) => ({
        key: node.id,
        ids: [node.id],
        note: node.children.length ? 'All ' + number(own.length) + ' inside it' : 'No value',
        count: own.length,
        fixes: [],
      })),
      title: (_, count) =>
        number(count) +
        ' of ' +
        number(leaves.length) +
        ' capabilities have no ' +
        listed(
          measures.map((m) => m.label),
          3,
        ),
      why: [
        ...(sum ? ['A sum counts them as nothing, so the total can be too low.'] : []),
        ...(mean ? ['A view leaves them empty, and the mean of a group does not count them.'] : []),
      ].join(' '),
      where: look.places(none),
    }
  })
}

// Owners ----------------------------------------------------------------------------------------------------

/** Where the owners are: in a set, or in an attribute with one name. */
interface Owners {
  id: string
  label: string
  set: boolean
  /** The names of persons, and not of departments. */
  people: boolean
  /** The names that each capability has itself. */
  direct: Map<Node, string[]>
  /** All names, as they are in the model. */
  names: string[]
  give(id: string, names: readonly string[]): Edit
}
const person =
  /\bowners?\b|\bresponsible\b|accountable|steward|custodian|\blead\b(?! time)|\bejere?\b|ansvarlig|verantwortlich/i
/** The name of a column says that a person is in it. `Ownership: internal` and `Lead time` do not say this. */
const isPerson = (label: string, id: string) =>
  person.test(label + ' ' + id.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/_/g, ' '))

function ownersOf(look: Look): Owners[] {
  const out: Owners[] = []
  for (const s of look.atlas.sets.values()) {
    if (s.role !== 'units') continue
    const items = look.input.sets![s.id].items
    const direct = new Map<Node, string[]>()
    for (const it of items)
      for (const c of it.capabilities ?? []) {
        const n = look.node(target(c))
        if (n) direct.set(n, [...(direct.get(n) ?? []), it.name ?? it.id ?? ''])
      }
    out.push({
      id: s.id,
      label: s.label,
      set: true,
      people: isPerson(s.label, s.id),
      direct,
      names: items.map((i) => i.name ?? i.id ?? ''),
      give: (id, names) => ({ do: 'list', set: s.id, id, names }),
    })
  }
  for (const m of look.atlas.measures.values()) {
    if (!['text', 'category'].includes(m.type) || !isPerson(m.label, m.id)) continue
    const direct = new Map<Node, string[]>()
    for (const n of look.nodes)
      if (typeof n.data[m.id] === 'string' && filled(n.data[m.id])) direct.set(n, [n.data[m.id] as string])
    out.push({
      id: m.id,
      label: m.label,
      set: false,
      people: true,
      direct,
      names: [...new Set([...direct.values()].flat())],
      give: (id, names) => ({ do: 'set', id, values: { [m.id]: names[0] ?? null } }),
    })
  }
  return out.sort((a, b) => Number(b.people) - Number(a.people) || b.direct.size - a.direct.size)
}

/** One name for each person, from all ways to write it. */
function canon(o: Owners) {
  const count: string[] = []
  for (const list of o.direct.values()) count.push(...list)
  const groups = nameGroups([...o.names, ...count], o.people)
  const one = new Map<string, string>()
  for (const g of groups) for (const n of g) one.set(n, g[0])
  return { groups, of: (n: string) => one.get(n) ?? n }
}

function owners(look: Look): Draft[] {
  const [main, ...others] = ownersOf(look)
  const { leaves, atlas } = look
  if (!main?.direct.size) {
    const bare = ![...atlas.measures.values()].some((m) => m.coverage > 0) && !atlas.sets.size
    const one: CheckCase = {
      key: 'model',
      ids: [],
      note: 'Add a column with the owner of each capability',
      fixes: [],
    }
    return [
      bare
        ? {
            code: 'names-only',
            level: 'advice',
            weight: 60,
            cases: [{ ...one, note: 'Add a column, such as the owner, the maturity or the cost' }],
            title: () => 'The model has names only',
            why: 'The map can show what is there. With an owner, a maturity and a cost, more views open.',
          }
        : {
            code: 'no-owners',
            level: 'advice',
            weight: 57,
            cases: [one],
            title: () => 'The model has no owners',
            why: 'No view can show who decides about a capability, or who has too many.',
          },
    ]
  }
  return [
    noOwner(look, main),
    ...(main.people ? [manyOwners(look, main)] : []),
    ...(main.set ? [ownerAbove(look, main)] : []),
    ...[main, ...others].map((o) => (o.people ? ownerNames(look, o) : null)).filter((d) => d !== null),
  ]
}

function noOwner(look: Look, o: Owners): Draft {
  const { leaves } = look
  const one = canon(o)
  const single = (n: Node) => {
    const own = [...new Set((o.direct.get(n) ?? []).map(one.of))]
    return own.length === 1 ? own[0] : undefined
  }
  const above = (l: Node) => {
    let p = l.parent
    while (p && !o.direct.has(p)) p = p.parent
    return p
  }
  const own = leaves.filter((l) => o.direct.has(l)).length
  // In a list with an owner in most rows, an empty one is a hole. In other models the owner above is sufficient.
  const each = own >= leaves.length / 2
  const root = look.atlas.root?.id
  const all =
    !!root &&
    o.set &&
    look.input.sets![o.id].items.some((i) => i.capabilities?.some((c) => target(c) === root))
  const none = all && !each ? [] : leaves.filter((l) => !o.direct.has(l) && (each || !above(l)))
  /** The owner that is probably correct, and where it comes from. */
  const guess = (l: Node): { name: string; from: string; up: boolean } | undefined => {
    const p = above(l)
    const name = p && single(p)
    if (name) return { name, from: p.name, up: true }
    for (let g = l.parent; g; g = g.parent) {
      const count = new Map<string, number>()
      let total = 0
      for (const x of g.leaves) {
        const s = o.direct.has(x) ? single(x) : undefined
        if (!s) continue
        total++
        count.set(s, (count.get(s) ?? 0) + 1)
      }
      if (!total) continue
      const [best] = [...count].sort((a, b) => b[1] - a[1])
      return best && total > 1 && best[1] >= 0.8 * total
        ? { name: best[0], from: g.name, up: false }
        : undefined
    }
    return undefined
  }
  const guesses = new Map(none.map((l) => [l, guess(l)]))
  const inherit = none.filter(above).length
  const cases = look.short(none).map(({ node, leaves: list }): CheckCase => {
    const known = list.filter((l) => guesses.get(l))
    const names = [...new Set(known.map((l) => guesses.get(l)!.name))]
    const first = guesses.get(list[0])
    return {
      key: node.id,
      ids: [node.id],
      count: list.length,
      note:
        (node.children.length ? 'All ' + number(list.length) + ' inside it. ' : '') +
        (names.length !== 1 || known.length < list.length
          ? 'Nothing around it tells who it is'
          : first!.up
            ? first!.from + ' has ' + names[0]
            : 'The others in ' + first!.from + ' have ' + names[0]),
      fixes:
        known.length === list.length
          ? [
              {
                label: 'Make ' + listed(names) + ' the ' + verb(names.length, 'owner', 'owners'),
                cases: 1,
                edits: known.map((l) => o.give(l.id, [guesses.get(l)!.name])),
                steps: known.map((l) => step(l, undefined, guesses.get(l)!.name)),
              },
            ]
          : [],
    }
  })
  const where = o.people ? 'no owner' : 'no place in the list ' + o.label
  return {
    code: 'no-owner',
    of: o.id,
    level: 'missing',
    weight: 90,
    cases,
    title: (_, count) => many(count, 'capability has', 'capabilities have') + ' ' + where,
    why: !inherit
      ? 'No view can show who decides about ' + verb(none.length, 'it', 'them') + '.'
      : o.set
        ? 'The views use the owner of the capability above' +
          (inherit === none.length
            ? ''
            : ' for ' + number(inherit) + ' of them, and show no owner for the others') +
          '. An owner of its own is a decision, and this is not.'
        : 'The views use the value of the capability above.',
    where: look.places(none),
    fixes: (c) => {
      const ready = c.filter((x) => x.fixes.length)
      const count = (l: readonly CheckCase[]) => l.reduce((a, x) => a + (x.count ?? 1), 0)
      const [n, total] = [count(ready), count(c)]
      if (n < 2) return []
      const steps = ready.flatMap((x) => x.fixes[0].steps ?? [])
      const names = [...new Set(steps.map((s) => String(s.to)))]
      const up = steps.every((s) => guesses.get(look.node(s.id!)!)!.up)
      const label =
        'Give ' +
        (n === total ? 'all ' + number(n) : number(n) + ' of them') +
        (up ? ' the owner of the capability above' : ' the owner of the capabilities around them') +
        (names.length === 1 ? ': ' + names[0] : '')
      return [together(label, ready)]
    },
  }
}

function manyOwners(look: Look, o: Owners): Draft {
  const one = canon(o)
  const cases: CheckCase[] = []
  for (const [n, list] of o.direct) {
    const own = [...new Set(list.map(one.of))]
    if (own.length < 2) continue
    let above = n.parent
    while (above && !o.direct.has(above)) above = above.parent
    const up = above ? (o.direct.get(above) ?? []).map(one.of) : []
    // The owner of the capability above is the most probable one.
    const order = [...own].sort((a, b) => Number(up.includes(b)) - Number(up.includes(a)))
    cases.push({
      key: n.id + ' ' + [...own].sort().join('; '),
      ids: [n.id],
      note: 'It has ' + listed(own),
      fixes: order
        .slice(0, 4)
        .map((name) => ({ label: 'Keep only ' + name, edits: [o.give(n.id, [name])], cases: 1 })),
    })
  }
  // When most capabilities have two owners, that is how this organisation works.
  const usual = cases.length > o.direct.size * 0.4
  const sure = (c: CheckCase) => {
    let p = look.node(c.ids[0])!.parent
    while (p && !o.direct.has(p)) p = p.parent
    return !!p && (o.direct.get(p) ?? []).some((x) => 'Keep only ' + one.of(x) === c.fixes[0].label)
  }
  return {
    code: 'many-owners',
    of: o.id,
    level: 'advice',
    weight: 78,
    cases: usual ? [] : cases,
    title: (c) => many(c.length, 'capability has', 'capabilities have') + ' more than one owner',
    why: 'It is not clear who decides. And a view of the owners counts them for each owner, so all owners together have more than the model.',
    fixes: (c) => {
      const own = c.filter(sure)
      return [
        own.length > 1
          ? together(
              'Keep only the owner of the capability above' +
                (own.length < c.length ? ', for ' + number(own.length) + ' of them' : ''),
              own,
            )
          : null,
      ]
    },
  }
}

/** In a set, the owner of a parent has all leaves below it. So a leaf with another owner counts two times. */
function ownerAbove(look: Look, o: Owners): Draft {
  const one = canon(o)
  const cases: CheckCase[] = []
  let owned = 0
  for (const l of look.leaves) {
    const own = o.direct.get(l)?.map(one.of)
    if (!own) continue
    owned++
    let above = l.parent
    while (above && !o.direct.get(above)?.some((n) => !own.includes(one.of(n)))) above = above.parent
    if (!above) continue
    const other = [...new Set(o.direct.get(above)!.map(one.of))]
    cases.push({
      key: l.id + ' ' + own.join('; '),
      ids: [l.id],
      note: 'It has ' + listed(own) + ', and ' + above.name + ' above it has ' + listed(other),
      fixes:
        other.length === 1
          ? [{ label: 'Give it to ' + other[0], edits: [o.give(l.id, other)], cases: 1 }]
          : [],
    })
  }
  // In many models, each level has its own owners. Then it is one fact, and not a list.
  const usual = cases.length > owned * 0.3
  return {
    code: 'owner-above',
    of: o.id,
    level: 'advice',
    weight: 48,
    cases: !o.people
      ? []
      : usual
        ? [
            {
              key: 'all',
              ids: [],
              name: o.label,
              count: cases.length,
              note: 'The upper levels have owners of their own',
              fixes: [],
            },
          ]
        : cases,
    title: (_, n) =>
      many(n, 'capability has', 'capabilities have') +
      ' another owner than the capability above ' +
      verb(n, 'it', 'them'),
    why: 'A view of the owners counts them for both owners, so all owners together have more than the model.',
  }
}

/** The edits that give the items or the values with these names the first name. */
function oneName(look: Look, o: Pick<Owners, 'id' | 'set' | 'direct'>, group: readonly string[]): Edit[] {
  const [best, ...rest] = group
  return o.set
    ? rest.map((n) => ({ do: 'item', set: o.id, item: n, values: { name: best } }))
    : [...o.direct].flatMap(([n, list]): Edit[] =>
        rest.includes(list[0]) ? [{ do: 'set', id: n.id, values: { [o.id]: best } }] : [],
      )
}
const usersOf = (o: Pick<Owners, 'direct'>) => {
  const by = new Map<string, string[]>()
  for (const [n, list] of o.direct) for (const name of list) by.set(name, [...(by.get(name) ?? []), n.id])
  return by
}

function ownerNames(look: Look, o: Owners): Draft {
  const { groups } = canon(o)
  const users = usersOf(o)
  const affected = (names: readonly string[]) => [...new Set(names.flatMap((n) => users.get(n) ?? []))]
  const caseOf = (group: readonly string[], note?: string): CheckCase => ({
    key: group.map(nameKey).sort().join('; ') + ' ' + group.length,
    ids: affected(group),
    name: group[0],
    note:
      note ??
      'Also ' +
        listed(
          group.slice(1).map((n) => n.trim() || n),
          6,
        ) +
        ', on ' +
        caps(affected(group).length) +
        ' in total',
    fixes: [{ label: 'Make one owner of ' + listed(group, 6), edits: oneName(look, o, group), cases: 1 }],
  })
  const sure = groups.filter((g) => g.length > 1).map((g) => caseOf(g))
  // One letter in a long name is probably an error, but it can be two persons. So the button for all leaves it out.
  const heads = groups.map((g) => g[0])
  const doubt: CheckCase[] = []
  const words = heads.map((h) => nameKey(h).split(' '))
  for (let i = 0; i < heads.length; i++)
    for (let j = i + 1; j < heads.length; j++) {
      if (words[i].length < 2 || words[i].length !== words[j].length) continue
      const differ = words[i].flatMap((w, k) => (w === words[j][k] ? [] : [k]))
      if (differ.length !== 1 || !slip(words[i][differ[0]], words[j][differ[0]])) continue
      const size = (n: string) => users.get(n)?.length ?? 0
      const pair = size(heads[i]) >= size(heads[j]) ? [heads[i], heads[j]] : [heads[j], heads[i]]
      doubt.push(
        caseOf(
          pair,
          'Almost the same as ' + pair[1] + '. One letter is different, so ask if this is one person',
        ),
      )
    }
  return {
    code: 'owner-names',
    of: o.id,
    level: 'wrong',
    weight: 85,
    cases: [...sure, ...doubt],
    title: (c) => many(c.length, 'owner is', 'owners are') + ' in the model with more than one name',
    why: (c) =>
      c.every((x) => doubt.includes(x))
        ? 'If this is one person, each view shows two owners with a part of the capabilities each.'
        : 'Each view counts each name as an owner, so the number of capabilities and the cost of these owners are too low.',
    fixes: (c) => {
      const own = c.filter((x) => sure.includes(x))
      return [
        own.length > 1
          ? together('Give each of these ' + number(own.length) + ' owners one name', own)
          : null,
      ]
    },
  }
}

// Lists -----------------------------------------------------------------------------------------------------

/** Groups of names that a person reads as one name. */
function groupsOf(count: ReadonlyMap<string, number>): string[][] {
  const by = new Map<string, string[]>()
  for (const [name] of [...count].sort((a, b) => b[1] - a[1])) {
    const key = nameKey(name)
    if (key) by.set(key, [...(by.get(key) ?? []), name])
  }
  const taken = new Set<string>()
  const like = likeNames(count)
    .filter((g) => g.why !== 'word')
    .map((g) => {
      const keys = g.names.map(nameKey)
      keys.forEach((k) => taken.add(k))
      return keys.flatMap((k) => by.get(k) ?? [])
    })
  return [...like, ...[...by].filter(([k, l]) => l.length > 1 && !taken.has(k)).map(([, l]) => l)]
}

function lists(look: Look, own: ReadonlyMap<string, Node[]>): Draft[] {
  const out: Draft[] = []
  const people = new Set(
    ownersOf(look)
      .filter((o) => o.people)
      .map((o) => o.id),
  )
  const alikeIn = (
    id: string,
    label: string,
    set: boolean,
    direct: Map<Node, string[]>,
    names: readonly string[],
  ) => {
    const users = usersOf({ direct })
    const count = new Map(names.map((n) => [n, users.get(n)?.length ?? 0]))
    const cases = groupsOf(count).map(
      (g): CheckCase => ({
        key: [...g].sort().join('; '),
        ids: [...new Set(g.flatMap((n) => users.get(n) ?? []))],
        name: g[0],
        note: 'Also ' + listed(g.slice(1), 6),
        fixes: [
          { label: 'Make one of ' + listed(g, 6), edits: oneName(look, { id, set, direct }, g), cases: 1 },
        ],
      }),
    )
    out.push({
      code: 'list-names',
      of: id,
      level: 'wrong',
      weight: 40,
      cases,
      title: (c) =>
        many(c.length, 'name', 'names') +
        ' in ' +
        label +
        verb(c.length, ' is', ' are') +
        ' there in more than one way',
      why: 'Each view counts these as different things, so each of them has too few capabilities.',
      fixes: (c) => [
        c.length > 1 ? together('Give each of these ' + number(c.length) + ' one name', c) : null,
      ],
    })
  }
  for (const s of look.atlas.sets.values()) {
    const items: readonly ItemInput[] = look.input.sets![s.id].items
    const nameOf = (i: ItemInput) => i.name ?? i.id ?? ''
    if (!people.has(s.id)) {
      const direct = new Map<Node, string[]>()
      for (const it of items)
        for (const c of it.capabilities ?? []) {
          const n = look.node(target(c))
          if (n) direct.set(n, [...(direct.get(n) ?? []), nameOf(it)])
        }
      alikeIn(s.id, s.label, true, direct, items.map(nameOf))
    }
    const lost: CheckCase[] = []
    const empty: CheckCase[] = []
    for (const it of items) {
      const name = nameOf(it)
      const list = it.capabilities ?? []
      const bad = list.filter((c) => !look.has(target(c)))
      // Two items can have one id, and then the name tells which one it is.
      const item = items.some((o) => o !== it && (o.id ?? o.name) === name) ? (it.id ?? name) : name
      if (bad.length)
        lost.push({
          key: name + ' ' + bad.map(target).join(' '),
          ids: list.map(target).filter((id) => look.has(id) && !!look.node(id)),
          name,
          note: 'Not in the model: ' + listed(bad.map((c) => String(target(c)))),
          fixes: [
            {
              label: 'Remove ' + many(bad.length, 'link') + ' of ' + name,
              edits: [
                {
                  do: 'item',
                  set: s.id,
                  item,
                  values: { capabilities: list.filter((c) => !bad.includes(c)) },
                },
              ],
              cases: 1,
            },
          ],
        })
      else if (!list.length)
        empty.push({
          key: name,
          ids: [],
          name,
          note: 'No capability uses it',
          fixes: [
            {
              label: 'Remove ' + name + ' from the list',
              edits: [{ do: 'item', set: s.id, item, values: null }],
              cases: 1,
            },
          ],
        })
    }
    out.push({
      code: 'item-to-nothing',
      of: s.id,
      level: 'wrong',
      weight: 54,
      cases: lost,
      title: (c) =>
        many(c.length, 'item', 'items') +
        ' of ' +
        s.label +
        verb(c.length, ' has', ' have') +
        ' a capability that is not in the model',
      why:
        'The views cannot show this, so the picture has fewer capabilities for ' +
        verb(lost.length, 'it', 'them') +
        ' than the list.',
      fixes: (c) => [c.length > 1 ? together('Remove all links to nothing', c) : null],
    })
    const whole = empty.length === items.length && items.length > 1
    out.push({
      code: 'empty-item',
      of: s.id,
      level: 'missing',
      weight: whole ? 64 : 40,
      cases: whole
        ? [
            {
              key: 'all',
              ids: [],
              name: s.label,
              note: 'Connect the items to capabilities, or remove the list',
              fixes: [
                {
                  label: 'Remove the list ' + s.label,
                  edits: [{ do: 'define', set: s.id, values: null }],
                  cases: 1,
                },
              ],
            },
          ]
        : empty,
      title: (c) =>
        whole
          ? 'None of the ' + number(items.length) + ' items of ' + s.label + ' has a capability'
          : many(c.length, 'item', 'items') +
            ' of ' +
            s.label +
            verb(c.length, ' has', ' have') +
            ' no capability',
      why:
        'No view shows ' +
        verb(empty.length, 'it', 'them') +
        '. Is the capability missing, or is the item old?',
      fixes: (c) => [c.length > 1 ? together('Remove these ' + number(c.length) + ' items', c) : null],
    })
    if (s.role === 'systems') {
      const has = new Set(s.items.flatMap((i) => i.nodes))
      const none = look.leaves.filter((l) => !has.has(l))
      const some = has.size >= 0.85 * look.leaves.length
      out.push({
        code: 'no-system',
        of: s.id,
        level: 'missing',
        weight: 50,
        cases: some
          ? look.short(none).map(({ node, leaves }) => ({
              key: node.id,
              ids: [node.id],
              count: leaves.length,
              note: node.children.length
                ? 'All ' + number(leaves.length) + ' inside it'
                : 'Nothing in ' + s.label,
              fixes: [],
            }))
          : [],
        title: (_, n) => many(n, 'capability has', 'capabilities have') + ' nothing in ' + s.label,
        why: 'Most others have something there. Is this work by hand, or does the list have a hole?',
        where: look.places(none),
      })
    }
  }
  for (const m of look.atlas.measures.values()) {
    if (
      people.has(m.id) ||
      m.type !== 'category' ||
      Object.keys(look.input.measures?.[m.id]?.categories ?? {}).length
    )
      continue
    const nodes = own.get(m.id) ?? []
    const direct = new Map(nodes.map((n) => [n, [String(n.data[m.id])]]))
    alikeIn(m.id, m.label, false, direct, [...new Set([...direct.values()].flat())])
  }
  return out
}

// Links --------------------------------------------------------------------------------------------------------

function links(look: Look): Draft[] {
  const all: readonly LinkInput[] = Array.isArray(look.input.links) ? look.input.links : []
  const lost: CheckCase[] = []
  const inside: CheckCase[] = []
  const both: CheckCase[] = []
  const twice: CheckCase[] = []
  const seen = new Map<string, LinkInput>()
  const names = (id: string) => look.node(id)?.name ?? look.atlas.root?.name ?? id
  const keyOf = (l: LinkInput) => l.from + ' > ' + l.to
  const byName = () =>
    look.atlas.memo('check names', () => {
      const map = new Map<string, Node | null>()
      for (const n of look.nodes) {
        const key = nameKey(n.name)
        map.set(key, map.has(key) ? null : n)
      }
      return map
    })
  const cut = (l: LinkInput, label: string): CheckFix => ({
    label,
    edits: [{ do: 'unlink', from: l.from, to: l.to }],
    cases: 1,
  })
  for (const l of all) {
    if (!l || typeof l !== 'object') continue
    const bad = [l.from, l.to].filter((id) => !look.has(id)).map(String)
    if (bad.length) {
      const here = [l.from, l.to].filter((id) => look.has(id) && !!look.node(id))
      const twin = bad.length === 1 ? byName().get(nameKey(bad[0])) : undefined
      const { from, to, ...values } = l
      const next = { from: look.has(from) ? from : twin?.id, to: look.has(to) ? to : twin?.id }
      lost.push({
        key: keyOf(l),
        ids: here,
        name: here.length ? names(here[0]) : bad.join(' to '),
        note:
          (here[0] === l.from && here.length ? 'It goes to ' : 'It comes from ') +
          listed(bad) +
          ', which is not in the model',
        fixes: [
          ...(next.from && next.to && next.from !== next.to
            ? [
                {
                  label: 'Connect it to ' + twin!.name,
                  edits: [
                    { do: 'unlink', from, to } satisfies Edit,
                    { do: 'link', from: next.from, to: next.to, values } satisfies Edit,
                  ],
                  cases: 1,
                },
              ]
            : []),
          cut(l, 'Remove the link'),
        ],
      })
      continue
    }
    const [a, b] = [look.node(l.from), look.node(l.to)]
    const key = keyOf(l)
    const old = seen.get(key)
    if (old) {
      if (!twice.some((c) => c.key === key)) {
        const { from, to, ...values } = old
        twice.push({
          key,
          ids: [from, to],
          name: names(from) + ' to ' + names(to),
          note: 'The link is ' + all.filter((x) => x && keyOf(x) === key).length + ' times in the list',
          fixes: [
            {
              label: 'Keep one',
              edits: [
                { do: 'unlink', from, to },
                { do: 'link', from, to, values },
              ],
              cases: 1,
            },
          ],
        })
      }
      continue
    }
    seen.set(key, l)
    if (l.from === l.to || !a || !b || look.inside(a, b) || look.inside(b, a)) {
      inside.push({
        key,
        ids: [...new Set([l.from, l.to])].filter((id) => !!look.node(id)),
        name: l.from === l.to ? names(l.from) : names(l.from) + ' to ' + names(l.to),
        note:
          l.from === l.to
            ? 'It needs itself'
            : !a || (b && look.inside(b, a))
              ? names(l.to) + ' is inside ' + names(l.from)
              : names(l.from) + ' is inside ' + names(l.to),
        fixes: [cut(l, 'Remove the link')],
      })
      continue
    }
    if (seen.has(l.to + ' > ' + l.from))
      both.push({
        key: [l.from, l.to].sort().join(' '),
        ids: [l.to, l.from],
        name: a.name + ' and ' + b.name,
        note: 'Each of them needs the other',
        fixes: [
          cut(l, 'Remove the link: ' + b.name + ' needs ' + a.name),
          cut({ from: l.to, to: l.from }, 'Remove the link: ' + a.name + ' needs ' + b.name),
        ],
      })
  }
  return [
    {
      code: 'link-to-nothing',
      level: 'wrong',
      weight: 55,
      cases: lost,
      title: (c) => many(c.length, 'link goes', 'links go') + ' to something that is not in the model',
      why: 'The views leave these links out, so a failure looks smaller than it is.',
      fixes: (c) => [
        c.length > 1 && c.some((x) => x.fixes.length > 1)
          ? together(
              'Connect ' + number(c.filter((x) => x.fixes.length > 1).length) + ' of them by name',
              c.filter((x) => x.fixes.length > 1),
            )
          : null,
        c.length > 1
          ? together('Remove these ' + number(c.length) + ' links', c, (x) => x.fixes.at(-1))
          : null,
      ],
    },
    {
      code: 'link-inside',
      level: 'wrong',
      weight: 50,
      cases: inside,
      title: (c) =>
        many(c.length, 'link goes', 'links go') + ' from a capability to itself or to its own part',
      why: 'A part and its whole cannot supply each other. The views draw such a link to all parts beside it.',
      fixes: (c) => [c.length > 1 ? together('Remove these ' + number(c.length) + ' links', c) : null],
    },
    {
      code: 'link-twice',
      level: 'wrong',
      weight: 34,
      cases: twice,
      title: (c) => many(c.length, 'link is', 'links are') + ' in the model more than one time',
      why: 'Some views draw a link with more weight when it is there again.',
      fixes: (c) => [c.length > 1 ? together('Keep one of each', c) : null],
    },
    {
      code: 'link-both',
      level: 'advice',
      weight: 50,
      cases: both,
      title: (c) =>
        many(c.length, 'pair of capabilities needs each other', 'pairs of capabilities need each other'),
      why: 'If one of the two stops, the other stops too, and then nothing can start first. This can be true, but often one direction is an error.',
    },
  ]
}

// Dates ---------------------------------------------------------------------------------------------------------

function dates(look: Look, own: ReadonlyMap<string, Node[]>): Draft[] {
  const m = [...look.atlas.measures.values()].find((x) => x.type === 'date' && x.role === 'assessed')
  if (!m) return []
  const value = (n: Node) => n.data[m.id] as string
  const all = (own.get(m.id) ?? [])
    .filter((n) => isDate(n.data[m.id]))
    .sort((a, b) => value(a).localeCompare(value(b)))
  if (!all.length) return []
  const { asOf } = look.input
  const given = isDate(asOf) ? asOf : undefined
  let last = given
  let late: Node[] = []
  if (given) late = all.filter((n) => toMonths(value(n)) > toMonths(given) + (given.length > 7 ? 0 : 1))
  else {
    // Without a date of the model, one date that is years after the others is an error, and not today.
    let end = all.length - 1
    while (
      end > 0 &&
      end > all.length * 0.95 - 2 &&
      toMonths(value(all[end])) - toMonths(value(all[end - 1])) <= 24
    )
      end--
    const cutAt =
      end > 0 && toMonths(value(all[end])) - toMonths(value(all[end - 1])) > 24 ? end : all.length
    late = all.slice(cutAt)
    last = value(all[cutAt - 1])
  }
  const day = (s: string) => s.slice(0, 10)
  const ref = toMonths(last!)
  const old = all.filter((n) => !late.includes(n) && ref - toMonths(value(n)) > 24)
  const out: Draft[] = [
    {
      code: 'date-future',
      of: m.id,
      level: 'wrong',
      weight: 45,
      cases: late.map((n) => {
        const before = String(+value(n).slice(0, 4) - 1) + value(n).slice(4)
        const near = toMonths(before) <= ref && ref - toMonths(before) <= 12
        return {
          key: n.id + ' ' + value(n),
          ids: [n.id],
          note: 'It has ' + day(value(n)),
          fixes: [
            ...(near
              ? [change('Change the year: ' + day(before), [step(n, day(value(n)), before)], m.id)]
              : []),
            change('Remove this date', [step(n, day(value(n)))], m.id),
          ],
        }
      }),
      title: (c) =>
        many(c.length, 'date', 'dates') +
        ' of ' +
        m.label +
        verb(c.length, ' is', ' are') +
        (given ? ' after the date of the model' : ' years after all others'),
      why: given
        ? 'The model is from ' + day(given) + ', so nobody can know this yet. The views show it as new.'
        : 'CapViz counts the age from the last date in the model, so all others look older than they are.',
      fixes: (c) => [
        given && c.length > 1
          ? {
              label: 'Make ' + day(value(late.at(-1)!)) + ' the date of the model',
              edits: [{ do: 'about', values: { asOf: day(value(late.at(-1)!)) } }],
              cases: c.length,
              steps: [{ name: 'Date of the model', from: day(given), to: day(value(late.at(-1)!)) }],
            }
          : null,
        c.length > 1 ? clear('Remove these ' + number(c.length) + ' dates', m.id, c, look) : null,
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
        note: day(value(n)) + ', ' + number(Math.floor(ref - toMonths(value(n)))) + ' months old',
        fixes: [],
      })),
      title: (c) =>
        many(c.length, 'date', 'dates') +
        ' of ' +
        m.label +
        verb(c.length, ' is', ' are') +
        ' more than 24 months old',
      why:
        'Counted from ' +
        day(last!) +
        (given ? ', the date of the model' : ', the last date in the model') +
        '. The values of these capabilities can be old too.',
      where: look.places(old.flatMap((n) => (n.children.length ? n.leaves : [n]))),
    },
  ]
  const off = !given && Math.abs(look.atlas.today() - ref) > 0.5 && !late.length
  if (!given)
    out.push({
      code: 'no-date',
      level: off ? 'wrong' : 'advice',
      weight: 20,
      cases: [
        {
          key: 'model',
          ids: [],
          note: off
            ? 'CapViz takes another date column, which goes on to a later time'
            : 'CapViz takes the last date of ' + m.label + ', ' + day(last!),
          fixes: [
            {
              label: 'Make ' + day(last!) + ' the date of the model',
              edits: [{ do: 'about', values: { asOf: day(last!) } }],
              cases: 1,
            },
          ],
        },
      ],
      title: () => 'The model does not tell its date',
      why: 'The views count the age of the facts from this date.',
    })
  return out
}

// The model itself ------------------------------------------------------------------------------------------------

function broken(look: Look): Draft[] {
  const { input } = look
  const cases = look.atlas.issues.flatMap((i): CheckCase[] => {
    if (i.code === 'invalid-measure' && i.id) {
      const d = input.measures?.[i.id] ?? {}
      const values: Record<string, null> = {}
      const scale = d.domain?.length === 2 && d.domain.every(Number.isFinite) && d.domain[0] < d.domain[1]
      if (/unknown type/.test(i.message)) values.type = null
      if (/unknown aggregate/.test(i.message)) values.aggregate = null
      if (/unknown domain/.test(i.message) && !scale) values.domain = null
      return [
        {
          key: i.message,
          ids: [],
          name: d.label ?? i.id,
          note: i.message,
          fixes: [
            {
              label: 'Remove this fact, and let CapViz find it',
              edits: [{ do: 'measure', id: i.id, values: values as object }],
              cases: 1,
            },
          ],
        },
      ]
    }
    if (i.code === 'invalid-set' && i.id)
      return [
        {
          key: i.message,
          ids: [],
          name: i.id,
          note: i.message,
          fixes: [
            {
              label: 'Remove the list ' + i.id,
              edits: [{ do: 'define', set: i.id, values: null }],
              cases: 1,
            },
          ],
        },
      ]
    if (i.code === 'invalid-links')
      return [
        {
          key: i.code,
          ids: [],
          name: 'Links',
          note: i.message,
          fixes: [{ label: 'Remove what is there', edits: [{ do: 'unlink', from: '', to: '' }], cases: 1 }],
        },
      ]
    return []
  })
  const notes = (Array.isArray(input.issues) ? input.issues : []).filter(
    (i) => typeof i?.message === 'string',
  )
  return [
    {
      code: 'unreadable',
      level: 'wrong',
      weight: 56,
      cases,
      title: (c) =>
        many(c.length, 'part', 'parts') +
        ' of the model ' +
        verb(c.length, 'has', 'have') +
        ' a form that CapViz cannot read',
      why: 'CapViz leaves it out, so no view shows it.',
      fixes: (c) => [c.length > 1 ? together('Repair all ' + c.length, c) : null],
    },
    {
      code: 'file-notes',
      level: 'advice',
      weight: 10,
      cases: notes.map((i) => ({
        key: i.message,
        ids: look.node(String(i.id)) ? [String(i.id)] : [],
        name: undefined,
        note: i.message,
        fixes: [],
      })),
      title: (c) => 'CapViz made ' + many(c.length, 'note') + ' when it read the file',
      why: 'Read them one time. A cell that CapViz did not understand is empty in the model.',
      fixes: (c) => [
        {
          label: verb(c.length, 'I read it. Remove the note', 'I read them. Remove the notes'),
          edits: [{ do: 'about', values: { issues: null } }],
          cases: c.length,
        },
      ],
    },
  ]
}

export function dataChecks(look: Look): Draft[] {
  const own = new Map<string, Node[]>()
  for (const id of look.atlas.measures.keys())
    own.set(
      id,
      look.nodes.filter((n) => look.own(n, id)),
    )
  return [
    ...units(look),
    ...outside(look, own),
    ...texts(look, own),
    ...wordScales(look, own),
    ...sums(look),
    ...scores(look),
    ...twoRoles(look),
    ...noValues(look),
    ...owners(look),
    ...lists(look, own),
    ...links(look),
    ...dates(look, own),
    ...broken(look),
  ]
}
