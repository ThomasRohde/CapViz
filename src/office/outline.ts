import { commas, depthOf, entry } from '../model/table.js'
import { alike } from '../model/alike.js'
import type { CapabilityInput } from '../model/types.js'
import { plain, put } from '../model/words.js'
import type { Upper } from './columns.js'
import { oneLine } from './grid.js'
import type { Table } from './grid.js'
import { number } from './questions.js'
import type { Total, Tree } from './tree.js'

export type Numbers = readonly (number | undefined)[]

/** One capability in the tree. */
export interface Place {
  id: string
  name: string
  depth: number
  parent?: Place
  children: Place[]
}

/** The names from the top level to a capability. */
export const pathOf = (place: Place) => {
  const names: string[] = []
  for (let p: Place | undefined = place; p; p = p.parent) names.unshift(p.name)
  return names
}
/** True when `up` is `place`, or stands above it. */
export const isAbove = (up: Place, place: Place) => {
  let p: Place | undefined = place
  while (p && p !== up) p = p.parent
  return !!p
}

/** `CAP-01` and `cap01` are one code. `1.1`, `1.10` and `11` are three. */
const codeKey = (text: string) =>
  /^\d+(?:\.\d+)*\.?$/.test(text) ? text.split('.').filter(Boolean).map(Number).join('.') : plain(text)

/** A name in a cell, and all capabilities that it can mean. */
export interface Token {
  text: string
  places: readonly Place[]
  /** The hours after a name in a list of links. */
  delay?: number
}

/** The tree of the main sheet. It finds capabilities by a text, and it adds amounts as a view does. */
export class Outline {
  readonly places = new Map<string, Place>()
  readonly roots: Place[]
  /** The highest number of commas in one name. */
  readonly commas: number = 0
  private readonly names = new Map<string, Place[]>()
  private readonly codes = new Map<string, Place[]>()
  private readonly memory = new Map<string, readonly Place[]>()
  private words: Map<string, Place[]> | undefined

  constructor(readonly tree: Tree) {
    let commas = 0
    const visit = (n: CapabilityInput, parent: Place | undefined): Place => {
      const place: Place = {
        id: n.id!,
        name: n.name,
        depth: (parent?.depth ?? 0) + 1,
        parent,
        children: [],
      }
      this.places.set(place.id, place)
      put(this.names, plain(place.name), place)
      if (tree.coded) put(this.codes, codeKey(tree.inFile?.get(place.id) ?? place.id), place)
      commas = Math.max(commas, place.name.split(',').length - 1)
      place.children = n.children?.map((c) => visit(c, place)) ?? []
      return place
    }
    this.roots = tree.roots.map((r) => visit(r, undefined))
    this.commas = Math.min(commas, 8)
  }

  /** The capability of a row of the main sheet. */
  at(line: number): Place | undefined {
    const id = this.tree.ids[line]
    return id === undefined ? undefined : this.places.get(id)
  }

  named(name: string): readonly Place[] {
    return this.names.get(plain(name)) ?? []
  }

  /** All capabilities that a text can mean: an ID, a name, `1.2 Payments`, `Payments (1.2)` or `Bank / Payments`. */
  find(text: string): readonly Place[] {
    const known = this.memory.get(text)
    if (known) return known
    const found = this.look(oneLine(text))
    if (this.memory.size < 200000) this.memory.set(text, found)
    return found
  }

