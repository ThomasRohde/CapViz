import type { Measure, Node } from '../model/types.js'
import { sole } from './check-names.js'
import type { Named, Thing } from './check-names.js'
import { agrees, small } from './check-words.js'
import type { Quantity } from './check-words.js'
import { compare, nounOf, rewrite, textOf } from './check-world.js'
import type { Metric, Place, UnitWord, World } from './check-world.js'
import { listed, number } from './say.js'
import type { Claim, Verdict } from './types.js'

/** What the data says about one part of a sentence. */
export interface Judged {
  verdict: Verdict
  because: string
  instead?: string
}
const yes = (because: string): Judged => ({ verdict: 'true', because })
const no = (because: string, instead?: string): Judged => ({
  verdict: 'false',
  because,
  ...(instead && { instead }),
})
const unsure = (because: string): Judged => ({ verdict: 'unknown', because })
const say = (ok: boolean, because: string, instead?: string) => (ok ? yes(because) : no(because, instead))

/** One true reading is enough. A sentence is false only when each reading of it is false. */
export function decide(list: Iterable<Judged | undefined>): Judged | undefined {
  let first: Judged | undefined, open: Judged | undefined
  for (const j of list) {
    if (!j) continue
    if (j.verdict === 'true') return j
    if (j.verdict === 'unknown') open ??= j
    else first ??= j
  }
  return open ?? first
}
/** Each part must be true. */
function every(list: readonly (Judged | undefined)[]): Judged | undefined {
  if (!list.length || list.some((j) => !j)) return undefined
  const all = list as Judged[]
  const bad = all.find((j) => j.verdict === 'false') ?? all.find((j) => j.verdict === 'unknown')
  if (bad) return all.length > 1 ? { verdict: bad.verdict, because: bad.because } : bad
  return yes([...new Set(all.map((j) => j.because))].slice(0, 3).join(' '))
}

const months =
  'January February March April May June July August September October November December'.split(' ')
/** `2024-09-01` as `1 September 2024`. */
const dateText = (v: string) => {
  const [y, m, d] = v.split('-').map(Number)
  return (d ? d + ' ' : '') + (months[m - 1] ? months[m - 1] + ' ' : '') + y
}
const led = (lead: string, text: string) =>
  lead ? lead + text.replace(/^(?:The|No|All|Each|One|Two) /, (w) => w.toLowerCase()) : text
const percentText = (v: number, decimals = 0) => {
  const p = v * 100
  const d = Math.max(decimals, p > 0 && p < 1 ? 1 : 0)
  return p.toLocaleString('en-GB', { maximumFractionDigits: d }) + '%'
}
const names = (list: readonly string[], max = 3) =>
  list.length <= max
    ? listed(list)
    : list.slice(0, max).join(', ') + ' and ' + number(list.length - max) + ' more'

export type Klass = 'Kc' | 'Kg' | 'Kd' | 'Ka' | 'Ko'
const nounOfClass: Readonly<Record<Klass, [string, string]>> = {
  Kc: ['capability', 'capabilities'],
  Ko: ['capability', 'capabilities'],
  Kg: ['group', 'groups'],
  Kd: ['domain', 'domains'],
  Ka: ['area', 'areas'],
}
/** A test for one capability or group. `undefined` means that the data does not say. */
export interface Condition {
  says: [string, string]
  test: (p: Place, node: Node) => boolean | undefined
  /** The same test with the least and the largest limit that round to the same number. */
  near?: [Condition['test'], Condition['test']]
  /** What the count does not say about these capabilities. */
  note?: (counted: readonly Node[]) => string
}
/** What stands before the capabilities of a count: `17`, `76 of 87`, `all`, `no`, `most` or `28% of`. */
export interface Amount {
  kind: 'number' | 'all' | 'notall' | 'nearly' | 'no' | 'most' | 'part'
  q?: Quantity
  of?: Quantity
}

/** `is below its target` becomes `is not below its target`. */
export const denied = (says: string) =>
  says
    .replace(/^(is|are) /, '$1 not ')
    .replace(/^has /, 'does not have ')
    .replace(/^have /, 'do not have ')
    .replace(/^needs /, 'does not need ')
    .replace(/^need /, 'do not need ')

const rounded = ' A limit that rounds to this one can give a different number.'

/** The judge: it compares one reading of a sentence with the data. */
export class Judge {
  constructor(readonly world: World) {}

  /**
   * Judge a sentence that counts or compares capabilities. In a picture of a higher level, a group stands for its
   * capabilities. Then `All capabilities are below target` can be true for the 90 groups and false for the 2,230
   * capabilities, and a reader without the picture thinks of the capabilities.
   */
  private lowest(judge: (p: Place) => Judged | undefined): Judged | undefined {
    const [picture] = this.world.places
    const last = this.world.places.find((p) => p.kind === 'last')!
    const j = judge(last)
    const other = judge(picture)
    if (!j) return other && unsure(led(picture.lead, other.because))
    if (j.verdict !== 'false') return { ...j, because: led(last.lead, j.because) }
    if (other?.verdict === 'true')
      return unsure(
        led(last.lead, j.because) +
          ' ' +
          led(picture.lead, other.because) +
          ' Write the level that you mean.',
      )
    return { ...j, because: led(last.lead, j.because) }
  }
  /** Judge a reading at each level that the sentence can be about. `caps` is for a sentence about capabilities. */
  across(judge: (p: Place) => Judged | undefined, caps = false): Judged | undefined {
    const { places } = this.world
    if (caps && this.world.combined) return this.lowest(judge)
    const seen: { p: Place; j: Judged }[] = []
    for (const p of places) {
      const j = judge(p)
      if (j) seen.push({ p, j })
    }
    if (!seen.length) return undefined
    const good = seen.find((s) => s.j.verdict === 'true')
    const same = seen.every((s) => s.j.because === seen[0].j.because)
    if (good) {
      const rest = seen.filter((s) => s.j.verdict !== 'true')
      if (!rest.length || same) return good.j
      return yes(led(good.p.lead, good.j.because) + ' ' + led(rest[0].p.lead, rest[0].j.because))
    }
    const open = seen.find((s) => s.j.verdict === 'unknown')
    if (open) return open.j
    for (const p of this.world.others) {
      const j = judge(p)
      if (j?.verdict === 'true')
        return unsure(
          led(p.lead, j.because) +
            ' The picture does not show this level. ' +
            led(seen[0].p.lead, seen[0].j.because),
        )
    }
    const { instead } = seen[0].j
    return no(
      same
        ? seen[0].j.because
        : seen
            .slice(0, 2)
            .map((s) => led(s.p.lead, s.j.because))
            .join(' '),
      seen.every((s) => s.j.instead === instead) ? instead : undefined,
    )
  }

