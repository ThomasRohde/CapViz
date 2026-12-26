import type { Node } from '../model/types.js'
import type { TextTools } from '../scene/text.js'
import { Names } from './wall-names.js'

// The cards of a wall map. A card is one capability of the level below a group, with everything inside it as a
// list. All distances here are in units of the text size, so the result is good for each size of the text.

export type Kind = 'domain' | 'group' | 'card' | 'title' | 'leaf'
export interface Box {
  x: number
  y: number
  width: number
  height: number
}
/** One part of the finished map, in pixels. */
export interface Piece extends Box {
  node: Node
  kind: Kind
  lines: string[]
  /** The height of its name, for a part that holds others. */
  head: number
  /** The size of its name. */
  size: number
}

export const em = {
  /** From one line to the next. */
  line: 1.1,
  /** Above and below a name in its box, and beside it. */
  pad: 0.14,
  side: 0.36,
  /** Between two boxes of a list, and between two cards. */
  gap: 0.12,
  cards: 0.55,
  /** Between two columns, and how much a domain is wider than its columns. */
  gutter: 1.35,
  edge: 0.45,
  /** In a card: beside the list, above the name and below the list. */
  card: 0.34,
  top: 0.24,
  bottom: 0.34,
  /** A list below a name goes to the right. */
  step: 0.6,
  /** The size of the name of a card. */
  title: 1.18,
  /** From one line to the next in the name of a domain and of a group. */
  far: 1.05,
  /** Between two groups in a stack, and above and below all groups of a domain. */
  groups: 0.9,
  inside: 0.95,
  /** The most room that a box gets when its column has room left: at first, after the gaps, and at the end. */
  stretch: 0.45,
  loose: 1.3,
  high: 6,
  /** The most room that a gap between two cards gets then, and the most when nothing else can take the room. */
  apart: 0.5,
  widest: 1.6,
} as const

/** The weights of the names. */
export const weights = { domain: 700, group: 700, card: 700, title: 600, leaf: 500 } as const

/** No list needs more columns than this. */
export const mostColumns = 40

/** The heights of a card: its name, and each of its parts, which stay in one column. */
interface Card {
  node: Node
  head: number
  parts: number[]
  height: number
}

/** How much room each of some boxes and each of some gaps gets, and what is left. The size of the text is 1. */
function share(free: number, boxes: number, gaps: number) {
  const got = [0, 0]
  let left = Math.max(0, free)
  const give = (i: number, count: number, most: number) => {
    if (!count) return
    const each = Math.min(most - got[i], left / count)
    got[i] += each
    left -= each * count
  }
  give(0, boxes, em.stretch)
  give(1, gaps, em.apart)
  give(0, boxes, em.loose)
  give(1, gaps, em.widest)
  give(0, boxes, em.high)
  return [...got, left]
}

export const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
const stack = (list: readonly number[], gap: number) => sum(list) + gap * Math.max(0, list.length - 1)

export class Cards {
  /** The names of the domains, the groups and the cards. */
  readonly strong: Names
  private readonly title: Names
  private readonly leaf: Names
  private readonly known = new Map<string, number[]>()

  constructor(
    text: TextTools,
    readonly nameOf: (node: Node) => string,
    /** The room for a value and for marks beside a lowest name. */
    private readonly tail: (node: Node) => number = () => 0,
  ) {
    this.strong = new Names(text, weights.card)
    this.title = new Names(text, weights.title)
    this.leaf = new Names(text, weights.leaf)
  }

  /** The width of a column in which no word of these capabilities breaks, and each value has room. */
  least(leaves: readonly Node[]) {
    const words = leaves.map((l) => this.leaf.longest(this.nameOf(l), this.tail(l)))
    return Math.max(...words) + 2 * (em.card + em.side) + em.step
  }

  private row(node: Node, room: number, out?: string[]) {
    return (
      this.leaf.lines(this.nameOf(node), room - 2 * em.side, out, this.tail(node)) * em.line + 2 * em.pad
    )
  }
  private headOf(node: Node, room: number, out?: string[]) {
    return this.title.lines(this.nameOf(node), room - em.side, out) * em.line + 0.28
  }
  /** One part of a card: a capability, or a name with a list below it. */
  private part(node: Node, room: number): number {
    if (!node.children.length) return this.row(node, room)
    let high = this.headOf(node, room)
    for (const n of node.children) high += this.part(n, room - em.step) + em.gap
    return high
  }
  private card(node: Node, column: number): Card {
    if (!node.children.length) return { node, head: 0, parts: [], height: this.row(node, column) + 0.2 }
    const room = column - 2 * em.card
    const head = em.top + this.strong.lines(this.nameOf(node), room / em.title) * em.line * em.title + 0.14
    const parts = node.children.map((n) => this.part(n, room))
    return { node, head, parts, height: head + stack(parts, em.gap) + em.bottom }
  }