  private look(text: string): readonly Place[] {
    if (!text || text.length > 500) return []
    const id = this.places.get(text)
    if (id && this.tree.coded) return [id]
    const word = plain(text)
    if (!word) return []
    const own = this.names.get(word) ?? this.codes.get(codeKey(text))
    if (own) return own
    // An ID and a name in one cell. When they do not agree, the text means nothing.
    const both = /^(\S*\d\S*?)[.):]?\s*[-–:|]?\s+(.+)$/.exec(text) ?? undefined
    const turned = /^(.+?)\s*[([]([^()[\]]+)[)\]]$/.exec(text) ?? undefined
    for (const [code, name] of [both?.slice(1, 3), turned?.slice(1, 3).reverse()].flatMap((p) =>
      p ? [p] : [],
    )) {
      const coded = this.places.get(code) ?? this.codes.get(codeKey(code))?.[0]
      if (!coded || !this.tree.coded) continue
      const others = this.names.get(plain(name))
      if (others) return others.includes(coded) ? [coded] : []
      // `3 - Defined` is a grade, and not capability 3. A longer code such as `1.2` is clear, also with a new name.
      return /[.\p{L}]/u.test(code) || alike(name, coded.name) > 0.7 ? [coded] : []
    }
    return this.below(text)
  }

  /** `Bank / Payments`: the names above the last one tell which one it is. A name can have a slash of its own. */
  private below(text: string): readonly Place[] {
    const parts = text.split(/[/>›»→\\|]/).map(plain)
    if (parts.length > 12) return []
    for (let k = 1; k < parts.length; k++) {
      const found = (this.names.get(parts.slice(k).join('')) ?? []).filter((place) => {
        let above = parts.slice(0, k).join('')
        for (let p = place.parent; p && above; p = p.parent) {
          const name = plain(p.name)
          if (name && above.endsWith(name)) above = above.slice(0, -name.length)
        }
        return !above
      })
      if (found.length) return found
    }
    return []
  }

  /** One name. With `timed`, it can have a delay after it, such as `Payments (4 h)`. */
  private name(text: string, timed: boolean): Token {
    const places = this.find(text)
    if (places.length || !timed) return { text: oneLine(text), places }
    const { name, number, hours } = entry(oneLine(text))
    if (number === undefined) return { text: name, places }
    return { text: name, places: this.find(name), delay: Number((number * hours!).toPrecision(12)) }
  }

  /** The names in one cell, each with what it can mean. A name can have a comma or a slash of its own. */
  tokens(cell: string, timed = false): Token[] {
    const whole = this.name(cell, timed)
    if (whole.places.length) return [whole]
    const out: Token[] = []
    for (const part of cell.split(/[;\n|•]/)) {
      const text = oneLine(part)
      if (!text) continue
      const own = this.name(text, timed)
      if (own.places.length) {
        out.push(own)
        continue
      }
      // A delay can have a comma too: `Payments (1,5 h)`.
      const pieces = timed ? commas(text) : text.split(',')
      let found = false
      const here: typeof out = []
      for (let i = 0; i < pieces.length; ) {
        // The longest name first, so that `Cards, wallets` stays one name.
        let end = Math.min(pieces.length, i + this.commas + 1)
        let next: Token | undefined
        for (; end > i; end--) {
          next = this.name(pieces.slice(i, end).join(','), timed)
          if (next.places.length) break
        }
        if (!next?.places.length) {
          end = i + 1
          next = this.name(pieces[i], timed)
        }
        if (next.text) here.push(next)
        found ||= next.places.length > 0
        i = end
      }
      if (found) {
        out.push(...here)
        continue
      }
      // `1.2 1.3`, or `Payments / Cards`.
      const other = [text.split(/\s+/), text.split(/\s*[/&+]\s*/)].find(
        (list) => list.length > 1 && list.every((p) => this.find(p).length),
      )
      if (other) out.push(...other.map((p) => ({ text: p, places: this.find(p) })))
      // Without a known part, a comma can also stand inside one name.
      else if (pieces.length > 1 && !this.commas)
        out.push(...pieces.flatMap((p) => (oneLine(p) ? [this.name(p, timed)] : [])))
      else out.push(own)
    }
    return out
  }

  /** Of all pairs that two names can mean, the one that is the nearest in the tree. */
  nearest(from: readonly Place[], to: readonly Place[]): [Place[], Place[]] {
    let best: [Place[], Place[]] = [[], []]
    let depth = -1
    for (const a of from.slice(0, 50))
      for (const b of to.slice(0, 50)) {
        if (isAbove(a, b) || isAbove(b, a)) continue
        let up = a.parent
        while (up && !isAbove(up, b)) up = up.parent
        if ((up?.depth ?? 0) > depth) [best, depth] = [[[a], [b]], up?.depth ?? 0]
      }
    return best
  }

  /** The capability with nearly the same name, when only one has it. */
  nearly(text: string): Place | undefined {
    const parts = (s: string) => [
      ...new Set(
        s
          .toLowerCase()
          .split(/[^\p{L}\p{N}]+/u)
          .filter((w) => w.length > 2)
          .map((w) => w.slice(0, 4)),
      ),
    ]
    if (!this.words) {
      this.words = new Map()
      for (const p of this.places.values()) for (const w of parts(p.name)) put(this.words, w, p)
    }
    const near = parts(text)
      .map((w) => this.words!.get(w) ?? [])
      .sort((a, b) => a.length - b.length)
      .slice(0, 3)
      .flatMap((list) => list.slice(0, 400))
    let best: { place: Place; score: number } | undefined
    let twice = false
    for (const place of new Set(near)) {
      const score = alike(text, place.name)
      if (score < 0.85 || (best && score < best.score - 1e-9)) continue
      twice = !!best && Math.abs(score - best.score) < 1e-9
      best = { place, score }
    }
    return twice ? undefined : best?.place
  }

  /** The value of each capability. When it has two rows, the last one counts. */
  private own(values: Numbers, ids: readonly (string | undefined)[]) {
    const own = new Map<string, number>()
    values.forEach((v, i) => {
      const id = ids[i]
      if (id !== undefined && v !== undefined) own.set(id, v)
    })
    return own
  }

  /** The sum below a capability. A value on an upper level counts only when nothing below it has one. */
  sum(values: Numbers, ids = this.tree.ids): (place?: Place) => number {
    const own = this.own(values, ids)
    const memory = new Map<Place, number | undefined>()
    const of = (p: Place): number | undefined => {
      if (memory.has(p)) return memory.get(p)
      let below: number | undefined
      for (const c of p.children) {
        const v = of(c)
        if (v !== undefined) below = (below ?? 0) + v
      }
      const v = below ?? own.get(p.id)
      memory.set(p, v)
      return v
    }
    return (place) => (place ? (of(place) ?? 0) : this.roots.reduce((a, r) => a + (of(r) ?? 0), 0))
  }

  /** The capabilities that have a value, and also values below them. */
  upper(values: Numbers, ids = this.tree.ids): Upper | undefined {
    const own = this.own(values, ids)
    const sum = this.sum(values, ids)
    const inner = new Set<string>()
    const hidden = new Set<string>()
    const examples: Upper['examples'] = []
    let same = 0
    const visit = (p: Place, above: boolean): boolean => {
      const mine = own.get(p.id)
      if (above && mine !== undefined) hidden.add(p.id)
      let below = false
      for (const c of p.children) below = visit(c, above || mine !== undefined) || below
      if (below && mine !== undefined) {
        inner.add(p.id)
        const total = p.children.reduce((a, c) => a + sum(c), 0)
        if (Math.abs(total - mine) <= Math.max(0.02, Math.abs(mine) * 0.005)) same++
        else if (examples.length < 5)
          examples.push({ from: number(mine), to: number(total), where: p.name })
      }
      return below || mine !== undefined
    }
    this.roots.forEach((r) => visit(r, false))
    if (!inner.size) return undefined
    const without = (out: ReadonlySet<string>) =>
      values.map((v, i) => (out.has(ids[i] ?? '') ? undefined : v))
    return { count: inner.size, same, lowest: without(inner), highest: without(hidden), examples }
  }
}