  /** The name in a reason. Two capabilities with one name need the name above them too. */
  label(t: Thing, named?: Named) {
    const twice = (named?.things.length ?? 0) > 1 && t.node?.parent
    return t.short + (twice ? ' (in ' + t.node!.parent!.short + ')' : '')
  }

  /** Judge all things that a name can mean. */
  named(named: Named, judge: (t: Thing, label: string) => Judged | undefined): Judged | undefined {
    const { maybe } = named
    // A capability wins from a product or a team with the same name.
    const caps = named.things.filter((t) => t.node)
    const things = caps.length ? caps : named.things
    const all = things.slice(0, 12).map((t) => judge(t, this.label(t, named)))
    const sure = all.filter((j) => j !== undefined)
    const good = sure.filter((j) => j.verdict === 'true')
    const several = (list: readonly Thing[]) =>
      'This name can mean ' + names([...new Set(list.map((t) => t.name))]) + '. Write the full name.'
    if (good.length) {
      if (good.length === sure.length || things.length <= 3) return good[0]
      return unsure(number(things.length) + ' capabilities have the name ' + things[0].name + '.')
    }
    if (sure.length) {
      const j = decide(sure)!
      if (j.verdict !== 'false') return j
      const other = maybe.slice(0, 40).find((t) => judge(t, t.short)?.verdict === 'true')
      return other ? unsure(j.because + ' ' + judge(other, other.short)!.because) : j
    }
    if (!things.length && maybe.length) return unsure(several(maybe))
    return undefined
  }
  each(list: readonly Named[], judge: (t: Thing, label: string) => Judged | undefined) {
    return every(list.map((n) => this.named(n, judge)))
  }

  isGroup(t: Thing) {
    return t.item ? true : (t.node?.children.length ?? 0) > 0
  }

  /** What a wrong number is in truth: a person often takes the maturity for the gap. */
  meaning(p: Place, t: Thing | undefined, q: Quantity, unit: UnitWord, except: readonly string[]) {
    const w = this.world
    if (q.sign !== '=' && q.sign !== '~') return undefined
    const plain = { ...q, sign: '=' as const }
    for (const m of w.metrics) {
      if (except.includes(m.id) || (m.role === 'aspect' && unit.points)) continue
      const v = t ? w.value(p, m, t) : w.total(p, m)
      if (v === undefined) continue
      const wanted = unit.points && !m.unit.scaled && !m.unit.currency ? {} : unit
      if (compare(m, plain, v, wanted) === 'yes')
        return { noun: nounOf(m, !t || this.isGroup(t)), text: textOf(m, v, q.decimals) }
    }
    return undefined
  }

  /** `Data quality is at 1.5`, `Payments costs 52 million`. */
  value(t: Thing, label: string, m: Metric, q: Quantity, unit: UnitWord, written: string, guess = false) {
    const w = this.world
    return this.across((p) => {
      const v = w.value(p, m, t)
      if (v === undefined) {
        if (!w.node(p, t) && !t.item) return undefined
        return unsure('The data has no ' + m.noun + ' for ' + label + '.')
      }
      const c = compare(m, q, v, unit)
      const noun = nounOf(m, this.isGroup(t))
      const text = 'The ' + noun + ' of ' + label + ' is ' + textOf(m, v, q.decimals) + '.'
      if (c === 'yes') return yes(text)
      // A set can share the cost of a capability in more than one way.
      if (c === 'unknown' || guess || (t.item && m.sum)) return unsure(text)
      const other = this.meaning(p, t, q, unit, [m.id])
      return no(
        other
          ? 'The ' +
              other.noun +
              ' of ' +
              label +
              ' is ' +
              other.text +
              '. The ' +
              noun +
              ' is ' +
              textOf(m, v, q.decimals) +
              '.'
          : text,
        c === 'unit' ? textOf(m, v, q.decimals) : rewrite(m, q, v, written),
      )
    })
  }
  /** Two or more capabilities together. */
  together(list: readonly Named[], m: Metric, q: Quantity, unit: UnitWord, written: string) {
    if (!m.sum || list.some((n) => !sole(n)?.node)) return undefined
    const things = list.map((n) => sole(n)!)
    return this.across((p) => {
      const nodes = this.leavesOf(p, things)
      if (!nodes) return undefined
      const v = this.world.sum(p, m, nodes)
      const text =
        'The ' +
        m.noun +
        ' of ' +
        names(things.map((t) => t.short)) +
        ' together is ' +
        textOf(m, v, q.decimals) +
        '.'
      const c = compare(m, q, v, unit)
      return c === 'yes' ? yes(text) : c === 'unknown' ? unsure(text) : no(text, rewrite(m, q, v, written))
    })
  }
  leavesOf(p: Place, things: readonly Thing[]): Node[] | undefined {
    const lists = things.map((t) => this.world.leaves(p, t))
    return lists.some((l) => !l) ? undefined : [...new Set(lists.flatMap((l) => l!))]
  }

  /** `The mean maturity is 2.8`, `we spend 392 million`. */
  total(m: Metric, q: Quantity, unit: UnitWord, written: string, mean: boolean, guess = false) {
    const w = this.world
    return this.across((p) => {
      let v = w.total(p, m)
      if (v === undefined) return unsure('The data has no ' + m.noun + '.')
      const known = p.atlas.leaves.filter((l) => m.of(p.atlas, l) !== undefined).length
      if (m.sum && mean) v /= known || 1
      const noun = m.sum
        ? (mean ? 'mean ' : 'total ') + m.noun + (mean ? ' of a capability' : '')
        : 'mean ' + m.noun
      const { length } = p.atlas.leaves
      const lost = m.sum ? 0 : length - known
      const dark = lost
        ? ` ${number(lost)} of ${number(length)} ${lost === 1 ? 'has' : 'have'} no ${m.noun}.`
        : ''
      const text = 'The ' + noun + ' is ' + textOf(m, v, q.decimals) + '.' + dark
      const c = compare(m, q, v, unit)
      if (c === 'yes') return yes(text)
      if (c === 'unknown' || guess) return unsure(text)
      const other = this.meaning(p, undefined, q, unit, [m.id])
      return no(
        other ? 'The ' + other.noun + ' is ' + other.text + '. ' + text : text,
        rewrite(m, q, v, written),
      )
    }, !m.sum || mean)
  }