  /** The columns that a card needs when it cannot be higher than `high`, and where each column ends. */
  private span(card: Card, high: number, ends: number[] = []) {
    const room = high - card.head - em.bottom + 1e-6
    let used = 0
    for (const [i, p] of card.parts.entries()) {
      if (p > room) return Infinity
      if (used && used + em.gap + p > room) {
        ends.push(i)
        used = p
      } else used += (used ? em.gap : 0) + p
    }
    ends.push(card.parts.length)
    return card.parts.length ? ends.length : Infinity
  }
  /** The ends of the columns of a card, when all its columns have almost the same height. */
  private ends(card: Card, columns: number, high: number) {
    let low = card.height / columns
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2
      if (this.span(card, middle) <= columns) high = middle
      else low = middle
    }
    const ends: number[] = []
    this.span(card, high, ends)
    return ends
  }
  /** The columns that some cards need. A card that is too high takes some columns alone. */
  private need(cards: readonly Card[], high: number, out?: Card[][]) {
    let columns = 0,
      used = Infinity
    for (const card of cards) {
      const next = used + em.cards + card.height
      if (next <= high + 1e-6) {
        used = next
        out?.[out.length - 1].push(card)
        continue
      }
      const alone = card.height > high + 1e-6
      columns += alone ? this.span(card, high) : 1
      used = alone ? Infinity : card.height
      out?.push([card])
    }
    return columns
  }

  /** The lowest height of some cards, for each number of columns. The last height is good for more columns too. */
  heights(nodes: readonly Node[], column: number): number[] {
    const key = nodes[0].id + '|' + nodes.length + '|' + column.toFixed(4)
    const old = this.known.get(key)
    if (old) return old
    const cards = nodes.map((n) => this.card(n, column))
    const all = stack(
      cards.map((q) => q.height),
      em.cards,
    )
    // A part of a card never breaks, so nothing can be lower than the highest one.
    const least = cards.reduce(
      (a, q) => Math.max(a, q.parts.length ? q.head + Math.max(...q.parts) + em.bottom : q.height),
      0,
    )
    const out = [Infinity, all]
    for (let k = 2; k <= mostColumns && out[k - 1] > least + 1e-3; k++) {
      let low = Math.max(least, (all - em.cards * (k - 1)) / k),
        high = out[k - 1]
      if (this.need(cards, low) <= k) high = low
      for (let i = 0; i < 9 && high - low > 0.15; i++) {
        const middle = (low + high) / 2
        if (this.need(cards, middle) <= k) high = middle
        else low = middle
      }
      out.push(high)
    }
    this.known.set(key, out)
    return out
  }

  // Places --------------------------------------------------------------------------------------

  /** Put the cards of one group in its columns. */
  place(nodes: readonly Node[], columns: number, box: Box, size: number, pieces: Piece[]) {
    const gutter = em.gutter * size
    const high = box.height / size
    const wide = (list: readonly Card[]) => (list[0].height > high + 1e-6 ? this.span(list[0], high) : 1)
    const divide = (count: number) => {
      const column = (box.width + gutter) / count - gutter
      const list = this.even(
        nodes.map((n) => this.card(n, column / size)),
        count,
        high,
      )
      return { column, list, used: sum(list.map(wide)) }
    }
    let plan = divide(columns)
    // When there are fewer cards than columns, each card is wider.
    if (plan.used < columns) plan = divide(plan.used)
    let { x } = box
    for (const list of plan.list) {
      const own = { ...box, x, width: plan.column }
      const count = wide(list)
      if (count > 1) {
        own.width = count * (plan.column + gutter) - gutter
        this.write(list[0], this.ends(list[0], count, high), own, plan.column, 0, size, pieces)
      } else this.column(list, own, size, pieces)
      x += own.width + gutter
    }
  }

  /** Divide cards over columns so that all columns have almost the same height. */
  private even(cards: Card[], columns: number, high: number): Card[][] {
    const n = cards.length
    if (columns === 1) return [cards]
    if (cards.some((q) => q.height > high + 1e-6)) {
      const out: Card[][] = []
      this.need(cards, high, out)
      return out
    }
    const count = Math.min(columns, n)
    const sums = [0]
    for (const q of cards) sums.push(sums[sums.length - 1] + q.height + em.cards)
    let best = sums.map((_, i) => (i ? Infinity : 0))
    const starts: number[][] = [[]]
    for (let k = 1; k <= count; k++) {
      const next = new Array<number>(n + 1).fill(Infinity),
        start = new Array<number>(n + 1).fill(0)
      for (let j = k; j <= n; j++)
        for (let i = j - 1; i >= k - 1; i--) {
          const h = sums[j] - sums[i] - em.cards
          if (h > high + 0.01) break
          const v = best[i] + (high - h) ** 2
          if (v < next[j]) {
            next[j] = v
            start[j] = i
          }
        }
      best = next
      starts.push(start)
    }
    const out: Card[][] = []
    for (let k = count, j = n; k > 0; j = starts[k][j], k--) out.unshift(cards.slice(starts[k][j], j))
    return out
  }

  /**
   * One column of cards. The free room goes to the boxes of the names and to the gaps between the cards, a little
   * to each in turn, so that no list ends far above the next card.
   */
  private column(cards: readonly Card[], box: Box, size: number, pieces: Piece[]) {
    const all = stack(
      cards.map((q) => q.height),
      em.cards,
    )
    const leaves = sum(cards.map((q) => q.node.leaves.length))
    const [more, wider, left] = share(box.height / size - all, leaves, cards.length - 1)
    // What is still free goes below the lists, or stays below a column of single boxes.
    const long = cards.filter((q) => q.parts.length).length
    const rest = left / (long || 1)
    let { y } = box
    for (const q of cards) {
      const high = q.height + more * q.node.leaves.length + (q.parts.length ? rest : 0)
      const own = { ...box, y, height: high * size }
      this.write(q, [q.parts.length], own, box.width, more, size, pieces)
      y += (high + em.cards + wider) * size
    }
  }

  /** A card with its name and its list, in one or more columns. Each box of the list gets some `more` room. */
  private write(
    card: Card,
    ends: readonly number[],
    box: Box,
    column: number,
    more: number,
    size: number,
    pieces: Piece[],
  ) {
    const { node } = card
    const lines: string[] = []
    if (!card.parts.length) {
      this.row(node, column / size, lines)
      pieces.push({ node, kind: 'leaf', ...box, lines, head: 0, size })
      return
    }
    this.strong.lines(this.nameOf(node), (column / size - 2 * em.card) / em.title, lines)
    pieces.push({ node, kind: 'card', ...box, lines, head: card.head * size, size: size * em.title })
    let from = 0
    ends.forEach((to, k) => {
      let y = box.y + card.head * size
      if (ends.length > 1) {
        const all = card.head + stack(card.parts.slice(from, to), em.gap) + em.bottom
        const leaves = sum(node.children.slice(from, to).map((n) => n.leaves.length))
        more = share(box.height / size - all, leaves, 0)[0]
      }
      const x = box.x + k * (column + em.gutter * size) + em.card * size
      for (const n of node.children.slice(from, to))
        y = this.list(n, x, y, column - 2 * em.card * size, more, size, pieces) + em.gap * size
      from = to
    })
  }

  private list(
    node: Node,
    x: number,
    y: number,
    width: number,
    more: number,
    size: number,
    pieces: Piece[],
  ): number {
    const lines: string[] = []
    if (!node.children.length) {
      const height = (this.row(node, width / size, lines) + more) * size
      pieces.push({ node, kind: 'leaf', x, y, width, height, lines, head: 0, size })
      return y + height
    }
    const head = this.headOf(node, width / size, lines) * size
    const piece: Piece = { node, kind: 'title', x, y, width, height: 0, lines, head, size }
    pieces.push(piece)
    const step = em.step * size
    let end = y + head
    for (const n of node.children)
      end = this.list(n, x + step, end, width - step, more, size, pieces) + em.gap * size
    piece.height = end - em.gap * size - y
    return end
  }
}