/** Make a test of the rows with totals against the values of a reading. */
export function testOf(totals: readonly Total[], table: Table, outline: Outline) {
  const before = totals.map(({ line }) => {
    let last = -1
    table.lines.forEach((l, i) => {
      if (l.sheet === line.sheet && l.row < line.row) last = i
    })
    return last
  })
  const places = totals.map(({ about }, i) => {
    const all = about ? outline.named(about) : []
    for (let p = outline.at(before[i]); p && all.length > 1; p = p.parent) if (all.includes(p)) return p
    return all[0] as Place | undefined
  })
  return (x: number, values: Numbers, read: (text: string) => number | undefined) => {
    const sum = outline.sum(values)
    const out = { good: 0, all: 0, wrong: [] as { text: string; row: number; says: number; is: number }[] }
    totals.forEach((t, i) => {
      const says = t.line.cells[x] ? read(t.line.cells[x]) : undefined
      const place = places[i]
      if (says === undefined || (t.about && !place)) return
      let is = sum(place)
      if (!t.about) {
        // A total without a name can also be about the rows of its sheet since the one before it.
        const from = i ? before[i - 1] : -1
        const mine = (y: number) => y > from && y <= before[i] && table.lines[y].sheet === t.line.sheet
        const part = outline.sum(values.map((v, y) => (mine(y) ? v : undefined)))()
        if (Math.abs(part - says) < Math.abs(is - says)) is = part
      }
      out.all++
      if (Math.abs(is - says) <= Math.max(0.02, Math.abs(says) * 0.001)) out.good++
      else out.wrong.push({ text: t.text, row: t.line.row, says, is })
    })
    return out
  }
}

/** True for a column that says again what the tree says: the number of the level, the path, or the name of a parent. */
export function repeatsTree(table: Table, x: number, outline: Outline): boolean {
  const word = plain(table.headings[x].base)
  const level = /^(?:l|level|lvl|tier|niveau|ebene|stufe)(\d)/.exec(word)
  const kind =
    /^(level|lvl|depth|tier|capabilitylevel|hierarchylevel|levelnumber|levelno|niveau|ebene|nivå)$/.test(
      word,
    )
      ? 'level'
      : /^(path|fullpath|fullname)$/.test(word)
        ? 'path'
        : /^parent|^(overordnet|übergeordnet)$/.test(word)
          ? 'parent'
          : level
            ? 'name'
            : undefined
  if (!kind) return false
  let [good, all] = [0, 0]
  table.lines.forEach(({ cells }, y) => {
    const place = outline.at(y)
    const text = cells[x]
    if (!text || !place) return
    all++
    const path = pathOf(place)
    const own = plain(text)
    if (kind === 'level') good += depthOf(text) === place.depth ? 1 : 0
    else if (kind === 'path') good += plain(path.join('')).endsWith(own) ? 1 : 0
    else if (kind === 'parent')
      good += place.parent && (text === place.parent.id || own === plain(place.parent.name)) ? 1 : 0
    else good += own === plain(path[Number(level![1]) - 1] ?? '') ? 1 : 0
  })
  return all > 0 && good >= all * 0.9
}