  /** `Technology and data takes 28% of the spend`. `within` is the whole, when it is not the model. */
  share(things: readonly Thing[], label: string, m: Metric, q: Quantity, within?: Thing) {
    const w = this.world
    // A part of a mean has no meaning. Only the importance is shared out, as in the view that compares it with money.
    if (!m.sum && m.role !== 'importance') return unsure('CapViz cannot add up the ' + m.noun + '.')
    return this.across((p) => {
      const nodes = this.leavesOf(p, things)
      const whole = within ? w.leaves(p, within) : p.atlas.leaves
      if (!nodes || !whole) return undefined
      const inside = new Set(whole)
      const v = w.share(
        p,
        m,
        nodes.filter((n) => inside.has(n)),
        whole,
      )
      if (v === undefined) return unsure('The data has no ' + m.noun + '.')
      const of = within ? 'the ' + m.noun + ' of ' + within.short : 'the ' + m.noun
      const right = percentText(v, q.decimals)
      const verb = things.length > 1 ? ' have ' : ' has '
      const text = label + verb + right + ' of ' + of + '.'
      if (agrees(q, v)) return yes(text)
      // An owner can share a capability with others. Then its part is all of it, or an equal part.
      const [t] = things
      if (t.item) {
        const part = things.length === 1 && !within ? this.equalPart(p, t, m) : undefined
        if (part === undefined) return unsure(text)
        if (Math.abs(part - v) > 1e-9) {
          const both = `${text} With an equal part of each capability that others have too, it is ${percentText(part, q.decimals)}.`
          if (agrees(q, part)) return yes(both)
          return q.value > Math.min(part, v) && q.value < Math.max(part, v) ? unsure(both) : no(both)
        }
        return no(text, right)
      }
      return no(text + this.otherWhole(p, things, nodes, m, q, within), right)
    })
  }
  /** The part of one item, when a capability in more than one item gives each of them an equal part. */
  private equalPart(p: Place, t: Thing, m: Metric): number | undefined {
    const items = t.set && p.atlas.sets.get(t.set.id)?.items
    const mine = items?.find((i) => i.id === t.item!.id)
    if (!items || !mine || !m.sum) return undefined
    const times = new Map<Node, number>()
    for (const i of items) for (const n of i.nodes) times.set(n, (times.get(n) ?? 0) + 1)
    const all = this.world.sum(p, m, p.atlas.leaves)
    const own = mine.nodes.reduce((a, n) => a + (m.of(p.atlas, n) ?? 0) / times.get(n)!, 0)
    return all > 0 ? own / all : undefined
  }
  /** The percentage is correct for a different whole, such as the domain and not the model. */
  private otherWhole(
    p: Place,
    things: readonly Thing[],
    nodes: readonly Node[],
    m: Metric,
    q: Quantity,
    within?: Thing,
  ) {
    const w = this.world
    if (q.sign !== '=') return ''
    const strict = { ...q, kind: q.kind === 'fraction' ? ('percent' as const) : q.kind }
    const node = things.length === 1 ? w.node(p, things[0]) : undefined
    for (let up = node?.parent; up; up = up.parent) {
      if (up.id === within?.id) continue
      const v = w.share(p, m, nodes, up.leaves)
      if (v !== undefined && agrees(strict, v))
        return ' It has ' + percentText(v) + ' of the ' + m.noun + ' of ' + up.short + '.'
    }
    if (within) {
      const v = w.share(p, m, nodes)
      if (v !== undefined && agrees(strict, v)) return ' It has ' + percentText(v) + ' of the total.'
    }
    const some = nodes.length / p.atlas.leaves.length
    if (agrees(strict, some)) return ' It has ' + percentText(some) + ' of the capabilities.'
    return ''
  }

  // Counts

  /** The capabilities, groups or domains of a level. A picture of a higher level can have two kinds of groups. */
  lists(p: Place, k: Klass, scope?: Thing, level?: number | 'last'): Node[][] {
    const { atlas } = p
    if (level === 'last') return p.kind === 'last' || !this.world.combined ? this.lists(p, k, scope) : []
    const own = scope && this.world.leaves(p, scope)
    if (scope && !own) return []
    const inside = own && new Set(own)
    const within = (n: Node) => !inside || (n.leaves.length > 0 && n.leaves.every((l) => inside.has(l)))
    const deep = (d: number) => atlas.nodes.filter((n) => n.depth === d && within(n) && n.id !== scope?.id)
    if (level !== undefined) return [deep(level)]
    if (k === 'Kd') return [atlas.domains.filter(within)]
    const groups = () => {
      const own = atlas.groups.filter(within).map((g) => (g.implicit ? g.parent! : g))
      const second = deep(2)
      return own.length === second.length && own.every((g, i) => g === second[i]) ? [own] : [own, second]
    }
    if (k === 'Kg') return groups()
    if (k === 'Ka') return scope ? [...groups(), [...own!]] : [atlas.domains, ...groups()]
    return [own ? [...own] : atlas.leaves]
  }

