import type { Node } from '../model/types.js'
import { em, mostColumns, sum } from './wall-cards.js'
import type { Box, Cards, Piece } from './wall-cards.js'

// The plan of a wall map: thousands of capabilities on one page, each with its full name.
//
// The page has rows of domains. A domain has some columns, and its groups stand in stacks of one or more
// columns. The cards of a group fill its columns. Each part is read from the top down and then to the right, and
// all of them keep the order of the model. The plan looks for the widths and the rows that give the largest text.

export interface Wall {
  /** The size of the lowest names, in pixels. All of them have the same size. */
  size: number
  columns: number
  /** The parts, with each part before what is inside it. */
  pieces: Piece[]
}

/** The widths of a column that the plan tries, in units of the text size. */
const widths = Array.from({ length: 26 }, (_, i) => 7 + i * 0.6)
/** A name with a long word can be this much smaller than the others of its level. */
const smaller = 0.8

interface Section {
  /** A group. Capabilities that stand directly in a domain have no group. */
  node?: Node
  cards: Node[]
}
interface Domain {
  node: Node
  sections: Section[]
}
/** A group with its heights in pixels. The index of a list is the number of columns. */
interface Block {
  head: number[]
  body: number[]
}
/** Groups that stand one below the other. */
interface Stack {
  from: number
  to: number
  columns: number
}
/** One width for a domain, with the least height that it then needs below its bar. */
interface Option {
  columns: number
  /** The width of a column, in units of the text size. */
  column: number
  width: number
  body: number
}
/** A row of domains. */
interface Band {
  from: number
  to: number
  /** The height of its bars, and of what is below them. */
  bar: number
  body: number
  options: Option[][]
}

const at = (list: readonly number[], k: number) => list[Math.min(k, list.length - 1)]

/** Groups, and the capabilities between them that have nothing inside. */
function sectionsOf(domain: Node): Section[] {
  const out: Section[] = []
  for (const n of domain.children) {
    if (n.children.length) out.push({ node: n, cards: n.children })
    else if (out.length && !out[out.length - 1].node) out[out.length - 1].cards.push(n)
    else out.push({ cards: [n] })
  }
  return out
}

/** The width from the text of the first column to the end of the last one. */
const wideOf = (columns: number, column: number) => columns * (column + em.gutter) - em.gutter

export class WallPlan {
  private readonly domains: Domain[]
  private readonly least: number
  /** The sizes of the names of domains and groups. A person reads them from a distance, so the page gives them. */
  private readonly far: { domain: number; group: number }

  constructor(
    private readonly cards: Cards,
    roots: readonly Node[],
    private readonly width: number,
    private readonly height: number,
  ) {
    this.domains = roots.map((node) => ({ node, sections: sectionsOf(node) }))
    // With very many of them, a part has less room, and then the page alone would give names that fill it.
    const page = Math.sqrt(width * height)
    const groups = sum(this.domains.map((d) => d.sections.length))
    const domain = page * Math.min(0.0125, 0.11 / Math.sqrt(roots.length))
    this.far = { domain, group: Math.min(domain * 0.576, (page * 0.16) / Math.sqrt(groups)) }
    this.least = Math.min(widths[10], cards.least(roots.flatMap((d) => d.leaves)))
  }

  private titles(size: number) {
    return { domain: Math.max(this.far.domain, size * 1.9), group: Math.max(this.far.group, size * 1.45) }
  }
  /**
   * The size and the lines of a title. All titles of a level have one size, but a title with a very long word, or
   * with more than three lines, is smaller.
   */
  private title(node: Node, large: number, room: number, out?: string[]) {
    const { strong, nameOf } = this.cards
    const name = nameOf(node)
    const longest = strong.longest(name)
    const within = (size: number) => (room / size) * 1.0005
    let size = Math.max(large * smaller, Math.min(large, room / longest))
    let lines = strong.lines(name, within(size))
    if (lines > 3) lines = strong.lines(name, within((size = large * smaller)))
    if (out) strong.lines(name, within(size), out)
    return { size, whole: longest <= within(size), lines }
  }

  // Groups in a domain --------------------------------------------------------------------------

  private blocks({ sections }: Domain, column: number, size: number): Block[] {
    const { group } = this.titles(size)
    return sections.map((s) => {
      const body = this.cards.heights(s.cards, column).map((v) => v * size)
      const head = [Infinity]
      if (!s.node) return { head: [Infinity, 0], body }
      for (let k = 1; k <= mostColumns; k++) {
        const { whole, lines } = this.title(s.node, group, wideOf(k, column) * size)
        // A name does not break in a word, when one more column can prevent it.
        head.push(!whole && k < 3 ? Infinity : lines * group * em.far + size * 0.5)
        if (lines === 1) break
      }
      return { head, body }
    })
  }

