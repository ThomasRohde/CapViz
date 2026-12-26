import { takenFromGroup } from '../model/count.js'
import type { Node } from '../model/types.js'
import { Data } from '../views/view.js'
import { claimOf, decide, denied } from './check-claims.js'
import type { Amount, Condition, Judge, Judged, Klass } from './check-claims.js'
import type { Symbol } from './check-grammar.js'
import { sole } from './check-names.js'
import type { Named, Thing } from './check-names.js'
import { agrees } from './check-words.js'
import type { Quantity } from './check-words.js'
import { compare, nounOf, textOf } from './check-world.js'
import type { Metric, Place, UnitWord, World } from './check-world.js'
import { wordsOf } from './ask-things.js'
import { columnOf } from './filter-columns.js'
import { bandNamed, limit } from './filter-words.js'
import { number } from './say.js'
import type { Claim } from './types.js'

// The patterns. Each one reads a complete part of a sentence, from its first symbol to its last one. What no pattern
// can read stays open: CapViz does not guess.

const E = 'E\\d+'
const N = 'N\\d+'
const P = 'P\\d+'
const M = '(?:M\\d+|T\\d+|G\\d+|score)'
const T = 'T\\d+'
/** `Weak`, `important` or `low`. */
const A = 'A\\d+'
const K = '(?:Kc|Kg|Kd|Ka|Ko)'
const list = `${E}(?:(?: , and| and| ,) ${E})*`
const S = `(?:${K} )?${list}(?: ${K})?`
/** The subject of a sentence, or a word such as `it`. */
const s = `(?<s>${S}|it)`
const amount = `(?:(?<n>${N})(?: of(?: all)?(?: its)? (?<n2>${N}))?|(?<nearly>nearly)(?: of)?|(?<notall>notall)(?: of)?|(?<all>all|each)(?: of)?(?: (?<n3>${N}))?|(?<no>no)|(?<most>mostof|most)|(?<p>${P})(?: of(?: all)?)?)`
/** `at 2.5`, `with a maturity of 2.5`, after a superlative. */
const tail = `(?: ,| :|)(?: at| with| of| be)+(?: its)?(?: mean| total)?(?: (?<tm>${M}))?(?: of| be| at)?(?: only)? (?<q>${N}|${P})(?: pt)?(?: of (?<tm2>${M}|total))?`
const more = `(?: and (?<more>${N})(?: more| Ko| other)?)?`

class Match {
  constructor(
    readonly found: RegExpExecArray,
    private readonly symbols: readonly Symbol[],
    private readonly index: ReadonlyMap<number, number>,
    private readonly shift: number,
  ) {}
  has(name: string) {
    return this.found.groups?.[name] !== undefined
  }
  text(name: string) {
    return this.found.groups?.[name]
  }
  /** The symbols of a group of the pattern. */
  all(name: string): Symbol[] {
    const at = this.found.indices?.groups?.[name]
    if (!at) return []
    const out: Symbol[] = []
    for (const [offset, i] of this.index)
      if (offset >= at[0] + this.shift && offset < at[1] + this.shift) out.push(this.symbols[i])
    return out
  }
  one(name: string): Symbol | undefined {
    return this.all(name)[0]
  }
  names(name: string): Named[] {
    return this.all(name).flatMap((x) => x.name ?? [])
  }
  /** The kind of capability in a group, such as `domain` in `the domain Payments`. */
  klass(name: string): Klass | undefined {
    return this.all(name).find((x) => x.sign.startsWith('K'))?.sign as Klass | undefined
  }
}

type Handler = (m: Match) => Claim[] | undefined
const ends = new Set([',', ';', ':', '(', ')', 'and', 'but', 'brk', 'or'])

export interface Reading {
  claims: Claim[]
  /** The part of the sentence that has a meaning for CapViz, from 0 to 1. */
  read: number
}

export class Reader {
  private subject: readonly Named[] | undefined
  /** True when a part without a meaning stands before this one. Then nobody knows what the subject is. */
  private lost = false
  /** False when the subject comes from a part that CapViz could not read. */
  private sure = true
  /** True when the last part counted something. The next part can then say more about what it counted. */
  private counting = false
  /** The measure of the part before this one: `the lowest maturity (1.5)`. */
  private about: Metric | undefined
  /** True after `The model has 8 domains`. Then `and 24 groups` is about the model too. */
  private sized = false
  /** The dates that a pattern has read. */
  private readonly dates = new Set<Symbol>()
  /** True when the part is a complete sentence. */
  private whole = false
  private readonly line: string
  private readonly offsets: number[] = []
  private readonly index = new Map<number, number>()
  private readonly patterns: [RegExp, Handler][]

  constructor(
    private readonly text: string,
    private readonly symbols: readonly Symbol[],
    private readonly judge: Judge,
  ) {
    let at = 0
    symbols.forEach((x, i) => {
      this.offsets.push(at)
      this.index.set(at, i)
      at += x.sign.length + 1
    })
    this.line = symbols.map((x) => x.sign).join(' ')
    const rows: [string, Handler][] = this.rows()
    this.patterns = rows.map(([source, handler]) => [compiled(source), handler])
  }

  private slice(a: number, b: number) {
    return this.line.slice(this.offsets[a], this.offsets[b - 1] + this.symbols[b - 1].sign.length)
  }
  private at(a: Symbol, b = a): [number, number] {
    return [a.from, b.to]
  }
  /** The word of a thing that a model has many of, straight after a number. */
  private get counted(): RegExp {
    const { full } = this.judge.world
    return full.memo('words of things', () => {
      const own = [...full.sets.values()].map(wordsOf).join('|')
      return new RegExp(`^ (?:capabilit(?:y|ies)|domains?|groups?${own && '|' + own})\\b`, 'i')
    })
  }
  private written(at: readonly [number, number]) {
    return this.text.slice(at[0], at[1])
  }
  private claim(at: readonly [number, number], j: Judged | undefined) {
    return claimOf(this.text, at, j)
  }

  /** Read each sentence, the longest part first. */
  read(): Reading {
    const { symbols } = this
    const claims: Claim[] = []
    let known = 0
    for (let from = 0; from < symbols.length; ) {
      let to = from
      while (to < symbols.length && symbols[to].sign !== '.' && symbols[to].sign !== '?') to++
      if (to > from) {
        const r = this.sentence(from, to, symbols[to]?.sign === '?')
        claims.push(...r.claims)
        known += r.known
      }
      from = to + 1
    }
    return { claims, read: symbols.length ? known / symbols.length : 0 }
  }