  /** `17 capabilities are below maturity 2`, `76 of 87 are below target`, `all domains`. */
  count(...args: Parameters<Judge['counted']>): { count?: Judged; of?: Judged } {
    const [amount, k, conditions, ...rest] = args
    const r = this.counted(...args)
    const q = amount.q
    if (r.count?.verdict !== 'false' || amount.kind !== 'number' || !q) return r
    const [scopes, level] = rest
    const near = conditions.some(
      ({ near }) =>
        near &&
        [...this.world.places, ...this.world.others].some((p) =>
          scopes.some((scope) =>
            this.lists(p, k, scope, level).some((list) => {
              const [a, b] = near.map((test) => list.filter((n) => test(p, n)).length)
              return Math.min(a, b) <= q.value && q.value <= Math.max(a, b)
            }),
          ),
        ),
    )
    return near ? { ...r, count: unsure(r.count.because + rounded) } : r
  }
  private counted(
    amount: Amount,
    k: Klass,
    conditions: readonly Condition[],
    scopes: readonly (Thing | undefined)[],
    level: number | 'last' | undefined,
    written: string,
    /** `Important` in `80% of the important capabilities are weak`: the count looks only at these. */
    among?: Condition,
  ): { count?: Judged; of?: Judged } {
    const [one, more] = nounOfClass[k]
    const options: { count: (p: Place) => Judged | undefined; whole: (p: Place) => number[] }[] = []
    for (const scope of scopes)
      for (const c of conditions)
        for (const i of [0, 1, 2]) {
          const made = (p: Place) => {
            const all = this.lists(p, k, scope, level)[i]
            if (!all) return undefined
            const list = among ? all.filter((node) => among.test(p, node)) : all
            const found: Node[] = []
            let n = 0,
              dark = 0
            for (const node of list) {
              const r = c.test(p, node)
              if (r === undefined) dark++
              else if (r) (found.push(node), n++)
            }
            return { n, dark, all: list.length, note: c.note?.(found) ?? '' }
          }
          options.push({
            whole: (p) => {
              const r = made(p)
              return r ? [r.all, r.all - r.dark] : []
            },
            count: (p) => {
              const r = made(p)
              if (!r) return undefined
              const { n, dark, all, note } = r
              const where = (scope ? ' of ' + scope.short : '') + (among ? ' that ' + among.says[1] : '')
              const missing = dark
                ? ' ' + number(dark) + (dark === 1 ? ' has' : ' have') + ' no value.'
                : ''
              if (!all) return unsure('The picture has no ' + more + where + '.')
              const text =
                (all === 1
                  ? 'The one ' + one + where + (n ? ' ' + c.says[0] : ' ' + denied(c.says[0]))
                  : (n === all ? 'All ' + number(all) : number(n) + ' of ' + number(all)) +
                    (' ' + more + where + ' ' + c.says[n === 1 ? 0 : 1])) +
                '.' +
                missing +
                note
              if (amount.kind === 'all') {
                if (n === all) return yes(text)
                return n === all - dark && dark
                  ? unsure(text)
                  : no(text, k === 'Ka' ? undefined : number(n) + ' of ' + number(all) + ' ' + more)
              }
              if (amount.kind === 'notall')
                return n + dark < all ? yes(text) : dark ? unsure(text) : no(text)
              if (amount.kind === 'nearly')
                return n < all && n >= 0.9 * all
                  ? yes(text)
                  : n < 0.75 * all && !dark
                    ? no(text)
                    : unsure(text)
              if (amount.kind === 'no') return n ? no(text) : dark ? unsure(text) : yes(text)
              if (amount.kind === 'most')
                return n * 2 > all ? yes(text) : n * 2 > all - dark ? unsure(text) : no(text)
              const q = amount.q!
              if (amount.kind === 'part') {
                const ok = agrees(q, n / all) || (dark > 0 && agrees(q, n / (all - dark)))
                return say(
                  ok,
                  text,
                  / in | out of /.test(written) ? undefined : percentText(n / all, q.decimals),
                )
              }
              // The form of the verb changes between one and two, so then the new sentence is not certain.
              const verb = (n === 1) === (q.value === 1)
              // Some capabilities have no importance, so nobody knows if they belong to the important ones.
              const open =
                among && this.lists(p, k, scope, level)[i].some((x) => among.test(p, x) === undefined)
              if (open && !agrees(q, n, true)) return unsure(text)
              return say(agrees(q, n, true), text, verb ? styled(q, n, written) : undefined)
            },
          })
        }
    const caps = (k === 'Kc' || k === 'Ko') && level === undefined
    if (!amount.of) return { count: decide(options.map((o) => this.across(o.count, caps))) }
    // The second number tells the level: `of 87`.
    const wanted = amount.of.value
    const { places, others } = this.world
    const hits = [...places, ...others].flatMap((p) =>
      options.filter((o) => o.whole(p).includes(wanted)).map((o) => ({ p, o })),
    )
    const here = hits.filter((h) => h.p.kind !== 'other')
    if (hits.length) {
      const judged = (here.length ? here : hits).map(({ p, o }) => {
        const j = o.count(p)
        return j && { ...j, because: led(p.lead, j.because) }
      })
      const j = decide(judged)
      const place = 'The number of ' + more + ' is ' + number(wanted) + '.'
      if (here.length) return { count: j, of: yes(led(here[0].p.lead, place)) }
      return {
        count: j && unsure(j.because + ' The picture does not show this level.'),
        of: unsure(led(hits[0].p.lead, place)),
      }
    }
    const totals = places.flatMap((p) =>
      options[0].whole(p).length ? [{ p, n: options[0].whole(p)[0] }] : [],
    )
    if (!totals.length) return {}
    const first = decide(options.map((o) => this.across(o.count, caps)))
    const text = totals
      .slice(0, 2)
      .map((t) => led(t.p.lead, 'The number of ' + more + ' is ' + number(t.n) + '.'))
    return {
      // The sentence counts in a different whole, so CapViz does not call the first number true.
      count: first?.verdict === 'true' ? unsure(first.because) : first,
      of: no([...new Set(text)].join(' '), totals.length === 1 ? number(totals[0].n) : undefined),
    }
  }

  /**
   * `The model has 87 capabilities in 8 domains`, `Payments has 4 capabilities`. A capability above the last level is a
   * capability too, so a count of all levels is a different number. Then the sentence must say which one it is.
   */
  size(
    k: Klass,
    q: Quantity,
    scope: Thing | undefined,
    level: number | 'last' | 'all' | undefined,
    written: string,
  ): Judged | undefined {
    const [one, more] = nounOfClass[k]
    const w = this.world
    const totals: { lead: string; n: number; level: string }[] = []
    const add = (lead: string, n: number, level = '') => {
      if (n > 0 && !totals.some((t) => t.n === n)) totals.push({ lead, n, level })
    }
    const caps = k === 'Kc' || k === 'Ko'
    if (level === 'last' || level === 'all') {
      if (!caps) return undefined
      if (level === 'last')
        for (const list of this.lists(w.places.find((p) => p.kind === 'last') ?? w.places[0], k, scope))
          add('', list.length, ' at the lowest level')
    } else
      for (const p of w.places)
        if (!(caps && w.combined && p.kind === 'picture' && level === undefined))
          for (const list of this.lists(p, k, scope, level)) add(p.lead, list.length)
    const deep: typeof totals = []
    if (caps && typeof level !== 'number' && level !== 'last' && !scope?.item) {
      const node = scope && w.full.find(scope.id)
      const n = scope ? (node ? w.full.size(node) : 0) : w.full.total
      if (n > 0 && !totals.some((t) => t.n === n)) deep.push({ lead: '', n, level: ' on all levels' })
      if (!scope && w.atlas.options.focus !== undefined)
        deep.push({ lead: 'Inside ' + w.atlas.name + ', ', n: w.atlas.total, level: ' on all levels' })
    }
    // A picture of a higher level tells the size of the complete model itself.
    if (level === 'all' || w.combined) totals.push(...deep.splice(0))
    if (caps && w.combined && level === undefined)
      for (const list of this.lists(w.places[0], k, scope))
        if (!totals.some((t) => t.n === list.length))
          deep.push({ lead: w.places[0].lead, n: list.length, level: '' })
    if (!totals.length) return undefined
    const who = scope ? scope.short : 'the model'
    const text = (t: (typeof totals)[number]) => {
      const s = who + ' has ' + number(t.n) + ' ' + (t.n === 1 ? one : more) + t.level + '.'
      return t.lead ? t.lead + s : s.replace(/^the/, 'The')
    }
    const good = totals.find((t) => agrees(q, t.n, true))
    if (good) return yes(text(good))
    const open = deep.find((t) => agrees(q, t.n, true))
    if (open) return unsure(text(totals[0]) + ' ' + text(open) + ' Write which one you mean.')
    const last = totals.length === 1 && (totals[0].n === 1) === (q.value === 1)
    return no(totals.slice(0, 3).map(text).join(' '), last ? styled(q, totals[0].n, written) : undefined)
  }