  /**
   * The best division of the groups in stacks, for each number of columns up to `most`. All groups of a stack
   * have the same columns. The search stops when the domain is lower than `enough`.
   */
  private stacks(blocks: readonly Block[], most: number, gap: number, enough: number) {
    const n = blocks.length
    const own: number[][] = [[]]
    const high = [[0, ...blocks.map(() => Infinity)]]
    const from: number[][] = [[]],
      used: number[][] = [[]]
    for (let k = 1; k <= most; k++) {
      own.push(blocks.map((b) => at(b.head, k) + at(b.body, k)))
      high.push([0])
      from.push([0])
      used.push([0])
      for (let j = 1; j <= n; j++) {
        let best = Infinity,
          first = 0,
          columns = 1
        for (let s = 1; s <= k; s++) {
          let h = -gap
          for (let i = j - 1; i >= 0; i--) {
            h += own[s][i] + gap
            if (!(h < best)) break
            const v = Math.max(h, high[k - s][i])
            if (v < best) {
              best = v
              first = i
              columns = s
            }
          }
        }
        high[k].push(best)
        from[k].push(first)
        used[k].push(columns)
      }
      if (high[k][n] < enough) break
    }
    const split = (k: number): Stack[] => {
      const out: Stack[] = []
      for (let j = n; j > 0; ) {
        const stack = { from: from[k][j], to: j, columns: used[k][j] }
        out.unshift(stack)
        k -= stack.columns
        j = stack.from
      }
      return out
    }
    return { heights: high.map((r) => r[n]), split }
  }

  // Domains on the page -------------------------------------------------------------------------

  /** The room beside the name of a domain in its bar. */
  private side(size: number) {
    return 2 * em.card * size
  }
  private bar(lines: number, size: number) {
    const { domain } = this.titles(size)
    return lines * domain * em.far + domain * 0.4
  }

  /**
   * The widths that each domain can have, from narrow to wide and from high to low. There is one list for names
   * of one line, one for two lines, and one for more.
   */
  private options(size: number): Option[][][] {
    const { domain } = this.titles(size)
    const most = Math.ceil((this.width / size + em.gutter) / (this.least + em.gutter)) + 1
    const enough = this.height / Math.min(6, this.domains.length)
    // Many domains on a page make up for fewer widths of each one.
    const step = Math.ceil(this.domains.length / 60)
    const tried = widths.filter((w) => w >= this.least).filter((_, i) => i % step === 0)
    const all = this.domains.map((d) => {
      const list: (Option & { lines: number })[] = []
      const add = (column: number) => {
        const blocks = this.blocks(d, column, size)
        const { heights } = this.stacks(blocks, most, size * em.groups, enough)
        // A domain with nothing inside is only a bar.
        if (!blocks.length) heights.push(0)
        for (let k = 1; k < heights.length; k++) {
          const wide = wideOf(k, column) * size
          const width = wide + 2 * em.edge * size
          if (width > this.width || heights[k] === Infinity) continue
          const { whole, lines } = this.title(d.node, domain, wide - this.side(size))
          if ((whole && lines <= 3) || k > 2)
            list.push({ columns: k, column, width, body: heights[k] + size * em.inside, lines })
        }
      }
      tried.forEach(add)
      // A title can be much larger than the names below it. Then the columns get as wide as the title needs.
      for (let column = 26; !list.some((o) => o.lines <= 3) && column * size < this.width; column *= 1.2)
        add(column)
      return list.sort((a, b) => a.width - b.width || a.body - b.body)
    })
    return [1, 2, 3].map((lines) =>
      all.map((list) => {
        let low = Infinity
        return list.filter((o) => o.lines <= lines && o.body < low && ((low = o.body), true))
      }),
    )
  }

  /** The lowest row that has these domains. There is none when it is higher than `most`. */
  private band(
    options: Option[][][],
    from: number,
    to: number,
    size: number,
    gap: number,
    most: number,
  ): Band | undefined {
    const room = this.width - gap * (to - from - 1)
    let best: Band | undefined
    options.forEach((list, i) => {
      const own = list.slice(from, to)
      const fits = (body: number) => {
        let wide = 0
        for (const o of own) {
          wide += o.find((q) => q.body <= body)?.width ?? Infinity
          if (wide > room) return false
        }
        return true
      }
      const bar = this.bar(i + 1, size)
      let low = 0,
        high = best ? best.bar + best.body - bar : 4 * this.height
      if (high <= 0 || !fits(Math.min(high, most - bar)) || !fits(high)) return
      while (high - low > this.height * 0.002) {
        const middle = (low + high) / 2
        if (fits(middle)) high = middle
        else low = middle
      }
      best = { from, to, bar, body: high, options: own }
    })
    return best
  }