  private sentence(from: number, to: number, question: boolean) {
    const { symbols } = this
    const claims: Claim[] = []
    let known = 0
    const open: [number, number][] = []
    let i = from
    this.sized = false
    this.about = undefined
    // A name without a verb before `and` can be the first half of a name that the model does not have.
    let half = false
    let last: { from: number; counting: boolean } | undefined
    let joint = ''
    // The names of a list whose end nobody has read: `A, B and C are in 5 products`.
    let names: [number, number] | undefined
    const bare = (a: number, b: number) =>
      symbols.slice(a, b).every((x) => x.name || /^(?:K|and$|,$)/.test(x.sign))
    while (i < to) {
      if (ends.has(symbols[i].sign)) {
        if (!['and', ',', 'or'].includes(symbols[i].sign)) half = false
        joint += symbols[i].sign + ' '
        i++
        continue
      }
      const stops: number[] = []
      for (let k = i + 1; k <= to; k++)
        if (k === to || ends.has(symbols[k].sign) || symbols[k].sign === 'with' || this.second(k))
          stops.push(k)
      let done = false
      for (const stop of stops.slice(0, 14).reverse()) {
        this.counting = false
        // `8 of the 27 groups with the most money`: the words after `with` say which groups.
        if (symbols[stop]?.sign === 'with' && /^(?:K|link)/.test(symbols[stop - 1].sign)) continue
        const loose =
          !this.sure &&
          !symbols.slice(i, stop).some((x) => x.name) &&
          !/^(?:it|its|that)$/.test(symbols[i].sign) &&
          !/[:(]/.test(joint)
        const read = this.part(i, stop, i === from && stop === to)
        if (!read) continue
        // `Payments feels it most, with 3 capabilities`: only the words before it say what the 3 counts.
        const made = loose
          ? read.map((c) => this.open(c, 'CapViz cannot read the words before this part.'))
          : read
        // `X grows fast with a maturity of 2`: the first half can change what the second half says.
        const cut = open.length > 0 && open[open.length - 1][1] === i && !joint
        const listed = bare(i, stop)
        // `Five capabilities take 21%: A, B and C` says that these are the five.
        if (listed && !made.length && /[:(]/.test(joint) && claims.length) open.push([i, stop])
        const cutList = names && symbols[i].name && /^(?:, )?(?:and )?$/.test(joint)
        if (cutList) open.push(names!)
        names = listed && !made.length ? [i, stop] : undefined
        const doubt = cut || cutList || (half && symbols[i].name && /and|or/.test(joint))
        last = { from: claims.length, counting: this.counting }
        claims.push(
          ...(doubt
            ? made.map((c) =>
                this.open(
                  c,
                  cut
                    ? 'CapViz cannot read the complete sentence.'
                    : 'CapViz does not know all names in this part.',
                ),
              )
            : made),
        )
        known += stop - i
        i = stop
        done = true
        half = false
        this.lost = this.counting
        if (this.counting) this.subject = undefined
        else if (symbols[stop - 1].name || made.length) this.sure = true
        break
      }
      if (done) {
        joint = ''
        continue
      }
      const stop = stops[0]
      open.push([i, stop])
      // `14 capabilities have a gap and no programme`: the second half changes what the number counts.
      if (last && (/or/.test(joint) || (last.counting && /and|but/.test(joint) && !joint.includes('brk'))))
        for (let k = last.from; k < claims.length; k++)
          claims[k] = this.open(claims[k], 'CapViz cannot read the complete sentence.')
      last = undefined
      joint = ''
      half = symbols.slice(i, stop).every((x) => /^(?:W|E|K)/.test(x.sign))
      // `The most open one is Payments: importance 5` tells about Payments. So does `Payments grows fast. It costs 5`.
      const clear = (x: Symbol | undefined) =>
        !!x?.name && /^\p{Lu}/u.test(this.text.slice(x.from)) && x.name.things.length > 0
      const named = symbols.slice(i, stop).filter((x) => x.name)
      const near =
        clear(symbols[stop - 1]) && [':', '('].includes(symbols[stop]?.sign) ? symbols[stop - 1] : undefined
      const own =
        near ??
        (named.length === 1 && clear(named[0]) && (clear(symbols[i]) || (stop < to && named[0].name!.exact))
          ? named[0]
          : undefined)
      this.subject = own && [own.name!]
      this.lost = !own
      this.sure = false
      this.about = undefined
      i = stop
    }
    if (question) return { claims: [], known }
    const signs = symbols.slice(from, to).map((x) => x.sign)
    const time = symbols.slice(from, to).find((x) => /^D\d/.test(x.sign) && !this.dates.has(x))
    const cond = open.some(([a, b]) => symbols.slice(a, b).some((x) => x.sign === 'cond'))
    const why = time
      ? 'CapViz has only the data of this model, and cannot check ' + this.written(this.at(time)) + '.'
      : cond || signs.includes('cond')
        ? 'CapViz cannot check a sentence with a condition such as this one.'
        : undefined
    const found = why ? claims.map((c) => this.open(c, why)) : claims
    for (const [a, b] of open) found.push(...this.rest(a, b, from, claims.length > 0))
    return { claims: found.sort((a, b) => a.at[0] - b.at[0]), known }
  }
  private open(c: Claim, because: string): Claim {
    return { text: c.text, at: c.at, verdict: 'unknown', because }
  }
  /** `28% of the spend for 17% of the importance`: a second number with its own meaning. */
  private second(k: number) {
    const { sign } = this.symbols[k],
      next = this.symbols[k + 1]?.sign ?? ''
    // `Payments costs 5 million at a maturity of 2`
    return (sign === 'for' && /^P/.test(next)) || (sign === 'at' && /^M/.test(next))
  }

  /** What no pattern could read. A number or a comparison there is a claim, and CapViz cannot tell if it is true. */
  private rest(a: number, b: number, start: number, said: boolean): Claim[] {
    const part = this.symbols.slice(a, b)
    const amounts = part.filter((x) => /^[NPX]\d/.test(x.sign))
    if (amounts.length)
      return amounts.map((x) => {
        const at = x.quantity!.at
        // `Maturity is 9 in Pricing` is false, also when nobody knows what `Pricing` is.
        const own = part.slice(0, part.indexOf(x))
        while (/^(?:be|at|of|:|mean)$/.test(own.at(-1)?.sign ?? '')) own.pop()
        const metric = own.at(-1)?.metric
        // `The mean maturity of the 12 owners` counts the owners.
        const counts = this.counted.test(this.text.slice(at[1]))
        const off = metric && !counts && !x.unit?.points && offScale(this.judge.world, metric, x.quantity!)
        if (off) return this.claim(at, { verdict: 'false', because: off })
        return this.claim(at, {
          verdict: 'unknown',
          because: this.known(x)
            ? 'CapViz cannot read what this part says about ' + this.written(at) + '.'
            : 'CapViz does not find ' + this.written(at) + ' in the data of this picture.',
        })
      })
    const advice =
      part.some((x) => x.sign === 'mod') || orders.has(this.written(this.at(part[0])).toLowerCase())
    const lead = this.symbols[a - 1]?.sign
    const strong = part.some((x) => /^(?:[ZCRD]\d|most|least|mostof|all|only|no$|cond)/.test(x.sign))
    const about = part.some((x) => /^[EMTGU]\d/.test(x.sign))
    if (!strong && advice) return []
    // `In short, ...` and `Key message: ...` say nothing about the data.
    const verb = part.some((x) => /^(?:be|have|take|need|support|goto|go|reach)$/.test(x.sign))
    if (
      !strong &&
      !about &&
      !(verb && said) &&
      (!said || a === start || ![',', 'and', 'but', 'brk'].includes(lead ?? ''))
    )
      return []
    const at = this.at(part[0], part[part.length - 1])
    return [
      this.claim(at, {
        verdict: 'unknown',
        because: 'CapViz cannot check “' + this.written(at) + '” with the data of this picture.',
      }),
    ]
  }
  /** True when a number is somewhere in the data of the model as a total or as a value of the subject. */
  private known(x: Symbol) {
    const { world } = this.judge
    const q = x.quantity!
    const things = this.subject?.flatMap((n) => n.things) ?? []
    return world.places.some((p) => {
      if (this.judge.meaning(p, undefined, q, x.unit ?? {}, [])) return true
      if (things.some((t) => this.judge.meaning(p, t, q, x.unit ?? {}, []))) return true
      return [p.atlas.leaves.length, p.atlas.domains.length, p.atlas.groups.length].some((n) =>
        agrees(q, n, true),
      )
    })
  }

  /** Read one part with the first pattern that fits. */
  private part(a: number, b: number, whole: boolean): Claim[] | undefined {
    const text = this.slice(a, b)
    this.whole = whole
    if (/\b[W?]\d*\b/.test(text)) return undefined
    for (const [pattern, handler] of this.patterns) {
      const found = pattern.exec(text)
      if (!found) continue
      const made = handler(new Match(found, this.symbols, this.index, this.offsets[a]))
      if (made) return made
    }
    return undefined
  }

  // The things and the measures of a match

  /** The capabilities that a part is about. Without a name, it is the subject of the part before it. */
  private who(m: Match, group = 's'): { list: readonly Named[]; said: boolean } | undefined {
    const text = m.text(group)
    if (text && text !== 'it') {
      const named = m.names(group)
      const k = m.klass(group)
      const list = k && named.length === 1 ? [this.narrow(named[0], k)] : named
      if (group === 's') this.subject = list
      return { list, said: true }
    }
    if (this.subject) return { list: this.subject, said: text === 'it' }
    return undefined
  }
  /** `The Technology domain` is a domain, also when a group has this short name. */
  private narrow(n: Named, k: Klass): Named {
    const fits = (t: Thing) =>
      t.node &&
      (k === 'Kd'
        ? t.node.depth === 1
        : k === 'Kg'
          ? t.node.depth > 1 && t.node.children.length > 0
          : k === 'Ka'
            ? t.node.children.length > 0
            : true)
    const list = [...n.things, ...n.maybe].filter(fits)
    if (!list.length || n.things.some(fits)) {
      const own = n.things.filter(fits)
      return own.length ? { ...n, things: own } : n
    }
    const top = Math.min(...list.map((t) => t.node!.depth))
    const best = list.filter((t) => t.node!.depth === top)
    return {
      ...n,
      things: best.length === 1 ? best : [],
      maybe: list.filter((t) => !best.includes(t) || best.length > 1),
    }
  }
  /** The metric of a symbol. `undefined` means that the sentence has none, and `null` that the model has none. */
  private metric(x: Symbol | undefined): Metric | null | undefined {
    if (!x) return undefined
    // Beside people, process and data, a score is not the maturity.
    if (x.sign === 'score')
      return this.judge.world.shown.some((m) => m.role === 'aspect')
        ? null
        : (this.judge.world.implied[0] ?? null)
    if (x.sign === 'total') return this.judge.world.money ?? null
    return x.metric ?? null
  }
  /** The measures that a bare number can be about. */
  private guess(q: Quantity, unit: UnitWord): Metric[] {
    const { world } = this.judge
    if (q.currency || q.scale > 1) return world.money ? [world.money] : []
    if (unit.hours !== undefined) return world.metrics.filter((m) => /hour/i.test(m.unit.text))
    if (q.kind === 'percent')
      return [...new Set([...world.implied, ...world.metrics])].filter((m) => m.unit.text === '%')
    return world.implied
  }
  private none(at: readonly [number, number], what: string): Claim[] {
    return [this.claim(at, { verdict: 'unknown', because: 'The data has no ' + what + '.' })]
  }

  /** A number as the value of a subject, or of the complete model. */
  private value(
    m: Match,
    x: Symbol,
    metric: Metric | null | undefined,
    o: { mean?: boolean; group?: string; negate?: boolean; model?: boolean; money?: boolean } = {},
  ): Claim[] | undefined {
    const { judge } = this
    const { world } = judge
    const q = x.quantity!,
      unit = x.unit ?? {}
    const at = q.at
    if (metric === null) return this.none(at, 'measure for this')
    const off = metric && !o.negate && !unit.points && offScale(world, metric, q)
    if (off) return [this.claim(at, { verdict: 'false', because: off })]
    // `A and B cost 5 and 6 million`: a number for each name.
    const next = this.symbols.indexOf(x) + 1
    const row = this.symbols[next]?.sign === 'and' && /^[NP]\d/.test(this.symbols[next + 1]?.sign ?? '')
    if (row && m.names(o.group ?? 's').length > 1) return undefined
    const bare = metric === undefined && !m.has('s') && !m.has('v')
    if (bare && this.about && compare(this.about, q, q.digits, unit) !== 'unit') metric = this.about
    const loose = metric === undefined
    let metrics = metric ? [metric] : o.money && world.money ? [world.money] : this.guess(q, unit)
    if (o.negate) metrics = metrics.map(negated)
    if (!metrics.length) return undefined
    const who = o.model ? undefined : this.who(m, o.group)
    if (!who && this.lost) return undefined
    // Without the name of a measure, a wrong number can be about something that CapViz did not think of.
    const guess =
      loose &&
      !o.money &&
      (metrics.length > 1 ||
        bare ||
        (!this.sure && !m.has('s')) ||
        !!unit.points ||
        q.kind === 'percent' ||
        (q.scale === 1 && !inside(metrics[0], q.digits)))
    const written = this.written(q.at)
    const options: (Judged | undefined)[] = []
    if (who)
      for (const one of metrics) {
        if (o.mean && one.sum) return undefined
        if (who.list.length > 1 && !m.has('each'))
          options.push(judge.together(who.list, one, q, unit, written))
        if (!m.has('sum'))
          options.push(
            judge.each(who.list, (t, label) => judge.value(t, label, one, q, unit, written, guess)),
          )
      }
    // `The mean gap is 1.1` can be about the model, also after a sentence about one part of it.
    if (!who || (!who.said && m.text('s') === undefined && !m.has('own') && metric))
      for (const one of metrics) options.push(judge.total(one, q, unit, written, !!o.mean, guess))
    const j = decide(options)
    if (metric && !o.negate) this.about = metric
    return j ? [this.claim(at, j)] : undefined
  }

  private share(
    m: Match,
    x: Symbol,
    metric: Metric | null | undefined,
    within?: readonly Named[],
  ): Claim[] | undefined {
    const { judge } = this
    const q = x.quantity ?? half
    const at = x.quantity ? q.at : this.at(x)
    if (metric === null) return this.none(at, 'measure for this')
    const one = metric ?? judge.world.money
    if (!one) return this.none(at, 'amount to share out')
    const who = this.who(m)
    if (!who) return undefined
    if (one.unit.text === '%' && !one.sum) return undefined
    const whole = within?.length === 1 ? sole(within[0]) : undefined
    if (within?.length && !whole) return undefined
    const of = (whole: Thing | undefined) =>
      who.list.length > 1
        ? who.list.every(sole)
          ? judge.share(
              who.list.map((n) => sole(n)!),
              who.list.map((n) => sole(n)!.short).join(' and '),
              one,
              q,
              whole,
            )
          : undefined
        : judge.named(who.list[0], (t, label) => judge.share([t], label, one, q, whole))
    this.about = one.sum ? one : undefined
    let j = of(whole)
    // `The technology budget` can be that of the domain or that of a group in it.
    if (j?.verdict === 'false') {
      const other = within?.[0]?.maybe.map(of).find((o) => o?.verdict === 'true')
      if (other) j = { verdict: 'unknown', because: j.because + ' ' + other.because }
    }
    return [this.claim(at, x.quantity ? j : j && { verdict: j.verdict, because: j.because })]
  }

  // Conditions

  /** The tests that `are below maturity 2` or `need Payments` can mean. */
  private conditions(m: Match, group: string): Condition[] | undefined {
    const part = m.all(group)
    return part.length ? (this.condition(part) ?? this.both(part)) : undefined
  }
  /** `have a maturity below 3 and an importance of 4 or more`: a capability must have both. */
  private both(part: readonly Symbol[]): Condition[] | undefined {
    const pieces: Symbol[][] = [[]]
    for (const x of part)
      if (x.sign === 'and' || x.sign === ',') {
        if (pieces[pieces.length - 1].length) pieces.push([])
      } else pieces[pieces.length - 1].push(x)
    if (pieces.length < 2 || pieces.length > 3) return undefined
    const verb = /^(?:be|have|with)$/
    const lead = pieces[0].find((x) => verb.test(x.sign))
    let all: Condition[] | undefined
    for (const piece of pieces) {
      if (!piece.some((x) => /^[MTGQU]\d/.test(x.sign))) return undefined
      const own = piece.some((x) => verb.test(x.sign)) || !lead ? piece : [lead, ...piece]
      const list = this.condition(own)
      if (!list?.length) return undefined
      const one = (a: Condition, b: Condition): Condition => ({
        says: [0, 1].map(
          (i) => a.says[i] + ' and ' + b.says[i].replace(a.says[i].split(' ')[0] + ' ', ''),
        ) as [string, string],
        test: (p, n) => {
          const x = a.test(p, n),
            y = b.test(p, n)
          return x === false || y === false ? false : x === undefined || y === undefined ? undefined : true
        },
      })
      all = all ? all.flatMap((a) => list.map((b) => one(a, b))) : list
    }
    return all
  }
  private condition(part: readonly Symbol[]): Condition[] | undefined {
    const { judge } = this
    const { world } = judge
    const text = part.map((x) => x.sign).join(' ')
    const pick = (source: string) => {
      const found = compiled(source).exec(text)
      if (!found) return undefined
      const index = new Map<number, number>()
      let at = 0
      part.forEach((x, i) => {
        index.set(at, i)
        at += x.sign.length + 1
      })
      return new Match(found, part, index, 0)
    }
    const flip = (list: Condition[], not: boolean): Condition[] =>
      not
        ? list.map((c) => ({
            says: [denied(c.says[0]), denied(c.says[1])],
            test: (p: Place, n: Node) => {
              const r = c.test(p, n)
              return r === undefined ? undefined : !r
            },
            near: undefined,
          }))
        : list
    const lead = '(?:that )?(?:be |have |with )?(?<not>not )?'
    const plain = pick(`${lead}(?<a>${A})(?: (?<m>${M}))?`)
    if (plain) {
      const own = this.adjective(plain.one('a')!, plain.has('m') ? this.metric(plain.one('m')) : undefined)
      return own && flip([own], plain.has('not'))
    }
    const kind = pick(`${lead}(?:at )?(?<c>Q\\d+)`)
    if (kind) return flip([judge.category(kind.one('c')!.kind!)], kind.has('not'))
    let f = pick(`${lead}(?:at |on )?(?<d>below|above|at|on|reach|lag|beat) (?:its |the )?${T}`)
    if (f) {
      const d = f.text('d')!
      const side = d === 'below' || d === 'lag' ? 'below' : d === 'above' || d === 'beat' ? 'above' : 'at'
      const list = judge.target(side)
      return list.length ? flip(list, f.has('not')) : undefined
    }
    const numeric = (metric: Metric, q: Quantity, unit: UnitWord): Condition => {
      const words = conditionText(metric, q, unit)
      const test = (rough: Quantity) => (p: Place, n: Node) => {
        const v = metric.of(p.atlas, n)
        if (v === undefined) return undefined
        const limit = Math.abs(v - q.digits) < 1e-9 ? q : rough
        const c = compare(metric, limit, v, unit)
        return c === 'yes' ? true : c === 'no' ? false : undefined
      }
      // A view can round its limit: `below 2.9` for 2.94.
      const step = 0.5 * 10 ** -Math.max(1, q.decimals)
      const shifted = (by: number) => test({ ...q, value: q.value + by * q.scale, digits: q.digits + by })
      const near: Condition['near'] =
        /[<>]/.test(q.sign) && q.kind === 'number'
          ? [shifted(-step * 0.999), shifted(step * 0.999)]
          : undefined
      const a = /^[aeiou]/i.test(words) ? 'an ' : 'a '
      return { says: ['has ' + a + words, 'have ' + a + words], test: test(q), near }
    }
    // A gap of some points: `more than one point below target`.
    f =
      pick(`${lead}(?<n>${N})(?: pt)? (?:below|from) (?:its )?${T}`) ??
      pick(`${lead}(?:its )?G\\d+ (?:of |be )?(?<n>${N})(?: pt)?`)
    if (f) {
      const x = f.one('n')!
      return world.gap && flip([numeric(world.gap, x.quantity!, x.unit ?? {})], f.has('not'))
    }
    f = pick(`${lead}(?<no>no )?G\\d+`)
    if (f && world.gap) return flip(judge.target('below'), f.has('not') !== f.has('no'))
    f =
      pick(
        `${lead}(?:at |in )?(?<d>below|above) (?:its )?(?:mean )?(?<m>${M})(?: of| be)? (?<n>${N}|${P})(?: pt)?`,
      ) ??
      pick(
        `${lead}(?:at |on |in )?(?:its )?(?:mean )?(?:(?<m>${M}) )?(?:of |be |at |score )?(?<n>${N}|${P})(?: pt)?(?: (?:of|in|on) (?<m2>${M}))?`,
      )
    if (f) {
      const x = f.one('n')!
      const metric = this.metric(f.one('m') ?? f.one('m2'))
      if (metric === null) return undefined
      let q = x.quantity!
      const unit = x.unit ?? {}
      const d = f.text('d')
      if (d) {
        // `Below their target of 4` is not `with a target below 4`.
        if (metric?.role === 'target') return undefined
        if (q.sign !== '=') return undefined
        q = { ...q, sign: d === 'below' ? '<' : '>' }
      }
      const guesses = metric ? [metric] : this.guess(q, unit)
      // `Have 5` or `are 3` without a measure can mean anything.
      if (
        !metric &&
        (guesses.length !== 1 || !inside(guesses[0], q.digits) || /^(?:that )?have/.test(text))
      )
        return undefined
      return flip([numeric(guesses[0], q, unit)], f.has('not'))
    }
    f = pick(`(?:that )?(?:have|with|be at|at) (?<z>Z\\d+)(?: mean)? (?<m>${M})`)
    if (f) {
      const metric = this.metric(f.one('m'))
      const z = f.one('z')!
      if (!metric) return undefined
      const best = (p: Place) =>
        p.atlas.memo('answer edge ' + metric.id + z.direction, () => {
          const values = p.atlas.leaves.flatMap((l) => metric.of(p.atlas, l) ?? [])
          return {
            v: values.length
              ? values.reduce((a, b) => (z.direction! > 0 ? Math.max(a, b) : Math.min(a, b)))
              : NaN,
          }
        }).v
      const words = 'the ' + (z.direction! > 0 ? 'highest ' : 'lowest ') + metric.noun
      return [
        {
          says: ['has ' + words, 'have ' + words],
          test: (p, n) => {
            const v = metric.of(p.atlas, n)
            return v === undefined ? undefined : v === best(p)
          },
        },
      ]
    }
    f = pick(`(?:that )?(?<side>need|support) (?<e>${E}|it)`)
    if (f) {
      const named = f.text('e') === 'it' ? this.subject?.[0] : f.names('e')[0]
      const t = sole(named)
      if (!t?.node) return undefined
      // The number of capabilities that need one thing has its own judge, which knows the links.
      const out = f.text('side') === 'need'
      return [
        {
          says: out
            ? ['needs ' + t.short, 'need ' + t.short]
            : ['is needed by ' + t.short, 'are needed by ' + t.short],
          test: (p, n) => {
            const own = world.leaves(p, t)
            if (!own) return undefined
            const mine = new Set(n.leaves)
            return p.atlas.links.some((l) =>
              out ? own.includes(l.from) && mine.has(l.to) : own.includes(l.to) && mine.has(l.from),
            )
          },
        },
      ]
    }
    f = pick(
      `(?:that )?(?<not>not )?(?:have|with|take|cond|be on|be in|on|in) (?<no>no )?(?<n>${N} )?(?<u>U\\d+)`,
    )
    if (f) {
      const set = f.one('u')!.set!
      const without = f.has('no') || f.has('not') || part[0].sign === 'cond'
      let q = f.one('n')?.quantity
      if (without && q) {
        // `None of the 5 products`
        if (!agrees(q, world.full.sets.get(set)?.items.length ?? 0, true)) return undefined
        q = undefined
      }
      const noun = this.written(this.at(f.one('u')!)).toLowerCase()
      const words = without ? 'no ' + noun : q ? this.written(q.at) + ' ' + noun : 'one or more of ' + noun
      return [
        {
          says: ['has ' + words, 'have ' + words],
          test: (p, n) => {
            const c = this.items(p, set, n.leaves)
            return c === undefined ? undefined : without ? !c : q ? agrees(q, c, true) : c > 0
          },
          note: (counted) => {
            const whole = world.full.sets.get(set)
            if (without || whole?.role !== 'units') return ''
            const taken = new Set(takenFromGroup(world.full, whole).map((l) => l.id))
            const n = counted.filter((x) => taken.has(x.id)).length
            return n
              ? ` ${number(n)} of them ${n === 1 ? 'takes it from its' : 'take it from their'} group.`
              : ''
          },
        },
      ]
    }
    f = pick(`(?:that )?(?:have |with )no (?<m>${M})`)
    if (f) {
      const metric = this.metric(f.one('m'))
      if (!metric) return undefined
      return [
        {
          says: ['has no value for ' + metric.noun, 'have no value for ' + metric.noun],
          test: (p, n) => metric.of(p.atlas, n) === undefined,
        },
      ]
    }
    return undefined
  }
  /**
   * `Weak` and `a low maturity` have the same limits as in a filter. An amount such as the cost has no limit that all
   * people know, so nobody can count the expensive capabilities.
   */
  private adjective(x: Symbol, said?: Metric | null): Condition | undefined {
    const { world } = this.judge
    if (x.about ? said !== undefined : !said) return undefined
    const metric = x.about ? world.role(x.about) : said!
    if (!metric?.scale || !metric.measure) return undefined
    const { bands } = world.scene.bands?.[metric.id]
      ? new Data(world.full, world.scene.view, {}, world.scene.bands).bind(metric.measure)
      : metric.measure
    const word = this.written(this.at(x)).toLowerCase()
    const column = columnOf(world.full, metric.id)
    const limits = bandNamed(column, word, bands) ?? [
      limit(world.full, column, x.direction! > 0 ? 'high' : 'low', false, bands),
    ]
    const tests = limits.flatMap((l) => (l && Number.isFinite(Number(l.value)) ? [l] : []))
    if (!tests.length || tests.length < limits.length) return undefined
    const text = tests.map(({ sign, value }) =>
      sign === '<' ? 'below ' + value : value + (sign === '>=' ? ' or more' : ' or less'),
    )
    const whole = said ? word + ' ' + metric.noun : word
    const says = `a ${metric.noun} ${text.length > 1 ? 'of ' + text.join(' and ') : (/^\d/.test(text[0]) ? 'of ' : '') + text[0]} (“${whole}” in CapViz)`
    const article = /^a [aeiou]/i.test(says) ? 'an ' + says.slice(2) : says
    return {
      says: ['has ' + article, 'have ' + article],
      test: (p, n) => {
        const v = metric.of(p.atlas, n)
        if (v === undefined) return undefined
        return tests.every(({ sign, value }) =>
          sign === '<'
            ? v < Number(value) - 1e-9
            : sign === '>='
              ? v >= Number(value) - 1e-9
              : v <= Number(value) + 1e-9,
        )
      },
    }
  }
  /** The number of items of a set that some capabilities are in. */
  private items(p: Place, id: string, leaves: readonly Node[]): number | undefined {
    const set = p.atlas.sets.get(id)
    if (!set) return undefined
    const of = p.atlas.memo('answer items ' + id, () => {
      const map = new Map<Node, Set<unknown>>()
      for (const item of set.items)
        for (const n of item.nodes) {
          if (!map.has(n)) map.set(n, new Set())
          map.get(n)!.add(item)
        }
      return map
    })
    const all = new Set<unknown>()
    for (const l of leaves) for (const item of of.get(l) ?? []) all.add(item)
    return all.size
  }

  private things(list: readonly Named[] | undefined): (Thing | undefined)[] {
    if (!list?.length) return [undefined]
    const one = sole(list[0])
    return list.length > 1 ? [] : one ? [one] : [...list[0].things]
  }

  private rows(): [string, Handler][] {
    const { judge } = this
    const { world } = judge
    const number1 = (x: Symbol | undefined) =>
      x?.quantity && Number.isInteger(x.quantity.value) ? x.quantity.value : undefined

    /** Which capabilities a superlative looks at. */
    const field = (m: Match) => {
      const scope = m.names('w')
      if (scope.length && !sole(scope[0])) return undefined
      return {
        klass: (m.klass('k') ?? m.klass('k2')) as Klass | undefined,
        scope: sole(scope[0]),
        level: m.one('lv')?.quantity?.value,
        rank: m.one('r')?.rank,
        some: m.has('one'),
        more: number1(m.one('more')),
      }
    }
    /** The measures of `largest`, `weakest` and `highest maturity`. */
    const measured = (m: Match, x: Symbol, klass?: Klass): Metric[] | undefined => {
      const said = this.metric(m.one('m') ?? m.one('m3') ?? m.one('m2'))
      if (said === null) return undefined
      const { about } = x
      // `The most important gap` is not the largest gap.
      if (said && about && about !== 'size' && about !== 'maturity' && about !== said.role) return undefined
      if (said) return [said]
      if (about === 'size') {
        const amounts = [...world.shown.filter((q) => q.sum), ...(world.money ? [world.money] : [])]
        const counts = klass && klass !== 'Kc' && klass !== 'Ko' ? sizes(judge) : []
        return [...new Set([...counts, ...amounts])]
      }
      if (about) {
        const one = about === 'gap' ? world.gap : world.role(about)
        return one && [one]
      }
      // Beside people, process and data, `highest` alone does not say what it compares.
      if (world.shown.some((q) => q.role === 'aspect')) return undefined
      return world.implied.slice(0, 1)
    }
    /** The number that comes with a superlative: `the weakest domain, at 2.5`. */
    const rider = (m: Match, metrics: readonly Metric[]): Claim[] => {
      const x = m.one('q')
      if (!x) return []
      if (x.sign.startsWith('P') && (m.has('tm2') || metrics[0]?.sum))
        return this.share(m, x, this.metric(m.one('tm2')) ?? metrics.find((q) => q.sum)) ?? []
      const said = this.metric(m.one('tm') ?? m.one('tm2'))
      const { quantity: q } = x
      if (
        said === undefined &&
        metrics.some((y) => y.id.startsWith('~size')) &&
        q!.kind === 'number' &&
        q!.scale === 1 &&
        !q!.currency
      ) {
        // `The largest domain, with 13`: 13 capabilities, or an amount.
        const who = this.who(m)!
        const written = this.written(q!.at)
        const count = judge.named(who.list[0], (t) => judge.size('Kc', q!, t, undefined, written))
        const amounts = metrics.filter((y) => !y.id.startsWith('~size'))
        const other = amounts.map((y) =>
          judge.named(who.list[0], (t, label) => judge.value(t, label, y, q!, x.unit ?? {}, written)),
        )
        return [this.claim(q!.at, decide([count, ...other]))]
      }
      const plain = metrics.filter((q) => !q.id.startsWith('~size'))
      return this.value(m, x, said === undefined ? (plain.length === 1 ? plain[0] : undefined) : said) ?? []
    }
    const superlative: Handler = (m) => {
      const z = m.one('z')!
      const who = this.who(m)
      if (!who) return undefined
      const f = field(m)
      if (!f) return undefined
      const count = number1(m.one('n'))
      if (m.has('n') && count !== who.list.length + (f.more ?? 0)) return undefined
      const metrics = measured(m, z, f.klass)
      const from = m.one('r') ?? z
      const last = m.one('k') ?? m.one('m') ?? z
      const at: [number, number] = [from.from, Math.max(last.to, z.to)]
      if (!metrics?.length) return this.none(at, 'measure for this')
      this.about = metrics.length === 1 ? metrics[0] : undefined
      const said = m.all('s')
      const only = who.list.length === 1 && said.length === 1 && !m.has('q') && !m.has('not')
      // The claim has the name in it, so that the other name can replace it.
      const span: [number, number] = only
        ? [Math.min(said[0].from, at[0]), Math.max(said[0].to, at[1])]
        : at
      const list = f.klass ? who.list.map((n) => this.narrow(n, f.klass!)) : who.list
      const replace = (name: string) =>
        only
          ? this.text.slice(span[0], said[0].from) + name + this.text.slice(said[0].to, span[1])
          : undefined
      // `The largest domain, with 28% of the spend` says itself what it compares.
      const { quantity: with_ } = m.one('q') ?? {}
      const money =
        with_ && (with_.kind === 'percent' || !!with_.currency || with_.scale > 1 || m.has('tm'))
      const compared = metrics.filter((q) => !with_ || q.id.startsWith('~size') !== money)
      let j = judge.top(list, compared.length ? compared : metrics, z.direction!, f, replace)
      // `The best is Payments`: the best of what?
      if (
        j?.verdict === 'false' &&
        !m.has('k') &&
        !m.has('k2') &&
        !m.has('m') &&
        !m.has('m3') &&
        vague.test(this.written(this.at(z)))
      )
        j = { verdict: 'unknown', because: j.because }
      if (j && m.has('not'))
        j =
          j.verdict === 'unknown'
            ? j
            : { verdict: j.verdict === 'true' ? 'false' : 'true', because: j.because }
      return [this.claim(span, j), ...rider(m, metrics)]
    }

    const counted: Handler = (m) => {
      const k = m.klass('k') ?? 'Kc'
      if (!m.has('k') && !m.has('n2')) return undefined
      const adjective = m.has('a') ? this.adjective(m.one('a')!) : undefined
      if (m.has('a') && !adjective) return undefined
      if (m.text('k') === 'Ko' || /need|support/.test(m.text('c') ?? '')) {
        const made = needed(m)
        if (made) return made
      }
      // `1,007 capabilities below target have no project` counts only among those below their target.
      const narrow = m.has('b') ? this.conditions(m, 'b') : undefined
      if (m.has('b') && narrow?.length !== 1) return undefined
      const [first, then] = [adjective, narrow?.[0]]
      const among: Condition | undefined =
        first && then
          ? {
              says: [`${first.says[0]} and ${then.says[0]}`, `${first.says[1]} and ${then.says[1]}`],
              test: (p, n) => {
                const both = [first.test(p, n), then.test(p, n)]
                return both.includes(false) ? false : both.includes(undefined) ? undefined : true
              },
            }
          : (first ?? then)
      const own = m.has('c') ? possessive(m.all('c')) : undefined
      const conditions =
        own?.conditions ?? (m.has('c') ? this.conditions(m, 'c') : adjective && [adjective])
      // `Our 87 capabilities have a mean maturity of 3` is not about each of them.
      if (!conditions?.length || (k === 'Kc' && m.all('c').some((x) => x.sign === 'mean'))) return undefined
      const scope = m.names('s').length ? m.names('s') : m.names('w')
      if (scope.length > 1) return undefined
      const scopes = scope.length
        ? this.things(scope)
        : this.subject && !m.has('we')
          ? [...this.things(this.subject), undefined]
          : [undefined]
      if (!scopes.length) return undefined
      const { kind, x, at } = amountOf(m)
      const of = m.one('n2') ?? m.one('n3')
      this.counting = true
      const r = judge.count(
        { kind, q: x.quantity, of: of?.quantity },
        k,
        conditions,
        scopes,
        m.has('end') ? 'last' : (m.one('lv') ?? m.one('lv2'))?.quantity?.value,
        this.written(at),
        m.has('c') ? among : undefined,
      )
      // `Five capabilities cost 80 million`: each of them, or together?
      if (
        kind === 'number' &&
        !of &&
        r.count?.verdict === 'false' &&
        m.all('c').some((x) => x.metric?.sum) &&
        !m.has('no')
      )
        r.count = { verdict: 'unknown', because: r.count.because }
      const out: Claim[] = []
      const single = kind === 'all' && x.sign === 'each'
      const all = kind === 'all' && (single || !/s$/i.test(this.written(this.at(m.one('k') ?? x))))
      const count = r.count && all ? { verdict: r.count.verdict, because: r.count.because } : r.count
      out.push(this.claim(at, count))
      if (of && r.of) out.push(this.claim(of.quantity!.at, r.of))
      if (own) {
        const { quantity: q, unit = {} } = own.x
        const target = world.role('target')!
        out.push(this.claim(q!.at, judge.total(target, q!, unit, this.written(q!.at), true)))
      }
      return out
    }
    /** `Below their target of 4`: the capabilities are below their target, and the mean target is 4. */
    const possessive = (part: readonly Symbol[]) => {
      const found =
        /^(?:that )?(?:be )?(below|above|at|on|reach|lag|beat) (?:its )?T\d+ (?:of |at )?N\d+$/.exec(
          part.map((x) => x.sign).join(' '),
        )
      if (!found || !world.role('target')) return undefined
      const side = /below|lag/.test(found[1]) ? 'below' : /above|beat/.test(found[1]) ? 'above' : 'at'
      const conditions = judge.target(side)
      return conditions.length ? { conditions, x: part[part.length - 1] } : undefined
    }
    /** The condition of `capabilities below maturity 3` and of `weak capabilities`. */
    const these = (m: Match, more = ''): Condition[] | undefined => {
      const a = m.one('a' + more)
      if (!a) return m.has('c' + more) ? this.conditions(m, 'c' + more) : undefined
      const one = this.adjective(a)
      return one && [one]
    }
    const amountOf = (m: Match): { kind: Amount['kind']; x: Symbol; at: [number, number] } => {
      const n = m.one('n') ?? m.one('p')
      if (n) return { kind: m.has('n') ? 'number' : 'part', x: n, at: n.quantity!.at }
      const x = (m.one('all') ?? m.one('notall') ?? m.one('nearly') ?? m.one('no') ?? m.one('most'))!
      const kind = (['all', 'notall', 'nearly', 'no'] as const).find((k) => m.has(k)) ?? 'most'
      return { kind, x, at: [x.from, (m.one('k') ?? x).to] }
    }
    /** `11 capabilities need it`. */
    const needed: Handler = (m) => {
      const part = m.all('c')
      const text = part.map((x) => x.sign).join(' ')
      const f = /^(?:that )?(need|support) (E\d+|it)$/.exec(text)
      if (!f) return undefined
      const list = f[2] === 'it' ? this.subject : [part[part.length - 1].name!]
      if (!list || list.length !== 1) return undefined
      const { kind, x, at } = amountOf(m)
      if (m.has('n2') || (kind !== 'number' && kind !== 'no')) return undefined
      if (m.klass('k') !== 'Kc' && m.klass('k') !== 'Ko') return undefined
      const j = judge.named(list[0], (t, label) =>
        judge.needs(t, label, f[1] === 'need' ? 'out' : 'in', { kind, q: x.quantity }, this.written(at)),
      )
      this.counting = true
      return [this.claim(at, j)]
    }
    const pair = (
      m: Match,
      metrics: readonly Metric[] | undefined,
      how: Parameters<Judge['versus']>[3],
      at: [number, number],
      written = '',
    ): Claim[] | undefined => {
      const who = this.who(m)
      const other = m.names('o')
      if (!who || !metrics?.length || !other.every(sole)) return undefined
      const all = other.map((n) => sole(n)!)
      const j = decide(
        metrics.map((one) =>
          judge.each(who.list, (t) =>
            m.has('sum') || all.length === 1
              ? judge.versus(t, all, one, how, written)
              : all
                  .map((o) => judge.versus(t, [o], one, how, written))
                  .reduce((x, y) =>
                    x?.verdict === 'false'
                      ? x
                      : y?.verdict === 'false'
                        ? y
                        : x?.verdict === 'unknown'
                          ? x
                          : y,
                  ),
          ),
        ),
      )
      const flipped =
        j && m.has('not') && j.verdict !== 'unknown'
          ? { verdict: j.verdict === 'true' ? ('false' as const) : ('true' as const), because: j.because }
          : j
      return [this.claim(at, flipped)]
    }
    const about = (x: Symbol | undefined): Metric[] => {
      if (!x) return []
      if (x.about === 'size')
        return [...world.shown.filter((q) => q.sum), ...(world.money ? [world.money] : [])]
          .slice(0, 1)
          .concat(sizes(judge))
      if (!x.about) return world.implied.slice(0, 1)
      const one = x.about === 'gap' ? world.gap : world.role(x.about)
      return one ? [one] : []
    }

    const where = `(?: (?:of|in|by|at)(?: all| any)?(?: (?<n9>${N}))?(?: other)?(?: (?<k2>${K}))?(?: (?<m3>${M}))?(?: (?:in|of|by))?(?: (?<w>${E}|we))?)?`
    const share = `(?<q>${P}|mostof)(?: of| in)?(?: all)?(?: its)?`
    return [
      // The subject alone: `Payments: ...`, `Payments, the largest domain, ...`
      [s, (m) => (this.who(m) ? [] : undefined)],

      // The gap to the target
      [
        // `Our capabilities are 1.1 points below target` is about their mean.
        `(?:mean ,? ?)?(?:${s} |(?<all>all Kc|Kc|we|(?<mm>M\\d+)) )?(?:be |have |with )?(?:mean )?(?<q>${N})(?: pt)?(?<d> below| from| above) (?:its )?${T}(?: on mean| mean)?`,
        (m) => {
          if (m.has('mm') && m.one('mm')!.metric?.role !== 'maturity') return undefined
          // `All capabilities are 2 points below` is about each of them.
          if (m.text('all') === 'all Kc') return undefined
          return world.gap
            ? this.value(m, m.one('q')!, world.gap, {
                negate: m.text('d') === ' above',
                model: m.has('all'),
              })
            : this.none(m.one('q')!.quantity!.at, 'target')
        },
      ],
      [
        `(?:${s} )?(?:be )?(?:below|lag|(?<d>above|beat)) (?:its )?${T} by (?:mean )?(?<q>${N})(?: pt)?`,
        (m) =>
          world.gap
            ? this.value(m, m.one('q')!, world.gap, { negate: m.has('d') })
            : this.none(m.one('q')!.quantity!.at, 'target'),
      ],
      [
        `(?:${s} |we )?(?:have |with |there be )?(?:its )?(?:mean )?(?<q>${N})(?: pt)? G\\d+(?: (?:to|from) (?:its )?${T})?`,
        (m) => this.value(m, m.one('q')!, world.gap ?? null),
      ],
      [
        `(?:${s} )?need (?<q>${N})(?: more)?(?: pt)? to (?:reach|be at) (?:its )?${T}`,
        (m) => this.value(m, m.one('q')!, world.gap ?? null),
      ],
      [
        `(?:${s} )?(?:mod )?(?:be |go )?from (?<a>${N}) to (?:its )?(?:${T} )?(?:of |at )?(?<b>${N})`,
        (m) => {
          const now = world.role('maturity'),
            target = world.role('target')
          if (!now || !target || !this.who(m)) return undefined
          const x = this.value(m, m.one('a')!, now),
            y = this.value(m, m.one('b')!, target)
          return x && y && [...x, ...y]
        },
      ],
      [
        `${s} (?:be )?(?<not>not )?(?<d>below|above|at|on|reach|lag|beat) (?:its )?(?<t>${T})`,
        (m) => {
          const who = this.who(m)
          if (!who) return undefined
          const d = m.text('d')!
          const side =
            d === 'below' || d === 'lag' ? 'below' : d === 'above' || d === 'beat' ? 'above' : 'at'
          const list = judge.target(side)
          const at = this.at(m.one('d')!, m.one('t')!)
          if (!list.length) return this.none(at, 'target')
          return [
            this.claim(
              at,
              judge.each(who.list, (t, label) => judge.holds(t, label, list, m.has('not'), world.gap)),
            ),
          ]
        },
      ],

      // Shares
      [
        `(?:${s} )?(?:(?:${M} )?be |have |with |take |for |M\\d+ |goto )?(?:at |each )?${share} (?:total (?:of )?)?(?:(?<w2>${E}) )?(?<m>${M}|total)(?: (?:of|in|for) (?:(?<w>${E})|we))?`,
        (m) => {
          const metric = this.metric(m.one('m'))
          const x = m.one('q')!
          if (metric && metric.unit.text === '%' && !metric.sum) return undefined
          return this.share(m, x, metric, m.has('w') ? m.names('w') : m.names('w2'))
        },
      ],
      [
        `${share} (?:(?<w>${E}) )?(?<m>${M}|total) (?:be |goto )?(?:(?:in|to|for|with|on|from|at) )?${s}`,
        (m) => this.share(m, m.one('q')!, this.metric(m.one('m')), m.names('w')),
      ],
      [
        `(?<q>${N})(?: of (?:(?<m>${M})|it))? (?:goto |be in |be for |in |be with )${s}`,
        (m) =>
          m.has('m') || m.one('q')!.quantity!.scale > 1
            ? this.value(m, m.one('q')!, this.metric(m.one('m')), { money: true })
            : undefined,
      ],

      // The value of a measure
      [
        `(?:${s} )?(?<v>be |have |with |take |score |goto |M\\d+ be |need )?(?:at |on |in )?(?:(?<own>its) )?(?:A\\d+ )?(?<mean>mean )?(?:total )?(?:(?<m>${M}) )?(?:(?:be|of|at|at mean|be at) )?(?<q>${N}|${P})(?: pt)?(?:(?: of| in)?(?: total)? (?<m2>${M}))?(?: (?:scale|of) (?<top>${N}))?(?<sum> together)?(?<each> each)?`,
        (m) => {
          const v = m.text('v')?.trim()
          const x = m.one('q')!
          const second = m.one('m2')
          const metric = this.metric(m.one('m') ?? second)
          // `A staff of 890 people` has two words for one measure.
          if (m.has('m') && second && this.metric(second) !== metric) return undefined
          const top = m.one('top')?.quantity
          if (top && (top.value !== (metric ?? world.implied[0])?.scale?.[1] || x.sign.startsWith('P')))
            return undefined
          // `Payments needs 4` is about links, and `Payments has 4` about nothing that CapViz can know.
          if (v === 'need' && !metric?.sum) return undefined
          if (
            !metric &&
            metric !== null &&
            (v === 'have' || v === 'with') &&
            !x.quantity!.currency &&
            x.quantity!.scale === 1
          )
            return undefined
          const verb = v?.startsWith('M') ? this.metric(m.one('v')) : undefined
          if (verb && metric && verb !== metric) return undefined
          const one = metric ?? verb
          const share = x.sign.startsWith('P') && one?.unit.text !== '%' && (one ? one.sum : v === 'take')
          if (metric !== null && share) return this.share(m, x, one)
          if (metric === undefined && !m.has('s') && !this.subject && (!v || v === 'with')) return undefined
          return this.value(m, x, one === undefined ? metric : one, {
            mean: m.has('mean'),
            money: v === 'take',
          })
        },
      ],
      [
        `(?:A\\d+ )?(?<mean>mean )?(?:total )?(?<m>${M})(?<mean2> mean)? (?:of|in|for|at|across|on) (?:${s}|we)(?: be| :| at)*(?: mean)? (?<q>${N}|${P})(?: pt)?`,
        (m) =>
          this.value(m, m.one('q')!, this.metric(m.one('m')), {
            mean: m.has('mean') || m.has('mean2'),
            model: !m.has('s'),
          }),
      ],
      [
        // `Maturity is 3.4 in Payments`
        `(?:A\\d+ )?(?<mean>mean )?(?:total )?(?<m>${M}) (?:(?:be|at|:) )+(?:mean )?(?<q>${N}|${P})(?: pt)? (?:of|in|for|at|across|on) (?:${s}|we)`,
        (m) =>
          this.value(m, m.one('q')!, this.metric(m.one('m')), { mean: m.has('mean'), model: !m.has('s') }),
      ],
      [
        `(?:we (?:have |be |take )?(?:at )?|(?:in|across|for) we ,? ?|mean ,? ?)(?:A\\d+ )?(?<mean>mean )?(?:total )?(?:(?<m>${M}) )?(?:be |of |at )?(?<q>${N}|${P})(?: pt)?(?: (?:of |in )?(?<m2>${M}))?`,
        (m) =>
          this.value(m, m.one('q')!, this.metric(m.one('m') ?? m.one('m2')), {
            mean: m.has('mean') && !m.has('m2'),
            model: true,
          }),
      ],
      [
        `(?:mean Kc (?:be |have |take |with )?(?:at )?(?:its )?(?:(?<m>${M}) )?(?:of |at |be )?(?<q>${N}|${P})(?: pt)?)|(?:mean (?<m2>${M}) (?:per|of|for) Kc be (?<q2>${N}))|(?:Kc (?:have )?(?<m3>${M}) (?:be |of )?(?<q3>${N}) mean)`,
        (m) =>
          this.value(
            m,
            (m.one('q') ?? m.one('q2') ?? m.one('q3'))!,
            this.metric(m.one('m') ?? m.one('m2') ?? m.one('m3')),
            {
              mean: true,
              model: true,
            },
          ),
      ],

      // The largest and the smallest
      [`${s} be (?:(?<one>one) )?(?<k>${K}) with (?<z>Z\\d+)(?: mean)? (?<m>${M})`, superlative],
      // `The weakest domain, Payments, takes 5% of the spend`
      [`(?<z>Z\\d+)(?: mean)?(?: (?<m>${M}))?(?: (?<k>${K}))? , ${s}`, superlative],
      [
        // `Payments has 13 capabilities, more than any other domain`
        `(?<c>C\\d+|more|less) than (?:any|all)(?: other)? (?<k>${K})`,
        (m) => {
          const c = m.one('c')!
          const metrics = this.about ? [this.about] : this.sized ? sizes(judge) : []
          if (!metrics.length || !this.subject || (c.about && c.about !== metrics[0].role)) return undefined
          const direction = c.direction ?? (c.sign === 'more' ? 1 : -1)
          return [
            this.claim(this.at(c), judge.top(this.subject, metrics, direction, { klass: m.klass('k') })),
          ]
        },
      ],
      [
        `(?:${s} )?(?:be |have |with |take |at )?(?<not>not )?(?<one>one )?(?:(?<n>${N}) )?(?:(?<r>R\\d+) )?(?<z>Z\\d+)(?: share of)?(?: mean)?(?: (?<m>${M}))?(?: (?<k>${K}))?${where}(?:${tail})?`,
        superlative,
      ],
      [
        `(?:its )?(?:(?<n>${N}) )?(?:(?<r>R\\d+) )?(?<z>Z\\d+)(?: mean)?(?: (?<m>${M}))?(?: (?<k>${K}))?${where} (?:be |: )(?:in |of |at |with |for |that of )?${s}${more}(?:${tail})?`,
        superlative,
      ],
      [
        `(?<z>Z\\d+)(?: mean)? (?<m>${M})(?: (?<k>${K}))?${where} (?:be |of )(?:at )?(?<q>${N}|${P})(?: pt)?(?: ,| :)?(?: (?:in|for|of|at|:))? ${s}${more}`,
        (m) => {
          const f = field(m)
          const z = m.one('z')!
          const metric = this.metric(m.one('m'))
          const x = m.one('q')!
          if (!f || !metric) return undefined
          const v = judge.extreme(
            metric,
            z.direction!,
            x.quantity!,
            x.unit ?? {},
            { klass: f.klass ?? this.klassOf(m), scope: f.scope },
            this.written(x.quantity!.at),
          )
          const who = this.who(m)!
          const all = m.all('s')
          return [
            this.claim(x.quantity!.at, v),
            this.claim(
              this.at(all[0], all[all.length - 1]),
              judge.top(who.list, [metric], z.direction!, f),
            ),
          ]
        },
      ],
      [
        `(?<z>Z\\d+)(?: mean)? (?<m>${M})(?: (?:of|for|in)(?: a| any| all)? (?<k>${K}))?${where} be (?:at )?(?<q>${N}|${P})(?: pt)?`,
        (m) => {
          const f = field(m)
          const metric = this.metric(m.one('m'))
          const x = m.one('q')!
          if (!f || !metric) return undefined
          return [
            this.claim(
              x.quantity!.at,
              judge.extreme(
                metric,
                m.one('z')!.direction!,
                x.quantity!,
                x.unit ?? {},
                f,
                this.written(x.quantity!.at),
              ),
            ),
          ]
        },
      ],
      [
        `${s} (?:(?<m>${M}) |(?<v>take|have|need|support|with) )(?:by )?(?<d>most|least)(?: (?:(?<m2>${M})|(?<k9>${K})|(?<l>link)))?(?: (?:of|in)(?: all| any)?(?: ${N})?(?: (?<k2>${K}))?(?: (?<w>${E}))?)?(?:${tail})?`,
        (m) => {
          const who = this.who(m)
          const f = field(m)
          if (!who || !f) return undefined
          const v = m.text('v')
          const d = m.one('d')!
          const at = this.at(d, m.one('m2') ?? m.one('k9') ?? d)
          let metrics: Metric[]
          if (m.has('k9') || m.has('l') || v === 'need' || v === 'support') {
            if (v === 'need') metrics = [linksOf(judge, 'in')]
            else if (v === 'support') metrics = [linksOf(judge, 'out')]
            else if (m.has('k9')) metrics = sizes(judge)
            else return undefined
          } else {
            const metric =
              this.metric(m.one('m') ?? m.one('m2')) ?? (v === 'take' ? world.money : undefined)
            if (!metric) return undefined
            metrics = [metric]
          }
          const list = f.klass ? who.list.map((n) => this.narrow(n, f.klass!)) : who.list
          const only = list.length === 1 ? sole(list[0]) : undefined
          if (only?.item && m.text('k9') === 'Kc' && !f.scope)
            return [this.claim(at, judge.holdsMost(only, only.name, d.sign === 'most'))]
          return [
            this.claim(at, judge.top(list, metrics, d.sign === 'most' ? 1 : -1, f)),
            ...rider(m, metrics),
          ]
        },
      ],
      [
        `${s} (?:(?<m>${M}) (?<d>more|less)|take (?<d2>more|less) (?<m2>${M})|(?:be |have )?(?<c>C\\d+)(?: (?<m4>${M}))?) than (?:any|all)(?: other)?(?: (?<k>${K}))?(?: (?:in|of) (?<w>${E}))?`,
        (m) => {
          const who = this.who(m)
          const f = field(m)
          const c = m.one('c')
          const metric = this.metric(m.one('m') ?? m.one('m2') ?? m.one('m4'))
          if (!who || !f || metric === null) return undefined
          const metrics = metric ? [metric] : measuredBy(c, f.klass)
          const direction = c ? c.direction! : (m.text('d') ?? m.text('d2')) === 'more' ? 1 : -1
          const first = (m.one('d') ?? m.one('d2') ?? c)!
          return [this.claim(this.at(first), judge.top(who.list, metrics, direction, f))]
        },
      ],

      // Some of the largest take a part of the money
      [
        `(?:(?<n>${N})(?: of (?<n2>${N}))?(?: (?<z>Z\\d+))?|(?<z2>Z\\d+)(?: (?<n3>${N}))?)(?: (?<k>${K}))?(?: (?:in|of) (?<w>${E}))?(?: together)?(?: take| have| be| M\\d+| with| cost)? ${share.replace('(?: in)?', '')} (?:total (?:of )?)?(?<m>${M}|total)`,
        (m) => this.few(m),
      ],
      [
        `${share} (?:total (?:of )?)?(?<m>${M}|total) (?:be |goto |come )?(?:(?:in|to|for|with|on|from|at) )?(?:(?<n>${N})(?: of (?<n2>${N}))?(?: (?<z>Z\\d+))?|(?<z2>Z\\d+)(?: (?<n3>${N}))?)(?: (?<k>${K}))?(?: (?:in|of) (?<w>${E}))?`,
        (m) => this.few(m),
      ],

      // Two capabilities
      [
        // `Payments costs 5 million, more than Lending`
        `(?<c>C\\d+|more|less) than (?<o>${list})`,
        (m) => {
          const c = m.one('c')!
          const metric = this.about
          if (!metric || !this.subject || (c.about && c.about !== metric.role)) return undefined
          return pair(m, [metric], { direction: c.direction ?? (c.sign === 'more' ? 1 : -1) }, this.at(c))
        },
      ],
      [
        `${s} (?:be |have )?(?<not>not )?(?<c>C\\d+)(?: mean)?(?: (?<m>${M}))? than (?<o>${list})(?<sum> together)?`,
        (m) => {
          const c = m.one('c')!
          const metric = this.metric(m.one('m'))
          if (metric === null) return undefined
          return pair(m, metric ? [metric] : about(c), { direction: c.direction }, this.at(c))
        },
      ],
      [
        `${s} (?:(?<m>${M}) (?<d>more|less)|(?<v>take|have|need) (?<d2>more|less)(?: (?:(?<m2>${M})|(?<k>${K})))?) than (?<o>${list})(?<sum> together)?`,
        (m) => {
          const d = (m.one('d') ?? m.one('d2'))!
          const metric =
            this.metric(m.one('m') ?? m.one('m2')) ?? (m.text('v') === 'take' ? world.money : undefined)
          const metrics = metric
            ? [metric]
            : m.has('k') && m.text('v') === 'have'
              ? sizes(judge)
              : m.has('k') && m.text('v') === 'need'
                ? [linksOf(judge, 'in')]
                : undefined
          return pair(m, metrics, { direction: d.sign === 'more' ? 1 : -1 }, this.at(d))
        },
      ],
      [
        `${s} (?:be |(?<m>${M}) |(?<v>take|have) )?(?:at )?(?<x>X\\d+)(?: as)?(?: much| more)?(?: (?<a>A\\d+|C\\d+))?(?: (?<m2>${M}))?(?: as| than| of| that)+ (?<o>${list})(?<sum> together)?`,
        (m) => {
          const x = m.one('x')!
          const metric =
            this.metric(m.one('m') ?? m.one('m2')) ?? (m.text('v') === 'take' ? world.money : undefined)
          const metrics = metric ? [metric] : about(m.one('a'))
          if (!metrics.length || metrics[0].id === '~gap') return undefined
          return pair(
            m,
            metrics.slice(0, 1),
            { times: x.quantity },
            x.quantity!.at,
            this.written(x.quantity!.at),
          )
        },
      ],
      [
        `${s} (?:be |(?<m>${M}) |(?<v>take|have) )?(?<q>${N})(?: pt)? (?:(?<d>below|above|more|less)|(?<c>C\\d+))(?: (?<m2>${M}))?(?: than)? (?<o>${E})(?<sum> together)?`,
        (m) => {
          const x = m.one('q')!
          const c = m.one('c')
          const d = m.text('d')
          const metric =
            this.metric(m.one('m') ?? m.one('m2')) ?? (m.text('v') === 'take' ? world.money : undefined)
          const metrics = metric
            ? [metric]
            : c?.about
              ? about(c)
              : this.guess(x.quantity!, { ...x.unit, points: undefined })
          const direction = c ? c.direction : d === 'above' || d === 'more' ? 1 : -1
          return pair(
            m,
            metrics.slice(0, 1),
            { direction, by: x.quantity, unit: x.unit },
            x.quantity!.at,
            this.written(x.quantity!.at),
          )
        },
      ],
      [
        `${s} be (?<d>below|above) (?<o>${E})`,
        (m) =>
          pair(
            m,
            world.implied.slice(0, 1),
            { direction: m.text('d') === 'above' ? 1 : -1 },
            this.at(m.one('d')!),
          ),
      ],
      [
        `${s} be (?<d>below|above) mean(?: (?<m>${M}))?`,
        (m) => {
          const who = this.who(m)
          const metric = this.metric(m.one('m')) ?? world.implied[0]
          if (!who || !metric || metric.sum) return undefined
          const j = judge.each(who.list, (t, label) =>
            judge.across((p) => {
              const a = world.value(p, metric, t),
                b = world.total(p, metric)
              if (a === undefined || b === undefined) return undefined
              const noun = nounOf(metric, true)
              return {
                verdict: (m.text('d') === 'above' ? a > b : a < b) ? 'true' : 'false',
                because:
                  'The ' +
                  noun +
                  ' of ' +
                  label +
                  ' is ' +
                  textOf(metric, a) +
                  ', and that of the model is ' +
                  textOf(metric, b) +
                  '.',
              }
            }),
          )
          return [this.claim(this.at(m.one('d')!), j)]
        },
      ],

      // A place, a value in words and a date
      [
        // `Fraud prevention, in Risk and compliance, has a maturity of 3`
        `in (?<o>${E})`,
        (m) => {
          const other = sole(m.names('o')[0])
          if (!other || !this.subject) return undefined
          return [
            this.claim(
              this.at(m.one('o')!),
              judge.each(this.subject, (t, l) => judge.within(t, l, other, false)),
            ),
          ]
        },
      ],
      [
        `${s} be (?<not>not )?(?:in|share of) (?<o>${E})`,
        (m) => {
          const who = this.who(m)
          const other = sole(m.names('o')[0])
          if (!who || !other) return undefined
          const at = this.at(m.one('o')!)
          return [
            this.claim(
              at,
              judge.each(who.list, (t, l) => judge.within(t, l, other, m.has('not'))),
            ),
          ]
        },
      ],
      [
        `${s} (?:be |have |with )?(?:at )?(?<not>not )?(?<c>Q\\d+)`,
        (m) => {
          const who = this.who(m)
          const c = m.one('c')!
          if (!who) return undefined
          const list = [judge.category(c.kind!)]
          return [
            this.claim(
              this.at(c),
              judge.each(who.list, (t, l) => judge.holds(t, l, list, m.has('not'))),
            ),
          ]
        },
      ],
      [
        `${s} (?<v>V\\d+)(?: (?:in|on|at))? (?<d>D\\d+)`,
        (m) => {
          const who = this.who(m)
          const d = m.one('d')!
          const { measure } = m.one('v')!.kind!
          if (!who || !d.date) return undefined
          this.dates.add(d)
          return [
            this.claim(
              this.at(d),
              judge.each(who.list, (t, l) => judge.dated(t, l, measure, d.date!)),
            ),
          ]
        },
      ],
      [
        `(?:(?:we|there) (?:have |be )?)?(?<q>${N}) link(?: in total| total)?`,
        (m) =>
          m.found[0].startsWith('we') || m.found[0].startsWith('there')
            ? [
                this.claim(
                  m.one('q')!.quantity!.at,
                  judge.links(m.one('q')!.quantity!, this.written(m.one('q')!.quantity!.at)),
                ),
              ]
            : undefined,
      ],

      // The size of the model, as CapViz writes it: `3,073 capabilities on 5 levels, 2,230 at the lowest level`.
      [
        `(?:we|there) (?:have |be )?(?<q>${N}) Kc (?:on|in|at) (?<q2>${N}) levels ,? ?(?:and |with )?(?<q3>${N}) (?:Kc )?at last`,
        (m) => {
          const sizes = [world.full.total, world.full.levels.length, world.full.leaves.length]
          const nouns = ['capabilities on all levels', 'levels', 'capabilities at the lowest level']
          return ['q', 'q2', 'q3'].map((x, i) => {
            const q = m.one(x)!.quantity!
            const ok = agrees(q, sizes[i], true)
            return this.claim(q.at, {
              verdict: ok ? 'true' : 'false',
              because: `The model has ${number(sizes[i])} ${nouns[i]}.`,
              ...(!ok && { instead: number(sizes[i]) }),
            })
          })
        },
      ],
      // Dependencies and sets
      [
        `(?:we|there) (?:have |be |run )?(?<q>${N}) (?<u>U\\d+)(?: in total| total)?`,
        (m) => {
          const [q, u] = [m.one('q')!.quantity!, m.one('u')!]
          const items = world.full.sets.get(u.set!)?.items ?? []
          const [n, used] = [items.length, items.filter((i) => i.nodes.length).length]
          if (!used) return undefined
          const idle = n - used
          // A person can count an application without a capability or leave it out.
          const because =
            `The number of ${this.written(this.at(u))} in the model is ${number(n)}` +
            (idle ? `, and ${number(idle)} of them ${idle === 1 ? 'has' : 'have'} no capability.` : '.')
          const ok = agrees(q, n, true) || agrees(q, used, true)
          return [
            this.claim(q.at, {
              verdict: ok ? 'true' : 'false',
              because,
              ...(!ok && { instead: number(n) }),
            }),
          ]
        },
      ],
      [
        `${s} (?:have|support) (?<d>most|least|more|less) Kc(?: (?<than>than) (?:(?:any|all)(?: other)?(?: U\\d+)?|anyelse|(?<o>${E})))?`,
        (m) => {
          const who = this.who(m)
          const [d, than] = [m.text('d')!, m.has('than')]
          if (!who || who.list.length !== 1 || than !== /^(more|less)$/.test(d)) return undefined
          const t = sole(who.list[0])
          const other = m.has('o') ? sole(m.names('o')[0]) : undefined
          if (!t?.item || (m.has('o') && !other?.item)) return undefined
          const up = d === 'most' || d === 'more'
          return [this.claim(this.at(m.one('d')!), judge.holdsMost(t, t.name, up, other))]
        },
      ],
      [
        `${s} support (?<q>${N}) Kc(?: (?:at|on|in) last)?`,
        (m) => {
          const who = this.who(m)
          const t = who?.list.length === 1 ? sole(who.list[0]) : undefined
          const { at } = m.one('q')!.quantity!
          return t?.item
            ? [this.claim(at, judge.sized(t, t.name, m.one('q')!.quantity!, this.written(at)))]
            : undefined
        },
      ],
      [
        `(?:${s} )?(?<side>need|support) (?:(?<n>${N})|(?<no>no))(?: other)? (?<k>Kc|Ko)`,
        (m) => {
          const who = this.who(m)
          if (!who || who.list.length !== 1) return undefined
          const { kind, x, at } = amountOf(m)
          const side = m.text('side') === 'need' ? 'in' : 'out'
          return [
            this.claim(
              x.quantity ? at : this.at(x),
              judge.named(who.list[0], (t, label) =>
                judge.needs(t, label, side, { kind, q: x.quantity }, this.written(at)),
              ),
            ),
          ]
        },
      ],
      [
        `${s} (?<not>not )?(?<side>need|support) (?<o>${list})`,
        (m) => {
          const who = this.who(m)
          const other = m.names('o')
          if (!who || !other.every(sole)) return undefined
          const out = other.map((o, i) => {
            const j = judge.each(who.list, (t) =>
              m.text('side') === 'need'
                ? judge.needsOne(t, sole(o)!, m.has('not'))
                : judge.needsOne(sole(o)!, t, m.has('not')),
            )
            const x = m.all('o').filter((y) => y.name)[i]
            return this.claim(this.at(i ? x : m.one('side')!, x), j)
          })
          return out
        },
      ],
      [
        `${s} (?:have |take |need |with |be on |be in |on |in )(?:(?<n>${N})(?: of(?: all)? (?<n2>${N}))?|(?<all>all)(?: (?<n3>${N}))?|(?<no>no)) (?<u>U\\d+)`,
        (m) => {
          const who = this.who(m)
          if (!who) return undefined
          const u = m.one('u')!
          const { kind, x, at } = amountOf(m)
          const noun = this.written(this.at(u))
          const total = m.one('n2') ?? m.one('n3')
          const whole = world.full.sets.get(u.set!)?.items.filter((i) => i.nodes.length).length ?? 0
          const count = judge.each(who.list, (t, label) =>
            judge.across((p) => {
              const leaves = t.item ? undefined : world.leaves(p, t)
              const c = leaves && this.items(p, u.set!, leaves)
              if (c === undefined) return undefined
              const ok = kind === 'no' ? !c : kind === 'all' ? c === whole : agrees(x.quantity!, c, true)
              return {
                verdict: ok ? 'true' : 'false',
                because: 'The number of ' + noun + ' of ' + label + ' is ' + number(c) + '.',
                ...(!ok &&
                  kind === 'number' &&
                  c !== 1 &&
                  x.quantity!.value !== 1 && { instead: number(c) }),
              }
            }),
          )
          const out = [this.claim(at, count)]
          if (total) {
            const ok = agrees(total.quantity!, whole, true)
            const because = 'The number of ' + noun + ' in the model is ' + number(whole) + '.'
            out.push(this.claim(total.quantity!.at, { verdict: ok ? 'true' : 'unknown', because }))
          }
          return out
        },
      ],

      // Counts
      [
        `(?:(?<we>we) |there be )?(?:have )?${amount}(?: of)?(?: (?<a>${A}))? (?<k>Kc) (?<b>(?:that )?(?:be )?(?:below|above|lag) (?:its )?T\\d+) (?<c>(?:have|with) .+)`,
        counted,
      ],
      [
        // `We have 11 weak capabilities` and `3 of the 11 important capabilities are weak`
        `(?:(?:in )?${s} ?(?:, )?|(?<we>we) |there be |in (?:we|total) ,? ?)?(?:have |with )?${amount}(?: of)?(?: other)?(?: (?<lv>L\\d+))? (?<a>${A}) (?<k>${K})(?: at (?<lv2>L\\d+)| (?:on|at|in) (?<end>last))?(?: (?:in|of) (?<w>${E}|we))?(?: (?<c>.+))?`,
        counted,
      ],
      [
        `(?:(?:in )?${s} ?(?:, )?|(?<we>we) |there be |in (?:we|total) ,? ?)?(?:have |with )?${amount}(?: of)?(?: other)?(?: (?<lv>L\\d+))?(?: (?<k>${K}))?(?: at (?<lv2>L\\d+)| (?:on|at|in) (?<end>last))?(?: (?:in|of) (?<w>${E}))? (?<c>.+)`,
        counted,
      ],
      [
        `(?:(?<c0>in )?${s} (?:, )?|(?<we>we) |there be )?(?:have |with )?${amount}(?: of)?(?: (?:in|of) )?(?:(?<w>${E}) )?(?<k>${K}) (?<c>.+)`,
        counted,
      ],
      [
        `(?:(?:in )?(?:${s}|(?<we>we)) (?:, )?|(?<v0>there be) )?(?<v>be |have |with |(?<take>take ))?(?:total of )?(?<q>${N})(?: other)?(?: (?<lv>L\\d+))? (?<k>${K})(?: (?:be )?at (?<lv2>L\\d+)| (?:be )?(?:on|at|in) (?<end>last|deep))?(?<each> each)?(?: total)?(?: (?:in|on|across|of|and) (?<q2>${N}) (?:(?<k2>${K})|(?<deep>levels)))?`,
        (m) => {
          const k = m.klass('k')!
          if (k === 'Ko') return undefined
          const who = m.has('we') ? undefined : this.who(m)
          // `60 capabilities` alone can count anything.
          const alone = !m.has('v') && !m.has('v0') && !m.has('q2') && !this.whole && !this.sized
          if (alone) return undefined
          this.sized = true
          if (who && (who.list.length !== 1) !== m.has('each')) return undefined
          // Only a product or a team uses capabilities.
          if (m.has('take') && !who?.list.every((n) => n.things.every((t) => t.item))) return undefined
          const x = m.one('q')!
          const end = m.text('end')
          const level =
            end === 'last' ? 'last' : end ? 'all' : (m.one('lv') ?? m.one('lv2'))?.quantity?.value
          const size = (klass: Klass, y: Symbol, l?: number | 'last' | 'all') => {
            const written = this.written(y.quantity!.at)
            const own = who && judge.each(who.list, (t) => judge.size(klass, y.quantity!, t, l, written))
            const all =
              !who || !who.said ? judge.size(klass, y.quantity!, undefined, l, written) : undefined
            return this.claim(y.quantity!.at, decide([own, all]))
          }
          const out = [size(k, x, level)]
          const y = m.one('q2')
          if (y && m.has('k2')) out.push(size(m.klass('k2')!, y))
          else if (y) {
            const n = world.full.levels.length
            const ok = agrees(y.quantity!, n, true)
            out.push(
              this.claim(y.quantity!.at, {
                verdict: ok ? 'true' : 'false',
                because: 'The model has ' + number(n) + ' levels.',
              }),
            )
          }
          return out
        },
      ],
      [
        `(?:${s} )?(?:have |with |(?<take>take )|for )(?:(?<n>${N}) of(?: all)? (?<n2>${N})|(?<p>${P}) of(?: all)?) (?<k>${K})`,
        (m) => {
          const who = this.who(m)
          // A system carries groups, and that is not the same as a domain with groups.
          if (who?.list.length !== 1 || (m.has('take') && who.list[0].things.some((t) => t.item)))
            return undefined
          const inside: Condition[] = []
          for (const t of who.list[0].things)
            if (t.node)
              inside.push({
                says: ['is in ' + t.short, 'are in ' + t.short],
                test: (p, n) => {
                  const own = world.leaves(p, t)
                  return own && n.leaves.every((l) => own.includes(l)) && n.id !== t.id
                },
              })
          if (!inside.length) return undefined
          const { kind, x, at } = amountOf(m)
          const of = m.one('n2')
          // `348 of 3,073 capabilities` counts all levels.
          if (of?.quantity?.value === world.full.total && x.quantity && kind === 'number')
            return [
              this.claim(
                at,
                judge.named(who.list[0], (t) =>
                  judge.size(m.klass('k')!, x.quantity!, t, 'all', this.written(at)),
                ),
              ),
              this.claim(of.quantity.at, {
                verdict: 'true',
                because: 'The model has ' + number(world.full.total) + ' capabilities on all levels.',
              }),
            ]
          const r = judge.count(
            { kind, q: x.quantity, of: of?.quantity },
            m.klass('k')!,
            inside,
            [undefined],
            undefined,
            this.written(at),
          )
          return [this.claim(at, r.count), ...(of && r.of ? [this.claim(of.quantity!.at, r.of)] : [])]
        },
      ],

      // The money in capabilities with a condition
      [
        `(?:(?:in )?${s} (?:, )?)?${share} (?:total (?:of )?)?(?<m>${M}|total) (?:be |goto )?(?:(?:in|to|for|with|on|at) )?(?:where )?(?:(?<a>${A}) Kc|(?:(?<k>${K}) )?(?<c>.+))`,
        (m) => {
          const metric = this.metric(m.one('m'))
          const c = these(m)
          const x = m.one('q')!
          if (!metric || !c || /^K[gda]$/.test(m.klass('k') ?? '')) return undefined
          const who = m.has('s') ? this.who(m) : undefined
          if (who && (who.list.length !== 1 || !sole(who.list[0]))) return undefined
          return [
            this.claim(
              x.quantity ? x.quantity.at : this.at(x),
              decide(c.map((one) => judge.part(metric, x.quantity ?? half, one, sole(who?.list[0])))),
            ),
          ]
        },
      ],
      [
        `(?:(?<a>${A}) Kc|(?<k>${K}) (?<c>.+?)) (?:take|have|goto|be|M\\d+) ${share} (?<m>${M}|total)`,
        (m) => {
          const metric = this.metric(m.one('m'))
          const c = these(m)
          const x = m.one('q')!
          if (!metric || !c || (m.has('k') && m.klass('k') !== 'Kc')) return undefined
          return [
            this.claim(
              x.quantity?.at ?? this.at(x),
              decide(c.map((one) => judge.part(metric, x.quantity ?? half, one))),
            ),
          ]
        },
      ],

      [
        // `Weak capabilities cost 40 million euro` and `We spend 40 million on weak capabilities`
        `(?:(?<a>${A}) Kc|Kc (?<c>.+?)) (?:take |have |(?<v>M\\d+) (?:be )?)(?<q>${N})(?: (?:of )?(?<m>${M}))?|(?:we )?(?:(?<v2>M\\d+) )?(?:be )?(?<q2>${N})(?: (?:of )?(?<m2>${M}))? (?:goto |be in |in |on |for )(?:(?<a2>${A}) Kc|Kc (?<c2>.+))`,
        (m) => {
          const metric = this.metric(m.one('m') ?? m.one('m2') ?? m.one('v') ?? m.one('v2'))
          const c = these(m) ?? these(m, '2')
          const x = (m.one('q') ?? m.one('q2'))!
          if (!metric?.sum || !c) return undefined
          const { quantity: q, unit = {} } = x
          return [
            this.claim(
              q!.at,
              decide(c.map((one) => judge.amountOf(metric, q!, unit, one, this.written(q!.at)))),
            ),
          ]
        },
      ],

      // One capability is weak
      [
        `${s} be (?<not>not )?(?<a>${A})(?: (?:Kc|Ka|Kg|Kd))?`,
        (m) => {
          const who = this.who(m)
          const one = this.adjective(m.one('a')!)
          if (!who || !one) return undefined
          const at = this.at(m.one('a')!)
          const j = judge.each(who.list, (t, label) => {
            const r = judge.holds(t, label, [one], m.has('not'), world.role(m.one('a')!.about!))
            // A group with a mean of 3 can have weak parts, so it is not false that the group is weak.
            return r?.verdict === 'false' && judge.isGroup(t) ? { ...r, verdict: 'unknown' as const } : r
          })
          return j && [this.claim(at, j)]
        },
      ],

      // No other one is weaker
      [
        `no(?: other)? (?<k>${K}) (?:(?<m>${M}) (?<d>more|less)|take (?<d2>more|less) (?<m2>${M})|(?:be |have )?(?<c>C\\d+)(?: (?<m4>${M}))?) than ${s}`,
        (m) => {
          const who = this.who(m)
          const c = m.one('c')
          const metric = this.metric(m.one('m') ?? m.one('m2') ?? m.one('m4'))
          if (metric === null || who?.list.length !== 1) return undefined
          const klass = m.klass('k')!
          const metrics = metric ? [metric] : measuredBy(c, klass)
          const direction = c ? c.direction! : (m.text('d') ?? m.text('d2')) === 'more' ? 1 : -1
          const n = this.narrow(who.list[0], klass)
          const j = decide(
            metrics.map((one) =>
              judge.named(n, (t) =>
                judge.across((p) =>
                  decide(
                    judge.lists(p, klass).map((nodes) => {
                      const mine = world.value(p, one, t)
                      if (mine === undefined || !nodes.some((x) => x.id === t.id)) return undefined
                      const over = nodes.filter(
                        (x) => direction * ((one.of(p.atlas, x) ?? NaN) - mine) > 1e-9,
                      )
                      const says = t.short + ' has ' + textOf(one, mine) + '.'
                      return over.length
                        ? {
                            verdict: 'false' as const,
                            because:
                              over[0].short +
                              ' has ' +
                              textOf(one, one.of(p.atlas, over[0])!) +
                              '. ' +
                              says,
                          }
                        : { verdict: 'true' as const, because: says }
                    }),
                  ),
                ),
              ),
            ),
          )
          return [this.claim(this.at(m.one('k')!), j)]
        },
      ],
    ]
    function measuredBy(c: Symbol | undefined, klass?: Klass): Metric[] {
      if (c?.about === 'size')
        return [...(klass && klass !== 'Kc' ? sizes(judge) : []), ...(world.money ? [world.money] : [])]
      if (c?.about) {
        const one = c.about === 'gap' ? world.gap : world.role(c.about)
        return one ? [one] : []
      }
      return world.implied.slice(0, 1)
    }
  }

  /** `The largest gap is 2.5, in Payments`: a list of capabilities or of domains, as the names say. */
  private klassOf(m: Match): Klass | undefined {
    const t = m.names('s')[0]?.things[0]
    if (!t?.node) return undefined
    const { world } = this.judge
    const node = world.full.find(t.id)
    if (!node?.children.length) return 'Kc'
    return node.depth === 1 ? 'Kd' : 'Kg'
  }

  private few(m: Match): Claim[] | undefined {
    const z = m.one('z') ?? m.one('z2')
    if (!m.has('k') && !m.has('n2')) return undefined
    // `The weakest five` do not take the most, so this is a different sentence.
    if (z && !(z.direction === 1 && (z.about === 'size' || z.about === 'cost'))) return undefined
    const n = m.one('n') ?? m.one('n3')
    const metric = this.metric(m.one('m'))
    const x = m.one('q')!
    if (!metric) return undefined
    const scope = m.names('w')
    if (scope.length && !sole(scope[0])) return undefined
    const q = n?.quantity
    if (q && (q.sign !== '=' || q.kind !== 'number')) return undefined
    if (!n && !z) return undefined
    const klass = m.klass('k') ?? 'Kc'
    const j = this.judge.concentration(
      q?.value ?? 1,
      metric,
      x.quantity ?? half,
      m.one('n2')?.quantity?.value,
      klass === 'Ko' ? 'Kc' : klass,
      sole(scope[0]),
    )
    return [this.claim(x.quantity?.at ?? this.at(x), j)]
  }
}

/** `Most of the money` is more than half of it. */
const half: Quantity = {
  value: 0.5,
  digits: 0.5,
  scale: 1,
  decimals: 0,
  kind: 'percent',
  word: true,
  sign: '>',
  at: [0, 0],
  bare: [0, 0],
}

/** `Fix data first` asks for something, and says nothing about the data. */
const orders = new Set(
  `fix start invest stop focus improve act move shift cut reduce raise protect close spend put make keep do look consider
  begin let build buy sell give ask decide approve fund find review check use`.split(/\s+/),
)
const vague =
  /^(?:best|worst|largest|biggest|greatest|main|leading|top|smallest|highest|lowest|maximum|minimum)$/i
const inside = (m: Metric, v: number) => {
  const [low, high] = m.measure?.domain ?? [0, 0]
  return v >= Math.min(low, 0) && v <= high
}
/** Why a number cannot be a value of this measure: it is not on the scale, and no value of the data is as far. */
const offScale = ({ full }: World, m: Metric, q: Quantity): string | undefined => {
  if (!m.scale || !m.measure || q.kind !== 'number' || q.scale > 1 || q.sign !== '=' || !q.digits)
    return undefined
  const all = full.leaves.flatMap((l) => m.of(full, l) ?? [])
  const low = all.reduce((a, b) => Math.min(a, b), m.scale[0])
  const high = all.reduce((a, b) => Math.max(a, b), m.scale[1])
  return q.digits < low || q.digits > high
    ? `The ${m.noun} goes from ${number(low)} to ${number(high)}.`
    : undefined
}
const negated = (m: Metric): Metric => ({
  ...m,
  id: m.id + ' above',
  noun: 'distance above the target',
  of: (a, n) => {
    const v = m.of(a, n)
    return v === undefined ? undefined : -v
  },
})
const conditionText = (m: Metric, q: Quantity, unit: UnitWord) => {
  const value =
    unit.hours !== undefined
      ? number(q.digits * unit.hours) + ' hours'
      : q.kind === 'percent'
        ? number(q.digits) + '%'
        : q.scale > 1
          ? number(q.value / (m.unit.scale || 1)) + ' ' + m.unit.text
          : textOf(m, q.value, q.decimals)
  const words = {
    '=': 'of ',
    '~': 'of about ',
    almost: 'of almost ',
    over: 'just above ',
    '<': 'below ',
    '<=': 'of at most ',
    '>': 'above ',
    '>=': 'of at least ',
  }
  return m.noun + ' ' + words[q.sign] + value
}

/** The number of capabilities inside a domain, at all levels and at the last one. */
/** How many capabilities a domain has. A picture of a higher level tells the size on all levels. */
const sizes = (judge: Judge): Metric[] => {
  const unit = { text: 'capabilities', scale: 1, scaled: false }
  const { full, combined } = judge.world
  const all: Metric = {
    id: '~size all',
    noun: 'number of capabilities on all levels',
    sum: true,
    unit,
    of: (_, n) => full.size(full.find(n.id) ?? n) || undefined,
  }
  const last: Metric = {
    id: '~size',
    noun: 'number of capabilities',
    sum: true,
    unit,
    of: (_, n) => n.leaves.length,
  }
  return combined ? [all, last] : [last]
}
const linksOf = (_judge: Judge, side: 'in' | 'out'): Metric => ({
  id: '~' + side,
  noun: side === 'in' ? 'number of capabilities that it needs' : 'number of capabilities that need it',
  sum: true,
  unit: { text: '', scale: 1, scaled: false },
  of: (a, node) => {
    return a.partners(node)[side === 'in' ? 'needs' : 'neededBy'].size
  },
})

const made = new Map<string, RegExp>()
/** The patterns are the same for each sentence, so they are made one time. */
function compiled(source: string): RegExp {
  let r = made.get(source)
  if (!r) made.set(source, (r = new RegExp('^(?:' + source + ')$', 'd')))
  return r
}