  // The largest and the smallest

  /** The capabilities to compare with, when the sentence does not say it. */
  peers(p: Place, t: Thing): Node[][] {
    const node = this.world.node(p, t)
    if (!node) return []
    if (!node.children.length) return [p.atlas.leaves]
    return [p.atlas.nodes.filter((n) => n.depth === node.depth)]
  }

  /**
   * `The weakest domain is Data`, `Payments costs the most`. `rank` is 2 for the second one, and `some` means
   * `one of the weakest`.
   */
  top(
    list: readonly Named[],
    metrics: readonly Metric[],
    direction: 1 | -1,
    where: { klass?: Klass; scope?: Thing; level?: number; rank?: number; some?: boolean; more?: number },
    replace?: (name: string) => string | undefined,
  ): Judged | undefined {
    const w = this.world
    if (list.some((n) => n.things.length > 1 && !n.exact)) return undefined
    const things = list.map((n) => n.things)
    if (things.some((t) => !t.length))
      return this.named(list.find((n) => !n.things.length)!, () => undefined)
    if (things.some((t) => t.every((x) => x.item))) return undefined
    const one = (m: Metric) =>
      this.across(
        (p) => {
          const sets = where.klass
            ? this.lists(p, where.klass, where.scope, where.level)
            : where.scope
              ? this.lists(p, this.isLeaf(p, things[0][0]) ? 'Kc' : 'Kg', where.scope)
              : this.peers(p, things[0][0])
          return decide(
            sets.map((nodes) => {
              const rows = nodes
                .flatMap((node) => {
                  const v = m.of(p.atlas, node)
                  return v === undefined ? [] : [{ node, v }]
                })
                .sort((a, b) => direction * (b.v - a.v))
              const mine = things.map((ts) => rows.find((r) => ts.some((t) => t.id === r.node.id)))
              if (mine.some((r) => !r)) {
                const out = things.find((ts) => ts.every((t) => t.node && t.node.depth > 1))
                if (where.klass === 'Kd' && out && !where.scope)
                  return no(out[0].short + ' is not a domain.')
                return undefined
              }
              if (rows.length < 2) return unsure('There is nothing to compare with.')
              return this.place(rows, mine as Row[], m, direction, where, replace)
            }),
          )
        },
        (where.klass === 'Kc' && where.level === undefined) || m.id === '~size',
      )
    const all = metrics.flatMap((m) => {
      const j = one(m)
      return j ? [{ j, size: m.id.startsWith('~size') }] : []
    })
    // `The largest domain` can be the one with the most money or with the most capabilities. A reader without the
    // picture does not know which one, so it is only true when both are.
    const good = all.find(({ j }) => j.verdict === 'true')
    const other = good && all.filter((x) => x.size !== good.size)
    if (other?.length && other.every(({ j }) => j.verdict === 'false'))
      return unsure(
        `That depends on what you compare. ${good!.j.because} But ${other[0].j.because} Write what makes it the ${direction > 0 ? 'largest' : 'smallest'}.`,
      )
    return decide(all.map(({ j }) => j))
  }
  isLeaf(p: Place, t: Thing) {
    return !this.world.node(p, t)?.children.length
  }
  private place(
    rows: readonly Row[],
    mine: readonly Row[],
    m: Metric,
    direction: 1 | -1,
    where: { rank?: number; some?: boolean; more?: number },
    replace?: (name: string) => string | undefined,
  ): Judged {
    const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
    const group = rows.some((r) => r.node.children.length > 0)
    const noun = nounOf(m, group || this.world.combined)
    const word = direction > 0 ? 'highest' : 'lowest'
    const text = (r: Row) => textOf(m, r.v)
    const rank = where.rank ?? 1
    const has = (list: readonly Row[], w = word) =>
      names(
        list.map((r) => r.node.short),
        4,
      ) +
      (list.length === 1 ? ' has' : ' have') +
      ' the ' +
      w +
      ' ' +
      noun +
      ': ' +
      // `The highest number of capabilities: 13`
      (m.id.startsWith('~size') ? number(list[0].v) : text(list[0])) +
      '.'
    const own = (r: Row) => r.node.short + ' has ' + text(r) + '.'
    if (where.some) {
      const at = (r: Row) => rows.findIndex((x) => same(x.v, r.v))
      const worst = Math.max(...mine.map(at))
      const says =
        mine.map((r) => own(r).slice(0, -1)).join(', ') +
        ', number ' +
        number(worst + 1) +
        ' of ' +
        number(rows.length) +
        '.'
      if (worst === 0 || (worst < 3 && rows.length >= 6)) return yes(says)
      return worst >= rows.length / 2 ? no(says) : unsure(says)
    }
    const edge = rows[rank - 1]
    if (!edge) return no('There are only ' + number(rows.length) + '.')
    if (mine.length > 1 && rank === 1) {
      // `The two weakest domains are A and B`: they are the first ones, in any order.
      const n = mine.length + (where.more ?? 0)
      const first = rows.slice(0, n)
      const last = first[first.length - 1]
      const tie = rows.filter((r) => same(r.v, last.v))
      const inside = mine.every((r) => direction * (r.v - last.v) > -1e-9)
      const clear = rows[n] === undefined || !same(rows[n].v, last.v)
      const list =
        'The ' +
        number(n) +
        ' ' +
        word +
        ' are ' +
        names(
          first.map((r) => r.node.short + ' (' + text(r) + ')'),
          5,
        ) +
        '.'
      if (inside && clear) return yes(list)
      if (inside)
        return no(
          names(
            tie.map((r) => r.node.short),
            4,
          ) +
            ' have the same ' +
            noun +
            ': ' +
            text(last) +
            '.',
        )
      return no(list)
    }
    const tied = rows.filter((r) => same(r.v, edge.v))
    if (mine.every((r) => same(r.v, edge.v))) {
      const free = tied.length === mine.length + (where.more ?? 0)
      const ranked = rank > 1 ? 'number ' + number(rank) + ' by ' + noun : ''
      if (free) return yes(ranked ? own(mine[0]).slice(0, -1) + ', ' + ranked + '.' : has(tied))
      const others = tied.filter((r) => !mine.includes(r))
      return no(
        names(others.map((r) => r.node.short)) +
          (others.length === 1 ? ' has' : ' have') +
          ' the same ' +
          noun +
          ' as ' +
          names(mine.map((r) => r.node.short)) +
          ': ' +
          text(edge) +
          '.',
      )
    }
    const right = tied.length === 1 && mine.length === 1 ? replace?.(edge.node.short) : undefined
    const first =
      rank > 1
        ? 'Number ' + number(rank) + ' by ' + noun + ' is ' + edge.node.short + ': ' + text(edge) + '.'
        : has(tied)
    return no(first + ' ' + mine.map(own).join(' '), right)
  }