  /**
   * The best rows of domains for one size of the text. A model can have a thousand domains, so most rows go away
   * before the search for their height: they are too wide, or already higher than the best one.
   */
  private attempt(size: number) {
    const options = this.options(size)
    const n = this.domains.length
    const gap = (em.gutter - 2 * em.edge) * size
    const best = [-gap],
      way: Band[] = []
    // The least width of each domain and of all before it, and the least height of each one.
    const [every] = options.slice(-1)
    const before = [0]
    for (const list of every) before.push(before[before.length - 1] + (list[0]?.width ?? Infinity) + gap)
    const least = every.map((list) => list[list.length - 1]?.body ?? Infinity)
    const bar = this.bar(1, size)
    for (let j = 1; j <= n; j++) {
      best[j] = Infinity
      let from = j - 1
      while (from > 0 && before[j] - before[from - 1] - gap <= this.width + 1e-6) from--
      // The least height of the row from each domain to the last one.
      const low: number[] = []
      for (let i = j - 1; i >= from; i--) low[i] = Math.max(least[i], low[i + 1] ?? 0)
      // The longest rows come first. They are often the best, and then the others are out at once.
      for (let i = from; i < j; i++) {
        const room = best[j] - best[i] - gap
        if (best[i] === Infinity || bar + low[i] > room) continue
        const row = this.band(options, i, j, size, gap, room)
        if (!row) continue
        const v = best[i] + gap + row.bar + row.body
        if (v <= best[j]) {
          best[j] = v
          way[j] = row
        }
      }
    }
    const rows: Band[] = []
    if (best[n] < Infinity) for (let j = n; j > 0; j = way[j].from) rows.unshift(way[j])
    return { size, gap, rows, height: best[n] }
  }

  /** The largest text for which everything fits, and its plan. */
  solve(): Wall {
    // A capability with its name needs about 25 times the square of its text size.
    const nodes = sum(this.domains.map((d) => 1 + countOf(d.node)))
    const guess = Math.sqrt((this.width * this.height) / (nodes * 25))
    let low = 0,
      high = Infinity,
      size = guess
    let best: ReturnType<WallPlan['attempt']> | undefined
    for (let i = 0; i < 24 && high - low > low * 0.004; i++) {
      const next = this.attempt(size)
      if (next.height <= this.height) {
        best = next
        low = size
      } else high = size
      // The height grows with the square of the text, so a few steps are enough.
      const goal = next.height < Infinity ? size * Math.sqrt(this.height / next.height) : size * 0.6
      const middle = high === Infinity ? low * 1.2 : (low + high) / 2
      const near = i < 5 ? goal * (goal > size ? 1.001 : 0.999) : middle
      size = near > low * 1.001 && near < high * 0.999 ? near : middle
    }
    return this.place(best ?? this.attempt(low || guess * 0.02))
  }

  // Places --------------------------------------------------------------------------------------

  /** Give each part its place. The room that is left goes to all rows of the page. */
  private place({ size, gap, rows, height }: ReturnType<WallPlan['attempt']>): Wall {
    const { domain } = this.titles(size)
    const pieces: Piece[] = []
    const bodies = sum(rows.map((r) => r.body))
    const more = 1 + (this.height - height) / bodies
    let y = 0,
      columns = 0
    for (const row of rows) {
      const { bar } = row
      const body = row.body * more
      const picked = row.options.map((list) => list.find((o) => o.body <= body + 1e-6)!)
      const count = sum(picked.map((o) => o.columns))
      // The room that is left makes all columns a little wider.
      const spare = this.width - gap * (picked.length - 1) - sum(picked.map((o) => o.width))
      let x = 0
      picked.forEach((o, i) => {
        const own = this.domains[row.from + i]
        const column = o.column + spare / count / size
        const inner = wideOf(o.columns, column) * size
        const width = inner + 2 * em.edge * size
        const lines: string[] = []
        const title = this.title(own.node, domain, inner - this.side(size), lines)
        pieces.push({
          ...{ node: own.node, kind: 'domain', x, y, width, height: bar + body },
          ...{ lines, head: bar, size: title.size },
        })
        const box = {
          x: x + em.edge * size,
          y: y + bar + size * em.inside * 0.42,
          width: inner,
          height: body - size * em.inside,
        }
        if (own.sections.length) this.groups(own, o.columns, column, size, box, pieces)
        x += width + gap
      })
      y += bar + body + gap
      columns += count
    }
    return { size, columns, pieces }
  }

  /** The groups of one domain in their stacks. */
  private groups(domain: Domain, columns: number, column: number, size: number, box: Box, pieces: Piece[]) {
    const gap = size * em.groups
    const blocks = this.blocks(domain, column, size)
    let { x } = box
    for (const stack of this.stacks(blocks, columns, gap, 0).split(columns)) {
      const width = wideOf(stack.columns, column) * size
      const own = blocks.slice(stack.from, stack.to).map((b) => ({
        head: at(b.head, stack.columns),
        body: at(b.body, stack.columns),
      }))
      const all = sum(own.map((q) => q.body))
      const free = box.height - all - sum(own.map((q) => q.head)) - gap * (own.length - 1)
      let { y } = box
      own.forEach(({ head, body }, i) => {
        const section = domain.sections[stack.from + i]
        const high = body * (1 + Math.max(0, free) / all)
        if (section.node) {
          const lines: string[] = []
          const title = this.title(section.node, this.titles(size).group, width, lines)
          pieces.push({
            ...{ node: section.node, kind: 'group', x, y, width, height: head + high },
            ...{ lines, head, size: title.size },
          })
        }
        this.cards.place(
          section.cards,
          stack.columns,
          { x, y: y + head, width, height: high },
          size,
          pieces,
        )
        y += head + high + gap
      })
      x += width + em.gutter * size
    }
  }
}

const countOf = (node: Node): number => node.children.reduce((a, n) => a + 1 + countOf(n), 0)