  /** `The lowest maturity is 1.5`. */
  extreme(
    m: Metric,
    direction: 1 | -1,
    q: Quantity,
    unit: UnitWord,
    where: { klass?: Klass; scope?: Thing; level?: number },
    written: string,
  ) {
    return this.across(
      (p) =>
        decide(
          this.lists(p, where.klass ?? 'Kc', where.scope, where.level).map((nodes) => {
            const values = nodes.flatMap((n) => m.of(p.atlas, n) ?? [])
            if (!values.length) return unsure('The data has no ' + m.noun + '.')
            const v =
              direction > 0
                ? values.reduce((a, b) => Math.max(a, b))
                : values.reduce((a, b) => Math.min(a, b))
            const owners = nodes.filter((n) => m.of(p.atlas, n) === v).map((n) => n.short)
            const text =
              'The ' +
              (direction > 0 ? 'highest ' : 'lowest ') +
              nounOf(m, this.world.combined) +
              ' is ' +
              textOf(m, v, q.decimals) +
              ': ' +
              names(owners) +
              '.'
            const c = compare(m, q, v, unit)
            return c === 'yes'
              ? yes(text)
              : c === 'unknown'
                ? unsure(text)
                : no(text, rewrite(m, q, v, written))
          }),
        ),
      (where.klass ?? 'Kc') === 'Kc' && where.level === undefined,
    )
  }

  /** `19 capabilities take half of the money`, `the five largest take 21%`. */
  concentration(n: number, m: Metric, q: Quantity, of: number | undefined, klass: Klass, scope?: Thing) {
    const w = this.world
    if (!m.sum) return unsure('CapViz cannot add up the ' + m.noun + '.')
    return this.across(
      (p) =>
        decide(
          this.lists(p, klass, scope).map((nodes) => {
            if (!Number.isInteger(n) || n < 1 || n > nodes.length) return undefined
            if (of !== undefined && of !== nodes.length) return undefined
            const values = nodes.map((x) => Math.max(0, m.of(p.atlas, x) ?? 0)).sort((a, b) => b - a)
            const all = values.reduce((a, b) => a + b, 0)
            if (!(all > 0)) return unsure('The data has no ' + m.noun + '.')
            const upTo = (k: number) => values.slice(0, k).reduce((a, b) => a + b, 0) / all
            const v = upTo(n)
            const [one, more] = nounOfClass[klass]
            const text =
              (n === 1
                ? 'The largest ' + one + ' has '
                : 'The ' + number(n) + ' largest ' + more + ' have ') +
              percentText(v, q.decimals) +
              ' of the ' +
              m.noun +
              '.'
            if (q.kind === 'fraction' && q.sign === '=') {
              // Half of the money: the least number that reaches it, or a part that rounds to it.
              const least = values.findIndex((_, i) => upTo(i + 1) >= q.value - 1e-9) + 1
              if (least === n || Math.abs(v - q.value) <= 0.01) return yes(text)
              return no(
                text + ' ' + number(least) + ' have ' + percentText(upTo(least)) + '.',
                percentText(v),
              )
            }
            return say(agrees(q, v), text, percentText(v, q.decimals))
          }),
        ),
      klass === 'Kc',
    )
  }

  /** `42% of the spend is where maturity is below 3`. */
  part(m: Metric, q: Quantity, c: Condition, scope?: Thing): Judged | undefined {
    const j = this.partOf(m, q, c, scope)
    if (j?.verdict !== 'false' || !c.near) return j
    const w = this.world
    const near = [...w.places, ...w.others].some((p) => {
      const whole = scope ? w.leaves(p, scope) : p.atlas.leaves
      if (!whole) return false
      const [a, b] = c.near!.map(
        (test) =>
          w.share(
            p,
            m,
            whole.filter((n) => test(p, n)),
            whole,
          ) ?? 0,
      )
      return agrees(q, a) || agrees(q, b) || (Math.min(a, b) < q.value && q.value < Math.max(a, b))
    })
    return near ? unsure(j.because + rounded) : j
  }
  /** `Weak capabilities cost 40 million euro`. */
  amountOf(m: Metric, q: Quantity, unit: UnitWord, c: Condition, written: string): Judged | undefined {
    const w = this.world
    return this.across((p) => {
      const tests = p.atlas.leaves.map((n) => c.test(p, n))
      const v = w.sum(
        p,
        m,
        p.atlas.leaves.filter((_, i) => tests[i]),
      )
      const text = `The capabilities that ${c.says[1]} have ${textOf(m, v, q.decimals)} of ${m.noun} together.`
      const r = compare(m, q, v, unit)
      if (r === 'yes') return yes(text)
      const most =
        v +
        w.sum(
          p,
          m,
          p.atlas.leaves.filter((_, i) => tests[i] === undefined),
        )
      const open = compare(m, q, most, unit) !== 'no' || between(m, q, v, most)
      return r === 'no' && !open ? no(text, rewrite(m, q, v, written)) : unsure(text)
    }, true)
  }
  private partOf(m: Metric, q: Quantity, c: Condition, scope?: Thing) {
    if (!m.sum) return undefined
    const w = this.world
    return this.across((p) => {
      const whole = scope ? w.leaves(p, scope) : p.atlas.leaves
      if (!whole) return undefined
      const tests = whole.map((n) => c.test(p, n))
      const v = w.share(
        p,
        m,
        whole.filter((_, i) => tests[i]),
        whole,
      )
      if (v === undefined) return unsure('The data has no ' + m.noun + '.')
      const text =
        'The capabilities that ' +
        c.says[1] +
        ' have ' +
        percentText(v, q.decimals) +
        ' of the ' +
        m.noun +
        '.'
      if (agrees(q, v)) return yes(text)
      // The ones without a value can belong to it too, so the true number is between these two.
      const dark = whole.filter((_, i) => tests[i] === undefined)
      const most = v + (w.share(p, m, dark, whole) ?? 0)
      const open = q.value > v && (q.value < most || agrees(q, most))
      const more = dark.length
        ? ` ${number(dark.length)} have no value for this, so it can be ${percentText(most)}.`
        : ''
      return open ? unsure(text + more) : no(text, percentText(v, q.decimals))
    }, true)
  }

  // Two capabilities

  /** `Payments costs more than Lending`, `twice as much as`, `1.2 points below`. */
  versus(
    a: Thing,
    b: readonly Thing[],
    m: Metric,
    how: { direction?: 1 | -1; times?: Quantity; by?: Quantity; unit?: UnitWord },
    written: string,
  ): Judged | undefined {
    const w = this.world
    return this.across((p) => {
      const x = w.value(p, m, a)
      const all = b.map((t) => w.value(p, m, t))
      if (x === undefined || all.some((v) => v === undefined)) {
        if ([a, ...b].some((t) => t.node && !w.node(p, t))) return undefined
        return unsure('The data has no ' + m.noun + ' for one of them.')
      }
      const y = (all as number[]).reduce((s, v) => s + v, 0)
      const noun = nounOf(m, this.isGroup(a) || b.some((t) => this.isGroup(t)))
      const text =
        'The ' +
        noun +
        ' of ' +
        a.short +
        ' is ' +
        textOf(m, x) +
        ', and that of ' +
        names(b.map((t) => t.short)) +
        (b.length > 1 ? ' together' : '') +
        ' is ' +
        textOf(m, y) +
        '.'
      if (how.times) {
        if (!(y > 0)) return unsure(text)
        const r = x / y
        const ratio = r.toLocaleString('en-GB', { maximumFractionDigits: 1 })
        return say(
          agrees(how.times, r),
          text + ' That is ' + ratio + ' times as much.',
          how.times.word ? undefined : written.replace(/\d[\d.,]*/, ratio),
        )
      }
      const d = (x - y) * (how.direction ?? 1)
      if (how.by) {
        const c = compare(m, how.by, d, how.unit)
        const more = text + ' The difference is ' + textOf(m, Math.abs(x - y), how.by.decimals) + '.'
        if (c === 'yes') return yes(more)
        return c === 'unknown' ? unsure(more) : no(more, d > 0 ? rewrite(m, how.by, d, written) : undefined)
      }
      return say(d > 1e-9, text)
    })
  }

  // Dependencies

  /** The capabilities that a thing needs, or that need it: directly, as links, and through others. */
  private linked(p: Place, t: Thing, side: 'in' | 'out') {
    const node = this.world.node(p, t)
    if (!node) return undefined
    return p.atlas.memo('answer linked ' + side + ' ' + node.id, () => {
      const own = new Set(node.leaves)
      const next = p.atlas.memo('answer ' + side, () => {
        const map = new Map<Node, Node[]>()
        for (const l of p.atlas.links) {
          const [a, b] = side === 'in' ? [l.to, l.from] : [l.from, l.to]
          const list = map.get(a)
          if (list) list.push(b)
          else map.set(a, [b])
        }
        return map
      })
      // The same rule as the panel of a capability: a link that stands at a group counts one time.
      const direct = new Set(p.atlas.partners(node)[side === 'in' ? 'needs' : 'neededBy'].keys())
      const far = new Set([...direct].flatMap((n) => n.leaves))
      for (const n of far) for (const o of next.get(n) ?? []) if (!own.has(o)) far.add(o)
      return { direct, far }
    })
  }
  /** `Payment processing needs 4 others`, `11 capabilities need it`. */
  /** `Beacon Hub supports 245 capabilities`: the size of an item of a set, such as an owner or a system. */
  sized(t: Thing, label: string, q: Quantity, written: string): Judged | undefined {
    return this.across((p) => {
      const n = this.sizesOf(p, t)?.find((x) => x.id === t.item!.id)?.n
      if (n === undefined) return undefined
      const text = `${label} has ${number(n)} ${n === 1 ? 'capability' : 'capabilities'}.`
      return agrees(q, n, true) ? yes(text) : no(text, n === 1 ? undefined : styled(q, n, written))
    })
  }
  /** `Sofia Rossi owns more capabilities than anyone else`, or than one other owner. */
  holdsMost(t: Thing, label: string, up: boolean, other?: Thing): Judged | undefined {
    return this.across((p) => {
      const all = this.sizesOf(p, t)
      const mine = all?.find((x) => x.id === t.item!.id)
      if (!all || !mine || all.length < 2) return undefined
      const has = (x: { name: string; n: number }) => `${x.name} has ${number(x.n)}`
      if (other) {
        const theirs = other.set?.id === t.set!.id && all.find((x) => x.id === other.item!.id)
        if (!theirs) return undefined
        return say(
          up ? mine.n > theirs.n : mine.n < theirs.n,
          `${has(mine)} capabilities, and ${has(theirs)}.`,
        )
      }
      const rest = all.filter((x) => x !== mine).sort((a, b) => (up ? b.n - a.n : a.n - b.n))
      const [first] = rest
      const end = up ? 'most' : 'fewest'
      if (up ? mine.n > first.n : mine.n < first.n)
        return yes(`${label} has the ${end} capabilities: ${number(mine.n)}. ${has(first)}.`)
      return mine.n === first.n
        ? unsure(`${label} and ${first.name} both have ${number(mine.n)} capabilities, the ${end} of all.`)
        : no(`${first.name} has the ${end} capabilities: ${number(first.n)}. ${has(mine)}.`)
    }, true)
  }
  private sizesOf(p: Place, t: Thing) {
    const items = t.item && t.set && p.atlas.sets.get(t.set.id)?.items
    return items ? items.map((i) => ({ id: i.id, name: i.name, n: i.nodes.length })) : undefined
  }
  needs(t: Thing, label: string, side: 'in' | 'out', amount: Amount, written: string): Judged | undefined {
    if (!this.world.full.written.length) return unsure('The data has no links between capabilities.')
    if (t.item) return undefined
    return this.across((p) => {
      const l = this.linked(p, t, side)
      if (!l) return undefined
      const n = l.direct.size
      const text = (count: number, how = '') =>
        side === 'in'
          ? label +
            ' needs ' +
            number(count) +
            (count === 1 ? ' other capability' : ' other capabilities') +
            how +
            '.'
          : number(count) +
            (count === 1 ? ' other capability needs ' : ' other capabilities need ') +
            label +
            how +
            '.'
      const more = l.far.size > n ? ' ' + text(l.far.size, ', directly or through others') : ''
      if (amount.kind === 'no') return n ? no(text(n)) : yes(text(0))
      if (amount.kind !== 'number') return undefined
      const q = amount.q!
      if (agrees(q, n, true)) return yes(text(n))
      if (agrees(q, l.far.size, true))
        return unsure(text(n, ' directly') + more + ' Write which one you mean.')
      return no(
        text(n) + more,
        (n === 1) === (q.value === 1) && !this.isGroup(t) && l.far.size === n
          ? styled(q, n, written)
          : undefined,
      )
    })
  }
  /** `Payments needs Core data`. */
  needsOne(a: Thing, b: Thing, negative = false): Judged | undefined {
    if (!this.world.full.written.length) return unsure('The data has no links between capabilities.')
    if (a.item || b.item) return undefined
    return this.across((p) => {
      const l = this.linked(p, a, 'in')
      const other = this.world.leaves(p, b)
      if (!l || !other) return undefined
      const direct = other.some((n) => l.direct.has(n)),
        far = other.some((n) => l.far.has(n))
      const how = direct ? ' needs ' : far ? ' needs, through others, ' : ' does not need '
      const text = a.short + how + b.short + '.'
      return far && !direct ? unsure(text) : say(direct !== negative, text)
    })
  }

  /** `Payroll has a high risk`. Only a capability of the last level has such a value: a group has a mix. */
  category(kind: { measure: Measure; value: string; label: string }): Condition {
    const { measure, label } = kind
    const words = small(measure.label) + ' ' + label
    return {
      says: ['has the ' + words, 'have the ' + words],
      test: (p, node) => {
        if (node.children.length || this.world.full.find(node.id)?.children.length) return undefined
        const v = p.atlas.value(measure, node)
        return v === undefined ? undefined : String(v).toLowerCase() === kind.value.toLowerCase()
      },
    }
  }
  /** `Payments was last assessed in September 2024`. The date in a sentence can have no day, or only a year. */
  dated(t: Thing, label: string, measure: Measure, date: string): Judged | undefined {
    const node = this.world.full.find(t.id)
    if (!node || t.item) return undefined
    const v = node.children.length ? undefined : this.world.full.value(measure, node)
    if (typeof v !== 'string') return unsure('The data has no date for ' + label + '.')
    const text = 'The ' + small(measure.label) + ' of ' + label + ' is from ' + dateText(v) + '.'
    return v.length < date.length && date.startsWith(v) ? unsure(text) : say(v.startsWith(date), text)
  }
  /** `Fraud prevention is in Risk and compliance`. */
  within(t: Thing, label: string, other: Thing, negative: boolean): Judged | undefined {
    const { full } = this.world
    const node = t.node && full.find(t.id)
    const own = other.item
      ? full.sets.get(other.set!.id)?.items.find((i) => i.id === other.item!.id)?.nodes
      : full.find(other.id)?.leaves
    if (!node || !own || t.id === other.id) return undefined
    const n = node.leaves.filter((l) => own.includes(l)).length
    if (n && n < node.leaves.length)
      return unsure('Only a part of ' + label + ' is in ' + other.short + '.')
    const home = node.parent ? ' It is in ' + node.parent.short + '.' : ''
    return say(!!n !== negative, label + (n ? ' is in ' : ' is not in ') + other.short + '.' + home)
  }
  /** `The model has 164 links`. */
  links(q: Quantity, written: string): Judged {
    const { full } = this.world
    if (!full.written.length) return unsure('The data has no links between capabilities.')
    // A link of a domain goes to each capability in it, so a reader can count the rows of the file or the arrows.
    const rows = full.input.links?.length ?? 0
    const n = rows && !agrees(q, full.written.length, true) ? rows : full.written.length
    return say(
      agrees(q, n, true),
      'The model has ' + number(n) + (n === 1 ? ' link.' : ' links.'),
      styled(q, n, written),
    )
  }

  /** The two sides of a target. */
  target(d: 'below' | 'above' | 'at'): Condition[] {
    const { gap } = this.world
    if (!gap) return []
    const of = (test: (v: number) => boolean) => (p: Place, n: Node) => {
      const v = gap.of(p.atlas, n)
      return v === undefined ? undefined : test(v)
    }
    const e = 1e-9
    if (d === 'below')
      return [{ says: ['is below its target', 'are below their target'], test: of((v) => v > e) }]
    if (d === 'above')
      return [{ says: ['is above its target', 'are above their target'], test: of((v) => v < -e) }]
    return [
      {
        says: ['is at its target or above it', 'are at their target or above it'],
        test: of((v) => v <= e),
      },
      { says: ['is at its target', 'are at their target'], test: of((v) => Math.abs(v) <= e) },
    ]
  }
  /** A condition on one thing: `Payments is below its target`. */
  holds(t: Thing, label: string, conditions: readonly Condition[], negative = false, extra?: Metric) {
    return decide(
      conditions.map((c) =>
        this.across((p) => {
          const node = this.world.node(p, t)
          if (!node) return undefined
          const r = c.test(p, node)
          if (r === undefined) return unsure('The data does not have all values for ' + label + '.')
          const v = extra?.of(p.atlas, node)
          const detail =
            v === undefined
              ? ''
              : ' The ' +
                nounOf(extra!, this.isGroup(t)) +
                ' of ' +
                label +
                ' is ' +
                textOf(extra!, v) +
                '.'
          return say(r !== negative, label + (r ? ' ' + c.says[0] : ' ' + denied(c.says[0])) + '.' + detail)
        }),
      ),
    )
  }
}
interface Row {
  node: Node
  v: number
}
/** Is the number of a sentence more than one amount and less than another one? */
const between = (m: Metric, q: Quantity, low: number, high: number) => {
  const value = q.scale > 1 ? q.value / (m.unit.scale || 1) : q.value
  return low < value && value < high
}
/** A count in the style of the sentence. */
function styled(q: Quantity, n: number, written: string) {
  if (q.word || q.sign !== '=') return number(n)
  return written.replace(/\d[\d.,\u00a0\u202f]*\d|\d/, number(n))
}

/** Make a claim from a judgement. */
export function claimOf(text: string, at: readonly [number, number], j: Judged | undefined): Claim {
  const [from, to] = at
  const { verdict, because, instead } =
    j ?? unsure('CapViz cannot check this with the data of this picture.')
  return {
    text: text.slice(from, to),
    at: [from, to],
    verdict,
    because,
    ...(verdict === 'false' && instead && instead !== text.slice(from, to) && { instead }),
  }
}
